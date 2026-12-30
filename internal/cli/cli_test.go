package cli

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
	"testing"
	"time"

	"llmcake/data"
	"llmcake/internal/catalog"
	"llmcake/internal/jsonx"
)

func TestHealthPredicate(t *testing.T) {
	body, err := jsonx.Encode(struct {
		OK bool `json:"ok"`
	}{OK: true})
	if err != nil {
		t.Fatal(err)
	}
	if !HealthOK(200, body) {
		t.Fatalf("rejected %q", body)
	}
	if HealthOK(200, []byte("{\"ok\":false}\n")) || HealthOK(500, body) || HealthOK(200, []byte("nope")) {
		t.Fatal("accepted a failure")
	}
}

func TestBind(t *testing.T) {
	host, port, err := ParseBind("")
	if err != nil || host != "127.0.0.1" || port != "8787" {
		t.Fatalf("%s %s %v", host, port, err)
	}
	if _, _, err := ParseBind(":8787"); err == nil {
		t.Fatal("empty host")
	}
	if _, _, err := ParseBind("example.com:8787"); err == nil {
		t.Fatal("public host")
	}
	for _, host := range []string{"127.0.0.1", "::1", "0.0.0.0", "::"} {
		h, p, err := ParseBind(netJoin(host, "8787"))
		if err != nil || h != host || p != "8787" {
			t.Fatalf("%s -> %s %s %v", host, h, p, err)
		}
		dial, err := DialAddr(h, p)
		if err != nil {
			t.Fatal(err)
		}
		if strings.Contains(dial, "0.0.0.0") || dial == "[::]:8787" || dial == "::" {
			t.Fatalf("dialed wildcard %s for %s", dial, host)
		}
		if host == "::1" && dial != "[::1]:8787" {
			t.Fatalf("dial %s", dial)
		}
		if host != "::1" && dial != "127.0.0.1:8787" {
			t.Fatalf("dial %s for %s", dial, host)
		}
	}
	for _, bind := range []string{
		"127.0.0.1:80@169.254.169.254",
		"0.0.0.0:443@example.com",
		"127.0.0.1:8787/v1/health",
		"127.0.0.1:08787",
		"127.0.0.1:65536",
		"[::1]:8787@evil.example",
	} {
		if _, _, err := ParseBind(bind); err == nil {
			t.Fatalf("accepted %s", bind)
		}
	}
	if err := Check(context.Background(), "127.0.0.1:80@169.254.169.254"); err == nil {
		t.Fatal("health dialed a crafted port")
	}
}

func TestDevGrantRequiresLocalFlag(t *testing.T) {
	home := t.TempDir()
	_, errb, code := runClaim(t, home, []string{"--home", home, "dev-grant"}, "")
	if code != 1 || !strings.Contains(errb, "LLMCAKE_DEV=1") {
		t.Fatalf("exit %d stderr %q", code, errb)
	}
}

func TestDevGrantAwardsWhenEnabled(t *testing.T) {
	home := t.TempDir()
	opt := baseOpt(t, home)
	opt.Args = []string{"--home", home, "dev-grant"}
	opt.LookupEnv = func(key string) string {
		if key == "LLMCAKE_DEV" {
			return "1"
		}
		return ""
	}
	var stdout, stderr bytes.Buffer
	opt.Stdout = &stdout
	opt.Stderr = &stderr
	code := Run(context.Background(), opt)
	if code != 0 {
		t.Fatalf("exit %d %q", code, stderr.String())
	}
	if stdout.String() != "ok slices=1000 lifetime=1000\n" {
		t.Fatalf("stdout %q", stdout.String())
	}
}

func TestClaimStdout(t *testing.T) {
	home := t.TempDir()
	out, errb, code := runClaim(t, home, []string{"--home", home, "claim", "thank", "you"}, "")
	if code != 0 {
		t.Fatalf("exit %d %q", code, errb)
	}
	if errb != "" {
		t.Fatalf("stderr %q", errb)
	}
	re := regexp.MustCompile(`^ok cake=tipsy-cake size=(sliver|slice|wedge|slab) name="Tipsy & Cake"( .*)?\n$`)
	if !re.MatchString(out) {
		t.Fatalf("stdout %q", out)
	}
	if !strings.Contains(out, "decision_prompt=") || !strings.Contains(out, "hold, buy, or redecorate") {
		t.Fatalf("missing decision prompt %q", out)
	}
	if strings.Contains(out, "redecorate_hint=") {
		t.Fatalf("unexpected redecorate hint %q", out)
	}
	if strings.Contains(out, `\u0026`) {
		t.Fatalf("escaped amp %q", out)
	}
	body, err := os.ReadFile(filepath.Join(home, "ledger.jsonl"))
	if err != nil {
		t.Fatal(err)
	}
	if !bytes.Contains(body, []byte(`"cake_name":"Tipsy & Cake"`)) {
		t.Fatalf("ledger %s", body)
	}
}

func TestMCPCommand(t *testing.T) {
	home := t.TempDir()
	out, errb, code := runClaim(t, home, []string{"mcp", "--home", home}, `{"jsonrpc":"2.0","id":1,"method":"ping"}`+"\n")
	if code != 0 {
		t.Fatalf("exit %d %q", code, errb)
	}
	if errb != "" {
		t.Fatalf("stderr %q", errb)
	}
	if !strings.Contains(out, `"jsonrpc":"2.0"`) {
		t.Fatalf("stdout %q", out)
	}
}

func TestHomeFlagPositions(t *testing.T) {
	homes := []func(home string) []string{
		func(home string) []string { return []string{"--home", home, "claim", "thank", "you"} },
		func(home string) []string { return []string{"claim", "--home", home, "thank", "you"} },
		func(home string) []string { return []string{"claim", "thank", "you", "--home", home} },
	}
	for _, args := range homes {
		home := t.TempDir()
		_, errb, code := runClaim(t, home, args(home), "")
		if code != 0 {
			t.Fatalf("exit %d %q", code, errb)
		}
		body, err := os.ReadFile(filepath.Join(home, "ledger.jsonl"))
		if err != nil {
			t.Fatal(err)
		}
		if !bytes.Contains(body, []byte(`"feedback":"thank you"`)) {
			t.Fatalf("ledger %s", body)
		}
	}
}

func TestRefusalsAndStdin(t *testing.T) {
	home := t.TempDir()
	out, errb, code := runClaim(t, home, []string{"--home", home, "claim", "hello"}, "")
	if code != 2 || out != "" || errb != "no-cake: no-positive-phrase\n" {
		t.Fatalf("code %d out %q err %q", code, out, errb)
	}
	out, errb, code = runClaim(t, home, []string{"--home", home, "claim", "not", "thank", "you"}, "")
	if code != 2 || errb != "no-cake: negated\n" {
		t.Fatalf("code %d err %q", code, errb)
	}
	if _, err := os.Stat(filepath.Join(home, "install_id")); !os.IsNotExist(err) {
		t.Fatal("install id created")
	}
	big := strings.Repeat("a", 4097)
	_, errb, code = runClaim(t, home, []string{"--home", home, "claim"}, big)
	if code != 3 || errb != "llmcake: stdin too long\n" {
		t.Fatalf("code %d err %q", code, errb)
	}
	_, errb, code = runClaim(t, home, []string{"--home", home, "claim"}, strings.Repeat("a", 4096))
	if code == 3 {
		t.Fatal("exact 4096 was treated as too long")
	}
	opt := baseOpt(t, home)
	opt.Args = []string{"--home", home, "claim"}
	opt.IsTerminal = func(io.Reader) bool { return true }
	var stdout, stderr bytes.Buffer
	opt.Stdout = &stdout
	opt.Stderr = &stderr
	if code := Run(context.Background(), opt); code != 1 {
		t.Fatalf("terminal exit %d %q", code, stderr.String())
	}
	out, errb, code = runClaim(t, home, []string{"--home", home, "claim", "--", "--home"}, "")
	if code != 2 || errb != "no-cake: no-positive-phrase\n" {
		t.Fatalf("dashdash code %d err %q out %q", code, errb, out)
	}
}

func TestUsageExits(t *testing.T) {
	home := t.TempDir()
	cases := [][]string{
		{"--nope"},
		{"--home"},
		{"claim", "--web", home, "thanks"},
		{"bake"},
	}
	for _, args := range cases {
		_, _, code := runClaim(t, home, args, "")
		if code != 1 {
			t.Fatalf("%v exit %d", args, code)
		}
	}
}

func TestServeRejectsBadBind(t *testing.T) {
	home := t.TempDir()
	opt := baseOpt(t, home)
	opt.Args = []string{"--home", home, "serve"}
	opt.LookupEnv = func(k string) string {
		if k == "LLMCAKE_BIND" {
			return ":8787"
		}
		return ""
	}
	var stdout, stderr bytes.Buffer
	opt.Stdout = &stdout
	opt.Stderr = &stderr
	code := Run(context.Background(), opt)
	if code != 3 || stdout.Len() != 0 || !strings.Contains(stderr.String(), "bind:") {
		t.Fatalf("code %d out %q err %q", code, stdout.String(), stderr.String())
	}
	if strings.Contains(stderr.String(), "listening") {
		t.Fatal("listened")
	}
}

func TestServeShutdown(t *testing.T) {
	home := t.TempDir()
	opt := baseOpt(t, home)
	opt.Args = []string{"--home", home, "serve"}
	opt.LookupEnv = func(k string) string {
		if k == "LLMCAKE_BIND" {
			return "127.0.0.1:0"
		}
		return ""
	}
	ctx, cancel := context.WithCancel(context.Background())
	var stderr safeBuf
	opt.Stderr = &stderr
	opt.Stdout = &bytes.Buffer{}
	done := make(chan int, 1)
	go func() { done <- Run(ctx, opt) }()
	deadline := time.Now().Add(2 * time.Second)
	for time.Now().Before(deadline) && !strings.Contains(stderr.String(), "listening 127.0.0.1:") {
		time.Sleep(10 * time.Millisecond)
	}
	if !strings.Contains(stderr.String(), "listening 127.0.0.1:") {
		t.Fatalf("stderr %q", stderr.String())
	}
	cancel()
	select {
	case code := <-done:
		if code != 0 {
			t.Fatalf("exit %d %q", code, stderr.String())
		}
	case <-time.After(4 * time.Second):
		t.Fatal("serve did not stop")
	}
}

func TestHealthIgnoresProxy(t *testing.T) {
	t.Setenv("HTTP_PROXY", "http://127.0.0.1:1")
	t.Setenv("http_proxy", "http://127.0.0.1:1")
	t.Setenv("HTTPS_PROXY", "http://127.0.0.1:1")
	t.Setenv("https_proxy", "http://127.0.0.1:1")
	t.Setenv("ALL_PROXY", "http://127.0.0.1:1")
	t.Setenv("all_proxy", "http://127.0.0.1:1")
	home := t.TempDir()
	opt := baseOpt(t, home)
	opt.Args = []string{"--home", home, "serve"}
	opt.LookupEnv = func(k string) string {
		if k == "LLMCAKE_BIND" {
			return "127.0.0.1:0"
		}
		return ""
	}
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	var stderr safeBuf
	opt.Stderr = &stderr
	opt.Stdout = &bytes.Buffer{}
	done := make(chan int, 1)
	go func() { done <- Run(ctx, opt) }()
	re := regexp.MustCompile(`listening 127\.0\.0\.1:(\d+)`)
	var port string
	deadline := time.Now().Add(2 * time.Second)
	for time.Now().Before(deadline) {
		if m := re.FindStringSubmatch(stderr.String()); m != nil {
			port = m[1]
			break
		}
		time.Sleep(10 * time.Millisecond)
	}
	if port == "" {
		t.Fatalf("stderr %q", stderr.String())
	}
	if err := Check(context.Background(), "127.0.0.1:"+port); err != nil {
		t.Fatal(err)
	}
	cancel()
	select {
	case code := <-done:
		if code != 0 {
			t.Fatalf("exit %d %q", code, stderr.String())
		}
	case <-time.After(4 * time.Second):
		t.Fatal("serve did not stop")
	}
}

func runClaim(t *testing.T, home string, args []string, stdin string) (string, string, int) {
	t.Helper()
	opt := baseOpt(t, home)
	opt.Args = args
	opt.Stdin = strings.NewReader(stdin)
	var stdout, stderr bytes.Buffer
	opt.Stdout = &stdout
	opt.Stderr = &stderr
	code := Run(context.Background(), opt)
	return stdout.String(), stderr.String(), code
}

func baseOpt(t *testing.T, home string) Options {
	t.Helper()
	raw := mustTipsy(t)
	return Options{
		Phrases: data.Phrases(),
		LoadCakes: func() ([]byte, error) {
			return raw, nil
		},
		LookupEnv: func(string) string { return "" },
		UserConfig: func() (string, error) {
			return home, nil
		},
	}
}

func mustTipsy(t *testing.T) []byte {
	t.Helper()
	raw, err := json.Marshal(struct {
		Version int            `json:"version"`
		Cakes   []catalog.Cake `json:"cakes"`
	}{Version: 1, Cakes: []catalog.Cake{{
		ID: "tipsy-cake", Name: "Tipsy & Cake", Origin: "England", Region: "europe",
		Description: "A dense Viennese chocolate cake with apricot jam under a dark chocolate glaze.",
		Shape:       "round", Layers: 1, Base: "sponge", Filling: "jam",
		Frosting: "glaze", Topping: "none", Garnish: "none",
		Colors: catalog.Colors{Crumb: "#3b2414", Frosting: "#2a1810", Filling: "#d0893a", Accent: "#f2e6d0"},
		Source: "https://en.wikipedia.org/wiki/Tipsy_cake",
	}}})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := catalog.Load(raw); err != nil {
		t.Fatal(err)
	}
	return raw
}

func netJoin(host, port string) string {
	if strings.Contains(host, ":") {
		return "[" + host + "]:" + port
	}
	return host + ":" + port
}

type safeBuf struct {
	mu sync.Mutex
	b  bytes.Buffer
}

func (s *safeBuf) Write(p []byte) (int, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.b.Write(p)
}

func (s *safeBuf) String() string {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.b.String()
}
