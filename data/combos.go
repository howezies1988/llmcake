package data

import (
	"encoding/json"
	"fmt"
	"regexp"
	"sync"
)

var comboID = regexp.MustCompile(`^[a-z0-9]+(?:_[a-z0-9]+)*$`)

// ComboReward is the zero-asset unlock for one combo.
type ComboReward struct {
	Badge  string `json:"badge"`
	Aura   string `json:"aura"`
	FX     string `json:"fx"`
	Color  string `json:"color,omitempty"`
	Shape  string `json:"shape,omitempty"`
	Motion string `json:"motion,omitempty"`
}

// ComboGroup is one owned-count requirement inside a combo.
type ComboGroup struct {
	Any   []string `json:"any"`
	Count int      `json:"count"`
}

// ComboRequire is the equipped hat, eyewear, and hand constraint.
type ComboRequire struct {
	Hat        []string `json:"hat,omitempty"`
	Eyewear    []string `json:"eyewear,omitempty"`
	EyewearAny bool     `json:"eyewear_any,omitempty"`
	Hand       []string `json:"hand,omitempty"`
}

// Combo is one declarative row from data/combos.json.
type Combo struct {
	ID           string        `json:"id"`
	Name         string        `json:"name"`
	Kind         string        `json:"kind"`
	Items        []string      `json:"items,omitempty"`
	Count        int           `json:"count,omitempty"`
	Groups       []ComboGroup  `json:"groups,omitempty"`
	Require      *ComboRequire `json:"require,omitempty"`
	RoomAffinity string        `json:"room_affinity,omitempty"`
	Reward       ComboReward   `json:"reward"`
}

type combosDoc struct {
	Combos []Combo `json:"combos"`
}

var (
	combosOnce sync.Once
	combosList []Combo
	combosErr  error
)

func loadCombos() {
	combosOnce.Do(func() {
		if len(combosJSON) == 0 {
			combosErr = fmt.Errorf("data: combos.json is empty")
			return
		}
		var doc combosDoc
		if err := json.Unmarshal(combosJSON, &doc); err != nil {
			combosErr = fmt.Errorf("data: combos.json: %w", err)
			return
		}
		if len(doc.Combos) == 0 {
			combosErr = fmt.Errorf("data: combos.json has no combos")
			return
		}
		seen := map[string]bool{}
		out := make([]Combo, 0, len(doc.Combos))
		for _, row := range doc.Combos {
			if err := validateCombo(row); err != nil {
				combosErr = err
				return
			}
			if seen[row.ID] {
				combosErr = fmt.Errorf("data: duplicate combo id %q", row.ID)
				return
			}
			seen[row.ID] = true
			out = append(out, cloneCombo(row))
		}
		combosList = out
	})
}

func cloneCombo(row Combo) Combo {
	row.Items = append([]string(nil), row.Items...)
	if row.Require != nil {
		req := *row.Require
		req.Hat = append([]string(nil), row.Require.Hat...)
		req.Eyewear = append([]string(nil), row.Require.Eyewear...)
		req.Hand = append([]string(nil), row.Require.Hand...)
		row.Require = &req
	}
	if len(row.Groups) > 0 {
		groups := make([]ComboGroup, len(row.Groups))
		for i, g := range row.Groups {
			groups[i] = ComboGroup{Any: append([]string(nil), g.Any...), Count: g.Count}
		}
		row.Groups = groups
	}
	return row
}

func validateCombo(row Combo) error {
	if !comboID.MatchString(row.ID) || row.Name == "" {
		return fmt.Errorf("data: combo %q", row.ID)
	}
	switch row.Kind {
	case "outfit", "owned", "room":
	default:
		return fmt.Errorf("data: combo %q kind %q", row.ID, row.Kind)
	}
	if row.Reward.Badge == "" || row.Reward.Aura == "" || row.Reward.FX == "" {
		return fmt.Errorf("data: combo %q reward", row.ID)
	}
	if row.RoomAffinity != "" {
		switch row.RoomAffinity {
		case "kitchen", "bathroom", "living_room", "bedroom":
		default:
			return fmt.Errorf("data: combo %q room %q", row.ID, row.RoomAffinity)
		}
	}
	switch row.Kind {
	case "outfit":
		if row.Require == nil || len(row.Require.Hat) == 0 || len(row.Require.Hand) == 0 {
			return fmt.Errorf("data: combo %q outfit require", row.ID)
		}
		if !row.Require.EyewearAny && len(row.Require.Eyewear) == 0 {
			return fmt.Errorf("data: combo %q eyewear", row.ID)
		}
	case "owned":
		if len(row.Groups) == 0 && (len(row.Items) == 0 || row.Count < 1) {
			return fmt.Errorf("data: combo %q owned", row.ID)
		}
	case "room":
		if row.RoomAffinity == "" || len(row.Items) == 0 {
			return fmt.Errorf("data: combo %q room items", row.ID)
		}
	}
	return nil
}

// Combos returns the embedded combo catalog.
func Combos() ([]Combo, error) {
	loadCombos()
	if combosErr != nil {
		return nil, combosErr
	}
	out := make([]Combo, len(combosList))
	for i, row := range combosList {
		out[i] = cloneCombo(row)
	}
	return out, nil
}

// CombosJSON returns the embedded combo catalog bytes.
func CombosJSON() []byte { return combosJSON }
