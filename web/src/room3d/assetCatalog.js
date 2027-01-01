// Central catalog for this refinement. All surfaces are generated in-repo.
export const ASSET_CATALOG = [
  {
    id: 'proc-wood-grain',
    source: 'llmcake procedural canvas',
    license: 'original to this repository',
    dimensions: '128x128 prop maps and 256x256 floor maps with roughness, bump, and normal',
    material_profile: 'wood, roughness 0.62, metalness 0.04, plank seams on the floor',
    compatibility: 'furniture frames, shelves, cabinet posts',
  },
  {
    id: 'woodfloor064',
    source: 'https://ambientcg.com/view?id=WoodFloor064',
    license: 'CC0 1.0',
    dimensions: '1024px WebP color plus a normal map with roughness packed in alpha, 385748 bytes total',
    material_profile: 'MeshStandardMaterial, sRGB color, linear normal and roughness, repeat 2, roughness 0.94',
    compatibility: 'bedroom floor surface, with the procedural slab and base trim kept',
  },
  {
    id: 'concrete-wall-01',
    source: 'https://freestylized.com/material/concrete_wall_01/',
    license: 'Free Stylized, royalty free for commercial and non-commercial use',
    dimensions: '1024px WebP color, NormalGL, and packed roughness plus AO, 55236 bytes total',
    material_profile: 'MeshStandardMaterial, cream color, subtle normal 0.32, tile about 2.4 m',
    compatibility: 'interior faces of the bedroom walls',
  },
  {
    id: 'proc-plaster',
    source: 'llmcake procedural canvas',
    license: 'original to this repository',
    dimensions: '128x128 canvas maps, repeat 3',
    material_profile: 'plaster, roughness 0.86-0.96, fine grain bump',
    compatibility: 'bedroom walls',
  },
  {
    id: 'proc-fabric',
    source: 'llmcake procedural canvas',
    license: 'original to this repository',
    dimensions: '128x128 weave maps, repeat 3',
    material_profile: 'fabric, roughness ~0.9, sheen 0.42, weave normal',
    compatibility: 'bedding, curtains, rug',
  },
  {
    id: 'proc-glass',
    source: 'llmcake MeshStandardMaterial',
    license: 'original to this repository',
    dimensions: 'n/a',
    material_profile: 'cabinet glass MeshStandard opacity 0.08-0.16; window pane unlit opacity 0.1',
    compatibility: 'window and display cabinet',
  },
  {
    id: 'proc-ceramic-metal',
    source: 'llmcake MeshStandardMaterial profiles',
    license: 'original to this repository',
    dimensions: 'n/a',
    material_profile: 'ceramic roughness 0.34; metal roughness 0.32 metalness 0.72',
    compatibility: 'pots, lamp stems, knobs, cabinet collectibles',
  },
  {
    id: 'proc-snow-scenery',
    source: 'llmcake MeshStandardMaterial',
    license: 'original to this repository',
    dimensions: 'n/a',
    material_profile: 'snow roof roughness 0.95; window exterior uses unlit snow and dusk sky planes',
    compatibility: 'roof caps and window exterior drifts',
  },
  {
    id: 'proc-contact-shadow',
    source: 'llmcake procedural canvas',
    license: 'original to this repository',
    dimensions: '256x256 radial canvas decal',
    material_profile: 'unlit transparent contact shadow, opacity 0.05-0.12',
    compatibility: 'furniture bases and character feet',
  },
]

export function listAssetCatalog() {
  return ASSET_CATALOG.slice()
}
