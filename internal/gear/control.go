package gear

import (
	"context"
	"fmt"
	"strings"
	"time"

	"llmcake/data"
)

// Control modes for who decides wardrobe purchases.
const (
	ModeAgentLed        = "agent_led"
	ModeAskBeforeBuying = "ask_before_buying"
	ModeHumanOverride   = "human_override"
	DecidedByAgent      = "agent"
	DecidedByHuman      = "human"
)

// ErrAgentLed means a human HTTP purchase was attempted while the bot is Agent-Led.
var ErrAgentLed = fmt.Errorf("gear: agent-led")

// ErrAskBeforeBuying means an agent purchase requires human confirmation first.
var ErrAskBeforeBuying = fmt.Errorf("gear: ask-before-buying")

// ErrHumanOverride means an agent purchase was attempted while Human Override is on.
var ErrHumanOverride = fmt.Errorf("gear: human-override")

// Purchase is one wardrobe spend recorded for the ledger.
type Purchase struct {
	ID        string `json:"id"`
	ItemID    string `json:"item_id"`
	Cost      int    `json:"cost"`
	DecidedBy string `json:"decided_by"`
	Ts        int64  `json:"ts"`
	Kind      string `json:"kind,omitempty"`
	Summary   string `json:"summary,omitempty"`
	Theme     string `json:"theme,omitempty"`
}

// NormalizeMode maps empty or unknown values to Agent-Led.
func NormalizeMode(mode string) string {
	switch strings.TrimSpace(mode) {
	case ModeHumanOverride:
		return ModeHumanOverride
	case ModeAskBeforeBuying:
		return ModeAskBeforeBuying
	default:
		return ModeAgentLed
	}
}

// NormalizeDecidedBy maps empty or unknown tags to human. Legacy shop buys
// were made by the person at the keyboard, so missing tags migrate to human.
func NormalizeDecidedBy(v string) string {
	if strings.TrimSpace(v) == DecidedByAgent {
		return DecidedByAgent
	}
	return DecidedByHuman
}

func purchaseAuditPending(b botDoc) bool {
	if b.ControlMode != "" && b.ControlMode != ModeAgentLed && b.ControlMode != ModeAskBeforeBuying && b.ControlMode != ModeHumanOverride {
		return true
	}
	if b.ControlMode == "" && len(b.Buys) > 0 {
		return true
	}
	for _, row := range b.Buys {
		if row.Price > 0 && row.DecidedBy != DecidedByAgent && row.DecidedBy != DecidedByHuman {
			return true
		}
	}
	return false
}

func migratePurchaseAudit(b *botDoc) {
	if b == nil {
		return
	}
	b.ControlMode = NormalizeMode(b.ControlMode)
	for i := range b.Buys {
		if b.Buys[i].Price <= 0 {
			continue
		}
		b.Buys[i].DecidedBy = NormalizeDecidedBy(b.Buys[i].DecidedBy)
		if b.Buys[i].PurchaseID == "" {
			b.Buys[i].PurchaseID = fmt.Sprintf("legacy-%s-%d", data.CanonicalGearID(b.Buys[i].ID), i)
		}
	}
}

func purchasesFromBuys(buys []buy) []Purchase {
	out := make([]Purchase, 0, len(buys))
	seen := map[string]bool{}
	for i, row := range buys {
		if row.Price <= 0 {
			continue
		}
		id := data.CanonicalGearID(row.ID)
		if seen[id] {
			continue
		}
		seen[id] = true
		pid := row.PurchaseID
		if pid == "" {
			pid = fmt.Sprintf("legacy-%s-%d", id, i)
		}
		out = append(out, Purchase{
			ID:        pid,
			ItemID:    id,
			Cost:      row.Price,
			DecidedBy: NormalizeDecidedBy(row.DecidedBy),
			Ts:        row.Ts,
		})
	}
	return out
}

// LoadControlMode returns the bot's control mode, defaulting to Agent-Led.
func LoadControlMode(home, botID string) (string, error) {
	st, err := LoadForBot(home, botID)
	if err != nil {
		return ModeAgentLed, err
	}
	return NormalizeMode(st.ControlMode), nil
}

// SetControlModeForBot stores Agent-Led or Human Override for botID.
func SetControlModeForBot(ctx context.Context, home, botID, mode string) (State, error) {
	mode = strings.TrimSpace(mode)
	if mode != ModeAgentLed && mode != ModeAskBeforeBuying && mode != ModeHumanOverride {
		return State{}, fmt.Errorf("%w", ErrInvalid)
	}
	if home == "" {
		return State{}, fmt.Errorf("gear: empty home")
	}
	return withLockedBotDoc(ctx, home, NormalizeBotID(botID), func(bdoc *botDoc) error {
		migratePurchaseAudit(bdoc)
		bdoc.ControlMode = mode
		return nil
	})
}

func ensurePurchaseAudit(home, botID string) (State, error) {
	return withLockedBotDoc(context.Background(), home, botID, func(bdoc *botDoc) error {
		migratePurchaseAudit(bdoc)
		return nil
	})
}

func newPurchaseID(itemID string) string {
	return fmt.Sprintf("%s-%d", itemID, time.Now().UnixMilli())
}

// GuardPurchase checks whether decidedBy may spend this bot's slices.
func GuardPurchase(mode, decidedBy string) error {
	mode = NormalizeMode(mode)
	decidedBy = NormalizeDecidedBy(decidedBy)
	if decidedBy == DecidedByHuman && mode != ModeHumanOverride && mode != ModeAskBeforeBuying {
		return ErrAgentLed
	}
	if decidedBy == DecidedByAgent && mode == ModeAskBeforeBuying {
		return ErrAskBeforeBuying
	}
	if decidedBy == DecidedByAgent && mode == ModeHumanOverride {
		return ErrHumanOverride
	}
	return nil
}
