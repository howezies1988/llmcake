# Interior stages

Empty room plates and cropped furniture sprites for the live avatar stage. They were composed offline from Bitglow's Pixel Interior living room and kitchen tileset (v1.1), bedroom tileset (v1.1), and bathroom tileset (v1.0).

## License

Bitglow Asset License. Personal and commercial use is allowed. The raw tileset sheets are not in this repository and must not be redistributed, resold, or offered as a download.

Credit: Bitglow.

## Plates

Each room plate is a 512x290 nearest-neighbor scale of a 256x145 wall-and-floor composition, the same frame as the kitchen. `kitchen.png` uses a light grey wall and dark tile from 39.5%. `living_room.png` uses a cream wall, white wainscot from 22.5%, and wood floor from 43.5%. `bedroom.png` uses a burgundy wall and wood floor from 34%. `bathroom.png` uses a grey wall and tile from 42.5%. Brightness is reduced by 25% so avatar outlines stay readable.

`none` is the plain stage. It has no PNG.

Furniture sprites live in `furniture/`. Each crop is darkened by 25% and scaled 3x with nearest-neighbor so the objects sit at avatar scale. Each piece has a fixed `x`,`y` slot in the rooms listed in the manifest. Living room pieces also have percent `left`,`top`,`width`,`height` bounds in `living_room/manifest.json`. Bedroom pieces use the same percent bounds in `bedroom/manifest.json`. Bathroom pieces use the same percent bounds in `bathroom/manifest.json`. Kitchen pieces use the same percent bounds in `kitchen/manifest.json`. Each room manifest also lists a `lights` array (`id`, percent `x`,`y`, `radius`, and `kind` of `hearth`, `lamp`, or `string`) for the time-of-day CSS halos. Rooms and furniture are shop items paid in slices. Buying and equipping a room unlocks the furniture that belongs only to that room.

Rebuild plates and furniture from unzipped packs that stay outside the repo:

```
go run ./cmd/bake-stages -src /path/to/pixelinterior_LRK -br /path/to/pixelinterior_BR -ba /path/to/pixelinterior_BA -out data/stages
```
