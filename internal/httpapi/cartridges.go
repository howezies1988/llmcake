package httpapi

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strings"

	"llmcake/internal/cartridge"
	cartridgesvc "llmcake/internal/cartridge/service"
	"llmcake/internal/engine"
	"llmcake/internal/gear"
)

const maxCartridgeBodyBytes = 128 << 10

func requestTZ(r *http.Request, bodyTZ string) string {
	if tz := strings.TrimSpace(bodyTZ); tz != "" {
		return tz
	}
	if tz := strings.TrimSpace(r.URL.Query().Get("tz")); tz != "" {
		return tz
	}
	if tz := strings.TrimSpace(r.Header.Get("X-Timezone")); tz != "" {
		return tz
	}
	return ""
}

func (s *Server) writeCartridgeErr(w http.ResponseWriter, err error) {
	var svcErr *cartridgesvc.Error
	if errors.As(err, &svcErr) {
		s.writeErr(w, svcErr.Status, svcErr.Code, svcErr.Message)
		return
	}
	s.writeErr(w, http.StatusInternalServerError, "internal", "")
}

func (s *Server) awardPuzzleCake(ctx context.Context, title string) (string, bool) {
	bEng, ok := s.backend.(interface {
		AwardPuzzleCake(ctx context.Context, title string) (engine.Result, error)
	})
	if !ok {
		return "", false
	}
	cakeRes, err := bEng.AwardPuzzleCake(ctx, title)
	if err != nil {
		return "", false
	}
	s.noteLedgerSeq(cakeRes.Seq)
	s.broker.publish(liveEvent{Kind: "claim", CakeName: cakeRes.CakeName, Seq: cakeRes.Seq})
	return cakeRes.CakeName, true
}

func (s *Server) cartridgeEconomy(ctx context.Context) (cartridgesvc.EconomySnapshot, error) {
	list, err := s.backend.List(ctx)
	if err != nil {
		return cartridgesvc.EconomySnapshot{}, err
	}
	slicesEarned := len(list.Records)
	gearSt, err := gear.Load(s.backend.Home())
	if err != nil {
		return cartridgesvc.EconomySnapshot{}, err
	}
	_, cartSpent, err := s.cartridges.Store().GetExpansions()
	if err != nil {
		return cartridgesvc.EconomySnapshot{}, err
	}
	walletBal := slicesEarned - gearSt.Spent - cartSpent
	if walletBal < 0 {
		walletBal = 0
	}
	return cartridgesvc.EconomySnapshot{
		Claims:           list.Records,
		Catalog:          s.backend.Catalog(),
		SlicesEarned:     slicesEarned,
		WalletBalance:    walletBal,
		HasReleaseCake:   engine.HasMilestoneKind(s.backend.Home(), engine.MilestoneReleaseCake),
		HasBugSquashTart: engine.HasMilestoneKind(s.backend.Home(), engine.MilestoneBugSquashTart),
	}, nil
}

func (s *Server) cartridgesList(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		s.writeErr(w, http.StatusMethodNotAllowed, "method-not-allowed", "")
		return
	}
	eco, err := s.cartridgeEconomy(r.Context())
	if err != nil {
		s.writeErr(w, http.StatusInternalServerError, "internal", "")
		return
	}
	includeHidden := strings.EqualFold(r.URL.Query().Get("include_hidden"), "true") || r.URL.Query().Get("include_hidden") == "1"
	res, err := s.cartridgeSvc.List(r.Context(), eco, includeHidden)
	if err != nil {
		s.writeCartridgeErr(w, err)
		return
	}
	s.writeJSON(w, http.StatusOK, res, "")
}

func (s *Server) guardCartridgeSpend(w http.ResponseWriter, r *http.Request) bool {
	tok := extractBotToken(r)
	if tok == "" {
		return true
	}
	paired, err := s.pairing.VerifyToken(tok, "")
	if err != nil {
		s.writeErr(w, http.StatusUnauthorized, "unauthorized", "Invalid or revoked bot token.")
		return false
	}
	mode, err := gear.LoadControlMode(s.backend.Home(), gear.NormalizeBotID(paired.ID))
	if err == nil {
		if mode == gear.ModeAskBeforeBuying {
			s.writeErr(w, http.StatusForbidden, "ask-before-buying", "Ask-before-buying mode is enabled for this bot. Ask the human owner to approve this arcade purchase.")
			return false
		}
		if mode == gear.ModeHumanOverride {
			s.writeErr(w, http.StatusForbidden, "human-override", "Human Override is enabled for this LLM Avatar. The human owner decides purchases.")
			return false
		}
	}
	return true
}

func (s *Server) cartridgeUnlock(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		s.writeErr(w, http.StatusMethodNotAllowed, "method-not-allowed", "")
		return
	}
	if !s.checkWriteCSRF(w, r) {
		return
	}
	if !s.guardCartridgeSpend(w, r) {
		return
	}
	eco, err := s.cartridgeEconomy(r.Context())
	if err != nil {
		s.writeErr(w, http.StatusInternalServerError, "internal", "")
		return
	}
	res, err := s.cartridgeSvc.Unlock(r.Context(), eco, r.PathValue("id"))
	if err != nil {
		s.writeCartridgeErr(w, err)
		return
	}
	s.writeJSON(w, http.StatusOK, res, "")
}

func (s *Server) cartridgeSessions(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		s.writeErr(w, http.StatusMethodNotAllowed, "method-not-allowed", "")
		return
	}
	if !s.checkWriteCSRF(w, r) {
		return
	}
	r.Body = http.MaxBytesReader(underlyingWriter(w), r.Body, maxCartridgeBodyBytes)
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
	var req cartridgesvc.StartSessionRequest
	if len(bytes.TrimSpace(body)) > 0 {
		if err := json.Unmarshal(body, &req); err != nil {
			s.writeErr(w, http.StatusBadRequest, "bad-request", "invalid JSON")
			return
		}
	}
	eco, err := s.cartridgeEconomy(r.Context())
	if err != nil {
		s.writeErr(w, http.StatusInternalServerError, "internal", "")
		return
	}
	res, err := s.cartridgeSvc.StartSession(r.Context(), eco, r.PathValue("id"), req, requestTZ(r, req.TZ))
	if err != nil {
		s.writeCartridgeErr(w, err)
		return
	}
	s.writeJSON(w, http.StatusCreated, res, "")
}

func (s *Server) cartridgeSessionGet(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		s.writeErr(w, http.StatusMethodNotAllowed, "method-not-allowed", "")
		return
	}
	res, err := s.cartridgeSvc.GetSession(r.Context(), r.PathValue("id"), r.PathValue("sessionId"), requestTZ(r, ""))
	if err != nil {
		s.writeCartridgeErr(w, err)
		return
	}
	s.writeJSON(w, http.StatusOK, res, "")
}

func (s *Server) cartridgeSessionAction(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		s.writeErr(w, http.StatusMethodNotAllowed, "method-not-allowed", "")
		return
	}
	if !s.checkWriteCSRF(w, r) {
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
	var act cartridge.ActionRequest
	if err := json.Unmarshal(body, &act); err != nil {
		s.writeErr(w, http.StatusBadRequest, "bad-request", "invalid JSON")
		return
	}
	var tzBody struct {
		TZ string `json:"tz"`
	}
	_ = json.Unmarshal(body, &tzBody)
	res, err := s.cartridgeSvc.Action(r.Context(), r.PathValue("id"), r.PathValue("sessionId"), act, requestTZ(r, tzBody.TZ))
	if err != nil {
		s.writeCartridgeErr(w, err)
		return
	}
	s.writeJSON(w, http.StatusOK, res, "")
}

func (s *Server) cartridgeLeaderboard(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		s.writeErr(w, http.StatusMethodNotAllowed, "method-not-allowed", "")
		return
	}
	res, err := s.cartridgeSvc.Leaderboard(r.Context(), r.PathValue("id"))
	if err != nil {
		s.writeCartridgeErr(w, err)
		return
	}
	s.writeJSON(w, http.StatusOK, res, "")
}

type expandReq struct {
	Upgrade string `json:"upgrade"`
}

func (s *Server) cartridgeExpand(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		s.writeErr(w, http.StatusMethodNotAllowed, "method-not-allowed", "")
		return
	}
	if !s.checkWriteCSRF(w, r) {
		return
	}
	if !s.guardCartridgeSpend(w, r) {
		return
	}
	r.Body = http.MaxBytesReader(underlyingWriter(w), r.Body, maxCartridgeBodyBytes)
	body, err := io.ReadAll(r.Body)
	if err != nil {
		s.writeErr(w, http.StatusBadRequest, "bad-request", "")
		return
	}
	var req expandReq
	if err := json.Unmarshal(body, &req); err != nil || strings.TrimSpace(req.Upgrade) == "" {
		s.writeErr(w, http.StatusBadRequest, "bad-request", "provide upgrade: crypt_size, bakery_horde, or gilded_pantry")
		return
	}
	eco, err := s.cartridgeEconomy(r.Context())
	if err != nil {
		s.writeErr(w, http.StatusInternalServerError, "internal", "")
		return
	}
	res, err := s.cartridgeSvc.Expand(r.Context(), eco, r.PathValue("id"), req.Upgrade)
	if err != nil {
		s.writeCartridgeErr(w, err)
		return
	}
	s.writeJSON(w, http.StatusOK, res, "")
}

func (s *Server) cartridgeAwards(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		s.writeErr(w, http.StatusMethodNotAllowed, "method-not-allowed", "")
		return
	}
	res, err := s.cartridgeSvc.Awards(r.Context())
	if err != nil {
		s.writeCartridgeErr(w, err)
		return
	}
	s.writeJSON(w, http.StatusOK, res, "")
}
