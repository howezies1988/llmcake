package httpapi

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestOnboardGuideAndDevicePairingFlow(t *testing.T) {
	eng := stubEngine(t)
	var logBuf bytes.Buffer
	srv := New(eng, "", &logBuf)
	h := srv.Handler()

	// 1. /onboard, /llms.txt, /.well-known/llmcake.json
	for _, path := range []string{"/onboard", "/llms.txt", "/.well-known/llmcake.json"} {
		req := httptest.NewRequest(http.MethodGet, "http://127.0.0.1:8787"+path, nil)
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		if rec.Code != http.StatusOK {
			t.Fatalf("GET %s = %d", path, rec.Code)
		}
	}

	// 2. POST /v1/pair/start
	startReq := httptest.NewRequest(http.MethodPost, "http://127.0.0.1:8787/v1/pair/start", strings.NewReader(`{"bot_id":"onboard-test","bot_name":"Onboard Test","harness":"cursor"}`))
	startReq.Header.Set("Content-Type", "application/json")
	startRec := httptest.NewRecorder()
	h.ServeHTTP(startRec, startReq)
	if startRec.Code != http.StatusCreated {
		t.Fatalf("pair/start = %d: %s", startRec.Code, startRec.Body.String())
	}
	var started struct {
		DeviceCode string `json:"device_code"`
		UserCode   string `json:"user_code"`
		BotID      string `json:"bot_id"`
	}
	if err := json.Unmarshal(startRec.Body.Bytes(), &started); err != nil {
		t.Fatal(err)
	}
	if started.DeviceCode == "" || !strings.HasPrefix(started.UserCode, "CAKE-") {
		t.Fatalf("unexpected start payload: %+v", started)
	}

	// 3. Approve
	appReq := httptest.NewRequest(http.MethodPost, "http://127.0.0.1:8787/v1/pair/approve", strings.NewReader(`{"user_code":"`+started.UserCode+`","approve":true}`))
	appReq.Header.Set("Content-Type", "application/json")
	appRec := httptest.NewRecorder()
	h.ServeHTTP(appRec, appReq)
	if appRec.Code != http.StatusOK {
		t.Fatalf("pair/approve = %d: %s", appRec.Code, appRec.Body.String())
	}

	// 4. Poll once -> gets token; replay -> 409
	pollBody := `{"device_code":"` + started.DeviceCode + `"}`
	pollReq := httptest.NewRequest(http.MethodPost, "http://127.0.0.1:8787/v1/pair/poll", strings.NewReader(pollBody))
	pollReq.Header.Set("Content-Type", "application/json")
	pollRec := httptest.NewRecorder()
	h.ServeHTTP(pollRec, pollReq)
	if pollRec.Code != http.StatusOK {
		t.Fatalf("pair/poll = %d: %s", pollRec.Code, pollRec.Body.String())
	}
	var polled struct {
		BotToken string `json:"bot_token"`
	}
	_ = json.Unmarshal(pollRec.Body.Bytes(), &polled)
	if !strings.HasPrefix(polled.BotToken, "lck_local_") {
		t.Fatalf("missing bot_token: %s", pollRec.Body.String())
	}
	replayReq := httptest.NewRequest(http.MethodPost, "http://127.0.0.1:8787/v1/pair/poll", strings.NewReader(pollBody))
	replayReq.Header.Set("Content-Type", "application/json")
	replayRec := httptest.NewRecorder()
	h.ServeHTTP(replayRec, replayReq)
	if replayRec.Code != http.StatusConflict {
		t.Fatalf("replay poll = %d, want 409", replayRec.Code)
	}

	// 5. Claim with token: genuine praise -> 201, non-praise -> 422, wrong bot -> 401
	claimReq := httptest.NewRequest(http.MethodPost, "http://127.0.0.1:8787/v1/claims", strings.NewReader(`{"feedback":"Thank you so much for this!"}`))
	claimReq.Header.Set("Content-Type", "application/json")
	claimReq.Header.Set("Authorization", "Bearer "+polled.BotToken)
	claimRec := httptest.NewRecorder()
	h.ServeHTTP(claimRec, claimReq)
	if claimRec.Code != http.StatusCreated {
		t.Fatalf("token claim = %d: %s", claimRec.Code, claimRec.Body.String())
	}
	if !strings.Contains(claimRec.Body.String(), `"bot_id":"onboard-test"`) {
		t.Fatalf("token claim did not bind bot_id: %s", claimRec.Body.String())
	}

	sarcReq := httptest.NewRequest(http.MethodPost, "http://127.0.0.1:8787/v1/claims", strings.NewReader(`{"feedback":"great job, I guess"}`))
	sarcReq.Header.Set("Content-Type", "application/json")
	sarcReq.Header.Set("Authorization", "Bearer "+polled.BotToken)
	sarcRec := httptest.NewRecorder()
	h.ServeHTTP(sarcRec, sarcReq)
	if sarcRec.Code != http.StatusUnprocessableEntity {
		t.Fatalf("sarcasm with token = %d, want 422", sarcRec.Code)
	}

	wrongReq := httptest.NewRequest(http.MethodPost, "http://127.0.0.1:8787/v1/claims", strings.NewReader(`{"feedback":"thank you!","bot_id":"other-bot"}`))
	wrongReq.Header.Set("Content-Type", "application/json")
	wrongReq.Header.Set("Authorization", "Bearer "+polled.BotToken)
	wrongRec := httptest.NewRecorder()
	h.ServeHTTP(wrongRec, wrongReq)
	if wrongRec.Code != http.StatusUnauthorized {
		t.Fatalf("wrong bot token claim = %d, want 401", wrongRec.Code)
	}

	// 6. Revoke -> subsequent claim returns 401
	revReq := httptest.NewRequest(http.MethodPost, "http://127.0.0.1:8787/v1/pair/revoke", strings.NewReader(`{}`))
	revReq.Header.Set("Content-Type", "application/json")
	revReq.Header.Set("Authorization", "Bearer "+polled.BotToken)
	revRec := httptest.NewRecorder()
	h.ServeHTTP(revRec, revReq)
	if revRec.Code != http.StatusOK {
		t.Fatalf("revoke = %d: %s", revRec.Code, revRec.Body.String())
	}
	afterReq := httptest.NewRequest(http.MethodPost, "http://127.0.0.1:8787/v1/claims", strings.NewReader(`{"feedback":"awesome work!"}`))
	afterReq.Header.Set("Content-Type", "application/json")
	afterReq.Header.Set("Authorization", "Bearer "+polled.BotToken)
	afterRec := httptest.NewRecorder()
	h.ServeHTTP(afterRec, afterReq)
	if afterRec.Code != http.StatusUnauthorized {
		t.Fatalf("claim after revoke = %d, want 401", afterRec.Code)
	}

	// 7. Token must NEVER appear in server logs
	if strings.Contains(logBuf.String(), polled.BotToken) {
		t.Fatalf("bot token leaked into server logs")
	}
}
