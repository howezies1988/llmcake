# CC0 assets in the 3D bedroom

These files were downloaded for the `cc0-props-spike` branch. Each model page on [cc0-models.com](https://cc0-models.com) lists **CC0 1.0**. The compressed copies live in `web/public/models/cc0/`.

Compression was a one-off `npx @gltf-transform/cli` pass: meshopt, WebP textures, 512px (the plant uses 256px), and light simplification. No Draco decoder is required. Runtime loading uses Three.js `GLTFLoader` and `MeshoptDecoder`.

| Name | Page | Source file | License | Original | Compressed |
| --- | --- | --- | --- | --- | --- |
| Headphones | https://cc0-models.com/m/gr-headphones/ | https://grab3d.com/dl/headphones/headphones.glb | CC0 1.0 | 1,762,108 bytes listed | not downloaded in this environment |
| Alarm Clock 01 | https://cc0-models.com/m/ph-alarm_clock_01/ | Poly Haven GLB linked from that page | CC0 1.0 | 1,654,600 bytes | 132,856 bytes |
| Desk Lamp Arm 01 | https://cc0-models.com/m/ph-desk_lamp_arm_01/ | Poly Haven GLB linked from that page | CC0 1.0 | 2,874,984 bytes | 240,424 bytes |
| Camera 01 | https://cc0-models.com/m/ph-Camera_01/ | Poly Haven GLB linked from that page | CC0 1.0 | 2,437,688 bytes | 398,208 bytes |
| Strawberry Chocolate Cake | https://cc0-models.com/m/ph-strawberry_chocolate_cake/ | Poly Haven GLB linked from that page | CC0 1.0 | 3,330,912 bytes | 336,860 bytes |
| Antique Ceramic Vase 01 | https://cc0-models.com/m/ph-antique_ceramic_vase_01/ | Poly Haven GLB linked from that page | CC0 1.0 | 525,336 bytes | 82,440 bytes |
| Binoculars | https://cc0-models.com/m/ph-binoculars/ | Poly Haven GLB linked from that page | CC0 1.0 | 1,947,600 bytes | 182,136 bytes |
| Ukulele 01 | https://cc0-models.com/m/ph-Ukulele_01/ | Poly Haven GLB linked from that page | CC0 1.0 | 806,704 bytes | 140,256 bytes |
| Potted Plant 02 | https://cc0-models.com/m/ph-potted_plant_02/ | Poly Haven GLB linked from that page | CC0 1.0 | 2,633,128 bytes | 365,856 bytes |

Grab3D's headphones page and `LICENSE.txt` say the model is CC0 1.0 and that the geometry was built procedurally, not generated as AI content. The other eight models are Poly Haven scans or models, not marked AI on cc0-models.com.

Skipped on purpose: Retro TV, Boombox, and Cassette Player are Grab3D models, and this environment could not download from grab3d.com while the Poly Haven props were available from the GitHub mirrors linked on cc0-models.com. Mid Century Lounge Chair and Wooden Crate 01 were left out so the bedroom would not get more furniture than the floor can hold. Vintage Electric Kettle is more of a kitchen prop.
