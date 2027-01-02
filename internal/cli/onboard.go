package cli

import (
	"bytes"
	"context"
	"encoding/json"
	"flag"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"

	"llmcake/internal/botident"
	"llmcake/internal/jsonx"
)

const (
	defaultLocalURL     = "http://127.0.0.1:8787"
	defaultContainerURL = "http://host.docker.internal:8787"
	defaultPublicURL    = "https://api.llmcake.workers.dev"
)

func onboard(ctx context.Context, opt Options, args []string) int {
	fs := flag.NewFlagSet("onboard", flag.ContinueOnError)
	fs.SetOutput(opt.Stderr)
	pair := fs.Bool("pair", false, "run device-code pairing and save scoped bot token(s) to ~/.llmcake/credentials.json")
	status := fs.Bool("status", false, "show configured onboarding targets (tokens redacted)")
	revoke := fs.Bool("revoke", false, "revoke saved token(s) and clear local credentials")
	asJSON := fs.Bool("json", false, "emit machine-readable JSON")
	target := fs.String("target", "auto", "target bakery: auto, local, public, or both")
	botID := fs.String("bot-id", "", "desired bot_id slug (optional)")
	botName := fs.String("bot-name", "", "desired display name (optional)")
	harness := fs.String("harness", "cli", "harness label (cursor, claude-code, codex, grok-bot, etc.)")
	localURL := fs.String("local-url", defaultLocalURL, "local bakery base URL")
	publicURL := fs.String("public-url", defaultPublicURL, "public bakery API base URL")
	noProbe := fs.Bool("no-probe", false, "skip network reachability probes")
	if err := fs.Parse(args); err != nil {
		return 1
	}

	credPath, err := CredentialsPath(opt.LookupEnv)
	if err != nil {
		fmt.Fprintf(opt.Stderr, "llmcake: %v\n", err)
		return 3
	}
	creds, err := LoadCredentials(credPath)
	if err != nil {
		fmt.Fprintf(opt.Stderr, "llmcake: read credentials: %v\n", err)
		return 3
	}

	if *revoke {
		return onboardRevoke(ctx, opt, credPath, creds, *asJSON)
	}
	if *status {
		return onboardStatus(opt, credPath, creds, *asJSON)
	}

	client := &http.Client{Timeout: 4 * time.Second}
	localOK, containerOK, publicOK := false, false, false
	effectiveLocal := strings.TrimRight(*localURL, "/")
	localHostHdr := ""
	if !*noProbe {
		localOK = probeHealth(ctx, client, effectiveLocal+"/v1/health", "")
		if !localOK && effectiveLocal == defaultLocalURL {
			containerOK = probeHealth(ctx, client, defaultContainerURL+"/v1/health", "127.0.0.1:8787")
			if containerOK {
				effectiveLocal = defaultContainerURL
				localHostHdr = "127.0.0.1:8787"
				localOK = true
			}
		}
		publicOK = probeHealth(ctx, client, strings.TrimRight(*publicURL, "/")+"/health", "")
	}

	if !*pair {
		out := map[string]any{
			"ok":                 true,
			"credentials_path":   credPath,
			"local_reachable":    localOK,
			"container_bridge":   containerOK,
			"public_reachable":   publicOK,
			"local_url":          effectiveLocal,
			"public_url":         strings.TrimRight(*publicURL, "/"),
			"configured_targets": creds.Targets,
			"next_step":          "Run 'llmcake onboard --pair' to pair with a one-click short code (no pasted secrets).",
		}
		if *asJSON {
			writeJSONOut(opt.Stdout, out)
			return 0
		}
		fmt.Fprintln(opt.Stdout, "llmcake zero-friction onboarding")
		fmt.Fprintf(opt.Stdout, "  local bakery (%s): %s\n", effectiveLocal, boolWord(localOK, "reachable", "not running"))
		fmt.Fprintf(opt.Stdout, "  public bakery (%s): %s\n", strings.TrimRight(*publicURL, "/"), boolWord(publicOK, "reachable", "offline"))
		fmt.Fprintf(opt.Stdout, "  credentials: %s (targets: %s)\n", credPath, joinOrNone(creds.Targets))
		fmt.Fprintln(opt.Stdout, "  next: run 'llmcake onboard --pair' to pair with a one-click code.")
		return 0
	}

	who := botident.Normalize(*botID, *botName)
	if who.Empty() {
		who = botident.ResolveCLI(opt.LookupEnv)
	}
	wantLocal, wantPublic := resolveTargets(*target, localOK, publicOK)
	if !wantLocal && !wantPublic {
		fmt.Fprintln(opt.Stderr, "llmcake: no target bakery is reachable (start local Docker or check network for public bakery)")
		return 3
	}

	paired := map[string]any{}
	if wantLocal {
		tc, err := runDevicePair(ctx, opt.Stderr, client, effectiveLocal+"/v1/pair", localHostHdr, who.ID, who.Name, *harness)
		if err != nil {
			fmt.Fprintf(opt.Stderr, "llmcake: local pairing failed: %v\n", err)
			return 3
		}
		tc.URL = effectiveLocal
		tc.HostHdr = localHostHdr
		tc.Harness = *harness
		creds.SetLocal(tc)
		creds.Targets = addUnique(creds.Targets, "local")
		paired["local"] = map[string]string{"bot_id": tc.BotID, "bot_name": tc.BotName, "token": MaskToken(tc.BotToken)}
	}
	if wantPublic {
		pubBase := strings.TrimRight(*publicURL, "/")
		tc, err := runDevicePair(ctx, opt.Stderr, client, pubBase+"/api/pair", "", who.ID, who.Name, *harness)
		if err != nil {
			fmt.Fprintf(opt.Stderr, "llmcake: public pairing failed: %v\n", err)
			return 3
		}
		tc.URL = pubBase
		tc.Harness = *harness
		creds.SetPublic(tc)
		creds.Targets = addUnique(creds.Targets, "public")
		paired["public"] = map[string]string{"bot_id": tc.BotID, "bot_name": tc.BotName, "token": MaskToken(tc.BotToken)}
	}
	if err := SaveCredentials(credPath, creds); err != nil {
		fmt.Fprintf(opt.Stderr, "llmcake: save credentials: %v\n", err)
		return 3
	}
	if *asJSON {
		writeJSONOut(opt.Stdout, map[string]any{"ok": true, "credentials_path": credPath, "targets": creds.Targets, "paired": paired})
		return 0
	}
	fmt.Fprintf(opt.Stdout, "ok paired targets=%s credentials=%s (mode 0600)\n", strings.Join(creds.Targets, ","), credPath)
	return 0
}

func runDevicePair(ctx context.Context, out io.Writer, client *http.Client, pairPrefix, hostHdr, botID, botName, harness string) (TargetCredentials, error) {
	bodyBytes, err := jsonx.Encode(map[string]string{"bot_id": botID, "bot_name": botName, "harness": harness})
	if err != nil {
		return TargetCredentials{}, err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, pairPrefix+"/start", bytes.NewReader(bodyBytes))
	if err != nil {
		return TargetCredentials{}, err
	}
	req.Header.Set("Content-Type", "application/json")
	if hostHdr != "" {
		req.Host = hostHdr
	}
	resp, err := client.Do(req)
	if err != nil {
		return TargetCredentials{}, err
	}
	defer resp.Body.Close()
	raw, _ := io.ReadAll(io.LimitReader(resp.Body, 16<<10))
	if resp.StatusCode != http.StatusCreated && resp.StatusCode != http.StatusOK {
		return TargetCredentials{}, fmt.Errorf("pair/start HTTP %d: %s", resp.StatusCode, strings.TrimSpace(string(raw)))
	}
	var started struct {
		DeviceCode      string `json:"device_code"`
		UserCode        string `json:"user_code"`
		VerificationURL string `json:"verification_url"`
		BotID           string `json:"bot_id"`
		BotName         string `json:"bot_name"`
		Interval        int    `json:"interval"`
		ExpiresIn       int    `json:"expires_in"`
	}
	if err := json.Unmarshal(raw, &started); err != nil || started.DeviceCode == "" {
		return TargetCredentials{}, fmt.Errorf("invalid pair/start response")
	}
	fmt.Fprintf(out, "Approve bot %q (%s) by opening:\n  %s\n  Short code: %s\nWaiting for approval...\n", started.BotName, started.BotID, started.VerificationURL, started.UserCode)
	interval := time.Duration(started.Interval) * time.Second
	if interval <= 0 {
		interval = 2 * time.Second
	}
	deadline := time.Now().Add(time.Duration(started.ExpiresIn) * time.Second)
	if started.ExpiresIn <= 0 {
		deadline = time.Now().Add(10 * time.Minute)
	}
	for {
		if time.Now().After(deadline) {
			return TargetCredentials{}, fmt.Errorf("pairing timed out")
		}
		pollBody, _ := jsonx.Encode(map[string]string{"device_code": started.DeviceCode})
		preq, err := http.NewRequestWithContext(ctx, http.MethodPost, pairPrefix+"/poll", bytes.NewReader(pollBody))
		if err != nil {
			return TargetCredentials{}, err
		}
		preq.Header.Set("Content-Type", "application/json")
		if hostHdr != "" {
			preq.Host = hostHdr
		}
		presp, err := client.Do(preq)
		if err != nil {
			return TargetCredentials{}, err
		}
		praw, _ := io.ReadAll(io.LimitReader(presp.Body, 16<<10))
		_ = presp.Body.Close()
		var polled struct {
			Status   string `json:"status"`
			BotID    string `json:"bot_id"`
			BotName  string `json:"bot_name"`
			BotToken string `json:"bot_token"`
		}
		_ = json.Unmarshal(praw, &polled)
		if presp.StatusCode == http.StatusOK && polled.Status == "approved" && polled.BotToken != "" {
			return TargetCredentials{BotID: polled.BotID, BotName: polled.BotName, BotToken: polled.BotToken}, nil
		}
		if presp.StatusCode == http.StatusForbidden || polled.Status == "denied" {
			return TargetCredentials{}, fmt.Errorf("pairing was denied")
		}
		if presp.StatusCode == http.StatusGone || polled.Status == "expired" {
			return TargetCredentials{}, fmt.Errorf("pairing code expired")
		}
		select {
		case <-ctx.Done():
			return TargetCredentials{}, ctx.Err()
		case <-time.After(interval):
		}
	}
}

func onboardStatus(opt Options, credPath string, creds Credentials, asJSON bool) int {
	summary := map[string]any{
		"ok":               true,
		"credentials_path": credPath,
		"targets":          creds.Targets,
	}
	if creds.Local != nil {
		summary["local"] = map[string]string{"url": creds.Local.URL, "bot_id": creds.Local.BotID, "bot_name": creds.Local.BotName, "token": MaskToken(creds.Local.BotToken)}
	}
	if creds.Public != nil {
		summary["public"] = map[string]string{"url": creds.Public.URL, "bot_id": creds.Public.BotID, "bot_name": creds.Public.BotName, "token": MaskToken(creds.Public.BotToken)}
	}
	if asJSON {
		writeJSONOut(opt.Stdout, summary)
		return 0
	}
	fmt.Fprintf(opt.Stdout, "credentials: %s\ntargets: %s\n", credPath, joinOrNone(creds.Targets))
	if creds.Local != nil {
		fmt.Fprintf(opt.Stdout, "  local:  %s as %s (%s) token=%s\n", creds.Local.URL, creds.Local.BotName, creds.Local.BotID, MaskToken(creds.Local.BotToken))
	}
	if creds.Public != nil {
		fmt.Fprintf(opt.Stdout, "  public: %s as %s (%s) token=%s\n", creds.Public.URL, creds.Public.BotName, creds.Public.BotID, MaskToken(creds.Public.BotToken))
	}
	return 0
}

func onboardRevoke(ctx context.Context, opt Options, credPath string, creds Credentials, asJSON bool) int {
	client := &http.Client{Timeout: 4 * time.Second}
	revoked := []string{}
	kinds := map[string]bool{}
	for _, st := range creds.AllTargets() {
		tc := st.tc
		if st.kind == "local" {
			postRevoke(ctx, client, strings.TrimRight(tc.URL, "/")+"/v1/pair/revoke", tc.HostHdr, tc.BotToken, tc.BotID)
		} else {
			postRevoke(ctx, client, strings.TrimRight(tc.URL, "/")+"/api/pair/revoke", "", tc.BotToken, tc.BotID)
		}
		kinds[st.kind] = true
	}
	for _, kind := range []string{"local", "public"} {
		if kinds[kind] {
			revoked = append(revoked, kind)
		}
	}
	_ = SaveCredentials(credPath, Credentials{V: 1})
	if asJSON {
		writeJSONOut(opt.Stdout, map[string]any{"ok": true, "revoked": revoked})
		return 0
	}
	fmt.Fprintf(opt.Stdout, "ok revoked=%s\n", joinOrNone(revoked))
	return 0
}

func postRevoke(ctx context.Context, client *http.Client, endpoint, hostHdr, token, botID string) {
	body, _ := jsonx.Encode(map[string]string{"bot_id": botID})
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, bytes.NewReader(body))
	if err != nil {
		return
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+token)
	if hostHdr != "" {
		req.Host = hostHdr
	}
	resp, err := client.Do(req)
	if err == nil {
		_ = resp.Body.Close()
	}
}

func forwardPublicClaim(ctx context.Context, tc *TargetCredentials, praise string) string {
	if tc == nil || strings.TrimSpace(tc.URL) == "" || strings.TrimSpace(tc.BotToken) == "" {
		return ""
	}
	body, err := jsonx.Encode(map[string]any{
		"bot_id":   tc.BotID,
		"bot_name": tc.BotName,
		"praise":   praise,
		"ts":       time.Now().UnixMilli(),
	})
	if err != nil {
		return "skipped"
	}
	client := &http.Client{Timeout: 5 * time.Second}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, strings.TrimRight(tc.URL, "/")+"/api/claim", bytes.NewReader(body))
	if err != nil {
		return "skipped"
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("X-Bot-Token", tc.BotToken)
	resp, err := client.Do(req)
	if err != nil {
		return "offline"
	}
	defer resp.Body.Close()
	if resp.StatusCode == http.StatusCreated || resp.StatusCode == http.StatusOK {
		return "ok"
	}
	return fmt.Sprintf("http-%d", resp.StatusCode)
}

func probeHealth(ctx context.Context, client *http.Client, endpoint, hostHdr string) bool {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, endpoint, nil)
	if err != nil {
		return false
	}
	if hostHdr != "" {
		req.Host = hostHdr
	}
	resp, err := client.Do(req)
	if err != nil {
		return false
	}
	_ = resp.Body.Close()
	return resp.StatusCode == http.StatusOK
}

func resolveTargets(flagVal string, localOK, publicOK bool) (bool, bool) {
	switch strings.ToLower(strings.TrimSpace(flagVal)) {
	case "local":
		return true, false
	case "public":
		return false, true
	case "both":
		return true, true
	default:
		return localOK, publicOK
	}
}

func addUnique(list []string, item string) []string {
	for _, v := range list {
		if v == item {
			return list
		}
	}
	return append(list, item)
}

func boolWord(v bool, yes, no string) string {
	if v {
		return yes
	}
	return no
}

func joinOrNone(list []string) string {
	if len(list) == 0 {
		return "none"
	}
	return strings.Join(list, ",")
}

func writeJSONOut(w io.Writer, v any) {
	raw, err := jsonx.Encode(v)
	if err == nil {
		_, _ = w.Write(raw)
	}
}
