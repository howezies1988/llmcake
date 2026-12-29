package data

import (
	"bytes"
	"math"
	"testing"
)

func TestGearLibraryEmbedded(t *testing.T) {
	items, err := GearCatalog()
	if err != nil {
		t.Fatal(err)
	}
	if len(items) < 61 {
		t.Fatalf("gear catalog %d", len(items))
	}
	found := false
	for _, it := range items {
		if it.SKU == "" || it.Label == "" || it.URL == "" || !OverlaySlotOK(it.Slot) {
			t.Fatalf("%+v", it)
		}
		if it.SKU == "fruit_apple" {
			found = true
			if it.Slot != "hand" || it.URL != "/v1/gear/hand/fruit_apple.png" {
				t.Fatalf("apple %+v", it)
			}
		}
		png := GearPNG(it.Slot, fileBase(it.URL))
		if len(png) < 8 || !bytes.Equal(png[:8], pngMagic) {
			t.Fatalf("%s is not a png", it.SKU)
		}
	}
	if !found {
		t.Fatal("missing fruit_apple")
	}
	if GearPNG("hand", "missing.png") != nil {
		t.Fatal("missing png should be nil")
	}
	if _, ok := GearLookup("chef-hat"); !ok {
		t.Fatal("shop sku chef-hat")
	}
	foundApple := false
	for _, row := range GearShopListings() {
		if row.SKU == "fruit_apple" {
			foundApple = true
			if row.Price != 3 || row.Category != "hobbies" || row.WardrobeSlot != "held_prop_left" {
				t.Fatalf("apple shop %+v", row)
			}
		}
	}
	if !foundApple {
		t.Fatal("missing fruit_apple shop listing")
	}
	want := map[string]GearShop{
		"ball-cap":           {SKU: "ball-cap", Price: 2, Category: "outfits_hats", WardrobeSlot: "hair", MinRank: 1},
		"round-glasses":      {SKU: "round-glasses", Price: 2, Category: "outfits_hats", WardrobeSlot: "eyewear", MinRank: 1},
		"coffee_mediumroast": {SKU: "coffee_mediumroast", Price: 3, Category: "desk_objects", WardrobeSlot: "held_prop", MinRank: 1},
		"fruit_apple":        {SKU: "fruit_apple", Price: 3, Category: "hobbies", WardrobeSlot: "held_prop_left", MinRank: 1},
		"tool_backpack":      {SKU: "tool_backpack", Price: 3, Category: "desk_objects", WardrobeSlot: "held_prop", MinRank: 1},
	}
	for _, row := range GearShopListings() {
		exp, ok := want[row.SKU]
		if !ok {
			continue
		}
		if row.Price != exp.Price || row.Category != exp.Category || row.WardrobeSlot != exp.WardrobeSlot || row.MinRank != exp.MinRank {
			t.Fatalf("%s shop %+v", row.SKU, row)
		}
		delete(want, row.SKU)
	}
	if len(want) != 0 {
		t.Fatalf("missing shop listings %v", want)
	}
	bucket, ok := GearLookup("bucket-hat")
	if !ok || bucket.Slot != "head" || bucket.Scale != 1 {
		t.Fatalf("bucket-hat overlay %+v", bucket)
	}
	need := []string{"bucket-hat", "sleep-mask", "fruit_apple", "coffee_mediumroast", "tool_backpack", "tool_cauldron", "tool_acorn"}
	have := map[string]bool{}
	for _, it := range items {
		have[it.SKU] = true
	}
	for _, sku := range need {
		if !have[sku] {
			t.Fatalf("missing %s", sku)
		}
	}
}

func TestGearSlotsAndOffsetDefaults(t *testing.T) {
	if OverlaySlotOK("aura") || OverlaySlotOK("fx") || OverlaySlotOK("hair") {
		t.Fatal("non-wearable slot accepted")
	}
	for _, slot := range OverlaySlots {
		if !OverlaySlotOK(slot) {
			t.Fatalf("wearable slot %s", slot)
		}
	}
	bad := GearItem{SKU: "chef-hat", Label: "Chef Hat", Slot: "aura", File: "aura/chef-hat.png", License: "CC0-1.0", Source: "test"}
	if err := validateGearItem(bad); err == nil {
		t.Fatal("aura slot")
	}
	it := GearItem{SKU: "chef-hat", Label: "Chef Hat", Slot: "head", File: "head/chef-hat.png", License: "CC0-1.0", Source: "test"}
	if err := validateGearItem(it); err != nil {
		t.Fatal(err)
	}
	if it.OffsetX != 0 || it.OffsetY != 0 || it.RotationDeg != 0 {
		t.Fatalf("offset defaults %+v", it)
	}
	if it.Scale != 0 {
		t.Fatalf("raw scale %+v", it)
	}
}

func TestBoundsRejectInvalid(t *testing.T) {
	ok := AvatarBounds{MinX: 10, MaxX: 20, MinY: 10, MaxY: 20, WidthRatio: 0.1, HeightRatio: 0.1, CenterX: 15}
	if !BoundsOK(ok) {
		t.Fatal("valid bounds")
	}
	nan := ok
	nan.MinX = math.NaN()
	if BoundsOK(nan) {
		t.Fatal("nan")
	}
	inf := ok
	inf.MaxX = math.Inf(1)
	if BoundsOK(inf) {
		t.Fatal("inf")
	}
	neg := ok
	neg.WidthRatio = -0.1
	if BoundsOK(neg) {
		t.Fatal("negative")
	}
	zero := ok
	zero.HeightRatio = 0
	if BoundsOK(zero) {
		t.Fatal("zero")
	}
}

func TestAnchorNudgeDefaultsAndPrecedence(t *testing.T) {
	dx, dy, scale := ResolveAnchorNudge(AvatarAnchorNudge{})
	if dx != 0 || dy != 0 || scale != 1 {
		t.Fatalf("defaults %v %v %v", dx, dy, scale)
	}
	dx, dy, scale = ResolveAnchorNudge(AvatarAnchorNudge{X: 3, Y: 4})
	if dx != 3 || dy != 4 || scale != 1 {
		t.Fatalf("legacy %v %v %v", dx, dy, scale)
	}
	dx, dy, scale = ResolveAnchorNudge(AvatarAnchorNudge{DX: 1, DY: 2, Scale: 1.1, X: 9, Y: 8})
	if dx != 1 || dy != 2 || scale != 1.1 {
		t.Fatalf("precedence %v %v %v", dx, dy, scale)
	}
}

func fileBase(url string) string {
	for i := len(url) - 1; i >= 0; i-- {
		if url[i] == '/' {
			return url[i+1:]
		}
	}
	return url
}
