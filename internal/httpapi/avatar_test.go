package httpapi

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"llmcake/internal/gear"
)

func TestGearCatalogHasNoOwnership(t *testing.T) {
	ts := httptest.NewServer(New(stubEngine(t), "", ioDiscard()).Handler())
	t.Cleanup(ts.Close)
	resp, err := http.Get(ts.URL + "/v1/gear/catalog")
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	body, _ := io.ReadAll(resp.Body)
	if resp.StatusCode != 200 {
		t.Fatalf("status %d %s", resp.StatusCode, body)
	}
	if bytes.Contains(body, []byte(`"owned"`)) || bytes.Contains(body, []byte(`"equipped"`)) {
		t.Fatalf("catalog leaked ownership: %s", body)
	}
	if !bytes.Contains(body, []byte(`"slot_items"`)) || !bytes.Contains(body, []byte(`"baseball-cap"`)) {
		t.Fatalf("catalog missing items: %s", body)
	}
}

func TestAvatarOptionsOmitUnowned(t *testing.T) {
	eng := stubEngine(t)
	ts := httptest.NewServer(New(eng, "", ioDiscard()).Handler())
	t.Cleanup(ts.Close)
	enableHumanOverride(t, ts.URL)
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
	resp, err := http.Get(ts.URL + "/v1/avatar/options")
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	var opt gear.AvatarOptions
	if err := json.NewDecoder(resp.Body).Decode(&opt); err != nil {
		t.Fatal(err)
	}
	if len(opt.Items["hair"]) != 1 || opt.Items["hair"][0] != "baseball-cap" {
		t.Fatalf("%+v", opt.Items)
	}
	if len(opt.Items["bottoms"]) != 0 {
		t.Fatalf("unowned bottoms: %+v", opt.Items["bottoms"])
	}
	if len(opt.Characters) != 185 {
		t.Fatalf("characters %+v", opt.Characters)
	}
	found := map[string]bool{}
	for _, c := range opt.Characters {
		found[c.ID] = true
	}
	for _, id := range []string{"aesthetica", "amazonas", "bacondude", "chilli", "jimmy", "zombie"} {
		if !found[id] {
			t.Fatalf("missing character %s in %+v", id, opt.Characters)
		}
	}
	for _, c := range opt.Characters {
		if c.ID != "aesthetica" {
			continue
		}
		if c.Animations["idle"].Frames != 8 || !c.Animations["idle"].Loop || c.Animations["celebrate"].Frames != 10 {
			t.Fatalf("aesthetica animations %+v", c.Animations)
		}
		if c.Animations["floss"].Frames != 16 || !c.Animations["floss"].Loop || c.Animations["floss"].DurationMS != 1280 || c.Animations["shuffle"].Frames != 12 || c.Animations["victory"].Frames != 10 || c.Animations["victory"].Loop {
			t.Fatalf("aesthetica emotes %+v", c.Animations)
		}
		if c.Bounds == nil || c.BoundsSource != "idle-median" {
			t.Fatalf("aesthetica bounds %+v %q", c.Bounds, c.BoundsSource)
		}
	}
}

func TestAvatarPNGHeaders(t *testing.T) {
	ts := httptest.NewServer(New(stubEngine(t), "", ioDiscard()).Handler())
	t.Cleanup(ts.Close)
	resp, err := http.Get(ts.URL + "/v1/avatar.png")
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	body, _ := io.ReadAll(resp.Body)
	if resp.StatusCode != 200 {
		t.Fatalf("status %d %s", resp.StatusCode, body)
	}
	if resp.Header.Get("Content-Type") != "image/png" {
		t.Fatalf("content-type %s", resp.Header.Get("Content-Type"))
	}
	if resp.Header.Get("Content-Security-Policy") != "default-src 'none'" {
		t.Fatalf("csp %s", resp.Header.Get("Content-Security-Policy"))
	}
	if resp.Header.Get("X-Content-Type-Options") != "nosniff" || resp.Header.Get("Cache-Control") != "no-store" {
		t.Fatalf("headers %+v", resp.Header)
	}
	if len(body) < 8 || string(body[:8]) != "\x89PNG\r\n\x1a\n" {
		t.Fatalf("not a png")
	}
}

func TestAvatarPNGEachManifestCharacter(t *testing.T) {
	ts := httptest.NewServer(New(stubEngine(t), "", ioDiscard()).Handler())
	t.Cleanup(ts.Close)
	optResp, err := http.Get(ts.URL + "/v1/avatar/options")
	if err != nil {
		t.Fatal(err)
	}
	var opt gear.AvatarOptions
	if err := json.NewDecoder(optResp.Body).Decode(&opt); err != nil {
		t.Fatal(err)
	}
	optResp.Body.Close()
	if len(opt.Characters) != 185 {
		t.Fatalf("characters %+v", opt.Characters)
	}
	for _, c := range opt.Characters {
		req, err := http.NewRequest(http.MethodPatch, ts.URL+"/v1/avatar", strings.NewReader(`{"character":"`+c.ID+`"}`))
		if err != nil {
			t.Fatal(err)
		}
		req.Header.Set("Content-Type", "application/json")
		patchResp, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		patchResp.Body.Close()
		if patchResp.StatusCode != 200 {
			t.Fatalf("patch %s %d", c.ID, patchResp.StatusCode)
		}
		pngResp, err := http.Get(ts.URL + "/v1/avatar.png")
		if err != nil {
			t.Fatal(err)
		}
		body, _ := io.ReadAll(pngResp.Body)
		pngResp.Body.Close()
		if pngResp.StatusCode != 200 || pngResp.Header.Get("Content-Type") != "image/png" {
			t.Fatalf("%s status %d type %s", c.ID, pngResp.StatusCode, pngResp.Header.Get("Content-Type"))
		}
		if pngResp.Header.Get("Content-Security-Policy") != "default-src 'none'" {
			t.Fatalf("%s csp %s", c.ID, pngResp.Header.Get("Content-Security-Policy"))
		}
		if pngResp.Header.Get("X-Content-Type-Options") != "nosniff" || pngResp.Header.Get("Cache-Control") != "no-store" {
			t.Fatalf("%s headers %+v", c.ID, pngResp.Header)
		}
		if len(body) < 8 || string(body[:8]) != "\x89PNG\r\n\x1a\n" {
			t.Fatalf("%s not a png", c.ID)
		}
	}
}

func TestAvatarPortraitByID(t *testing.T) {
	ts := httptest.NewServer(New(stubEngine(t), "", ioDiscard()).Handler())
	t.Cleanup(ts.Close)
	resp, err := http.Get(ts.URL + "/v1/avatar/portraits/aesthetica.png")
	if err != nil {
		t.Fatal(err)
	}
	body, _ := io.ReadAll(resp.Body)
	resp.Body.Close()
	if resp.StatusCode != 200 {
		t.Fatalf("status %d %s", resp.StatusCode, body)
	}
	if resp.Header.Get("Content-Type") != "image/png" {
		t.Fatalf("content-type %s", resp.Header.Get("Content-Type"))
	}
	if resp.Header.Get("Content-Security-Policy") != "default-src 'none'" {
		t.Fatalf("csp %s", resp.Header.Get("Content-Security-Policy"))
	}
	if resp.Header.Get("X-Content-Type-Options") != "nosniff" || resp.Header.Get("Cache-Control") != "no-store" {
		t.Fatalf("headers %+v", resp.Header)
	}
	if len(body) < 8 || string(body[:8]) != "\x89PNG\r\n\x1a\n" {
		t.Fatal("not a png")
	}
	optResp, err := http.Get(ts.URL + "/v1/avatar/options")
	if err != nil {
		t.Fatal(err)
	}
	var opt gear.AvatarOptions
	if err := json.NewDecoder(optResp.Body).Decode(&opt); err != nil {
		t.Fatal(err)
	}
	optResp.Body.Close()
	if opt.Avatar.Character == "aesthetica" {
		t.Fatal("library fetch changed the current character")
	}
	legacy, err := http.Get(ts.URL + "/v1/avatar/portraits/witch-voxel.png")
	if err != nil {
		t.Fatal(err)
	}
	legacyBody, _ := io.ReadAll(legacy.Body)
	legacy.Body.Close()
	if legacy.StatusCode != 200 || len(legacyBody) < 8 || string(legacyBody[:8]) != "\x89PNG\r\n\x1a\n" {
		t.Fatalf("legacy portrait %d", legacy.StatusCode)
	}
	legacySprite, err := http.Get(ts.URL + "/v1/avatar/sprites/witch-voxel/idle.png")
	if err != nil {
		t.Fatal(err)
	}
	legacySpriteBody, _ := io.ReadAll(legacySprite.Body)
	legacySprite.Body.Close()
	if legacySprite.StatusCode != 200 || len(legacySpriteBody) < 8 {
		t.Fatalf("legacy sprite %d", legacySprite.StatusCode)
	}
	missing, err := http.Get(ts.URL + "/v1/avatar/portraits/not-a-character.png")
	if err != nil {
		t.Fatal(err)
	}
	missing.Body.Close()
	if missing.StatusCode != http.StatusNotFound {
		t.Fatalf("unknown portrait %d", missing.StatusCode)
	}
}

func TestAvatarSpriteByID(t *testing.T) {
	ts := httptest.NewServer(New(stubEngine(t), "", ioDiscard()).Handler())
	t.Cleanup(ts.Close)
	for _, path := range []string{
		"/v1/avatar/sprites/aesthetica/idle.png",
		"/v1/avatar/sprites/amazonas/celebrate.png",
		"/v1/avatar/sprites/zombie/celebrate.png",
		"/v1/avatar/sprites/aesthetica/floss.png",
		"/v1/avatar/sprites/jimmy/shuffle.png",
		"/v1/avatar/sprites/zombie/victory.png",
	} {
		resp, err := http.Get(ts.URL + path)
		if err != nil {
			t.Fatal(err)
		}
		body, _ := io.ReadAll(resp.Body)
		resp.Body.Close()
		if resp.StatusCode != 200 {
			t.Fatalf("%s status %d %s", path, resp.StatusCode, body)
		}
		if resp.Header.Get("Content-Type") != "image/png" {
			t.Fatalf("%s content-type %s", path, resp.Header.Get("Content-Type"))
		}
		if resp.Header.Get("Content-Security-Policy") != "default-src 'none'" {
			t.Fatalf("%s csp %s", path, resp.Header.Get("Content-Security-Policy"))
		}
		if resp.Header.Get("X-Content-Type-Options") != "nosniff" || resp.Header.Get("Cache-Control") != "no-store" {
			t.Fatalf("%s headers %+v", path, resp.Header)
		}
		if len(body) < 8 || string(body[:8]) != "\x89PNG\r\n\x1a\n" {
			t.Fatalf("%s not a png", path)
		}
	}
	missing, err := http.Get(ts.URL + "/v1/avatar/sprites/aesthetica/dance.png")
	if err != nil {
		t.Fatal(err)
	}
	missing.Body.Close()
	if missing.StatusCode != http.StatusBadRequest {
		t.Fatalf("unknown clip %d", missing.StatusCode)
	}
	unknown, err := http.Get(ts.URL + "/v1/avatar/sprites/not-a-character/idle.png")
	if err != nil {
		t.Fatal(err)
	}
	unknown.Body.Close()
	if unknown.StatusCode != http.StatusNotFound {
		t.Fatalf("unknown sprite %d", unknown.StatusCode)
	}
}

func TestAvatarStateAndSpritePNG(t *testing.T) {
	ts := httptest.NewServer(New(stubEngine(t), "", ioDiscard()).Handler())
	t.Cleanup(ts.Close)
	enableHumanOverride(t, ts.URL)

	resp, err := http.Get(ts.URL + "/v1/avatar/state")
	if err != nil {
		t.Fatal(err)
	}
	body, _ := io.ReadAll(resp.Body)
	resp.Body.Close()
	if resp.StatusCode != 200 {
		t.Fatalf("state %d %s", resp.StatusCode, body)
	}
	if bytes.Contains(body, []byte("install")) || bytes.Contains(body, []byte("feedback")) || bytes.Contains(body, []byte("cake_name")) {
		t.Fatalf("state leaked private fields: %s", body)
	}
	var first avatarStateJSON
	if err := json.Unmarshal(body, &first); err != nil {
		t.Fatal(err)
	}
	if first.Character.ID == "" || first.Character.DisplayName == "" || first.StateHash == "" {
		t.Fatalf("state %+v", first)
	}
	if first.Animations["idle"].Frames != 8 {
		t.Fatalf("animations %+v", first.Animations)
	}
	if first.Bounds == nil || first.BoundsSource != "idle-median" {
		t.Fatalf("bounds %+v %q", first.Bounds, first.BoundsSource)
	}
	if resp.Header.Get("X-Content-Type-Options") != "nosniff" || resp.Header.Get("Cache-Control") != "no-store" {
		t.Fatalf("state headers %+v", resp.Header)
	}

	sprite, err := http.Get(ts.URL + "/v1/avatar/sprite.png?action=idle")
	if err != nil {
		t.Fatal(err)
	}
	png, _ := io.ReadAll(sprite.Body)
	sprite.Body.Close()
	if sprite.StatusCode != 200 || sprite.Header.Get("Content-Type") != "image/png" {
		t.Fatalf("sprite %d %s", sprite.StatusCode, sprite.Header.Get("Content-Type"))
	}
	if sprite.Header.Get("Content-Security-Policy") != "default-src 'none'" || sprite.Header.Get("X-Content-Type-Options") != "nosniff" || sprite.Header.Get("Cache-Control") != "no-store" {
		t.Fatalf("sprite headers %+v", sprite.Header)
	}
	if len(png) < 8 || string(png[:8]) != "\x89PNG\r\n\x1a\n" {
		t.Fatal("sprite not a png")
	}

	floss, err := http.Get(ts.URL + "/v1/avatar/sprite.png?action=floss")
	if err != nil {
		t.Fatal(err)
	}
	flossPNG, _ := io.ReadAll(floss.Body)
	floss.Body.Close()
	if floss.StatusCode != 200 || floss.Header.Get("Content-Type") != "image/png" {
		t.Fatalf("floss %d %s", floss.StatusCode, floss.Header.Get("Content-Type"))
	}
	if floss.Header.Get("Content-Security-Policy") != "default-src 'none'" || floss.Header.Get("X-Content-Type-Options") != "nosniff" || floss.Header.Get("Cache-Control") != "no-store" {
		t.Fatalf("floss headers %+v", floss.Header)
	}
	if len(flossPNG) < 8 || string(flossPNG[:8]) != "\x89PNG\r\n\x1a\n" {
		t.Fatal("floss not a png")
	}

	badAction, err := http.Get(ts.URL + "/v1/avatar/sprite.png?action=dance")
	if err != nil {
		t.Fatal(err)
	}
	badAction.Body.Close()
	if badAction.StatusCode != http.StatusBadRequest {
		t.Fatalf("unknown action %d", badAction.StatusCode)
	}

	if post(t, ts.URL, `{"feedback":"thank you"}`).StatusCode != 201 {
		t.Fatal("seed")
	}
	afterClaim, err := http.Get(ts.URL + "/v1/avatar/state")
	if err != nil {
		t.Fatal(err)
	}
	var claimed avatarStateJSON
	if err := json.NewDecoder(afterClaim.Body).Decode(&claimed); err != nil {
		t.Fatal(err)
	}
	afterClaim.Body.Close()
	if claimed.Ledger.LastSeq <= first.Ledger.LastSeq || claimed.StateHash == first.StateHash {
		t.Fatalf("claim did not change state: before %+v after %+v", first.Ledger, claimed.Ledger)
	}

	req, err := http.NewRequest(http.MethodPatch, ts.URL+"/v1/avatar", strings.NewReader(`{"character":"aesthetica"}`))
	if err != nil {
		t.Fatal(err)
	}
	req.Header.Set("Content-Type", "application/json")
	patchResp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	patchResp.Body.Close()
	if patchResp.StatusCode != 200 {
		t.Fatalf("patch %d", patchResp.StatusCode)
	}
	afterPatch, err := http.Get(ts.URL + "/v1/avatar/state")
	if err != nil {
		t.Fatal(err)
	}
	var patched avatarStateJSON
	if err := json.NewDecoder(afterPatch.Body).Decode(&patched); err != nil {
		t.Fatal(err)
	}
	afterPatch.Body.Close()
	if patched.Character.ID != "aesthetica" || patched.StateHash == claimed.StateHash {
		t.Fatalf("patch state %+v", patched)
	}

	if post(t, ts.URL, `{"feedback":"thank you"}`).StatusCode != 201 {
		t.Fatal("second seed")
	}
	enableHumanOverride(t, ts.URL)
	buy, err := http.Post(ts.URL+"/v1/gear/ball-cap", "application/json", strings.NewReader(`{"equip":true}`))
	if err != nil {
		t.Fatal(err)
	}
	buy.Body.Close()
	if buy.StatusCode != 201 {
		t.Fatalf("buy %d", buy.StatusCode)
	}
	afterGear, err := http.Get(ts.URL + "/v1/avatar/state")
	if err != nil {
		t.Fatal(err)
	}
	var worn avatarStateJSON
	if err := json.NewDecoder(afterGear.Body).Decode(&worn); err != nil {
		t.Fatal(err)
	}
	afterGear.Body.Close()
	chip := worn.EquippedItems["hair"]
	if chip.SKU != "baseball-cap" || chip.Slot != "hair" || chip.Label == "" || chip.ID != "baseball-cap" {
		t.Fatalf("equipped %+v", worn.EquippedItems)
	}
}

func TestAvatarEventsUpdateAndDisconnect(t *testing.T) {
	srv := New(stubEngine(t), "", ioDiscard())
	ts := httptest.NewServer(srv.Handler())
	t.Cleanup(ts.Close)

	ctx, cancel := context.WithCancel(context.Background())
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, ts.URL+"/v1/avatar/events", nil)
	if err != nil {
		t.Fatal(err)
	}
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != 200 || !strings.HasPrefix(resp.Header.Get("Content-Type"), "text/event-stream") {
		t.Fatalf("events %d %s", resp.StatusCode, resp.Header.Get("Content-Type"))
	}
	reader := bufio.NewReader(resp.Body)
	line, err := reader.ReadString('\n')
	if err != nil {
		t.Fatal(err)
	}
	if !strings.HasPrefix(line, ": connected") {
		t.Fatalf("first line %q", line)
	}
	_, _ = reader.ReadString('\n')

	if post(t, ts.URL, `{"feedback":"thank you"}`).StatusCode != 201 {
		t.Fatal("seed")
	}
	var eventLine string
	for i := 0; i < 6; i++ {
		got, rerr := reader.ReadString('\n')
		if rerr != nil {
			t.Fatal(rerr)
		}
		got = strings.TrimSpace(got)
		if strings.HasPrefix(got, "event:") {
			eventLine = got
			break
		}
	}
	if eventLine != "event: update" {
		t.Fatalf("event %q", eventLine)
	}
	cancel()
	deadline := time.Now().Add(2 * time.Second)
	for time.Now().Before(deadline) {
		if srv.broker.count() == 0 {
			return
		}
		time.Sleep(15 * time.Millisecond)
	}
	t.Fatalf("subscriber count %d", srv.broker.count())
}

func TestAvatarPNGFallbackSVG(t *testing.T) {
	prev := avatarPortrait
	avatarPortrait = func(string) []byte { return nil }
	t.Cleanup(func() { avatarPortrait = prev })
	ts := httptest.NewServer(New(stubEngine(t), "", ioDiscard()).Handler())
	t.Cleanup(ts.Close)
	resp, err := http.Get(ts.URL + "/v1/avatar.png")
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	body, _ := io.ReadAll(resp.Body)
	if resp.StatusCode != 200 {
		t.Fatalf("status %d %s", resp.StatusCode, body)
	}
	if resp.Header.Get("Content-Type") != "image/svg+xml" {
		t.Fatalf("content-type %s", resp.Header.Get("Content-Type"))
	}
	if resp.Header.Get("Content-Security-Policy") != "default-src 'none'" {
		t.Fatalf("csp %s", resp.Header.Get("Content-Security-Policy"))
	}
	if resp.Header.Get("X-Content-Type-Options") != "nosniff" || resp.Header.Get("Cache-Control") != "no-store" {
		t.Fatalf("headers %+v", resp.Header)
	}
	if !bytes.Contains(body, []byte("<svg")) {
		t.Fatalf("fallback body %s", body)
	}
}

func TestAvatarPatchPartialAndUnknown(t *testing.T) {
	eng := stubEngine(t)
	ts := httptest.NewServer(New(eng, "", ioDiscard()).Handler())
	t.Cleanup(ts.Close)
	req, err := http.NewRequest(http.MethodPatch, ts.URL+"/v1/avatar", strings.NewReader(`{"character":"aesthetica"}`))
	if err != nil {
		t.Fatal(err)
	}
	req.Header.Set("Content-Type", "application/json")
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	body, _ := io.ReadAll(resp.Body)
	resp.Body.Close()
	if resp.StatusCode != 200 {
		t.Fatalf("patch %d %s", resp.StatusCode, body)
	}
	req, err = http.NewRequest(http.MethodPatch, ts.URL+"/v1/avatar", strings.NewReader(`{"character":"nope"}`))
	if err != nil {
		t.Fatal(err)
	}
	req.Header.Set("Content-Type", "application/json")
	resp, err = http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	resp.Body.Close()
	if resp.StatusCode != http.StatusBadRequest {
		t.Fatalf("unknown character %d", resp.StatusCode)
	}
	req, err = http.NewRequest(http.MethodPatch, ts.URL+"/v1/avatar", strings.NewReader(`{"nope":true}`))
	if err != nil {
		t.Fatal(err)
	}
	req.Header.Set("Content-Type", "application/json")
	resp, err = http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	resp.Body.Close()
	if resp.StatusCode != http.StatusBadRequest {
		t.Fatalf("unknown key %d", resp.StatusCode)
	}
}

func TestAvatarSVGHeadersAndPatch(t *testing.T) {
	eng := stubEngine(t)
	ts := httptest.NewServer(New(eng, "", ioDiscard()).Handler())
	t.Cleanup(ts.Close)
	enableHumanOverride(t, ts.URL)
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

	svgResp, err := http.Get(ts.URL + "/v1/avatar.svg")
	if err != nil {
		t.Fatal(err)
	}
	svgBody, _ := io.ReadAll(svgResp.Body)
	svgResp.Body.Close()
	if svgResp.StatusCode != 200 {
		t.Fatalf("svg %d %s", svgResp.StatusCode, svgBody)
	}
	if svgResp.Header.Get("Content-Type") != "image/svg+xml" {
		t.Fatalf("content-type %s", svgResp.Header.Get("Content-Type"))
	}
	if svgResp.Header.Get("Content-Security-Policy") != "default-src 'none'" {
		t.Fatalf("csp %s", svgResp.Header.Get("Content-Security-Policy"))
	}
	if bytes.Contains(svgBody, []byte("<script")) || bytes.Contains(svgBody, []byte("install")) {
		t.Fatalf("unsafe svg %s", svgBody)
	}

	optResp, err := http.Get(ts.URL + "/v1/avatar/options")
	if err != nil {
		t.Fatal(err)
	}
	var opt gear.AvatarOptions
	if err := json.NewDecoder(optResp.Body).Decode(&opt); err != nil {
		t.Fatal(err)
	}
	optResp.Body.Close()
	opt.Avatar.EquippedItems.Hair = "baseball-cap"
	payload, err := json.Marshal(opt.Avatar)
	if err != nil {
		t.Fatal(err)
	}
	req, err := http.NewRequest(http.MethodPatch, ts.URL+"/v1/avatar", bytes.NewReader(payload))
	if err != nil {
		t.Fatal(err)
	}
	req.Header.Set("Content-Type", "application/json")
	patchResp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	patchBody, _ := io.ReadAll(patchResp.Body)
	patchResp.Body.Close()
	if patchResp.StatusCode != 200 {
		t.Fatalf("patch %d %s", patchResp.StatusCode, patchBody)
	}
}

func TestAvatarPatchTooLarge(t *testing.T) {
	ts := httptest.NewServer(New(stubEngine(t), "", ioDiscard()).Handler())
	t.Cleanup(ts.Close)
	req, err := http.NewRequest(http.MethodPatch, ts.URL+"/v1/avatar", strings.NewReader(strings.Repeat("a", 4097)))
	if err != nil {
		t.Fatal(err)
	}
	req.Header.Set("Content-Type", "application/json")
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusRequestEntityTooLarge {
		t.Fatalf("got %d want 413", resp.StatusCode)
	}
}

func TestAvatarPatchCSRF(t *testing.T) {
	ts := httptest.NewServer(New(stubEngine(t), "", ioDiscard()).Handler())
	t.Cleanup(ts.Close)
	body := `{"style":"voxel-art","seed":"abcd1234","profile_config":{"skin":"#f1c27d","hair":"#3b2414","bg":"#fffaf3"},"equipped_items":{"hair":"","neck_tattoo":"","clothing":"","held_prop":"","bottoms":""}}`
	req, err := http.NewRequest(http.MethodPatch, ts.URL+"/v1/avatar", strings.NewReader(body))
	if err != nil {
		t.Fatal(err)
	}
	req.Header.Set("Content-Type", "text/plain")
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	resp.Body.Close()
	if resp.StatusCode != http.StatusUnsupportedMediaType {
		t.Fatalf("got %d want 415", resp.StatusCode)
	}

	req, err = http.NewRequest(http.MethodPatch, ts.URL+"/v1/avatar", strings.NewReader(body))
	if err != nil {
		t.Fatal(err)
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Sec-Fetch-Site", "cross-site")
	resp, err = http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	resp.Body.Close()
	if resp.StatusCode != http.StatusForbidden {
		t.Fatalf("got %d want 403", resp.StatusCode)
	}
}

func TestAvatarSpriteFallback(t *testing.T) {
	orig := avatarSpriteBytes
	avatarSpriteBytes = func(id, clip string) []byte {
		if clip == "floss" {
			return nil
		}
		return orig(id, clip)
	}
	t.Cleanup(func() { avatarSpriteBytes = orig })

	ts := httptest.NewServer(New(stubEngine(t), "", ioDiscard()).Handler())
	t.Cleanup(ts.Close)
	resp, err := http.Get(ts.URL + "/v1/avatar/sprite.png?action=floss")
	if err != nil {
		t.Fatal(err)
	}
	body, _ := io.ReadAll(resp.Body)
	resp.Body.Close()
	if resp.StatusCode != 200 || resp.Header.Get("Content-Type") != "image/png" {
		t.Fatalf("fallback %d %s", resp.StatusCode, resp.Header.Get("Content-Type"))
	}
	if resp.Header.Get("Content-Security-Policy") != "default-src 'none'" || resp.Header.Get("X-Content-Type-Options") != "nosniff" || resp.Header.Get("Cache-Control") != "no-store" {
		t.Fatalf("fallback headers %+v", resp.Header)
	}
	if len(body) < 8 || string(body[:8]) != "\x89PNG\r\n\x1a\n" {
		t.Fatal("fallback not a png")
	}
}

func TestAvatarStateBalanceIncludesExpansionSpend(t *testing.T) {
	ts := newTestServerWithSlices(t, 12)
	defer ts.Close()

	expand := func(path, upgrade string) {
		t.Helper()
		resp, err := http.Post(ts.URL+path, "application/json", bytes.NewReader([]byte(`{"upgrade":"`+upgrade+`"}`)))
		if err != nil {
			t.Fatal(err)
		}
		defer resp.Body.Close()
		if resp.StatusCode != http.StatusOK {
			t.Fatalf("expand %s %s: status %d", path, upgrade, resp.StatusCode)
		}
	}
	expand("/v1/cartridges/dungeon-crawler/expand", "crypt_size")
	expand("/v1/cartridges/hidden-mud/expand", "underground_tunnels")

	readBalance := func() int {
		t.Helper()
		resp, err := http.Get(ts.URL + "/v1/balance")
		if err != nil {
			t.Fatal(err)
		}
		defer resp.Body.Close()
		var b struct {
			Balance int `json:"balance"`
		}
		if err := json.NewDecoder(resp.Body).Decode(&b); err != nil {
			t.Fatal(err)
		}
		return b.Balance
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
	want := readBalance()
	if want != 6 {
		t.Fatalf("wallet after two tier-1 expansions = %d, want 6", want)
	}
	if st.Ledger.BalanceSlices != want {
		t.Fatalf("avatar state balance_slices = %d, want %d (same as /v1/balance)", st.Ledger.BalanceSlices, want)
	}
	if st.Ledger.LifetimeSlices != 12 {
		t.Fatalf("lifetime slices = %d, want 12", st.Ledger.LifetimeSlices)
	}
}

func TestGearAndTreatPurchasesRespectExpansionSpend(t *testing.T) {
	ts := newTestServerWithSlices(t, 8)
	defer ts.Close()
	enableHumanOverride(t, ts.URL)

	post := func(path, body string) int {
		t.Helper()
		resp, err := http.Post(ts.URL+path, "application/json", bytes.NewReader([]byte(body)))
		if err != nil {
			t.Fatal(err)
		}
		defer resp.Body.Close()
		return resp.StatusCode
	}
	balance := func() int {
		t.Helper()
		resp, err := http.Get(ts.URL + "/v1/balance")
		if err != nil {
			t.Fatal(err)
		}
		defer resp.Body.Close()
		var b struct {
			Balance int `json:"balance"`
		}
		if err := json.NewDecoder(resp.Body).Decode(&b); err != nil {
			t.Fatal(err)
		}
		return b.Balance
	}

	// Two tier-1 expansions cost 3 slices each: wallet 8 -> 2.
	if code := post("/v1/cartridges/dungeon-crawler/expand", `{"upgrade":"crypt_size"}`); code != http.StatusOK {
		t.Fatalf("expand crypt_size: status %d", code)
	}
	if code := post("/v1/cartridges/hidden-mud/expand", `{"upgrade":"underground_tunnels"}`); code != http.StatusOK {
		t.Fatalf("expand underground_tunnels: status %d", code)
	}
	if got := balance(); got != 2 {
		t.Fatalf("wallet after expansions = %d, want 2", got)
	}

	// Chef Hat costs 6. Lifetime (8) would cover it, the real wallet (2) cannot.
	if code := post("/v1/gear/chef-hat", `{"equip":true}`); code != http.StatusUnprocessableEntity {
		t.Fatalf("snowflake-beanie purchase with wallet 2: status %d, want 422", code)
	}
	// Desk Rent costs 2 and fits the wallet exactly.
	if code := post("/v1/gear/treat", `{"treat_id":"studio-tab"}`); code != http.StatusCreated {
		t.Fatalf("studio-tab treat with wallet 2: status %d, want 201", code)
	}
	if got := balance(); got != 0 {
		t.Fatalf("wallet after treat = %d, want 0", got)
	}
	// Frosting Refill costs 1; lifetime minus gear spend is 6, real wallet is 0.
	if code := post("/v1/gear/treat", `{"treat_id":"frosting-refill"}`); code != http.StatusPaymentRequired {
		t.Fatalf("frosting-refill treat with wallet 0: status %d, want 402", code)
	}
	if code := post("/v1/gear/buy", `{"item_id":"baseball-cap"}`); code != http.StatusUnprocessableEntity {
		t.Fatalf("baseball-cap purchase with wallet 0: status %d, want 422", code)
	}
	if got := balance(); got != 0 {
		t.Fatalf("wallet after rejected purchases = %d, want 0", got)
	}
}

func TestAvatarStateEquippedItemsFollowGearState(t *testing.T) {
	home := t.TempDir()
	eng := realEngine(t, home)
	cur := time.Date(2026, 12, 26, 9, 0, 0, 0, time.UTC)
	eng.SetClock(func() time.Time { return cur })
	for i := 0; i < 12; i++ {
		cur = cur.Add(30 * time.Minute)
		if _, err := eng.Claim(t.Context(), fmt.Sprintf("Excellent work completing task #%d cleanly, thank you!", i+1)); err != nil {
			t.Fatalf("claim %d: %v", i, err)
		}
	}
	ts := httptest.NewServer(New(eng, "", nil).Handler())
	defer ts.Close()
	enableHumanOverride(t, ts.URL)

	for _, id := range []string{"medium-roast", "snowflake-beanie"} {
		resp, err := http.Post(ts.URL+"/v1/gear/"+id, "application/json", bytes.NewReader([]byte(`{"equip":true}`)))
		if err != nil {
			t.Fatal(err)
		}
		resp.Body.Close()
		if resp.StatusCode != http.StatusCreated {
			t.Fatalf("buy %s: status %d", id, resp.StatusCode)
		}
	}

	// Simulate a stale cached avatar snapshot in gear.json whose hair slot
	// is empty even though the Chef Hat is equipped in gear state.
	st, err := gear.Load(home)
	if err != nil {
		t.Fatal(err)
	}
	if !st.Equipped["medium-roast"] || !st.Equipped["snowflake-beanie"] {
		t.Fatalf("gear state should keep hat and held prop equipped: %+v", st.Equipped)
	}
	av := gear.ResolveAvatar(home, st)
	av.EquippedItems.Hair = ""
	if _, err := gear.ApplyAvatar(t.Context(), home, av, func() (int, error) { return 12, nil }); err != nil {
		t.Fatalf("save stale snapshot: %v", err)
	}
	stale, err := gear.Load(home)
	if err != nil {
		t.Fatal(err)
	}
	if stale.Avatar == nil || stale.Avatar.EquippedItems.Hair != "" {
		t.Fatalf("expected stale snapshot with empty hair: %+v", stale.Avatar)
	}

	resp, err := http.Get(ts.URL + "/v1/avatar/state")
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	var got avatarStateJSON
	if err := json.NewDecoder(resp.Body).Decode(&got); err != nil {
		t.Fatal(err)
	}
	want := map[string]string{"held_prop": "medium-roast", "hair": "snowflake-beanie"}
	for slot, id := range want {
		chip := got.EquippedItems[slot]
		if chip.ID != id || chip.SKU != id || chip.Label == "" {
			t.Fatalf("slot %s = %+v, want %s from gear state", slot, chip, id)
		}
	}
}
