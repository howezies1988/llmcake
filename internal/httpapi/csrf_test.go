package httpapi

import (
	"bytes"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"llmcake/internal/catalog"
	"llmcake/internal/jsonx"
)

func TestWriteCSRFProtection(t *testing.T) {
	eng := stubEngine(t)
	ts := httptest.NewServer(New(eng, "", ioDiscard()).Handler())
	t.Cleanup(ts.Close)

	// Award 2 slices so gear + treat endpoints can succeed on valid requests, and seed bowl for bake.
	for i := 0; i < 2; i++ {
		if post(t, ts.URL, `{"feedback":"thank you"}`).StatusCode != 201 {
			t.Fatal("seed award")
		}
	}
	enableHumanOverride(t, ts.URL)

	endpoints := []struct {
		name   string
		method string
		path   string
		body   string
	}{
		{name: "claims", method: http.MethodPost, path: "/v1/claims", body: `{"feedback":"thank you"}`},
		{name: "gear", method: http.MethodPost, path: "/v1/gear/ball-cap", body: `{"equip":true}`},
		{name: "gear-buy", method: http.MethodPost, path: "/v1/gear/buy", body: `{"item_id":"baseball-cap"}`},
		{name: "gear-wishlist", method: http.MethodPost, path: "/v1/gear/wishlist", body: `{"item_id":"baseball-cap"}`},
		{name: "gear-treat", method: http.MethodPost, path: "/v1/gear/treat", body: `{"treat_id":"frosting-refill"}`},
		{name: "bowl-ingredients", method: http.MethodPost, path: "/v1/bowl/ingredients", body: `{"tier":"complex","gate":"tests-green","verified":true}`},
		{name: "bowl-bake", method: http.MethodPost, path: "/v1/bowl/bake", body: `{}`},
		{name: "cakes", method: http.MethodPost, path: "/v1/cakes", body: mustEncodeCake(t, "csrf-tart", "CSRF tart")},
		{name: "bots-shoutouts", method: http.MethodPost, path: "/v1/bots/shoutouts", body: `{"from_bot":"Bimble","to_bot":"Reviewer","message":"Nice catch!"}`},
		{name: "avatar", method: http.MethodPatch, path: "/v1/avatar", body: `{"style":"voxel-art","seed":"abcd1234","profile_config":{"skin":"#f1c27d","hair":"#3b2414","bg":"#fffaf3"},"equipped_items":{"hair":"","neck_tattoo":"","clothing":"","held_prop":"","bottoms":""}}`},
	}

	for _, ep := range endpoints {
		t.Run(ep.name+"/rejects-text-plain", func(t *testing.T) {
			status := doWriteWithHeaders(t, ep.method, ts.URL+ep.path, ep.body, map[string]string{
				"Content-Type": "text/plain",
			})
			if status != http.StatusUnsupportedMediaType {
				t.Fatalf("got %d want 415", status)
			}
		})
		t.Run(ep.name+"/rejects-missing-content-type", func(t *testing.T) {
			status := doWriteWithHeaders(t, ep.method, ts.URL+ep.path, ep.body, map[string]string{})
			if status != http.StatusUnsupportedMediaType {
				t.Fatalf("got %d want 415", status)
			}
		})
		t.Run(ep.name+"/rejects-cross-site-fetch", func(t *testing.T) {
			status := doWriteWithHeaders(t, ep.method, ts.URL+ep.path, ep.body, map[string]string{
				"Content-Type":   "application/json",
				"Sec-Fetch-Site": "cross-site",
			})
			if status != http.StatusForbidden {
				t.Fatalf("got %d want 403", status)
			}
		})
		t.Run(ep.name+"/rejects-foreign-origin", func(t *testing.T) {
			status := doWriteWithHeaders(t, ep.method, ts.URL+ep.path, ep.body, map[string]string{
				"Content-Type": "application/json",
				"Origin":       "https://evil.example",
			})
			if status != http.StatusForbidden {
				t.Fatalf("got %d want 403", status)
			}
		})
		t.Run(ep.name+"/allows-loopback-origin-and-charset", func(t *testing.T) {
			status := doWriteWithHeaders(t, ep.method, ts.URL+ep.path, ep.body, map[string]string{
				"Content-Type":   "application/json; charset=utf-8",
				"Sec-Fetch-Site": "same-origin",
				"Origin":         "http://localhost:8787",
			})
			if status != http.StatusCreated && status != http.StatusOK {
				t.Fatalf("got %d want 200 or 201", status)
			}
		})
	}
}

func TestPublishCustomCakeCap(t *testing.T) {
	eng := stubEngine(t)
	ts := httptest.NewServer(New(eng, "", ioDiscard()).Handler())
	t.Cleanup(ts.Close)

	for i := 0; i < catalog.MaxCustomCakes; i++ {
		c := sampleCake(fmt.Sprintf("cap-cake-%03d", i), fmt.Sprintf("Cap cake %d", i))
		if err := catalog.SaveCustom(eng.Home(), c); err != nil {
			t.Fatalf("seed %d: %v", i, err)
		}
	}
	body := mustEncodeCake(t, "cap-cake-overflow", "Cap cake overflow")
	resp, err := http.Post(ts.URL+"/v1/cakes", "application/json", strings.NewReader(body))
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	got, _ := io.ReadAll(resp.Body)
	if resp.StatusCode != http.StatusConflict || !bytes.Contains(got, []byte(`"limit-reached"`)) {
		t.Fatalf("overflow status %d body %s", resp.StatusCode, got)
	}
}

func mustEncodeCake(t *testing.T, id, name string) string {
	t.Helper()
	b, err := jsonx.Encode(sampleCake(id, name))
	if err != nil {
		t.Fatal(err)
	}
	return string(b)
}

func doPostWithHeaders(t *testing.T, target, body string, headers map[string]string) int {
	t.Helper()
	return doWriteWithHeaders(t, http.MethodPost, target, body, headers)
}

func doWriteWithHeaders(t *testing.T, method, target, body string, headers map[string]string) int {
	t.Helper()
	req, err := http.NewRequest(method, target, strings.NewReader(body))
	if err != nil {
		t.Fatal(err)
	}
	for k, v := range headers {
		req.Header.Set(k, v)
	}
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	_, _ = io.ReadAll(resp.Body)
	return resp.StatusCode
}
