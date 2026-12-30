#!/usr/bin/env node
// Copies cake SVGs, avatar portraits, gear sprites, and room stages into
// web/dist-app/static-assets/ (or $STATIC_ASSETS_OUT) and writes wardrobe-catalog.json for static mode.
import { cpSync, mkdirSync, readdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { join, basename } from 'node:path'

// STATIC_ASSETS_OUT lets tests generate the catalog into a scratch directory.
const outRoot = process.env.STATIC_ASSETS_OUT || join('web', 'dist-app', 'static-assets')
mkdirSync(join(outRoot, 'cakes'), { recursive: true })
mkdirSync(join(outRoot, 'avatars'), { recursive: true })
mkdirSync(join(outRoot, 'gear'), { recursive: true })
mkdirSync(join(outRoot, 'stages'), { recursive: true })

// 1. Copy cake SVGs
for (const f of readdirSync('data/svg')) {
  if (f.endsWith('.svg')) {
    cpSync(join('data/svg', f), join(outRoot, 'cakes', f))
  }
}

// 2. Copy avatar portraits (*.png directly under data/avatars/)
const avatarMeta = new Map()
try {
  for (const c of JSON.parse(readFileSync('data/avatars/manifest.json', 'utf8')).characters || []) {
    avatarMeta.set(c.id, c)
  }
} catch {
  // Portraits still ship without bounds metadata.
}
const characters = []
for (const f of readdirSync('data/avatars').sort()) {
  if (!f.endsWith('.png')) continue
  cpSync(join('data/avatars', f), join(outRoot, 'avatars', f))
  const id = basename(f, '.png')
  const label = id
    .split(/[-_]+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ')
  const meta = avatarMeta.get(id) || {}
  characters.push({
    id,
    name: label,
    display_name: meta.display_name || label,
    portrait_url: `./static-assets/avatars/${f}`,
    // Animations are intentionally omitted: sprite strips are not shipped
    // statically, so clients draw the portrait still instead.
    ...(meta.anchor_offsets ? { anchor_offsets: meta.anchor_offsets } : {}),
    ...(meta.bounds ? { bounds: meta.bounds } : {}),
    ...(meta.bounds_source ? { bounds_source: meta.bounds_source } : {}),
  })
}

// 3. Copy gear sprites (head, eyewear, hand) and build static gear manifest + shop items
for (const slot of ['head', 'eyewear', 'hand']) {
  const src = join('data/gear', slot)
  if (existsSync(src)) {
    cpSync(src, join(outRoot, 'gear', slot), { recursive: true })
  }
}

const gearManifestRaw = JSON.parse(readFileSync('data/gear/manifest.json', 'utf8'))
const manifestItems = (gearManifestRaw.items || []).map((it) => ({
  sku: it.sku,
  label: it.label,
  slot: it.slot,
  url: './static-assets/gear/' + (it.file.includes('/') ? it.file : it.slot + '/' + it.file),
  scale: it.scale,
  offset_x: it.offset_x,
  offset_y: it.offset_y,
  rotation_deg: it.rotation_deg || 0,
  price: it.price || 3,
  rarity: it.rarity || 'common',
  category: it.category || (it.slot === 'head' || it.slot === 'eyewear' ? 'hats' : 'hobbies'),
  min_rank: it.min_rank || 1,
  blurb: it.blurb || '',
  wardrobe_slot: it.wardrobe_slot || (it.slot === 'hand' ? 'held_prop' : 'hair'),
}))

// 4. Copy stage plates & furniture
const stagesManifest = JSON.parse(readFileSync('data/stages/manifest.json', 'utf8'))
for (const st of stagesManifest.stages || []) {
  if (st.file && existsSync(join('data/stages', st.file))) {
    cpSync(join('data/stages', st.file), join(outRoot, 'stages', st.file))
  }
}
if (existsSync('data/stages/furniture')) {
  cpSync('data/stages/furniture', join(outRoot, 'stages', 'furniture'), { recursive: true })
}

const stages = (stagesManifest.stages || []).map((st) => ({
  id: st.id,
  label: st.label,
  url: st.file ? `./static-assets/stages/${st.file}` : '',
  width: st.width || 512,
  height: st.height || 290,
}))

const furniture = (stagesManifest.furniture || []).map((fn) => ({
  ...fn,
  url: fn.file ? `./static-assets/stages/${fn.file}` : '',
}))

// Serve the same merged stages manifest as GET /v1/stages/manifest.
const roomSlots = {}
const roomLayouts = {}
for (const room of ['living_room', 'bedroom', 'bathroom', 'kitchen']) {
  const path = join('data/stages', room, 'manifest.json')
  if (!existsSync(path)) continue
  const doc = JSON.parse(readFileSync(path, 'utf8'))
  roomLayouts[room] = { datums: doc.datums || {}, avatar: doc.avatar || {}, ...(Array.isArray(doc.lights) ? { lights: doc.lights } : {}) }
  for (const obj of doc.objects || []) {
    if (!roomSlots[obj.id]) roomSlots[obj.id] = {}
    roomSlots[obj.id][room] = {
      left: obj.left,
      top: obj.top,
      width: obj.width,
      height: obj.height,
      ...(obj.bottom_y ? { bottom_y: obj.bottom_y } : {}),
      anchor: obj.anchor,
      z: obj.z,
    }
  }
}
const mergedFurniture = furniture.map((fn) => ({
  ...fn,
  ...(roomSlots[fn.id] ? { slots: roomSlots[fn.id] } : {}),
}))
writeFileSync(join(outRoot, 'stages', 'manifest.json'), JSON.stringify({
  version: 1,
  stages,
  furniture: mergedFurniture,
  layouts: roomLayouts,
}))

for (const it of manifestItems) {
  const copied = join(outRoot, it.url.replace(/^\.\/static-assets\//, ''))
  if (!existsSync(copied)) throw new Error('Missing static gear asset: ' + it.url)
}

// Room shop items so players can unlock rooms in static mode too
const roomShopItems = [
  { id: 'room-living', stage_id: 'living_room', name: 'Living Room', price: 7, cost: 7, rarity: 'rare', category: 'rooms', min_rank: 1, blurb: 'Warm wooden floor, cozy hearth, and space for every trophy.', url: './static-assets/stages/living_room.png', wardrobe_slot: 'stage' },
  { id: 'room-kitchen', stage_id: 'kitchen', name: 'Bakery Kitchen', price: 7, cost: 7, rarity: 'rare', category: 'rooms', min_rank: 1, blurb: 'Tile counters and warm ovens — home turf for any baker.', url: './static-assets/stages/kitchen.png', wardrobe_slot: 'stage' },
  { id: 'room-bedroom', stage_id: 'bedroom', name: 'Cozy Bedroom', price: 7, cost: 7, rarity: 'rare', category: 'rooms', min_rank: 1, blurb: 'A quiet retreat after a marathon coding sprint.', url: './static-assets/stages/bedroom.png', wardrobe_slot: 'stage' },
  { id: 'room-bathroom', stage_id: 'bathroom', name: 'Spa Bathroom', price: 7, cost: 7, rarity: 'rare', category: 'rooms', min_rank: 1, blurb: 'Bubbles, crisp tiles, and zero production incidents.', url: './static-assets/stages/bathroom.png', wardrobe_slot: 'stage' },
]

const shopItems = [
  ...manifestItems.map((it) => ({
    id: it.sku,
    name: it.label,
    price: it.price,
    cost: it.price,
    rarity: it.rarity,
    category: it.category,
    min_rank: it.min_rank,
    blurb: it.blurb,
    url: it.url,
    wardrobe_slot: it.wardrobe_slot,
  })),
  ...roomShopItems,
]

const combos = JSON.parse(readFileSync('data/combos.json', 'utf8')).combos || []
let avatarAliases = {}
try {
  avatarAliases = JSON.parse(readFileSync('data/avatar_aliases.json', 'utf8'))
} catch {
  // Legacy avatar ids simply stay unresolved when the alias file is absent.
}

const catalogOut = {
  v: 1,
  characters,
  stages,
  furniture: mergedFurniture,
  layouts: stagesManifest.layouts || roomLayouts,
  manifest: manifestItems,
  shop_items: shopItems,
  combos,
  avatar_aliases: avatarAliases,
}

writeFileSync(join(outRoot, 'wardrobe-catalog.json'), JSON.stringify(catalogOut))
console.log(`Generated static-assets: ${characters.length} avatars, ${manifestItems.length} gear overlays, ${stages.length} stages`)
