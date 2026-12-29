// Package data embeds the lexicon, cake catalog, CC0 avatar portraits, gear overlays, stage plates, and gear sets.
package data

import (
	"embed"
	"encoding/json"
	"fmt"
	"io/fs"
	"sync"
)

//go:embed phrases.json
var phrases []byte

//go:embed cakes.json
var cakes []byte

//go:embed avatars/manifest.json
var avatarManifest []byte

//go:embed avatars/*.png avatars/*/*.png
var avatarPortraits embed.FS

//go:embed gear/manifest.json gear/*/*.png
var gearFS embed.FS

//go:embed stages/manifest.json stages/*.png stages/furniture/*.png stages/living_room/manifest.json stages/bedroom/manifest.json stages/bathroom/manifest.json stages/kitchen/manifest.json
var stageFS embed.FS

//go:embed combos.json
var combosJSON []byte

// AvatarClip is one offline-baked sprite strip.
type AvatarClip struct {
	Frames      int  `json:"frames"`
	FrameWidth  int  `json:"frame_width"`
	FrameHeight int  `json:"frame_height"`
	DurationMS  int  `json:"duration_ms"`
	Loop        bool `json:"loop"`
}

// AvatarAnchorNudge is an optional percent offset for one overlay slot.
// dx/dy win when present; x/y remain as a legacy percent alias.
type AvatarAnchorNudge struct {
	DX    float64 `json:"dx,omitempty"`
	DY    float64 `json:"dy,omitempty"`
	Scale float64 `json:"scale,omitempty"`
	X     float64 `json:"x,omitempty"`
	Y     float64 `json:"y,omitempty"`
}

// AvatarBounds is the median idle-strip alpha box in 256x256 cell pixels.
type AvatarBounds struct {
	MinX        float64 `json:"min_x"`
	MaxX        float64 `json:"max_x"`
	MinY        float64 `json:"min_y"`
	MaxY        float64 `json:"max_y"`
	WidthRatio  float64 `json:"width_ratio"`
	HeightRatio float64 `json:"height_ratio"`
	CenterX     float64 `json:"center_x"`
}

// AvatarCharacter is one vendored CC0 portrait.
type AvatarCharacter struct {
	ID            string                       `json:"id"`
	DisplayName   string                       `json:"display_name"`
	Source        string                       `json:"source"`
	License       string                       `json:"license"`
	Animations    map[string]AvatarClip        `json:"animations,omitempty"`
	AnchorOffsets map[string]AvatarAnchorNudge `json:"anchor_offsets,omitempty"`
	Bounds        *AvatarBounds                `json:"bounds,omitempty"`
	BoundsSource  string                       `json:"bounds_source,omitempty"`
}

type avatarManifestDoc struct {
	Characters []AvatarCharacter `json:"characters"`
}

var (
	avatarOnce sync.Once
	avatarList []AvatarCharacter
	avatarErr  error
)

// Phrases returns the embedded lexicon bytes.
func Phrases() []byte { return phrases }

// Cakes returns the embedded catalog bytes.
// An empty file is a startup error. The program does not invent cakes.
func Cakes() ([]byte, error) {
	if len(cakes) == 0 {
		return nil, fmt.Errorf("data: cakes.json is empty")
	}
	return cakes, nil
}

func loadAvatars() {
	avatarOnce.Do(func() {
		var doc avatarManifestDoc
		if err := json.Unmarshal(avatarManifest, &doc); err != nil {
			avatarErr = fmt.Errorf("data: avatar manifest: %w", err)
			return
		}
		if len(doc.Characters) == 0 {
			avatarErr = fmt.Errorf("data: avatar manifest is empty")
			return
		}
		for _, c := range doc.Characters {
			if c.Bounds != nil && !BoundsOK(*c.Bounds) {
				avatarErr = fmt.Errorf("data: avatar bounds %q", c.ID)
				return
			}
		}
		avatarList = doc.Characters
	})
}

// AvatarCharacters returns the vendored portrait catalog.
func AvatarCharacters() ([]AvatarCharacter, error) {
	loadAvatars()
	if avatarErr != nil {
		return nil, avatarErr
	}
	out := make([]AvatarCharacter, len(avatarList))
	copy(out, avatarList)
	return out, nil
}

// AvatarPortrait returns the embedded PNG for id, or nil if it is missing.
func AvatarPortrait(id string) []byte {
	if id == "" {
		return nil
	}
	b, err := fs.ReadFile(avatarPortraits, "avatars/"+id+".png")
	if err != nil {
		return nil
	}
	return b
}

// AvatarSprite returns one embedded sprite strip, or nil if it is missing.
func AvatarSprite(id, clip string) []byte {
	if id == "" || clip == "" {
		return nil
	}
	b, err := fs.ReadFile(avatarPortraits, "avatars/"+id+"/"+clip+".png")
	if err != nil {
		return nil
	}
	return b
}
