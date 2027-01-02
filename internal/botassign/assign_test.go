package botassign

import (
	"strings"
	"testing"

	"llmcake/internal/botident"
	"llmcake/internal/catalog"
)

func TestNamesFromCatalog(t *testing.T) {
	cat := &catalog.Catalog{Cakes: []catalog.Cake{{Name: "Tiramisu"}, {Name: "Red velvet cake"}, {Name: ""}}}
	got := Names(cat)
	if len(got) != 2 || got[0] != "Tiramisu" || got[1] != "Red velvet cake" {
		t.Fatalf("names %v", got)
	}
	if Names(nil) != nil {
		t.Fatal("nil catalog")
	}
}

func TestResolveKeepsUniqueAndRemapsGeneric(t *testing.T) {
	home := t.TempDir()
	cakes := []string{"Red velvet cake", "Tiramisu", "Better than sex cake"}
	unique := botident.Identity{ID: "releaseflow-engineering", Name: "ReleaseFlow Engineering"}
	got, err := Resolve(home, unique, cakes, nil, true)
	if err != nil {
		t.Fatal(err)
	}
	if got != unique {
		t.Fatalf("unique remapped: %+v", got)
	}

	empty, err := Resolve(home, botident.Identity{}, cakes, nil, false)
	if err != nil {
		t.Fatal(err)
	}
	if !empty.Empty() {
		t.Fatalf("empty HTTP assigned %+v", empty)
	}

	first, err := Resolve(home, botident.Identity{ID: "grok", Name: "Grok"}, cakes, nil, false)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.HasPrefix(first.ID, "grok-") || first.ID == "grok" || first.Name == "Grok" {
		t.Fatalf("generic grok not remapped: %+v", first)
	}
	if strings.Contains(strings.ToLower(first.Name), "sex") {
		t.Fatalf("blocked cake used: %+v", first)
	}
	second, err := Resolve(home, botident.Identity{ID: "grok", Name: "Grok"}, cakes, nil, false)
	if err != nil {
		t.Fatal(err)
	}
	if first != second {
		t.Fatalf("assignment not stable: %+v vs %+v", first, second)
	}

	baker, err := Resolve(home, botident.Identity{}, cakes, nil, true)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.HasPrefix(baker.ID, "baker-") || baker.Name == "" {
		t.Fatalf("empty baker %+v", baker)
	}
	again, err := Resolve(home, botident.Identity{ID: "default", Name: "Primary Baker"}, cakes, nil, true)
	if err != nil {
		t.Fatal(err)
	}
	if again != baker {
		t.Fatalf("default baker not reused: %+v vs %+v", again, baker)
	}
}

func TestGenerateSkipsTakenIDs(t *testing.T) {
	home := t.TempDir()
	cakes := []string{"Tiramisu"}
	first, err := Resolve(home, botident.Identity{ID: "cursor", Name: "Cursor"}, cakes, nil, false)
	if err != nil {
		t.Fatal(err)
	}
	otherHome := t.TempDir()
	second, err := Resolve(otherHome, botident.Identity{ID: "cursor", Name: "Cursor"}, cakes, []string{first.ID}, false)
	if err != nil {
		t.Fatal(err)
	}
	if second.ID == first.ID {
		t.Fatalf("collided on taken id %s", first.ID)
	}
	if !strings.HasPrefix(second.ID, "cursor-") {
		t.Fatalf("second %+v", second)
	}
}
