package cli

import (
	"bytes"
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"llmcake/data"
)

type ledgerBot struct {
	BotID   string `json:"bot_id"`
	BotName string `json:"bot_name"`
}

func readLedgerBots(t *testing.T, home string) []ledgerBot {
	t.Helper()
	raw, err := os.ReadFile(filepath.Join(home, "ledger.jsonl"))
	if err != nil {
		t.Fatal(err)
	}
	var out []ledgerBot
	for _, line := range strings.Split(strings.TrimSpace(string(raw)), "\n") {
		if line == "" {
			continue
		}
		var rec ledgerBot
		if err := json.Unmarshal([]byte(line), &rec); err != nil {
			t.Fatal(err)
		}
		out = append(out, rec)
	}
	return out
}

func TestCLIAndLocalHookAttributeHostOutOfTheBox(t *testing.T) {
	cases := []struct {
		name   string
		args   func(home string) []string
		in     string
		env    map[string]string
		want   ledgerBot
		prefix bool
	}{
		{"cli cursor", func(h string) []string { return []string{"--home", h, "claim", "nice work"} }, "", map[string]string{"CURSOR_AGENT": "1"}, ledgerBot{"cursor-", ""}, true},
		{"cli claude", func(h string) []string { return []string{"--home", h, "claim", "thank you"} }, "", map[string]string{"CLAUDECODE": "1"}, ledgerBot{"claude-", ""}, true},
		{"cli env override", func(h string) []string { return []string{"--home", h, "claim", "great job"} }, "", map[string]string{"CURSOR_AGENT": "1", "LLMCAKE_BOT_NAME": "ReleaseFlow Engineering"}, ledgerBot{"releaseflow-engineering", "ReleaseFlow Engineering"}, false},
		{"cli plain terminal", func(h string) []string { return []string{"--home", h, "claim", "awesome"} }, "", nil, ledgerBot{}, false},
		{"local hook grok", func(h string) []string { return []string{"--home", h, "hook"} }, `{"hook_event_name":"UserPromptSubmit","prompt":"perfect"}`, map[string]string{"GROK_SESSION_ID": "g"}, ledgerBot{"grok-", ""}, true},
		{"local hook cursor", func(h string) []string { return []string{"hook", "--home", h} }, `{"hook_event_name":"beforeSubmitPrompt","prompt":"brilliant"}`, nil, ledgerBot{"cursor-", ""}, true},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			home := t.TempDir()
			var out, errb bytes.Buffer
			code := Run(context.Background(), Options{
				Args: c.args(home), Stdin: strings.NewReader(c.in), Stdout: &out, Stderr: &errb,
				LookupEnv: func(k string) string { return c.env[k] },
				Phrases:   data.Phrases(), LoadCakes: data.Cakes,
			})
			if code != 0 {
				t.Fatalf("code %d out %q err %q", code, out.String(), errb.String())
			}
			recs := readLedgerBots(t, home)
			if len(recs) != 1 {
				t.Fatalf("records %d out %q", len(recs), out.String())
			}
			if c.prefix {
				if !strings.HasPrefix(recs[0].BotID, c.want.BotID) || recs[0].BotID == strings.TrimSuffix(c.want.BotID, "-") || recs[0].BotName == "" {
					t.Fatalf("bot %+v want prefix %s", recs[0], c.want.BotID)
				}
				return
			}
			if recs[0] != c.want {
				t.Fatalf("bot %+v want %+v", recs[0], c.want)
			}
		})
	}
}
