package gear

import (
	"fmt"
	"sort"

	"llmcake/data"
)

// ComboReward is the badge, aura, and fx unlocked by a combo.
type ComboReward struct {
	Badge  string `json:"badge"`
	Aura   string `json:"aura"`
	FX     string `json:"fx"`
	Color  string `json:"color,omitempty"`
	Shape  string `json:"shape,omitempty"`
	Motion string `json:"motion,omitempty"`
}

// Combo is one declarative collection, outfit, or room bonus.
type Combo struct {
	ID           string             `json:"id"`
	Name         string             `json:"name"`
	Kind         string             `json:"kind"`
	Items        []string           `json:"items,omitempty"`
	Count        int                `json:"count,omitempty"`
	Groups       []data.ComboGroup  `json:"groups,omitempty"`
	Require      *data.ComboRequire `json:"require,omitempty"`
	RoomAffinity string             `json:"room_affinity,omitempty"`
	Reward       ComboReward        `json:"reward"`
}

// ComboProgress is derived progress for one combo.
type ComboProgress struct {
	Combo
	Owned    int      `json:"owned"`
	Total    int      `json:"total"`
	Complete bool     `json:"complete"`
	Missing  []string `json:"missing"`
}

// ComboPresentation is the derived badge, aura, and fx for a baker.
type ComboPresentation struct {
	CompletedCombos []string `json:"completed_combos"`
	ActiveCombo     string   `json:"active_combo,omitempty"`
	Badge           string   `json:"badge,omitempty"`
	ActiveAura      string   `json:"active_aura,omitempty"`
	ActiveFX        string   `json:"active_fx,omitempty"`
	RoomVibe        string   `json:"room_vibe,omitempty"`
}

func init() {
	if err := validateComboCatalog(); err != nil {
		panic(err)
	}
}

func comboFromData(row data.Combo) Combo {
	return Combo{
		ID:           row.ID,
		Name:         row.Name,
		Kind:         row.Kind,
		Items:        append([]string(nil), row.Items...),
		Count:        row.Count,
		Groups:       row.Groups,
		Require:      row.Require,
		RoomAffinity: row.RoomAffinity,
		Reward: ComboReward{
			Badge:  row.Reward.Badge,
			Aura:   row.Reward.Aura,
			FX:     row.Reward.FX,
			Color:  row.Reward.Color,
			Shape:  row.Reward.Shape,
			Motion: row.Reward.Motion,
		},
	}
}

func validateComboCatalog() error {
	rows, err := Combos()
	if err != nil {
		return err
	}
	for _, combo := range rows {
		for _, id := range comboItemIDs(combo) {
			if _, err := Lookup(id); err != nil {
				return fmt.Errorf("gear: combo %q unknown item %q", combo.ID, id)
			}
		}
		if combo.RoomAffinity != "" {
			if _, err := Lookup(combo.RoomAffinity); err != nil {
				return fmt.Errorf("gear: combo %q unknown room %q", combo.ID, combo.RoomAffinity)
			}
		}
	}
	return nil
}

func comboItemIDs(combo Combo) []string {
	seen := map[string]bool{}
	var out []string
	add := func(ids []string) {
		for _, id := range ids {
			if id == "" || seen[id] {
				continue
			}
			seen[id] = true
			out = append(out, id)
		}
	}
	add(combo.Items)
	if combo.Require != nil {
		add(combo.Require.Hat)
		add(combo.Require.Eyewear)
		add(combo.Require.Hand)
	}
	for _, g := range combo.Groups {
		add(g.Any)
	}
	return out
}

// Combos returns the declarative combo catalog.
func Combos() ([]Combo, error) {
	rows, err := data.Combos()
	if err != nil {
		return nil, err
	}
	out := make([]Combo, len(rows))
	for i, row := range rows {
		out[i] = comboFromData(row)
	}
	return out, nil
}

func idSet(ids []string) map[string]bool {
	out := map[string]bool{}
	for _, id := range ids {
		id = data.CanonicalGearID(id)
		if id != "" {
			out[id] = true
		}
	}
	return out
}

func countOwned(ids []string, have map[string]bool) (int, []string) {
	owned := 0
	missing := make([]string, 0)
	for _, id := range ids {
		if have[id] {
			owned++
			continue
		}
		missing = append(missing, id)
	}
	return owned, missing
}

func outfitComplete(combo Combo, equipped map[string]bool) bool {
	if combo.Require == nil {
		return false
	}
	hat := false
	for _, id := range combo.Require.Hat {
		if equipped[id] {
			hat = true
			break
		}
	}
	eye := combo.Require.EyewearAny
	if !eye {
		for _, id := range combo.Require.Eyewear {
			if equipped[id] {
				eye = true
				break
			}
		}
	} else {
		eye = false
		for id := range equipped {
			if SlotForItem(id) == "eyewear" {
				eye = true
				break
			}
		}
	}
	hand := false
	for _, id := range combo.Require.Hand {
		if equipped[id] {
			hand = true
			break
		}
	}
	return hat && eye && hand
}

func ownedComplete(combo Combo, have map[string]bool) bool {
	if len(combo.Groups) > 0 {
		for _, g := range combo.Groups {
			n := 0
			for _, id := range g.Any {
				if have[id] {
					n++
				}
			}
			if n < g.Count {
				return false
			}
		}
		return true
	}
	n, _ := countOwned(combo.Items, have)
	need := combo.Count
	if need < 1 {
		need = len(combo.Items)
	}
	return n >= need && need > 0
}

func roomComplete(combo Combo, equipped map[string]bool, room string) bool {
	if room == "" || room != combo.RoomAffinity {
		return false
	}
	for _, id := range combo.Items {
		if equipped[id] {
			return true
		}
	}
	return false
}

// ComboDone reports whether combo is currently satisfied.
func ComboDone(combo Combo, ownedIDs, equippedIDs []string, room string) bool {
	switch combo.Kind {
	case "outfit":
		return outfitComplete(combo, idSet(equippedIDs))
	case "owned":
		return ownedComplete(combo, idSet(ownedIDs))
	case "room":
		return roomComplete(combo, idSet(equippedIDs), room)
	default:
		return false
	}
}

// CompletedCombos returns combos satisfied by the current owned, equipped, and room state.
func CompletedCombos(ownedIDs, equippedIDs []string, room string) []Combo {
	rows, err := Combos()
	if err != nil {
		return nil
	}
	out := make([]Combo, 0)
	for _, combo := range rows {
		if ComboDone(combo, ownedIDs, equippedIDs, room) {
			out = append(out, combo)
		}
	}
	return out
}

// ProgressCombos reports owned or equipped progress for every combo.
func ProgressCombos(ownedIDs, equippedIDs []string, room string) []ComboProgress {
	have := idSet(ownedIDs)
	worn := idSet(equippedIDs)
	rows, err := Combos()
	if err != nil {
		return nil
	}
	out := make([]ComboProgress, 0, len(rows))
	for _, combo := range rows {
		prog := ComboProgress{Combo: combo}
		switch combo.Kind {
		case "outfit":
			need := []string{}
			if combo.Require != nil {
				need = append(need, firstMissing(combo.Require.Hat, worn)...)
				if !combo.Require.EyewearAny {
					need = append(need, firstMissing(combo.Require.Eyewear, worn)...)
				} else if !hasSlot(worn, "eyewear") {
					need = append(need, combo.Require.Eyewear...)
				}
				need = append(need, firstMissing(combo.Require.Hand, worn)...)
			}
			prog.Total = 3
			prog.Owned = 3 - min(3, countGroupsMissing(combo, worn))
			prog.Missing = unique(need)
			prog.Complete = outfitComplete(combo, worn)
		case "owned":
			if len(combo.Groups) > 0 {
				owned := 0
				missing := []string{}
				for _, g := range combo.Groups {
					n, miss := countOwned(g.Any, have)
					if n >= g.Count {
						owned++
					} else {
						missing = append(missing, miss...)
					}
				}
				prog.Owned = owned
				prog.Total = len(combo.Groups)
				prog.Missing = unique(missing)
				prog.Complete = owned == len(combo.Groups)
			} else {
				n, missing := countOwned(combo.Items, have)
				need := combo.Count
				if need < 1 {
					need = len(combo.Items)
				}
				prog.Owned = n
				prog.Total = need
				prog.Missing = missing
				prog.Complete = n >= need
			}
		case "room":
			_, missing := countOwned(combo.Items, have)
			prog.Complete = roomComplete(combo, worn, room)
			prog.Owned = 0
			if prog.Complete {
				prog.Owned = 1
			}
			prog.Total = 1
			prog.Missing = missing
		}
		out = append(out, prog)
	}
	return out
}

func firstMissing(ids []string, have map[string]bool) []string {
	for _, id := range ids {
		if have[id] {
			return nil
		}
	}
	return append([]string(nil), ids...)
}

func hasSlot(equipped map[string]bool, slot string) bool {
	for id := range equipped {
		if SlotForItem(id) == slot {
			return true
		}
	}
	return false
}

func countGroupsMissing(combo Combo, worn map[string]bool) int {
	miss := 0
	if combo.Require == nil {
		return 3
	}
	if len(firstMissing(combo.Require.Hat, worn)) > 0 {
		miss++
	}
	if combo.Require.EyewearAny {
		if !hasSlot(worn, "eyewear") {
			miss++
		}
	} else if len(firstMissing(combo.Require.Eyewear, worn)) > 0 {
		miss++
	}
	if len(firstMissing(combo.Require.Hand, worn)) > 0 {
		miss++
	}
	return miss
}

func unique(ids []string) []string {
	seen := map[string]bool{}
	out := make([]string, 0, len(ids))
	for _, id := range ids {
		if seen[id] {
			continue
		}
		seen[id] = true
		out = append(out, id)
	}
	return out
}

func roomVibeLabel(room string) string {
	switch room {
	case "kitchen":
		return "Kitchen vibe +"
	case "bathroom":
		return "Bathroom vibe +"
	case "living_room":
		return "Living room vibe +"
	case "bedroom":
		return "Bedroom vibe +"
	default:
		return ""
	}
}

// PresentCombos derives completed combos and the active badge/aura/fx.
func PresentCombos(ownedIDs, equippedIDs []string, room, selectedID string, auraOn bool) ComboPresentation {
	completed := CompletedCombos(ownedIDs, equippedIDs, room)
	ids := make([]string, 0, len(completed))
	byID := map[string]Combo{}
	for _, combo := range completed {
		ids = append(ids, combo.ID)
		byID[combo.ID] = combo
	}
	out := ComboPresentation{CompletedCombos: ids}
	if len(completed) == 0 {
		return out
	}
	active, ok := byID[selectedID]
	if !ok {
		active = completed[0]
	}
	out.ActiveCombo = active.ID
	out.Badge = active.Reward.Badge
	if auraOn {
		out.ActiveAura = active.Reward.Aura
		out.ActiveFX = active.Reward.FX
	}
	if room != "" && active.RoomAffinity == room {
		out.RoomVibe = roomVibeLabel(room)
	}
	return out
}

// OwnedIDs lists owned catalog ids from state.
func OwnedIDs(st State) []string {
	out := make([]string, 0, len(st.Owned))
	for id, ok := range st.Owned {
		if ok {
			out = append(out, id)
		}
	}
	sort.Strings(out)
	return out
}

// EquippedIDs lists equipped catalog ids from state.
func EquippedIDs(st State) []string {
	out := make([]string, 0, len(st.Equipped))
	for id, ok := range st.Equipped {
		if ok {
			out = append(out, id)
		}
	}
	sort.Strings(out)
	return out
}

// CompletedSets keeps the owned-combo subset for older callers.
func CompletedSets(ownedIDs []string) []Combo {
	return CompletedCombos(ownedIDs, nil, "")
}
