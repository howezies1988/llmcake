package httpapi

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"

	"llmcake/internal/cartridge"
	"llmcake/internal/engine"
)

func fetchBody(t *testing.T, url string) []byte {
	t.Helper()
	resp, err := http.Get(url)
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	body, err := io.ReadAll(resp.Body)
	if err != nil {
		t.Fatal(err)
	}
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("GET %s: status %d %s", url, resp.StatusCode, body)
	}
	return body
}

// nullPaths returns the JSON paths of every null value in body.
func nullPaths(t *testing.T, body []byte) []string {
	t.Helper()
	var v any
	if err := json.Unmarshal(body, &v); err != nil {
		t.Fatal(err)
	}
	var out []string
	var walk func(v any, path string)
	walk = func(v any, path string) {
		switch x := v.(type) {
		case nil:
			out = append(out, path)
		case map[string]any:
			for k, child := range x {
				walk(child, path+"."+k)
			}
		case []any:
			for _, child := range x {
				walk(child, path+"[]")
			}
		}
	}
	walk(v, "")
	return out
}

// Empty wardrobe slots (clothing and bottoms ship with no catalog items, and a
// fresh bot owns nothing) must marshal as [] rather than null, both in the
// per-slot lists of GET /v1/avatar/options and in slot_items of the catalog.
func TestAvatarOptionsHaveNoNullSlotLists(t *testing.T) {
	ts := httptest.NewServer(New(stubEngine(t), "", ioDiscard()).Handler())
	t.Cleanup(ts.Close)

	for _, q := range []string{"", "?bot_id=fresh-bot"} {
		body := fetchBody(t, ts.URL+"/v1/avatar/options"+q)
		var opts struct {
			Slots []string            `json:"slots"`
			Items map[string][]string `json:"items"`
		}
		if err := json.Unmarshal(body, &opts); err != nil {
			t.Fatal(err)
		}
		var raw struct {
			Items     map[string]json.RawMessage `json:"items"`
			SlotItems map[string]json.RawMessage `json:"slot_items"`
		}
		if err := json.Unmarshal(body, &raw); err != nil {
			t.Fatal(err)
		}
		for _, slot := range []string{"hair", "eyewear", "neck_tattoo", "clothing", "held_prop", "held_prop_left", "bottoms"} {
			items, ok := raw.Items[slot]
			if !ok {
				t.Fatalf("avatar/options%s: items missing slot %q: %s", q, slot, body)
			}
			if string(items) == "null" {
				t.Fatalf("avatar/options%s: items[%q] is null", q, slot)
			}
			if si, ok := raw.SlotItems[slot]; ok && string(si) == "null" {
				t.Fatalf("avatar/options%s: slot_items[%q] is null", q, slot)
			}
		}
		if nulls := nullPaths(t, body); len(nulls) != 0 {
			t.Fatalf("avatar/options%s: null values at %v", q, nulls)
		}
	}

	// The catalog's slot_items map shares the same slot lists; clothing and
	// bottoms are empty there and must still be [].
	cat := fetchBody(t, ts.URL+"/v1/gear/catalog")
	var rawCat struct {
		SlotItems map[string]json.RawMessage `json:"slot_items"`
	}
	if err := json.Unmarshal(cat, &rawCat); err != nil {
		t.Fatal(err)
	}
	for _, slot := range []string{"clothing", "bottoms"} {
		si, ok := rawCat.SlotItems[slot]
		if !ok {
			t.Fatalf("catalog slot_items missing %q", slot)
		}
		if string(si) != "[]" {
			t.Fatalf("catalog slot_items[%q] = %s, want []", slot, si)
		}
	}
	if nulls := nullPaths(t, cat); len(nulls) != 0 {
		t.Fatalf("gear/catalog: null values at %v", nulls)
	}
}

func defaultNames(t *testing.T, base string) (balanceName, botsName string) {
	t.Helper()
	var bal struct {
		BotID   string `json:"bot_id"`
		BotName string `json:"bot_name"`
	}
	if err := json.Unmarshal(fetchBody(t, base+"/v1/balance"), &bal); err != nil {
		t.Fatal(err)
	}
	bots := fetchBots(t, base)
	row, ok := bots["default"]
	if !ok {
		t.Fatalf("/v1/bots has no default row: %+v", bots)
	}
	return bal.BotName, row.BotName
}

// GET /v1/balance and GET /v1/bots agree on the default baker's display name:
// "Primary Baker" on a fresh install, "Bimble" once the arcade leaderboard has
// "Bimble" entries for the default baker.
func TestDefaultDisplayNameAgreesAcrossBalanceAndBots(t *testing.T) {
	home := t.TempDir()
	eng := realEngine(t, home)
	eng.SetAntiGaming(engine.AntiGamingPolicy{Disabled: true})
	ts := httptest.NewServer(New(eng, "", ioDiscard()).Handler())
	t.Cleanup(ts.Close)

	if bal, bots := defaultNames(t, ts.URL); bal != "Primary Baker" || bots != "Primary Baker" {
		t.Fatalf("fresh install: balance %q, bots %q, want both %q", bal, bots, "Primary Baker")
	}

	// Arcade leaderboard rows for the default baker carry no bot_id, as on a
	// real install where the human plays as "Bimble".
	doc := map[string]any{
		"v": 1,
		"leaderboard": map[string][]cartridge.LeaderboardEntry{
			"dungeon-crawler": {
				{ID: "lb1", CartridgeID: "dungeon-crawler", PlayerName: "Bimble", Score: 100},
				{ID: "lb2", CartridgeID: "dungeon-crawler", PlayerName: "Bimble", Score: 90},
			},
		},
	}
	raw, err := json.Marshal(doc)
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(home, "cartridges.json"), raw, 0o600); err != nil {
		t.Fatal(err)
	}
	if bal, bots := defaultNames(t, ts.URL); bal != "Bimble" || bots != "Bimble" {
		t.Fatalf("with Bimble leaderboard entries: balance %q, bots %q, want both %q", bal, bots, "Bimble")
	}
}
