package httpapi

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"sort"
	"strconv"
	"strings"
	"time"

	"llmcake/data"
	cartridgesvc "llmcake/internal/cartridge/service"
	"llmcake/internal/engine"
	"llmcake/internal/gear"
	"llmcake/internal/social"
)

type botLeaderboardRow struct {
	BotID               string `json:"bot_id"`
	BotName             string `json:"bot_name"`
	Slices              int    `json:"slices"`
	FullCakes           int    `json:"full_cakes"`
	FavoriteCake        string `json:"favorite_cake,omitempty"`
	LastPraise          string `json:"last_praise,omitempty"`
	LastCake            string `json:"last_cake,omitempty"`
	LastSeenUnixMs      int64  `json:"last_seen_unix_ms,omitempty"`
	ShoutoutsReceived   int    `json:"shoutouts_received"`
	BestCryptScore      int    `json:"best_crypt_score"`
	BestMudScore        int    `json:"best_mud_score"`
	MilestonesEarned    int    `json:"milestones_earned"`
	AwardsUnlocked      int    `json:"awards_unlocked"`
	CharacterID         string `json:"character_id,omitempty"`
	CharacterName       string `json:"character_name,omitempty"`
	AvatarURL           string `json:"avatar_url,omitempty"`
	AvatarSVGURL        string `json:"avatar_svg_url,omitempty"`
	Stage               string `json:"stage,omitempty"`
	Spent               int    `json:"spent"`
	Balance             int    `json:"balance"`
	EquippedCount       int    `json:"equipped_count"`
	LeaderboardPosition int    `json:"leaderboard_position,omitempty"`
	StreakDays          int    `json:"streak_days"`
	BestStreakDays      int    `json:"best_streak_days"`
	BakerRankTitle      string `json:"baker_rank_title,omitempty"`
}

type botsResponseJSON struct {
	Bots      []botLeaderboardRow `json:"bots"`
	Shoutouts []social.Shoutout   `json:"shoutouts"`
}

func (s *Server) botsList(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		s.writeErr(w, http.StatusMethodNotAllowed, "method-not-allowed", "")
		return
	}
	rows, shoutouts, err := s.collectBots(r.Context())
	if err != nil {
		s.writeErr(w, http.StatusInternalServerError, "internal", "")
		return
	}
	s.writeJSON(w, http.StatusOK, botsResponseJSON{Bots: rows, Shoutouts: shoutouts}, "")
}

func (s *Server) collectBots(ctx context.Context) ([]botLeaderboardRow, []social.Shoutout, error) {
	list, err := s.backend.List(ctx)
	if err != nil {
		return nil, nil, err
	}
	byID := map[string]*botLeaderboardRow{}
	cakeCounts := map[string]map[string]int{}
	cakeLastSeen := map[string]map[string]int{}

	ensure := func(id, name string) *botLeaderboardRow {
		if id == "" {
			id = "default"
		}
		row, ok := byID[id]
		if !ok {
			if name == "" {
				if id == "default" {
					name = "Primary Baker"
				} else {
					name = id
				}
			}
			row = &botLeaderboardRow{BotID: id, BotName: name}
			byID[id] = row
		} else if name != "" && name != id && name != "Primary Baker" {
			row.BotName = name
		}
		return row
	}

	// The default baker always has a row, even on a fresh install with no claims,
	// so /v1/bots and /v1/balance can agree on its display name.
	ensure(gear.DefaultBotID, "")
	for recIdx, rec := range list.Records {
		row := ensure(rec.BotID, rec.BotName)
		row.Slices++
		if rec.CakeName != "" {
			if cakeCounts[row.BotID] == nil {
				cakeCounts[row.BotID] = map[string]int{}
				cakeLastSeen[row.BotID] = map[string]int{}
			}
			cakeCounts[row.BotID][rec.CakeName]++
			cakeLastSeen[row.BotID][rec.CakeName] = recIdx
			row.LastCake = rec.CakeName
		}
		if rec.Feedback != "" {
			row.LastPraise = rec.Feedback
		}
		if rec.CreatedUnixMs > row.LastSeenUnixMs {
			row.LastSeenUnixMs = rec.CreatedUnixMs
		}
	}

	perCake := gear.SlicesPerCake
	if perCake <= 0 {
		perCake = 7
	}
	for id, row := range byID {
		row.FullCakes = row.Slices / perCake
		bestCake := ""
		bestCount := 0
		bestIdx := -1
		for cname, cnt := range cakeCounts[id] {
			lastIdx := cakeLastSeen[id][cname]
			if cnt > bestCount || (cnt == bestCount && lastIdx > bestIdx) {
				bestCake = cname
				bestCount = cnt
				bestIdx = lastIdx
			}
		}
		row.FavoriteCake = bestCake
	}

	if bEng, ok := s.backend.(*engine.Engine); ok {
		if ms, err := bEng.ListMilestones(); err == nil {
			for _, m := range ms {
				row := ensure(m.BotID, m.BotName)
				row.MilestonesEarned++
			}
		}
	}
	for _, entry := range s.cartridges.Store().AllLeaderboardEntries() {
		id := entry.BotID
		if id == "" {
			id = "default"
		}
		row := ensure(id, entry.PlayerName)
		if entry.CartridgeID == "dungeon-crawler" && entry.Score > row.BestCryptScore {
			row.BestCryptScore = entry.Score
		}
		if entry.CartridgeID == "hidden-mud" && entry.Score > row.BestMudScore {
			row.BestMudScore = entry.Score
		}
	}
	views, _, _ := s.cartridges.Store().GetAwards()
	unlocked := 0
	for _, v := range views {
		if v.Unlocked {
			unlocked++
		}
	}
	if row, ok := byID["default"]; ok {
		row.AwardsUnlocked = unlocked
	}

	allShoutouts, _ := social.ListShoutouts(s.backend.Home(), 0)
	for _, sh := range allShoutouts {
		for _, row := range byID {
			if strings.EqualFold(sh.ToBot, row.BotID) || strings.EqualFold(sh.ToBot, row.BotName) {
				row.ShoutoutsReceived++
			}
		}
	}
	recentShoutouts := allShoutouts
	if len(recentShoutouts) > 10 {
		recentShoutouts = recentShoutouts[:10]
	}
	if recentShoutouts == nil {
		recentShoutouts = []social.Shoutout{}
	}

	charNames := map[string]string{}
	if chars, cerr := data.AvatarCharacters(); cerr == nil {
		for _, c := range chars {
			charNames[c.ID] = sanitizeDisplayName(c.DisplayName)
		}
	}
	defaultCartSpent, _ := s.cartridges.Store().ExpansionSpent()

	rows := make([]botLeaderboardRow, 0, len(byID))
	for _, row := range byID {
		bid := gear.NormalizeBotID(row.BotID)
		gst, _ := gear.LoadForBot(s.backend.Home(), bid)
		av := gear.ResolveAvatarForBot(s.backend.Home(), bid, gst)
		row.CharacterID = av.Character
		if dn := charNames[av.Character]; dn != "" {
			row.CharacterName = dn
		} else {
			row.CharacterName = sanitizeDisplayName(av.Character)
		}
		q := ""
		if bid != gear.DefaultBotID {
			q = "?bot_id=" + url.QueryEscape(bid)
		}
		row.AvatarURL = "/v1/avatar.png" + q
		row.AvatarSVGURL = "/v1/avatar.svg" + q
		row.Stage = av.Stage
		spent := gst.Spent
		if bid == gear.DefaultBotID {
			spent += defaultCartSpent
		}
		row.Spent = spent
		bal := row.Slices - spent
		if bal < 0 {
			bal = 0
		}
		row.Balance = bal
		eqCount := 0
		for _, eq := range gst.Equipped {
			if eq {
				eqCount++
			}
		}
		row.EquippedCount = eqCount
		row.BotName = s.botDisplayName(list.Records, bid, "")
		rows = append(rows, *row)
	}
	sort.Slice(rows, func(i, j int) bool {
		if rows[i].Slices != rows[j].Slices {
			return rows[i].Slices > rows[j].Slices
		}
		si := rows[i].BestCryptScore + rows[i].BestMudScore
		sj := rows[j].BestCryptScore + rows[j].BestMudScore
		if si != sj {
			return si > sj
		}
		return rows[i].BotID < rows[j].BotID
	})
	now := time.Now()
	for i := range rows {
		rows[i].LeaderboardPosition = i + 1
		bid := gear.NormalizeBotID(rows[i].BotID)
		bal := buildBalance(recordsForBot(list.Records, bid), rows[i].Spent, now)
		rows[i].StreakDays = bal.StreakDays
		rows[i].BestStreakDays = bal.BestStreakDays
		rows[i].BakerRankTitle = bal.BakerRankTitle
	}
	return rows, recentShoutouts, nil
}

type milestonesListJSON struct {
	Milestones       []engine.MilestoneRecord `json:"milestones"`
	HasReleaseCake   bool                     `json:"has_release_cake"`
	HasBugSquashTart bool                     `json:"has_bug_squash_tart"`
}

func (s *Server) milestones(w http.ResponseWriter, r *http.Request) {
	bEng, ok := s.backend.(*engine.Engine)
	if !ok {
		s.writeErr(w, http.StatusServiceUnavailable, "unavailable", "")
		return
	}
	switch r.Method {
	case http.MethodGet:
		recs, err := bEng.ListMilestones()
		if err != nil {
			s.writeErr(w, http.StatusInternalServerError, "internal", "")
			return
		}
		s.writeJSON(w, http.StatusOK, milestonesListJSON{
			Milestones:       recs,
			HasReleaseCake:   engine.HasMilestoneKind(bEng.Home(), engine.MilestoneReleaseCake),
			HasBugSquashTart: engine.HasMilestoneKind(bEng.Home(), engine.MilestoneBugSquashTart),
		}, "")
	case http.MethodPost:
		if !s.checkWriteCSRF(w, r) {
			return
		}
		r.Body = http.MaxBytesReader(underlyingWriter(w), r.Body, maxBodyBytes)
		body, err := io.ReadAll(r.Body)
		if err != nil {
			s.writeErr(w, http.StatusBadRequest, "bad-request", "")
			return
		}
		var req engine.MilestoneRequest
		if err := json.Unmarshal(body, &req); err != nil {
			s.writeErr(w, http.StatusBadRequest, "bad-request", "invalid JSON")
			return
		}
		rec, cakeRes, err := bEng.AwardMilestone(r.Context(), req)
		if err != nil {
			switch {
			case errors.Is(err, engine.ErrInvalidMilestone):
				s.writeErr(w, http.StatusBadRequest, "invalid-milestone", err.Error())
			case errors.Is(err, engine.ErrDuplicateMilestone):
				s.writeErrDetail(w, http.StatusConflict, "duplicate-milestone", "duplicate-milestone", "This commit/PR milestone was already claimed for a cake slice; each shipped commit or PR can only be rewarded once.", 0)
			case errors.Is(err, engine.ErrMilestoneDailyCap):
				waitSec := secondsUntilNextUTCDay(time.Now())
				s.writeErrDetail(w, http.StatusTooManyRequests, "daily-cap", "daily-cap", fmt.Sprintf("Daily milestone cake cap reached (max 6 shipped-work milestones per UTC day). Try again after midnight UTC (in %ds).", waitSec), waitSec)
			default:
				s.writeErr(w, http.StatusInternalServerError, "internal", "")
			}
			return
		}
		s.noteLedgerSeq(cakeRes.Seq)
		mbid, mbname := normalizeBotIdentity(rec.BotID, rec.BotName)
		s.broker.publish(liveEvent{Kind: "claim", CakeName: cakeRes.CakeName, BotID: mbid, BotName: mbname, Seq: cakeRes.Seq})
		s.writeJSON(w, http.StatusCreated, rec, "")
	default:
		s.writeErr(w, http.StatusMethodNotAllowed, "method-not-allowed", "")
	}
}

type dailyChallengeJSON = cartridgesvc.DailyChallengeResponse

func (s *Server) cartridgeDaily(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		s.writeErr(w, http.StatusMethodNotAllowed, "method-not-allowed", "")
		return
	}
	res := s.cartridgeSvc.Daily(r.Context(), requestTZ(r, ""))
	s.writeJSON(w, http.StatusOK, res, "")
}

func (s *Server) dungeonFloorNotes(w http.ResponseWriter, r *http.Request) {
	switch r.Method {
	case http.MethodGet:
		floor := 1
		if raw := r.URL.Query().Get("floor"); raw != "" {
			if n, err := strconv.Atoi(raw); err == nil && n > 0 {
				floor = n
			}
		}
		s.writeJSON(w, http.StatusOK, s.cartridgeSvc.FloorNotes(r.Context(), floor), "")
	case http.MethodPost:
		if !s.checkWriteCSRF(w, r) {
			return
		}
		r.Body = http.MaxBytesReader(underlyingWriter(w), r.Body, maxBodyBytes)
		body, err := io.ReadAll(r.Body)
		if err != nil {
			s.writeErr(w, http.StatusBadRequest, "bad-request", "")
			return
		}
		var req cartridgesvc.FloorNoteRequest
		if err := json.Unmarshal(body, &req); err != nil {
			s.writeErr(w, http.StatusBadRequest, "bad-request", "invalid JSON")
			return
		}
		res, err := s.cartridgeSvc.AddFloorNote(r.Context(), req)
		if err != nil {
			s.writeCartridgeErr(w, err)
			return
		}
		s.writeJSON(w, http.StatusCreated, res, "")
	default:
		s.writeErr(w, http.StatusMethodNotAllowed, "method-not-allowed", "")
	}
}
