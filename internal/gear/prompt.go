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
	if hint != nil && strings.TrimSpace(hint.Prompt) != "" {
		b.WriteString(". ")
		b.WriteString(hint.Prompt)
	}
	return b.String()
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
