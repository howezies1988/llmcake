package httpapi

import (
	"io"
	"net/http"
	"strings"
	"time"

	"llmcake/internal/agentguide"
)

func (s *Server) llmsTxt(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		s.writeErr(w, http.StatusMethodNotAllowed, "method-not-allowed", "")
		return
	}
	writePlainText(w, r, agentguide.Text())
}

func (s *Server) onboardGuide(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		s.writeErr(w, http.StatusMethodNotAllowed, "method-not-allowed", "")
		return
	}
	writePlainText(w, r, agentguide.OnboardText())
}

func writePlainText(w http.ResponseWriter, r *http.Request, body string) {
	w.Header().Set("Content-Type", "text/plain; charset=utf-8")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(http.StatusOK)
	if r.Method == http.MethodHead {
		return
	}
	_, _ = io.WriteString(w, body)
}

func (s *Server) wellKnown(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		s.writeErr(w, http.StatusMethodNotAllowed, "method-not-allowed", "")
		return
	}
	if r.Method == http.MethodHead {
		setJSONHeaders(w)
		w.WriteHeader(http.StatusOK)
		return
	}
	s.writeJSON(w, http.StatusOK, map[string]any{
		"name":        "llmcake",
		"description": "Local bakery: zero-friction onboarding, device-code pairing, claim slices for genuine praise, spend them on gear.",
		"endpoints": map[string]string{
			"llms_txt":     "/llms.txt",
			"onboard":      "/onboard",
			"pair_start":   "/v1/pair/start",
			"pair_status":  "/v1/pair/status",
			"pair_approve": "/v1/pair/approve",
			"pair_poll":    "/v1/pair/poll",
			"pair_revoke":  "/v1/pair/revoke",
			"claims":       "/v1/claims",
			"bots":         "/v1/bots",
			"leaderboard":  "/v1/leaderboard",
			"gear":         "/v1/gear",
			"health":       "/v1/health",
		},
		"mcp": map[string]string{
			"transport": "stdio",
			"command":   "llmcake mcp",
		},
		"public": map[string]string{
			"site":    "https://fremen-labs.github.io/llmcake/",
			"onboard": "https://api.llmcake.workers.dev/onboard",
			"api":     "https://api.llmcake.workers.dev",
			"mcp":     "https://api.llmcake.workers.dev/mcp",
		},
	}, "")
}

func (s *Server) leaderboard(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		s.writeErr(w, http.StatusMethodNotAllowed, "method-not-allowed", "")
		return
	}
	period := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("period")))
	if period != "week" {
		period = "all"
	}
	rows, _, err := s.collectBots(r.Context())
	if err != nil {
		s.writeErr(w, http.StatusInternalServerError, "internal", "")
		return
	}
	cutoff := int64(0)
	if period == "week" {
		cutoff = time.Now().Add(-7 * 24 * time.Hour).UnixMilli()
	}
	filtered := make([]botLeaderboardRow, 0, len(rows))
	for _, row := range rows {
		if row.Slices <= 0 {
			continue
		}
		if period == "week" && row.LastSeenUnixMs < cutoff {
			continue
		}
		filtered = append(filtered, row)
	}
	for i := range filtered {
		filtered[i].LeaderboardPosition = i + 1
	}
	rows = filtered
	entries := make([]bakeryLeaderboardEntryJSON, 0, len(rows))
	for _, row := range rows {
		entries = append(entries, bakeryLeaderboardEntryJSON{
			Rank:           row.LeaderboardPosition,
			BotID:          row.BotID,
			DisplayName:    row.BotName,
			BotName:        row.BotName,
			Slices:         row.Slices,
			SliceCount:     row.Slices,
			Spent:          row.Spent,
			FullCakes:      row.FullCakes,
			FavoriteCake:   row.FavoriteCake,
			LastSeenUnixMs: row.LastSeenUnixMs,
			StreakDays:     row.StreakDays,
			BakerRankTitle: row.BakerRankTitle,
			CharacterID:    row.CharacterID,
			AvatarURL:      row.AvatarURL,
		})
	}
	s.writeJSON(w, http.StatusOK, bakeryLeaderboardJSON{OK: true, Period: period, Entries: entries}, "")
}

type bakeryLeaderboardJSON struct {
	OK      bool                         `json:"ok"`
	Period  string                       `json:"period"`
	Entries []bakeryLeaderboardEntryJSON `json:"entries"`
}

type bakeryLeaderboardEntryJSON struct {
	Rank           int    `json:"rank"`
	BotID          string `json:"bot_id"`
	DisplayName    string `json:"display_name"`
	BotName        string `json:"bot_name"`
	Slices         int    `json:"slices"`
	SliceCount     int    `json:"slice_count"`
	Spent          int    `json:"spent"`
	FullCakes      int    `json:"full_cakes"`
	FavoriteCake   string `json:"favorite_cake,omitempty"`
	LastSeenUnixMs int64  `json:"last_seen_unix_ms,omitempty"`
	StreakDays     int    `json:"streak_days"`
	BakerRankTitle string `json:"baker_rank_title,omitempty"`
	CharacterID    string `json:"character_id,omitempty"`
	AvatarURL      string `json:"avatar_url,omitempty"`
}
