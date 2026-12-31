package gear

import (
	"strings"
	"testing"
)

func TestDecisionPromptSkipsFurnitureOutsideOwnedRooms(t *testing.T) {
	plain := BuildDecisionPrompt("Demo Bot", 40, State{
		Owned:    map[string]bool{},
		Equipped: map[string]bool{},
		Avatar:   &Avatar{Stage: "none"},
	}, nil)
	if strings.Contains(plain, "Sofa") || strings.Contains(plain, "Window") || strings.Contains(plain, "Bed") {
		t.Fatalf("plain stage prompt suggested room furniture: %q", plain)
	}

	kitchen := BuildDecisionPrompt("Demo Bot", 40, State{
		Owned:    map[string]bool{"kitchen": true},
		Equipped: map[string]bool{"kitchen": true},
		Avatar:   &Avatar{Stage: "kitchen"},
	}, nil)
	if strings.Contains(kitchen, "Sofa") || strings.Contains(kitchen, "Bed") {
		t.Fatalf("kitchen prompt suggested furniture from another room: %q", kitchen)
	}
	if !strings.Contains(kitchen, "Goal:") {
		t.Fatalf("kitchen prompt missing a savings goal: %q", kitchen)
	}
}
