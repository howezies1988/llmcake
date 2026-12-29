package httpapi

import (
	"crypto/sha256"
	"encoding/hex"
	"net/http"
	"strings"
	"time"
	"unicode"

	"llmcake/data"
	"llmcake/internal/gear"
	"llmcake/internal/jsonx"
	"llmcake/internal/ledger"
)

type avatarStateCharacter struct {
	ID          string `json:"id"`
	DisplayName string `json:"display_name"`
}

type avatarStateLedger struct {
	LifetimeSlices int    `json:"lifetime_slices"`
	BalanceSlices  int    `json:"balance_slices"`
	FullCakes      int    `json:"full_cakes"`
	BakerRank      int    `json:"baker_rank"`
	BakerRankTitle string `json:"baker_rank_title"`
	LastSeq        uint64 `json:"last_seq"`
}

type avatarStateTreat struct {
	ID            string `json:"id"`
	Name          string `json:"name"`
	ExpiresUnixMs int64  `json:"expires_unix_ms"`
}

type avatarStateChip struct {
	ID          string  `json:"id"`
	Name        string  `json:"name"`
	SKU         string  `json:"sku"`
	Slot        string  `json:"slot"`
	Label       string  `json:"label"`
	URL         string  `json:"url,omitempty"`
	Anchor      string  `json:"anchor,omitempty"`
	Scale       float64 `json:"scale,omitempty"`
	OffsetX     float64 `json:"offset_x,omitempty"`
	OffsetY     float64 `json:"offset_y,omitempty"`
	RotationDeg float64 `json:"rotation_deg,omitempty"`
}

type avatarStateJSON struct {
	BotID           string                            `json:"bot_id"`
	BotName         string                            `json:"bot_name"`
	Character       avatarStateCharacter              `json:"character"`
	Animations      map[string]data.AvatarClip        `json:"animations,omitempty"`
	AnchorOffsets   map[string]data.AvatarAnchorNudge `json:"anchor_offsets,omitempty"`
	Bounds          *data.AvatarBounds                `json:"bounds,omitempty"`
	BoundsSource    string                            `json:"bounds_source,omitempty"`
	Ledger          avatarStateLedger                 `json:"ledger"`
	ActiveTreats    []avatarStateTreat                `json:"active_treats"`
	EquippedItems   map[string]avatarStateChip        `json:"equipped_items"`
	Stage           string                            `json:"stage"`
	StageURL        string                            `json:"stage_url,omitempty"`
	Furniture       []data.FurniturePublic            `json:"furniture,omitempty"`
	StageLayout     *data.StageLayout                 `json:"stage_layout,omitempty"`
	OwnedIDs        []string                          `json:"owned_ids"`
	EquippedIDs     []string                          `json:"equipped_ids"`
	Combos          []gear.Combo                      `json:"combos,omitempty"`
	CompletedCombos []string                          `json:"completed_combos"`
	StateHash       string                            `json:"state_hash"`
}

func (s *Server) avatarState(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		s.writeErr(w, http.StatusMethodNotAllowed, "method-not-allowed", "")
		return
	}
	st, err := s.buildAvatarState(r)
	if err != nil {
		s.claimErr(w, err)
		return
	}
	s.writeJSON(w, http.StatusOK, st, "")
}

func (s *Server) avatarEvents(w http.ResponseWriter, r *http.Request) {
	s.events(w, r)
}

func (s *Server) avatarSpriteCurrent(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		s.writeErr(w, http.StatusMethodNotAllowed, "method-not-allowed", "")
		return
	}
	clip := strings.TrimSuffix(r.URL.Query().Get("action"), ".png")
	if clip == "" {
		clip = "idle"
	}
	if !knownAvatarClip(clip) {
		s.writeErr(w, http.StatusBadRequest, "bad-request", "")
		return
	}
	botID, _ := requestBotIdentity(r, nil)
	st, err := gear.LoadForBot(s.backend.Home(), botID)
	if err != nil {
		s.writeErr(w, http.StatusInternalServerError, "internal", "")
		return
	}
	id := gear.ResolveAvatarForBot(s.backend.Home(), botID, st).Character
	s.writeAvatarSprite(w, r, id, clip)
}

func (s *Server) buildAvatarState(r *http.Request) (avatarStateJSON, error) {
	botID, explicitName := requestBotIdentity(r, nil)
	list, err := s.backend.List(r.Context())
	if err != nil {
		return avatarStateJSON{}, err
	}
	botRecords := recordsForBot(list.Records, botID)
	botName := s.botDisplayName(list.Records, botID, explicitName)
	gst, err := gear.LoadForBot(s.backend.Home(), botID)
	if err != nil {
		return avatarStateJSON{}, err
	}
	av := gear.ResolveAvatarForBot(s.backend.Home(), botID, gst)
	cartSpent := 0
	if botID == gear.DefaultBotID {
		cartSpent, err = s.cartridges.Store().ExpansionSpent()
		if err != nil {
			return avatarStateJSON{}, err
		}
	}
	bal := buildBalance(botRecords, gst.Spent+cartSpent, time.Now())
	char := avatarStateCharacter{ID: av.Character, DisplayName: sanitizeDisplayName(av.Character)}
	var anims map[string]data.AvatarClip
	var offsets map[string]data.AvatarAnchorNudge
	var bounds *data.AvatarBounds
	var boundsSource string
	if chars, err := data.AvatarCharacters(); err == nil {
		for _, c := range chars {
			if c.ID == av.Character {
				char.DisplayName = sanitizeDisplayName(c.DisplayName)
				anims = c.Animations
				offsets = c.AnchorOffsets
				bounds = c.Bounds
				boundsSource = c.BoundsSource
				break
			}
		}
	}
	treats := []avatarStateTreat{}
	now := time.Now()
	for _, tr := range gear.DecorateTreats(gst, now) {
		if !tr.Active {
			continue
		}
		treats = append(treats, avatarStateTreat{ID: tr.ID, Name: tr.Name, ExpiresUnixMs: tr.ExpiresUnixMs})
	}
	worn := gear.EquippedItemsFromState(gst)
	equipped := map[string]avatarStateChip{}
	for _, slot := range gear.AvatarSlots {
		// Gear state is authoritative; the cached avatar snapshot in gear.json
		// can hold stale (empty) slots.
		id := slotValue(worn, slot)
		chip := avatarStateChip{Slot: slot}
		if id != "" {
			chip.ID = id
			chip.SKU = id
			if it, err := gear.Lookup(id); err == nil {
				chip.Name = it.Name
				chip.Label = it.Name
			}
			if ov, ok := data.GearLookup(id); ok {
				chip.URL = ov.URL
				chip.Anchor = ov.Slot
				if slot == "held_prop_left" {
					chip.Anchor = "hand_left"
				}
				chip.Scale = ov.Scale
				chip.OffsetX = ov.OffsetX
				chip.OffsetY = ov.OffsetY
				chip.RotationDeg = ov.RotationDeg
				if chip.Label == "" {
					chip.Label = ov.Label
				}
			}
		}
		equipped[slot] = chip
	}
	out := avatarStateJSON{
		BotID:         botID,
		BotName:       botName,
		Character:     char,
		Animations:    anims,
		AnchorOffsets: offsets,
		Bounds:        bounds,
		BoundsSource:  boundsSource,
		Ledger: avatarStateLedger{
			LifetimeSlices: bal.Slices,
			BalanceSlices:  bal.Balance,
			FullCakes:      bal.FullCakes,
			BakerRank:      bal.BakerRank,
			BakerRankTitle: bal.BakerRankTitle,
			LastSeq:        maxLedgerSeq(botRecords),
		},
		ActiveTreats:  treats,
		EquippedItems: equipped,
		Stage:         av.Stage,
	}
	if av.Stage != "" && av.Stage != "none" {
		out.StageURL = "/v1/stages/" + av.Stage + ".png"
	}
	if catalog, err := data.FurnitureCatalog(); err == nil {
		for _, row := range catalog {
			if gst.Equipped[row.ID] || row.Fixture {
				out.Furniture = append(out.Furniture, row)
			}
		}
	}
	if layout, ok := data.StageLayoutFor(av.Stage); ok {
		out.StageLayout = &layout
	}
	owned := gear.OwnedIDs(gst)
	equippedIDs := gear.EquippedIDs(gst)
	out.OwnedIDs = owned
	out.EquippedIDs = equippedIDs
	if combos, err := gear.Combos(); err == nil {
		out.Combos = combos
	}
	completed := gear.CompletedCombos(owned, equippedIDs, av.Stage)
	out.CompletedCombos = make([]string, 0, len(completed))
	for _, combo := range completed {
		out.CompletedCombos = append(out.CompletedCombos, combo.ID)
	}
	out.StateHash = avatarStateHash(out)
	return out, nil
}

func slotValue(eq gear.EquippedItems, slot string) string {
	switch slot {
	case "hair":
		return eq.Hair
	case "eyewear":
		return eq.Eyewear
	case "neck_tattoo":
		return eq.NeckTattoo
	case "clothing":
		return eq.Clothing
	case "held_prop":
		return eq.HeldProp
	case "held_prop_left":
		return eq.HeldPropLeft
	case "bottoms":
		return eq.Bottoms
	default:
		return ""
	}
}

func maxLedgerSeq(records []ledger.Record) uint64 {
	var max uint64
	for _, rec := range records {
		if rec.Seq > max {
			max = rec.Seq
		}
	}
	return max
}

func sanitizeDisplayName(s string) string {
	var b strings.Builder
	for _, r := range s {
		if r == unicode.ReplacementChar || unicode.IsControl(r) {
			continue
		}
		b.WriteRune(r)
	}
	out := strings.TrimSpace(b.String())
	if out == "" {
		return "Avatar"
	}
	runes := []rune(out)
	if len(runes) > 64 {
		return string(runes[:64])
	}
	return out
}

func avatarStateHash(st avatarStateJSON) string {
	st.StateHash = ""
	raw, err := jsonx.Encode(st)
	if err != nil {
		return ""
	}
	sum := sha256.Sum256(raw)
	return hex.EncodeToString(sum[:8])
}
