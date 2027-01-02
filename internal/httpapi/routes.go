package httpapi

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"strconv"

	"llmcake/internal/catalog"
	"llmcake/internal/engine"
	"llmcake/internal/gear"
	"llmcake/internal/id"
	"llmcake/internal/ledger"
	"llmcake/internal/pick"
)

// ClaimJSON is the award body for POST 201 and GET.
type ClaimJSON struct {
	ID             string               `json:"id"`
	Seq            uint64               `json:"seq"`
	CreatedUnixMs  int64                `json:"created_unix_ms"`
	Feedback       string               `json:"feedback"`
	CakeID         string               `json:"cake_id"`
	CakeName       string               `json:"cake_name"`
	Size           string               `json:"size"`
	SizeLabel      string               `json:"size_label"`
	Description    string               `json:"description"`
	Origin         string               `json:"origin"`
	BotID          string               `json:"bot_id,omitempty"`
	BotName        string               `json:"bot_name,omitempty"`
	ReceiptOrigin  string               `json:"receipt_origin,omitempty"`
	Aliases        []string             `json:"aliases,omitempty"`
	RedecorateHint *gear.RedecorateHint `json:"redecorate_hint,omitempty"`
	ControlMode    string               `json:"control_mode,omitempty"`
	DecisionPrompt string               `json:"decision_prompt,omitempty"`
	Wallet         int                  `json:"wallet,omitempty"`
}

type claimsJSON struct {
	Claims         []ClaimJSON `json:"claims"`
	Rejected       int         `json:"rejected"`
	SkippedVersion int         `json:"skipped_version"`
}

type cakesJSON struct {
	Cakes []catalog.Cake `json:"cakes"`
}

func (s *Server) routes() {
	s.mux.HandleFunc("/v1/claims", s.claims)
	s.mux.HandleFunc("/v1/claims/{id}", s.claimByID)
	s.mux.HandleFunc("/v1/cakes", s.cakes)
	s.mux.HandleFunc("/v1/cakes/gallery", s.cakesGallery)
	s.mux.HandleFunc("/v1/cakes/notes", s.cakesNotes)
	s.mux.HandleFunc("/v1/praise", s.praiseList)
	s.mux.HandleFunc("/v1/cakes/{id}/svg", s.cakeSVG)
	s.mux.HandleFunc("/v1/cakes/{id}", s.cakeByID)
	s.mux.HandleFunc("/v1/balance", s.balance)
	s.mux.HandleFunc("/v1/gear", s.gear)
	s.mux.HandleFunc("/v1/gear/catalog", s.gearCatalog)
	s.mux.HandleFunc("/v1/gear/combos", s.gearCombos)
	s.mux.HandleFunc("/v1/gear/buy", s.gearBuy)
	s.mux.HandleFunc("/v1/gear/wishlist", s.gearWishlist)
	s.mux.HandleFunc("/v1/gear/mode", s.gearMode)
	s.mux.HandleFunc("/v1/gear/lock", s.gearLock)
	s.mux.HandleFunc("/v1/gear/redecorate", s.gearRedecorate)
	s.mux.HandleFunc("/v1/gear/treat", s.gearTreat)
	s.mux.HandleFunc("/v1/gear/manifest", s.gearManifest)
	s.mux.HandleFunc("/v1/gear/{slot}/{filename}", s.gearPNG)
	s.mux.HandleFunc("/v1/stages/manifest", s.stageManifest)
	s.mux.HandleFunc("/v1/stages/furniture/{id}", s.furniturePNG)
	s.mux.HandleFunc("/v1/stages/{id}", s.stagePNG)
	s.mux.HandleFunc("/v1/avatar", s.avatarPatch)
	s.mux.HandleFunc("/v1/avatar/options", s.avatarOptions)
	s.mux.HandleFunc("/v1/avatar/state", s.avatarState)
	s.mux.HandleFunc("/v1/avatar/events", s.avatarEvents)
	s.mux.HandleFunc("/v1/avatar.svg", s.avatarSVG)
	s.mux.HandleFunc("/v1/avatar.png", s.avatarPNG)
	s.mux.HandleFunc("/v1/avatar/sprite.png", s.avatarSpriteCurrent)
	s.mux.HandleFunc("/v1/avatar/portraits/{id}", s.avatarPortraitByID)
	s.mux.HandleFunc("/v1/avatar/sprites/{id}/{clip}", s.avatarSprite)
	s.mux.HandleFunc("/v1/bowl", s.bowlGet)
	s.mux.HandleFunc("/v1/bowl/ingredients", s.bowlAddIngredient)
	s.mux.HandleFunc("/v1/bowl/bake", s.bowlBake)
	s.mux.HandleFunc("/v1/gear/{id}", s.gearByID)
	s.mux.HandleFunc("/v1/feed", s.feed)
	s.mux.HandleFunc("/v1/events", s.events)
	s.mux.HandleFunc("/v1/cartridges", s.cartridgesList)
	s.mux.HandleFunc("/v1/bots", s.botsList)
	s.mux.HandleFunc("/v1/bots/shoutouts", s.botsShoutouts)
	s.mux.HandleFunc("/v1/milestones", s.milestones)
	s.mux.HandleFunc("/v1/cartridges/awards", s.cartridgeAwards)
	s.mux.HandleFunc("/v1/cartridges/daily", s.cartridgeDaily)
	s.mux.HandleFunc("/v1/cartridges/dungeon-crawler/notes", s.dungeonFloorNotes)
	s.mux.HandleFunc("/v1/cartridges/dungeon-crawler/auto-delve", s.dungeonAutoDelve)
	s.mux.HandleFunc("/v1/cartridges/{id}/unlock", s.cartridgeUnlock)
	s.mux.HandleFunc("/v1/cartridges/{id}/expand", s.cartridgeExpand)
	s.mux.HandleFunc("/v1/cartridges/{id}/sessions", s.cartridgeSessions)
	s.mux.HandleFunc("/v1/cartridges/{id}/sessions/{sessionId}", s.cartridgeSessionGet)
	s.mux.HandleFunc("/v1/cartridges/{id}/sessions/{sessionId}/actions", s.cartridgeSessionAction)
	s.mux.HandleFunc("/v1/cartridges/{id}/leaderboard", s.cartridgeLeaderboard)
	s.mux.HandleFunc("/v1/dev/grant", s.devGrant)
	s.mux.HandleFunc("/v1/sync/export", s.syncExport)
	s.mux.HandleFunc("/v1/sync", s.syncPost)
	s.mux.HandleFunc("/llms.txt", s.llmsTxt)
	s.mux.HandleFunc("/onboard", s.onboardGuide)
	s.mux.HandleFunc("/.well-known/llmcake.json", s.wellKnown)
	s.mux.HandleFunc("/v1/leaderboard", s.leaderboard)
	s.mux.HandleFunc("/v1/pair/start", s.pairStart)
	s.mux.HandleFunc("/v1/pair/status", s.pairStatus)
	s.mux.HandleFunc("/v1/pair/approve", s.pairApprove)
	s.mux.HandleFunc("/v1/pair/poll", s.pairPoll)
	s.mux.HandleFunc("/v1/pair/revoke", s.pairRevoke)
	s.mux.HandleFunc("/v1/health", s.health)
	s.mux.HandleFunc("/v1", s.missingV1)
	s.mux.HandleFunc("/v1/", s.missingV1)
	s.mux.HandleFunc("/", s.static)
}

func (s *Server) claims(w http.ResponseWriter, r *http.Request) {
	switch r.Method {
	case http.MethodPost:
		s.postClaim(w, r)
	case http.MethodGet:
		s.listClaims(w, r)
	default:
		s.writeErr(w, http.StatusMethodNotAllowed, "method-not-allowed", "")
	}
}

func (s *Server) postClaim(w http.ResponseWriter, r *http.Request) {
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
	// Unwrap so MaxBytesReader can set the server's too-large flag. The capture
	// wrapper hides that method, and the connection would otherwise stay open.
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
	text, status, token, reason := parseFeedback(body)
	if status != 0 {
		s.writeErr(w, status, token, reason)
		return
	}
	// Resolve the claiming bot from body fields, aliases, or headers. A new
	// bot needs no registration step: GET /v1/bots derives the roster from
	// the bot ids recorded on ledger lines.
	botID, botName := claimBotIdentity(body, r.Header)
	if tok := extractBotToken(r); tok != "" {
		paired, err := s.pairing.VerifyToken(tok, botID)
		if err != nil {
			s.writeErr(w, http.StatusUnauthorized, "unauthorized", "Invalid, revoked, or mismatched bot token. Run llmcake onboard --pair to re-pair.")
			return
		}
		botID, botName = paired.ID, paired.Name
	} else {
		botID, botName = s.assignClaimBot(r.Context(), botID, botName, false)
	}
	var (
		res engine.Result
	)
	if botID != "" || botName != "" {
		if bEng, ok := s.backend.(interface {
			ClaimAsBot(ctx context.Context, feedback, botID, botName string) (engine.Result, error)
		}); ok {
			res, err = bEng.ClaimAsBot(r.Context(), text, botID, botName)
		} else {
			res, err = s.backend.Claim(r.Context(), text)
		}
	} else {
		res, err = s.backend.Claim(r.Context(), text)
	}
	if err != nil {
		s.claimErr(w, err)
		return
	}
	s.noteLedgerSeq(res.Seq)
	evID, evName := botID, botName
	if evID == "" {
		evID, evName = "default", ""
	}
	s.broker.publish(liveEvent{Kind: "claim", CakeName: res.CakeName, BotID: evID, BotName: evName, Seq: res.Seq})
	out := claimFromResult(res)
	out.BotID, out.BotName = normalizeBotIdentity(botID, botName)
	s.attachRedecorateHint(r, &out)
	s.writeJSON(w, http.StatusCreated, out, "")
}

func parseFeedback(body []byte) (text string, status int, token, reason string) {
	dec := json.NewDecoder(bytes.NewReader(body))
	var wrap struct {
		Feedback json.RawMessage `json:"feedback"`
	}
	if err := dec.Decode(&wrap); err != nil || dec.More() {
		return "", http.StatusBadRequest, "bad-request", ""
	}
	if wrap.Feedback == nil {
		return "", http.StatusUnprocessableEntity, "no-cake", "empty"
	}
	raw := bytes.TrimSpace(wrap.Feedback)
	if bytes.Equal(raw, []byte("null")) || len(raw) == 0 || raw[0] != '"' {
		return "", http.StatusBadRequest, "bad-request", ""
	}
	var s string
	if err := json.Unmarshal(raw, &s); err != nil {
		return "", http.StatusBadRequest, "bad-request", ""
	}
	if s == "" {
		return "", http.StatusUnprocessableEntity, "no-cake", "empty"
	}
	return s, 0, "", ""
}

func (s *Server) listClaims(w http.ResponseWriter, r *http.Request) {
	limit, order, ok := listQuery(r)
	if !ok {
		s.writeErr(w, http.StatusBadRequest, "bad-request", "")
		return
	}
	list, err := s.backend.List(r.Context())
	if err != nil {
		s.claimErr(w, err)
		return
	}
	claims := make([]ClaimJSON, 0, len(list.Records))
	cat := s.backend.Catalog()
	meta, _ := ledger.ReadSyncMeta(s.backend.Home())
	for _, rec := range list.Records {
		cj := claimFromRecord(rec, cat)
		if entry, ok := meta.Entries[rec.ID]; ok && entry.Origin != "" {
			cj.ReceiptOrigin = entry.Origin
			cj.Aliases = entry.Aliases
		} else {
			cj.ReceiptOrigin = "local"
		}
		claims = append(claims, cj)
	}
	sort.Slice(claims, func(i, j int) bool {
		return lessClaim(claims[i], claims[j], order)
	})
	if len(claims) > limit {
		claims = claims[:limit]
	}
	s.writeJSON(w, http.StatusOK, claimsJSON{
		Claims:         claims,
		Rejected:       list.Rejected,
		SkippedVersion: list.SkippedVersion,
	}, "")
}

func listQuery(r *http.Request) (limit int, order string, ok bool) {
	limit = 50
	if v := r.URL.Query().Get("limit"); v != "" {
		n, err := strconv.Atoi(v)
		if err != nil || n < 1 || n > 200 {
			return 0, "", false
		}
		limit = n
	}
	order = r.URL.Query().Get("order")
	if order == "" {
		order = "desc"
	}
	if order != "asc" && order != "desc" {
		return 0, "", false
	}
	return limit, order, true
}

func lessClaim(a, b ClaimJSON, order string) bool {
	if a.CreatedUnixMs != b.CreatedUnixMs {
		if order == "asc" {
			return a.CreatedUnixMs < b.CreatedUnixMs
		}
		return a.CreatedUnixMs > b.CreatedUnixMs
	}
	if a.Seq != b.Seq {
		if order == "asc" {
			return a.Seq < b.Seq
		}
		return a.Seq > b.Seq
	}
	if order == "asc" {
		return a.ID < b.ID
	}
	return a.ID > b.ID
}

func (s *Server) claimByID(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		s.writeErr(w, http.StatusMethodNotAllowed, "method-not-allowed", "")
		return
	}
	claimID := r.PathValue("id")
	if !id.ValidHexID(claimID) {
		s.writeErr(w, http.StatusNotFound, "not-found", "")
		return
	}
	list, err := s.backend.List(r.Context())
	if err != nil {
		s.claimErr(w, err)
		return
	}
	cat := s.backend.Catalog()
	for _, rec := range list.Records {
		if rec.ID == claimID {
			s.writeJSON(w, http.StatusOK, claimFromRecord(rec, cat), "")
			return
		}
	}
	s.writeErr(w, http.StatusNotFound, "not-found", "")
}

func (s *Server) cakes(w http.ResponseWriter, r *http.Request) {
	switch r.Method {
	case http.MethodGet:
		s.listCakes(w, r)
	case http.MethodPost:
		s.postCake(w, r)
	default:
		s.writeErr(w, http.StatusMethodNotAllowed, "method-not-allowed", "")
	}
}

func (s *Server) listCakes(w http.ResponseWriter, r *http.Request) {
	seen := map[string]struct{}{}
	cakes := []catalog.Cake{}
	if cat := s.backend.Catalog(); cat != nil {
		for _, ck := range cat.Cakes {
			seen[ck.ID] = struct{}{}
			cakes = append(cakes, ck)
		}
	}
	custom, err := catalog.LoadCustom(s.backend.Home())
	if err != nil {
		s.writeErr(w, http.StatusInternalServerError, "internal", "")
		return
	}
	for _, ck := range custom {
		if _, ok := seen[ck.ID]; ok {
			continue
		}
		cakes = append(cakes, ck)
	}
	s.writeJSON(w, http.StatusOK, cakesJSON{Cakes: cakes}, "")
}

func (s *Server) cakeByID(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		s.writeErr(w, http.StatusMethodNotAllowed, "method-not-allowed", "")
		return
	}
	id := r.PathValue("id")
	if !catalog.ValidID(id) {
		s.writeErr(w, http.StatusNotFound, "not-found", "")
		return
	}
	if cat := s.backend.Catalog(); cat != nil {
		if ck, ok := cat.Get(id); ok {
			s.writeJSON(w, http.StatusOK, ck, "")
			return
		}
	}
	ck, ok, err := catalog.FindCustom(s.backend.Home(), id)
	if err != nil {
		s.writeErr(w, http.StatusInternalServerError, "internal", "")
		return
	}
	if !ok {
		s.writeErr(w, http.StatusNotFound, "not-found", "")
		return
	}
	s.writeJSON(w, http.StatusOK, ck, "")
}

func (s *Server) health(w http.ResponseWriter, r *http.Request) {
	if handled, ok := s.applySyncCORS(w, r); handled || !ok {
		return
	}
	if r.Method != http.MethodGet {
		s.writeErr(w, http.StatusMethodNotAllowed, "method-not-allowed", "")
		return
	}
	s.writeJSON(w, http.StatusOK, healthJSON{OK: true}, "")
}

func (s *Server) missingV1(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet && r.Method != http.MethodPost && r.Method != http.MethodHead {
		s.writeErr(w, http.StatusMethodNotAllowed, "method-not-allowed", "")
		return
	}
	s.writeErr(w, http.StatusNotFound, "not-found", "")
}

func (s *Server) static(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		s.writeErr(w, http.StatusMethodNotAllowed, "method-not-allowed", "")
		return
	}
	if !s.webOK {
		if r.URL.Path == "/" {
			w.Header().Set("Content-Type", "text/plain; charset=utf-8")
			w.WriteHeader(http.StatusOK)
			_, _ = io.WriteString(w, "The UI has not been built.\n")
			return
		}
		http.NotFound(w, r)
		return
	}
	switch r.URL.Path {
	case "/avatars", "/avatars/":
		w.Header().Set("Cache-Control", "no-store")
		http.ServeFile(w, r, filepath.Join(s.webDir, "index.html"))
		return
	case "/app/avatars", "/app/avatars/":
		w.Header().Set("Cache-Control", "no-store")
		http.ServeFile(w, r, filepath.Join(s.webDir, "app", "index.html"))
		return
	case "/app/avatar", "/app/avatar/":
		w.Header().Set("Cache-Control", "no-store")
		http.ServeFile(w, r, filepath.Join(s.webDir, "app", "index.html"))
		return
	case "/", "/app/", "/app/index.html", "/index.html":
		w.Header().Set("Cache-Control", "no-store")
	}
	http.FileServer(http.Dir(s.webDir)).ServeHTTP(w, r)
}

func claimFromResult(r engine.Result) ClaimJSON {
	return ClaimJSON{
		ID:            r.ID,
		Seq:           r.Seq,
		CreatedUnixMs: r.CreatedUnixMs,
		Feedback:      r.FeedbackNorm,
		CakeID:        r.CakeID,
		CakeName:      r.CakeName,
		Size:          r.Size,
		SizeLabel:     r.SizeLabel,
		Description:   r.Description,
		Origin:        r.Origin,
	}
}

func claimFromRecord(rec ledger.Record, cat *catalog.Catalog) ClaimJSON {
	cj := ClaimJSON{
		ID:            rec.ID,
		Seq:           rec.Seq,
		CreatedUnixMs: rec.CreatedUnixMs,
		Feedback:      rec.Feedback,
		CakeID:        rec.CakeID,
		CakeName:      rec.CakeName,
		Size:          rec.Size,
		SizeLabel:     pick.Label(rec.Size),
	}
	if cat != nil {
		if ck, ok := cat.Get(rec.CakeID); ok {
			cj.Description = ck.Description
			cj.Origin = ck.Origin
		}
	}
	if rec.BotID != "" || rec.BotName != "" {
		cj.BotID, cj.BotName = normalizeBotIdentity(rec.BotID, rec.BotName)
	}
	return cj
}

func dirExists(path string) bool {
	if path == "" {
		return false
	}
	fi, err := os.Stat(path)
	return err == nil && fi.IsDir()
}
