package gear

import (
	"context"
	"crypto/sha256"
	"encoding/binary"
	"encoding/hex"
	"fmt"
	"os"
	"regexp"
	"sort"
	"strings"

	"llmcake/data"
)

const AvatarStyle = "voxel-art"

var seedPattern = regexp.MustCompile(`^[a-z0-9]{1,32}$`)

// AvatarSlots is the fixed slot order used by catalog, options, and SVG.
var AvatarSlots = []string{"hair", "eyewear", "neck_tattoo", "clothing", "held_prop", "held_prop_left", "bottoms"}

var slotItems = map[string][]string{
	"hair":           {"snowflake-beanie", "baseball-cap", "cowboy-hat", "rainbow-cap", "candy-stripe-top-hat", "trapper-hat", "elf-hat", "jester-hat", "rainbow-hat", "top-hat", "crown"},
	"eyewear":        {"round-glasses", "nap-mask", "pixel-shades", "safety-goggles", "arcade-visor-lens", "heart-frames", "gold-monocle", "diner-aviators"},
	"clothing":       {},
	"neck_tattoo":    {},
	"held_prop":      {},
	"held_prop_left": {},
	"bottoms":        {},
}

var itemSlot = map[string]string{}

func init() {
	for slot, ids := range slotItems {
		for _, id := range ids {
			itemSlot[id] = slot
		}
	}
	for _, ov := range data.GearShopListings() {
		if itemSlot[ov.SKU] != "" {
			continue
		}
		slot := ov.WardrobeSlot
		if slot == "eyewear" {
			slot = "eyewear"
		}
		slotItems[slot] = append(slotItems[slot], ov.SKU)
		itemSlot[ov.SKU] = slot
	}
}

// Palette is the allowlisted hex colors for avatar profile fields.
type Palette struct {
	Skin []string `json:"skin"`
	Hair []string `json:"hair"`
	BG   []string `json:"bg"`
}

var avatarPalette = Palette{
	Skin: []string{"#f1c27d", "#e0ac69", "#c68642", "#8d5524", "#ffdbac"},
	Hair: []string{"#3b2414", "#1a1a1a", "#c9a227", "#6b3a2a", "#d9d3c5"},
	BG:   []string{"#fffaf3", "#f4e1c1", "#d9eef7", "#f7d6e0", "#e4f0d8"},
}

// ProfileConfig is the bounded color set for one avatar.
type ProfileConfig struct {
	Skin string `json:"skin"`
	Hair string `json:"hair"`
	BG   string `json:"bg"`
}

// EquippedItems is one wardrobe id per avatar slot. Empty means unequipped.
type EquippedItems struct {
	Hair         string `json:"hair"`
	Eyewear      string `json:"eyewear"`
	NeckTattoo   string `json:"neck_tattoo"`
	Clothing     string `json:"clothing"`
	HeldProp     string `json:"held_prop"`
	HeldPropLeft string `json:"held_prop_left"`
	Bottoms      string `json:"bottoms"`
}

// Avatar is the saved voxel-art loadout.
type Avatar struct {
	Style         string        `json:"style"`
	Seed          string        `json:"seed"`
	Character     string        `json:"character"`
	ProfileConfig ProfileConfig `json:"profile_config"`
	EquippedItems EquippedItems `json:"equipped_items"`
	Stage         string        `json:"stage"`
}

// AvatarPatch is a partial PATCH /v1/avatar body. Nil fields keep the current value.
type AvatarPatch struct {
	Style         *string             `json:"style"`
	Seed          *string             `json:"seed"`
	Character     *string             `json:"character"`
	ProfileConfig *ProfilePatch       `json:"profile_config"`
	EquippedItems *EquippedItemsPatch `json:"equipped_items"`
	Stage         *string             `json:"stage"`
}

// ProfilePatch updates only the color fields that are present.
type ProfilePatch struct {
	Skin *string `json:"skin"`
	Hair *string `json:"hair"`
	BG   *string `json:"bg"`
}

// EquippedItemsPatch updates only the slots that are present. Empty string clears a slot.
type EquippedItemsPatch struct {
	Hair         *string `json:"hair"`
	Eyewear      *string `json:"eyewear"`
	NeckTattoo   *string `json:"neck_tattoo"`
	Clothing     *string `json:"clothing"`
	HeldProp     *string `json:"held_prop"`
	HeldPropLeft *string `json:"held_prop_left"`
	Bottoms      *string `json:"bottoms"`
}

// AvatarCharacter is one vendored portrait choice.
type AvatarCharacter struct {
	ID            string                            `json:"id"`
	DisplayName   string                            `json:"display_name"`
	Animations    map[string]data.AvatarClip        `json:"animations,omitempty"`
	AnchorOffsets map[string]data.AvatarAnchorNudge `json:"anchor_offsets,omitempty"`
	Bounds        *data.AvatarBounds                `json:"bounds,omitempty"`
	BoundsSource  string                            `json:"bounds_source,omitempty"`
}

// CatalogItem is shop metadata with no ownership state.
type CatalogItem struct {
	ID       string `json:"id"`
	Name     string `json:"name"`
	Price    int    `json:"price"`
	Cost     int    `json:"cost"`
	Rarity   string `json:"rarity"`
	Category string `json:"category"`
	MinRank  int    `json:"min_rank"`
	Blurb    string `json:"blurb"`
	Slot     string `json:"slot"`
}

// CatalogView is GET /v1/gear/catalog.
type CatalogView struct {
	Items   []CatalogItem       `json:"items"`
	Slots   []string            `json:"slots"`
	Palette Palette             `json:"palette"`
	SlotMap map[string][]string `json:"slot_items"`
}

// StageOption is one room stage entry with ownership and shop price.
type StageOption struct {
	data.StagePublic
	Owned bool `json:"owned"`
	Price int  `json:"price"`
}

// AvatarOptions is GET /v1/avatar/options.
type AvatarOptions struct {
	BotID      string                      `json:"bot_id,omitempty"`
	BotName    string                      `json:"bot_name,omitempty"`
	Slots      []string                    `json:"slots"`
	Items      map[string][]string         `json:"items"`
	Palette    Palette                     `json:"palette"`
	Characters []AvatarCharacter           `json:"characters"`
	Stages     []data.StagePublic          `json:"stages"`
	AllStages  []StageOption               `json:"all_stages,omitempty"`
	Furniture  []data.FurniturePublic      `json:"furniture"`
	Layouts    map[string]data.StageLayout `json:"layouts,omitempty"`
	Avatar     Avatar                      `json:"avatar"`
}

func SlotForItem(id string) string {
	return itemSlot[data.CanonicalGearID(id)]
}

func PaletteColors() Palette {
	return Palette{
		Skin: append([]string(nil), avatarPalette.Skin...),
		Hair: append([]string(nil), avatarPalette.Hair...),
		BG:   append([]string(nil), avatarPalette.BG...),
	}
}

func CatalogMeta() CatalogView {
	items := Catalog()
	out := make([]CatalogItem, 0, len(items))
	for _, it := range items {
		out = append(out, CatalogItem{
			ID:       it.ID,
			Name:     it.Name,
			Price:    it.Price,
			Cost:     it.Cost,
			Rarity:   it.Rarity,
			Category: it.Category,
			MinRank:  it.MinRank,
			Blurb:    it.Blurb,
			Slot:     itemSlot[it.ID],
		})
	}
	slotCopy := map[string][]string{}
	for _, slot := range AvatarSlots {
		ids := append([]string{}, slotItems[slot]...)
		slotCopy[slot] = ids
	}
	return CatalogView{
		Items:   out,
		Slots:   append([]string(nil), AvatarSlots...),
		Palette: PaletteColors(),
		SlotMap: slotCopy,
	}
}

func avatarHash(home string) [32]byte {
	return avatarHashForBot(home, DefaultBotID)
}

func avatarHashForBot(home, botID string) [32]byte {
	key := NormalizeBotID(botID)
	buf := append([]byte("llmcake-avatar:"), readInstallBytes(home)...)
	if key != DefaultBotID {
		buf = append(buf, ':')
		buf = append(buf, []byte(key)...)
	}
	return sha256.Sum256(buf)
}

func DefaultSeed(home string) string {
	return DefaultSeedForBot(home, DefaultBotID)
}

func DefaultSeedForBot(home, botID string) string {
	sum := avatarHashForBot(home, botID)
	return hex.EncodeToString(sum[:4])
}

// DefaultCharacter maps SHA-256("llmcake-avatar:" || raw install_id) onto the
// vendored manifest. Ids are sorted lexicographically; the first 8 hash bytes
// are a big-endian uint64; the index is that value modulo len(ids).
func DefaultCharacter(home string) string {
	return DefaultCharacterForBot(home, DefaultBotID)
}

// DefaultCharacterForBot picks a deterministic default portrait for botID.
func DefaultCharacterForBot(home, botID string) string {
	ids := CharacterIDs()
	if len(ids) == 0 {
		return ""
	}
	sum := avatarHashForBot(home, botID)
	n := binary.BigEndian.Uint64(sum[:8])
	return ids[n%uint64(len(ids))]
}

// CharacterIDs returns vendored portrait ids in lexicographic order.
func CharacterIDs() []string {
	chars, err := data.AvatarCharacters()
	if err != nil {
		return nil
	}
	ids := make([]string, 0, len(chars))
	for _, c := range chars {
		ids = append(ids, c.ID)
	}
	sort.Strings(ids)
	return ids
}

func knownCharacter(id string) bool {
	for _, have := range CharacterIDs() {
		if have == id {
			return true
		}
	}
	return false
}

func characterChoices() []AvatarCharacter {
	chars, err := data.AvatarCharacters()
	if err != nil {
		return nil
	}
	out := make([]AvatarCharacter, 0, len(chars))
	for _, c := range chars {
		out = append(out, AvatarCharacter{ID: c.ID, DisplayName: c.DisplayName, Animations: c.Animations, AnchorOffsets: c.AnchorOffsets, Bounds: c.Bounds, BoundsSource: c.BoundsSource})
	}
	sort.Slice(out, func(i, j int) bool {
		a, b := strings.ToLower(out[i].DisplayName), strings.ToLower(out[j].DisplayName)
		if a != b {
			return a < b
		}
		return out[i].ID < out[j].ID
	})
	return out
}

func readInstallBytes(home string) []byte {
	if home == "" {
		return nil
	}
	root, err := os.OpenRoot(home)
	if err != nil {
		return nil
	}
	defer root.Close()
	f, err := root.Open("install_id")
	if err != nil {
		return nil
	}
	defer f.Close()
	buf := make([]byte, 16)
	n, err := f.Read(buf)
	if err != nil && n != 16 {
		return nil
	}
	if n != 16 {
		return nil
	}
	return buf
}

func defaultProfile() ProfileConfig {
	return ProfileConfig{Skin: "#f1c27d", Hair: "#3b2414", BG: "#fffaf3"}
}

func emptyEquipped() EquippedItems {
	return EquippedItems{}
}

// EquippedItemsFromState maps the gear currently equipped in st onto avatar
// slots. It is the authoritative wardrobe loadout: the avatar snapshot saved in
// gear.json can lag behind it (for example after equip rules change).
func EquippedItemsFromState(st State) EquippedItems {
	return equippedFromGear(st)
}

func equippedFromGear(st State) EquippedItems {
	eq := emptyEquipped()
	for _, it := range Catalog() {
		if !st.Equipped[it.ID] {
			continue
		}
		switch itemSlot[it.ID] {
		case "hair":
			eq.Hair = it.ID
		case "eyewear":
			eq.Eyewear = it.ID
		case "neck_tattoo":
			eq.NeckTattoo = it.ID
		case "clothing":
			eq.Clothing = it.ID
		case "held_prop":
			eq.HeldProp = it.ID
		case "held_prop_left":
			eq.HeldPropLeft = it.ID
		case "bottoms":
			eq.Bottoms = it.ID
		}
	}
	return eq
}

func defaultAvatarForBot(home, botID string, st State) Avatar {
	return Avatar{
		Style:         AvatarStyle,
		Seed:          DefaultSeedForBot(home, botID),
		Character:     DefaultCharacterForBot(home, botID),
		ProfileConfig: defaultProfile(),
		EquippedItems: equippedFromGear(st),
		Stage:         "none",
	}
}

func allowedColor(list []string, hex string) bool {
	for _, c := range list {
		if c == hex {
			return true
		}
	}
	return false
}

func slotValue(eq EquippedItems, slot string) string {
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

// ValidateAvatar checks style, seed, palette, ownership, rank, and slot mapping.
func ValidateAvatar(av Avatar, st State, slices int) error {
	if av.Style != AvatarStyle {
		return fmt.Errorf("%w", ErrInvalid)
	}
	if !seedPattern.MatchString(av.Seed) {
		return fmt.Errorf("%w", ErrInvalid)
	}
	if av.Character == "" || !knownCharacter(av.Character) {
		return fmt.Errorf("%w", ErrUnknownCharacter)
	}
	if !allowedColor(avatarPalette.Skin, av.ProfileConfig.Skin) ||
		!allowedColor(avatarPalette.Hair, av.ProfileConfig.Hair) ||
		!allowedColor(avatarPalette.BG, av.ProfileConfig.BG) {
		return fmt.Errorf("%w", ErrInvalid)
	}
	rank, _, _ := BakerRankFor(slices)
	for _, slot := range AvatarSlots {
		id := data.CanonicalGearID(slotValue(av.EquippedItems, slot))
		if id == "" {
			continue
		}
		if itemSlot[id] != slot {
			return fmt.Errorf("%w", ErrInvalid)
		}
		it, err := Lookup(id)
		if err != nil {
			return fmt.Errorf("%w", ErrUnknown)
		}
		if !st.Owned[id] {
			return fmt.Errorf("%w", ErrInvalid)
		}
		if rank < it.MinRank {
			return &RankLockedError{RequiredRank: it.MinRank, CurrentRank: rank}
		}
	}
	stage := av.Stage
	if stage == "" {
		stage = "none"
	}
	if !data.StageOK(stage) {
		return fmt.Errorf("%w", ErrInvalid)
	}
	if stage != "none" && !st.Owned[stage] {
		return fmt.Errorf("%w", ErrInvalid)
	}
	return nil
}

func normalizeAvatarForBot(av Avatar, home, botID string) Avatar {
	if av.Style == "" {
		av.Style = AvatarStyle
	}
	if av.Seed == "" {
		av.Seed = DefaultSeedForBot(home, botID)
	}
	av.Seed = strings.ToLower(av.Seed)
	if av.Character == "" {
		av.Character = DefaultCharacterForBot(home, botID)
	}
	if av.ProfileConfig.Skin == "" {
		av.ProfileConfig.Skin = defaultProfile().Skin
	}
	if av.ProfileConfig.Hair == "" {
		av.ProfileConfig.Hair = defaultProfile().Hair
	}
	if av.ProfileConfig.BG == "" {
		av.ProfileConfig.BG = defaultProfile().BG
	}
	if av.Stage == "" {
		av.Stage = "none"
	}
	av.EquippedItems = migrateHeldProps(av.EquippedItems)
	return av
}

func migrateHeldProps(eq EquippedItems) EquippedItems {
	eq.HeldProp = data.CanonicalGearID(eq.HeldProp)
	eq.HeldPropLeft = data.CanonicalGearID(eq.HeldPropLeft)
	eq.Hair = data.CanonicalGearID(eq.Hair)
	eq.Eyewear = data.CanonicalGearID(eq.Eyewear)
	if eq.HeldProp != "" && itemSlot[eq.HeldProp] == "held_prop_left" {
		if eq.HeldPropLeft == "" {
			eq.HeldPropLeft = eq.HeldProp
		}
		eq.HeldProp = ""
	}
	if eq.HeldPropLeft != "" && itemSlot[eq.HeldPropLeft] == "held_prop" {
		if eq.HeldProp == "" {
			eq.HeldProp = eq.HeldPropLeft
		}
		eq.HeldPropLeft = ""
	}
	return eq
}

// ResolveAvatar returns the saved avatar for the default baker or a default derived from equipped gear.
func ResolveAvatar(home string, st State) Avatar {
	return ResolveAvatarForBot(home, DefaultBotID, st)
}

// ResolveAvatarForBot returns the saved avatar for botID or a deterministic default.
func ResolveAvatarForBot(home, botID string, st State) Avatar {
	key := NormalizeBotID(botID)
	av := defaultAvatarForBot(home, key, st)
	if st.Avatar != nil {
		av = *st.Avatar
	}
	if av.Character == "" || !knownCharacter(av.Character) {
		av.Character = DefaultCharacterForBot(home, key)
	}
	if room := equippedRoom(st); room != "none" {
		av.Stage = room
	} else if av.Stage != "none" && !st.Owned[av.Stage] {
		av.Stage = "none"
	}
	return av
}

// OptionsFor returns unlocked owned items and the current avatar for the default baker.
func OptionsFor(home string, st State, slices int) AvatarOptions {
	return OptionsForBot(home, DefaultBotID, st, slices)
}

// OptionsForBot returns unlocked owned items, all stages with lock/price metadata, and the current avatar for botID.
func OptionsForBot(home, botID string, st State, slices int) AvatarOptions {
	key := NormalizeBotID(botID)
	rank, _, _ := BakerRankFor(slices)
	items := map[string][]string{}
	for _, slot := range AvatarSlots {
		ids := []string{}
		for _, id := range slotItems[slot] {
			it, err := Lookup(id)
			if err != nil {
				continue
			}
			if st.Owned[id] && rank >= it.MinRank {
				ids = append(ids, id)
			}
		}
		items[slot] = ids
	}
	stages, err := data.StageCatalog()
	if err != nil {
		stages = []data.StagePublic{}
	}
	ownedStages := make([]data.StagePublic, 0, len(stages))
	allStages := make([]StageOption, 0, len(stages))
	for _, row := range stages {
		owned := row.ID == "none" || st.Owned[row.ID]
		price := 0
		if row.ID != "none" {
			if it, lerr := Lookup(row.ID); lerr == nil {
				price = it.Price
			}
		}
		if owned {
			ownedStages = append(ownedStages, row)
		}
		allStages = append(allStages, StageOption{
			StagePublic: row,
			Owned:       owned,
			Price:       price,
		})
	}
	furniture, err := data.FurnitureCatalog()
	if err != nil {
		furniture = []data.FurniturePublic{}
	}
	layouts, err := data.StageLayouts()
	if err != nil {
		layouts = map[string]data.StageLayout{}
	}
	return AvatarOptions{
		BotID:      key,
		Slots:      append([]string(nil), AvatarSlots...),
		Items:      items,
		Palette:    PaletteColors(),
		Characters: characterChoices(),
		Stages:     ownedStages,
		AllStages:  allStages,
		Furniture:  furniture,
		Layouts:    layouts,
		Avatar:     ResolveAvatarForBot(home, key, st),
	}
}

// MergeAvatar applies a partial patch onto the current resolved loadout.
func MergeAvatar(cur Avatar, patch AvatarPatch) Avatar {
	if patch.Style != nil {
		cur.Style = *patch.Style
	}
	if patch.Seed != nil {
		cur.Seed = *patch.Seed
	}
	if patch.Character != nil {
		cur.Character = *patch.Character
	}
	if patch.Stage != nil {
		cur.Stage = *patch.Stage
	}
	if patch.ProfileConfig != nil {
		if patch.ProfileConfig.Skin != nil {
			cur.ProfileConfig.Skin = *patch.ProfileConfig.Skin
		}
		if patch.ProfileConfig.Hair != nil {
			cur.ProfileConfig.Hair = *patch.ProfileConfig.Hair
		}
		if patch.ProfileConfig.BG != nil {
			cur.ProfileConfig.BG = *patch.ProfileConfig.BG
		}
	}
	if patch.EquippedItems != nil {
		if patch.EquippedItems.Hair != nil {
			cur.EquippedItems.Hair = *patch.EquippedItems.Hair
		}
		if patch.EquippedItems.Eyewear != nil {
			cur.EquippedItems.Eyewear = *patch.EquippedItems.Eyewear
		}
		if patch.EquippedItems.NeckTattoo != nil {
			cur.EquippedItems.NeckTattoo = *patch.EquippedItems.NeckTattoo
		}
		if patch.EquippedItems.Clothing != nil {
			cur.EquippedItems.Clothing = *patch.EquippedItems.Clothing
		}
		if patch.EquippedItems.HeldProp != nil {
			cur.EquippedItems.HeldProp = *patch.EquippedItems.HeldProp
		}
		if patch.EquippedItems.HeldPropLeft != nil {
			cur.EquippedItems.HeldPropLeft = *patch.EquippedItems.HeldPropLeft
		}
		if patch.EquippedItems.Bottoms != nil {
			cur.EquippedItems.Bottoms = *patch.EquippedItems.Bottoms
		}
	}
	return cur
}

// ApplyAvatarPatch merges a partial update onto the default baker's avatar and saves it.
func ApplyAvatarPatch(ctx context.Context, home string, patch AvatarPatch, countSlices func() (int, error)) (Avatar, error) {
	return ApplyAvatarPatchForBot(ctx, home, DefaultBotID, patch, countSlices)
}

// ApplyAvatarPatchForBot merges a partial update onto botID's avatar and saves it,
// reading the current avatar and writing the result under the same lock.
func ApplyAvatarPatchForBot(ctx context.Context, home, botID string, patch AvatarPatch, countSlices func() (int, error)) (Avatar, error) {
	key := NormalizeBotID(botID)
	return applyAvatarLocked(ctx, home, key, countSlices, func(bdoc *botDoc, st State) Avatar {
		st.Avatar = avatarFromBotDoc(*bdoc, home, key, st)
		return MergeAvatar(ResolveAvatarForBot(home, key, st), patch)
	})
}

// ApplyAvatar validates and writes the default baker's avatar loadout under the gear lock.
func ApplyAvatar(ctx context.Context, home string, av Avatar, countSlices func() (int, error)) (Avatar, error) {
	return ApplyAvatarForBot(ctx, home, DefaultBotID, av, countSlices)
}

// ApplyAvatarForBot validates and writes botID's avatar loadout under the gear lock.
func ApplyAvatarForBot(ctx context.Context, home, botID string, av Avatar, countSlices func() (int, error)) (Avatar, error) {
	return applyAvatarLocked(ctx, home, botID, countSlices, func(*botDoc, State) Avatar {
		return av
	})
}

func applyAvatarLocked(ctx context.Context, home, botID string, countSlices func() (int, error), next func(*botDoc, State) Avatar) (Avatar, error) {
	if err := ctx.Err(); err != nil {
		return Avatar{}, fmt.Errorf("gear: %w", err)
	}
	if home == "" {
		return Avatar{}, fmt.Errorf("gear: empty home")
	}
	if countSlices == nil {
		return Avatar{}, fmt.Errorf("gear: nil slice counter")
	}
	key := NormalizeBotID(botID)
	var saved Avatar
	_, err := withLockedBotDoc(ctx, home, key, func(bdoc *botDoc) error {
		st := collapse(*bdoc)
		av := normalizeAvatarForBot(next(bdoc, st), home, key)
		slices, err := countSlices()
		if err != nil {
			return err
		}
		if err := ValidateAvatar(av, st, slices); err != nil {
			return err
		}
		syncRoomBuys(bdoc, av.Stage, st)
		unlockOwnedRoomFurniture(bdoc)
		st = collapse(*bdoc)
		av.Stage = equippedRoom(st)
		cp := av
		bdoc.Avatar = &cp
		saved = cp
		return nil
	})
	if err != nil {
		return Avatar{}, err
	}
	return saved, nil
}

func syncRoomBuys(bdoc *botDoc, stage string, st State) {
	for _, id := range data.RoomIDs() {
		if !st.Owned[id] {
			continue
		}
		want := id == stage
		if st.Equipped[id] == want {
			continue
		}
		bdoc.Buys = append(bdoc.Buys, buy{ID: id, Price: 0, Equipped: want})
	}
}

func avatarFromBotDoc(bdoc botDoc, home, botID string, st State) *Avatar {
	if bdoc.Avatar == nil {
		return nil
	}
	av := normalizeAvatarForBot(*bdoc.Avatar, home, botID)
	if room := equippedRoom(st); room != "none" {
		av.Stage = room
	} else if av.Stage != "none" && !st.Owned[av.Stage] {
		av.Stage = "none"
	}
	if err := ValidateAvatar(av, st, 1<<30); err != nil {
		// Keep loading old or partially invalid files, preserving every valid field.
		if av.Style != AvatarStyle {
			av.Style = AvatarStyle
		}
		if !seedPattern.MatchString(av.Seed) {
			av.Seed = DefaultSeedForBot(home, botID)
		}
		if av.Character == "" || !knownCharacter(av.Character) {
			av.Character = DefaultCharacterForBot(home, botID)
		}
		def := defaultProfile()
		if !allowedColor(avatarPalette.Skin, av.ProfileConfig.Skin) {
			av.ProfileConfig.Skin = def.Skin
		}
		if !allowedColor(avatarPalette.Hair, av.ProfileConfig.Hair) {
			av.ProfileConfig.Hair = def.Hair
		}
		if !allowedColor(avatarPalette.BG, av.ProfileConfig.BG) {
			av.ProfileConfig.BG = def.BG
		}
		for slot, value := range map[string]*string{
			"hair":           &av.EquippedItems.Hair,
			"eyewear":        &av.EquippedItems.Eyewear,
			"neck_tattoo":    &av.EquippedItems.NeckTattoo,
			"clothing":       &av.EquippedItems.Clothing,
			"held_prop":      &av.EquippedItems.HeldProp,
			"held_prop_left": &av.EquippedItems.HeldPropLeft,
			"bottoms":        &av.EquippedItems.Bottoms,
		} {
			id := data.CanonicalGearID(*value)
			if id == "" {
				continue
			}
			if _, lookupErr := Lookup(id); lookupErr != nil || itemSlot[id] != slot || !st.Owned[id] {
				*value = ""
			} else {
				*value = id
			}
		}
		if !data.StageOK(av.Stage) || (av.Stage != "none" && !st.Owned[av.Stage]) {
			av.Stage = "none"
		}
		if ValidateAvatar(av, st, 1<<30) != nil {
			return nil
		}
	}

	return &av
}
