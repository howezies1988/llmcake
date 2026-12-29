package data

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io/fs"
	"regexp"
	"sync"
)

var stageID = regexp.MustCompile(`^[a-z0-9]+(?:_[a-z0-9]+)*$`)
var furnitureID = regexp.MustCompile(`^[a-z0-9]+(?:-[a-z0-9]+)*$`)

// Stage is one baked room plate. File is empty for the plain stage.
type Stage struct {
	ID     string `json:"id"`
	Label  string `json:"label"`
	File   string `json:"file,omitempty"`
	Width  int    `json:"width,omitempty"`
	Height int    `json:"height,omitempty"`
}

// StagePublic is the catalog row served to the UI.
type StagePublic struct {
	ID     string `json:"id"`
	Label  string `json:"label"`
	URL    string `json:"url,omitempty"`
	Width  int    `json:"width,omitempty"`
	Height int    `json:"height,omitempty"`
}

// Furniture is one cropped room object.
type Furniture struct {
	ID      string   `json:"id"`
	Label   string   `json:"label"`
	File    string   `json:"file"`
	Width   int      `json:"width"`
	Height  int      `json:"height"`
	Rooms   []string `json:"rooms"`
	X       float64  `json:"x"`
	Y       float64  `json:"y"`
	Fixture bool     `json:"fixture,omitempty"`
}

// FurnitureSlot is a percent box on one room plate.
type FurnitureSlot struct {
	Left    float64 `json:"left"`
	Top     float64 `json:"top"`
	Width   float64 `json:"width"`
	Height  float64 `json:"height"`
	BottomY float64 `json:"bottom_y,omitempty"`
	Anchor  string  `json:"anchor"`
	Z       int     `json:"z"`
}

// FurniturePublic is the catalog row served to the UI.
type FurniturePublic struct {
	ID      string                   `json:"id"`
	Label   string                   `json:"label"`
	URL     string                   `json:"url"`
	Width   int                      `json:"width"`
	Height  int                      `json:"height"`
	Rooms   []string                 `json:"rooms"`
	X       float64                  `json:"x"`
	Y       float64                  `json:"y"`
	Fixture bool                     `json:"fixture,omitempty"`
	Slots   map[string]FurnitureSlot `json:"slots,omitempty"`
}

type stageManifestDoc struct {
	Version   int         `json:"version"`
	Source    string      `json:"source"`
	License   string      `json:"license"`
	Stages    []Stage     `json:"stages"`
	Furniture []Furniture `json:"furniture"`
}

var (
	stageOnce     sync.Once
	stageList     []Stage
	stageByID     map[string]Stage
	furnitureList []Furniture
	furnitureByID map[string]Furniture
	roomSlots     map[string]map[string]FurnitureSlot
	stageLayouts  map[string]StageLayout
	stageErr      error
)

func loadStages() {
	stageOnce.Do(func() {
		raw, err := fs.ReadFile(stageFS, "stages/manifest.json")
		if err != nil {
			stageErr = fmt.Errorf("data: stage manifest: %w", err)
			return
		}
		var doc stageManifestDoc
		if err := json.Unmarshal(raw, &doc); err != nil {
			stageErr = fmt.Errorf("data: stage manifest: %w", err)
			return
		}
		if doc.Version != 1 || doc.Source != "bitglow" || doc.License != "Bitglow Asset License" {
			stageErr = fmt.Errorf("data: stage manifest header")
			return
		}
		if len(doc.Stages) == 0 {
			stageErr = fmt.Errorf("data: stage manifest is empty")
			return
		}
		byID := map[string]Stage{}
		for _, st := range doc.Stages {
			if !stageID.MatchString(st.ID) || st.Label == "" {
				stageErr = fmt.Errorf("data: stage %q", st.ID)
				return
			}
			if _, dup := byID[st.ID]; dup {
				stageErr = fmt.Errorf("data: duplicate stage %q", st.ID)
				return
			}
			if st.ID == "none" {
				if st.File != "" {
					stageErr = fmt.Errorf("data: none stage file")
					return
				}
			} else {
				if st.File != st.ID+".png" || st.Width < 1 || st.Height < 1 {
					stageErr = fmt.Errorf("data: stage file %q", st.ID)
					return
				}
				wantW, wantH := 512, 290
				if st.ID == "none" {
					wantH = 512
				}
				if st.Width != wantW || st.Height != wantH {
					stageErr = fmt.Errorf("data: stage file %q", st.ID)
					return
				}
				png, err := fs.ReadFile(stageFS, "stages/"+st.File)
				if err != nil || len(png) < 24 || !bytes.Equal(png[:8], pngMagic) {
					stageErr = fmt.Errorf("data: stage png %s", st.File)
					return
				}
				w, h := stagePNGSize(png)
				if w != st.Width || h != st.Height {
					stageErr = fmt.Errorf("data: stage size %s %dx%d", st.ID, w, h)
					return
				}
			}
			byID[st.ID] = st
		}
		if _, ok := byID["none"]; !ok {
			stageErr = fmt.Errorf("data: missing none stage")
			return
		}
		furnByID := map[string]Furniture{}
		for _, it := range doc.Furniture {
			if !furnitureID.MatchString(it.ID) || it.Label == "" {
				stageErr = fmt.Errorf("data: furniture %q", it.ID)
				return
			}
			if _, dup := furnByID[it.ID]; dup {
				stageErr = fmt.Errorf("data: duplicate furniture %q", it.ID)
				return
			}
			if it.File != "furniture/"+it.ID+".png" || it.Width < 1 || it.Height < 1 {
				stageErr = fmt.Errorf("data: furniture file %q", it.ID)
				return
			}
			if len(it.Rooms) == 0 {
				stageErr = fmt.Errorf("data: furniture rooms %q", it.ID)
				return
			}
			for _, room := range it.Rooms {
				if room == "none" || byID[room].ID == "" {
					stageErr = fmt.Errorf("data: furniture room %q %q", it.ID, room)
					return
				}
			}
			if it.X < 0 || it.X > 100 || it.Y < 0 || it.Y > 100 {
				stageErr = fmt.Errorf("data: furniture slot %q", it.ID)
				return
			}
			png, err := fs.ReadFile(stageFS, "stages/"+it.File)
			if err != nil || len(png) < 24 || !bytes.Equal(png[:8], pngMagic) {
				stageErr = fmt.Errorf("data: furniture png %s", it.File)
				return
			}
			w, h := stagePNGSize(png)
			if w != it.Width || h != it.Height {
				stageErr = fmt.Errorf("data: furniture size %s %dx%d", it.ID, w, h)
				return
			}
			furnByID[it.ID] = it
		}
		if len(furnByID) == 0 {
			stageErr = fmt.Errorf("data: furniture catalog is empty")
			return
		}
		slots, err := loadLivingRoomSlots(furnByID)
		if err != nil {
			stageErr = err
			return
		}
		if err := loadBedroomSlots(furnByID, slots); err != nil {
			stageErr = err
			return
		}
		if err := loadBathroomSlots(furnByID, slots); err != nil {
			stageErr = err
			return
		}
		if err := loadKitchenSlots(furnByID, slots); err != nil {
			stageErr = err
			return
		}
		stageList = doc.Stages
		stageByID = byID
		furnitureList = doc.Furniture
		furnitureByID = furnByID
		roomSlots = slots
		if stageLayouts == nil {
			stageLayouts = map[string]StageLayout{}
		}
	})
}

// StageLight is one CSS halo anchor on a room plate, in percent of the plate.
type StageLight struct {
	ID     string  `json:"id,omitempty"`
	X      float64 `json:"x"`
	Y      float64 `json:"y"`
	Radius float64 `json:"radius"`
	Kind   string  `json:"kind"`
}

// StageLayout is the plate datums, default avatar stand, and light anchors for one room.
type StageLayout struct {
	Datums StageDatums  `json:"datums"`
	Avatar StageAvatar  `json:"avatar"`
	Lights []StageLight `json:"lights,omitempty"`
}

// StageDatums are normalized plate seams, 0 at the top of the inner frame.
type StageDatums struct {
	WallTopY     float64 `json:"wall_top_y"`
	WainscotTopY float64 `json:"wainscot_top_y,omitempty"`
	FloorY       float64 `json:"floor_y"`
	FloorBottomY float64 `json:"floor_bottom_y"`
}

// StageAvatar is the default standing point on a room plate.
type StageAvatar struct {
	Left    float64 `json:"left"`
	BottomY float64 `json:"bottom_y"`
}

type livingRoomDoc struct {
	ID     string `json:"id"`
	Datums struct {
		WallTopY     float64 `json:"wall_top_y"`
		WainscotTopY float64 `json:"wainscot_top_y"`
		FloorY       float64 `json:"floor_y"`
		FloorBottomY float64 `json:"floor_bottom_y"`
	} `json:"datums"`
	Avatar struct {
		Left    float64 `json:"left"`
		BottomY float64 `json:"bottom_y"`
	} `json:"avatar"`
	Objects []struct {
		ID      string  `json:"id"`
		Left    float64 `json:"left"`
		Top     float64 `json:"top"`
		Width   float64 `json:"width"`
		Height  float64 `json:"height"`
		BottomY float64 `json:"bottom_y"`
		Anchor  string  `json:"anchor"`
		Z       int     `json:"z"`
	} `json:"objects"`
	Lights []StageLight `json:"lights"`
}

func roomLayoutFromDoc(doc livingRoomDoc) StageLayout {
	return StageLayout{
		Datums: StageDatums{
			WallTopY:     doc.Datums.WallTopY,
			WainscotTopY: doc.Datums.WainscotTopY,
			FloorY:       doc.Datums.FloorY,
			FloorBottomY: doc.Datums.FloorBottomY,
		},
		Avatar: StageAvatar{Left: doc.Avatar.Left, BottomY: doc.Avatar.BottomY},
		Lights: append([]StageLight(nil), doc.Lights...),
	}
}

func validateRoomLights(room string, lights []StageLight, furn map[string]Furniture) error {
	if len(lights) == 0 {
		return fmt.Errorf("data: %s lights", room)
	}
	seen := map[string]bool{}
	for _, light := range lights {
		if light.Kind != "hearth" && light.Kind != "lamp" && light.Kind != "string" {
			return fmt.Errorf("data: %s light kind %q", room, light.Kind)
		}
		if light.X < 0 || light.X > 100 || light.Y < 0 || light.Y > 100 {
			return fmt.Errorf("data: %s light position %q", room, light.ID)
		}
		if light.Radius <= 0 || light.Radius > 40 {
			return fmt.Errorf("data: %s light radius %q", room, light.ID)
		}
		if light.ID == "" {
			continue
		}
		if seen[light.ID] {
			return fmt.Errorf("data: %s duplicate light %q", room, light.ID)
		}
		seen[light.ID] = true
		it, ok := furn[light.ID]
		if !ok {
			return fmt.Errorf("data: %s light %q", room, light.ID)
		}
		allowed := false
		for _, id := range it.Rooms {
			if id == room {
				allowed = true
				break
			}
		}
		if !allowed {
			return fmt.Errorf("data: %s light room %q", room, light.ID)
		}
	}
	return nil
}

func storeRoomLayout(room string, doc livingRoomDoc, furn map[string]Furniture) error {
	if err := validateRoomLights(room, doc.Lights, furn); err != nil {
		return err
	}
	if doc.Avatar.Left <= 0 || doc.Avatar.Left > 100 || doc.Avatar.BottomY <= 0 || doc.Avatar.BottomY > 100 {
		return fmt.Errorf("data: %s avatar", room)
	}
	if stageLayouts == nil {
		stageLayouts = map[string]StageLayout{}
	}
	stageLayouts[room] = roomLayoutFromDoc(doc)
	return nil
}

func loadLivingRoomSlots(furn map[string]Furniture) (map[string]map[string]FurnitureSlot, error) {
	raw, err := fs.ReadFile(stageFS, "stages/living_room/manifest.json")
	if err != nil {
		return nil, fmt.Errorf("data: living room manifest: %w", err)
	}
	var doc livingRoomDoc
	if err := json.Unmarshal(raw, &doc); err != nil {
		return nil, fmt.Errorf("data: living room manifest: %w", err)
	}
	if doc.ID != "living_room" || len(doc.Objects) == 0 {
		return nil, fmt.Errorf("data: living room manifest header")
	}
	if doc.Datums.WainscotTopY != 0.225 || doc.Datums.FloorY != 0.435 {
		return nil, fmt.Errorf("data: living room datums")
	}
	if doc.Avatar.Left <= 0 || doc.Avatar.Left > 100 || doc.Avatar.BottomY <= 0 || doc.Avatar.BottomY > 100 {
		return nil, fmt.Errorf("data: living room avatar")
	}
	if err := validateRoomLights("living_room", doc.Lights, furn); err != nil {
		return nil, err
	}
	stageLayouts = map[string]StageLayout{
		"living_room": roomLayoutFromDoc(doc),
	}
	out := map[string]map[string]FurnitureSlot{}
	for _, obj := range doc.Objects {
		it, ok := furn[obj.ID]
		if !ok {
			return nil, fmt.Errorf("data: living room object %q", obj.ID)
		}
		allowed := false
		for _, room := range it.Rooms {
			if room == "living_room" {
				allowed = true
				break
			}
		}
		if !allowed {
			return nil, fmt.Errorf("data: living room object room %q", obj.ID)
		}
		if obj.Width <= 0 || obj.Height <= 0 || obj.Left < 0 || obj.Top < 0 || obj.Left > 100 || obj.Top > 100 {
			return nil, fmt.Errorf("data: living room slot %q", obj.ID)
		}
		if obj.Anchor != "bottom" && obj.Anchor != "center" {
			return nil, fmt.Errorf("data: living room anchor %q", obj.ID)
		}
		if out[obj.ID] == nil {
			out[obj.ID] = map[string]FurnitureSlot{}
		}
		out[obj.ID]["living_room"] = FurnitureSlot{
			Left:    obj.Left,
			Top:     obj.Top,
			Width:   obj.Width,
			Height:  obj.Height,
			BottomY: obj.BottomY,
			Anchor:  obj.Anchor,
			Z:       obj.Z,
		}
	}
	return out, nil
}

func loadBedroomSlots(furn map[string]Furniture, out map[string]map[string]FurnitureSlot) error {
	raw, err := fs.ReadFile(stageFS, "stages/bedroom/manifest.json")
	if err != nil {
		return fmt.Errorf("data: bedroom manifest: %w", err)
	}
	var doc livingRoomDoc
	if err := json.Unmarshal(raw, &doc); err != nil {
		return fmt.Errorf("data: bedroom manifest: %w", err)
	}
	if doc.ID != "bedroom" || len(doc.Objects) == 0 {
		return fmt.Errorf("data: bedroom manifest header")
	}
	if err := storeRoomLayout("bedroom", doc, furn); err != nil {
		return err
	}
	for _, obj := range doc.Objects {
		it, ok := furn[obj.ID]
		if !ok {
			return fmt.Errorf("data: bedroom object %q", obj.ID)
		}
		allowed := false
		for _, room := range it.Rooms {
			if room == "bedroom" {
				allowed = true
				break
			}
		}
		if !allowed {
			return fmt.Errorf("data: bedroom object room %q", obj.ID)
		}
		if obj.Width <= 0 || obj.Height <= 0 || obj.Left < 0 || obj.Top < 0 || obj.Left > 100 || obj.Top > 100 {
			return fmt.Errorf("data: bedroom slot %q", obj.ID)
		}
		if obj.Anchor != "bottom" && obj.Anchor != "center" {
			return fmt.Errorf("data: bedroom anchor %q", obj.ID)
		}
		if out[obj.ID] == nil {
			out[obj.ID] = map[string]FurnitureSlot{}
		}
		out[obj.ID]["bedroom"] = FurnitureSlot{
			Left:    obj.Left,
			Top:     obj.Top,
			Width:   obj.Width,
			Height:  obj.Height,
			BottomY: obj.BottomY,
			Anchor:  obj.Anchor,
			Z:       obj.Z,
		}
	}
	return nil
}

func loadBathroomSlots(furn map[string]Furniture, out map[string]map[string]FurnitureSlot) error {
	raw, err := fs.ReadFile(stageFS, "stages/bathroom/manifest.json")
	if err != nil {
		return fmt.Errorf("data: bathroom manifest: %w", err)
	}
	var doc livingRoomDoc
	if err := json.Unmarshal(raw, &doc); err != nil {
		return fmt.Errorf("data: bathroom manifest: %w", err)
	}
	if doc.ID != "bathroom" || len(doc.Objects) == 0 {
		return fmt.Errorf("data: bathroom manifest header")
	}
	if err := storeRoomLayout("bathroom", doc, furn); err != nil {
		return err
	}
	for _, obj := range doc.Objects {
		it, ok := furn[obj.ID]
		if !ok {
			return fmt.Errorf("data: bathroom object %q", obj.ID)
		}
		allowed := false
		for _, room := range it.Rooms {
			if room == "bathroom" {
				allowed = true
				break
			}
		}
		if !allowed {
			return fmt.Errorf("data: bathroom object room %q", obj.ID)
		}
		if obj.Width <= 0 || obj.Height <= 0 || obj.Left < 0 || obj.Top < 0 || obj.Left > 100 || obj.Top > 100 {
			return fmt.Errorf("data: bathroom slot %q", obj.ID)
		}
		if obj.Anchor != "bottom" && obj.Anchor != "center" {
			return fmt.Errorf("data: bathroom anchor %q", obj.ID)
		}
		if out[obj.ID] == nil {
			out[obj.ID] = map[string]FurnitureSlot{}
		}
		out[obj.ID]["bathroom"] = FurnitureSlot{
			Left:    obj.Left,
			Top:     obj.Top,
			Width:   obj.Width,
			Height:  obj.Height,
			BottomY: obj.BottomY,
			Anchor:  obj.Anchor,
			Z:       obj.Z,
		}
	}
	return nil
}

func loadKitchenSlots(furn map[string]Furniture, out map[string]map[string]FurnitureSlot) error {
	raw, err := fs.ReadFile(stageFS, "stages/kitchen/manifest.json")
	if err != nil {
		return fmt.Errorf("data: kitchen manifest: %w", err)
	}
	var doc livingRoomDoc
	if err := json.Unmarshal(raw, &doc); err != nil {
		return fmt.Errorf("data: kitchen manifest: %w", err)
	}
	if doc.ID != "kitchen" || len(doc.Objects) == 0 {
		return fmt.Errorf("data: kitchen manifest header")
	}
	if doc.Datums.FloorY != 0.395 {
		return fmt.Errorf("data: kitchen datums")
	}
	if doc.Avatar.Left <= 0 || doc.Avatar.Left > 100 || doc.Avatar.BottomY <= 0 || doc.Avatar.BottomY > 100 {
		return fmt.Errorf("data: kitchen avatar")
	}
	if err := storeRoomLayout("kitchen", doc, furn); err != nil {
		return err
	}
	for _, obj := range doc.Objects {
		it, ok := furn[obj.ID]
		if !ok {
			return fmt.Errorf("data: kitchen object %q", obj.ID)
		}
		allowed := false
		for _, room := range it.Rooms {
			if room == "kitchen" {
				allowed = true
				break
			}
		}
		if !allowed {
			return fmt.Errorf("data: kitchen object room %q", obj.ID)
		}
		if obj.Width <= 0 || obj.Height <= 0 || obj.Left < 0 || obj.Top < 0 || obj.Left > 100 || obj.Top > 100 {
			return fmt.Errorf("data: kitchen slot %q", obj.ID)
		}
		if obj.Anchor != "bottom" && obj.Anchor != "center" {
			return fmt.Errorf("data: kitchen anchor %q", obj.ID)
		}
		if out[obj.ID] == nil {
			out[obj.ID] = map[string]FurnitureSlot{}
		}
		out[obj.ID]["kitchen"] = FurnitureSlot{
			Left:    obj.Left,
			Top:     obj.Top,
			Width:   obj.Width,
			Height:  obj.Height,
			BottomY: obj.BottomY,
			Anchor:  obj.Anchor,
			Z:       obj.Z,
		}
	}
	return nil
}

// StageLayouts returns plate datums and avatar stands keyed by room id.
func StageLayouts() (map[string]StageLayout, error) {
	loadStages()
	if stageErr != nil {
		return nil, stageErr
	}
	out := make(map[string]StageLayout, len(stageLayouts))
	for id, layout := range stageLayouts {
		layout.Lights = append([]StageLight(nil), layout.Lights...)
		out[id] = layout
	}
	return out, nil
}

// StageLayout returns the layout for one room, or false if the room has none.
func StageLayoutFor(id string) (StageLayout, bool) {
	loadStages()
	if stageErr != nil || id == "" {
		return StageLayout{}, false
	}
	layout, ok := stageLayouts[id]
	if !ok {
		return StageLayout{}, false
	}
	layout.Lights = append([]StageLight(nil), layout.Lights...)
	return layout, true
}

// StageCatalog returns the baked room plates.
func StageCatalog() ([]StagePublic, error) {
	loadStages()
	if stageErr != nil {
		return nil, stageErr
	}
	out := make([]StagePublic, 0, len(stageList))
	for _, st := range stageList {
		row := StagePublic{ID: st.ID, Label: st.Label, Width: st.Width, Height: st.Height}
		if st.File != "" {
			row.URL = "/v1/stages/" + st.ID + ".png"
		}
		out = append(out, row)
	}
	return out, nil
}

// FurnitureCatalog returns cropped room objects.
func FurnitureCatalog() ([]FurniturePublic, error) {
	loadStages()
	if stageErr != nil {
		return nil, stageErr
	}
	out := make([]FurniturePublic, 0, len(furnitureList))
	for _, it := range furnitureList {
		row := FurniturePublic{
			ID:      it.ID,
			Label:   it.Label,
			URL:     FurnitureURL(it.ID),
			Width:   it.Width,
			Height:  it.Height,
			Rooms:   append([]string(nil), it.Rooms...),
			X:       it.X,
			Y:       it.Y,
			Fixture: it.Fixture,
		}
		if slots := roomSlots[it.ID]; len(slots) > 0 {
			row.Slots = slots
			if slot, ok := slots["living_room"]; ok {
				row.X = slot.Left
				row.Y = slot.Top
			} else if slot, ok := slots["bedroom"]; ok {
				row.X = slot.Left
				row.Y = slot.Top
			} else if slot, ok := slots["bathroom"]; ok {
				row.X = slot.Left
				row.Y = slot.Top
			} else if slot, ok := slots["kitchen"]; ok {
				row.X = slot.Left
				row.Y = slot.Top
			}
		}
		out = append(out, row)
	}
	return out, nil
}

// StageOK reports whether id is an allowlisted stage, including none.
func StageOK(id string) bool {
	loadStages()
	if stageErr != nil || id == "" {
		return false
	}
	_, ok := stageByID[id]
	return ok
}

// FurnitureOK reports whether id is an allowlisted furniture sprite.
func FurnitureOK(id string) bool {
	loadStages()
	if stageErr != nil || id == "" {
		return false
	}
	_, ok := furnitureByID[id]
	return ok
}

// FurnitureURL is the public PNG path for a furniture id.
func FurnitureURL(id string) string {
	if !FurnitureOK(id) {
		return ""
	}
	return "/v1/stages/furniture/" + id + ".png"
}

func stagePNGSize(b []byte) (int, int) {
	w := int(b[16])<<24 | int(b[17])<<16 | int(b[18])<<8 | int(b[19])
	h := int(b[20])<<24 | int(b[21])<<16 | int(b[22])<<8 | int(b[23])
	return w, h
}

// StagePNG returns the embedded plate, or nil for none and unknown ids.
func StagePNG(id string) []byte {
	loadStages()
	if stageErr != nil || id == "" || id == "none" {
		return nil
	}
	st, ok := stageByID[id]
	if !ok || st.File == "" {
		return nil
	}
	b, err := fs.ReadFile(stageFS, "stages/"+st.File)
	if err != nil {
		return nil
	}
	return b
}

// FurniturePNG returns the embedded furniture sprite, or nil if unknown.
func FurniturePNG(id string) []byte {
	loadStages()
	if stageErr != nil || id == "" {
		return nil
	}
	it, ok := furnitureByID[id]
	if !ok {
		return nil
	}
	b, err := fs.ReadFile(stageFS, "stages/"+it.File)
	if err != nil {
		return nil
	}
	return b
}

// ExclusiveFurniture returns non-fixture furniture that belongs to only one room.
func ExclusiveFurniture(room string) []string {
	loadStages()
	if stageErr != nil || room == "" || room == "none" {
		return nil
	}
	out := make([]string, 0)
	for _, it := range furnitureList {
		if it.Fixture || len(it.Rooms) != 1 || it.Rooms[0] != room {
			continue
		}
		if room == "kitchen" {
			if slot, ok := roomSlots[it.ID][room]; !ok || slot.Width <= 0 {
				continue
			}
		}
		out = append(out, it.ID)
	}
	return out
}

// RoomIDs returns purchasable stage ids, excluding none.
func RoomIDs() []string {
	loadStages()
	if stageErr != nil {
		return nil
	}
	out := make([]string, 0, len(stageList))
	for _, st := range stageList {
		if st.ID != "none" {
			out = append(out, st.ID)
		}
	}
	return out
}
