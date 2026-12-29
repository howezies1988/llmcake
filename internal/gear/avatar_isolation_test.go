package gear

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
)

func regPtr(s string) *string { return &s }
func regSlices() (int, error) { return 1000, nil }

func regLoad(t *testing.T, home, bot string) State {
	t.Helper()
	st, err := LoadForBot(home, bot)
	if err != nil {
		t.Fatal(err)
	}
	return st
}

func TestOtherBotGearAndAvatarChangesPreserveCharacterAndStage(t *testing.T) {
	home := t.TempDir()
	ctx := context.Background()
	chars := CharacterIDs()
	if len(chars) < 2 {
		t.Fatal("need at least two characters")
	}
	a, b := "bot-a", "bot-b"
	gearAction := func(bot, id string, equip bool) {
		t.Helper()
		if _, err := ApplyForBot(ctx, home, bot, id, equip, 1000); err != nil {
			t.Fatalf("%s %s equip=%v: %v", bot, id, equip, err)
		}
	}
	patch := func(bot string, p AvatarPatch) {
		t.Helper()
		if _, err := ApplyAvatarPatchForBot(ctx, home, bot, p, regSlices); err != nil {
			t.Fatalf("patch %s: %v", bot, err)
		}
	}
	gearAction(a, "living_room", true)
	patch(a, AvatarPatch{Character: regPtr(chars[0]), Stage: regPtr("living_room")})
	before := *regLoad(t, home, a).Avatar

	steps := []struct {
		name string
		run  func()
	}{
		{"purchase", func() { gearAction(b, "baseball-cap", false) }},
		{"equip", func() { gearAction(b, "baseball-cap", true) }},
		{"unequip", func() { gearAction(b, "baseball-cap", false) }},
		{"buy room", func() { gearAction(b, "kitchen", true) }},
		{"avatar patch", func() { patch(b, AvatarPatch{Character: regPtr(chars[1])}) }},
		{"room patch", func() { patch(b, AvatarPatch{Stage: regPtr("none")}) }},
	}
	for _, step := range steps {
		step.run()
		st := regLoad(t, home, a)
		av := ResolveAvatarForBot(home, a, st)
		if av.Character != chars[0] || av.Stage != "living_room" {
			t.Fatalf("%s changed bot A: %+v", step.name, av)
		}
		if st.Avatar == nil || *st.Avatar != before {
			t.Fatalf("%s changed bot A's saved avatar: before=%+v after=%+v", step.name, before, st.Avatar)
		}
	}
	other := ResolveAvatarForBot(home, b, regLoad(t, home, b))
	if other.Character != chars[1] || other.Stage != "none" {
		t.Fatalf("bot B did not get its own changes: %+v", other)
	}
}

func TestSavedAvatarWithInvalidPartKeepsCharacter(t *testing.T) {
	cases := []struct {
		name   string
		mutate func(*Avatar)
		check  func(Avatar) bool
	}{
		{"unknown item", func(av *Avatar) { av.EquippedItems.HeldProp = "not-a-real-item" }, func(av Avatar) bool { return av.EquippedItems.HeldProp == "" }},
		{"wrong slot", func(av *Avatar) { av.EquippedItems.Clothing = "baseball-cap" }, func(av Avatar) bool { return av.EquippedItems.Clothing == "" }},
		{"invalid color", func(av *Avatar) { av.ProfileConfig.BG = "#000000" }, func(av Avatar) bool { return av.ProfileConfig.BG == defaultProfile().BG }},
		{"invalid seed", func(av *Avatar) { av.Seed = "NOT VALID!" }, func(av Avatar) bool { return seedPattern.MatchString(av.Seed) }},
		{"invalid style", func(av *Avatar) { av.Style = "retired-style" }, func(av Avatar) bool { return av.Style == AvatarStyle }},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			home := t.TempDir()
			ctx := context.Background()
			bot := "bot-a"
			for _, id := range []string{"baseball-cap", "living_room"} {
				if _, err := ApplyForBot(ctx, home, bot, id, true, 1000); err != nil {
					t.Fatal(err)
				}
			}
			chosen := ""
			for _, id := range CharacterIDs() {
				if id != DefaultCharacterForBot(home, bot) {
					chosen = id
					break
				}
			}
			if chosen == "" {
				t.Fatal("need a non-default character")
			}
			skin := avatarPalette.Skin[1]
			av, err := ApplyAvatarPatchForBot(ctx, home, bot, AvatarPatch{
				Character:     &chosen,
				ProfileConfig: &ProfilePatch{Skin: &skin},
			}, regSlices)
			if err != nil {
				t.Fatal(err)
			}
			tc.mutate(&av)
			path := filepath.Join(home, "gear.json")
			raw, err := os.ReadFile(path)
			if err != nil {
				t.Fatal(err)
			}
			var doc fileDoc
			if err := json.Unmarshal(raw, &doc); err != nil {
				t.Fatal(err)
			}
			doc.Bots[bot].Avatar = &av
			raw, err = json.Marshal(doc)
			if err != nil {
				t.Fatal(err)
			}
			if err := os.WriteFile(path, raw, 0o600); err != nil {
				t.Fatal(err)
			}
			st := regLoad(t, home, bot)
			if st.Avatar == nil {
				t.Fatal("partially invalid avatar was discarded")
			}
			got := *st.Avatar
			if got.Character != chosen || got.Stage != "living_room" || got.ProfileConfig.Skin != skin || got.EquippedItems.Hair != "baseball-cap" {
				t.Fatalf("valid fields lost: %+v", got)
			}
			if !tc.check(got) {
				t.Fatalf("invalid part not repaired: %+v", got)
			}
			if err := ValidateAvatar(got, st, 1000); err != nil {
				t.Fatalf("recovered avatar invalid: %v", err)
			}
			saved, err := ApplyAvatarPatchForBot(ctx, home, bot, AvatarPatch{Seed: regPtr("abc123")}, regSlices)
			if err != nil {
				t.Fatal(err)
			}
			if saved.Character != chosen {
				t.Fatalf("later patch lost character: %+v", saved)
			}
		})
	}
}

func TestConcurrentAvatarPatchesDoNotClobber(t *testing.T) {
	home := t.TempDir()
	ctx := context.Background()
	chars := CharacterIDs()
	if len(chars) < 3 {
		t.Fatal("need at least three characters")
	}
	bots := []string{DefaultBotID, "bot-a", "bot-b"}
	for i, bot := range bots {
		if _, err := ApplyAvatarPatchForBot(ctx, home, bot, AvatarPatch{Character: regPtr(chars[i])}, regSlices); err != nil {
			t.Fatal(err)
		}
	}

	var wg sync.WaitGroup
	start := make(chan struct{})
	errs := make(chan error, len(bots)*3)
	for i, bot := range bots {
		skin := avatarPalette.Skin[i+1]
		patches := []AvatarPatch{
			{Seed: regPtr(fmt.Sprintf("seed%d", i))},
			{ProfileConfig: &ProfilePatch{Skin: &skin}},
			{Character: regPtr(chars[i])},
		}
		for _, p := range patches {
			wg.Add(1)
			go func(bot string, p AvatarPatch) {
				defer wg.Done()
				<-start
				var err error
				for attempt := 0; attempt < 10; attempt++ {
					_, err = ApplyAvatarPatchForBot(ctx, home, bot, p, regSlices)
					if !errors.Is(err, ErrBusy) {
						break
					}
				}
				if err != nil {
					errs <- fmt.Errorf("%s: %w", bot, err)
				}
			}(bot, p)
		}
	}
	close(start)
	wg.Wait()
	close(errs)
	for err := range errs {
		t.Fatal(err)
	}
	for i, bot := range bots {
		av := ResolveAvatarForBot(home, bot, regLoad(t, home, bot))
		if av.Character != chars[i] || av.Seed != fmt.Sprintf("seed%d", i) || av.ProfileConfig.Skin != avatarPalette.Skin[i+1] {
			t.Errorf("%s lost a concurrent update: %+v", bot, av)
		}
	}
}

func TestRenamedGearMatchesCatalogAndManifest(t *testing.T) {
	want := map[string]string{
		"snowflake-beanie":     "Snowflake Beanie",
		"cowboy-hat":           "Cowboy Hat",
		"rainbow-cap":          "Rainbow Cap",
		"candy-stripe-top-hat": "Candy Stripe Top Hat",
		"elf-hat":              "Elf Hat",
		"heart-frames":         "Heart Frames",
		"rainbow-pom-beanie":   "Rainbow Pom Beanie",
	}
	raw, err := os.ReadFile(filepath.Join("..", "..", "data", "gear", "manifest.json"))
	if err != nil {
		t.Fatal(err)
	}
	var manifest struct {
		Items []struct {
			SKU   string `json:"sku"`
			Label string `json:"label"`
			Blurb string `json:"blurb"`
		} `json:"items"`
	}
	if err := json.Unmarshal(raw, &manifest); err != nil {
		t.Fatal(err)
	}
	found := 0
	for _, row := range manifest.Items {
		name, ok := want[row.SKU]
		if !ok {
			continue
		}
		found++
		it, err := Lookup(row.SKU)
		if err != nil {
			t.Fatal(err)
		}
		if row.Label != name || it.Name != name || row.Blurb == "" || row.Blurb != it.Blurb {
			t.Errorf("%s: manifest (%q, %q), catalog (%q, %q), want name %q", row.SKU, row.Label, row.Blurb, it.Name, it.Blurb, name)
		}
	}
	if found != len(want) {
		t.Fatalf("found %d renamed items, want %d", found, len(want))
	}
	seen := map[string]string{}
	for _, it := range Catalog() {
		key := strings.ToLower(it.Name)
		if prev, ok := seen[key]; ok {
			t.Errorf("duplicate name %q: %s and %s", it.Name, prev, it.ID)
		}
		seen[key] = it.ID
	}
}
