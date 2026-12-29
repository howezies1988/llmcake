package gear

import (
	"context"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestLegacyOwnerStillOwnsAndEquipsRenamedItem(t *testing.T) {
	home := t.TempDir()
	raw := []byte(`{"v":2,"bots":{"default":{"buys":[{"id":"tool_shield","price":3,"equipped":true},{"id":"chef-hat","price":6,"equipped":true}],"wishlist_id":"ball-cap","avatar":{"style":"voxel-art","seed":"abc123","character":"crumb","profile_config":{"skin":"cream","hair":"cocoa","bg":"paper"},"equipped_items":{"hair":"chef-hat","held_prop":"tool_shield"},"stage":"none"}}}}` + "\n")
	if err := os.WriteFile(filepath.Join(home, "gear.json"), raw, 0o600); err != nil {
		t.Fatal(err)
	}

	st, err := Load(home)
	if err != nil {
		t.Fatal(err)
	}
	if !st.Owned["oven-mitt"] || !st.Equipped["oven-mitt"] {
		t.Fatalf("legacy oven mitt ownership %+v", st)
	}
	if !st.Owned["snowflake-beanie"] || !st.Equipped["snowflake-beanie"] {
		t.Fatalf("legacy beanie ownership %+v", st)
	}
	if st.Owned["tool_shield"] || st.Equipped["chef-hat"] {
		t.Fatalf("legacy ids should resolve to current slugs: %+v", st.Owned)
	}
	if st.WishlistID != "baseball-cap" {
		t.Fatalf("wishlist %q", st.WishlistID)
	}
	if st.Avatar == nil || st.Avatar.EquippedItems.Hair != "snowflake-beanie" || st.Avatar.EquippedItems.HeldProp != "oven-mitt" {
		t.Fatalf("avatar %+v", st.Avatar)
	}

	it, err := Lookup("tool_shield")
	if err != nil || it.ID != "oven-mitt" || it.Name != "Oven Mitt" {
		t.Fatalf("lookup %+v %v", it, err)
	}

	// Buying through the old id equips the renamed item and does not charge again.
	st, err = Apply(context.Background(), home, "tool_shield", true, 40)
	if err != nil {
		t.Fatal(err)
	}
	if st.Spent != 9 || !st.Owned["oven-mitt"] || !st.Equipped["oven-mitt"] {
		t.Fatalf("rebuy legacy id %+v", st)
	}

	saved, err := os.ReadFile(filepath.Join(home, "gear.json"))
	if err != nil {
		t.Fatal(err)
	}
	body := string(saved)
	if !strings.Contains(body, `"oven-mitt"`) || !strings.Contains(body, `"snowflake-beanie"`) {
		t.Fatalf("migrated ledger %s", body)
	}
	if strings.Contains(body, `"tool_shield"`) || strings.Contains(body, `"chef-hat"`) {
		t.Fatalf("legacy ids remained after write: %s", body)
	}
}

func TestLegacyIDsStillCompleteCombo(t *testing.T) {
	combo := Combo{
		ID:   "line_cook",
		Name: "Line Cook",
		Kind: "room",
		Items: []string{
			"oven-mitt",
		},
		RoomAffinity: "kitchen",
		Reward:       ComboReward{Badge: "Line Cook", Aura: "steam", FX: "steam"},
	}
	if !ComboDone(combo, nil, []string{"tool_shield"}, "kitchen") {
		t.Fatal("legacy equipped id should unlock the renamed combo item")
	}
}
