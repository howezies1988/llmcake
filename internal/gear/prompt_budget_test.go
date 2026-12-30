package gear

import (
	"os/exec"
	"strconv"
	"strings"
	"testing"
)

func TestDecisionPromptTokenBudget(t *testing.T) {
	typicalState := State{Owned: map[string]bool{}, Equipped: map[string]bool{}}
	typical := BuildDecisionPrompt("Demo Avatar", 2, typicalState, nil)
	if n := countTokens(t, typical); n > DecisionPromptTypicalBudget {
		t.Fatalf("typical prompt %d tokens > %d: %q", n, DecisionPromptTypicalBudget, typical)
	}
	if strings.Contains(typical, "redecorate:") {
		t.Fatalf("typical prompt included a redecorate hint: %q", typical)
	}
	if strings.Contains(typical, "Cowboy Hat") {
		t.Fatalf("typical prompt listed more than 3 buys: %q", typical)
	}

	owned := map[string]bool{}
	for _, it := range Catalog() {
		owned[it.ID] = true
		if len(owned) == 8 {
			break
		}
	}
	worstState := State{Owned: owned, Equipped: map[string]bool{}, ControlMode: ModeAgentLed}
	hint := &RedecorateHint{
		Theme:  "neon bakery",
		Reason: "owned items are not placed or worn",
		Items:  []string{"baseball-cap", "round-glasses", "nap-mask"},
		Prompt: "redecorate: neon bakery; baseball-cap, round-glasses, nap-mask",
	}
	worst := BuildDecisionPrompt("Demo Avatar", 99, worstState, hint)
	if n := countTokens(t, worst); n > DecisionPromptWorstBudget {
		t.Fatalf("worst prompt %d tokens > %d: %q", n, DecisionPromptWorstBudget, worst)
	}
}

func countTokens(t *testing.T, text string) int {
	t.Helper()
	cmd := exec.Command("python3", "-c", "import sys,tiktoken; print(len(tiktoken.get_encoding('cl100k_base').encode(sys.stdin.read())))")
	cmd.Stdin = strings.NewReader(text)
	out, err := cmd.Output()
	if err == nil {
		n, convErr := strconv.Atoi(strings.TrimSpace(string(out)))
		if convErr == nil {
			return n
		}
	}
	// Conservative fallback when tiktoken is absent: one token per 3 bytes.
	return (len(text) + 2) / 3
}
