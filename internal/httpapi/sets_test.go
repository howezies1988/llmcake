package httpapi

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestGearCombosEndpointAndProgress(t *testing.T) {
	eng := stubEngine(t)
	ts := httptest.NewServer(New(eng, "", ioDiscard()).Handler())
	t.Cleanup(ts.Close)

	resp, err := http.Get(ts.URL + "/v1/gear/combos")
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("combos status %d", resp.StatusCode)
	}
	raw, err := io.ReadAll(resp.Body)
	if err != nil {
		t.Fatal(err)
	}
	var catalog struct {
		Combos []struct {
			ID   string `json:"id"`
			Kind string `json:"kind"`
		} `json:"combos"`
	}
	if err := json.Unmarshal(raw, &catalog); err != nil {
		t.Fatal(err)
	}
	if len(catalog.Combos) != 45 || catalog.Combos[0].ID != "royal_bakery" {
		t.Fatalf("catalog %+v", catalog)
	}

	gearResp, err := http.Get(ts.URL + "/v1/gear")
	if err != nil {
		t.Fatal(err)
	}
	defer gearResp.Body.Close()
	body, err := io.ReadAll(gearResp.Body)
	if err != nil {
		t.Fatal(err)
	}
	var list struct {
		Combos          []any    `json:"combos"`
		ComboProgress   []any    `json:"combo_progress"`
		CompletedCombos []string `json:"completed_combos"`
		OwnedIDs        []string `json:"owned_ids"`
	}
	if err := json.Unmarshal(body, &list); err != nil {
		t.Fatal(err)
	}
	if len(list.Combos) != 45 || len(list.ComboProgress) != 45 {
		t.Fatalf("gear combos %+v", list)
	}
	if list.CompletedCombos == nil || list.OwnedIDs == nil {
		t.Fatalf("nil slices %+v", list)
	}
}
