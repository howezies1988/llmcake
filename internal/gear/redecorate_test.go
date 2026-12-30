package gear

import (
	"context"
	"strings"
	"testing"
	"time"
)

func TestRedecorateHintCadenceAndLock(t *testing.T) {
	now := time.Date(2026, 12, 30, 12, 0, 0, 0, time.UTC)
	st := State{
		Owned:       map[string]bool{"baseball-cap": true},
		Equipped:    map[string]bool{},
		ControlMode: ModeAgentLed,
	}
	always := func() float64 { return 0 }
	never := func() float64 { return 0.99 }
	hint := MaybeRedecorateHint(st, 1, now, always)
	if hint == nil || hint.Theme != "cozy winter" || len(hint.Items) == 0 {
		t.Fatalf("hint = %+v", hint)
	}
	if MaybeRedecorateHint(st, 1, now, never) != nil {
		t.Fatal("chance miss should suppress hint")
	}
	st.LookLocked = true
	if MaybeRedecorateHint(st, 1, now, always) != nil {
		t.Fatal("locked look should suppress hint")
	}
	st.LookLocked = false
	st.ControlMode = ModeHumanOverride
	if MaybeRedecorateHint(st, 1, now, always) != nil {
		t.Fatal("human override should suppress hint")
	}
}

func TestApplyRedecorateRecordsLedgerAndHonorsLock(t *testing.T) {
	home := t.TempDir()
	if _, err := ApplyForBot(context.Background(), home, DefaultBotID, "baseball-cap", false, 4); err != nil {
		t.Fatal(err)
	}
	st, ev, err := ApplyRedecorateForBot(context.Background(), home, DefaultBotID, "cozy winter", DecidedByAgent, []string{"baseball-cap"}, "", 2)
	if err != nil {
		t.Fatal(err)
	}
	if !st.Equipped["baseball-cap"] || ev.Cost != 0 || ev.DecidedBy != DecidedByAgent || ev.Kind != "redecorate" {
		t.Fatalf("redecorate state=%+v event=%+v", st.Equipped, ev)
	}
	found := false
	for _, row := range st.Purchases {
		if row.Kind == "redecorate" && row.Cost == 0 && row.DecidedBy == DecidedByAgent {
			found = true
		}
	}
	if !found {
		t.Fatalf("ledger missing redecorate: %+v", st.Purchases)
	}
	if _, err := SetLookLockForBot(context.Background(), home, DefaultBotID, true); err != nil {
		t.Fatal(err)
	}
	if _, _, err := ApplyRedecorateForBot(context.Background(), home, DefaultBotID, "arcade den", DecidedByAgent, []string{"baseball-cap"}, "", 3); err != ErrLookLocked {
		t.Fatalf("locked redecorate: %v", err)
	}
	if _, err := SetControlModeForBot(context.Background(), home, DefaultBotID, ModeHumanOverride); err != nil {
		t.Fatal(err)
	}
	if _, err := SetLookLockForBot(context.Background(), home, DefaultBotID, false); err != nil {
		t.Fatal(err)
	}
	if _, _, err := ApplyRedecorateForBot(context.Background(), home, DefaultBotID, "arcade den", DecidedByAgent, []string{"baseball-cap"}, "", 3); err != ErrHumanOverride {
		t.Fatalf("override redecorate: %v", err)
	}
}

func TestRedecorateThemeAndChanceFollowServerEnv(t *testing.T) {
	now := time.Date(2026, 12, 30, 12, 0, 0, 0, time.UTC)
	st := State{
		Owned:       map[string]bool{"baseball-cap": true},
		Equipped:    map[string]bool{},
		ControlMode: ModeAgentLed,
	}
	t.Setenv("LLMCAKE_THEME", "neon bakery")
	t.Setenv("LLMCAKE_REDECORATE_CHANCE", "1")
	hint := MaybeRedecorateHint(st, 1, now, func() float64 { return 0.99 })
	if hint == nil || hint.Theme != "neon bakery" {
		t.Fatalf("forced hint = %+v", hint)
	}
	prompt := BuildDecisionPrompt("Demo Bot", 2, st, hint)
	if prompt == "" || !containsAll(prompt, "bal 2", "hold, buy, or redecorate", "neon bakery") {
		t.Fatalf("prompt %q", prompt)
	}
	plain := BuildDecisionPrompt("Demo Bot", 2, st, nil)
	if strings.Contains(plain, "redecorate:") || strings.Contains(plain, "neon bakery") {
		t.Fatalf("hint leaked into plain prompt %q", plain)
	}
	t.Setenv("LLMCAKE_REDECORATE_CHANCE", "0")
	if MaybeRedecorateHint(st, 1, now, func() float64 { return 0 }) != nil {
		t.Fatal("chance 0 should suppress hint")
	}
}

func containsAll(text string, parts ...string) bool {
	for _, part := range parts {
		if !strings.Contains(text, part) {
			return false
		}
	}
	return true
}
