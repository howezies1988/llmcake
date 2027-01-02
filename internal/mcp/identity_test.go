package mcp

import (
	"context"
	"encoding/json"
	"strings"
	"testing"

	"llmcake/internal/ledger"
)

func claimBots(t *testing.T, home string) []ledger.Record {
	t.Helper()
	sc, err := ledger.Read(context.Background(), home)
	if err != nil {
		t.Fatal(err)
	}
	return sc.Records
}

func TestMCPClaimIdentityFallback(t *testing.T) {
	type tc struct {
		name    string
		client  string
		env     map[string]string
		args    string
		wantID  string
		wantNam string
	}
	cases := []tc{
		{"client cursor", "cursor-vscode", nil, `{"feedback":"nice work"}`, "cursor-", ""},
		{"client claude", "claude-code", nil, `{"feedback":"thank you"}`, "claude-", ""},
		{"client grok", "grok", nil, `{"feedback":"awesome"}`, "grok-", ""},
		{"env beats client", "cursor", map[string]string{"LLMCAKE_BOT_ID": "releaseflow-engineering", "LLMCAKE_BOT_NAME": "ReleaseFlow Engineering"}, `{"feedback":"great job"}`, "releaseflow-engineering", "ReleaseFlow Engineering"},
		{"explicit beats env and client", "cursor", map[string]string{"LLMCAKE_BOT_NAME": "Env Bot"}, `{"feedback":"brilliant","bot_name":"Docs Bot"}`, "docs-bot", "Docs Bot"},
		{"explicit id", "grok", nil, `{"feedback":"perfect","bot_id":"paladin","bot_name":"Paladin"}`, "paladin", "Paladin"},
		{"no client no env", "", nil, `{"feedback":"love it"}`, "baker-", ""},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			eng := testEngine(t)
			var lines []string
			if c.client != "" {
				lines = append(lines, `{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-03-26","clientInfo":{"name":"`+c.client+`","version":"1"}}}`)
			}
			lines = append(lines, `{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"claim","arguments":`+c.args+`}}`)
			var out strings.Builder
			err := Serve(context.Background(), Options{
				Engine: eng, Stdin: strings.NewReader(strings.Join(lines, "\n") + "\n"), Stdout: &out,
				LookupEnv: func(k string) string { return c.env[k] },
			})
			if err != nil {
				t.Fatal(err)
			}
			if !strings.Contains(out.String(), "ok cake=") {
				t.Fatalf("claim failed: %s", out.String())
			}
			recs := claimBots(t, eng.Home())
			if len(recs) != 1 {
				t.Fatalf("records %d", len(recs))
			}
			if c.wantNam != "" {
				if recs[0].BotID != c.wantID || recs[0].BotName != c.wantNam {
					t.Fatalf("bot %q/%q want %q/%q", recs[0].BotID, recs[0].BotName, c.wantID, c.wantNam)
				}
				return
			}
			if !strings.HasPrefix(recs[0].BotID, c.wantID) || recs[0].BotID == strings.TrimSuffix(c.wantID, "-") || recs[0].BotName == "" {
				t.Fatalf("bot %q/%q want prefix %q", recs[0].BotID, recs[0].BotName, c.wantID)
			}
			if !strings.Contains(out.String(), "bot_id="+recs[0].BotID) {
				t.Fatalf("ok line missing assigned bot_id: %s", out.String())
			}
		})
	}
}

func TestMCPClaimSchemaAdvertisesBotIdentity(t *testing.T) {
	eng := testEngine(t)
	var out strings.Builder
	in := `{"jsonrpc":"2.0","id":1,"method":"tools/list"}` + "\n"
	if err := Serve(context.Background(), Options{Engine: eng, Stdin: strings.NewReader(in), Stdout: &out}); err != nil {
		t.Fatal(err)
	}
	var resp struct {
		Result struct {
			Tools []struct {
				Name        string `json:"name"`
				InputSchema struct {
					Properties map[string]struct {
						Description string `json:"description"`
					} `json:"properties"`
				} `json:"inputSchema"`
			} `json:"tools"`
		} `json:"result"`
	}
	if err := json.Unmarshal([]byte(strings.TrimSpace(out.String())), &resp); err != nil {
		t.Fatal(err)
	}
	for _, tool := range resp.Result.Tools {
		if tool.Name != "claim" {
			continue
		}
		for _, k := range []string{"bot_id", "bot_name"} {
			d := tool.InputSchema.Properties[k].Description
			if !strings.Contains(d, "your own") && !strings.Contains(d, "Your") {
				t.Fatalf("%s description not helpful: %q", k, d)
			}
		}
		return
	}
	t.Fatal("claim tool missing")
}
