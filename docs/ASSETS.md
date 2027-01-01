# CC0 assets in the 3D bedroom

These files were downloaded for the `cc0-props-spike` branch. Each model page on [cc0-models.com](https://cc0-models.com) lists **CC0 1.0**. The compressed copies live in `web/public/models/cc0/`.

Compression was a one-off `npx @gltf-transform/cli` pass: meshopt, WebP textures, and light simplification. Small props use 512px textures. The plant uses 256px. The Old Iron Bed uses 1024px so the iron and striped bedding still read up close. No Draco decoder is required. Runtime loading uses Three.js `GLTFLoader` and `MeshoptDecoder`.

| Name | Page | Source file | License | Original | Compressed |
| --- | --- | --- | --- | --- | --- |
| Headphones | https://cc0-models.com/m/gr-headphones/ | https://grab3d.com/dl/headphones/headphones.glb | CC0 1.0 | 1,762,108 bytes | 178,820 bytes |
| Alarm Clock 01 | https://cc0-models.com/m/ph-alarm_clock_01/ | Poly Haven GLB linked from that page | CC0 1.0 | 1,654,600 bytes | 132,856 bytes |
| Desk Lamp Arm 01 | https://cc0-models.com/m/ph-desk_lamp_arm_01/ | Poly Haven GLB linked from that page | CC0 1.0 | 2,874,984 bytes | 240,424 bytes |
| Camera 01 | https://cc0-models.com/m/ph-Camera_01/ | Poly Haven GLB linked from that page | CC0 1.0 | 2,437,688 bytes | 398,208 bytes |
| Strawberry Chocolate Cake | https://cc0-models.com/m/ph-strawberry_chocolate_cake/ | Poly Haven GLB linked from that page | CC0 1.0 | 3,330,912 bytes | 336,860 bytes |
| Antique Ceramic Vase 01 | https://cc0-models.com/m/ph-antique_ceramic_vase_01/ | Poly Haven GLB linked from that page | CC0 1.0 | 525,336 bytes | 82,440 bytes |
| Binoculars | https://cc0-models.com/m/ph-binoculars/ | Poly Haven GLB linked from that page | CC0 1.0 | 1,947,600 bytes | 182,136 bytes |
| Ukulele 01 | https://cc0-models.com/m/ph-Ukulele_01/ | Poly Haven GLB linked from that page | CC0 1.0 | 806,704 bytes | 140,256 bytes |
| Potted Plant 02 | https://cc0-models.com/m/ph-potted_plant_02/ | Poly Haven GLB linked from that page | CC0 1.0 | 2,633,128 bytes | 365,856 bytes |
| Mid Century Lounge Chair | https://cc0-models.com/m/ph-mid_century_lounge_chair/ | Poly Haven GLB linked from that page | CC0 1.0 | 2,086,320 bytes | 107,000 bytes |
| Old Iron Bed | https://cc0-models.com/m/gr-old-iron-bed/ | Grab3D GLB supplied for this spike | CC0 1.0 | 1,370,636 bytes | 271,856 bytes |
| Retro TV | https://cc0-models.com/m/gr-retro-tv/ | Grab3D GLB supplied for this spike | CC0 1.0 | 820,096 bytes | 118,628 bytes |
| Boombox | https://cc0-models.com/m/ph-boombox/ | Poly Haven GLB linked from that page | CC0 1.0 | 3,067,184 bytes | 242,528 bytes |
| Cassette Player | https://cc0-models.com/m/ph-cassette_player/ | Poly Haven GLB linked from that page | CC0 1.0 | 942,904 bytes | 157,776 bytes |
| Wooden Crate 01 | https://cc0-models.com/m/ph-wooden_crate_01/ | Poly Haven GLB linked from that page | CC0 1.0 | 2,275,456 bytes | 136,524 bytes |
| Filmstrip Projector 8mm | https://cc0-models.com/m/ph-filmstrip_projector_8mm/ | Poly Haven GLB linked from that page | CC0 1.0 | 3,113,288 bytes | 379,284 bytes |
| Christmas Elf, rigged | https://cc0-models.com/m/gr-christmas-elf/ | Grab3D GLB supplied for the elf branch, `christmas-elf-rigged.glb` | CC0 1.0 | 14,815,128 bytes | 712,976 bytes |

The 16 bedroom files total **3,471,452 bytes**, under the earlier 4.5 MB budget. Every small model is under 400 KB. The bed is under 600 KB. The elf is a separate character asset, under the 1.5 MB target.

The elf was welded, simplified to 27,000 triangles and 24,163 vertices, resized to 1024px WebP textures, and meshopt-compressed. Skin weights and the 24-joint skeleton stayed intact. The baked `walk` and `run` clips are still in the file, but the room does not play them.

Grab3D's headphones, Old Iron Bed, and Retro TV pages list CC0 1.0. The other models are Poly Haven scans or models, not marked AI on cc0-models.com.

## Placements

With the Elf about 1.70 m and the wardrobe 2.35 m:

- Old Iron Bed replaces the procedural starter bed at `[0.15, 0, -1.55]`. Width and length are fitted to a double bed, about 1.37 m by 1.91 m. The authored iron height stays about 1.38 m. The source headboard faces the back wall. The catalog `Bed` item uses this same model, and falls back to the procedural bed only if the GLB has not loaded.
- Alarm Clock 01 sits on the right nightstand at `[1.68, 0.58, -2.44]`, turned so the bells and dial face the room camera. The right lamp was moved back to leave the clock a clear spot.
- Retro TV stands on the dresser at `[2.55, 0.95, -2.35]`, about 0.62 m across, with the cake and vase still on the same top.
- Boombox sits on the tall cabinet at `[3.05, 1.84, -0.18]`, beside the binoculars.
- Cassette Player stands on the desk at `[-2.00, 0.78, 1.40]`, between the desk lamp and the camera.
- Filmstrip Projector 8mm sits on the left nightstand at `[-1.45, 0.58, -2.55]`.
- Wooden Crate 01 sits on the open floor at `[1.85, 0, 2.15]`, in front of the plant and clear of the lounge chair.
- Desk lamp and camera stay on the desk. The ukulele stays on the floor in front of the desk. The potted plant stays on the right floor. The lounge chair stays on the open front floor.

Tabletop pieces are a little larger than life so they still read from the room camera.

## Notes

The iron bed's bedding atlas is cream with pink stripes. A rose multiply on the cloth materials keeps that closer to the room's pink blanket. The iron itself stays mint. From the room view the blanket reads pale, with the pink mostly in the stripes and pillows.

The alarm clock reads clearly from the default room camera: bells, dial, and feet are visible on the nightstand. The cassette player is a small dark box from that same view; the speaker grille is easier to see up close. The boombox reads as a dark radio on the cabinet, and its speaker face is clearer from a closer angle.

Modern Arm Chair 01 was left out. The lounge chair already occupies the open front floor, and a second chair would crowd the walking space. Desk Lamp was also left out because the desk already has Desk Lamp Arm 01.

On Alien, headphones hide the ear discs and leave the built-in antenna visible, because the discs sit where the cups land and the antenna rises above the band.

## Jelly Slime

The selector label is **Slime**. The saved id stays `pickle_001`, so older bedroom looks still load the character who lives here. Alien is unchanged. If the slime file has not loaded, the room falls back to the old Pickle mesh.

The model is the Jelly Slime from Irkhin Games' Monsters Pack: [https://roman-irhin.itch.io/monsters-enemies-bosses-pack](https://roman-irhin.itch.io/monsters-enemies-bosses-pack). Credit: Irkhin Games. The Irkhin Games Free Asset License v1.0 allows use and modification in a finished project, including embedding the files there. The files may not be redistributed as standalone assets. The original pack and the other models are not in this repository.

The source file is 1,337,636 bytes. A dev-time `gltf-transform meshopt` pass keeps the skin and the `idle`, `hop`, and `flinch` clips and writes `web/public/models/cc0/jelly_slime.glb` at 314,976 bytes. Runtime loading uses Three.js `GLTFLoader` and `MeshoptDecoder`. Frozen captures wait until the slime is in the scene.

The slime has no legs, so the baked clips are the motion. An `AnimationMixer` plays `idle` while standing and `hop` while moving. The hop clip is about 0.85 s and stays in place. The blob is airborne from about 0.12 s to 0.48 s, and wander travel happens only in that window so the body does not slide. Clips crossfade. Wave and celebrate play a quicker hop, and celebrate adds a small squash. A tap on the slime plays `flinch`. Blink is dropped.

The blob stays about 1.0 m tall, with the bottom planted at y = 0. Air, Depth, and Syrup stay blended with depth writes off. There is no transmission. Roughness is lifted a little so the cozy lights do not blow out the jelly. The opaque jelly and film meshes cast the shadow.

`socket_head` sits on top of the blob and follows the animated crown. `socket_face` follows the glass eye. Headphones and sunglasses fit those sockets. The baseball cap, antenna, and utility vest are refused, because the slime has no brim, no antenna socket, and no chest.

Screenshots and the wander clip for this pass are in `docs/screenshots/slime/`.

## WoodFloor064

The bedroom floor uses ambientCG **WoodFloor064**: [https://ambientcg.com/view?id=WoodFloor064](https://ambientcg.com/view?id=WoodFloor064). License: **CC0 1.0**. Credit: ambientCG.

The 1K JPG color, NormalGL, and roughness maps were resized only as needed (they were already 1024) and converted to WebP. Roughness is packed into the normal map alpha, then unpacked at load into a roughness map. Shipped files:

| File | Bytes |
| --- | --- |
| `web/public/textures/woodfloor064/color.webp` | 66,846 |
| `web/public/textures/woodfloor064/normal-rough.webp` | 326,554 |
| Total | 393,400 |

The color map is sRGB. The normal and roughness maps stay linear. The tile repeats twice across the 7.2 m room, so the planks read about 12 cm wide. Anisotropy uses the renderer's maximum so the isometric view stays crisp. The slab and the darker base trim stay. The old procedural plank strips are gone, because the photo texture now carries the boards.

The source color map is dark, so the shipped WebP is brightened and slightly desaturated before tinting with `#f3e6d6`. Roughness stays high (`0.94`) so the floor stays matte and less orange under the cozy lights. Frozen captures wait for these textures with the other room assets, then the shadow map is marked dirty.

Before and after floor shots are `docs/screenshots/slime/floor-before.png` and `floor-after.png`.

## Concrete Wall 01

The interior wall faces use Free Stylized **Concrete Wall 01**: [https://freestylized.com/material/concrete_wall_01/](https://freestylized.com/material/concrete_wall_01/). The license is royalty free for commercial and non-commercial use. Credit: Free Stylized.

The 1K PNG color, NormalGL, roughness, and ambient occlusion maps were kept at 1024 and converted to WebP. Height and NormalDX are unused. Roughness and AO share one texture: AO in red, roughness in green. Shipped files:

| File | Bytes |
| --- | --- |
| `web/public/textures/concrete_wall_01/color.webp` | 14,682 |
| `web/public/textures/concrete_wall_01/normal.webp` | 20,758 |
| `web/public/textures/concrete_wall_01/rough-ao.webp` | 19,796 |
| Total | 55,236 |

The color map is sRGB. Normal, roughness, and AO stay linear. Each tile covers about 2.4 m, and the normal strength stays low (`0.32`). The wall boxes, caps, trim, window, and wall art stay. The boxes themselves use a warm cream plaster so the edges match.

The walls keep the texture's own pale cream. The material multiply is `#fff8f0`, a warm white, so the plaster stays cream rather than pink or grey. Frozen captures wait for these maps with the floor, then the shadow map is marked dirty.

Before and after wall shots are `docs/screenshots/slime/wall-before.png` and `wall-after.png`.

## Elf character

The earlier elf pass used the selector label **Elf**. That character is replaced by the Jelly Slime above. The notes below are from that pass.

The elf keeps the procedural wander, tap-to-move, and stride `speed * dt * 9.2`. Hip, knee, shoulder, and elbow rotations follow that same stride. Idle breathing, wave, and celebrate are posed on the bones too. The face has no separate eye meshes, so blinks are dropped.

`socket_head` follows the Head bone, `socket_face` follows `headfront`, and `socket_chest` follows the Spine. Headphones, sunglasses, and the utility vest fit those sockets. The baseball cap is refused with "The elf already wears a hat, so the baseball cap stays off."

Screenshots and the wander clip for this pass are in `docs/screenshots/elf/`.

Screenshots for this pass are `docs/screenshots/cc0/v3-desktop.png`, `v3-phone.png`, `v3-bed.png`, and `v3-tv.png`.

## Grab3D furniture

The `cozy-furniture` branch replaces the remaining procedural starter furniture with CC0 models from [Grab3D furniture](https://grab3d.com/models/furniture/). Each page lists **CC0 1.0**. The download URL pattern is `https://grab3d.com/dl/<slug>/<slug>.glb`. Compressed copies live in `web/public/models/cc0/`.

Compression was a one-off `npx @gltf-transform/cli` pass: weld, resize to 512px or 1024px, WebP, then meshopt. Runtime loading still uses Three.js `GLTFLoader` and `MeshoptDecoder`. These files are lazy-loaded with the other CC0 props. Frozen captures wait until they are in the scene.

| Name | Page | Source file | License | Original | Compressed |
| --- | --- | --- | --- | --- | --- |
| Old Wardrobe, light | https://grab3d.com/models/furniture/old-wardrobe-light/ | https://grab3d.com/dl/old-wardrobe-light/old-wardrobe-light.glb | CC0 1.0 | 977,824 bytes | 316,804 bytes |
| Bookshelf | https://grab3d.com/models/furniture/bookshelf/ | https://grab3d.com/dl/bookshelf/bookshelf.glb | CC0 1.0 | 2,897,208 bytes | 426,120 bytes |
| Dresser | https://grab3d.com/models/furniture/dresser/ | https://grab3d.com/dl/dresser/dresser.glb | CC0 1.0 | 903,224 bytes | 99,036 bytes |
| Nightstand | https://grab3d.com/models/furniture/nightstand/ | https://grab3d.com/dl/nightstand/nightstand.glb | CC0 1.0 | 720,720 bytes | 61,596 bytes |
| Desk Lamp | https://grab3d.com/models/furniture/desk-lamp/ | https://grab3d.com/dl/desk-lamp/desk-lamp.glb | CC0 1.0 | 722,976 bytes | 138,480 bytes |
| Office Desk | https://grab3d.com/models/furniture/office-desk/ | https://grab3d.com/dl/office-desk/office-desk.glb | CC0 1.0 | 967,176 bytes | 111,252 bytes |
| Dining Chair | https://grab3d.com/models/furniture/dining-chair/ | https://grab3d.com/dl/dining-chair/dining-chair.glb | CC0 1.0 | 613,796 bytes | 88,712 bytes |
| Rug | https://grab3d.com/models/furniture/rug/ | https://grab3d.com/dl/rug/rug.glb | CC0 1.0 | 857,032 bytes | 165,628 bytes |
| Curtains | https://grab3d.com/models/furniture/curtains/ | https://grab3d.com/dl/curtains/curtains.glb | CC0 1.0 | 1,250,164 bytes | 218,168 bytes |
| String Lights | https://grab3d.com/models/furniture/string-lights/ | https://grab3d.com/dl/string-lights/string-lights.glb | CC0 1.0 | 992,596 bytes | 166,996 bytes |
| Wall Art | https://grab3d.com/models/furniture/wall-art/ | https://grab3d.com/dl/wall-art/wall-art.glb | CC0 1.0 | 945,284 bytes | 162,284 bytes |
| Wall Clock | https://grab3d.com/models/furniture/wall-clock/ | https://grab3d.com/dl/wall-clock/wall-clock.glb | CC0 1.0 | 1,230,160 bytes | 109,420 bytes |
| Wingback Chair | https://grab3d.com/models/furniture/wingback-chair/ | https://grab3d.com/dl/wingback-chair/wingback-chair.glb | CC0 1.0 | 693,252 bytes | 110,464 bytes |
| Side Table | https://grab3d.com/models/furniture/side-table/ | https://grab3d.com/dl/side-table/side-table.glb | CC0 1.0 | 550,272 bytes | 82,340 bytes |
| Pouf | https://grab3d.com/models/furniture/pouf/ | https://grab3d.com/dl/pouf/pouf.glb | CC0 1.0 | 713,752 bytes | 123,928 bytes |
| Floor Lamp | https://grab3d.com/models/furniture/floor-lamp/ | https://grab3d.com/dl/floor-lamp/floor-lamp.glb | CC0 1.0 | 711,096 bytes | 111,384 bytes |
| Coat Rack | https://grab3d.com/models/furniture/coat-rack/ | https://grab3d.com/dl/coat-rack/coat-rack.glb | CC0 1.0 | 1,011,116 bytes | 160,664 bytes |
| Blanket | https://grab3d.com/models/furniture/blanket/ | https://grab3d.com/dl/blanket/blanket.glb | CC0 1.0 | 1,176,536 bytes | 156,648 bytes |
| Cushion | https://grab3d.com/models/furniture/cushion/ | https://grab3d.com/dl/cushion/cushion.glb | CC0 1.0 | 836,384 bytes | 136,632 bytes |
| Houseplant Set | https://grab3d.com/models/furniture/houseplant-set/ | https://grab3d.com/dl/houseplant-set/houseplant-set.glb | CC0 1.0 | 1,337,696 bytes | 240,960 bytes |

The 20 furniture files total **3,187,516 bytes**. With the earlier bedroom props and the Old Iron Bed, room GLBs other than the elf total **6,658,968 bytes**. Every small piece is under 400 KB. The wardrobe and bookshelf are under 600 KB.

Catalog ids stay the same. `wardrobe`, `dresser`, `nightstand-left`, `nightstand-right`, `lamp-left`, `lamp-right`, `bookshelf`, `rug-center`, `string-lights`, `houseplant`, and `bed` still map to those ids. A catalog piece placed later uses the matching Grab3D model when it has loaded, and the procedural mesh only if the GLB is missing. The API and D1 schema are unchanged.

### What replaced what

- Procedural wardrobe → Old Wardrobe, light. The cobweb node stays hidden.
- Procedural bookshelf → Bookshelf. The ladder shelf was left out because the closed bookcase holds the desk corner more calmly.
- Procedural dresser → Dresser. Retro TV, cake, and vase stay on top.
- Both procedural nightstands → Nightstand. The filmstrip projector stays on the left, and the alarm clock stays on the right.
- Both procedural night lamps → Desk Lamp.
- Procedural desk and chair → Office Desk and Dining Chair. Desk Lamp Arm 01, the cassette player, and the camera stay on the desk. The ukulele stays on the floor in front of it.
- Procedural rug → Rug, kept open for wandering.
- Procedural window curtains → Curtains, warmed from sage to linen. The window frame stays.
- Procedural string lights → String Lights, stood behind the bed so the posts stay out of the walking path.
- Procedural houseplant → Houseplant Set, moved to the front-right corner.
- Procedural paintings → Wall Art on the back wall, with the Wall Clock beside it.
- Reading corner, new: Wingback Chair, Side Table, Pouf, and Floor Lamp.
- Coat Rack stands in the back-left corner by the wardrobe.

The Old Iron Bed stays. The Grab3D blanket model is a drying rack plus a folded stack. Only the folded stack goes on the mattress, tinted rose. The cushion pile sits at the headboard. The rack itself is left out so it does not stand in the walkway beside the bed.

Kept CC0 props: retro TV, alarm clock, headphones, ukulele, cake, vase, potted plant, and lounge chair. The lounge chair stays on the front floor, clear of the rug. The wooden crate, boombox, binoculars, camera, cassette player, desk lamp arm, and filmstrip projector also stay. Nothing from that liked set was dropped.

Left unused from the downloaded set: armchair, bean-bag chair, and papasan chair, because the wingback already makes the reading corner; ladder shelf, because the bookcase fits the wall better; curtains-light, because the regular curtains were warmed instead; old-wardrobe, because the light wardrobe matches the pink dressers.

Material tweaks: the wingback fabric is shifted from blue to dusty rose, and the wood legs stay wood. Curtain cloth is shifted to linen. The folded blankets are shifted to rose. Wood pieces keep their own finish, with the same warm roughness lift used for the earlier props.

Screenshots for this pass are in `docs/screenshots/cozy/`.
