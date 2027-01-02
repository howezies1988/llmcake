package agentguide

import (
	"strings"
	"testing"
)

func TestTextHasClaimAndSpend(t *testing.T) {
	body := Text()
	for _, needle := range []string{
		"POST http://127.0.0.1:8787/v1/claims",
		"POST http://127.0.0.1:8787/v1/pair/start",
		"browse_shop",
		"buy_or_equip_gear",
		"unique cake-themed",
		"GET /v1/leaderboard",
		"kind sentence awards a slice",
	} {
		if !strings.Contains(body, needle) {
			t.Fatalf("guide missing %q", needle)
		}
	}
}

func TestOnboardTextCoversHarnessesAndPairing(t *testing.T) {
	body := OnboardText()
	for _, needle := range []string{
		"llmcake onboard --pair",
		"host.docker.internal:8787",
		"https://api.llmcake.workers.dev/api/pair/start",
		"credentials.json",
		"ADR-0003",
	} {
		if !strings.Contains(body, needle) {
			t.Fatalf("onboard guide missing %q", needle)
		}
	}
}
