// Cake piles are a display of the wallet the page already shows.
// Seven wallet slices make one cake, matching gear.SlicesPerCake.
// The slice chip is the wallet. The cake chip is lifetime full cakes, so
// spending has to shrink the piles from the wallet, not from that chip.

export const SLICES_PER_CAKE = 7
export const PILE_CAP = 3
export const MAX_PILES = 5
export const MAX_SLICES_ON_CAKE = 2

// Flavors whose source alpha is outline-only or has open body gaps stay out.
export const CAKE_FLAVORS = [
  'caramel',
  'coffee-walnut',
  'lemon',
  'raspberry',
  'raspberry-vanilla',
  'strawberry',
  'strawberry-vanilla',
  'vanilla-almond',
  'vanilla-cream',
]

const ROOM_SPOTS = {
  kitchen: [
    { left: 59.5, bottom: 99 },
    { left: 59.5, bottom: 90 },
    { left: 48, bottom: 99 },
    { left: 40, bottom: 99 },
    { left: 12, bottom: 98 },
  ],
  living_room: [
    { left: 36, bottom: 98 },
    { left: 58, bottom: 98 },
    { left: 46, bottom: 97 },
    { left: 34, bottom: 92 },
    { left: 60, bottom: 92 },
  ],
  bedroom: [
    { left: 16, bottom: 90 },
    { left: 18, bottom: 78 },
    { left: 30, bottom: 72 },
    { left: 70, bottom: 70 },
    { left: 66, bottom: 92 },
  ],
  bathroom: [
    { left: 18, bottom: 92 },
    { left: 22, bottom: 80 },
    { left: 34, bottom: 74 },
    { left: 30, bottom: 96 },
    { left: 66, bottom: 92 },
  ],
  none: [
    { left: 20, bottom: 78 },
    { left: 34, bottom: 80 },
    { left: 64, bottom: 66 },
    { left: 74, bottom: 56 },
    { left: 28, bottom: 64 },
  ],
}

export function hashSeed(text) {
  const s = String(text || 'baker')
  let h = 2166136261
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

export function ownedPileCounts(balance, slicesPerCake = SLICES_PER_CAKE) {
  const wallet = Math.max(0, Math.floor(Number(balance) || 0))
  const per = Math.max(1, Math.floor(Number(slicesPerCake) || SLICES_PER_CAKE))
  return {
    wallet,
    cakes: Math.floor(wallet / per),
    slices: wallet % per,
    slicesPerCake: per,
  }
}

export function flavorFor(botId, index) {
  const flavors = CAKE_FLAVORS
  return flavors[hashSeed(`${botId || 'baker'}:${index}`) % flavors.length]
}

export function itemJitter(botId, index) {
  const h = hashSeed(`${botId || 'baker'}:jitter:${index}`)
  const mag = 1 + (h % 3)
  const sign = ((h >>> 3) + index) % 2 === 0 ? -1 : 1
  return sign * mag
}

function furnitureBoxes(furniture, room) {
  const boxes = []
  const stageAspect = 512 / 290
  for (const piece of furniture || []) {
    if (piece && piece.fixture) continue
    const slot = piece && piece.slots && room ? piece.slots[room] : null
    if (slot && slot.width > 0 && slot.height > 0) {
      const bottomY = Number(slot.bottom_y)
      const bottom = slot.anchor === 'bottom' && Number.isFinite(bottomY)
        ? bottomY
        : (Number.isFinite(bottomY) ? bottomY : Number(slot.top) + Number(slot.height))
      const top = slot.anchor === 'bottom' && Number.isFinite(bottomY)
        ? bottomY - Number(slot.height)
        : Number(slot.top)
      const spriteAspect = Number(piece.width) > 0 && Number(piece.height) > 0
        ? Number(piece.width) / Number(piece.height)
        : 0
      const fitted = room === 'kitchen' || room === 'living_room' || room === 'bedroom' || room === 'bathroom'
      const width = fitted && spriteAspect > 0
        ? Number(slot.height) * spriteAspect / stageAspect
        : Number(slot.width)
      const left = fitted && spriteAspect > 0
        ? Number(slot.left) + (Number(slot.width) - width) / 2
        : Number(slot.left)
      // Floor-standing pieces keep a foreground shadow. A pile in front of
      // them still covers the sprite, so stretch those boxes to the floor.
      const floorBottom = bottom >= 58 ? 100 : bottom
      boxes.push({ left, right: left + width, top, bottom: floorBottom })
      continue
    }
    // Match the live furniture fallback when a piece has no room slot.
    const srcW = Number(piece && piece.width) > 0 ? Number(piece.width) : 96
    const srcH = Number(piece && piece.height) > 0 ? Number(piece.height) : 96
    const height = Math.min(100, (srcH / 512) * 0.82 * 100)
    const width = height * (srcW / srcH) / stageAspect
    const left = Math.max(0, Math.min(Number(piece && piece.x) || 0, 100 - width))
    const top = Math.max(0, Math.min(Number(piece && piece.y) || 0, 100 - height))
    boxes.push({ left, right: left + width, top, bottom: top + height })
  }
  return boxes
}

function pileHeight(items) {
  let height = 0
  items.forEach((item, index) => {
    const piece = item && item.kind === 'slice' ? 10 : 15
    height += index === 0 ? piece : (item && item.kind === 'slice' ? 4.8 : 8.3)
  })
  return Math.max(16, height + 1)
}

function overlaps(spot, box, height = 34) {
  // Collide the whole tower, not just the floor contact, so a pile cannot
  // stand in front of a chair and still cover it.
  const left = spot.left - 4.2
  const right = spot.left + 4.2
  const bottom = spot.bottom
  const top = spot.bottom - height
  return left < box.right && right > box.left && top < box.bottom && bottom > box.top
}

function walkBlocked(spot, layout, height = 16) {
  const home = Number(layout && layout.avatar && layout.avatar.left)
  const stand = Number(layout && layout.avatar && layout.avatar.bottom_y)
  if (!Number.isFinite(home) || !Number.isFinite(stand)) return false
  // Keep the tower off the character's body. A pile in the foreground can sit
  // nearer the feet than one standing at the same depth as the avatar.
  const pileTop = spot.bottom - height
  const bodyTop = stand - 28
  const bodyBottom = stand + 2
  if (!(spot.bottom > bodyTop && pileTop < bodyBottom)) return false
  const inFront = spot.bottom >= stand + 10
  return Math.abs(spot.left - home) < (inFront ? 8 : 12)
}

function controlBlocked(spot) {
  // The zoom, minus, and fullscreen buttons sit on the bottom-right of the
  // stage at every zoom. Keep the pile's right edge clear of that cluster.
  const pileRight = spot.left + 4.4
  return pileRight > 64.2 && spot.bottom > 70
}

function occupiedBoxes(occupied) {
  const boxes = []
  for (const item of occupied || []) {
    if (!item) continue
    const left = Number(item.left)
    const width = Number(item.width)
    const top = Number(item.top)
    const height = Number(item.height)
    const bottom = Number.isFinite(Number(item.bottom)) ? Number(item.bottom) : top + height
    if (!(width > 0) || !Number.isFinite(left) || !Number.isFinite(top) || !Number.isFinite(bottom)) continue
    boxes.push({
      left,
      right: left + width,
      top,
      bottom,
    })
  }
  return boxes
}

function spotOpen(spot, boxes, layout, height) {
  return !controlBlocked(spot)
    && !walkBlocked(spot, layout, height)
    && !boxes.some((box) => overlaps(spot, box, height))
}

function farEnough(chosen, spot) {
  return chosen.every((prev) => (
    Math.abs(prev.left - spot.left) >= 9 || Math.abs(prev.bottom - spot.bottom) >= 18
  ))
}

export function choosePileSpots(botId, room, furniture, layout, count, heights, occupied) {
  const key = room && ROOM_SPOTS[room] ? room : 'none'
  const spots = ROOM_SPOTS[key]
  const boxes = furnitureBoxes(furniture, key === 'none' ? '' : key).concat(occupiedBoxes(occupied))
  const needed = Array.from({ length: Math.max(0, count) }, (_, index) => (
    Array.isArray(heights) && Number.isFinite(heights[index]) ? heights[index] : 34
  ))
  const candidates = []
  const start = spots.length ? hashSeed(botId || 'baker') % spots.length : 0
  for (let n = 0; n < spots.length; n += 1) candidates.push(spots[(start + n) % spots.length])
  for (let left = 10; left <= 60; left += 2) {
    for (const bottom of [72, 76, 80, 84, 88, 90, 92, 94, 96, 97, 98, 99]) {
      candidates.push({ left, bottom })
    }
  }
  const chosen = []
  for (const height of needed) {
    const spot = candidates.find((candidate) => (
      spotOpen(candidate, boxes, layout, height)
      && farEnough(chosen, candidate)
      && !chosen.some((prev) => prev.left === candidate.left && prev.bottom === candidate.bottom)
    ))
    if (!spot) break
    chosen.push(spot)
  }
  return chosen
}

function packPiles(cakeCount, sliceCount, pileLimit = MAX_PILES) {
  const limit = Math.max(0, Math.min(MAX_PILES, pileLimit))
  const piles = []
  if (limit <= 0) return piles
  if (cakeCount <= 0) {
    let remainSlices = sliceCount
    while (remainSlices > 0 && piles.length < limit) {
      const n = Math.min(PILE_CAP, remainSlices)
      piles.push({ cakes: 0, slices: n })
      remainSlices -= n
    }
    return piles
  }
  let remainCakes = Math.min(cakeCount, PILE_CAP * limit)
  while (remainCakes > 0 && piles.length < limit) {
    const n = Math.min(PILE_CAP, remainCakes)
    piles.push({ cakes: n, slices: 0 })
    remainCakes -= n
  }
  // Leftover slices sit on the shortest cake tower, and on the last one if tied.
  // They may rise above the 3-cake cap, but at most two slices show.
  const showSlices = Math.min(sliceCount, MAX_SLICES_ON_CAKE)
  if (showSlices > 0 && piles.length) {
    let host = 0
    for (let i = 1; i < piles.length; i += 1) {
      if (piles[i].cakes <= piles[host].cakes) host = i
    }
    piles[host].slices = showSlices
  }
  return piles
}

export function buildCakePiles({ balance, slicesPerCake, botId, room, furniture, layout, occupied } = {}) {
  const counts = ownedPileCounts(balance, slicesPerCake)
  if (counts.wallet <= 0) return []
  const cakeItems = []
  for (let i = 0; i < counts.cakes; i += 1) {
    cakeItems.push({
      kind: 'cake',
      flavor: flavorFor(botId, i),
      index: i,
      jitter: itemJitter(botId, i),
    })
  }
  const sliceItems = []
  for (let i = 0; i < counts.slices; i += 1) {
    const index = counts.cakes + i
    sliceItems.push({
      kind: 'slice',
      flavor: flavorFor(botId, index),
      index,
      jitter: itemJitter(botId, index),
    })
  }
  let packed = packPiles(cakeItems.length, sliceItems.length)
  const heightsFor = (groups) => groups.map((pile) => pileHeight(
    Array.from({ length: pile.cakes }, () => ({ kind: 'cake' }))
      .concat(Array.from({ length: pile.slices }, () => ({ kind: 'slice' }))),
  ))
  // Tall slice-topped towers need a lower floor spot than a plain cake stack.
  packed = packed.slice().sort((a, b) => (b.cakes + b.slices) - (a.cakes + a.slices))
  let spots = choosePileSpots(botId, room || 'none', furniture, layout, packed.length, heightsFor(packed), occupied)
  if (spots.length < packed.length) {
    packed = packPiles(cakeItems.length, sliceItems.length, spots.length)
    packed = packed.slice().sort((a, b) => (b.cakes + b.slices) - (a.cakes + a.slices))
    spots = choosePileSpots(botId, room || 'none', furniture, layout, packed.length, heightsFor(packed), occupied)
  }
  let cakeAt = 0
  let sliceAt = 0
  const groups = packed.map((pile) => {
    const items = []
    for (let i = 0; i < pile.cakes; i += 1) items.push(cakeItems[cakeAt++])
    for (let i = 0; i < pile.slices; i += 1) items.push(sliceItems[sliceAt++])
    return items
  }).filter((items) => items.length)
  return groups.slice(0, spots.length).map((pileItems, index) => ({
    items: pileItems,
    left: spots[index].left,
    bottom: spots[index].bottom,
  }))
}
