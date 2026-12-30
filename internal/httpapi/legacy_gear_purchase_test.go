package httpapi

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"llmcake/internal/gear"
)

func TestLegacyGearPurchaseReturnsCanonicalItem(t *testing.T) {
	eng := stubEngine(t)
	ts := httptest.NewServer(New(eng, "", ioDiscard()).Handler())
	t.Cleanup(ts.Close)
	enableHumanOverride(t, ts.URL)
	for i := 0; i < 6; i++ {
		if resp := post(t, ts.URL, `{"feedback":"thank you"}`); resp.StatusCode != http.StatusCreated {
			t.Fatalf("award %d: %d %s", i, resp.StatusCode, resp.Body)
		}
	}
	bought := postPath(t, ts.URL+"/v1/gear/chef-hat", `{"equip":true}`)
	if bought.StatusCode != http.StatusCreated {
		t.Fatalf("buy %d %s", bought.StatusCode, bought.Body)
	}
	var item gear.Item
	if err := json.Unmarshal(bought.Body, &item); err != nil {
		t.Fatal(err)
	}
	if item.ID != "snowflake-beanie" || item.Name != "Snowflake Beanie" || !item.Owned || !item.Equipped {
		t.Fatalf("expected owned and equipped snowflake-beanie, got %s", bought.Body)
	}
}
