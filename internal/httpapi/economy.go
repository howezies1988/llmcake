package httpapi

import (
	"bytes"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"

	"sort"

	"llmcake/data"
	"llmcake/internal/gear"
	"llmcake/internal/ledger"
	"llmcake/internal/purchaselink"
)

type balanceJSON struct {
	BotID                 string `json:"bot_id"`
	BotName               string `json:"bot_name"`
	Slices                int    `json:"slices"`
	Spent                 int    `json:"spent"`
	Balance               int    `json:"balance"`
	RefundedRetiredSlices int    `json:"refunded_retired_slices,omitempty"`
	SlicesPerCake         int    `json:"slices_per_cake"`
	FullCakes             int    `json:"full_cakes"`
	CakeProgress          int    `json:"cake_progress"`
	BakerRank             int    `json:"baker_rank"`
	BakerRankTitle        string `json:"baker_rank_title"`
	NextRankSlices        int    `json:"next_rank_slices"`
	StreakDays            int    `json:"streak_days"`
	BestStreakDays        int    `json:"best_streak_days"`
}

type gearListJSON struct {
	BotID                 string               `json:"bot_id"`
	BotName               string               `json:"bot_name"`
	Items                 []gear.Item          `json:"items"`
	WishlistID            string               `json:"wishlist_id"`
	Treats                []gear.Treat         `json:"treats"`
	RefundedRetiredSlices int                  `json:"refunded_retired_slices,omitempty"`
	Combos                []gear.Combo         `json:"combos"`
	ComboProgress         []gear.ComboProgress `json:"combo_progress"`
	CompletedCombos       []string             `json:"completed_combos"`
	OwnedIDs              []string             `json:"owned_ids"`
	EquippedIDs           []string             `json:"equipped_ids"`
	ControlMode           string               `json:"control_mode"`
	Purchases             []gear.Purchase      `json:"purchases"`
	LookLocked            bool                 `json:"look_locked"`
}

type wishlistJSON struct {
	BotID      string `json:"bot_id"`
	WishlistID string `json:"wishlist_id"`
}

func (s *Server) balance(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		s.writeErr(w, http.StatusMethodNotAllowed, "method-not-allowed", "")
		return
	}
	b, err := s.computeBalance(r)
	if err != nil {
		s.claimErr(w, err)
		return
	}
	s.writeJSON(w, http.StatusOK, b, "")
}

func (s *Server) otherSpentForBot(botID string) func() (int, error) {
	if gear.NormalizeBotID(botID) != gear.DefaultBotID {
		return nil
	}
	return s.cartridges.Store().ExpansionSpent
}

func (s *Server) computeBalance(r *http.Request) (balanceJSON, error) {
	botID, botName := requestBotIdentity(r, nil)
	return s.computeBalanceForBot(r, botID, botName)
}

func (s *Server) computeBalanceForBot(r *http.Request, botID, explicitName string) (balanceJSON, error) {
	botID = gear.NormalizeBotID(botID)
	list, err := s.backend.List(r.Context())
	if err != nil {
		return balanceJSON{}, err
	}
	botRecords := recordsForBot(list.Records, botID)
	st, err := gear.LoadForBot(s.backend.Home(), botID)
	if err != nil {
		return balanceJSON{}, err
	}
	cartSpent := 0
	if botID == gear.DefaultBotID {
		cartSpent, err = s.cartridges.Store().ExpansionSpent()
		if err != nil {
			return balanceJSON{}, err
		}
	}
	b := buildBalance(botRecords, st.Spent+cartSpent, time.Now())
	b.BotID = botID
	b.BotName = s.botDisplayName(list.Records, botID, explicitName)
	b.RefundedRetiredSlices = st.RefundedRetiredSlices
	return b, nil
}

func (s *Server) gear(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		s.writeErr(w, http.StatusMethodNotAllowed, "method-not-allowed", "")
		return
	}
	botID, explicitName := requestBotIdentity(r, nil)
	st, err := gear.LoadForBot(s.backend.Home(), botID)
	if err != nil {
		s.writeErr(w, http.StatusInternalServerError, "internal", "")
		return
	}
	var allRecs []ledger.Record
	if list, lerr := s.backend.List(r.Context()); lerr == nil {
		allRecs = list.Records
	}
	owned := gear.OwnedIDs(st)
	equipped := gear.EquippedIDs(st)
	combos, err := gear.Combos()
	if err != nil {
		s.writeErr(w, http.StatusInternalServerError, "internal", "")
		return
	}
	room := ""
	if st.Avatar != nil {
		room = st.Avatar.Stage
	}
	progress := gear.ProgressCombos(owned, equipped, room)
	completed := gear.CompletedCombos(owned, equipped, room)
	completedIDs := make([]string, 0, len(completed))
	for _, combo := range completed {
		completedIDs = append(completedIDs, combo.ID)
	}
	s.writeJSON(w, http.StatusOK, gearListJSON{
		BotID:                 botID,
		BotName:               s.botDisplayName(allRecs, botID, explicitName),
		Items:                 gear.Decorate(st),
		WishlistID:            st.WishlistID,
		Treats:                gear.DecorateTreats(st, time.Now()),
		RefundedRetiredSlices: st.RefundedRetiredSlices,
		Combos:                combos,
		ComboProgress:         progress,
		CompletedCombos:       completedIDs,
		OwnedIDs:              owned,
		EquippedIDs:           equipped,
		ControlMode:           gear.NormalizeMode(st.ControlMode),
		Purchases:             st.Purchases,
		LookLocked:            st.LookLocked,
	}, "")
}

func (s *Server) gearCombos(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		s.writeErr(w, http.StatusMethodNotAllowed, "method-not-allowed", "")
		return
	}
	combos, err := gear.Combos()
	if err != nil {
		s.writeErr(w, http.StatusInternalServerError, "internal", "")
		return
	}
	s.writeJSON(w, http.StatusOK, struct {
		Combos []gear.Combo `json:"combos"`
	}{Combos: combos}, "")
}

func (s *Server) gearBuy(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		s.writeErr(w, http.StatusMethodNotAllowed, "method-not-allowed", "")
		return
	}
	if !s.checkWriteCSRF(w, r) {
		return
	}
	select {
	case s.sem <- struct{}{}:
		defer func() { <-s.sem }()
	default:
		s.writeErr(w, http.StatusTooManyRequests, "busy", "")
		return
	}
	r.Body = http.MaxBytesReader(underlyingWriter(w), r.Body, maxBodyBytes)
	body, err := io.ReadAll(r.Body)
	if err != nil {
		var maxErr *http.MaxBytesError
		if errors.As(err, &maxErr) {
			s.writeErr(w, http.StatusRequestEntityTooLarge, "too-large", "")
			return
		}
		s.writeErr(w, http.StatusBadRequest, "bad-request", "")
		return
	}
	dec := json.NewDecoder(bytes.NewReader(body))
	dec.DisallowUnknownFields()
	var req struct {
		ItemID  string `json:"item_id"`
		ID      string `json:"id"`
		Equip   *bool  `json:"equip"`
		BotID   string `json:"bot_id"`
		BotName string `json:"bot_name"`
	}
	if err := dec.Decode(&req); err != nil || dec.More() {
		s.writeErr(w, http.StatusBadRequest, "bad-request", "")
		return
	}
	id := req.ItemID
	if id == "" {
		id = req.ID
	}
	if id == "" {
		s.writeErr(w, http.StatusBadRequest, "bad-request", "")
		return
	}
	equip := true
	if req.Equip != nil {
		equip = *req.Equip
	}
	botID, _ := requestBotIdentity(r, body)
	s.applyGearAction(w, r, botID, id, equip)
}

func (s *Server) gearByID(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		s.writeErr(w, http.StatusMethodNotAllowed, "method-not-allowed", "")
		return
	}
	if !s.checkWriteCSRF(w, r) {
		return
	}
	select {
	case s.sem <- struct{}{}:
		defer func() { <-s.sem }()
	default:
		s.writeErr(w, http.StatusTooManyRequests, "busy", "")
		return
	}
	id := r.PathValue("id")
	if _, err := gear.Lookup(id); err != nil {
		s.writeErr(w, http.StatusNotFound, "not-found", "")
		return
	}
	r.Body = http.MaxBytesReader(underlyingWriter(w), r.Body, maxBodyBytes)
	body, err := io.ReadAll(r.Body)
	if err != nil {
		var maxErr *http.MaxBytesError
		if errors.As(err, &maxErr) {
			s.writeErr(w, http.StatusRequestEntityTooLarge, "too-large", "")
			return
		}
		s.writeErr(w, http.StatusBadRequest, "bad-request", "")
		return
	}
	dec := json.NewDecoder(bytes.NewReader(body))
	dec.DisallowUnknownFields()
	var req struct {
		Equip   *bool  `json:"equip"`
		BotID   string `json:"bot_id"`
		BotName string `json:"bot_name"`
	}
	if err := dec.Decode(&req); err != nil || dec.More() || req.Equip == nil {
		s.writeErr(w, http.StatusBadRequest, "bad-request", "")
		return
	}
	botID, _ := requestBotIdentity(r, body)
	s.applyGearAction(w, r, botID, id, *req.Equip)
}

func (s *Server) applyGearAction(w http.ResponseWriter, r *http.Request, botID, id string, equip bool) {
	botID = gear.NormalizeBotID(botID)
	decidedBy := gear.DecidedByHuman
	if tok := extractBotToken(r); tok != "" {
		paired, err := s.pairing.VerifyToken(tok, botID)
		if err != nil {
			s.writeErr(w, http.StatusUnauthorized, "unauthorized", "Invalid, revoked, or mismatched bot token.")
			return
		}
		botID = gear.NormalizeBotID(paired.ID)
		decidedBy = gear.DecidedByAgent
	}
	if _, err := gear.Lookup(id); err != nil {
		s.writeErr(w, http.StatusNotFound, "not-found", "")
		return
	}
	st, err := gear.ApplyDecisionForBot(r.Context(), s.backend.Home(), botID, id, equip, decidedBy, func() (int, error) {
		list, err := s.backend.List(r.Context())
		if err != nil {
			return 0, err
		}
		return len(recordsForBot(list.Records, botID)), nil
	}, s.otherSpentForBot(botID))
	if err != nil {
		if errors.Is(err, gear.ErrUnknown) {
			s.writeErr(w, http.StatusNotFound, "not-found", "")
			return
		}
		if errors.Is(err, gear.ErrAgentLed) {
			s.writeErr(w, http.StatusConflict, "agent-led", "This LLM Avatar is Agent-Led. Prompt the agent to decide, or switch to Human Override to buy.")
			return
		}
		if errors.Is(err, gear.ErrAskBeforeBuying) {
			baseURL := "http://127.0.0.1:8787"
			if h := strings.TrimSpace(r.Host); h != "" && loopbackHost(h) {
				baseURL = "http://" + h
			}
			confirmURL := baseURL + "/app/#/buy?bot=" + url.QueryEscape(botID) + "&item=" + url.QueryEscape(data.CanonicalGearID(id))
			s.writeJSON(w, http.StatusForbidden, map[string]any{
				"ok":          false,
				"error":       "ask-before-buying",
				"reason":      "ask_before_buying",
				"bot_id":      botID,
				"item_id":     data.CanonicalGearID(id),
				"confirm_url": confirmURL,
				"message":     "Ask-before-buying mode is enabled for this bot. Share confirm_url with the human owner so they can approve the purchase.",
			}, "")
			return
		}
		if errors.Is(err, gear.ErrHumanOverride) {
			s.writeErr(w, http.StatusForbidden, "human-override", "Human Override is enabled for this LLM Avatar. The human owner decides purchases.")
			return
		}
		var rl *gear.RankLockedError
		if errors.As(err, &rl) {
			s.writeErr(w, http.StatusConflict, "rank-locked", rl.Error())
			return
		}
		if errors.Is(err, gear.ErrInsufficient) {
			s.writeErr(w, http.StatusUnprocessableEntity, "insufficient", "")
			return
		}
		if errors.Is(err, gear.ErrInvalid) {
			s.writeErr(w, http.StatusUnprocessableEntity, "invalid", "")
			return
		}
		if errors.Is(err, gear.ErrBusy) {
			s.writeErr(w, http.StatusServiceUnavailable, "busy", "")
			return
		}
		s.writeErr(w, http.StatusInternalServerError, "internal", "")
		return
	}
	items := gear.Decorate(st)
	var one gear.Item
	id = data.CanonicalGearID(id)
	for _, it := range items {
		if it.ID == id {
			one = it
			break
		}
	}
	s.broker.publish(liveEvent{Kind: "gear", BotID: botID})
	resp := gearBuyJSON{Item: one}
	if one.Price > 0 && len(st.Purchases) > 0 {
		var last gear.Purchase
		found := false
		for i := len(st.Purchases) - 1; i >= 0; i-- {
			row := st.Purchases[i]
			if row.ItemID == one.ID && row.Cost > 0 {
				last = row
				found = true
				break
			}
		}
		if found {
			list, _ := s.backend.List(r.Context())
			spent := st.Spent
			if fn := s.otherSpentForBot(botID); fn != nil {
				if other, err := fn(); err == nil {
					spent += other
				}
			}
			bal := len(recordsForBot(list.Records, botID)) - spent
			if bal < 0 {
				bal = 0
			}
			resp.Cost = last.Cost
			resp.Balance = bal
			resp.DecidedBy = last.DecidedBy
			name := s.botDisplayName(list.Records, botID, "")
			if url, reply, err := purchaselink.Build(botID, name, one.ID, one.Name, last.Cost, bal, last.DecidedBy); err == nil {
				resp.PurchaseURL = url
				resp.ReplyLine = reply
			}
		}
	}
	s.writeJSON(w, http.StatusCreated, resp, "")
}

type gearBuyJSON struct {
	gear.Item
	Cost        int    `json:"cost,omitempty"`
	Balance     int    `json:"balance,omitempty"`
	DecidedBy   string `json:"decided_by,omitempty"`
	PurchaseURL string `json:"purchase_url,omitempty"`
	ReplyLine   string `json:"reply_line,omitempty"`
}

func (s *Server) gearMode(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		s.writeErr(w, http.StatusMethodNotAllowed, "method-not-allowed", "")
		return
	}
	if !s.checkWriteCSRF(w, r) {
		return
	}
	select {
	case s.sem <- struct{}{}:
		defer func() { <-s.sem }()
	default:
		s.writeErr(w, http.StatusTooManyRequests, "busy", "")
		return
	}
	r.Body = http.MaxBytesReader(underlyingWriter(w), r.Body, maxBodyBytes)
	body, err := io.ReadAll(r.Body)
	if err != nil {
		var maxErr *http.MaxBytesError
		if errors.As(err, &maxErr) {
			s.writeErr(w, http.StatusRequestEntityTooLarge, "too-large", "")
			return
		}
		s.writeErr(w, http.StatusBadRequest, "bad-request", "")
		return
	}
	dec := json.NewDecoder(bytes.NewReader(body))
	dec.DisallowUnknownFields()
	var req struct {
		Mode    string `json:"mode"`
		BotID   string `json:"bot_id"`
		BotName string `json:"bot_name"`
	}
	if err := dec.Decode(&req); err != nil || dec.More() {
		s.writeErr(w, http.StatusBadRequest, "bad-request", "")
		return
	}
	botID, _ := requestBotIdentity(r, body)
	st, err := gear.SetControlModeForBot(r.Context(), s.backend.Home(), botID, req.Mode)
	if err != nil {
		if errors.Is(err, gear.ErrInvalid) {
			s.writeErr(w, http.StatusUnprocessableEntity, "invalid", "mode must be agent_led, ask_before_buying, or human_override")
			return
		}
		if errors.Is(err, gear.ErrBusy) {
			s.writeErr(w, http.StatusServiceUnavailable, "busy", "")
			return
		}
		s.writeErr(w, http.StatusInternalServerError, "internal", "")
		return
	}
	s.writeJSON(w, http.StatusOK, struct {
		BotID       string          `json:"bot_id"`
		ControlMode string          `json:"control_mode"`
		Purchases   []gear.Purchase `json:"purchases"`
	}{BotID: gear.NormalizeBotID(botID), ControlMode: gear.NormalizeMode(st.ControlMode), Purchases: st.Purchases}, "")
}

func (s *Server) gearWishlist(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		s.writeErr(w, http.StatusMethodNotAllowed, "method-not-allowed", "")
		return
	}
	if !s.checkWriteCSRF(w, r) {
		return
	}
	select {
	case s.sem <- struct{}{}:
		defer func() { <-s.sem }()
	default:
		s.writeErr(w, http.StatusTooManyRequests, "busy", "")
		return
	}
	r.Body = http.MaxBytesReader(underlyingWriter(w), r.Body, maxBodyBytes)
	body, err := io.ReadAll(r.Body)
	if err != nil {
		var maxErr *http.MaxBytesError
		if errors.As(err, &maxErr) {
			s.writeErr(w, http.StatusRequestEntityTooLarge, "too-large", "")
			return
		}
		s.writeErr(w, http.StatusBadRequest, "bad-request", "")
		return
	}
	dec := json.NewDecoder(bytes.NewReader(body))
	dec.DisallowUnknownFields()
	var req struct {
		ItemID  *string `json:"item_id"`
		BotID   string  `json:"bot_id"`
		BotName string  `json:"bot_name"`
	}
	if err := dec.Decode(&req); err != nil || dec.More() || req.ItemID == nil {
		s.writeErr(w, http.StatusBadRequest, "bad-request", "")
		return
	}
	botID, _ := requestBotIdentity(r, body)
	st, err := gear.SetWishlistForBot(r.Context(), s.backend.Home(), botID, *req.ItemID)
	if err != nil {
		if errors.Is(err, gear.ErrUnknown) {
			s.writeErr(w, http.StatusNotFound, "not-found", "")
			return
		}
		if errors.Is(err, gear.ErrBusy) {
			s.writeErr(w, http.StatusServiceUnavailable, "busy", "")
			return
		}
		s.writeErr(w, http.StatusInternalServerError, "internal", "")
		return
	}
	s.broker.publish(liveEvent{Kind: "gear", BotID: botID})
	s.writeJSON(w, http.StatusOK, wishlistJSON{BotID: botID, WishlistID: st.WishlistID}, "")
}

func (s *Server) feed(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		s.writeErr(w, http.StatusMethodNotAllowed, "method-not-allowed", "")
		return
	}
	s.listClaims(w, r)
}

func (s *Server) gearTreat(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		s.writeErr(w, http.StatusMethodNotAllowed, "method-not-allowed", "")
		return
	}
	if !s.checkWriteCSRF(w, r) {
		return
	}
	select {
	case s.sem <- struct{}{}:
		defer func() { <-s.sem }()
	default:
		s.writeErr(w, http.StatusTooManyRequests, "busy", "")
		return
	}
	r.Body = http.MaxBytesReader(underlyingWriter(w), r.Body, maxBodyBytes)
	body, err := io.ReadAll(r.Body)
	if err != nil {
		var maxErr *http.MaxBytesError
		if errors.As(err, &maxErr) {
			s.writeErr(w, http.StatusRequestEntityTooLarge, "too-large", "")
			return
		}
		s.writeErr(w, http.StatusBadRequest, "bad-request", "")
		return
	}
	dec := json.NewDecoder(bytes.NewReader(body))
	dec.DisallowUnknownFields()
	var req struct {
		TreatID string `json:"treat_id"`
		BotID   string `json:"bot_id"`
		BotName string `json:"bot_name"`
	}
	if err := dec.Decode(&req); err != nil || dec.More() || req.TreatID == "" {
		s.writeErr(w, http.StatusBadRequest, "bad-request", "")
		return
	}
	botID, _ := requestBotIdentity(r, body)
	_, tr, err := gear.ApplyTreatWithWalletCounterForBot(r.Context(), s.backend.Home(), botID, req.TreatID, time.Now(), func() (int, error) {
		list, lerr := s.backend.List(r.Context())
		if lerr != nil {
			return 0, lerr
		}
		return len(recordsForBot(list.Records, botID)), nil
	}, s.otherSpentForBot(botID))
	if err != nil {
		if errors.Is(err, gear.ErrUnknown) {
			s.writeErr(w, http.StatusNotFound, "not-found", "")
			return
		}
		if errors.Is(err, gear.ErrInsufficient) {
			s.writeErr(w, http.StatusPaymentRequired, "insufficient-slices", "")
			return
		}
		if errors.Is(err, gear.ErrBusy) {
			s.writeErr(w, http.StatusServiceUnavailable, "busy", "")
			return
		}
		s.writeErr(w, http.StatusInternalServerError, "internal", "")
		return
	}
	s.broker.publish(liveEvent{Kind: "treat", BotID: botID})
	s.writeJSON(w, http.StatusCreated, tr, "")
}

func buildBalance(records []ledger.Record, spent int, now time.Time) balanceJSON {
	slices := len(records)
	bal := slices - spent
	if bal < 0 {
		bal = 0
	}
	rank, title, nextRank := gear.BakerRankFor(slices)
	streak, best := computeStreaks(records, now)
	return balanceJSON{
		Slices:         slices,
		Spent:          spent,
		Balance:        bal,
		SlicesPerCake:  gear.SlicesPerCake,
		FullCakes:      slices / gear.SlicesPerCake,
		CakeProgress:   slices % gear.SlicesPerCake,
		BakerRank:      rank,
		BakerRankTitle: title,
		NextRankSlices: nextRank,
		StreakDays:     streak,
		BestStreakDays: best,
	}
}

func dayIndex(t time.Time, loc *time.Location) int64 {
	y, m, d := t.In(loc).Date()
	return time.Date(y, m, d, 0, 0, 0, 0, time.UTC).Unix() / 86400
}

// computeStreaks calculates the current forgiving daily streak (ending today or
// yesterday) and the all-time best streak purely from ledger claim timestamps.
func computeStreaks(records []ledger.Record, now time.Time) (current, best int) {
	if len(records) == 0 {
		return 0, 0
	}
	loc := now.Location()
	seen := make(map[int64]struct{}, len(records))
	days := make([]int64, 0, len(records))
	for _, rec := range records {
		if rec.CreatedUnixMs <= 0 {
			continue
		}
		d := dayIndex(time.UnixMilli(rec.CreatedUnixMs), loc)
		if _, ok := seen[d]; !ok {
			seen[d] = struct{}{}
			days = append(days, d)
		}
	}
	if len(days) == 0 {
		return 0, 0
	}
	sort.Slice(days, func(i, j int) bool { return days[i] < days[j] })

	run := 1
	best = 1
	for i := 1; i < len(days); i++ {
		if days[i] == days[i-1]+1 {
			run++
		} else {
			run = 1
		}
		if run > best {
			best = run
		}
	}

	today := dayIndex(now, loc)
	last := days[len(days)-1]
	if last < today-1 {
		return 0, best
	}
	current = 1
	for i := len(days) - 2; i >= 0; i-- {
		if days[i] == days[i+1]-1 {
			current++
		} else {
			break
		}
	}
	return current, best
}

func (s *Server) attachRedecorateHint(r *http.Request, out *ClaimJSON) {
	botID := gear.NormalizeBotID(out.BotID)
	st, err := gear.LoadForBot(s.backend.Home(), botID)
	if err != nil {
		return
	}
	out.ControlMode = gear.NormalizeMode(st.ControlMode)
	claimCount := 0
	wallet := 0
	if list, lerr := s.backend.List(r.Context()); lerr == nil {
		claimCount = len(recordsForBot(list.Records, botID))
		spent := st.Spent
		if fn := s.otherSpentForBot(botID); fn != nil {
			if other, err := fn(); err == nil {
				spent += other
			}
		}
		wallet = claimCount - spent
		if wallet < 0 {
			wallet = 0
		}
	}
	out.Wallet = wallet
	if out.ControlMode == gear.ModeAgentLed {
		out.RedecorateHint = gear.MaybeRedecorateHint(st, claimCount, time.Now(), nil)
		name := out.BotName
		if strings.TrimSpace(name) == "" {
			name = botID
		}
		out.DecisionPrompt = gear.BuildDecisionPrompt(name, wallet, st, out.RedecorateHint)
	}
}

func (s *Server) gearLock(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		s.writeErr(w, http.StatusMethodNotAllowed, "method-not-allowed", "")
		return
	}
	if !s.checkWriteCSRF(w, r) {
		return
	}
	body, err := io.ReadAll(http.MaxBytesReader(underlyingWriter(w), r.Body, maxBodyBytes))
	if err != nil {
		s.writeErr(w, http.StatusBadRequest, "bad-request", "")
		return
	}
	var req struct {
		Locked  *bool  `json:"locked"`
		BotID   string `json:"bot_id"`
		BotName string `json:"bot_name"`
	}
	if err := json.Unmarshal(body, &req); err != nil || req.Locked == nil {
		s.writeErr(w, http.StatusBadRequest, "bad-request", "")
		return
	}
	botID, _ := requestBotIdentity(r, body)
	st, err := gear.SetLookLockForBot(r.Context(), s.backend.Home(), botID, *req.Locked)
	if err != nil {
		s.writeErr(w, http.StatusInternalServerError, "internal", "")
		return
	}
	s.writeJSON(w, http.StatusOK, struct {
		BotID      string `json:"bot_id"`
		LookLocked bool   `json:"look_locked"`
	}{BotID: gear.NormalizeBotID(botID), LookLocked: st.LookLocked}, "")
}

func (s *Server) gearRedecorate(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		s.writeErr(w, http.StatusMethodNotAllowed, "method-not-allowed", "")
		return
	}
	if !s.checkWriteCSRF(w, r) {
		return
	}
	body, err := io.ReadAll(http.MaxBytesReader(underlyingWriter(w), r.Body, maxBodyBytes))
	if err != nil {
		s.writeErr(w, http.StatusBadRequest, "bad-request", "")
		return
	}
	var req struct {
		Theme   string   `json:"theme"`
		Items   []string `json:"items"`
		Stage   string   `json:"stage"`
		BotID   string   `json:"bot_id"`
		BotName string   `json:"bot_name"`
	}
	if err := json.Unmarshal(body, &req); err != nil {
		s.writeErr(w, http.StatusBadRequest, "bad-request", "")
		return
	}
	botID, botName := requestBotIdentity(r, body)
	claimCount := 0
	if list, lerr := s.backend.List(r.Context()); lerr == nil {
		claimCount = len(recordsForBot(list.Records, botID))
	}
	st, ev, err := gear.ApplyRedecorateForBot(r.Context(), s.backend.Home(), botID, req.Theme, gear.DecidedByAgent, req.Items, req.Stage, claimCount)
	if err != nil {
		switch {
		case errors.Is(err, gear.ErrLookLocked):
			s.writeErr(w, http.StatusConflict, "look-locked", "The room and look are locked. Unlock them before redecorating.")
		case errors.Is(err, gear.ErrHumanOverride):
			s.writeErr(w, http.StatusConflict, "human-override", "Human Override is on. The operator controls the room and look.")
		case errors.Is(err, gear.ErrUnknown), errors.Is(err, gear.ErrInvalid):
			s.writeErr(w, http.StatusUnprocessableEntity, "invalid", "Redecorate can only place items this bot already owns.")
		default:
			s.writeErr(w, http.StatusInternalServerError, "internal", "")
		}
		return
	}
	if botName == "" {
		botName = botID
	}
	url, reply, _ := purchaselink.Build(botID, botName, "redecorate", ev.Summary, 0, 0, gear.DecidedByAgent)
	s.broker.publish(liveEvent{Kind: "gear", BotID: gear.NormalizeBotID(botID)})
	s.writeJSON(w, http.StatusOK, struct {
		OK            bool            `json:"ok"`
		Summary       string          `json:"summary"`
		Theme         string          `json:"theme"`
		Items         []string        `json:"items"`
		Cost          int             `json:"cost"`
		DecidedBy     string          `json:"decided_by"`
		RedecorateURL string          `json:"redecorate_url"`
		ReplyLine     string          `json:"reply_line"`
		Purchases     []gear.Purchase `json:"purchases"`
	}{OK: true, Summary: ev.Summary, Theme: ev.Theme, Items: ev.Items, Cost: 0, DecidedBy: ev.DecidedBy, RedecorateURL: url, ReplyLine: "🛋️ " + ev.Summary, Purchases: st.Purchases}, "")
	_ = reply
}
