package gear

import (
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"testing"
)

func TestLegacyPurchasesMigrateToHumanAndAgentLed(t *testing.T) {
	home := t.TempDir()
	legacy := []byte(`{"v":1,"buys":[{"id":"baseball-cap","price":2,"equipped":false}]}` + "\n")
	if err := os.WriteFile(filepath.Join(home, "gear.json"), legacy, 0o600); err != nil {
		t.Fatal(err)
	}
	st, err := Load(home)
	if err != nil {
		t.Fatal(err)
	}
	if st.ControlMode != ModeAgentLed {
		t.Fatalf("mode = %q, want %s", st.ControlMode, ModeAgentLed)
	}
	if len(st.Purchases) != 1 || st.Purchases[0].DecidedBy != DecidedByHuman || st.Purchases[0].ItemID != "baseball-cap" {
		t.Fatalf("purchases = %+v", st.Purchases)
	}
	raw, err := os.ReadFile(filepath.Join(home, "gear.json"))
	if err != nil {
		t.Fatal(err)
	}
	var doc fileDoc
	if err := json.Unmarshal(raw, &doc); err != nil {
		t.Fatal(err)
	}
	b := doc.Bots[DefaultBotID]
	if b == nil || b.ControlMode != ModeAgentLed {
		t.Fatalf("persisted mode: %+v", b)
	}
	if len(b.Buys) == 0 || b.Buys[0].DecidedBy != DecidedByHuman {
		t.Fatalf("persisted buys: %+v", b)
	}
}

func TestHumanPurchaseRequiresOverrideAndAgentPurchaseRequiresAgentLed(t *testing.T) {
	home := t.TempDir()
	_, err := ApplyDecisionForBot(context.Background(), home, DefaultBotID, "baseball-cap", false, DecidedByHuman, func() (int, error) { return 4, nil }, nil)
	if err != ErrAgentLed {
		t.Fatalf("human buy in agent_led: %v", err)
	}
	if _, err := SetControlModeForBot(context.Background(), home, DefaultBotID, ModeHumanOverride); err != nil {
		t.Fatal(err)
	}
	st, err := ApplyDecisionForBot(context.Background(), home, DefaultBotID, "baseball-cap", false, DecidedByHuman, func() (int, error) { return 4, nil }, nil)
	if err != nil {
		t.Fatal(err)
	}
	if len(st.Purchases) != 1 || st.Purchases[0].DecidedBy != DecidedByHuman {
		t.Fatalf("human purchase: %+v", st.Purchases)
	}
	if _, err := SetControlModeForBot(context.Background(), home, DefaultBotID, ModeAgentLed); err != nil {
		t.Fatal(err)
	}
	_, err = ApplyDecisionForBot(context.Background(), home, DefaultBotID, "round-glasses", false, DecidedByAgent, func() (int, error) { return 8, nil }, nil)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := SetControlModeForBot(context.Background(), home, DefaultBotID, ModeHumanOverride); err != nil {
		t.Fatal(err)
	}
	_, err = ApplyDecisionForBot(context.Background(), home, DefaultBotID, "nap-mask", false, DecidedByAgent, func() (int, error) { return 12, nil }, nil)
	if err != ErrHumanOverride {
		t.Fatalf("agent buy in human_override: %v", err)
	}
}

func TestAskBeforeBuyingMode(t *testing.T) {
	home := t.TempDir()
	if NormalizeMode(ModeAskBeforeBuying) != ModeAskBeforeBuying {
		t.Fatalf("NormalizeMode(ask_before_buying) = %q", NormalizeMode(ModeAskBeforeBuying))
	}
	if _, err := SetControlModeForBot(context.Background(), home, DefaultBotID, ModeAskBeforeBuying); err != nil {
		t.Fatal(err)
	}
	if _, err := ApplyDecisionForBot(context.Background(), home, DefaultBotID, "baseball-cap", false, DecidedByAgent, func() (int, error) { return 4, nil }, nil); err != ErrAskBeforeBuying {
		t.Fatalf("agent buy in ask_before_buying: got %v, want ErrAskBeforeBuying", err)
	}
	st, err := ApplyDecisionForBot(context.Background(), home, DefaultBotID, "baseball-cap", false, DecidedByHuman, func() (int, error) { return 4, nil }, nil)
	if err != nil {
		t.Fatalf("human confirm in ask_before_buying: %v", err)
	}
	if len(st.Purchases) != 1 || st.Purchases[0].DecidedBy != DecidedByHuman {
		t.Fatalf("unexpected purchase: %+v", st.Purchases)
	}
}
