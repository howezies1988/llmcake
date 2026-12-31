// Central catalog for this refinement. All surfaces are generated in-repo.
export const ASSET_CATALOG = [
  {
    id: 'proc-wood-grain',
    source: 'llmcake procedural canvas',
    license: 'original to this repository',
    dimensions: '128x128 canvas texture, repeat 2',
    material_profile: 'wood, roughness 0.62, metalness 0.04',
    compatibility: 'floors, furniture frames, shelves, cabinet posts',
  },
  {
    id: 'proc-plaster',
    source: 'llmcake procedural canvas',
    license: 'original to this repository',
    dimensions: '64x64 canvas texture, repeat 3',
    material_profile: 'plaster, roughness 0.88',
    compatibility: 'bedroom walls',
  },
  {
    id: 'proc-fabric',
    source: 'llmcake procedural canvas',
    license: 'original to this repository',
    dimensions: '64x64 canvas texture, repeat 2',
    material_profile: 'fabric, roughness 0.92',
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
    dimensions: '64x64 radial canvas decal',
    material_profile: 'unlit transparent contact shadow',
    compatibility: 'furniture bases and character feet',
  },
]

export function listAssetCatalog() {
  return ASSET_CATALOG.slice()
}
