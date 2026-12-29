package svg

import (
	"fmt"
	"strconv"
	"strings"

	"llmcake/data"
	"llmcake/internal/gear"
)

// RenderAvatar draws a voxel-style agent from a validated loadout.
// Markup uses only allowlisted colors and item ids. No names or install ids.
func RenderAvatar(av gear.Avatar) ([]byte, error) {
	st := gear.State{Owned: map[string]bool{}, Equipped: map[string]bool{}}
	for _, id := range []string{
		av.EquippedItems.Hair,
		av.EquippedItems.NeckTattoo,
		av.EquippedItems.Clothing,
		av.EquippedItems.HeldProp,
		av.EquippedItems.HeldPropLeft,
		av.EquippedItems.Bottoms,
	} {
		if id != "" {
			st.Owned[id] = true
		}
	}
	// The SVG draws no room, but ValidateAvatar rejects a stage the synthetic
	// loadout does not own. The caller resolves the stage from owned or equipped
	// rooms, so treat a set stage as owned; unknown stage ids still fail.
	if av.Stage != "" && av.Stage != "none" {
		st.Owned[av.Stage] = true
	}
	if err := gear.ValidateAvatar(av, st, 1<<30); err != nil {
		return nil, err
	}

	skin := av.ProfileConfig.Skin
	hair := av.ProfileConfig.Hair
	bg := av.ProfileConfig.BG
	nudge := float64(seedShift(av.Seed))

	leg := "#5c4a3a"
	shoe := "#241824"
	shirt := "#f4e1c1"

	var b strings.Builder
	b.WriteString(`<?xml version="1.0" encoding="UTF-8"?>`)
	b.WriteString(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 176" role="img">`)
	fmt.Fprintf(&b, `<rect x="0" y="0" width="160" height="176" fill="%s"/>`, bg)
	fmt.Fprintf(&b, `<ellipse cx="80" cy="160" rx="40" ry="7" fill="%s" opacity="0.16"/>`, ink)

	// Connected chibi voxel: back arm, legs, torso, front arm, head, hair.
	isoCube(&b, 108, 90+nudge, 9, 4.5, 26, shirt)
	isoCube(&b, 108, 112+nudge, 8, 4, 10, skin)

	isoCube(&b, 70, 122, 10, 5, 22, leg)
	isoCube(&b, 90, 122, 10, 5, 22, leg)
	isoCube(&b, 70, 142, 10, 5, 6, shoe)
	isoCube(&b, 90, 142, 10, 5, 6, shoe)

	isoCube(&b, 80, 78, 22, 11, 36, shirt)

	isoCube(&b, 52, 92+nudge, 9, 4.5, 26, shirt)
	isoCube(&b, 52, 114+nudge, 8, 4, 10, skin)

	isoCube(&b, 80, 60, 6, 3, 6, skin)
	drawTattoo(&b, av.EquippedItems.NeckTattoo)

	isoCube(&b, 80, 32, 24, 12, 30, skin)
	drawFace(&b, 80, 32, int(nudge))
	drawHair(&b, av.EquippedItems.Hair, hair)
	drawProp(&b, av.EquippedItems.HeldProp, 126)
	drawProp(&b, av.EquippedItems.HeldPropLeft, 34)

	b.WriteString(`</svg>`)
	return []byte(b.String()), nil
}

func seedShift(seed string) int {
	if seed == "" {
		return 0
	}
	n := 0
	for i := 0; i < len(seed); i++ {
		n += int(seed[i])
	}
	return (n % 3) - 1
}

func isoCube(b *strings.Builder, cx, cy, hw, hh, ht float64, fill string) {
	top := shade(fill, 26)
	left := fill
	right := shade(fill, -28)
	fmt.Fprintf(b, `<polygon points="%s" fill="%s" stroke="%s" stroke-width="1.7" stroke-linejoin="round"/>`,
		pts(cx, cy-hh, cx+hw, cy, cx, cy+hh, cx-hw, cy), top, ink)
	fmt.Fprintf(b, `<polygon points="%s" fill="%s" stroke="%s" stroke-width="1.7" stroke-linejoin="round"/>`,
		pts(cx-hw, cy, cx, cy+hh, cx, cy+hh+ht, cx-hw, cy+ht), left, ink)
	fmt.Fprintf(b, `<polygon points="%s" fill="%s" stroke="%s" stroke-width="1.7" stroke-linejoin="round"/>`,
		pts(cx+hw, cy, cx, cy+hh, cx, cy+hh+ht, cx+hw, cy+ht), right, ink)
}

func pts(vals ...float64) string {
	var b strings.Builder
	for i := 0; i+1 < len(vals); i += 2 {
		if i > 0 {
			b.WriteByte(' ')
		}
		b.WriteString(trimFloat(vals[i]))
		b.WriteByte(',')
		b.WriteString(trimFloat(vals[i+1]))
	}
	return b.String()
}

func trimFloat(v float64) string {
	return strconv.FormatFloat(v, 'f', 1, 64)
}

func drawFace(b *strings.Builder, cx, cy float64, nudge int) {
	ex := cx - 13 + float64(nudge)
	fmt.Fprintf(b, `<rect x="%s" y="%s" width="5.5" height="6.5" rx="0.6" fill="%s"/>`, trimFloat(ex), trimFloat(cy+12), ink)
	fmt.Fprintf(b, `<rect x="%s" y="%s" width="5.5" height="6.5" rx="0.6" fill="%s"/>`, trimFloat(ex+10), trimFloat(cy+14), ink)
	fmt.Fprintf(b, `<rect x="%s" y="%s" width="2.2" height="2.2" fill="%s"/>`, trimFloat(ex+1.2), trimFloat(cy+13.2), paper)
	fmt.Fprintf(b, `<rect x="%s" y="%s" width="2.2" height="2.2" fill="%s"/>`, trimFloat(ex+11.2), trimFloat(cy+15.2), paper)
	fmt.Fprintf(b, `<rect x="%s" y="%s" width="8" height="2.2" rx="0.4" fill="%s"/>`, trimFloat(ex+3), trimFloat(cy+23), ink)
	fmt.Fprintf(b, `<rect x="%s" y="%s" width="4" height="2.6" fill="#e07a8a"/>`, trimFloat(ex-3.5), trimFloat(cy+20))
}

func drawHair(b *strings.Builder, id, hair string) {
	id = data.CanonicalGearID(id)
	isoCube(b, 80, 22, 25, 12.5, 18, hair)
	isoCube(b, 62, 32, 8, 4, 16, hair)
	isoCube(b, 98, 30, 8, 4, 12, hair)
	isoCube(b, 72, 36, 7, 3.5, 8, hair)
	switch id {
	case "snowflake-beanie":
		isoCube(b, 80, 4, 20, 10, 16, "#f8ecd0")
		isoCube(b, 80, 16, 23, 11.5, 5, "#f8ecd0")
	case "baseball-cap":
		isoCube(b, 80, 10, 18, 9, 10, "#3868b0")
		isoCube(b, 80, 18, 22, 11, 4, "#7c5838")
		isoCube(b, 80, 6, 3, 1.5, 3, "#f8ecd0")
	case "round-glasses":
		isoCube(b, 68, 44, 6, 3, 6, "#7c5838")
		isoCube(b, 92, 44, 6, 3, 6, "#7c5838")
		isoCube(b, 68, 44, 4, 2, 4, "#2ec4ff")
		isoCube(b, 92, 44, 4, 2, 4, "#2ec4ff")
	case "cowboy-hat":
		isoCube(b, 80, 10, 16, 8, 10, "#f8ecd0")
		isoCube(b, 80, 18, 22, 11, 4, "#7c5838")
	case "rainbow-cap":
		isoCube(b, 80, 16, 22, 11, 4, "#3868b0")
	case "candy-stripe-top-hat":
		isoCube(b, 80, 16, 20, 10, 6, "#4070b8")
		isoCube(b, 98, 18, 4, 2, 6, "#7c5838")
	case "trapper-hat":
		isoCube(b, 80, 6, 16, 8, 12, "#f8ecd0")
		isoCube(b, 80, 16, 18, 9, 3, "#d4a840")
	case "elf-hat":
		isoCube(b, 84, 10, 18, 9, 8, "#28447c")
		isoCube(b, 80, 6, 3, 1.5, 3, "#7c5838")
	case "jester-hat":
		isoCube(b, 62, 12, 5, 2.5, 10, "#e8d098")
		isoCube(b, 98, 12, 5, 2.5, 10, "#e8d098")
		isoCube(b, 80, 16, 18, 9, 3, "#f8ecd0")
	case "rainbow-hat":
		isoCube(b, 80, 4, 8, 4, 16, "#d4a840")
	case "top-hat":
		isoCube(b, 80, 8, 18, 9, 12, "#f8ecd0")
		isoCube(b, 80, 4, 3, 1.5, 3, "#d4a840")
	case "crown":
		isoCube(b, 80, 8, 18, 9, 8, "#d4a840")
	case "nap-mask":
		isoCube(b, 80, 42, 16, 8, 6, "#f8ecd0")
		isoCube(b, 72, 44, 3, 1.5, 2, "#201c28")
		isoCube(b, 88, 44, 3, 1.5, 2, "#201c28")
	case "pixel-shades":
		isoCube(b, 68, 44, 7, 3.5, 6, "#201c28")
		isoCube(b, 92, 44, 7, 3.5, 6, "#201c28")
		isoCube(b, 66, 43, 2, 1, 1, "#2ec4ff")
		isoCube(b, 90, 43, 2, 1, 1, "#2ec4ff")
	case "safety-goggles":
		isoCube(b, 80, 44, 18, 9, 3, "#f8ecd0")
		isoCube(b, 68, 44, 7, 3.5, 6, "#d4a840")
		isoCube(b, 92, 44, 7, 3.5, 6, "#d4a840")
		isoCube(b, 68, 44, 4, 2, 3, "#2ec4ff")
		isoCube(b, 92, 44, 4, 2, 3, "#2ec4ff")
	case "arcade-visor-lens":
		isoCube(b, 80, 44, 18, 9, 5, "#2ec4ff")
	case "heart-frames":
		isoCube(b, 68, 44, 6, 3, 6, "#ff5c94")
		isoCube(b, 92, 44, 6, 3, 6, "#ff5c94")
		isoCube(b, 68, 44, 3, 1.5, 3, "#a8dcec")
		isoCube(b, 92, 44, 3, 1.5, 3, "#a8dcec")
	case "gold-monocle":
		isoCube(b, 92, 44, 6, 3, 6, "#d4a840")
		isoCube(b, 92, 44, 3, 1.5, 3, "#2ec4ff")
	case "diner-aviators":
		isoCube(b, 68, 44, 7, 3.5, 6, "#d4a840")
		isoCube(b, 92, 44, 7, 3.5, 6, "#d4a840")
		isoCube(b, 68, 45, 5, 2.5, 4, "#7c5838")
		isoCube(b, 92, 45, 5, 2.5, 4, "#7c5838")
	}
}

func drawTattoo(b *strings.Builder, id string) {
}

func drawProp(b *strings.Builder, id string, x float64) {
	if id == "" {
		return
	}
	isoCube(b, x, 120, 5, 2.5, 8, "#c9a227")
}

func shade(hex string, delta int) string {
	if len(hex) != 7 || hex[0] != '#' {
		return hex
	}
	r, err1 := strconv.ParseUint(hex[1:3], 16, 8)
	g, err2 := strconv.ParseUint(hex[3:5], 16, 8)
	bl, err3 := strconv.ParseUint(hex[5:7], 16, 8)
	if err1 != nil || err2 != nil || err3 != nil {
		return hex
	}
	return fmt.Sprintf("#%02x%02x%02x", clampByte(int(r)+delta), clampByte(int(g)+delta), clampByte(int(bl)+delta))
}

func clampByte(v int) int {
	if v < 0 {
		return 0
	}
	if v > 255 {
		return 255
	}
	return v
}
