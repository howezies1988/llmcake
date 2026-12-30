package httpapi

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestStageManifestAndPNG(t *testing.T) {
	ts := httptest.NewServer(New(stubEngine(t), "", ioDiscard()).Handler())
	t.Cleanup(ts.Close)

	resp, err := http.Get(ts.URL + "/v1/stages/manifest")
	if err != nil {
		t.Fatal(err)
	}
	body, _ := io.ReadAll(resp.Body)
	resp.Body.Close()
	if resp.StatusCode != 200 {
		t.Fatalf("manifest %d %s", resp.StatusCode, body)
	}
	var doc stageManifestJSON
	if err := json.Unmarshal(body, &doc); err != nil {
		t.Fatal(err)
	}
	if doc.Version != 1 || len(doc.Stages) != 5 || len(doc.Furniture) < 13 {
		t.Fatalf("manifest %+v", doc)
	}
	if strings.Contains(string(body), "floorswalls") || strings.Contains(string(body), "LRK") || strings.Contains(string(body), "beds_BR") || strings.Contains(string(body), "cabinets_BA") || strings.Contains(string(body), "fixtures_BA") || strings.Contains(string(body), "textiles_BA") {
		t.Fatalf("raw sheet leaked: %s", body)
	}

	png, err := http.Get(ts.URL + "/v1/stages/living_room.png")
	if err != nil {
		t.Fatal(err)
	}
	raw, _ := io.ReadAll(png.Body)
	png.Body.Close()
	if png.StatusCode != 200 || png.Header.Get("Content-Type") != "image/png" {
		t.Fatalf("png %d %s", png.StatusCode, png.Header.Get("Content-Type"))
	}
	if png.Header.Get("Content-Security-Policy") != "default-src 'none'" || png.Header.Get("X-Content-Type-Options") != "nosniff" || png.Header.Get("Cache-Control") != "no-store" {
		t.Fatalf("headers %+v", png.Header)
	}
	if len(raw) < 8 || string(raw[:8]) != "\x89PNG\r\n\x1a\n" {
		t.Fatal("not a png")
	}

	bedPNG, err := http.Get(ts.URL + "/v1/stages/bedroom.png")
	if err != nil {
		t.Fatal(err)
	}
	bedRaw, _ := io.ReadAll(bedPNG.Body)
	bedPNG.Body.Close()
	if bedPNG.StatusCode != 200 || bedPNG.Header.Get("Content-Type") != "image/png" {
		t.Fatalf("bedroom png %d %s", bedPNG.StatusCode, bedPNG.Header.Get("Content-Type"))
	}
	if bedPNG.Header.Get("Content-Security-Policy") != "default-src 'none'" || bedPNG.Header.Get("X-Content-Type-Options") != "nosniff" || bedPNG.Header.Get("Cache-Control") != "no-store" {
		t.Fatalf("bedroom headers %+v", bedPNG.Header)
	}
	if len(bedRaw) < 8 || string(bedRaw[:8]) != "\x89PNG\r\n\x1a\n" {
		t.Fatal("bedroom not a png")
	}

	bathPNG, err := http.Get(ts.URL + "/v1/stages/bathroom.png")
	if err != nil {
		t.Fatal(err)
	}
	bathRaw, _ := io.ReadAll(bathPNG.Body)
	bathPNG.Body.Close()
	if bathPNG.StatusCode != 200 || bathPNG.Header.Get("Content-Type") != "image/png" {
		t.Fatalf("bathroom png %d %s", bathPNG.StatusCode, bathPNG.Header.Get("Content-Type"))
	}
	if bathPNG.Header.Get("Content-Security-Policy") != "default-src 'none'" || bathPNG.Header.Get("X-Content-Type-Options") != "nosniff" || bathPNG.Header.Get("Cache-Control") != "no-store" {
		t.Fatalf("bathroom headers %+v", bathPNG.Header)
	}
	if len(bathRaw) < 8 || string(bathRaw[:8]) != "\x89PNG\r\n\x1a\n" {
		t.Fatal("bathroom not a png")
	}

	kitPNG, err := http.Get(ts.URL + "/v1/stages/kitchen.png")
	if err != nil {
		t.Fatal(err)
	}
	kitRaw, _ := io.ReadAll(kitPNG.Body)
	kitPNG.Body.Close()
	if kitPNG.StatusCode != 200 || kitPNG.Header.Get("Content-Type") != "image/png" {
		t.Fatalf("kitchen png %d %s", kitPNG.StatusCode, kitPNG.Header.Get("Content-Type"))
	}
	if kitPNG.Header.Get("Content-Security-Policy") != "default-src 'none'" || kitPNG.Header.Get("X-Content-Type-Options") != "nosniff" || kitPNG.Header.Get("Cache-Control") != "no-store" {
		t.Fatalf("kitchen headers %+v", kitPNG.Header)
	}
	if len(kitRaw) < 8 || string(kitRaw[:8]) != "\x89PNG\r\n\x1a\n" {
		t.Fatal("kitchen not a png")
	}

	none, err := http.Get(ts.URL + "/v1/stages/none.png")
	if err != nil {
		t.Fatal(err)
	}
	none.Body.Close()
	if none.StatusCode != http.StatusNotFound {
		t.Fatalf("none %d", none.StatusCode)
	}

	bad, err := http.Get(ts.URL + "/v1/stages/../living_room.png")
	if err != nil {
		t.Fatal(err)
	}
	bad.Body.Close()
	if bad.StatusCode == 200 {
		t.Fatal("path traversal served a png")
	}

	furn, err := http.Get(ts.URL + "/v1/stages/furniture/sofa.png")
	if err != nil {
		t.Fatal(err)
	}
	furnRaw, _ := io.ReadAll(furn.Body)
	furn.Body.Close()
	if furn.StatusCode != 200 || furn.Header.Get("Content-Type") != "image/png" {
		t.Fatalf("furniture %d %s", furn.StatusCode, furn.Header.Get("Content-Type"))
	}
	if len(furnRaw) < 8 || string(furnRaw[:8]) != "\x89PNG\r\n\x1a\n" {
		t.Fatal("furniture is not a png")
	}
}

func TestAvatarStagePatch(t *testing.T) {
	ts := httptest.NewServer(New(stubEngine(t), "", ioDiscard()).Handler())
	t.Cleanup(ts.Close)
	enableHumanOverride(t, ts.URL)

	req, err := http.NewRequest(http.MethodPatch, ts.URL+"/v1/avatar", strings.NewReader(`{"stage":"kitchen"}`))
	if err != nil {
		t.Fatal(err)
	}
	req.Header.Set("Content-Type", "application/json")
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	resp.Body.Close()
	if resp.StatusCode != http.StatusUnprocessableEntity {
		t.Fatalf("unowned kitchen %d", resp.StatusCode)
	}

	for i := 0; i < 7; i++ {
		if post(t, ts.URL, `{"feedback":"thank you"}`).StatusCode != 201 {
			t.Fatalf("award %d", i)
		}
	}
	buy := postPath(t, ts.URL+"/v1/gear/kitchen", `{"equip":true}`)
	if buy.StatusCode != 201 && buy.StatusCode != 200 {
		t.Fatalf("buy kitchen %d %s", buy.StatusCode, buy.Body)
	}

	req, err = http.NewRequest(http.MethodPatch, ts.URL+"/v1/avatar", strings.NewReader(`{"stage":"kitchen"}`))
	if err != nil {
		t.Fatal(err)
	}
	req.Header.Set("Content-Type", "application/json")
	resp, err = http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	body, _ := io.ReadAll(resp.Body)
	resp.Body.Close()
	if resp.StatusCode != 200 {
		t.Fatalf("patch %d %s", resp.StatusCode, body)
	}

	state, err := http.Get(ts.URL + "/v1/avatar/state")
	if err != nil {
		t.Fatal(err)
	}
	raw, _ := io.ReadAll(state.Body)
	state.Body.Close()
	var st avatarStateJSON
	if err := json.Unmarshal(raw, &st); err != nil {
		t.Fatal(err)
	}
	if st.Stage != "kitchen" || st.StageURL != "/v1/stages/kitchen.png" {
		t.Fatalf("state stage %+v", st)
	}

	req, err = http.NewRequest(http.MethodPatch, ts.URL+"/v1/avatar", strings.NewReader(`{"stage":"attic"}`))
	if err != nil {
		t.Fatal(err)
	}
	req.Header.Set("Content-Type", "application/json")
	resp, err = http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	resp.Body.Close()
	if resp.StatusCode != http.StatusUnprocessableEntity {
		t.Fatalf("unknown stage %d", resp.StatusCode)
	}
}
