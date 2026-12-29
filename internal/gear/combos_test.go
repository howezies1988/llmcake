package gear

import (
	"testing"

	"llmcake/internal/jsonx"
)

func TestCombosCatalogMatchesShop(t *testing.T) {
	rows, err := Combos()
	if err != nil {
		t.Fatal(err)
	}
	if len(rows) != 45 {
		t.Fatalf("combo count %d", len(rows))
	}
	for _, combo := range rows {
		for _, id := range comboItemIDs(combo) {
			if _, err := Lookup(id); err != nil {
				t.Fatalf("%s missing %q", combo.ID, id)
			}
		}
	}
}

func TestOwnedComboCountThreshold(t *testing.T) {
	owned := []string{"boba_coffee", "boba_mango", "boba_matcha"}
	if !ComboDone(mustCombo(t, "boba_flight"), owned, nil, "") {
		t.Fatal("boba flight")
	}
	if ComboDone(mustCombo(t, "boba_completionist"), owned, nil, "") {
		t.Fatal("completionist too early")
	}
}

func TestOutfitComboNeedsHatEyewearHand(t *testing.T) {
	combo := mustCombo(t, "royal_bakery")
	if ComboDone(combo, nil, []string{"crown-crumb", "gold-monocle"}, "") {
		t.Fatal("missing cake")
	}
	if !ComboDone(combo, nil, []string{"crown-crumb", "gold-monocle", "cake_matcha"}, "") {
		t.Fatal("royal bakery")
	}
}

func TestRoomComboNeedsRoomAndHeldItem(t *testing.T) {
	combo := mustCombo(t, "room_kitchen")
	if ComboDone(combo, nil, []string{"tool_shield"}, "bathroom") {
		t.Fatal("wrong room")
	}
	if !ComboDone(combo, nil, []string{"tool_shield"}, "kitchen") {
		t.Fatal("kitchen bonus")
	}
}

func TestPresentCombosAuraToggle(t *testing.T) {
	owned := []string{"tool_shield", "tool_staff"}
	on := PresentCombos(owned, []string{"tool_shield"}, "kitchen", "line_cook", true)
	if on.Badge != "Line Cook" || on.ActiveAura == "" || on.ActiveFX == "" {
		t.Fatalf("%+v", on)
	}
	if on.RoomVibe != "Kitchen vibe +" {
		t.Fatalf("vibe %q", on.RoomVibe)
	}
	off := PresentCombos(owned, []string{"tool_shield"}, "kitchen", "line_cook", false)
	if off.ActiveAura != "" || off.Badge != "Line Cook" {
		t.Fatalf("%+v", off)
	}
	raw, err := jsonx.Encode(on)
	if err != nil {
		t.Fatal(err)
	}
	if len(raw) == 0 || raw[len(raw)-1] != '\n' {
		t.Fatalf("encode %q", raw)
	}
}

func TestHatAndEyewearEquipTogether(t *testing.T) {
	home := t.TempDir()
	if _, err := Apply(t.Context(), home, "ball-cap", true, 20); err != nil {
		t.Fatal(err)
	}
	st, err := Apply(t.Context(), home, "round-glasses", true, 20)
	if err != nil {
		t.Fatal(err)
	}
	if !st.Equipped["ball-cap"] || !st.Equipped["round-glasses"] {
		t.Fatalf("hat and eyewear should both stay equipped: %+v", st.Equipped)
	}
}

func mustCombo(t *testing.T, id string) Combo {
	t.Helper()
	rows, err := Combos()
	if err != nil {
		t.Fatal(err)
	}
	for _, row := range rows {
		if row.ID == id {
			return row
		}
	}
	t.Fatalf("missing combo %s", id)
	return Combo{}
}
