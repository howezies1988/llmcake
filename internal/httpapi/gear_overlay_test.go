package httpapi

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestGearOverlayPNGHeaders(t *testing.T) {
	ts := httptest.NewServer(New(stubEngine(t), "", ioDiscard()).Handler())
	t.Cleanup(ts.Close)
	resp, err := http.Get(ts.URL + "/v1/gear/hand/fruit_apple.png")
	if err != nil {
		t.Fatal(err)
	}
	body, _ := io.ReadAll(resp.Body)
	resp.Body.Close()
	if resp.StatusCode != 200 || resp.Header.Get("Content-Type") != "image/png" {
		t.Fatalf("png %d %s", resp.StatusCode, resp.Header.Get("Content-Type"))
	}
	if resp.Header.Get("Content-Security-Policy") != "default-src 'none'" || resp.Header.Get("X-Content-Type-Options") != "nosniff" || resp.Header.Get("Cache-Control") != "no-store" {
		t.Fatalf("headers %+v", resp.Header)
	}
	if len(body) < 8 || string(body[:8]) != "\x89PNG\r\n\x1a\n" {
		t.Fatal("not a png")
	}
}

func TestGearOverlayRejectsBadPaths(t *testing.T) {
	ts := httptest.NewServer(New(stubEngine(t), "", ioDiscard()).Handler())
	t.Cleanup(ts.Close)
	cases := []string{
		"/v1/gear/torso/fruit_apple.png",
		"/v1/gear/hand/fruit_apple.jpg",
		"/v1/gear/hand/%2e%2e/fruit_apple.png",
		"/v1/gear/hand/%2e%2e%2ffruit_apple.png",
		"/v1/gear/hand/missing.png",
	}
	for _, path := range cases {
		resp, err := http.Get(ts.URL + path)
		if err != nil {
			t.Fatal(err)
		}
		resp.Body.Close()
		if resp.StatusCode != 400 && resp.StatusCode != 404 {
			t.Fatalf("%s got %d", path, resp.StatusCode)
		}
	}
	cleaned, err := http.Get(ts.URL + "/v1/gear/hand/../fruit_apple.png")
	if err != nil {
		t.Fatal(err)
	}
	cleaned.Body.Close()
	if cleaned.StatusCode == 200 {
		t.Fatal("path traversal served a png")
	}
}

func TestGearManifestAndAvatarOverlayState(t *testing.T) {
	ts := httptest.NewServer(New(stubEngine(t), "", ioDiscard()).Handler())
	t.Cleanup(ts.Close)
	enableHumanOverride(t, ts.URL)

	man, err := http.Get(ts.URL + "/v1/gear/manifest")
	if err != nil {
		t.Fatal(err)
	}
	raw, _ := io.ReadAll(man.Body)
	man.Body.Close()
	if man.StatusCode != 200 {
		t.Fatalf("manifest %d %s", man.StatusCode, raw)
	}
	if strings.Contains(string(raw), `"license"`) || strings.Contains(string(raw), `"file"`) {
		t.Fatalf("manifest leaked source fields: %s", raw)
	}
	if !strings.Contains(string(raw), `"apple"`) || !strings.Contains(string(raw), `/v1/gear/hand/fruit_apple.png`) {
		t.Fatalf("manifest %s", raw)
	}

	if post(t, ts.URL, `{"feedback":"thank you"}`).StatusCode != 201 {
		t.Fatal("seed")
	}
	if post(t, ts.URL, `{"feedback":"thank you"}`).StatusCode != 201 {
		t.Fatal("second seed")
	}
	buy, err := http.Post(ts.URL+"/v1/gear/ball-cap", "application/json", strings.NewReader(`{"equip":true}`))
	if err != nil {
		t.Fatal(err)
	}
	buy.Body.Close()
	if buy.StatusCode != 201 {
		t.Fatalf("buy %d", buy.StatusCode)
	}
	resp, err := http.Get(ts.URL + "/v1/avatar/state")
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	var st avatarStateJSON
	if err := json.NewDecoder(resp.Body).Decode(&st); err != nil {
		t.Fatal(err)
	}
	chip := st.EquippedItems["hair"]
	if chip.SKU != "baseball-cap" || chip.URL != "/v1/gear/head/ball-cap.png" || chip.Anchor != "head" {
		t.Fatalf("overlay %+v", chip)
	}
	if chip.Scale == 0 {
		t.Fatalf("missing scale %+v", chip)
	}
}

func TestBuyOverlayLibraryItem(t *testing.T) {
	ts := httptest.NewServer(New(stubEngine(t), "", ioDiscard()).Handler())
	t.Cleanup(ts.Close)
	enableHumanOverride(t, ts.URL)
	list, err := http.Get(ts.URL + "/v1/gear")
	if err != nil {
		t.Fatal(err)
	}
	raw, _ := io.ReadAll(list.Body)
	list.Body.Close()
	if list.StatusCode != 200 || !strings.Contains(string(raw), `"apple"`) {
		t.Fatalf("shop missing overlay sku: %s", raw)
	}
	for i := 0; i < 3; i++ {
		if post(t, ts.URL, `{"feedback":"thank you"}`).StatusCode != 201 {
			t.Fatalf("award %d", i)
		}
	}
	buy, err := http.Post(ts.URL+"/v1/gear/fruit_apple", "application/json", strings.NewReader(`{"equip":true}`))
	if err != nil {
		t.Fatal(err)
	}
	body, _ := io.ReadAll(buy.Body)
	buy.Body.Close()
	if buy.StatusCode != 201 {
		t.Fatalf("buy %d %s", buy.StatusCode, body)
	}
	resp, err := http.Get(ts.URL + "/v1/avatar/state")
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	var st avatarStateJSON
	if err := json.NewDecoder(resp.Body).Decode(&st); err != nil {
		t.Fatal(err)
	}
	chip := st.EquippedItems["held_prop_left"]
	if chip.SKU != "apple" || chip.URL != "/v1/gear/hand/fruit_apple.png" || chip.Anchor != "hand_left" {
		t.Fatalf("equipped %+v", chip)
	}
}
