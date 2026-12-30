package purchaselink

import (
	"encoding/base64"
	"encoding/json"
	"strings"
	"testing"
)

func TestBuildPurchaseLinkOmitsPraise(t *testing.T) {
	url, reply, err := Build("helper-bot", "Helper", "baseball-cap", "Baseball Cap", 2, 3, "agent")
	if err != nil {
		t.Fatal(err)
	}
	if reply != "🛍️ Baseball Cap purchased" {
		t.Fatalf("reply = %q", reply)
	}
	if !strings.HasPrefix(url, PublicAppURL+"#/purchase?d=") {
		t.Fatalf("url = %s", url)
	}
	raw, err := base64.RawURLEncoding.DecodeString(strings.TrimPrefix(url, PublicAppURL+"#/purchase?d="))
	if err != nil {
		t.Fatal(err)
	}
	var p Payload
	if err := json.Unmarshal(raw, &p); err != nil {
		t.Fatal(err)
	}
	if p.Kind != "purchase" || p.ItemID != "baseball-cap" || p.Cost != 2 || p.Balance != 3 || p.DecidedBy != "agent" {
		t.Fatalf("payload %+v", p)
	}
	if strings.Contains(string(raw), "praise") {
		t.Fatalf("purchase payload leaked praise: %s", raw)
	}
}
