# CC0 assets in the 3D bedroom

These files were downloaded for the `cc0-props-spike` branch. Each model page on [cc0-models.com](https://cc0-models.com) lists **CC0 1.0**. The compressed copies live in `web/public/models/cc0/`.

Compression was a one-off `npx @gltf-transform/cli` pass: meshopt, WebP textures, 512px (the plant uses 256px), and light simplification. No Draco decoder is required. Runtime loading uses Three.js `GLTFLoader` and `MeshoptDecoder`.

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

Grab3D's headphones page and `LICENSE.txt` say the model is CC0 1.0 and that the geometry was built procedurally, not generated as AI content. The other nine models are Poly Haven scans or models, not marked AI on cc0-models.com.

The Mid Century Lounge Chair is the statement piece on the open front floor, clear of the desk and the customize camera. Retro TV is CC0 1.0 on https://cc0-models.com/m/gr-retro-tv/, but its Grab3D download could not be retrieved here, so it was left out. Boombox, Cassette Player, Wooden Crate 01, and Vintage Electric Kettle were also left out to keep the floor open.

Placements, with Pickle about 1.6 m and the wardrobe 2.35 m: alarm clock, cake, binoculars, and vase spaced across the dresser, desk lamp and camera on the desk, ukulele on the floor in front of the desk, potted plant on the right floor, lounge chair on the open front floor. Tabletop pieces are a little larger than life so they still read from the room camera.

On Alien, headphones hide the ear discs and leave the built-in antenna visible, because the discs sit where the cups land and the antenna rises above the band.
