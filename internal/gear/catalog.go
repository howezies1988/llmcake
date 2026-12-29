// Package gear is the cosmetic wardrobe shop and Baker Rank progression.
// Prices are paid in awarded slices.
package gear

import (
	"fmt"
	"time"

	"llmcake/data"
)

// SlicesPerCake is the number of slices that combine into one Full Cake.
const SlicesPerCake = 7

// RankTier describes one Baker Rank milestone based on lifetime awarded slices.
type RankTier struct {
	Rank      int
	Title     string
	MinSlices int
}

var rankTiers = []RankTier{
	{Rank: 1, Title: "Crumb Rookie", MinSlices: 0},
	{Rank: 2, Title: "Sous Whisk", MinSlices: 5},
	{Rank: 3, Title: "Pastry Pro", MinSlices: 14},
	{Rank: 4, Title: "Tier Architect", MinSlices: 28},
	{Rank: 5, Title: "Grand Patissier", MinSlices: 56},
}

// BakerRankFor computes the Baker Rank, title, and slice threshold for the next
// rank (0 when already at the highest rank) from lifetime awarded slices.
func BakerRankFor(slices int) (rank int, title string, nextSlices int) {
	if slices < 0 {
		slices = 0
	}
	idx := 0
	for i, tier := range rankTiers {
		if slices >= tier.MinSlices {
			idx = i
		}
	}
	rank = rankTiers[idx].Rank
	title = rankTiers[idx].Title
	if idx+1 < len(rankTiers) {
		nextSlices = rankTiers[idx+1].MinSlices
	}
	return rank, title, nextSlices
}

// RankTitle returns the display title for a Baker Rank number.
func RankTitle(rank int) string {
	for _, tier := range rankTiers {
		if tier.Rank == rank {
			return tier.Title
		}
	}
	return fmt.Sprintf("Rank %d", rank)
}

// Item is one shop listing. The id is stable.
type Item struct {
	ID       string `json:"id"`
	Name     string `json:"name"`
	Price    int    `json:"price"`
	Cost     int    `json:"cost"`
	Rarity   string `json:"rarity"`
	Category string `json:"category"`
	MinRank  int    `json:"min_rank"`
	Blurb    string `json:"blurb"`
	URL      string `json:"url,omitempty"`
	Owned    bool   `json:"owned"`
	Equipped bool   `json:"equipped"`
}

var items = []Item{
	// Common (Day 1-2 immediate hook, min_rank: 1, 1-3 slices)
	{ID: "baseball-cap", Name: "Baseball Cap", Price: 2, Cost: 2, Rarity: "common", Category: "outfits_hats", MinRank: 1, Blurb: "Red cap with a curved brim."},
	{ID: "round-glasses", Name: "Round Glasses", Price: 2, Cost: 2, Rarity: "common", Category: "outfits_hats", MinRank: 1, Blurb: "Cocoa rims with bright cyan lenses."},

	// Uncommon (Week 1-2 identity, min_rank: 2, 4-7 slices)
	{ID: "snowflake-beanie", Name: "Snowflake Beanie", Price: 6, Cost: 6, Rarity: "uncommon", Category: "outfits_hats", MinRank: 2, Blurb: "A cozy snowflake beanie for bots that stay cool under pressure."},

	// Epic (Month 1 real choices, min_rank: 3, 10-14 slices)

	// Legendary (Endgame prestige, min_rank: 4, 21-28 slices)

	// Remaining wardrobe list.
	{ID: "cowboy-hat", Name: "Cowboy Hat", Price: 3, Cost: 3, Rarity: "common", Category: "outfits_hats", MinRank: 1, Blurb: "Rounds up stray pull requests, then rides off into the sunset."},
	{ID: "rainbow-cap", Name: "Rainbow Cap", Price: 5, Cost: 5, Rarity: "uncommon", Category: "outfits_hats", MinRank: 2, Blurb: "A multicolor cap that makes every commit a little brighter."},
	{ID: "candy-stripe-top-hat", Name: "Candy Stripe Top Hat", Price: 4, Cost: 4, Rarity: "uncommon", Category: "outfits_hats", MinRank: 2, Blurb: "Dress to impress. May contain traces of peppermint."},
	{ID: "trapper-hat", Name: "Trapper Hat", Price: 6, Cost: 6, Rarity: "uncommon", Category: "outfits_hats", MinRank: 2, Blurb: "Red plaid flaps and a dark brim."},
	{ID: "elf-hat", Name: "Elf Hat", Price: 5, Cost: 5, Rarity: "uncommon", Category: "outfits_hats", MinRank: 2, Blurb: "Pointy enough to catch secrets whispered on the staging branch."},
	{ID: "jester-hat", Name: "Jester Hat", Price: 6, Cost: 6, Rarity: "uncommon", Category: "outfits_hats", MinRank: 2, Blurb: "Three points with gold bells."},
	{ID: "rainbow-hat", Name: "Rainbow Hat", Price: 8, Cost: 8, Rarity: "epic", Category: "outfits_hats", MinRank: 3, Blurb: "Pointed hat with a rainbow crown."},
	{ID: "top-hat", Name: "Top Hat", Price: 8, Cost: 8, Rarity: "epic", Category: "outfits_hats", MinRank: 3, Blurb: "Purple top hat with a dark band."},
	{ID: "crown", Name: "Crown", Price: 15, Cost: 15, Rarity: "legendary", Category: "outfits_hats", MinRank: 4, Blurb: "Gold crown with red jewels."},
	{ID: "nap-mask", Name: "Nap Mask", Price: 2, Cost: 2, Rarity: "common", Category: "outfits_hats", MinRank: 1, Blurb: "Cream band with a closed-eye stitch."},
	{ID: "pixel-shades", Name: "Pixel Shades", Price: 5, Cost: 5, Rarity: "uncommon", Category: "outfits_hats", MinRank: 2, Blurb: "Blocky black lenses."},
	{ID: "safety-goggles", Name: "Safety Goggles", Price: 6, Cost: 6, Rarity: "uncommon", Category: "outfits_hats", MinRank: 2, Blurb: "Cream strap and gold rims."},
	{ID: "arcade-visor-lens", Name: "Arcade Visor Lens", Price: 5, Cost: 5, Rarity: "uncommon", Category: "outfits_hats", MinRank: 2, Blurb: "Translucent cyan strip."},
	{ID: "heart-frames", Name: "Heart Frames", Price: 6, Cost: 6, Rarity: "uncommon", Category: "outfits_hats", MinRank: 2, Blurb: "Heart-shaped lenses that make even legacy code look adorable."},
	{ID: "gold-monocle", Name: "Gold Monocle", Price: 9, Cost: 9, Rarity: "epic", Category: "outfits_hats", MinRank: 3, Blurb: "Single lens on the right."},
	{ID: "diner-aviators", Name: "Diner Aviators", Price: 9, Cost: 9, Rarity: "epic", Category: "outfits_hats", MinRank: 3, Blurb: "Gold wire with cocoa tint."},
	// Rooms and furniture. One room may be equipped; furniture pieces stack.
	{ID: "living_room", Name: "Living Room", Price: 7, Cost: 7, Rarity: "uncommon", Category: "rooms", MinRank: 1, Blurb: "Warm wall and wood floor behind your avatar.", URL: "/v1/stages/living_room.png"},
	{ID: "kitchen", Name: "Kitchen", Price: 7, Cost: 7, Rarity: "uncommon", Category: "rooms", MinRank: 1, Blurb: "Light grey wall and dark tile for the live stage.", URL: "/v1/stages/kitchen.png"},
	{ID: "bedroom", Name: "Bedroom", Price: 7, Cost: 7, Rarity: "uncommon", Category: "rooms", MinRank: 1, Blurb: "Burgundy wall, wood floor, bed, and warm string lights.", URL: "/v1/stages/bedroom.png"},
	{ID: "bathroom", Name: "Bathroom", Price: 7, Cost: 7, Rarity: "uncommon", Category: "rooms", MinRank: 1, Blurb: "Grey tile bath with a tub, vanity, and mint mats.", URL: "/v1/stages/bathroom.png"},
	{ID: "houseplant", Name: "Houseplant", Price: 20, Cost: 20, Rarity: "common", Category: "furniture", MinRank: 1, Blurb: "A small potted plant for the left floor.", URL: "/v1/stages/furniture/houseplant.png"},
	{ID: "potted-tree", Name: "Potted Tree", Price: 21, Cost: 21, Rarity: "common", Category: "furniture", MinRank: 1, Blurb: "A taller plant for the right floor.", URL: "/v1/stages/furniture/potted-tree.png"},
	{ID: "window", Name: "Window", Price: 22, Cost: 22, Rarity: "common", Category: "furniture", MinRank: 1, Blurb: "Twin panes that sit on the left wall.", URL: "/v1/stages/furniture/window.png"},
	{ID: "coffee-table", Name: "Coffee Table", Price: 22, Cost: 22, Rarity: "common", Category: "furniture", MinRank: 1, Blurb: "Round table that sits in front of the sofa.", URL: "/v1/stages/furniture/coffee-table.png"},
	{ID: "doorway", Name: "Doorway", Price: 22, Cost: 22, Rarity: "common", Category: "furniture", MinRank: 1, Blurb: "Open frame scaled to the avatar.", URL: "/v1/stages/furniture/doorway.png"},
	{ID: "wooden-door", Name: "Wooden Door", Price: 23, Cost: 23, Rarity: "common", Category: "furniture", MinRank: 1, Blurb: "Closed door with a pale handle.", URL: "/v1/stages/furniture/wooden-door.png"},
	{ID: "floor-lamp", Name: "Floor Lamp", Price: 24, Cost: 24, Rarity: "common", Category: "furniture", MinRank: 1, Blurb: "Tall lamp that stands back against the wall.", URL: "/v1/stages/furniture/floor-lamp.png"},
	{ID: "bookshelf", Name: "Bookshelf", Price: 32, Cost: 32, Rarity: "uncommon", Category: "furniture", MinRank: 1, Blurb: "Wide bookcase packed with bright spines.", URL: "/v1/stages/furniture/bookshelf.png"},
	{ID: "kitchen-cabinet", Name: "Kitchen Cabinet", Price: 32, Cost: 32, Rarity: "uncommon", Category: "furniture", MinRank: 1, Blurb: "Counter cabinet for the kitchen wall.", URL: "/v1/stages/furniture/kitchen-cabinet.png"},
	{ID: "sofa", Name: "Sofa", Price: 36, Cost: 36, Rarity: "uncommon", Category: "furniture", MinRank: 1, Blurb: "Grey couch with two pillows.", URL: "/v1/stages/furniture/sofa.png"},
	{ID: "fridge", Name: "Fridge", Price: 36, Cost: 36, Rarity: "uncommon", Category: "furniture", MinRank: 1, Blurb: "Tall fridge with a few magnets.", URL: "/v1/stages/furniture/fridge.png"},
	{ID: "pizza-oven", Name: "Pizza Oven", Price: 38, Cost: 38, Rarity: "uncommon", Category: "furniture", MinRank: 1, Blurb: "Brick oven that stands as tall as the avatar.", URL: "/v1/stages/furniture/pizza-oven.png"},
	{ID: "string-lights", Name: "String Lights", Price: 22, Cost: 22, Rarity: "common", Category: "furniture", MinRank: 1, Blurb: "Three warm rows of fairy lights for the bedroom wall.", URL: "/v1/stages/furniture/string-lights.png"},
	{ID: "nightstand-left", Name: "Left Nightstand", Price: 22, Cost: 22, Rarity: "common", Category: "furniture", MinRank: 1, Blurb: "Two-drawer bedside table for the left of the bed.", URL: "/v1/stages/furniture/nightstand-left.png"},
	{ID: "nightstand-right", Name: "Right Nightstand", Price: 22, Cost: 22, Rarity: "common", Category: "furniture", MinRank: 1, Blurb: "Two-drawer bedside table for the right of the bed.", URL: "/v1/stages/furniture/nightstand-right.png"},
	{ID: "lamp-left", Name: "Left Bedside Lamp", Price: 24, Cost: 24, Rarity: "common", Category: "furniture", MinRank: 1, Blurb: "Small lamp with a cream shade for the left nightstand.", URL: "/v1/stages/furniture/lamp-left.png"},
	{ID: "lamp-right", Name: "Right Bedside Lamp", Price: 24, Cost: 24, Rarity: "common", Category: "furniture", MinRank: 1, Blurb: "Small lamp with a cream shade for the right nightstand.", URL: "/v1/stages/furniture/lamp-right.png"},
	{ID: "rug-center", Name: "Round Rug", Price: 22, Cost: 22, Rarity: "common", Category: "furniture", MinRank: 1, Blurb: "Cream concentric rug that sits under the bed.", URL: "/v1/stages/furniture/rug-center.png"},
	{ID: "dresser", Name: "Dresser", Price: 32, Cost: 32, Rarity: "uncommon", Category: "furniture", MinRank: 1, Blurb: "Three-drawer chest with the bottom drawer open.", URL: "/v1/stages/furniture/dresser.png"},
	{ID: "wardrobe", Name: "Wardrobe", Price: 36, Cost: 36, Rarity: "uncommon", Category: "furniture", MinRank: 1, Blurb: "Tall double-door armoire for the left bedroom wall.", URL: "/v1/stages/furniture/wardrobe.png"},
	{ID: "bed", Name: "Bed", Price: 38, Cost: 38, Rarity: "uncommon", Category: "furniture", MinRank: 1, Blurb: "Double bed with a red blanket and two white pillows.", URL: "/v1/stages/furniture/bed.png"},
	{ID: "bathmat-toilet", Name: "Toilet Bathmat", Price: 22, Cost: 22, Rarity: "common", Category: "furniture", MinRank: 1, Blurb: "Scalloped mint mat that wraps the toilet base.", URL: "/v1/stages/furniture/bathmat-toilet.png"},
	{ID: "bathmat-sink", Name: "Sink Bathmat", Price: 22, Cost: 22, Rarity: "common", Category: "furniture", MinRank: 1, Blurb: "Rounded mint mat for the floor in front of the vanity.", URL: "/v1/stages/furniture/bathmat-sink.png"},
	{ID: "bathmat-tub", Name: "Tub Bathmat", Price: 22, Cost: 22, Rarity: "common", Category: "furniture", MinRank: 1, Blurb: "Wide mint mat that sits in front of the bathtub.", URL: "/v1/stages/furniture/bathmat-tub.png"},
	{ID: "towel-bar-left", Name: "Hand Towel", Price: 22, Cost: 22, Rarity: "common", Category: "furniture", MinRank: 1, Blurb: "Short brown bar with a folded white hand towel.", URL: "/v1/stages/furniture/towel-bar-left.png"},
	{ID: "towel-bar-right", Name: "Bath Towel", Price: 22, Cost: 22, Rarity: "common", Category: "furniture", MinRank: 1, Blurb: "Brown bar with a hanging white bath towel.", URL: "/v1/stages/furniture/towel-bar-right.png"},
	{ID: "curtain-rod", Name: "Curtain Rod", Price: 22, Cost: 22, Rarity: "common", Category: "furniture", MinRank: 1, Blurb: "Dark brown rod that spans the top of the tub.", URL: "/v1/stages/furniture/curtain-rod.png"},
	{ID: "shower-curtain", Name: "Shower Curtain", Price: 24, Cost: 24, Rarity: "common", Category: "furniture", MinRank: 1, Blurb: "Striped cream curtain that drapes over the right of the tub.", URL: "/v1/stages/furniture/shower-curtain.png"},
	{ID: "linen-cabinet", Name: "Linen Cabinet", Price: 32, Cost: 32, Rarity: "uncommon", Category: "furniture", MinRank: 1, Blurb: "Tall narrow brown cabinet for the left bathroom wall.", URL: "/v1/stages/furniture/linen-cabinet.png"},
	{ID: "toilet", Name: "Toilet", Price: 32, Cost: 32, Rarity: "uncommon", Category: "furniture", MinRank: 1, Blurb: "White porcelain toilet with blue bowl water.", URL: "/v1/stages/furniture/toilet.png"},
	{ID: "vanity-sink", Name: "Vanity Sink", Price: 36, Cost: 36, Rarity: "uncommon", Category: "furniture", MinRank: 1, Blurb: "Brown two-door cabinet with a white sink and faucet.", URL: "/v1/stages/furniture/vanity-sink.png"},
	{ID: "bathtub", Name: "Bathtub", Price: 38, Cost: 38, Rarity: "uncommon", Category: "furniture", MinRank: 1, Blurb: "White rectangular tub with a chrome faucet.", URL: "/v1/stages/furniture/bathtub.png"},
	{ID: "stove-pipe", Name: "Stove Pipe", Price: 22, Cost: 22, Rarity: "common", Category: "furniture", MinRank: 1, Blurb: "Dark flue that drops from the ceiling into the hearth.", URL: "/v1/stages/furniture/stove-pipe.png"},
	{ID: "painting-landscape", Name: "Landscape Painting", Price: 22, Cost: 22, Rarity: "common", Category: "furniture", MinRank: 1, Blurb: "Framed green hills and sun above the console.", URL: "/v1/stages/furniture/painting-landscape.png"},
	{ID: "window-double", Name: "Double Window", Price: 22, Cost: 22, Rarity: "common", Category: "furniture", MinRank: 1, Blurb: "Brown-framed twin panes on the upper right wall.", URL: "/v1/stages/furniture/window-double.png"},
	{ID: "floor-mirror", Name: "Floor Mirror", Price: 24, Cost: 24, Rarity: "common", Category: "furniture", MinRank: 1, Blurb: "Tall mirror flush against the right wall.", URL: "/v1/stages/furniture/floor-mirror.png"},
	{ID: "tall-cabinet-left", Name: "Tall Cabinet", Price: 32, Cost: 32, Rarity: "uncommon", Category: "furniture", MinRank: 1, Blurb: "Stacked brown cabinet column on the left wall.", URL: "/v1/stages/furniture/tall-cabinet-left.png"},
	{ID: "fireplace", Name: "Fireplace", Price: 38, Cost: 38, Rarity: "uncommon", Category: "furniture", MinRank: 1, Blurb: "Arched hearth with a lit fire.", URL: "/v1/stages/furniture/fireplace.png"},
	{ID: "plant-hearth", Name: "Hearth Plant", Price: 20, Cost: 20, Rarity: "common", Category: "furniture", MinRank: 1, Blurb: "Leafy plant in a terracotta pot beside the fireplace.", URL: "/v1/stages/furniture/plant-hearth.png"},
	{ID: "console-table", Name: "Console Table", Price: 22, Cost: 22, Rarity: "common", Category: "furniture", MinRank: 1, Blurb: "Low brown credenza under the landscape painting.", URL: "/v1/stages/furniture/console-table.png"},
	{ID: "couch-side", Name: "Side Couch", Price: 36, Cost: 36, Rarity: "uncommon", Category: "furniture", MinRank: 1, Blurb: "Cream loveseat along the left lounge.", URL: "/v1/stages/furniture/couch-side.png"},
	{ID: "couch-front", Name: "Front Couch", Price: 36, Cost: 36, Rarity: "uncommon", Category: "furniture", MinRank: 1, Blurb: "Beige couch facing the lounge rugs.", URL: "/v1/stages/furniture/couch-front.png"},
	{ID: "plant-corner-bl", Name: "Corner Plant", Price: 20, Cost: 20, Rarity: "common", Category: "furniture", MinRank: 1, Blurb: "Small potted plant in the bottom-left corner.", URL: "/v1/stages/furniture/plant-corner-bl.png"},
	{ID: "dining-table", Name: "Dining Table", Price: 32, Cost: 32, Rarity: "uncommon", Category: "furniture", MinRank: 1, Blurb: "Brown dining table centered on the plum rug.", URL: "/v1/stages/furniture/dining-table.png"},
	{ID: "chair-top", Name: "Top Dining Chair", Price: 22, Cost: 22, Rarity: "common", Category: "furniture", MinRank: 1, Blurb: "Dining chair at the far side of the table.", URL: "/v1/stages/furniture/chair-top.png"},
	{ID: "chair-bottom", Name: "Bottom Dining Chair", Price: 22, Cost: 22, Rarity: "common", Category: "furniture", MinRank: 1, Blurb: "Dining chair at the near side of the table.", URL: "/v1/stages/furniture/chair-bottom.png"},
	{ID: "chairs-left", Name: "Left Dining Chairs", Price: 24, Cost: 24, Rarity: "common", Category: "furniture", MinRank: 1, Blurb: "Two dining chairs along the left of the table.", URL: "/v1/stages/furniture/chairs-left.png"},
	{ID: "chairs-right", Name: "Right Dining Chairs", Price: 24, Cost: 24, Rarity: "common", Category: "furniture", MinRank: 1, Blurb: "Two dining chairs along the right of the table.", URL: "/v1/stages/furniture/chairs-right.png"},
	{ID: "painting-city", Name: "City Painting", Price: 22, Cost: 22, Rarity: "common", Category: "furniture", MinRank: 1, Blurb: "Framed skyline that hangs on the kitchen wall.", URL: "/v1/stages/furniture/painting-city.png"},
	{ID: "window-double-left", Name: "Left Double Window", Price: 22, Cost: 22, Rarity: "common", Category: "furniture", MinRank: 1, Blurb: "Grey-framed twin panes on the upper kitchen wall.", URL: "/v1/stages/furniture/window-double-left.png"},
	{ID: "window-double-right", Name: "Right Double Window", Price: 22, Cost: 22, Rarity: "common", Category: "furniture", MinRank: 1, Blurb: "Grey-framed twin panes beside the left kitchen window.", URL: "/v1/stages/furniture/window-double-right.png"},
	{ID: "stairs-left", Name: "Left Stairs", Price: 32, Cost: 32, Rarity: "uncommon", Category: "furniture", MinRank: 1, Blurb: "Blue-tread stair run along the left kitchen wall.", URL: "/v1/stages/furniture/stairs-left.png"},
	{ID: "plant-yellow-pot", Name: "Yellow Pot Plant", Price: 20, Cost: 20, Rarity: "common", Category: "furniture", MinRank: 1, Blurb: "Leafy plant in a yellow pot beside the stairs.", URL: "/v1/stages/furniture/plant-yellow-pot.png"},
	{ID: "plant-grey-pot", Name: "Grey Pot Plant", Price: 20, Cost: 20, Rarity: "common", Category: "furniture", MinRank: 1, Blurb: "Round bush in a grey pot on the right kitchen floor.", URL: "/v1/stages/furniture/plant-grey-pot.png"},
	{ID: "chair-top-kitchen", Name: "Top Kitchen Chair", Price: 22, Cost: 22, Rarity: "common", Category: "furniture", MinRank: 1, Blurb: "Cream dining chair at the far side of the kitchen table.", URL: "/v1/stages/furniture/chair-top-kitchen.png"},
	{ID: "chair-left", Name: "Left Kitchen Chair", Price: 22, Cost: 22, Rarity: "common", Category: "furniture", MinRank: 1, Blurb: "Cream dining chair along the left of the kitchen table.", URL: "/v1/stages/furniture/chair-left.png"},
	{ID: "chair-right", Name: "Right Kitchen Chair", Price: 22, Cost: 22, Rarity: "common", Category: "furniture", MinRank: 1, Blurb: "Cream dining chair along the right of the kitchen table.", URL: "/v1/stages/furniture/chair-right.png"},
	{ID: "chair-front", Name: "Front Kitchen Chair", Price: 22, Cost: 22, Rarity: "common", Category: "furniture", MinRank: 1, Blurb: "Cream dining chair at the near side of the kitchen table.", URL: "/v1/stages/furniture/chair-front.png"},
	{ID: "dining-table-kitchen", Name: "Kitchen Dining Table", Price: 32, Cost: 32, Rarity: "uncommon", Category: "furniture", MinRank: 1, Blurb: "Round cream table for the kitchen dining set.", URL: "/v1/stages/furniture/dining-table-kitchen.png"},
	{ID: "sink-cabinet", Name: "Sink Cabinet", Price: 32, Cost: 32, Rarity: "uncommon", Category: "furniture", MinRank: 1, Blurb: "White two-door cabinet with a sink and faucet.", URL: "/v1/stages/furniture/sink-cabinet.png"},
	{ID: "stove-oven", Name: "Stove Oven", Price: 36, Cost: 36, Rarity: "uncommon", Category: "furniture", MinRank: 1, Blurb: "Dark range with four burners and an oven door.", URL: "/v1/stages/furniture/stove-oven.png"},
	{ID: "counter-drawers", Name: "Counter Drawers", Price: 32, Cost: 32, Rarity: "uncommon", Category: "furniture", MinRank: 1, Blurb: "Wide cream counter with two stacks of drawers.", URL: "/v1/stages/furniture/counter-drawers.png"},
	{ID: "fridge-white", Name: "White Fridge", Price: 32, Cost: 32, Rarity: "uncommon", Category: "furniture", MinRank: 1, Blurb: "Closed white fridge with a few magnets.", URL: "/v1/stages/furniture/fridge-white.png"},
	{ID: "refrigerator", Name: "Refrigerator", Price: 38, Cost: 38, Rarity: "uncommon", Category: "furniture", MinRank: 1, Blurb: "Stainless fridge with a water dispenser.", URL: "/v1/stages/furniture/refrigerator.png"},
}

var byID = map[string]Item{}

func init() {
	for _, it := range items {
		byID[it.ID] = it
	}
}

// Catalog returns all shop items with no ownership state.
func Catalog() []Item {
	out := make([]Item, 0, len(items)+4)
	seen := map[string]bool{}
	for _, it := range items {
		if ov, ok := data.GearLookup(it.ID); ok {
			it.URL = ov.URL
		}
		out = append(out, it)
		seen[it.ID] = true
	}
	for _, ov := range data.GearShopListings() {
		if seen[ov.SKU] {
			continue
		}
		out = append(out, Item{
			ID:       ov.SKU,
			Name:     ov.Label,
			Price:    ov.Price,
			Cost:     ov.Price,
			Rarity:   ov.Rarity,
			Category: ov.Category,
			MinRank:  ov.MinRank,
			Blurb:    ov.Blurb,
			URL:      ov.URL,
		})
		seen[ov.SKU] = true
	}
	return out
}

// Decorate copies the catalog and stamps ownership and equipped state from st.
func Decorate(st State) []Item {
	out := Catalog()
	for i := range out {
		out[i].Owned = st.Owned[out[i].ID]
		out[i].Equipped = st.Equipped[out[i].ID]
	}
	return out
}

// Lookup returns a shop item by id. Legacy catalog ids resolve to the current slug.
func Lookup(id string) (Item, error) {
	id = data.CanonicalGearID(id)
	if it, ok := byID[id]; ok {
		if ov, found := data.GearLookup(it.ID); found {
			it.URL = ov.URL
		}
		return it, nil
	}
	for _, it := range Catalog() {
		if it.ID == id {
			return it, nil
		}
	}
	return Item{}, fmt.Errorf("gear: unknown id %q", id)
}

// Treat is one optional recurring bakery sink (timed visual perk).
type Treat struct {
	ID             string `json:"id"`
	Name           string `json:"name"`
	Price          int    `json:"price"`
	DurationHours  int    `json:"duration_hours"`
	Blurb          string `json:"blurb"`
	Active         bool   `json:"active"`
	ExpiresUnixMs  int64  `json:"expires_unix_ms,omitempty"`
	RemainingHours int    `json:"remaining_hours"`
}

var treats = []Treat{
	{ID: "frosting-refill", Name: "Fresh Frosting Refill", Price: 1, DurationHours: 24, Blurb: "Activates a glossy shimmer aura on your cake mascot for 24 hours."},
	{ID: "studio-tab", Name: "Desk Rent & Coffee Tab", Price: 2, DurationHours: 168, Blurb: "Keeps the bakery cozy with a Cozy Studio · Paid Up badge for 7 days."},
	{ID: "hobby-club", Name: "Hobby Club Dues", Price: 3, DurationHours: 168, Blurb: "Floats arcade sparkles & music notes around your mascot for 7 days."},
}

var treatByID = map[string]Treat{}

func init() {
	for _, tr := range treats {
		treatByID[tr.ID] = tr
	}
}

// CatalogTreats returns all bakery treats with no active state.
func CatalogTreats() []Treat {
	out := make([]Treat, len(treats))
	copy(out, treats)
	return out
}

// LookupTreat returns a bakery treat by id.
func LookupTreat(id string) (Treat, error) {
	tr, ok := treatByID[id]
	if !ok {
		return Treat{}, fmt.Errorf("gear: unknown treat %q", id)
	}
	return tr, nil
}

// DecorateTreats stamps active status and remaining hours from st at now.
func DecorateTreats(st State, now time.Time) []Treat {
	if now.IsZero() {
		now = time.Now()
	}
	nowMs := now.UnixMilli()
	out := CatalogTreats()
	for i := range out {
		exp := st.Treats[out[i].ID]
		if exp > nowMs {
			out[i].Active = true
			out[i].ExpiresUnixMs = exp
			remMs := exp - nowMs
			hours := int((remMs + int64(time.Hour/time.Millisecond) - 1) / int64(time.Hour/time.Millisecond))
			if hours < 1 {
				hours = 1
			}
			out[i].RemainingHours = hours
		}
	}
	return out
}
