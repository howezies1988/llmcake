package data

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io/fs"
	"path"
	"regexp"
	"strings"
	"sync"
)

// OverlaySlots is the allowlisted PNG overlay slot order.
var OverlaySlots = []string{"head", "eyewear", "neck", "hand", "feet"}

var (
	gearSKU      = regexp.MustCompile(`^[a-z0-9]+(?:[_-][a-z0-9]+)*$`)
	gearFileName = regexp.MustCompile(`^[a-z0-9]+(?:[_-][a-z0-9]+)*\.png$`)
	pngMagic     = []byte("\x89PNG\r\n\x1a\n")
)

// GearItem is one drop-in overlay from data/gear/manifest.json.
type GearItem struct {
	SKU          string  `json:"sku"`
	Label        string  `json:"label"`
	Slot         string  `json:"slot"`
	File         string  `json:"file"`
	License      string  `json:"license"`
	Source       string  `json:"source"`
	Scale        float64 `json:"scale"`
	OffsetX      float64 `json:"offset_x"`
	OffsetY      float64 `json:"offset_y"`
	RotationDeg  float64 `json:"rotation_deg"`
	Price        int     `json:"price,omitempty"`
	Rarity       string  `json:"rarity,omitempty"`
	Category     string  `json:"category,omitempty"`
	MinRank      int     `json:"min_rank,omitempty"`
	Blurb        string  `json:"blurb,omitempty"`
	WardrobeSlot string  `json:"wardrobe_slot,omitempty"`
}

// GearShop is shop metadata derived from an overlay manifest row.
type GearShop struct {
	SKU          string
	Label        string
	URL          string
	Price        int
	Rarity       string
	Category     string
	MinRank      int
	Blurb        string
	WardrobeSlot string
}

// GearPublic is the sanitized catalog row served to the UI.
type GearPublic struct {
	SKU         string  `json:"sku"`
	Label       string  `json:"label"`
	Slot        string  `json:"slot"`
	URL         string  `json:"url"`
	Scale       float64 `json:"scale"`
	OffsetX     float64 `json:"offset_x"`
	OffsetY     float64 `json:"offset_y"`
	RotationDeg float64 `json:"rotation_deg"`
}

type gearManifestDoc struct {
	Version int        `json:"version"`
	Items   []GearItem `json:"items"`
}

var (
	gearOnce   sync.Once
	gearItems  []GearItem
	gearBySKU  map[string]GearItem
	gearByFile map[string]GearItem
	gearErr    error
)

func gearLicenseOK(license string) bool {
	switch license {
	case "CC0-1.0", "CC-BY-4.0", "RehanDev Tools License", "RehanDev Hats License":
		return true
	default:
		return false
	}
}

func overlaySlotOK(slot string) bool {
	for _, have := range OverlaySlots {
		if have == slot {
			return true
		}
	}
	return false
}

// OverlaySlotOK reports whether slot is an allowlisted overlay slot.
func OverlaySlotOK(slot string) bool {
	return overlaySlotOK(slot)
}

// GearFileNameOK reports whether filename is a safe overlay PNG basename.
func GearFileNameOK(filename string) bool {
	return gearFileName.MatchString(filename)
}

func loadGear() {
	gearOnce.Do(func() {
		raw, err := fs.ReadFile(gearFS, "gear/manifest.json")
		if err != nil {
			gearErr = fmt.Errorf("data: gear manifest: %w", err)
			return
		}
		var doc gearManifestDoc
		if err := json.Unmarshal(raw, &doc); err != nil {
			gearErr = fmt.Errorf("data: gear manifest: %w", err)
			return
		}
		if doc.Version != 1 {
			gearErr = fmt.Errorf("data: gear manifest version %d", doc.Version)
			return
		}
		bySKU := map[string]GearItem{}
		byFile := map[string]GearItem{}
		items := make([]GearItem, 0, len(doc.Items))
		for _, it := range doc.Items {
			if err := validateGearItem(it); err != nil {
				gearErr = err
				return
			}
			if it.Scale == 0 {
				it.Scale = 1
			}
			if _, dup := bySKU[it.SKU]; dup {
				gearErr = fmt.Errorf("data: duplicate gear sku %q", it.SKU)
				return
			}
			png, err := fs.ReadFile(gearFS, "gear/"+it.File)
			if err != nil || len(png) < 8 || !bytes.Equal(png[:8], pngMagic) {
				gearErr = fmt.Errorf("data: gear png %s", it.File)
				return
			}
			bySKU[it.SKU] = it
			byFile[it.Slot+"/"+path.Base(it.File)] = it
			items = append(items, it)
		}
		gearItems = items
		gearBySKU = bySKU
		gearByFile = byFile
		for old, next := range GearAliases() {
			if _, ok := bySKU[next]; !ok {
				gearErr = fmt.Errorf("data: gear alias %q -> missing %q", old, next)
				return
			}
			if _, ok := bySKU[old]; ok {
				gearErr = fmt.Errorf("data: gear alias %q is still a catalog sku", old)
				return
			}
		}
	})
}

func validateGearItem(it GearItem) error {
	if !gearSKU.MatchString(it.SKU) || it.Label == "" || !overlaySlotOK(it.Slot) {
		return fmt.Errorf("data: gear item %q", it.SKU)
	}
	if !gearLicenseOK(it.License) || it.Source == "" {
		return fmt.Errorf("data: gear license %q", it.SKU)
	}
	if strings.Contains(it.File, "..") || strings.ContainsAny(it.File, `\`) {
		return fmt.Errorf("data: gear file %q", it.File)
	}
	dir, base := path.Split(it.File)
	if dir != it.Slot+"/" || !gearFileName.MatchString(base) {
		return fmt.Errorf("data: gear file %q", it.File)
	}
	return nil
}

func gearPublic(it GearItem) GearPublic {
	scale := it.Scale
	if scale == 0 {
		scale = 1
	}
	return GearPublic{
		SKU:         it.SKU,
		Label:       it.Label,
		Slot:        it.Slot,
		URL:         "/v1/gear/" + it.Slot + "/" + path.Base(it.File),
		Scale:       scale,
		OffsetX:     it.OffsetX,
		OffsetY:     it.OffsetY,
		RotationDeg: it.RotationDeg,
	}
}

// GearCatalog returns the sanitized overlay catalog.
func GearCatalog() ([]GearPublic, error) {
	loadGear()
	if gearErr != nil {
		return nil, gearErr
	}
	out := make([]GearPublic, len(gearItems))
	for i, it := range gearItems {
		out[i] = gearPublic(it)
	}
	return out, nil
}

// GearShopListings returns shop rows for every overlay SKU.
func GearShopListings() []GearShop {
	loadGear()
	if gearErr != nil {
		return nil
	}
	out := make([]GearShop, 0, len(gearItems))
	for _, it := range gearItems {
		out = append(out, gearShop(it))
	}
	return out
}

func gearShop(it GearItem) GearShop {
	price := it.Price
	if price <= 0 {
		price = 3
	}
	minRank := it.MinRank
	if minRank <= 0 {
		minRank = 1
	}
	rarity := it.Rarity
	if rarity == "" {
		rarity = "common"
	}
	category := it.Category
	if !shopCategoryOK(category) {
		category = defaultShopCategory(it.Slot)
	}
	wardrobe := it.WardrobeSlot
	if !wardrobeSlotOK(wardrobe) {
		wardrobe = defaultWardrobeSlot(it.Slot)
	}
	blurb := it.Blurb
	if blurb == "" {
		blurb = it.Label + " overlay."
	}
	return GearShop{
		SKU:          it.SKU,
		Label:        it.Label,
		URL:          "/v1/gear/" + it.Slot + "/" + path.Base(it.File),
		Price:        price,
		Rarity:       rarity,
		Category:     category,
		MinRank:      minRank,
		Blurb:        blurb,
		WardrobeSlot: wardrobe,
	}
}

func shopCategoryOK(category string) bool {
	switch category {
	case "outfits_hats", "desk_objects", "hobbies":
		return true
	default:
		return false
	}
}

func wardrobeSlotOK(slot string) bool {
	switch slot {
	case "hair", "eyewear", "neck_tattoo", "clothing", "held_prop", "held_prop_left", "bottoms":
		return true
	default:
		return false
	}
}

func defaultShopCategory(slot string) string {
	switch slot {
	case "hand":
		return "hobbies"
	default:
		return "outfits_hats"
	}
}

func defaultWardrobeSlot(slot string) string {
	switch slot {
	case "head":
		return "hair"
	case "eyewear":
		return "eyewear"
	case "neck":
		return "clothing"
	case "feet":
		return "bottoms"
	default:
		return "held_prop"
	}
}

// GearLookup returns overlay metadata for sku.
func GearLookup(sku string) (GearPublic, bool) {
	loadGear()
	if gearErr != nil || sku == "" {
		return GearPublic{}, false
	}
	sku = CanonicalGearID(sku)
	it, ok := gearBySKU[sku]
	if !ok {
		return GearPublic{}, false
	}
	return gearPublic(it), true
}

// GearPNG returns the embedded overlay PNG for slot/filename.
func GearPNG(slot, filename string) []byte {
	loadGear()
	if gearErr != nil || !overlaySlotOK(slot) || !gearFileName.MatchString(filename) {
		return nil
	}
	it, ok := gearByFile[slot+"/"+filename]
	if !ok {
		return nil
	}
	b, err := fs.ReadFile(gearFS, "gear/"+it.File)
	if err != nil {
		return nil
	}
	return b
}
