package svg

import (
	"bytes"
	"strings"
	"testing"

	"llmcake/internal/gear"
)

func sampleAvatar() gear.Avatar {
	return gear.Avatar{
		Style:     gear.AvatarStyle,
		Seed:      "a1b2c3d4",
		Character: "aesthetica",
		ProfileConfig: gear.ProfileConfig{
			Skin: "#f1c27d",
			Hair: "#3b2414",
			BG:   "#fffaf3",
		},
		EquippedItems: gear.EquippedItems{
			Hair: "baseball-cap",
		},
	}
}

func TestRenderAvatarDeterministic(t *testing.T) {
	av := sampleAvatar()
	a, err := RenderAvatar(av)
	if err != nil {
		t.Fatal(err)
	}
	b, err := RenderAvatar(av)
	if err != nil {
		t.Fatal(err)
	}
	if !bytes.Equal(a, b) {
		t.Fatal("avatar svg is not deterministic")
	}
}

func TestRenderAvatarSafeMarkup(t *testing.T) {
	av := sampleAvatar()
	body, err := RenderAvatar(av)
	if err != nil {
		t.Fatal(err)
	}
	s := string(body)
	for _, bad := range []string{"<script", "foreignObject", "href=", "install_id", "Sachertorte", "thank you"} {
		if strings.Contains(s, bad) {
			t.Fatalf("unsafe %q in %s", bad, s)
		}
	}
	if strings.Contains(strings.ReplaceAll(s, `xmlns="http://www.w3.org/2000/svg"`, ""), "http://") {
		t.Fatalf("external url in %s", s)
	}
	if !strings.Contains(s, `fill="#f1c27d"`) || !strings.Contains(s, `fill="#fffaf3"`) {
		t.Fatalf("missing palette: %s", s)
	}
}

func TestRenderAvatarRejectsOffPalette(t *testing.T) {
	av := sampleAvatar()
	av.ProfileConfig.Skin = "#ffffff"
	if _, err := RenderAvatar(av); err == nil {
		t.Fatal("expected palette rejection")
	}
}

func TestRenderAvatarWithRoomStage(t *testing.T) {
	av := sampleAvatar()
	av.Stage = "kitchen"
	if _, err := RenderAvatar(av); err != nil {
		t.Fatalf("room stage should render: %v", err)
	}
	av.Stage = "not-a-stage"
	if _, err := RenderAvatar(av); err == nil {
		t.Fatal("expected unknown stage rejection")
	}
}
