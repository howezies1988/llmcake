import { isStaticMode, staticAssetUrl } from '../adapters/mode.js'

export function furnitureFromCatalog(ids, catalog) {
  const want = new Set(ids || [])
  return (catalog || []).filter((row) => row && want.has(row.id))
}

export function equippedFurnitureIds(items) {
  return (items || [])
    .filter((item) => item && item.equipped && item.category === 'furniture')
    .map((item) => item.id)
}

export function furnitureFitsRoom(row, room) {
  if (!row || !room || room === 'none' || !Array.isArray(row.rooms) || !row.rooms.includes(room)) return false
  if (room === 'living_room' || room === 'bedroom' || room === 'bathroom' || room === 'kitchen') {
    return Boolean(row.slots && row.slots[room])
  }
  return true
}

const STAGE_PX = {
  living_room: [512, 290],
  kitchen: [512, 290],
  bedroom: [512, 290],
  bathroom: [512, 290],
}

export function stagePixels(stage, catalog) {
  const row = Array.isArray(catalog) ? catalog.find((item) => item && item.id === stage) : null
  const width = row && Number(row.width)
  const height = row && Number(row.height)
  if (width > 0 && height > 0) return { width, height }
  const pair = STAGE_PX[stage]
  return pair ? { width: pair[0], height: pair[1] } : null
}

export function stageAvatarStyle(layout, stage, catalog) {
  const style = {}
  const px = stagePixels(stage, catalog)
  if (px) {
    style['--stage-w'] = String(px.width)
    style['--stage-h'] = String(px.height)
  }
  const avatar = layout && layout.avatar ? layout.avatar : null
  const left = avatar ? Number(avatar.left) : NaN
  const bottomY = avatar ? Number(avatar.bottom_y) : NaN
  if (Number.isFinite(left) && Number.isFinite(bottomY)) {
    style['--stage-avatar-left'] = `${left}%`
    style['--stage-avatar-bottom'] = `${100 - bottomY}%`
  }
  return Object.keys(style).length ? style : undefined
}

export function previewRoom(stage, preview, catalog) {
  if (preview && preview.category === 'rooms' && preview.id && preview.id !== 'none') {
    return preview.id
  }
  if (preview && preview.category === 'furniture') {
    const row = (catalog || []).find((item) => item && item.id === preview.id)
    if (row && Array.isArray(row.rooms) && row.rooms.length) {
      if (stage && row.rooms.includes(stage)) return stage
      return row.rooms[0]
    }
  }
  return stage && stage !== 'none' ? stage : 'none'
}

// Older furniture has only x/y coordinates. Give it a room placement so it can
// still be previewed and displayed in the room where it is sold.
function placedFurniture(row, room) {
  if (furnitureFitsRoom(row, room)) return row
  if (!row || !row.url || !STAGE_PX[room] || !Array.isArray(row.rooms) || !row.rooms.includes(room)) return null
  if (row.slots && row.slots[room]) return null
  const [stageW, stageH] = STAGE_PX[room]
  const w = Number(row.width)
  const h = Number(row.height)
  if (!(w > 0) || !(h > 0) || row.x == null || row.y == null) return null
  const x = Number(row.x)
  const y = Number(row.y)
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null
  const width = Math.min(100, (w / stageW) * 0.82 * (stageH / 512) * 100)
  const height = Math.min(100, (h / 512) * 0.82 * 100)
  return {
    ...row,
    slots: {
      ...(row.slots || {}),
      [room]: {
        left: Math.max(0, Math.min(x, 100 - width)),
        top: Math.max(0, Math.min(y, 100 - height)),
        width,
        height,
        anchor: 'center',
        z: 0,
      },
    },
  }
}

export function previewFurniture(equipped, preview, catalog, stage) {
  const room = previewRoom(stage, preview, catalog)
  if (room === 'none') return []
  const ids = equippedFurnitureIds(equipped)
  if (preview && preview.category === 'furniture' && !ids.includes(preview.id)) {
    ids.push(preview.id)
  }
  const placed = furnitureFromCatalog(ids, catalog)
    .map((row) => placedFurniture(row, room))
    .filter(Boolean)
  const seen = new Set(placed.map((row) => row.id))
  for (const row of catalog || []) {
    if (row && row.fixture && furnitureFitsRoom(row, room) && !seen.has(row.id)) placed.push(row)
  }
  return placed
}

export function previewStageSrc(stageSrc, preview, catalog, stage) {
  const room = previewRoom(stage, preview, catalog)
  if (room === 'none') return ''
  if (preview && preview.category === 'rooms' && preview.url) return preview.url
  if (stageSrc && room === stage) return stageSrc
  if (isStaticMode) return staticAssetUrl('stages/' + encodeURIComponent(room) + '.png')
  return `/v1/stages/${room}.png`
}

export function furnitureForRoom(pieces, room) {
  return (pieces || []).filter((row) => furnitureFitsRoom(row, room))
}
