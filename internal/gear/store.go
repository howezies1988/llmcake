package gear

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"sync"
	"syscall"
	"time"

	"llmcake/data"
	"llmcake/internal/botident"
	"llmcake/internal/jsonx"
)

// DefaultBotID is the canonical key for the primary baker (unnamed claims).
const DefaultBotID = "default"

// NormalizeBotID maps empty or "default" to DefaultBotID and slugifies any
// other identifier via botident.Normalize.
func NormalizeBotID(botID string) string {
	id := botident.Normalize(botID, "").ID
	if id == "" || id == DefaultBotID {
		return DefaultBotID
	}
	return id
}

// ErrUnknown is an id not in the catalog.
var ErrUnknown = errors.New("gear: unknown")

// ErrInsufficient means the install does not have enough awarded slices.
var ErrInsufficient = errors.New("gear: insufficient")

// ErrRankLocked means the install's Baker Rank is below the item's min_rank.
var ErrRankLocked = errors.New("gear: rank locked")

// ErrInvalid is a request that cannot be applied.
var ErrInvalid = errors.New("gear: invalid")

// ErrUnknownCharacter is a character id that is not in the vendored manifest.
var ErrUnknownCharacter = errors.New("gear: unknown character")

// ErrBusy is a lock that was not acquired.
var ErrBusy = errors.New("gear busy")

// RankLockedError carries the required and current Baker Ranks when an item is locked.
type RankLockedError struct {
	RequiredRank int
	CurrentRank  int
}

func (e *RankLockedError) Error() string {
	return fmt.Sprintf("requires Baker Rank %d (%s)", e.RequiredRank, RankTitle(e.RequiredRank))
}

func (e *RankLockedError) Unwrap() error { return ErrRankLocked }

// applyMu serializes concurrent in-process gear mutations so balance checks
// and writes cannot race across goroutines before hitting flock.
var applyMu sync.Mutex

type botDoc struct {
	Buys               []buy            `json:"buys,omitempty"`
	WishlistID         string           `json:"wishlist_id,omitempty"`
	Treats             map[string]int64 `json:"treats,omitempty"`
	TreatSpends        int              `json:"treat_spends,omitempty"`
	Avatar             *Avatar          `json:"avatar,omitempty"`
	ControlMode        string           `json:"control_mode,omitempty"`
	LookLocked         bool             `json:"look_locked,omitempty"`
	LastLookUnixMs     int64            `json:"last_look_unix_ms,omitempty"`
	LastLookClaimCount int              `json:"last_look_claim_count,omitempty"`
	LastLookTheme      string           `json:"last_look_theme,omitempty"`
	Looks              []LookEvent      `json:"looks,omitempty"`
}

type fileDoc struct {
	V int `json:"v"`
	// Legacy V1 top-level fields (migrated into Bots["default"] on read).
	Buys        []buy            `json:"buys,omitempty"`
	WishlistID  string           `json:"wishlist_id,omitempty"`
	Treats      map[string]int64 `json:"treats,omitempty"`
	TreatSpends int              `json:"treat_spends,omitempty"`
	Avatar      *Avatar          `json:"avatar,omitempty"`
	// V2 per-bot state keyed by normalized bot_id.
	Bots map[string]*botDoc `json:"bots,omitempty"`
}

type buy struct {
	ID         string `json:"id"`
	Price      int    `json:"price"`
	Equipped   bool   `json:"equipped"`
	DecidedBy  string `json:"decided_by,omitempty"`
	Ts         int64  `json:"ts,omitempty"`
	PurchaseID string `json:"purchase_id,omitempty"`
}

// State is the collapsed shop for one bot.
type State struct {
	Owned                 map[string]bool
	Equipped              map[string]bool
	Spent                 int
	RefundedRetiredSlices int
	WishlistID            string
	Treats                map[string]int64
	Avatar                *Avatar
	ControlMode           string
	Purchases             []Purchase
	LookLocked            bool
	LastLookUnixMs        int64
	LastLookClaimCount    int
	LastLookTheme         string
}

func (d *fileDoc) bot(botID string) *botDoc {
	key := NormalizeBotID(botID)
	if d.Bots == nil {
		d.Bots = map[string]*botDoc{}
	}
	b, ok := d.Bots[key]
	if !ok || b == nil {
		b = &botDoc{}
		d.Bots[key] = b
	}
	return b
}

func (d fileDoc) botRead(botID string) botDoc {
	key := NormalizeBotID(botID)
	if d.Bots != nil {
		if b, ok := d.Bots[key]; ok && b != nil {
			return *b
		}
	}
	return botDoc{}
}

// Load reads gear.json for the default baker. A missing file is an empty shop.
func Load(home string) (State, error) {
	return LoadForBot(home, DefaultBotID)
}

// LoadForBot reads gear.json for botID. A missing file or missing bot entry is an empty shop.
func LoadForBot(home, botID string) (State, error) {
	st := emptyState()
	if home == "" {
		return st, nil
	}
	key := NormalizeBotID(botID)
	root, err := os.OpenRoot(home)
	if err != nil {
		if errors.Is(err, fs.ErrNotExist) {
			return st, nil
		}
		return State{}, fmt.Errorf("gear: home: %w", err)
	}
	defer root.Close()
	doc, err := readDoc(root)
	if err != nil {
		return State{}, err
	}
	bdoc := doc.botRead(key)
	if purchaseAuditPending(bdoc) {
		if _, err = ensurePurchaseAudit(home, key); err != nil {
			return State{}, err
		}
		doc, err = readDoc(root)
		if err != nil {
			return State{}, err
		}
		bdoc = doc.botRead(key)
	}
	st = collapse(bdoc)
	if roomFurniturePending(st) {
		return ensureRoomFurniture(home, key)
	}
	st.Avatar = avatarFromBotDoc(bdoc, home, key, st)
	return st, nil
}

// Apply purchases or toggles equip for the default baker. slices is the lifetime award count.
func Apply(ctx context.Context, home, id string, equip bool, slices int) (State, error) {
	return ApplyForBot(ctx, home, DefaultBotID, id, equip, slices)
}

// ApplyForBot purchases or toggles equip for botID. slices is that bot's lifetime award count.
func ApplyForBot(ctx context.Context, home, botID, id string, equip bool, slices int) (State, error) {
	return ApplyWithWalletCounterForBot(ctx, home, botID, id, equip, func() (int, error) {
		return slices, nil
	}, nil)
}

// ApplyWithCounter purchases or toggles equip for the default baker while computing
// the awarded slice count inside the exclusive lock so concurrent purchases cannot overspend.
func ApplyWithCounter(ctx context.Context, home, id string, equip bool, countSlices func() (int, error)) (State, error) {
	return ApplyWithWalletCounterForBot(ctx, home, DefaultBotID, id, equip, countSlices, nil)
}

// ApplyWithWalletCounter is ApplyWithCounter with otherSpent reporting slices
// already spent outside the gear ledger (for example cartridge expansions).
func ApplyWithWalletCounter(ctx context.Context, home, id string, equip bool, countSlices func() (int, error), otherSpent func() (int, error)) (State, error) {
	return ApplyWithWalletCounterForBot(ctx, home, DefaultBotID, id, equip, countSlices, otherSpent)
}

// ApplyWithWalletCounterForBot purchases or toggles equip for botID while computing
// that bot's awarded slices and external spend inside the exclusive lock.
// Buying an unowned item with equip=false unlocks it into owned inventory without
// replacing the currently equipped item in that slot.
func ApplyWithWalletCounterForBot(ctx context.Context, home, botID, id string, equip bool, countSlices func() (int, error), otherSpent func() (int, error)) (State, error) {
	return applyDecisionForBot(ctx, home, botID, id, equip, DecidedByHuman, false, countSlices, otherSpent)
}

// ApplyDecisionForBot records who decided a purchase and enforces the bot's control mode.
func ApplyDecisionForBot(ctx context.Context, home, botID, id string, equip bool, decidedBy string, countSlices func() (int, error), otherSpent func() (int, error)) (State, error) {
	return applyDecisionForBot(ctx, home, botID, id, equip, decidedBy, true, countSlices, otherSpent)
}

func applyDecisionForBot(ctx context.Context, home, botID, id string, equip bool, decidedBy string, guard bool, countSlices func() (int, error), otherSpent func() (int, error)) (State, error) {
	if err := ctx.Err(); err != nil {
		return State{}, fmt.Errorf("gear: %w", err)
	}
	item, err := Lookup(id)
	if err != nil {
		return State{}, fmt.Errorf("%w", ErrUnknown)
	}
	id = item.ID
	if home == "" {
		return State{}, fmt.Errorf("gear: empty home")
	}
	if countSlices == nil {
		return State{}, fmt.Errorf("gear: nil slice counter")
	}
	key := NormalizeBotID(botID)
	decidedBy = NormalizeDecidedBy(decidedBy)

	return withLockedBotDoc(ctx, home, key, func(bdoc *botDoc) error {
		migratePurchaseAudit(bdoc)
		st := collapse(*bdoc)
		owned := st.Owned[id]
		if !owned {
			if guard {
				if err := GuardPurchase(bdoc.ControlMode, decidedBy); err != nil {
					return err
				}
			}
			slices, err := countSlices()
			if err != nil {
				return err
			}
			rank, _, _ := BakerRankFor(slices)
			if rank < item.MinRank {
				return &RankLockedError{RequiredRank: item.MinRank, CurrentRank: rank}
			}
			other, err := readOtherSpent(otherSpent)
			if err != nil {
				return err
			}
			if slices-st.Spent-other < item.Price {
				return fmt.Errorf("%w", ErrInsufficient)
			}
			bdoc.Buys = append(bdoc.Buys, buy{
				ID:         id,
				Price:      item.Price,
				Equipped:   equip,
				DecidedBy:  NormalizeDecidedBy(decidedBy),
				Ts:         time.Now().UnixMilli(),
				PurchaseID: newPurchaseID(id),
			})
			if bdoc.WishlistID == id {
				bdoc.WishlistID = ""
			}
		} else {
			bdoc.Buys = append(bdoc.Buys, buy{ID: id, Price: 0, Equipped: equip})
		}
		unlockOwnedRoomFurniture(bdoc)
		syncAvatarEquip(bdoc)
		return nil
	})
}

func unlockExclusiveFurniture(bdoc *botDoc, room string) {
	st := collapse(*bdoc)
	for _, id := range data.ExclusiveFurniture(room) {
		if st.Owned[id] {
			continue
		}
		if _, err := Lookup(id); err != nil {
			continue
		}
		bdoc.Buys = append(bdoc.Buys, buy{ID: id, Price: 0, Equipped: true})
		st.Owned[id] = true
	}
}

func unlockOwnedRoomFurniture(bdoc *botDoc) {
	st := collapse(*bdoc)
	for _, room := range data.RoomIDs() {
		if st.Owned[room] {
			unlockExclusiveFurniture(bdoc, room)
		}
	}
}

func roomFurniturePending(st State) bool {
	for _, room := range data.RoomIDs() {
		if !st.Owned[room] {
			continue
		}
		for _, id := range data.ExclusiveFurniture(room) {
			if st.Owned[id] {
				continue
			}
			if _, err := Lookup(id); err == nil {
				return true
			}
		}
	}
	return false
}

func ensureRoomFurniture(home, botID string) (State, error) {
	return withLockedBotDoc(context.Background(), home, botID, func(bdoc *botDoc) error {
		unlockOwnedRoomFurniture(bdoc)
		return nil
	})
}

// readOtherSpent returns spend recorded outside the gear ledger, or 0 when nil.
func readOtherSpent(otherSpent func() (int, error)) (int, error) {
	if otherSpent == nil {
		return 0, nil
	}
	other, err := otherSpent()
	if err != nil {
		return 0, err
	}
	if other < 0 {
		other = 0
	}
	return other, nil
}

func syncAvatarEquip(bdoc *botDoc) {
	if bdoc.Avatar == nil {
		return
	}
	st := collapse(*bdoc)
	bdoc.Avatar.EquippedItems = equippedFromGear(st)
	bdoc.Avatar.Stage = equippedRoom(st)
}

func equippedRoom(st State) string {
	for _, id := range data.RoomIDs() {
		if st.Equipped[id] {
			return id
		}
	}
	return "none"
}

// SetWishlist pins an item id to the default baker's wishlist, or clears the pin when itemID is empty.
func SetWishlist(ctx context.Context, home, itemID string) (State, error) {
	return SetWishlistForBot(ctx, home, DefaultBotID, itemID)
}

// SetWishlistForBot pins an item id to botID's wishlist, or clears the pin when itemID is empty.
func SetWishlistForBot(ctx context.Context, home, botID, itemID string) (State, error) {
	if err := ctx.Err(); err != nil {
		return State{}, fmt.Errorf("gear: %w", err)
	}
	if itemID != "" {
		it, err := Lookup(itemID)
		if err != nil {
			return State{}, fmt.Errorf("%w", ErrUnknown)
		}
		itemID = it.ID
	}
	if home == "" {
		return State{}, fmt.Errorf("gear: empty home")
	}
	return withLockedBotDoc(ctx, home, NormalizeBotID(botID), func(bdoc *botDoc) error {
		bdoc.WishlistID = itemID
		return nil
	})
}

// ApplyTreat activates or extends a timed bakery treat using a fixed slice count.
func ApplyTreat(ctx context.Context, home, treatID string, now time.Time, slices int) (State, Treat, error) {
	return ApplyTreatWithCounter(ctx, home, treatID, now, func() (int, error) {
		return slices, nil
	})
}

// ApplyTreatWithCounter atomically spends slices for a bakery treat inside the exclusive lock.
func ApplyTreatWithCounter(ctx context.Context, home, treatID string, now time.Time, countSlices func() (int, error)) (State, Treat, error) {
	return ApplyTreatWithWalletCounterForBot(ctx, home, DefaultBotID, treatID, now, countSlices, nil)
}

// ApplyTreatWithWalletCounter is ApplyTreatWithCounter with otherSpent reporting
// slices already spent outside the gear ledger (for example cartridge expansions).
func ApplyTreatWithWalletCounter(ctx context.Context, home, treatID string, now time.Time, countSlices func() (int, error), otherSpent func() (int, error)) (State, Treat, error) {
	return ApplyTreatWithWalletCounterForBot(ctx, home, DefaultBotID, treatID, now, countSlices, otherSpent)
}

// ApplyTreatWithWalletCounterForBot activates or extends a timed bakery treat for botID.
func ApplyTreatWithWalletCounterForBot(ctx context.Context, home, botID, treatID string, now time.Time, countSlices func() (int, error), otherSpent func() (int, error)) (State, Treat, error) {
	if err := ctx.Err(); err != nil {
		return State{}, Treat{}, fmt.Errorf("gear: %w", err)
	}
	tr, err := LookupTreat(treatID)
	if err != nil {
		return State{}, Treat{}, fmt.Errorf("%w", ErrUnknown)
	}
	if home == "" {
		return State{}, Treat{}, fmt.Errorf("gear: empty home")
	}
	if countSlices == nil {
		return State{}, Treat{}, fmt.Errorf("gear: nil slice counter")
	}
	if now.IsZero() {
		now = time.Now()
	}
	nowMs := now.UnixMilli()
	durMs := int64(tr.DurationHours) * int64(time.Hour/time.Millisecond)
	key := NormalizeBotID(botID)

	st, err := withLockedBotDoc(ctx, home, key, func(bdoc *botDoc) error {
		st := collapse(*bdoc)
		slices, err := countSlices()
		if err != nil {
			return err
		}
		other, err := readOtherSpent(otherSpent)
		if err != nil {
			return err
		}
		if slices-st.Spent-other < tr.Price {
			return fmt.Errorf("%w", ErrInsufficient)
		}
		if bdoc.Treats == nil {
			bdoc.Treats = map[string]int64{}
		}
		base := nowMs
		if cur := bdoc.Treats[treatID]; cur > base {
			base = cur
		}
		bdoc.Treats[treatID] = base + durMs
		bdoc.TreatSpends += tr.Price
		return nil
	})
	if err != nil {
		return State{}, Treat{}, err
	}
	for _, one := range DecorateTreats(st, now) {
		if one.ID == treatID {
			return st, one, nil
		}
	}
	return st, tr, nil
}

func withLockedBotDoc(ctx context.Context, home, botID string, mutate func(bdoc *botDoc) error) (State, error) {
	applyMu.Lock()
	defer applyMu.Unlock()

	if err := os.MkdirAll(home, 0o700); err != nil {
		return State{}, fmt.Errorf("gear: home: %w", err)
	}
	root, err := os.OpenRoot(home)
	if err != nil {
		return State{}, fmt.Errorf("gear: home: %w", err)
	}
	defer root.Close()
	lf, err := root.OpenFile("gear.lock", os.O_RDWR|os.O_CREATE, 0o600)
	if err != nil {
		return State{}, fmt.Errorf("gear: lock: %w", err)
	}
	defer lf.Close()
	if err := lf.Chmod(0o600); err != nil {
		return State{}, fmt.Errorf("gear: lock chmod: %w", err)
	}
	if err := lockExclusive(ctx, lf); err != nil {
		return State{}, err
	}
	defer func() { _ = flockUnlock(int(lf.Fd())) }()

	doc, err := readDoc(root)
	if err != nil {
		return State{}, err
	}
	key := NormalizeBotID(botID)
	bdoc := doc.bot(key)
	if err := mutate(bdoc); err != nil {
		return State{}, err
	}
	// Persist clean V2 per-bot format (legacy top-level fields already migrated into Bots["default"]).
	doc.V = 2
	doc.Buys = nil
	doc.WishlistID = ""
	doc.Treats = nil
	doc.TreatSpends = 0
	doc.Avatar = nil

	body, err := jsonx.Encode(doc)
	if err != nil {
		return State{}, err
	}
	tmp, err := root.OpenFile("gear.json.tmp", os.O_WRONLY|os.O_CREATE|os.O_TRUNC, 0o600)
	if err != nil {
		return State{}, fmt.Errorf("gear: write: %w", err)
	}
	_, werr := tmp.Write(body)
	cerr := tmp.Close()
	if werr != nil || cerr != nil {
		_ = root.Remove("gear.json.tmp")
		return State{}, fmt.Errorf("gear: write: %w", errors.Join(werr, cerr))
	}
	if err := root.Rename("gear.json.tmp", "gear.json"); err != nil {
		return State{}, fmt.Errorf("gear: write: %w", err)
	}
	st := collapse(*bdoc)
	st.Avatar = avatarFromBotDoc(*bdoc, home, key, st)
	return st, nil
}

func emptyState() State {
	return State{Owned: map[string]bool{}, Equipped: map[string]bool{}, Treats: map[string]int64{}, ControlMode: ModeAgentLed, Purchases: []Purchase{}}
}

func readDoc(root *os.Root) (fileDoc, error) {
	f, err := root.Open("gear.json")
	if err != nil {
		if errors.Is(err, fs.ErrNotExist) {
			return fileDoc{V: 2, Bots: map[string]*botDoc{}}, nil
		}
		return fileDoc{}, fmt.Errorf("gear: read: %w", err)
	}
	defer f.Close()
	body, err := io.ReadAll(io.LimitReader(f, 1<<20))
	if err != nil {
		return fileDoc{}, fmt.Errorf("gear: read: %w", err)
	}
	if len(bytes.TrimSpace(body)) == 0 {
		return fileDoc{V: 2, Bots: map[string]*botDoc{}}, nil
	}
	// Tolerate unknown fields from older gear.json schemas without failing load.
	var doc fileDoc
	if err := json.Unmarshal(body, &doc); err != nil {
		return fileDoc{}, fmt.Errorf("gear: decode: %w", err)
	}
	normalized := make(map[string]*botDoc, len(doc.Bots)+1)
	for rawKey, b := range doc.Bots {
		if b == nil {
			continue
		}
		k := NormalizeBotID(rawKey)
		if existing, ok := normalized[k]; !ok || existing == nil {
			normalized[k] = b
		}
	}
	hasLegacy := len(doc.Buys) > 0 || doc.WishlistID != "" || len(doc.Treats) > 0 || doc.TreatSpends > 0 || doc.Avatar != nil
	if hasLegacy {
		if _, ok := normalized[DefaultBotID]; !ok {
			normalized[DefaultBotID] = &botDoc{
				Buys:        doc.Buys,
				WishlistID:  doc.WishlistID,
				Treats:      doc.Treats,
				TreatSpends: doc.TreatSpends,
				Avatar:      doc.Avatar,
			}
		}
	}
	doc.Bots = normalized
	doc.Buys = nil
	doc.WishlistID = ""
	doc.Treats = nil
	doc.TreatSpends = 0
	doc.Avatar = nil
	for _, b := range doc.Bots {
		migrateLegacyGearIDs(b)
	}
	return doc, nil
}

// migrateLegacyGearIDs rewrites persisted catalog ids to the current label slugs.
// Reads still resolve aliases if a file has not been rewritten yet.
func migrateLegacyGearIDs(bdoc *botDoc) {
	if bdoc == nil {
		return
	}
	for i := range bdoc.Buys {
		bdoc.Buys[i].ID = data.CanonicalGearID(bdoc.Buys[i].ID)
	}
	bdoc.WishlistID = data.CanonicalGearID(bdoc.WishlistID)
	if bdoc.Avatar == nil {
		return
	}
	eq := &bdoc.Avatar.EquippedItems
	eq.Hair = data.CanonicalGearID(eq.Hair)
	eq.Eyewear = data.CanonicalGearID(eq.Eyewear)
	eq.NeckTattoo = data.CanonicalGearID(eq.NeckTattoo)
	eq.Clothing = data.CanonicalGearID(eq.Clothing)
	eq.HeldProp = data.CanonicalGearID(eq.HeldProp)
	eq.HeldPropLeft = data.CanonicalGearID(eq.HeldPropLeft)
	eq.Bottoms = data.CanonicalGearID(eq.Bottoms)
}

func wearSlot(it Item) string {
	if ov, ok := data.GearLookup(it.ID); ok && ov.Slot == "eyewear" {
		return "eyewear"
	}
	switch it.Category {
	case "desk_objects":
		return "held_prop"
	case "hobbies":
		return "held_prop_left"
	case "tattoos":
		return "neck_tattoo"
	case "outfits_hats":
		return "hair"
	default:
		return it.Category
	}
}

func collapse(bdoc botDoc) State {
	st := emptyState()
	first := map[string]int{}
	retiredFirst := map[string]int{}
	equippedBySlot := map[string]string{}
	for _, b := range bdoc.Buys {
		id := data.CanonicalGearID(b.ID)
		it, err := Lookup(id)
		if err != nil {
			// Exclude retired/missing-catalog items from Spent so slices are never trapped.
			if _, ok := retiredFirst[id]; !ok && b.Price > 0 {
				retiredFirst[id] = b.Price
				st.RefundedRetiredSlices += b.Price
			}
			continue
		}
		if _, ok := first[id]; !ok {
			first[id] = b.Price
			st.Spent += b.Price
		}
		st.Owned[id] = true
		slot := wearSlot(it)
		if b.Equipped {
			if it.Category != "furniture" {
				if prev, ok := equippedBySlot[slot]; ok && prev != id {
					st.Equipped[prev] = false
				}
				equippedBySlot[slot] = id
			}
			st.Equipped[id] = true
		} else {
			if equippedBySlot[slot] == id {
				delete(equippedBySlot, slot)
			}
			st.Equipped[id] = false
		}
	}
	if bdoc.WishlistID != "" {
		if it, err := Lookup(bdoc.WishlistID); err == nil {
			st.WishlistID = it.ID
		}
	}
	if bdoc.TreatSpends > 0 {
		st.Spent += bdoc.TreatSpends
	}
	for id, exp := range bdoc.Treats {
		if _, err := LookupTreat(id); err == nil && exp > 0 {
			st.Treats[id] = exp
		}
	}
	if bdoc.Avatar != nil {
		cp := *bdoc.Avatar
		st.Avatar = &cp
	}
	st.ControlMode = NormalizeMode(bdoc.ControlMode)
	st.Purchases = append(purchasesFromBuys(bdoc.Buys), lookEvents(bdoc)...)
	st.LookLocked = bdoc.LookLocked
	st.LastLookUnixMs = bdoc.LastLookUnixMs
	st.LastLookClaimCount = bdoc.LastLookClaimCount
	st.LastLookTheme = bdoc.LastLookTheme
	return st
}

func lockExclusive(ctx context.Context, f *os.File) error {
	sleeps := [...]time.Duration{20 * time.Millisecond, 40 * time.Millisecond, 80 * time.Millisecond, 160 * time.Millisecond, 200 * time.Millisecond}
	for attempt := 0; ; attempt++ {
		if err := ctx.Err(); err != nil {
			return fmt.Errorf("gear: lock: %w", err)
		}
		err := flockExclusiveNB(int(f.Fd()))
		if err == nil {
			return nil
		}
		if !errors.Is(err, syscall.EAGAIN) && !errors.Is(err, syscall.EWOULDBLOCK) {
			return fmt.Errorf("gear: lock: %w", err)
		}
		if attempt >= len(sleeps) {
			return fmt.Errorf("%w", ErrBusy)
		}
		timer := time.NewTimer(sleeps[attempt])
		select {
		case <-ctx.Done():
			timer.Stop()
			return fmt.Errorf("gear: lock: %w", ctx.Err())
		case <-timer.C:
		}
	}
}
