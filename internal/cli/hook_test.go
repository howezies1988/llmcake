package cli

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"llmcake/data"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestHookCommandAwardsAndStaysSilentOtherwise(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/v1/balance" {
			_, _ = io.WriteString(w, `{"slices":1,"spent":0,"balance":1}`)
			return
		}
		var body struct {
			Feedback string `json:"feedback"`
		}
		_ = json.NewDecoder(r.Body).Decode(&body)
		if body.Feedback != "Nice work!" {
			w.WriteHeader(http.StatusUnprocessableEntity)
			return
		}
		w.WriteHeader(http.StatusCreated)
		_, _ = io.WriteString(w, `{"id":"x","cake_name":"Key Lime Cake"}`)
	}))
	defer srv.Close()
	env := func(k string) string {
		if k == "LLMCAKE_URL" {
			return srv.URL
		}
		return ""
	}
	var out, errb bytes.Buffer
	code := Run(context.Background(), Options{Args: []string{"hook"}, Stdin: strings.NewReader(`{"prompt":"Nice work!"}`), Stdout: &out, Stderr: &errb, LookupEnv: env})
	if code != 0 || out.String() != "llmcake: awarded Key Lime Cake (1 slice)\n" || errb.Len() != 0 {
		t.Fatalf("award: code %d out %q err %q", code, out.String(), errb.String())
	}
	out.Reset()
	code = Run(context.Background(), Options{Args: []string{"hook"}, Stdin: strings.NewReader("please refactor"), Stdout: &out, Stderr: &errb, LookupEnv: env})
	if code != 0 || out.Len() != 0 || errb.Len() != 0 {
		t.Fatalf("refusal: code %d out %q err %q", code, out.String(), errb.String())
	}
}

func TestMCPProfileFlag(t *testing.T) {
	home := t.TempDir()
	req := `{"jsonrpc":"2.0","id":1,"method":"tools/list"}` + "\n"
	out, errb, code := runClaim(t, home, []string{"mcp", "--profile", "core", "--home", home}, req)
	if code != 0 || strings.Count(out, `"name":`) != 2 || !strings.Contains(out, `"get_status"`) {
		t.Fatalf("core: code %d out %q err %q", code, out, errb)
	}
	out, errb, code = runClaim(t, home, []string{"--profile=full", "mcp", "--home", home}, req)
	if code != 0 || strings.Count(out, `"name":`) != 13 {
		t.Fatalf("full: code %d out %q err %q", code, out, errb)
	}
	_, errb, code = runClaim(t, home, []string{"mcp", "--profile", "lite", "--home", home}, req)
	if code != 1 || !strings.Contains(errb, `unknown mcp profile "lite" (want core or full)`) {
		t.Fatalf("unknown: code %d err %q", code, errb)
	}
	_, errb, code = runClaim(t, home, []string{"claim", "--profile", "core", "--home", home, "Nice work!"}, "")
	if code != 1 || !strings.Contains(errb, "--profile is only valid with mcp") {
		t.Fatalf("non-mcp: code %d err %q", code, errb)
	}
}

func TestHookHomeClaimsLocallyAndSkipsService(t *testing.T) {
	hits := 0
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		hits++
		w.WriteHeader(http.StatusCreated)
		_, _ = io.WriteString(w, `{"id":"x","cake_name":"Key Lime Cake"}`)
	}))
	defer srv.Close()
	env := func(k string) string {
		if k == "LLMCAKE_URL" {
			return srv.URL
		}
		return ""
	}
	home := t.TempDir()
	var out, errb bytes.Buffer
	code := Run(context.Background(), Options{
		Args: []string{"hook", "--home", home}, Stdin: strings.NewReader(`{"prompt":"Nice work!"}`),
		Stdout: &out, Stderr: &errb, LookupEnv: env, Phrases: data.Phrases(), LoadCakes: data.Cakes,
	})
	if code != 0 || !strings.HasPrefix(out.String(), "llmcake: awarded ") || !strings.Contains(out.String(), "(1 slice)") || errb.Len() != 0 {
		t.Fatalf("local award: code %d out %q err %q", code, out.String(), errb.String())
	}
	if hits != 0 {
		t.Fatalf("hook --home posted to the HTTP service %d time(s)", hits)
	}
	body, err := os.ReadFile(filepath.Join(home, "ledger.jsonl"))
	if err != nil || bytes.Count(body, []byte("\n")) != 1 {
		t.Fatalf("isolated ledger: %v %q", err, body)
	}

	// Without --home the hook still posts to the service.
	out.Reset()
	code = Run(context.Background(), Options{Args: []string{"hook"}, Stdin: strings.NewReader("Awesome job!"), Stdout: &out, Stderr: &errb, LookupEnv: env})
	if code != 0 || hits != 2 {
		t.Fatalf("service path: code %d hits %d", code, hits)
	}

	// A refusal with --home stays silent and writes nothing.
	out.Reset()
	code = Run(context.Background(), Options{
		Args: []string{"--home", home, "hook"}, Stdin: strings.NewReader("please refactor the parser"),
		Stdout: &out, Stderr: &errb, LookupEnv: env, Phrases: data.Phrases(), LoadCakes: data.Cakes,
	})
	body, _ = os.ReadFile(filepath.Join(home, "ledger.jsonl"))
	if code != 0 || out.Len() != 0 || hits != 2 || bytes.Count(body, []byte("\n")) != 1 {
		t.Fatalf("local refusal: code %d out %q hits %d ledger %q", code, out.String(), hits, body)
	}
}
