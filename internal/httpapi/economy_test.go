package httpapi

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"sync"
	"testing"
)

func TestBalanceEqualsAwardsAndProgression(t *testing.T) {
	eng := stubEngine(t)
	ts := httptest.NewServer(New(eng, "", ioDiscard()).Handler())
	t.Cleanup(ts.Close)
	zero := getJSON(t, ts.URL+"/v1/balance")
	if zero.StatusCode != 200 || !bytes.Contains(zero.Body, []byte(`"slices":0`)) || !bytes.Contains(zero.Body, []byte(`"baker_rank":1`)) {
		t.Fatalf("empty %d %s", zero.StatusCode, zero.Body)
	}
	for i := 0; i < 6; i++ {
		if post(t, ts.URL, `{"feedback":"thank you"}`).StatusCode != 201 {
			t.Fatalf("award %d", i)
		}
	}
	got := getJSON(t, ts.URL+"/v1/balance")
	var bal balanceJSON
	if err := json.Unmarshal(got.Body, &bal); err != nil {
		t.Fatal(err)
	}
	if bal.Slices != 6 || bal.Balance != 6 || bal.SlicesPerCake != 7 || bal.FullCakes != 0 || bal.CakeProgress != 6 || bal.BakerRank != 2 || bal.BakerRankTitle != "Sous Whisk" || bal.NextRankSlices != 14 {
		t.Fatalf("unexpected progression: %+v", bal)
	}
	// 7th slice rolls over to 1 Full Cake
	if post(t, ts.URL, `{"feedback":"awesome work"}`).StatusCode != 201 {
		t.Fatal("7th award")
	}
	got = getJSON(t, ts.URL+"/v1/balance")
	if err := json.Unmarshal(got.Body, &bal); err != nil {
		t.Fatal(err)
	}
	if bal.FullCakes != 1 || bal.CakeProgress != 0 {
		t.Fatalf("expected 1 full cake, got %+v", bal)
	}
}

func TestUnkindDoesNotChangeBalance(t *testing.T) {
	eng := stubEngine(t)
	ts := httptest.NewServer(New(eng, "", ioDiscard()).Handler())
	t.Cleanup(ts.Close)
	if post(t, ts.URL, `{"feedback":"thank you"}`).StatusCode != 201 {
		t.Fatal("award")
	}
	bad := post(t, ts.URL, `{"feedback":"thank you idiot"}`)
	if bad.StatusCode != 422 || !bytes.Contains(bad.Body, []byte(`"not-kind"`)) {
		t.Fatalf("unkind %d %s", bad.StatusCode, bad.Body)
	}
	got := getJSON(t, ts.URL+"/v1/balance")
	if !bytes.Contains(got.Body, []byte(`"slices":1`)) {
		t.Fatalf("balance moved %s", got.Body)
	}
}

func TestEquipSpendsAndRankLock(t *testing.T) {
	eng := stubEngine(t)
	ts := httptest.NewServer(New(eng, "", ioDiscard()).Handler())
	t.Cleanup(ts.Close)
	enableHumanOverride(t, ts.URL)
	first := post(t, ts.URL, `{"feedback":"thank you"}`)
	if first.StatusCode != 201 {
		t.Fatal(string(first.Body))
	}
	var claim ClaimJSON
	if err := json.Unmarshal(first.Body, &claim); err != nil {
		t.Fatal(err)
	}
	// baseball-cap costs 2 slices; balance is 1
	poor := postPath(t, ts.URL+"/v1/gear/ball-cap", `{"equip":true}`)
	if poor.StatusCode != 422 || !bytes.Contains(poor.Body, []byte(`"insufficient"`)) {
		t.Fatalf("poor %d %s", poor.StatusCode, poor.Body)
	}
	// rainbow-cap requires Rank 2; with 1 slice (Rank 1) returns 409 rank-locked
	locked := postPath(t, ts.URL+"/v1/gear/buy", `{"item_id":"rainbow-cap"}`)
	if locked.StatusCode != 409 || !bytes.Contains(locked.Body, []byte(`"rank-locked"`)) {
		t.Fatalf("locked %d %s", locked.StatusCode, locked.Body)
	}
	if post(t, ts.URL, `{"feedback":"thank you"}`).StatusCode != 201 {
		t.Fatal("second award")
	}
	bought := postPath(t, ts.URL+"/v1/gear/ball-cap", `{"equip":true}`)
	if bought.StatusCode != 201 {
		t.Fatalf("buy %d %s", bought.StatusCode, bought.Body)
	}
	bal := getJSON(t, ts.URL+"/v1/balance")
	if !bytes.Contains(bal.Body, []byte(`"spent":2`)) {
		t.Fatalf("spent %s", bal.Body)
	}
	again := post(t, ts.URL, `{"feedback":"congratulations"}`)
	if again.StatusCode != 201 {
		t.Fatalf("after gear %d %s", again.StatusCode, again.Body)
	}
	var second ClaimJSON
	if err := json.Unmarshal(again.Body, &second); err != nil {
		t.Fatal(err)
	}
	if second.ID == claim.ID {
		t.Fatal("claim id reused")
	}
	if second.CakeID == "" || second.Size == "" {
		t.Fatalf("award shape %+v", second)
	}
}

func TestGearWishlistRoundTrip(t *testing.T) {
	eng := stubEngine(t)
	ts := httptest.NewServer(New(eng, "", ioDiscard()).Handler())
	t.Cleanup(ts.Close)

	set := postPath(t, ts.URL+"/v1/gear/wishlist", `{"item_id":"baseball-cap"}`)
	if set.StatusCode != 200 || !bytes.Contains(set.Body, []byte(`"wishlist_id":"baseball-cap"`)) {
		t.Fatalf("set wishlist %d %s", set.StatusCode, set.Body)
	}
	list := getJSON(t, ts.URL+"/v1/gear")
	if list.StatusCode != 200 || !bytes.Contains(list.Body, []byte(`"wishlist_id":"baseball-cap"`)) {
		t.Fatalf("get gear %d %s", list.StatusCode, list.Body)
	}
	bad := postPath(t, ts.URL+"/v1/gear/wishlist", `{"item_id":"nope"}`)
	if bad.StatusCode != 404 {
		t.Fatalf("unknown wishlist %d %s", bad.StatusCode, bad.Body)
	}
	cleared := postPath(t, ts.URL+"/v1/gear/wishlist", `{"item_id":""}`)
	if cleared.StatusCode != 200 || !bytes.Contains(cleared.Body, []byte(`"wishlist_id":""`)) {
		t.Fatalf("clear wishlist %d %s", cleared.StatusCode, cleared.Body)
	}
}

func TestGearConcurrentPurchaseCannotOverspend(t *testing.T) {
	eng := stubEngine(t)
	ts := httptest.NewServer(New(eng, "", ioDiscard()).Handler())
	t.Cleanup(ts.Close)
	enableHumanOverride(t, ts.URL)
	for i := 0; i < 3; i++ {
		if post(t, ts.URL, `{"feedback":"thank you"}`).StatusCode != 201 {
			t.Fatalf("award %d", i)
		}
	}
	// Balance is 3: apple (3) and baseball-cap (2) cannot both be purchased.
	targets := []string{"apple", "baseball-cap", "apple", "baseball-cap"}
	start := make(chan struct{})
	var wg sync.WaitGroup
	for _, id := range targets {
		wg.Add(1)
		go func(itemID string) {
			defer wg.Done()
			<-start
			resp := postPath(t, ts.URL+"/v1/gear/"+itemID, `{"equip":true}`)
			if resp.StatusCode != 201 && resp.StatusCode != 422 {
				t.Errorf("item %s unexpected status %d %s", itemID, resp.StatusCode, resp.Body)
			}
		}(id)
	}
	close(start)
	wg.Wait()

	balResp := getJSON(t, ts.URL+"/v1/balance")
	var bal balanceJSON
	if err := json.Unmarshal(balResp.Body, &bal); err != nil {
		t.Fatal(err)
	}
	if bal.Spent > bal.Slices {
		t.Fatalf("overspent: spent %d > slices %d", bal.Spent, bal.Slices)
	}
}

func TestFeedIsClaimLog(t *testing.T) {
	eng := stubEngine(t)
	ts := httptest.NewServer(New(eng, "", ioDiscard()).Handler())
	t.Cleanup(ts.Close)
	if post(t, ts.URL, `{"feedback":"thank you"}`).StatusCode != 201 {
		t.Fatal("award")
	}
	feed := getJSON(t, ts.URL+"/v1/feed")
	claims := getJSON(t, ts.URL+"/v1/claims")
	if feed.StatusCode != 200 || !bytes.Equal(feed.Body, claims.Body) {
		t.Fatalf("feed %s claims %s", feed.Body, claims.Body)
	}
}

func enableHumanOverride(t *testing.T, base string) {
	t.Helper()
	enableHumanOverrideBot(t, base, "")
}

func enableHumanOverrideBot(t *testing.T, base, botID string) {
	t.Helper()
	body := `{"mode":"human_override"}`
	if botID != "" {
		body = `{"mode":"human_override","bot_id":"` + botID + `"}`
	}
	r := postPath(t, base+"/v1/gear/mode", body)
	if r.StatusCode != http.StatusOK {
		t.Fatalf("human override: %d %s", r.StatusCode, r.Body)
	}
}

func postPath(t *testing.T, url, body string) roundTrip {
	t.Helper()
	resp, err := http.Post(url, "application/json", bytes.NewReader([]byte(body)))
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	buf, err := readAll(resp)
	if err != nil {
		t.Fatal(err)
	}
	return roundTrip{StatusCode: resp.StatusCode, Body: buf}
}

func TestPerBotHTTPWalletAvatarAndBuyWithoutEquip(t *testing.T) {
	eng := stubEngine(t)
	ts := httptest.NewServer(New(eng, "", ioDiscard()).Handler())
	t.Cleanup(ts.Close)
	enableHumanOverride(t, ts.URL)
	enableHumanOverrideBot(t, ts.URL, "llmcake")

	for i := 0; i < 4; i++ {
		if r := post(t, ts.URL, `{"feedback":"thank you"}`); r.StatusCode != 201 {
			t.Fatalf("default claim %d: %d %s", i, r.StatusCode, r.Body)
		}
	}
	for i := 0; i < 4; i++ {
		if r := post(t, ts.URL, `{"feedback":"great work","bot_id":"llmcake","bot_name":"llmcake"}`); r.StatusCode != 201 {
			t.Fatalf("llmcake claim %d: %d %s", i, r.StatusCode, r.Body)
		}
	}

	defBal := getJSON(t, ts.URL+"/v1/balance")
	if !bytes.Contains(defBal.Body, []byte(`"slices":4`)) || !bytes.Contains(defBal.Body, []byte(`"balance":4`)) {
		t.Fatalf("default balance: %s", defBal.Body)
	}
	botBal := getJSON(t, ts.URL+"/v1/balance?bot_id=llmcake")
	if !bytes.Contains(botBal.Body, []byte(`"bot_id":"llmcake"`)) || !bytes.Contains(botBal.Body, []byte(`"slices":4`)) || !bytes.Contains(botBal.Body, []byte(`"balance":4`)) {
		t.Fatalf("llmcake balance: %s", botBal.Body)
	}

	over := postPath(t, ts.URL+"/v1/gear/living_room?bot_id=llmcake", `{"equip":true}`)
	if over.StatusCode != 422 {
		t.Fatalf("llmcake overspend: status %d %s", over.StatusCode, over.Body)
	}

	if r := postPath(t, ts.URL+"/v1/gear/ball-cap?bot_id=llmcake", `{"equip":true}`); r.StatusCode != 201 {
		t.Fatalf("llmcake baseball-cap: %d %s", r.StatusCode, r.Body)
	}
	noEq := postPath(t, ts.URL+"/v1/gear/round-glasses?bot_id=llmcake", `{"equip":false}`)
	if noEq.StatusCode != 201 || !bytes.Contains(noEq.Body, []byte(`"owned":true`)) || !bytes.Contains(noEq.Body, []byte(`"equipped":false`)) {
		t.Fatalf("llmcake buy-without-equip: %d %s", noEq.StatusCode, noEq.Body)
	}

	opts := getJSON(t, ts.URL+"/v1/avatar/options?bot_id=llmcake")
	if !bytes.Contains(opts.Body, []byte(`"all_stages"`)) || !bytes.Contains(opts.Body, []byte(`"living_room"`)) {
		t.Fatalf("options missing all_stages: %s", opts.Body)
	}

	bots := getJSON(t, ts.URL+"/v1/bots")
	if !bytes.Contains(bots.Body, []byte(`"/v1/avatar.png?bot_id=llmcake"`)) {
		t.Fatalf("bots missing per-bot avatar_url: %s", bots.Body)
	}
}
