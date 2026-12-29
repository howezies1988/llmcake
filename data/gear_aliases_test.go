package data

import (
	"regexp"
	"strings"
	"testing"
)

func labelSlug(label string) string {
	s := strings.ToLower(strings.ReplaceAll(label, "'", ""))
	var b strings.Builder
	dash := false
	for _, r := range s {
		if (r >= 'a' && r <= 'z') || (r >= '0' && r <= '9') {
			b.WriteRune(r)
			dash = false
			continue
		}
		if !dash && b.Len() > 0 {
			b.WriteByte('-')
			dash = true
		}
	}
	return strings.Trim(b.String(), "-")
}

func TestGearSKUsMatchLabels(t *testing.T) {
	items, err := GearCatalog()
	if err != nil {
		t.Fatal(err)
	}
	skuOK := regexp.MustCompile(`^[a-z0-9]+(?:-[a-z0-9]+)*$`)
	for _, it := range items {
		want := labelSlug(it.Label)
		if it.SKU != want {
			t.Errorf("%s label %q want sku %q", it.SKU, it.Label, want)
		}
		if !skuOK.MatchString(it.SKU) {
			t.Errorf("sku %q is not kebab-case", it.SKU)
		}
	}
}

func TestLegacyGearAliasResolves(t *testing.T) {
	aliases := GearAliases()
	if aliases["chef-hat"] != "snowflake-beanie" || aliases["tool_shield"] != "oven-mitt" {
		t.Fatalf("aliases %+v", aliases)
	}
	got, ok := GearLookup("chef-hat")
	if !ok || got.SKU != "snowflake-beanie" || got.Label != "Snowflake Beanie" {
		t.Fatalf("legacy lookup %+v ok=%v", got, ok)
	}
	if got.URL != "/v1/gear/head/chef-hat.png" {
		t.Fatalf("asset url %s", got.URL)
	}
	mitt, ok := GearLookup("tool_shield")
	if !ok || mitt.SKU != "oven-mitt" || mitt.URL != "/v1/gear/hand/tool_shield.png" {
		t.Fatalf("mitt %+v ok=%v", mitt, ok)
	}
}
