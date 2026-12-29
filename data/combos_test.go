package data

import "testing"

func TestCombosEmbedded(t *testing.T) {
	rows, err := Combos()
	if err != nil {
		t.Fatal(err)
	}
	if len(rows) != 45 {
		t.Fatalf("count %d", len(rows))
	}
	kinds := map[string]int{}
	for _, row := range rows {
		kinds[row.Kind]++
		if row.Reward.Badge == "" || row.Reward.Color == "" {
			t.Fatalf("%s reward %+v", row.ID, row.Reward)
		}
	}
	if kinds["outfit"] != 18 || kinds["owned"] != 23 || kinds["room"] != 4 {
		t.Fatalf("kinds %+v", kinds)
	}
	if len(CombosJSON()) == 0 {
		t.Fatal("empty combos.json")
	}
}
