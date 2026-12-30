package httpapi

import (
	"net/http"
	"testing"
)

// The bot leaderboard (GET /v1/bots) reports lifetime slices earned and every
// slice spent, wardrobe purchases plus arcade expansions, for the default baker.
func TestBotsLeaderboardReportsEarnedAndSpent(t *testing.T) {
	ts := newTestServerWithSlices(t, 12)
	defer ts.Close()
	enableHumanOverride(t, ts.URL)

	before := fetchBots(t, ts.URL)["default"]
	if before.Slices != 12 || before.Spent != 0 || before.Balance != 12 {
		t.Fatalf("before spending: slices=%d spent=%d balance=%d, want 12/0/12", before.Slices, before.Spent, before.Balance)
	}

	// baseball-cap costs 2 slices.
	if r := postPath(t, ts.URL+"/v1/gear/buy", `{"item_id":"baseball-cap"}`); r.StatusCode != http.StatusCreated && r.StatusCode != http.StatusOK {
		t.Fatalf("buy gear: %d %s", r.StatusCode, r.Body)
	}
	// crypt_size tier 1 costs 3 slices.
	if r := postPath(t, ts.URL+"/v1/cartridges/dungeon-crawler/expand", `{"upgrade":"crypt_size"}`); r.StatusCode != http.StatusOK {
		t.Fatalf("expand: %d %s", r.StatusCode, r.Body)
	}

	after := fetchBots(t, ts.URL)["default"]
	if after.Slices != 12 {
		t.Fatalf("slices earned changed after spending: %d, want 12", after.Slices)
	}
	if after.Spent != 5 {
		t.Fatalf("spent = %d, want 5 (2 wardrobe + 3 arcade)", after.Spent)
	}
	if after.Balance != 7 {
		t.Fatalf("balance = %d, want 7", after.Balance)
	}
}
