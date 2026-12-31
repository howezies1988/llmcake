package data

import (
	"bytes"
	"image/png"
	"testing"
)

func TestStagesEmbedded(t *testing.T) {
	list, err := StageCatalog()
	if err != nil {
		t.Fatal(err)
	}
	if len(list) != 5 {
		t.Fatalf("stage count %d", len(list))
	}
	if list[0].ID != "none" || list[0].URL != "" {
		t.Fatalf("none %+v", list[0])
	}
	want := map[string]string{
		"living_room": "/v1/stages/living_room.png",
		"kitchen":     "/v1/stages/kitchen.png",
		"bedroom":     "/v1/stages/bedroom.png",
		"bathroom":    "/v1/stages/bathroom.png",
	}
	for _, row := range list[1:] {
		if row.URL != want[row.ID] || row.Label == "" {
			t.Fatalf("%+v", row)
		}
		pngBytes := StagePNG(row.ID)
		if len(pngBytes) < 24 || !bytes.Equal(pngBytes[:8], pngMagic) {
			t.Fatalf("%s is not a png", row.ID)
		}
		img, err := png.Decode(bytes.NewReader(pngBytes))
		if err != nil {
			t.Fatal(err)
		}
		b := img.Bounds()
		wantW, wantH := 512, 290
		if b.Dx() != wantW || b.Dy() != wantH {
			t.Fatalf("%s size %dx%d", row.ID, b.Dx(), b.Dy())
		}
	}
	if StagePNG("none") != nil || StagePNG("missing") != nil {
		t.Fatal("plain or missing stage should have no png")
	}
	if !StageOK("none") || !StageOK("kitchen") || !StageOK("bedroom") || !StageOK("bathroom") || StageOK("attic") {
		t.Fatal("stage allowlist")
	}
	furn, err := FurnitureCatalog()
	if err != nil {
		t.Fatal(err)
	}
	if len(furn) < 13 {
		t.Fatalf("furniture count %d", len(furn))
	}
	sofa := FurniturePNG("sofa")
	if len(sofa) < 24 || !bytes.Equal(sofa[:8], pngMagic) {
		t.Fatal("sofa png")
	}
	img, err := png.Decode(bytes.NewReader(sofa))
	if err != nil {
		t.Fatal(err)
	}
	if img.Bounds().Dx() != 144 || img.Bounds().Dy() != 96 {
		t.Fatalf("sofa size %v", img.Bounds())
	}
	if FurniturePNG("missing") != nil || FurnitureOK("LRK") {
		t.Fatal("unknown furniture")
	}
	slots := map[string]string{}
	for _, row := range furn {
		if len(row.Rooms) == 0 || row.X < 0 || row.Y < 0 {
			t.Fatalf("slot %+v", row)
		}
		if row.ID == "couch-front" {
			slot, ok := row.Slots["living_room"]
			if !ok || slot.Anchor != "bottom" || slot.BottomY != 84.4 || slot.Left != 11.8 {
				t.Fatalf("living room couch-front slot %+v", row.Slots)
			}
		}
		if row.ID == "bookshelf" {
			slot, ok := row.Slots["living_room"]
			if !ok || slot.Anchor != "bottom" || slot.BottomY != 49.5 || slot.Left != 26.8 {
				t.Fatalf("living room bookshelf slot %+v", row.Slots)
			}
		}
		if row.ID == "bed" {
			slot, ok := row.Slots["bedroom"]
			if !ok || slot.Anchor != "bottom" || slot.BottomY != 61 || slot.Left != 42.2 {
				t.Fatalf("bedroom bed slot %+v", row.Slots)
			}
		}
		if row.ID == "bathtub" {
			slot, ok := row.Slots["bathroom"]
			if !ok || slot.Anchor != "bottom" || slot.BottomY != 50.5 || slot.Left != 64.5 || slot.Width != 30 {
				t.Fatalf("bathroom bathtub slot %+v", row.Slots)
			}
		}
		if row.ID == "refrigerator" {
			slot, ok := row.Slots["kitchen"]
			if !ok || slot.Anchor != "bottom" || slot.BottomY != 60 || slot.Left != 44.5 || slot.Width != 11.291 {
				t.Fatalf("kitchen refrigerator slot %+v", row.Slots)
			}
		}
		for _, room := range row.Rooms {
			key := room + ":" + row.ID
			if prev, ok := slots[key]; ok {
				t.Fatalf("duplicate slot %s %s", key, prev)
			}
			slots[key] = row.ID
		}
	}
	layout, ok := StageLayoutFor("living_room")
	if !ok || layout.Datums.WainscotTopY != 0.225 || layout.Datums.FloorY != 0.435 || layout.Avatar.Left != 48 || layout.Avatar.BottomY != 84 {
		t.Fatalf("living room layout %+v", layout)
	}
	kitchen, ok := StageLayoutFor("kitchen")
	if !ok || kitchen.Datums.FloorY != 0.395 || kitchen.Avatar.Left != 70 || kitchen.Avatar.BottomY != 80 {
		t.Fatalf("kitchen layout %+v", kitchen)
	}
	if len(layout.Lights) != 2 || layout.Lights[0].ID != "fireplace" || layout.Lights[0].Kind != "hearth" || layout.Lights[0].X != 14.16 {
		t.Fatalf("living room lights %+v", layout.Lights)
	}
	if len(kitchen.Lights) != 1 || kitchen.Lights[0].ID != "stove-oven" || kitchen.Lights[0].Kind != "hearth" {
		t.Fatalf("kitchen lights %+v", kitchen.Lights)
	}
	bedroom, ok := StageLayoutFor("bedroom")
	if !ok || bedroom.Avatar.Left != 50 || len(bedroom.Lights) != 3 || bedroom.Lights[1].ID != "lamp-left" || bedroom.Lights[2].Kind != "lamp" {
		t.Fatalf("bedroom layout %+v", bedroom)
	}
	bathroom, ok := StageLayoutFor("bathroom")
	if !ok || bathroom.Avatar.Left != 50 || len(bathroom.Lights) != 1 || bathroom.Lights[0].ID != "vanity-sink" {
		t.Fatalf("bathroom layout %+v", bathroom)
	}
	exclusive := ExclusiveFurniture("kitchen")
	wantExclusive := map[string]bool{"refrigerator": true, "sink-cabinet": true, "stove-oven": true, "dining-table-kitchen": true}
	for _, id := range exclusive {
		delete(wantExclusive, id)
		if id == "window" || id == "fridge" || id == "kitchen-cabinet" || id == "potted-tree" {
			t.Fatalf("legacy kitchen furniture unlocked: %s", id)
		}
	}
	if len(wantExclusive) != 0 {
		t.Fatalf("kitchen exclusive missing %+v from %v", wantExclusive, exclusive)
	}
}
