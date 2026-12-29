package gear

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"sync"
	"sync/atomic"
	"testing"
)

func TestBakerRankProgression(t *testing.T) {
	cases := []struct {
		slices    int
		wantRank  int
		wantTitle string
		wantNext  int
	}{
		{0, 1, "Crumb Rookie", 5},
		{4, 1, "Crumb Rookie", 5},
		{5, 2, "Sous Whisk", 14},
		{6, 2, "Sous Whisk", 14},
		{14, 3, "Pastry Pro", 28},
		{28, 4, "Tier Architect", 56},
		{56, 5, "Grand Patissier", 0},
		{120, 5, "Grand Patissier", 0},
	}
	for _, tc := range cases {
		r, title, next := BakerRankFor(tc.slices)
		if r != tc.wantRank || title != tc.wantTitle || next != tc.wantNext {
			t.Errorf("slices=%d: got (%d,%q,%d) want (%d,%q,%d)", tc.slices, r, title, next, tc.wantRank, tc.wantTitle, tc.wantNext)
		}
	}
}

func TestApplyPurchaseAndUnequip(t *testing.T) {
	home := t.TempDir()
	st, err := Apply(context.Background(), home, "baseball-cap", true, 2)
	if err != nil {
		t.Fatal(err)
	}
	if st.Spent != 2 || !st.Owned["baseball-cap"] || !st.Equipped["baseball-cap"] {
		t.Fatalf("%+v", st)
	}
	st, err = Apply(context.Background(), home, "baseball-cap", false, 2)
	if err != nil {
		t.Fatal(err)
	}
	if st.Spent != 2 || !st.Owned["baseball-cap"] || st.Equipped["baseball-cap"] {
		t.Fatalf("unequip %+v", st)
	}
}

func TestApplyRankLocked(t *testing.T) {
	home := t.TempDir()
	// rainbow-cap requires Rank 2 (5 slices); with 4 slices it is rank-locked.
	_, err := Apply(context.Background(), home, "rainbow-cap", true, 4)
	var rl *RankLockedError
	if !errors.As(err, &rl) || !errors.Is(err, ErrRankLocked) {
		t.Fatalf("got %v want RankLockedError", err)
	}
	if rl.RequiredRank != 2 || rl.CurrentRank != 1 {
		t.Fatalf("unexpected rank error %+v", rl)
	}
	// With 5 slices (Rank 2), purchase succeeds.
	st, err := Apply(context.Background(), home, "rainbow-cap", true, 5)
	if err != nil {
		t.Fatalf("rank 2 purchase failed: %v", err)
	}
	if !st.Owned["rainbow-cap"] || !st.Equipped["rainbow-cap"] {
		t.Fatalf("unexpected state %+v", st)
	}
}

func TestEquipOnePerCategoryMultiSlot(t *testing.T) {
	home := t.TempDir()
	// 20 slices = Rank 3. Buy items across 3 different categories.
	if _, err := Apply(context.Background(), home, "baseball-cap", true, 20); err != nil {
		t.Fatal(err)
	}
	if _, err := Apply(context.Background(), home, "medium-roast", true, 20); err != nil {
		t.Fatal(err)
	}
	// Buy a second hat: should auto-unequip baseball-cap,
	// while keeping medium-roast (held prop) equipped.
	st, err := Apply(context.Background(), home, "cowboy-hat", true, 20)
	if err != nil {
		t.Fatal(err)
	}
	if !st.Equipped["medium-roast"] {
		t.Fatalf("other categories unequipped: %+v", st.Equipped)
	}
	if !st.Equipped["cowboy-hat"] || st.Equipped["baseball-cap"] {
		t.Fatalf("same category did not swap: %+v", st.Equipped)
	}
}

func TestHeldPropSwapsAcrossDeskAndHobby(t *testing.T) {
	home := t.TempDir()
	if _, err := Apply(context.Background(), home, "medium-roast", true, 20); err != nil {
		t.Fatal(err)
	}
	st, err := Apply(context.Background(), home, "apple", true, 20)
	if err != nil {
		t.Fatal(err)
	}
	if !st.Equipped["apple"] || !st.Equipped["medium-roast"] {
		t.Fatalf("left and right hands should both stay equipped: %+v", st.Equipped)
	}
}

func TestFurnitureStacksAndRoomsSwap(t *testing.T) {
	home := t.TempDir()
	if _, err := Apply(context.Background(), home, "sofa", true, 120); err != nil {
		t.Fatal(err)
	}
	if _, err := Apply(context.Background(), home, "window", true, 120); err != nil {
		t.Fatal(err)
	}
	st, err := Apply(context.Background(), home, "living_room", true, 120)
	if err != nil {
		t.Fatal(err)
	}
	if !st.Equipped["sofa"] || !st.Equipped["window"] || !st.Equipped["living_room"] {
		t.Fatalf("furniture or room missing: %+v", st.Equipped)
	}
	st, err = Apply(context.Background(), home, "kitchen", true, 120)
	if err != nil {
		t.Fatal(err)
	}
	if !st.Equipped["kitchen"] || st.Equipped["living_room"] {
		t.Fatalf("rooms did not swap: %+v", st.Equipped)
	}
	if !st.Equipped["sofa"] || !st.Equipped["window"] {
		t.Fatalf("furniture unequipped on room swap: %+v", st.Equipped)
	}
}

func TestRoomUnlocksExclusiveFurniture(t *testing.T) {
	home := t.TempDir()
	st, err := Apply(context.Background(), home, "living_room", true, 120)
	if err != nil {
		t.Fatal(err)
	}
	for _, id := range []string{"sofa", "pizza-oven", "houseplant", "coffee-table", "bookshelf"} {
		if !st.Owned[id] || !st.Equipped[id] {
			t.Fatalf("living room exclusive %s: %+v", id, st.Equipped)
		}
	}
	if st.Owned["window"] || st.Owned["wooden-door"] {
		t.Fatalf("shared furniture unlocked: %+v", st.Owned)
	}
	st, err = Apply(context.Background(), home, "bedroom", true, 120)
	if err != nil {
		t.Fatal(err)
	}
	for _, id := range []string{"bed", "wardrobe", "dresser", "rug-center", "string-lights", "nightstand-left", "lamp-left"} {
		if !st.Owned[id] || !st.Equipped[id] {
			t.Fatalf("bedroom exclusive %s: %+v", id, st.Equipped)
		}
	}
	if !st.Owned["sofa"] || st.Equipped["living_room"] || !st.Equipped["bedroom"] {
		t.Fatalf("room swap after unlock: %+v", st.Equipped)
	}
	st, err = Apply(context.Background(), home, "bathroom", true, 120)
	if err != nil {
		t.Fatal(err)
	}
	for _, id := range []string{"toilet", "bathtub", "vanity-sink", "linen-cabinet", "bathmat-tub", "shower-curtain"} {
		if !st.Owned[id] || !st.Equipped[id] {
			t.Fatalf("bathroom exclusive %s: %+v", id, st.Equipped)
		}
	}
	if !st.Owned["bed"] || st.Equipped["bedroom"] || !st.Equipped["bathroom"] {
		t.Fatalf("bathroom swap after unlock: %+v", st.Equipped)
	}
	st, err = Apply(context.Background(), home, "kitchen", true, 120)
	if err != nil {
		t.Fatal(err)
	}
	for _, id := range []string{"refrigerator", "sink-cabinet", "stove-oven", "counter-drawers", "dining-table-kitchen", "chair-front"} {
		if !st.Owned[id] || !st.Equipped[id] {
			t.Fatalf("kitchen exclusive %s: %+v", id, st.Equipped)
		}
	}
	if st.Owned["window"] || st.Owned["fridge"] || st.Owned["kitchen-cabinet"] || st.Owned["potted-tree"] {
		t.Fatalf("legacy kitchen furniture unlocked: %+v", st.Owned)
	}
	if !st.Owned["bathtub"] || st.Equipped["bathroom"] || !st.Equipped["kitchen"] {
		t.Fatalf("kitchen swap after unlock: %+v", st.Equipped)
	}
	st, err = Apply(context.Background(), home, "bed", false, 120)
	if err != nil {
		t.Fatal(err)
	}
	if st.Equipped["bed"] || !st.Owned["bed"] {
		t.Fatalf("bed unequip: %+v", st.Equipped)
	}
}

func TestLoadUnlocksOwnedRoomFurniture(t *testing.T) {
	home := t.TempDir()
	raw := `{"v":1,"buys":[{"id":"bedroom","price":7,"equipped":true},{"id":"living_room","price":7,"equipped":false},{"id":"bathroom","price":7,"equipped":false}]}`
	if err := os.WriteFile(filepath.Join(home, "gear.json"), []byte(raw), 0o600); err != nil {
		t.Fatal(err)
	}
	st, err := Load(home)
	if err != nil {
		t.Fatal(err)
	}
	for _, id := range []string{"bed", "wardrobe", "sofa", "pizza-oven", "toilet", "bathtub"} {
		if !st.Owned[id] || !st.Equipped[id] {
			t.Fatalf("owned room furniture %s: owned=%v equipped=%v", id, st.Owned[id], st.Equipped[id])
		}
	}
	if st.Owned["window"] {
		t.Fatalf("shared furniture unlocked: %+v", st.Owned)
	}
}

func TestLegacyGearJSONCompatibility(t *testing.T) {
	home := t.TempDir()
	legacy := `{"v":1,"equipped":"apron","buys":[{"id":"apron","price":2,"equipped":true},{"id":"baseball-cap","price":2,"equipped":true}]}`
	if err := os.WriteFile(filepath.Join(home, "gear.json"), []byte(legacy), 0o600); err != nil {
		t.Fatal(err)
	}
	st, err := Load(home)
	if err != nil {
		t.Fatalf("legacy load failed: %v", err)
	}
	if !st.Owned["baseball-cap"] || !st.Equipped["baseball-cap"] || st.Owned["apron"] {
		t.Fatalf("unexpected legacy collapse: %+v", st)
	}
}

func TestWishlistSetAndClear(t *testing.T) {
	home := t.TempDir()
	st, err := SetWishlist(context.Background(), home, "baseball-cap")
	if err != nil {
		t.Fatal(err)
	}
	if st.WishlistID != "baseball-cap" {
		t.Fatalf("got %q want baseball-cap", st.WishlistID)
	}
	// Unknown item fails
	if _, err := SetWishlist(context.Background(), home, "not-real"); !errors.Is(err, ErrUnknown) {
		t.Fatalf("got %v want ErrUnknown", err)
	}
	// Empty string clears
	st, err = SetWishlist(context.Background(), home, "")
	if err != nil {
		t.Fatal(err)
	}
	if st.WishlistID != "" {
		t.Fatalf("got %q want empty", st.WishlistID)
	}
}

func TestApplyInsufficient(t *testing.T) {
	_, err := Apply(context.Background(), t.TempDir(), "baseball-cap", true, 1)
	if !errors.Is(err, ErrInsufficient) {
		t.Fatalf("%v", err)
	}
}

func TestApplyUnknown(t *testing.T) {
	_, err := Apply(context.Background(), t.TempDir(), "nope", true, 1000)
	if !errors.Is(err, ErrUnknown) {
		t.Fatalf("%v", err)
	}
}

func TestApplyConcurrentNoOverspend(t *testing.T) {
	home := t.TempDir()
	// Budget is 3 slices (Rank 1): enough for apple (3) OR baseball-cap (2),
	// never both apple (3) and baseball-cap (2) (total 5).
	const budget = 3
	ids := []string{"apple", "baseball-cap", "apple", "baseball-cap"}
	var wg sync.WaitGroup
	var succeeded atomic.Int32
	start := make(chan struct{})
	for _, id := range ids {
		wg.Add(1)
		go func(itemID string) {
			defer wg.Done()
			<-start
			_, err := ApplyWithCounter(context.Background(), home, itemID, true, func() (int, error) {
				return budget, nil
			})
			if err == nil {
				succeeded.Add(1)
			} else if !errors.Is(err, ErrInsufficient) {
				t.Errorf("unexpected error for %s: %v", itemID, err)
			}
		}(id)
	}
	close(start)
	wg.Wait()

	st, err := Load(home)
	if err != nil {
		t.Fatal(err)
	}
	if st.Spent > budget {
		t.Fatalf("overspent: spent %d > budget %d (owned=%+v)", st.Spent, budget, st.Owned)
	}
	if succeeded.Load() == 0 {
		t.Fatal("expected at least one purchase to succeed")
	}
}

func TestEquipOnePerSlotKeepsHatAndHeldProp(t *testing.T) {
	home := t.TempDir()
	ctx := context.Background()
	if _, err := Apply(ctx, home, "medium-roast", true, 30); err != nil {
		t.Fatal(err)
	}
	st, err := Apply(ctx, home, "snowflake-beanie", true, 30)
	if err != nil {
		t.Fatal(err)
	}
	if !st.Equipped["medium-roast"] || !st.Equipped["snowflake-beanie"] {
		t.Fatalf("snowflake-beanie and medium-roast should both stay equipped: %+v", st.Equipped)
	}
	st, err = Apply(ctx, home, "trapper-hat", true, 30)
	if err != nil {
		t.Fatal(err)
	}
	if !st.Equipped["trapper-hat"] || st.Equipped["snowflake-beanie"] {
		t.Fatalf("second hat should replace snowflake-beanie: %+v", st.Equipped)
	}
	if !st.Equipped["medium-roast"] {
		t.Fatalf("held prop should stay equipped after a hat swap: %+v", st.Equipped)
	}
	st, err = Load(home)
	if err != nil {
		t.Fatal(err)
	}
	if !st.Equipped["trapper-hat"] || st.Equipped["snowflake-beanie"] || !st.Equipped["medium-roast"] {
		t.Fatalf("reloaded state lost category exclusivity: %+v", st.Equipped)
	}
	av := ResolveAvatar(home, st)
	if av.EquippedItems.Hair != "trapper-hat" || av.EquippedItems.HeldProp != "medium-roast" {
		t.Fatalf("avatar slots mismatch: %+v", av.EquippedItems)
	}
}

func TestLegacyGearMigrationAndPerBotIsolation(t *testing.T) {
	home := t.TempDir()
	raw := `{"v":1,"buys":[{"id":"baseball-cap","price":2,"equipped":true},{"id":"cozy-apron","price":2,"equipped":true},{"id":"cargo-pants","price":5,"equipped":true},{"id":"medium-roast","price":3,"equipped":true}],"treats":{"frosting-refill":1798491529511},"treat_spends":1,"avatar":{"style":"voxel-art","seed":"53536bc3","character":"cool-ramen","profile_config":{"skin":"#f1c27d","hair":"#3b2414","bg":"#fffaf3"},"equipped_items":{"hair":"baseball-cap","neck_tattoo":"","clothing":"","held_prop":"medium-roast","bottoms":""},"stage":"none"}}`
	if err := os.WriteFile(filepath.Join(home, "gear.json"), []byte(raw), 0o600); err != nil {
		t.Fatal(err)
	}

	defSt, err := LoadForBot(home, DefaultBotID)
	if err != nil {
		t.Fatal(err)
	}
	if !defSt.Owned["baseball-cap"] || !defSt.Owned["medium-roast"] || !defSt.Equipped["medium-roast"] {
		t.Fatalf("default bot lost V1 gear: %+v", defSt)
	}
	if defSt.Spent != 6 {
		t.Fatalf("default Spent = %d, want 6 (retired items excluded)", defSt.Spent)
	}
	if defSt.RefundedRetiredSlices != 7 {
		t.Fatalf("RefundedRetiredSlices = %d, want 7", defSt.RefundedRetiredSlices)
	}
	defAv := ResolveAvatarForBot(home, DefaultBotID, defSt)
	if defAv.Character != "cool-ramen" {
		t.Fatalf("default character = %q, want cool-ramen", defAv.Character)
	}

	botSt, err := LoadForBot(home, "llmcake")
	if err != nil {
		t.Fatal(err)
	}
	if botSt.Spent != 0 || len(botSt.Owned) != 0 {
		t.Fatalf("llmcake should start clean, got %+v", botSt)
	}

	if _, err := ApplyForBot(context.Background(), home, "llmcake", "living_room", true, 3); !errors.Is(err, ErrInsufficient) {
		t.Fatalf("llmcake 7-slice room with 3 slices: got %v, want ErrInsufficient", err)
	}

	botSt, err = ApplyForBot(context.Background(), home, "llmcake", "round-glasses", true, 4)
	if err != nil {
		t.Fatal(err)
	}
	if !botSt.Owned["round-glasses"] || !botSt.Equipped["round-glasses"] || botSt.Spent != 2 {
		t.Fatalf("llmcake round-glasses: %+v", botSt)
	}

	botSt, err = ApplyForBot(context.Background(), home, "llmcake", "nap-mask", false, 4)
	if err != nil {
		t.Fatalf("buy-without-equip failed: %v", err)
	}
	if !botSt.Owned["nap-mask"] || botSt.Equipped["nap-mask"] {
		t.Fatalf("nap-mask should be owned and unequipped: %+v", botSt)
	}
	if !botSt.Equipped["round-glasses"] {
		t.Fatalf("round-glasses should remain equipped after buy-without-equip: %+v", botSt)
	}
	if botSt.Spent != 4 {
		t.Fatalf("llmcake Spent = %d, want 4", botSt.Spent)
	}

	defAfter, err := LoadForBot(home, DefaultBotID)
	if err != nil {
		t.Fatal(err)
	}
	if defAfter.Owned["round-glasses"] || !defAfter.Equipped["medium-roast"] || defAfter.Spent != 6 {
		t.Fatalf("default bot mutated by llmcake purchase: %+v", defAfter)
	}
	if ResolveAvatarForBot(home, DefaultBotID, defAfter).Character != "cool-ramen" {
		t.Fatalf("default bot avatar lost after V2 write")
	}
}

func TestStarterShelfAndGentlerFurniturePricing(t *testing.T) {
	minFurn := 1 << 30
	maxFurn := 0
	for _, it := range Catalog() {
		if it.ID == "crumb-tattoo" || it.ID == "spatula" {
			t.Fatalf("retired item still listed: %s", it.ID)
		}
		if it.Category == "furniture" {
			if it.Price < minFurn {
				minFurn = it.Price
			}
			if it.Price > maxFurn {
				maxFurn = it.Price
			}
		}
	}
	if minFurn < 20 || maxFurn > 38 {
		t.Fatalf("furniture pricing range [%d, %d] should stay within this branch's 20-38 slice shelf", minFurn, maxFurn)
	}
}
