package gear

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"testing"
)

func TestOldGearJSONLoadsWithoutAvatar(t *testing.T) {
	home := t.TempDir()
	raw := []byte(`{"v":1,"buys":[{"id":"baseball-cap","price":2,"equipped":true}]}` + "\n")
	if err := os.WriteFile(filepath.Join(home, "gear.json"), raw, 0o600); err != nil {
		t.Fatal(err)
	}
	st, err := Load(home)
	if err != nil {
		t.Fatal(err)
	}
	if st.Avatar != nil {
		t.Fatalf("expected no saved avatar, got %+v", st.Avatar)
	}
	av := ResolveAvatar(home, st)
	if av.Style != AvatarStyle || av.EquippedItems.Hair != "baseball-cap" {
		t.Fatalf("default %+v", av)
	}
	if av.Character == "" || av.Character != DefaultCharacter(home) {
		t.Fatalf("default character %q", av.Character)
	}
}

func TestRemovedCharacterFallsBackToDefault(t *testing.T) {
	home := t.TempDir()
	st := mustLoad(t, home)
	saved := ResolveAvatar(home, st)
	saved.Character = "always-watching"
	st.Avatar = &saved
	av := ResolveAvatar(home, st)
	if av.Character != DefaultCharacter(home) {
		t.Fatalf("removed character %q", av.Character)
	}
}

func TestUnknownCharacterRejected(t *testing.T) {
	home := t.TempDir()
	av := ResolveAvatar(home, mustLoad(t, home))
	av.Character = "not-a-character"
	if _, err := ApplyAvatar(context.Background(), home, av, func() (int, error) { return 1, nil }); !errors.Is(err, ErrUnknownCharacter) {
		t.Fatalf("unknown character: %v", err)
	}
}

func TestPartialPatchKeepsOmittedAndClearsSlot(t *testing.T) {
	home := t.TempDir()
	if _, err := Apply(context.Background(), home, "baseball-cap", true, 3); err != nil {
		t.Fatal(err)
	}
	base := ResolveAvatar(home, mustLoad(t, home))
	base.Seed = "abc123"
	base.Character = "aesthetica"
	base.EquippedItems.Hair = "baseball-cap"
	if _, err := ApplyAvatar(context.Background(), home, base, func() (int, error) { return 3, nil }); err != nil {
		t.Fatal(err)
	}
	empty := ""
	saved, err := ApplyAvatarPatch(context.Background(), home, AvatarPatch{
		EquippedItems: &EquippedItemsPatch{Hair: &empty},
	}, func() (int, error) { return 3, nil })
	if err != nil {
		t.Fatal(err)
	}
	if saved.Seed != "abc123" || saved.Character != "aesthetica" {
		t.Fatalf("omitted fields changed: %+v", saved)
	}
	if saved.EquippedItems.Hair != "" {
		t.Fatalf("slot not cleared: %+v", saved.EquippedItems)
	}
}

func TestGearEquipSyncsAvatarOnlyWhenPresent(t *testing.T) {
	home := t.TempDir()
	if _, err := Apply(context.Background(), home, "baseball-cap", true, 2); err != nil {
		t.Fatal(err)
	}
	st := mustLoad(t, home)
	if st.Avatar != nil {
		t.Fatalf("avatar should stay absent: %+v", st.Avatar)
	}
	av := ResolveAvatar(home, st)
	av.Character = "ban-hammer-dude-voxel"
	if _, err := ApplyAvatar(context.Background(), home, av, func() (int, error) { return 2, nil }); err != nil {
		t.Fatal(err)
	}
	if _, err := Apply(context.Background(), home, "baseball-cap", false, 2); err != nil {
		t.Fatal(err)
	}
	st = mustLoad(t, home)
	if st.Avatar == nil || st.Avatar.EquippedItems.Hair != "" {
		t.Fatalf("equip sync %+v", st.Avatar)
	}
	if st.Avatar.Character != "ban-hammer-dude-voxel" {
		t.Fatalf("character changed: %+v", st.Avatar)
	}
}

func TestDefaultCharacterStable(t *testing.T) {
	home := t.TempDir()
	a := DefaultCharacter(home)
	b := DefaultCharacter(home)
	if a == "" || a != b || !knownCharacter(a) {
		t.Fatalf("character %q %q", a, b)
	}
}

func TestApplyAvatarRejectsUnknownUnownedRankAndColor(t *testing.T) {
	home := t.TempDir()
	if _, err := Apply(context.Background(), home, "baseball-cap", true, 2); err != nil {
		t.Fatal(err)
	}
	base := ResolveAvatar(home, mustLoad(t, home))
	base.EquippedItems.Hair = "baseball-cap"

	badSlot := base
	badSlot.EquippedItems.HeldProp = "baseball-cap"
	if _, err := ApplyAvatar(context.Background(), home, badSlot, func() (int, error) { return 2, nil }); !errors.Is(err, ErrInvalid) {
		t.Fatalf("slot mismatch: %v", err)
	}

	unknown := base
	unknown.EquippedItems.HeldProp = "not-a-real-item"
	if _, err := ApplyAvatar(context.Background(), home, unknown, func() (int, error) { return 2, nil }); !errors.Is(err, ErrUnknown) && !errors.Is(err, ErrInvalid) {
		t.Fatalf("unknown: %v", err)
	}

	unowned := base
	unowned.EquippedItems.Hair = "cowboy-hat"
	if _, err := ApplyAvatar(context.Background(), home, unowned, func() (int, error) { return 20, nil }); !errors.Is(err, ErrInvalid) {
		t.Fatalf("unowned: %v", err)
	}

	if _, err := Apply(context.Background(), home, "rainbow-cap", true, 8); err != nil {
		t.Fatal(err)
	}
	locked := ResolveAvatar(home, mustLoad(t, home))
	locked.EquippedItems.Hair = "rainbow-cap"
	_, err := ApplyAvatar(context.Background(), home, locked, func() (int, error) { return 4, nil })
	var rl *RankLockedError
	if !errors.As(err, &rl) {
		t.Fatalf("rank: %v", err)
	}

	color := base
	color.ProfileConfig.Skin = "#ffffff"
	if _, err := ApplyAvatar(context.Background(), home, color, func() (int, error) { return 5, nil }); !errors.Is(err, ErrInvalid) {
		t.Fatalf("color: %v", err)
	}
}

func TestApplyAvatarSavesOwnedLoadout(t *testing.T) {
	home := t.TempDir()
	if _, err := Apply(context.Background(), home, "baseball-cap", true, 3); err != nil {
		t.Fatal(err)
	}
	av := ResolveAvatar(home, mustLoad(t, home))
	av.Seed = "abc123"
	av.EquippedItems.Hair = "baseball-cap"
	saved, err := ApplyAvatar(context.Background(), home, av, func() (int, error) { return 3, nil })
	if err != nil {
		t.Fatal(err)
	}
	if saved.Seed != "abc123" || saved.EquippedItems.Hair != "baseball-cap" {
		t.Fatalf("%+v", saved)
	}
	st := mustLoad(t, home)
	if st.Avatar == nil || st.Avatar.Seed != "abc123" {
		t.Fatalf("reload %+v", st.Avatar)
	}
}

func TestOptionsOmitLockedAndUnowned(t *testing.T) {
	home := t.TempDir()
	if _, err := Apply(context.Background(), home, "baseball-cap", true, 2); err != nil {
		t.Fatal(err)
	}
	opt := OptionsFor(home, mustLoad(t, home), 1)
	if len(opt.Items["hair"]) != 1 || opt.Items["hair"][0] != "baseball-cap" {
		t.Fatalf("%+v", opt.Items)
	}
	if len(opt.Items["bottoms"]) != 0 {
		t.Fatalf("unowned bottoms leaked: %+v", opt.Items["bottoms"])
	}
}

func TestDefaultSeedStableAndBounded(t *testing.T) {
	home := t.TempDir()
	a := DefaultSeed(home)
	b := DefaultSeed(home)
	if a != b || !seedPattern.MatchString(a) {
		t.Fatalf("seed %q %q", a, b)
	}
}

func mustLoad(t *testing.T, home string) State {
	t.Helper()
	st, err := Load(home)
	if err != nil {
		t.Fatal(err)
	}
	return st
}
