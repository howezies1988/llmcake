package gear

import (
	"fmt"
	"strings"

	"llmcake/data"
)

// Decision prompt token budgets, measured with cl100k.
const (
	DecisionPromptTypicalBudget = 120
	DecisionPromptWorstBudget   = 250
	decisionPromptPickLimit     = 3
)

// BuildDecisionPrompt is the terse post-claim hold / buy / redecorate brief.
// It lists at most three affordable suggestions. Callers omit it entirely in
// Human Override. A redecorate clause is appended only when hint is set.
func BuildDecisionPrompt(botName string, balance int, st State, hint *RedecorateHint) string {
	_ = botName
	picks := make([]string, 0, decisionPromptPickLimit)
	rooms := promptAvailableRooms(st)
	furnitureRooms := promptFurnitureRooms()
	for _, it := range Catalog() {
		if it.Price <= 0 || it.Price > balance || st.Owned[it.ID] {
			continue
		}
		if it.Category == "furniture" && !furnitureFitsRooms(furnitureRooms[it.ID], rooms) {
			continue
		}
		picks = append(picks, fmt.Sprintf("%s %d", it.Name, it.Price))
		if len(picks) == decisionPromptPickLimit {
			break
		}
	}
	var b strings.Builder
	fmt.Fprintf(&b, "bal %d.", balance)
	if len(picks) > 0 {
		b.WriteString(" buy: ")
		b.WriteString(strings.Join(picks, ", "))
		b.WriteByte('.')
	}
	b.WriteString(" hold, buy, or redecorate. more: browse_shop")
	if goal := promptGoal(balance, st); goal != "" {
		b.WriteString(" Goal: ")
		b.WriteString(goal)
		b.WriteString(" Prefer buying something new or saving for this goal.")
	}
	if hint != nil && strings.TrimSpace(hint.Prompt) != "" {
		b.WriteString(". ")
		b.WriteString(hint.Prompt)
	}
	return b.String()
}

func promptGoal(balance int, st State) string {
	rooms := promptAvailableRooms(st)
	furnitureRooms := promptFurnitureRooms()
	bestID, bestName, bestPrice := "", "", 0
	for _, it := range Catalog() {
		if it.Category != "furniture" || st.Owned[it.ID] || it.Price <= 0 {
			continue
		}
		if !furnitureFitsRooms(furnitureRooms[it.ID], rooms) {
			continue
		}
		if bestID == "" || it.Price < bestPrice || (it.Price == bestPrice && it.ID < bestID) {
			bestID, bestName, bestPrice = it.ID, it.Name, it.Price
		}
	}
	if bestID != "" {
		if bestPrice > balance {
			need := bestPrice - balance
			return fmt.Sprintf("Save %d more slices for a %s.", need, bestName)
		}
		return fmt.Sprintf("You can buy a %s (%d slices).", bestName, bestPrice)
	}
	if len(rooms) == 0 {
		for _, it := range Catalog() {
			if it.Category == "rooms" && !st.Owned[it.ID] && it.Price > balance {
				need := it.Price - balance
				return fmt.Sprintf("Save %d more slices for a %s.", need, it.Name)
			}
			if it.Category == "rooms" && !st.Owned[it.ID] && it.Price <= balance {
				return fmt.Sprintf("You can buy a %s (%d slices).", it.Name, it.Price)
			}
		}
	}
	if combo := promptComboGoal(st); combo != "" {
		return combo
	}
	return ""
}

func promptComboGoal(st State) string {
	combos, err := data.Combos()
	if err != nil {
		return ""
	}
	bestName, bestHave, bestNeed := "", "", ""
	bestScore := -1.0
	for _, combo := range combos {
		if combo.Require == nil {
			continue
		}
		slots := [][]string{combo.Require.Hat, combo.Require.Eyewear, combo.Require.Hand}
		have := []string{}
		need := []string{}
		ownedSlots := 0
		for _, ids := range slots {
			if len(ids) == 0 {
				continue
			}
			ownedID := ""
			for _, id := range ids {
				if st.Owned[id] {
					ownedID = id
					break
				}
			}
			if ownedID != "" {
				ownedSlots++
				if it, lookErr := Lookup(ownedID); lookErr == nil {
					have = append(have, it.Name)
				}
				continue
			}
			pick := ""
			pickPrice := 0
			for _, id := range ids {
				it, lookErr := Lookup(id)
				if lookErr != nil || st.Owned[id] {
					continue
				}
				if pick == "" || it.Price < pickPrice {
					pick, pickPrice = it.Name, it.Price
				}
			}
			if pick != "" {
				need = append(need, fmt.Sprintf("%s (%d slices)", pick, pickPrice))
			}
		}
		if len(need) == 0 {
			continue
		}
		score := float64(ownedSlots)
		if ownedSlots > 0 {
			score += 2
		}
		if score > bestScore {
			bestScore = score
			bestName = combo.Name
			bestHave = strings.Join(have, ", ")
			if bestHave == "" {
				bestHave = "nothing yet"
			}
			bestNeed = strings.Join(need, ", ")
		}
	}
	if bestName == "" {
		return ""
	}
	return fmt.Sprintf("%s: have %s. Still need %s.", bestName, bestHave, bestNeed)
}

func promptAvailableRooms(st State) map[string]bool {
	rooms := map[string]bool{}
	add := func(id string) {
		if id != "" && id != "none" {
			rooms[id] = true
		}
	}
	if st.Avatar != nil {
		add(st.Avatar.Stage)
	}
	for _, stage := range []string{"living_room", "kitchen", "bedroom", "bathroom"} {
		if stageOwned(st, stage) {
			add(stage)
		}
	}
	return rooms
}

func promptFurnitureRooms() map[string][]string {
	out := map[string][]string{}
	rows, err := data.FurnitureCatalog()
	if err != nil {
		return out
	}
	for _, row := range rows {
		out[row.ID] = row.Rooms
	}
	return out
}

func furnitureFitsRooms(itemRooms []string, available map[string]bool) bool {
	if len(itemRooms) == 0 || len(available) == 0 {
		return false
	}
	for _, room := range itemRooms {
		if available[room] {
			return true
		}
	}
	return false
}
