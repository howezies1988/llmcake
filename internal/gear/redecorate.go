package gear

import (
	"context"
	"fmt"
	"math/rand"
	"os"
	"strconv"
	"strings"
	"time"

	"llmcake/data"
)

// Redecorate cadence. Hint only when a reason applies and the random draw hits.
const (
	RedecorateClaimInterval = 5
	RedecorateDayInterval   = 7
	RedecorateChance        = 0.35
)

// RedecorateRand returns a value in [0,1). Tests replace this.
var RedecorateRand = rand.Float64

// ErrLookLocked means the operator locked the room and look.
var ErrLookLocked = fmt.Errorf("gear: look locked")

// LookEvent is a zero-cost redecorate recorded on the ledger.
type LookEvent struct {
	ID        string   `json:"id"`
	Kind      string   `json:"kind"`
	Theme     string   `json:"theme"`
	Summary   string   `json:"summary"`
	Items     []string `json:"items"`
	Cost      int      `json:"cost"`
	DecidedBy string   `json:"decided_by"`
	Ts        int64    `json:"ts"`
}

// RedecorateHint is the optional post-claim suggestion.
type RedecorateHint struct {
	Theme  string   `json:"theme"`
	Reason string   `json:"reason"`
	Items  []string `json:"items"`
	Prompt string   `json:"prompt"`
}

func seasonTheme(now time.Time) string {
	if theme := strings.TrimSpace(os.Getenv("LLMCAKE_THEME")); theme != "" {
		return theme
	}
	switch now.Month() {
	case time.December, time.January, time.February:
		return "cozy winter"
	case time.March, time.April, time.May:
		return "spring bakery"
	case time.June, time.July, time.August:
		return "arcade den"
	default:
		return "harvest kitchen"
	}
}

func redecorateChance() float64 {
	if raw := strings.TrimSpace(os.Getenv("LLMCAKE_REDECORATE_CHANCE")); raw != "" {
		if v, err := strconv.ParseFloat(raw, 64); err == nil && v >= 0 && v <= 1 {
			return v
		}
	}
	return RedecorateChance
}

func wearableSlot(id string) string {
	if gear, ok := data.GearLookup(id); ok {
		switch gear.Slot {
		case "head", "hair", "headwear":
			return "head"
		case "eyewear", "eyes":
			return "eyewear"
		case "hand", "hand_left", "neck", "feet":
			return gear.Slot
		}
	}
	if it, err := Lookup(id); err == nil {
		switch it.Category {
		case "hobbies":
			return "hand_left"
		case "desk_objects":
			return "hand"
		}
	}
	return ""
}

func slotFilled(st State, slot string) bool {
	if slot == "" {
		return false
	}
	for id, equipped := range st.Equipped {
		if equipped && wearableSlot(id) == slot {
			return true
		}
	}
	return false
}

func ownedIdleItems(st State) []string {
	out := make([]string, 0)
	for id, owned := range st.Owned {
		if !owned || st.Equipped[id] {
			continue
		}
		if slotFilled(st, wearableSlot(id)) {
			continue
		}
		out = append(out, id)
	}
	return out
}

// MaybeRedecorateHint returns a hint only in Agent-Led mode, when the look is
// unlocked, a reason applies, and the injected RNG falls under RedecorateChance.
func MaybeRedecorateHint(st State, claimCount int, now time.Time, rng func() float64) *RedecorateHint {
	if NormalizeMode(st.ControlMode) != ModeAgentLed || st.LookLocked {
		return nil
	}
	idle := ownedIdleItems(st)
	reason := ""
	switch {
	case len(idle) > 0:
		reason = "owned items are not placed or worn"
	case st.LastLookClaimCount > 0 && claimCount-st.LastLookClaimCount >= RedecorateClaimInterval:
		reason = "no look or room change for several claims"
	case st.LastLookUnixMs > 0 && now.Sub(time.UnixMilli(st.LastLookUnixMs)) >= RedecorateDayInterval*24*time.Hour:
		reason = "no look or room change for several days"
	case st.LastLookTheme != "" && st.LastLookTheme != seasonTheme(now):
		reason = "a new season theme is available"
	}
	if reason == "" {
		return nil
	}
	if rng == nil {
		rng = RedecorateRand
	}
	if rng() >= redecorateChance() {
		return nil
	}
	theme := seasonTheme(now)
	items := idle
	if len(items) == 0 {
		return nil
	}
	shown := items
	if len(shown) > 3 {
		shown = shown[:3]
	}
	prompt := fmt.Sprintf("redecorate: %s; %s", theme, strings.Join(shown, ", "))
	return &RedecorateHint{Theme: theme, Reason: reason, Items: items, Prompt: prompt}
}

// SetLookLockForBot locks or unlocks agent redecorating.
func SetLookLockForBot(ctx context.Context, home, botID string, locked bool) (State, error) {
	if home == "" {
		return State{}, fmt.Errorf("gear: empty home")
	}
	return withLockedBotDoc(ctx, home, NormalizeBotID(botID), func(bdoc *botDoc) error {
		bdoc.LookLocked = locked
		return nil
	})
}

// ApplyRedecorateForBot equips owned items and optionally sets a room. Cost is 0.
func ApplyRedecorateForBot(ctx context.Context, home, botID, theme, decidedBy string, itemIDs []string, stage string, claimCount int) (State, LookEvent, error) {
	if home == "" {
		return State{}, LookEvent{}, fmt.Errorf("gear: empty home")
	}
	decidedBy = NormalizeDecidedBy(decidedBy)
	var event LookEvent
	st, err := withLockedBotDoc(ctx, home, NormalizeBotID(botID), func(bdoc *botDoc) error {
		migratePurchaseAudit(bdoc)
		if NormalizeMode(bdoc.ControlMode) == ModeHumanOverride && decidedBy == DecidedByAgent {
			return ErrHumanOverride
		}
		if bdoc.LookLocked && decidedBy == DecidedByAgent {
			return ErrLookLocked
		}
		cur := collapse(*bdoc)
		placed := make([]string, 0, len(itemIDs))
		for _, raw := range itemIDs {
			it, err := Lookup(raw)
			if err != nil {
				return ErrUnknown
			}
			if !cur.Owned[it.ID] {
				return fmt.Errorf("%w", ErrInvalid)
			}
			bdoc.Buys = append(bdoc.Buys, buy{ID: it.ID, Price: 0, Equipped: true})
			placed = append(placed, it.ID)
			cur.Equipped[it.ID] = true
		}
		if stage != "" && stage != "none" {
			if !cur.Owned[stage] && stage != "living_room" && stage != "kitchen" && stage != "bedroom" && stage != "bathroom" {
				// rooms are owned via room item ids; accept a stage only when owned
			}
			if cur.Owned[stage] || stageOwned(cur, stage) {
				if bdoc.Avatar == nil {
					bdoc.Avatar = &Avatar{}
				}
				bdoc.Avatar.Stage = stage
			}
		}
		syncAvatarEquip(bdoc)
		theme = strings.TrimSpace(theme)
		if theme == "" {
			theme = seasonTheme(time.Now())
		}
		summary := "Redecorated"
		if len(placed) > 0 {
			summary = "Redecorated: " + strings.Join(placed, ", ")
		}
		event = LookEvent{
			ID:        fmt.Sprintf("look-%d", time.Now().UnixMilli()),
			Kind:      "redecorate",
			Theme:     theme,
			Summary:   summary,
			Items:     placed,
			Cost:      0,
			DecidedBy: decidedBy,
			Ts:        time.Now().UnixMilli(),
		}
		bdoc.Looks = append(bdoc.Looks, event)
		bdoc.LastLookUnixMs = event.Ts
		bdoc.LastLookClaimCount = claimCount
		bdoc.LastLookTheme = theme
		return nil
	})
	return st, event, err
}

func stageOwned(st State, stage string) bool {
	roomItem := map[string]string{
		"living_room": "room-living",
		"kitchen":     "room-kitchen",
		"bedroom":     "room-bedroom",
		"bathroom":    "room-bathroom",
	}
	if id, ok := roomItem[stage]; ok {
		return st.Owned[id] || st.Owned[stage]
	}
	return st.Owned[stage]
}

func lookEvents(b botDoc) []Purchase {
	out := make([]Purchase, 0, len(b.Looks))
	for _, ev := range b.Looks {
		out = append(out, Purchase{
			ID:        ev.ID,
			ItemID:    ev.Kind,
			Cost:      0,
			DecidedBy: NormalizeDecidedBy(ev.DecidedBy),
			Ts:        ev.Ts,
			Kind:      "redecorate",
			Summary:   ev.Summary,
			Theme:     ev.Theme,
		})
	}
	return out
}
