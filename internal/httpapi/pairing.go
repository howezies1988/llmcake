package httpapi

import (
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strings"

	"llmcake/internal/botident"
	"llmcake/internal/pairing"
)

func extractBotToken(r *http.Request) string {
	if tok := strings.TrimSpace(r.Header.Get("X-Bot-Token")); tok != "" {
		return tok
	}
	auth := strings.TrimSpace(r.Header.Get("Authorization"))
	if len(auth) > 7 && strings.EqualFold(auth[:7], "Bearer ") {
		return strings.TrimSpace(auth[7:])
	}
	return ""
}

func (s *Server) pairStart(w http.ResponseWriter, r *http.Request) {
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
		s.writeErr(w, http.StatusBadRequest, "bad-request", "")
		return
	}
	var req struct {
		BotID   string `json:"bot_id"`
		BotName string `json:"bot_name"`
		Harness string `json:"harness"`
	}
	if len(strings.TrimSpace(string(body))) > 0 {
		if err := json.Unmarshal(body, &req); err != nil {
			s.writeErr(w, http.StatusBadRequest, "bad-request", "")
			return
		}
	}
	who := botident.Normalize(req.BotID, req.BotName)
	if who.Empty() || botident.IsGeneric(who) {
		resolvedID, resolvedName := s.assignClaimBot(r.Context(), who.ID, who.Name, true)
		if resolvedID != "" {
			who = botident.Identity{ID: resolvedID, Name: resolvedName}
		} else {
			resolvedID, resolvedName = s.assignClaimBot(r.Context(), "baker", "", true)
			who = botident.Identity{ID: resolvedID, Name: resolvedName}
		}
	}
	baseURL := "http://127.0.0.1:8787"
	if h := strings.TrimSpace(r.Host); h != "" && loopbackHost(h) {
		baseURL = "http://" + h
	}
	sess, err := s.pairing.Start(who.ID, who.Name, req.Harness, baseURL)
	if err != nil {
		if errors.Is(err, pairing.ErrTooMany) {
			s.writeErr(w, http.StatusTooManyRequests, "too-many-pairings", "")
			return
		}
		s.writeErr(w, http.StatusBadRequest, "bad-request", "")
		return
	}
	s.writeJSON(w, http.StatusCreated, map[string]any{
		"ok":               true,
		"device_code":      sess.DeviceCode,
		"user_code":        sess.UserCode,
		"bot_id":           sess.BotID,
		"bot_name":         sess.BotName,
		"harness":          sess.Harness,
		"verification_url": sess.VerificationURL,
		"expires_in":       int(pairing.DefaultTTL.Seconds()),
		"interval":         pairing.PollInterval,
	}, "")
}

func (s *Server) pairStatus(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		s.writeErr(w, http.StatusMethodNotAllowed, "method-not-allowed", "")
		return
	}
	code := strings.TrimSpace(r.URL.Query().Get("user_code"))
	if code == "" {
		code = strings.TrimSpace(r.URL.Query().Get("code"))
	}
	if code == "" {
		s.writeErr(w, http.StatusBadRequest, "missing-user-code", "")
		return
	}
	st, err := s.pairing.Status(code)
	if err != nil {
		s.writeErr(w, http.StatusNotFound, "pairing-not-found", "")
		return
	}
	s.writeJSON(w, http.StatusOK, map[string]any{
		"ok":         true,
		"user_code":  st.UserCode,
		"bot_id":     st.BotID,
		"bot_name":   st.BotName,
		"harness":    st.Harness,
		"status":     st.Status,
		"expires_at": st.ExpiresAt,
	}, "")
}

func (s *Server) pairApprove(w http.ResponseWriter, r *http.Request) {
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
		s.writeErr(w, http.StatusBadRequest, "bad-request", "")
		return
	}
	var req struct {
		UserCode string `json:"user_code"`
		Approve  *bool  `json:"approve"`
	}
	if err := json.Unmarshal(body, &req); err != nil || strings.TrimSpace(req.UserCode) == "" {
		s.writeErr(w, http.StatusBadRequest, "bad-request", "")
		return
	}
	approve := true
	if req.Approve != nil {
		approve = *req.Approve
	}
	st, err := s.pairing.Approve(req.UserCode, approve)
	if err != nil {
		switch {
		case errors.Is(err, pairing.ErrNotFound):
			s.writeErr(w, http.StatusNotFound, "pairing-not-found", "")
		case errors.Is(err, pairing.ErrExpired):
			s.writeErr(w, http.StatusGone, "pairing-expired", "")
		case errors.Is(err, pairing.ErrAlreadyFinal):
			s.writeErr(w, http.StatusConflict, "pairing-already-completed", "")
		default:
			s.writeErr(w, http.StatusInternalServerError, "internal", "")
		}
		return
	}
	s.writeJSON(w, http.StatusOK, map[string]any{
		"ok":        true,
		"user_code": st.UserCode,
		"bot_id":    st.BotID,
		"bot_name":  st.BotName,
		"status":    st.Status,
	}, "")
}

func (s *Server) pairPoll(w http.ResponseWriter, r *http.Request) {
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
		s.writeErr(w, http.StatusBadRequest, "bad-request", "")
		return
	}
	var req struct {
		DeviceCode string `json:"device_code"`
	}
	if err := json.Unmarshal(body, &req); err != nil || strings.TrimSpace(req.DeviceCode) == "" {
		s.writeErr(w, http.StatusBadRequest, "bad-request", "")
		return
	}
	res, err := s.pairing.Poll(req.DeviceCode)
	if err != nil {
		switch {
		case errors.Is(err, pairing.ErrNotFound):
			s.writeErr(w, http.StatusNotFound, "pairing-not-found", "")
		case errors.Is(err, pairing.ErrExpired):
			s.writeErr(w, http.StatusGone, "pairing-expired", "")
		case errors.Is(err, pairing.ErrAlreadyFinal):
			s.writeErr(w, http.StatusConflict, "pairing-already-delivered", "")
		default:
			s.writeErr(w, http.StatusInternalServerError, "internal", "")
		}
		return
	}
	switch res.Status {
	case pairing.StatusPending:
		s.writeJSON(w, http.StatusAccepted, map[string]any{"ok": true, "status": "pending"}, "")
	case pairing.StatusDenied:
		s.writeJSON(w, http.StatusForbidden, map[string]any{"ok": false, "status": "denied", "error": "Pairing was denied by the bakery owner."}, "")
	case pairing.StatusApproved:
		s.writeJSON(w, http.StatusOK, map[string]any{
			"ok":        true,
			"status":    "approved",
			"bot_id":    res.BotID,
			"bot_name":  res.BotName,
			"bot_token": res.BotToken,
		}, "")
	default:
		s.writeErr(w, http.StatusNotFound, "pairing-not-found", "")
	}
}

func (s *Server) pairRevoke(w http.ResponseWriter, r *http.Request) {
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
		s.writeErr(w, http.StatusBadRequest, "bad-request", "")
		return
	}
	var req struct {
		BotID string `json:"bot_id"`
	}
	if len(strings.TrimSpace(string(body))) > 0 {
		if err := json.Unmarshal(body, &req); err != nil {
			s.writeErr(w, http.StatusBadRequest, "bad-request", "")
			return
		}
	}
	tok := extractBotToken(r)
	if tok == "" && strings.TrimSpace(req.BotID) == "" {
		s.writeErr(w, http.StatusBadRequest, "bad-request", "")
		return
	}
	count, err := s.pairing.Revoke(tok, req.BotID)
	if err != nil {
		s.writeErr(w, http.StatusInternalServerError, "internal", "")
		return
	}
	s.writeJSON(w, http.StatusOK, map[string]any{"ok": true, "revoked": count}, "")
}
