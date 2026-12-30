package httpapi

import (
	"bytes"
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
