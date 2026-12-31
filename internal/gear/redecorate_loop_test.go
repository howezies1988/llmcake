package gear

import (
	"testing"
	"time"
)

func TestRedecorateHintIgnoresSameSlotSwapLeftovers(t *testing.T) {
	now := time.Date(2026, 12, 30, 12, 0, 0, 0, time.UTC)
	st := State{
		Owned: map[string]bool{
			"baseball-cap": true,
			"cowboy-hat":   true,
			"almond-milk":  true,
			"banana-milk":  true,
		},
		Equipped: map[string]bool{
			"cowboy-hat":  true,
			"banana-milk": true,
		},
		ControlMode: ModeAgentLed,
	}
	if hint := MaybeRedecorateHint(st, 1, now, func() float64 { return 0 }); hint != nil {
		t.Fatalf("swap leftovers should not trigger a redecorate hint: %+v", hint)
	}
}
