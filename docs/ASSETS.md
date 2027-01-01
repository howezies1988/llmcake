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

## Elf character

The selector label is **Elf**. The saved id stays `pickle_001`, so older bedroom looks still load the character who lives here. Alien is unchanged.

The elf keeps the procedural wander, tap-to-move, and stride `speed * dt * 9.2`. Hip, knee, shoulder, and elbow rotations follow that same stride. Idle breathing, wave, and celebrate are posed on the bones too. The face has no separate eye meshes, so blinks are dropped.

`socket_head` follows the Head bone, `socket_face` follows `headfront`, and `socket_chest` follows the Spine. Headphones, sunglasses, and the utility vest fit those sockets. The baseball cap is refused with "The elf already wears a hat, so the baseball cap stays off."

Screenshots and the wander clip for this pass are in `docs/screenshots/elf/`.

Screenshots for this pass are `docs/screenshots/cc0/v3-desktop.png`, `v3-phone.png`, `v3-bed.png`, and `v3-tv.png`.
