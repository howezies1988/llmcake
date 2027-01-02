package cli

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"llmcake/data"
	"llmcake/internal/catalog"
	"llmcake/internal/engine"
	"llmcake/internal/httpapi"
	"llmcake/internal/positive"
)

func TestCredentialsPermissionsAndRedaction(t *testing.T) {
	dir := t.TempDir()
	p := filepath.Join(dir, "creds", "credentials.json")
	doc := Credentials{
		V:       1,
		Targets: []string{"local"},
		Local:   &TargetCredentials{URL: "http://127.0.0.1:8787", BotID: "onboard-test", BotName: "Onboard Test", BotToken: "lck_local_secret1234567890"},
	}
	if err := SaveCredentials(p, doc); err != nil {
		t.Fatalf("SaveCredentials: %v", err)
	}
	info, err := os.Stat(p)
	if err != nil {
		t.Fatal(err)
	}
	if perm := info.Mode().Perm(); perm != 0o600 {
		t.Fatalf("credentials perm = %o, want 0600", perm)
	}
	if masked := MaskToken(doc.Local.BotToken); strings.Contains(masked, "secret1234") {
		t.Fatalf("MaskToken leaked secret: %q", masked)
	}
}

func TestOnboardPairAndStatusCLI(t *testing.T) {
	rawCakes, err := data.Cakes()
	if err != nil {
		t.Fatal(err)
	}
	cat, err := catalog.Load(rawCakes)
	if err != nil {
		t.Fatal(err)
	}
	lex, err := positive.Load(data.Phrases())
	if err != nil {
		t.Fatal(err)
	}
	eng, err := engine.New(t.TempDir(), cat, lex)
	if err != nil {
		t.Fatal(err)
	}
	srv := httpapi.New(eng, "", nil)
	// Wrap handler so we auto-approve right after /v1/pair/start.
	var ts *httptest.Server
	ts = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		r.Host = "127.0.0.1:8787"
		if r.URL.Path == "/v1/pair/start" {
			rec := httptest.NewRecorder()
			srv.Handler().ServeHTTP(rec, r)
			var started struct {
				UserCode string `json:"user_code"`
			}
			_ = json.Unmarshal(rec.Body.Bytes(), &started)
			appReq := httptest.NewRequest(http.MethodPost, "http://127.0.0.1:8787/v1/pair/approve", strings.NewReader(`{"user_code":"`+started.UserCode+`","approve":true}`))
			appReq.Header.Set("Content-Type", "application/json")
			srv.Handler().ServeHTTP(httptest.NewRecorder(), appReq)
			for k, vv := range rec.Header() {
				for _, v := range vv {
					w.Header().Add(k, v)
				}
			}
			w.WriteHeader(rec.Code)
			_, _ = w.Write(rec.Body.Bytes())
			return
		}
		srv.Handler().ServeHTTP(w, r)
	}))
	defer ts.Close()

	cfgDir := t.TempDir()
	var stdout, stderr bytes.Buffer
	code := Run(context.Background(), Options{
		Args:   []string{"onboard", "--pair", "--target", "local", "--local-url", ts.URL, "--bot-id", "onboard-test", "--bot-name", "Onboard Test", "--json"},
		Stdout: &stdout,
		Stderr: &stderr,
		LookupEnv: func(k string) string {
			if k == "LLMCAKE_CONFIG_DIR" {
				return cfgDir
			}
			return ""
		},
	})
	if code != 0 {
		t.Fatalf("onboard --pair exited %d: stderr=%s stdout=%s", code, stderr.String(), stdout.String())
	}
	// Token must never be printed in stdout or stderr.
	creds, err := LoadCredentials(filepath.Join(cfgDir, "credentials.json"))
	if err != nil || creds.Local == nil || !strings.HasPrefix(creds.Local.BotToken, "lck_local_") {
		t.Fatalf("saved creds invalid: %+v err=%v", creds, err)
	}
	if strings.Contains(stdout.String(), creds.Local.BotToken) || strings.Contains(stderr.String(), creds.Local.BotToken) {
		t.Fatalf("plaintext token printed in CLI output")
	}
}
