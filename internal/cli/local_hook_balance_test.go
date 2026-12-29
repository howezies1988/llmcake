package cli

import (
	"bytes"
	"context"
	"encoding/hex"
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"llmcake/data"
	"llmcake/internal/gear"
	"llmcake/internal/id"
	"llmcake/internal/jsonx"
	"llmcake/internal/ledger"
)

// The local --home hook reports the claiming bot's own wallet, not the
// install-wide record count minus the default baker's spend.
//
// The default baker's earlier slices are seeded straight into the ledger with
// old timestamps, so no live claim trips the 45s per-bot cooldown and every
// hook run below is a real award.
func TestLocalHookReportsClaimingBotBalance(t *testing.T) {
	home := t.TempDir()
	run := func(prompt, bot string) string {
		t.Helper()
		var out, errb bytes.Buffer
		code := Run(context.Background(), Options{
			Args: []string{"hook", "--home", home}, Stdin: strings.NewReader(prompt),
			Stdout: &out, Stderr: &errb,
			LookupEnv: func(k string) string {
				if k == "LLMCAKE_BOT_ID" && bot != "" {
					return bot
				}
				if k == "LLMCAKE_BOT_NAME" && bot != "" {
					return bot
				}
				return ""
			},
			Phrases: data.Phrases(), LoadCakes: data.Cakes,
		})
		if code != 0 || errb.Len() != 0 {
			t.Fatalf("code %d err %q", code, errb.String())
		}
		return out.String()
	}

	// One live default claim creates the install id and a template record.
	if got := run("Nice work!", ""); !strings.Contains(got, "(1 slice)") {
		t.Fatalf("default first: %q", got)
	}
	seedOldSlices(t, home)

	// Ledger now: default has 3 old slices, bot-a has 1 old slice.
	// bot-a's first live slice makes its own balance 2, while the ledger holds
	// 5 records and the default baker has 3.
	if got := run("Awesome job!", "bot-a"); !strings.HasPrefix(got, "llmcake: awarded ") || !strings.Contains(got, "(2 slices)") {
		t.Fatalf("bot-a first live claim: %q", got)
	}

	// Spend two of the default baker's slices on a 2-slice cap; bot-a's balance must not change.
	if _, err := gear.ApplyForBot(context.Background(), home, gear.DefaultBotID, "baseball-cap", false, 2); err != nil {
		t.Fatalf("buy for default: %v", err)
	}
	if got := run("Brilliant!", "bot-b"); !strings.HasPrefix(got, "llmcake: awarded ") || !strings.Contains(got, "(1 slice)") {
		t.Fatalf("bot-b first claim after default spend: %q", got)
	}
	if got := run("Wonderful!", ""); !strings.HasPrefix(got, "llmcake: awarded ") || !strings.Contains(got, "(2 slices)") {
		t.Fatalf("default after spend: %q", got)
	}

	// bot-a still owns 2 slices: read its balance through the same local path.
	list, err := ledger.Read(context.Background(), home)
	if err != nil {
		t.Fatal(err)
	}
	counts := map[string]int{}
	for _, rec := range list.Records {
		counts[gear.NormalizeBotID(rec.BotID)]++
	}
	if counts["bot-a"] != 2 || counts[gear.DefaultBotID] != 4 || counts["bot-b"] != 1 {
		t.Fatalf("ledger counts by bot: %v", counts)
	}
}

// seedOldSlices rewrites the ledger so the default baker has three slices and
// bot-a has one, all earned hours ago (outside every anti-gaming window).
func seedOldSlices(t *testing.T, home string) {
	t.Helper()
	path := filepath.Join(home, "ledger.jsonl")
	body, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	lines := bytes.Split(bytes.TrimSpace(body), []byte("\n"))
	if len(lines) != 1 {
		t.Fatalf("expected 1 seed record, got %d", len(lines))
	}
	var tmpl ledger.Record
	if err := json.Unmarshal(lines[0], &tmpl); err != nil {
		t.Fatal(err)
	}
	install, err := hex.DecodeString(tmpl.InstallID)
	if err != nil {
		t.Fatal(err)
	}
	old := time.Now().Add(-3 * time.Hour).UnixMilli()
	seeds := []struct {
		feedback, botID, botName string
	}{
		{"thank you for the lovely docs", "", ""},
		{"thanks for the tidy release notes", "", ""},
		{"kudos on the patient code review", "", ""},
		{"great job on the bot-a migration", "bot-a", "bot-a"},
	}
	var out bytes.Buffer
	for i, s := range seeds {
		rec := tmpl
		rec.Seq = uint64(i + 1)
		rec.CreatedUnixMs = old + int64(i)*int64(10*time.Minute/time.Millisecond)
		rec.Feedback = s.feedback
		rec.BotID = s.botID
		rec.BotName = s.botName
		_, hexID, err := id.Compute(install, rec.Seq, uint64(rec.CreatedUnixMs), rec.Feedback)
		if err != nil {
			t.Fatal(err)
		}
		rec.ID = hexID
		line, err := jsonx.Encode(rec)
		if err != nil {
			t.Fatal(err)
		}
		out.Write(line)
	}
	if err := os.WriteFile(path, out.Bytes(), 0o600); err != nil {
		t.Fatal(err)
	}
	sc, err := ledger.Read(context.Background(), home)
	if err != nil {
		t.Fatal(err)
	}
	if len(sc.Records) != 4 || sc.Rejected != 0 {
		t.Fatalf("seeded ledger: %d records, %d rejected", len(sc.Records), sc.Rejected)
	}
}
