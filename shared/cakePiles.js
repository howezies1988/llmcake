// Cake piles are a display of the wallet the page already shows.
// Seven wallet slices make one cake, matching gear.SlicesPerCake.
// The slice chip is the wallet. The cake chip is lifetime full cakes, so
// spending has to shrink the piles from the wallet, not from that chip.

export const SLICES_PER_CAKE = 7
export const PILE_CAP = 3
export const MAX_PILES = 5

export const CAKE_FLAVORS = [
  'blueberry-cheesecake',
  'blueberry-vanilla',
  'caramel',
  'chocolate',
  'chocolate-fudge',
  'chocolate-ganache',
  'chocolate-truffle',
  'coffee-walnut',
  'cookies-and-cream',
  'lemon',
  'matcha',
  'mixed-berry',
  'raspberry',
  'raspberry-vanilla',
  'red-velvet',
  'red-velvet-berry',
  'strawberry',
  'strawberry-vanilla',
  'vanilla-almond',
  'vanilla-cream',
]

const ROOM_SPOTS = {
  kitchen: [
    { left: 18, bottom: 96 },
    { left: 32, bottom: 96 },
    { left: 46, bottom: 96 },
    { left: 54, bottom: 76 },
    { left: 44, bottom: 68 },
  ],
  living_room: [
    { left: 18, bottom: 96 },
    { left: 30, bottom: 96 },
    { left: 18, bottom: 68 },
    { left: 30, bottom: 68 },
    { left: 66, bottom: 92 },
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
    if (!slot || !(slot.width > 0) || !(slot.height > 0)) continue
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
    boxes.push({ left, right: left + width, top, bottom })
  }
  return boxes
}

function overlaps(spot, box) {
  const left = spot.left - 5
  const right = spot.left + 5
  const bottom = spot.bottom
  const top = spot.bottom - 8
  return left < box.right && right > box.left && top < box.bottom && bottom > box.top
}

function walkBlocked(spot, layout) {
  const home = Number(layout && layout.avatar && layout.avatar.left)
  const stand = Number(layout && layout.avatar && layout.avatar.bottom_y)
  if (!Number.isFinite(home) || !Number.isFinite(stand)) return false
  return Math.abs(spot.left - home) < 16 && Math.abs(spot.bottom - stand) < 20
}

function controlBlocked(spot) {
  return spot.left > 70 && spot.bottom > 74
}

export function choosePileSpots(botId, room, furniture, layout, count) {
  const key = room && ROOM_SPOTS[room] ? room : 'none'
  const spots = ROOM_SPOTS[key]
  const boxes = furnitureBoxes(furniture, key === 'none' ? '' : key)
  const open = spots.filter((spot) => (
    !controlBlocked(spot)
    && !walkBlocked(spot, layout)
    && !boxes.some((box) => overlaps(spot, box))
  ))
  const pool = open.length ? open : spots.filter((spot) => !controlBlocked(spot))
  const start = pool.length ? hashSeed(botId || 'baker') % pool.length : 0
  const chosen = []
  const farEnough = (spot) => chosen.every((prev) => (
    Math.abs(prev.left - spot.left) >= 10 || Math.abs(prev.bottom - spot.bottom) >= 18
  ))
  for (let n = 0; n < pool.length && chosen.length < count; n += 1) {
    const spot = pool[(start + n) % pool.length]
    if (farEnough(spot)) chosen.push(spot)
  }
  const extras = spots.filter((spot) => (
    !controlBlocked(spot)
    && !walkBlocked(spot, layout)
    && !boxes.some((box) => overlaps(spot, box))
  ))
  for (let n = 0; n < extras.length && chosen.length < count; n += 1) {
    const spot = extras[n]
    if (farEnough(spot) && !chosen.includes(spot)) chosen.push(spot)
  }
  const candidates = []
  for (let left = 16; left <= 68; left += 4) {
    for (const bottom of [68, 72, 76, 80, 84, 88, 92, 96]) {
      candidates.push({ left, bottom })
    }
  }
  for (const spot of candidates) {
    if (chosen.length >= count) break
    if (controlBlocked(spot) || walkBlocked(spot, layout)) continue
    if (boxes.some((box) => overlaps(spot, box))) continue
    if (!farEnough(spot) || chosen.includes(spot)) continue
    chosen.push(spot)
  }
  return chosen
}

function packPiles(cakeCount, sliceCount) {
  const maxItems = PILE_CAP * MAX_PILES
  let remainCakes = Math.min(cakeCount, maxItems)
  let remainSlices = Math.min(sliceCount, Math.max(0, maxItems - remainCakes))
  const piles = []
  while (remainCakes > 0 && piles.length < MAX_PILES) {
    const n = Math.min(PILE_CAP, remainCakes)
    piles.push({ cakes: n, slices: 0 })
    remainCakes -= n
  }
  if (remainSlices > 0 && remainSlices <= PILE_CAP) {
    let host = -1
    for (let i = piles.length - 1; i >= 0; i -= 1) {
      if (piles[i].cakes + remainSlices <= PILE_CAP) {
        host = i
        break
      }
    }
    if (host >= 0) {
      piles[host].slices = remainSlices
      remainSlices = 0
    } else if (piles.length < MAX_PILES) {
      piles.push({ cakes: 0, slices: remainSlices })
      remainSlices = 0
    }
  }
  while (remainSlices > 0 && piles.length < MAX_PILES) {
    const n = Math.min(PILE_CAP, remainSlices)
    piles.push({ cakes: 0, slices: n })
    remainSlices -= n
  }
  for (let i = piles.length - 1; i >= 0 && remainSlices > 0; i -= 1) {
    const room = PILE_CAP - piles[i].cakes - piles[i].slices
    if (room <= 0) continue
    const n = Math.min(room, remainSlices)
    piles[i].slices += n
    remainSlices -= n
  }
  return piles
}

export function buildCakePiles({ balance, slicesPerCake, botId, room, furniture, layout } = {}) {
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
  const packed = packPiles(cakeItems.length, sliceItems.length)
  let cakeAt = 0
  let sliceAt = 0
  const groups = packed.map((pile) => {
    const items = []
    for (let i = 0; i < pile.cakes; i += 1) items.push(cakeItems[cakeAt++])
    for (let i = 0; i < pile.slices; i += 1) items.push(sliceItems[sliceAt++])
    return items
  }).filter((items) => items.length)
  const spots = choosePileSpots(botId, room || 'none', furniture, layout, groups.length)
  return groups.map((pileItems, index) => ({
    items: pileItems,
    left: spots[index] ? spots[index].left : 20 + index * 16,
    bottom: spots[index] ? spots[index].bottom : 88,
  }))
}
