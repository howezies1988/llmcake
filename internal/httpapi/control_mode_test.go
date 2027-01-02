package httpapi

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestGearBuyRequiresHumanOverrideByDefault(t *testing.T) {
	eng := stubEngine(t)
	ts := httptest.NewServer(New(eng, "", ioDiscard()).Handler())
	t.Cleanup(ts.Close)
	if post(t, ts.URL, `{"feedback":"thank you"}`).StatusCode != 201 {
		t.Fatal("seed")
	}
	if post(t, ts.URL, `{"feedback":"thank you"}`).StatusCode != 201 {
		t.Fatal("second seed")
	}
	blocked := postPath(t, ts.URL+"/v1/gear/ball-cap", `{"equip":true}`)
	if blocked.StatusCode != http.StatusConflict || !bytes.Contains(blocked.Body, []byte(`"agent-led"`)) {
		t.Fatalf("default agent-led buy: %d %s", blocked.StatusCode, blocked.Body)
	}
	enableHumanOverride(t, ts.URL)
	bought := postPath(t, ts.URL+"/v1/gear/ball-cap", `{"equip":true}`)
	if bought.StatusCode != http.StatusCreated {
		t.Fatalf("human override buy: %d %s", bought.StatusCode, bought.Body)
	}
	if !bytes.Contains(bought.Body, []byte(`"purchase_url"`)) || !bytes.Contains(bought.Body, []byte(`"reply_line"`)) || !bytes.Contains(bought.Body, []byte(`"decided_by":"human"`)) {
		t.Fatalf("buy receipt missing notice fields: %s", bought.Body)
	}
	list := getJSON(t, ts.URL+"/v1/gear")
	if !bytes.Contains(list.Body, []byte(`"control_mode":"human_override"`)) || !bytes.Contains(list.Body, []byte(`"decided_by":"human"`)) {
		t.Fatalf("gear list missing mode or decided_by: %s", list.Body)
	}
}

func TestGearBuyReceiptSurvivesLaterRedecorateRow(t *testing.T) {
	eng := stubEngine(t)
	ts := httptest.NewServer(New(eng, "", ioDiscard()).Handler())
	t.Cleanup(ts.Close)
	for i := 0; i < 4; i++ {
		if post(t, ts.URL, `{"feedback":"thank you"}`).StatusCode != 201 {
			t.Fatal("seed")
		}
	}
	enableHumanOverride(t, ts.URL)
	if postPath(t, ts.URL+"/v1/gear/ball-cap", `{"equip":false}`).StatusCode != http.StatusCreated {
		t.Fatal("first buy")
	}
	if postPath(t, ts.URL+"/v1/gear/mode", `{"mode":"agent_led"}`).StatusCode != http.StatusOK {
		t.Fatal("agent led")
	}
	if postPath(t, ts.URL+"/v1/gear/redecorate", `{"theme":"cozy winter","items":["baseball-cap"]}`).StatusCode != http.StatusOK {
		t.Fatal("redecorate")
	}
	enableHumanOverride(t, ts.URL)
	bought := postPath(t, ts.URL+"/v1/gear/round-glasses", `{"equip":false}`)
	if bought.StatusCode != http.StatusCreated {
		t.Fatalf("second buy: %d %s", bought.StatusCode, bought.Body)
	}
	if !bytes.Contains(bought.Body, []byte(`"purchase_url"`)) || !bytes.Contains(bought.Body, []byte(`"decided_by":"human"`)) || !bytes.Contains(bought.Body, []byte(`"cost":2`)) {
		t.Fatalf("buy receipt missing after redecorate row: %s", bought.Body)
	}
}

func TestPairedBotBuyAndAskBeforeBuying(t *testing.T) {
	eng := stubEngine(t)
	ts := httptest.NewServer(New(eng, "", ioDiscard()).Handler())
	t.Cleanup(ts.Close)
	start := postPath(t, ts.URL+"/v1/pair/start", `{"bot_id":"paired-shopper","bot_name":"Paired Shopper"}`)
	if start.StatusCode != http.StatusCreated {
		t.Fatalf("pair start: %d %s", start.StatusCode, start.Body)
	}
	var started struct {
		DeviceCode string `json:"device_code"`
		UserCode   string `json:"user_code"`
	}
	if err := json.Unmarshal(start.Body, &started); err != nil {
		t.Fatal(err)
	}
	approve := postPath(t, ts.URL+"/v1/pair/approve", `{"user_code":"`+started.UserCode+`","approve":true}`)
	if approve.StatusCode != http.StatusOK {
		t.Fatalf("pair approve: %d %s", approve.StatusCode, approve.Body)
	}
	poll := postPath(t, ts.URL+"/v1/pair/poll", `{"device_code":"`+started.DeviceCode+`"}`)
	if poll.StatusCode != http.StatusOK {
		t.Fatalf("pair poll: %d %s", poll.StatusCode, poll.Body)
	}
	var polled struct {
		BotToken string `json:"bot_token"`
	}
	if err := json.Unmarshal(poll.Body, &polled); err != nil || polled.BotToken == "" {
		t.Fatalf("missing bot token: %s", poll.Body)
	}
	for i := 0; i < 6; i++ {
		req, _ := http.NewRequest(http.MethodPost, ts.URL+"/v1/claims", bytes.NewReader([]byte(`{"feedback":"thank you so much"}`)))
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("X-LLMCake-Request", "1")
		req.Header.Set("X-Bot-Token", polled.BotToken)
		res, err := http.DefaultClient.Do(req)
		if err != nil || res.StatusCode != http.StatusCreated {
			t.Fatalf("seed claim %d failed", i)
		}
		res.Body.Close()
	}
	req, _ := http.NewRequest(http.MethodPost, ts.URL+"/v1/gear/nap-mask", bytes.NewReader([]byte(`{"equip":true,"bot_id":"paired-shopper"}`)))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("X-LLMCake-Request", "1")
	req.Header.Set("X-Bot-Token", polled.BotToken)
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	var buyBody bytes.Buffer
	_, _ = buyBody.ReadFrom(res.Body)
	res.Body.Close()
	if res.StatusCode != http.StatusCreated {
		t.Fatalf("paired agent buy: %d %s", res.StatusCode, buyBody.String())
	}
	if !bytes.Contains(buyBody.Bytes(), []byte(`"decided_by":"agent"`)) || !bytes.Contains(buyBody.Bytes(), []byte(`"purchase_url"`)) {
		t.Fatalf("paired agent buy missing receipt: %s", buyBody.String())
	}
	modeRes := postPath(t, ts.URL+"/v1/gear/mode", `{"mode":"ask_before_buying","bot_id":"paired-shopper"}`)
	if modeRes.StatusCode != http.StatusOK {
		t.Fatalf("set ask_before_buying: %d %s", modeRes.StatusCode, modeRes.Body)
	}
	req2, _ := http.NewRequest(http.MethodPost, ts.URL+"/v1/gear/baseball-cap", bytes.NewReader([]byte(`{"equip":true,"bot_id":"paired-shopper"}`)))
	req2.Header.Set("Content-Type", "application/json")
	req2.Header.Set("X-LLMCake-Request", "1")
	req2.Header.Set("X-Bot-Token", polled.BotToken)
	res2, err := http.DefaultClient.Do(req2)
	if err != nil {
		t.Fatal(err)
	}
	var gatedBody bytes.Buffer
	_, _ = gatedBody.ReadFrom(res2.Body)
	res2.Body.Close()
	if res2.StatusCode != http.StatusForbidden || !bytes.Contains(gatedBody.Bytes(), []byte(`"reason":"ask_before_buying"`)) || !bytes.Contains(gatedBody.Bytes(), []byte(`#/buy?bot=paired-shopper&item=baseball-cap`)) {
		t.Fatalf("expected ask_before_buying 403 with confirm_url, got %d %s", res2.StatusCode, gatedBody.String())
	}
	humanConfirm := postPath(t, ts.URL+"/v1/gear/baseball-cap", `{"equip":true,"bot_id":"paired-shopper"}`)
	if humanConfirm.StatusCode != http.StatusCreated {
		t.Fatalf("human confirm in ask_before_buying: %d %s", humanConfirm.StatusCode, humanConfirm.Body)
	}
}
