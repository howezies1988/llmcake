package gear

import (
	"fmt"
	"strings"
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
	for _, it := range Catalog() {
		if it.Price <= 0 || it.Price > balance || st.Owned[it.ID] {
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
