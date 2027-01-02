import { isStaticMode } from '../../adapters/mode.js'
import { GEAR_ALIASES, canonicalGearId } from '../../domain/gearAliases.js'
import { canonicalAvatarId } from '../../domain/avatarAliases.js'

export const SLOT_ANCHORS = {
  aura: { left: 50, top: 50, width: 100, origin: 'center center', z: 0, rotation: 0 },
  head: { left: 50, top: 2, width: 25, origin: 'bottom center', z: 2, rotation: 0 },
  eyewear: { left: 50, top: 28, width: 34, origin: 'center center', z: 2, rotation: 0 },
  neck: { left: 50, top: 48, width: 28, origin: 'top center', z: 2, rotation: 0 },
  hand: { left: 78, top: 58, width: 15, origin: '20% 80%', z: 2, rotation: 0 },
  hand_left: { left: 22, top: 58, width: 15, origin: '80% 80%', z: 2, rotation: 0 },
  feet: { left: 50, top: 92, width: 42, origin: 'bottom center', z: 2, rotation: 0 },
  fx: { left: 50, top: 50, width: 100, origin: 'center center', z: 3, rotation: 0 },
}

export const WEARABLE_SLOTS = { head: true, eyewear: true, neck: true, hand: true, feet: true }
export const STAGE_SLOTS = { aura: true, fx: true }

export const gearOverlays = {
  'snowflake-beanie': { slot: 'head', scale: 1 },
  'baseball-cap': { slot: 'head', scale: 1 },
  'round-glasses': { slot: 'eyewear', scale: 1 },
  'cowboy-hat': { slot: 'head', scale: 1 },
  'rainbow-cap': { slot: 'head', scale: 1 },
  'candy-stripe-top-hat': { slot: 'head', scale: 1 },
  'trapper-hat': { slot: 'head', scale: 1 },
  'elf-hat': { slot: 'head', scale: 1 },
  'jester-hat': { slot: 'head', scale: 1 },
  'rainbow-hat': { slot: 'head', scale: 1 },
  'top-hat': { slot: 'head', scale: 1 },
  'crown': { slot: 'head', scale: 1 },
  'wizard-hat': { slot: 'head', scale: 1 },
  'rainbow-pom-beanie': { slot: 'head', scale: 1 },
  sombrero: { slot: 'head', scale: 1 },
  'nap-mask': { slot: 'eyewear', scale: 1 },
  'pixel-shades': { slot: 'eyewear', scale: 1 },
  'safety-goggles': { slot: 'eyewear', scale: 1 },
  'arcade-visor-lens': { slot: 'eyewear', scale: 1 },
  'heart-frames': { slot: 'eyewear', scale: 1 },
  'gold-monocle': { slot: 'eyewear', scale: 1 },
  'diner-aviators': { slot: 'eyewear', scale: 1 },
  'coffee-boba': { slot: 'hand', scale: 1 },
  'mango-boba': { slot: 'hand', scale: 1 },
  'matcha-boba': { slot: 'hand', scale: 1 },
  'milk-tea-boba': { slot: 'hand', scale: 1 },
  'strawberry-boba': { slot: 'hand', scale: 1 },
  'taro-boba': { slot: 'hand', scale: 1 },
  'thai-tea-boba': { slot: 'hand', scale: 1 },
  'cheesecake': { slot: 'hand', scale: 1 },
  'chocolate-cake': { slot: 'hand', scale: 1 },
  'matcha-cake': { slot: 'hand', scale: 1 },
  'red-velvet-cake': { slot: 'hand', scale: 1 },
  'strawberry-cake': { slot: 'hand', scale: 1 },
  'canned-soup': { slot: 'hand', scale: 1 },
  'blue-cheese': { slot: 'hand', scale: 1 },
  'camembert': { slot: 'hand', scale: 1 },
  'gouda': { slot: 'hand', scale: 1 },
  'mozzarella': { slot: 'hand', scale: 1 },
  'dark-roast': { slot: 'hand', scale: 1 },
  'espresso-coffee': { slot: 'hand', scale: 1 },
  'foam-coffee': { slot: 'hand', scale: 1 },
  'green-tea': { slot: 'hand', scale: 1 },
  'light-roast': { slot: 'hand', scale: 1 },
  'medium-roast': { slot: 'hand', scale: 1 },
  'milk-jug': { slot: 'hand', scale: 1 },
  'mocha': { slot: 'hand', scale: 1 },
  'coffee-beans': { slot: 'hand', scale: 1 },
  'tea': { slot: 'hand', scale: 1 },
  'brown-egg': { slot: 'hand', scale: 1 },
  'fried-egg': { slot: 'hand', scale: 1 },
  'over-easy-eggs': { slot: 'hand', scale: 1 },
  'scrambled-eggs': { slot: 'hand', scale: 1 },
  'soft-boiled-egg': { slot: 'hand', scale: 1 },
  'white-egg': { slot: 'hand', scale: 1 },
  'apple-slice': { slot: 'hand', scale: 1 },
  'apple': { slot: 'hand', scale: 1 },
  'banana': { slot: 'hand', scale: 1 },
  'blueberry': { slot: 'hand', scale: 1 },
  'cherry': { slot: 'hand', scale: 1 },
  'red-grapes': { slot: 'hand', scale: 1 },
  'green-grapes': { slot: 'hand', scale: 1 },
  'kiwi': { slot: 'hand', scale: 1 },
  'lemon': { slot: 'hand', scale: 1 },
  'lime': { slot: 'hand', scale: 1 },
  'orange': { slot: 'hand', scale: 1 },
  'orange-slice': { slot: 'hand', scale: 1 },
  'peach': { slot: 'hand', scale: 1 },
  'strawberry': { slot: 'hand', scale: 1 },
  'watermelon': { slot: 'hand', scale: 1 },
  'watermelon-slice': { slot: 'hand', scale: 1 },
  'ice-cream': { slot: 'hand', scale: 1 },
  'double-scoop': { slot: 'hand', scale: 1 },
  'triple-scoop': { slot: 'hand', scale: 1 },
  'blueberry-jam': { slot: 'hand', scale: 1 },
  'grape-jam': { slot: 'hand', scale: 1 },
  'kiwi-jam': { slot: 'hand', scale: 1 },
  'peach-jam': { slot: 'hand', scale: 1 },
  'strawberry-jam': { slot: 'hand', scale: 1 },
  'onigiri': { slot: 'hand', scale: 1 },
  'salmon-onigiri': { slot: 'hand', scale: 1 },
  'ume-onigiri': { slot: 'hand', scale: 1 },
  'yaki-onigiri': { slot: 'hand', scale: 1 },
  'nori-onigiri': { slot: 'hand', scale: 1 },
  'baguette': { slot: 'hand', scale: 1 },
  'bread': { slot: 'hand', scale: 1 },
  'brioche': { slot: 'hand', scale: 1 },
  'croissant': { slot: 'hand', scale: 1 },
  'pretzel': { slot: 'hand', scale: 1 },
  'blue-popsicle': { slot: 'hand', scale: 1 },
  'green-popsicle': { slot: 'hand', scale: 1 },
  'pink-popsicle': { slot: 'hand', scale: 1 },
  'red-popsicle': { slot: 'hand', scale: 1 },
  'yellow-popsicle': { slot: 'hand', scale: 1 },
  'cola': { slot: 'hand', scale: 1 },
  'orange-soda': { slot: 'hand', scale: 1 },
  'dark-cola': { slot: 'hand', scale: 1 },
  'lemon-lime-soda': { slot: 'hand', scale: 1 },
  'almond-milk': { slot: 'hand', scale: 1 },
  'banana-milk': { slot: 'hand', scale: 1 },
  'chocolate-soy-milk': { slot: 'hand', scale: 1 },
  'chocomint-soy-milk': { slot: 'hand', scale: 1 },
  'coffee-milk': { slot: 'hand', scale: 1 },
  'mango-milk': { slot: 'hand', scale: 1 },
  'matcha-soy-milk': { slot: 'hand', scale: 1 },
  'peach-milk': { slot: 'hand', scale: 1 },
  'soy-milk': { slot: 'hand', scale: 1 },
  'strawberry-milk': { slot: 'hand', scale: 1 },
  'green-pepper': { slot: 'hand', scale: 1 },
  'red-pepper': { slot: 'hand', scale: 1 },
  'yellow-pepper': { slot: 'hand', scale: 1 },
  'carrot': { slot: 'hand', scale: 1 },
  'corn': { slot: 'hand', scale: 1 },
  'cucumber': { slot: 'hand', scale: 1 },
  'eggplant': { slot: 'hand', scale: 1 },
  'garlic': { slot: 'hand', scale: 1 },
  'ginger': { slot: 'hand', scale: 1 },
  'jalapeno': { slot: 'hand', scale: 1 },
  'onion': { slot: 'hand', scale: 1 },
  'potato': { slot: 'hand', scale: 1 },
  'pumpkin': { slot: 'hand', scale: 1 },
  'tomato': { slot: 'hand', scale: 1 },
  'backpack': { slot: 'hand', scale: 1 },
  'watering-can': { slot: 'hand', scale: 1 },
  'grain-sack': { slot: 'hand', scale: 1 },
  'lumber-stack': { slot: 'hand', scale: 1 },
  'metal-ingot': { slot: 'hand', scale: 1 },
  'supply-chest': { slot: 'hand', scale: 1 },
  'scroll': { slot: 'hand', scale: 1 },
  'cauldron': { slot: 'hand', scale: 1 },
  'battery-pack': { slot: 'hand', scale: 1 },
  'oven-mitt': { slot: 'hand', scale: 1 },
  'wooden-spoon': { slot: 'hand', scale: 1 },
  'rope-coil': { slot: 'hand', scale: 1 },
  'pickle': { slot: 'hand', scale: 1 },
  'plunger': { slot: 'hand', scale: 1 },
  'bucket': { slot: 'hand', scale: 1 },
}

const FRAME = 256
const WIDTH_BASE = 0.6
const WIDTH_MIN = 0.75
const WIDTH_MAX = 1.35
const SCALE_MIN = 0.6
const SCALE_MAX = 1.5

function clamp(n, lo, hi) {
  return Math.min(hi, Math.max(lo, n))
}

function pxToPct(n) {
  return (n / FRAME) * 100
}

function finite(n) {
  return typeof n === 'number' && Number.isFinite(n)
}

function bandBox(data, w, h) {
  let minx = w
  let miny = h
  let maxx = -1
  let maxy = -1
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      if (data[(y * w + x) * 4 + 3] > 16) {
        if (x < minx) minx = x
        if (y < miny) miny = y
        if (x > maxx) maxx = x
        if (y > maxy) maxy = y
      }
    }
  }
  if (maxx < 0) return null
  return { minx, miny, maxx, maxy }
}

export function boundsFromImageData(data, w, h) {
  const box = bandBox(data, w, h)
  if (!box) return null
  const width = box.maxx - box.minx + 1
  const height = box.maxy - box.miny + 1
  if (width <= 0 || height <= 0) return null
  return {
    min_x: box.minx,
    max_x: box.maxx,
    min_y: box.miny,
    max_y: box.maxy,
    width_ratio: width / FRAME,
    height_ratio: height / FRAME,
    center_x: (box.minx + box.maxx + 1) / 2,
  }
}

function pct(n) {
  return `${(n / FRAME) * 100}%`
}

function bandBoxRange(data, w, h, y0, y1) {
  let minx = w
  let miny = h
  let maxx = -1
  let maxy = -1
  const top = Math.max(0, y0)
  const bot = Math.min(h, y1)
  for (let y = top; y < bot; y += 1) {
    for (let x = 0; x < w; x += 1) {
      if (data[(y * w + x) * 4 + 3] > 16) {
        if (x < minx) minx = x
        if (y < miny) miny = y
        if (x > maxx) maxx = x
        if (y > maxy) maxy = y
      }
    }
  }
  if (maxx < 0) return null
  return { minx, miny, maxx, maxy }
}

function boxCX(box) {
  return (box.minx + box.maxx + 1) / 2
}

function leftHand(data, w, h, y0, y1, maxX) {
  let minx = w
  const ys = []
  const top = Math.max(0, y0)
  const bot = Math.min(h, y1)
  const right = Math.min(w, Math.max(0, maxX))
  for (let y = top; y < bot; y += 1) {
    for (let x = 0; x < right; x += 1) {
      if (data[(y * w + x) * 4 + 3] > 16) {
        if (x < minx) {
          minx = x
          ys.length = 0
          ys.push(y)
        } else if (x === minx) {
          ys.push(y)
        }
      }
    }
  }
  if (minx >= w || !ys.length) return null
  return { x: minx, y: ys[Math.floor(ys.length / 2)] }
}

function rightHand(data, w, h, y0, y1, minX) {
  let maxx = -1
  const ys = []
  const top = Math.max(0, y0)
  const bot = Math.min(h, y1)
  for (let y = top; y < bot; y += 1) {
    for (let x = Math.max(0, minX); x < w; x += 1) {
      if (data[(y * w + x) * 4 + 3] > 16) {
        if (x > maxx) {
          maxx = x
          ys.length = 0
          ys.push(y)
        } else if (x === maxx) {
          ys.push(y)
        }
      }
    }
  }
  if (maxx < 0 || !ys.length) return null
  return { x: maxx, y: ys[Math.floor(ys.length / 2)] }
}

function medianSpan(data, w, h, y0, y1) {
  const spans = []
  const top = Math.max(0, y0)
  const bot = Math.min(h, y1)
  for (let y = top; y < bot; y += 1) {
    let minx = w
    let maxx = -1
    for (let x = 0; x < w; x += 1) {
      if (data[(y * w + x) * 4 + 3] > 16) {
        if (x < minx) minx = x
        if (x > maxx) maxx = x
      }
    }
    if (maxx >= 0) spans.push(maxx - minx + 1)
  }
  if (!spans.length) return 0
  spans.sort((a, b) => a - b)
  return spans[Math.floor(spans.length / 2)]
}

function rowWidth(data, w, y) {
  let minx = w
  let maxx = -1
  for (let x = 0; x < w; x += 1) {
    if (data[(y * w + x) * 4 + 3] > 16) {
      if (x < minx) minx = x
      if (x > maxx) maxx = x
    }
  }
  return maxx < 0 ? 0 : maxx - minx + 1
}

function findNeckY(data, w, h, full, bh) {
  const sampleBot = Math.min(full.maxy + 1, full.miny + Math.max(6, Math.round(bh * 0.2)))
  const coreW = medianSpan(data, w, h, full.miny, sampleBot) || full.maxx - full.minx + 1
  const start = full.miny + Math.max(4, Math.round(bh * 0.08))
  const end = Math.min(full.maxy, full.miny + Math.round(bh * 0.45))
  let run = 0
  for (let y = start; y <= end; y += 1) {
    if (rowWidth(data, w, y) >= coreW * 1.32) {
      run += 1
      if (run >= 3) return y - 2
    } else {
      run = 0
    }
  }
  return full.miny + Math.round(bh * 0.22)
}

function findShoulderY(data, w, h, full, bh) {
  const torsoW = medianSpan(data, w, h, full.miny + Math.round(bh * 0.52), full.miny + Math.round(bh * 0.78)) || 1
  const target = Math.max(12, Math.round(torsoW * 0.58))
  const need = Math.max(5, Math.round(bh * 0.035))
  const peakNeed = Math.max(14, Math.round(torsoW * 0.45))
  const neckStart = full.miny + Math.round(bh * 0.16)
  const neckEnd = Math.min(full.maxy, full.miny + Math.round(bh * 0.58))
  let peak = 0
  for (let y = full.miny; y < neckStart; y += 1) {
    const rw = rowWidth(data, w, y)
    if (rw > peak) peak = rw
  }
  let neck = null
  let dropRun = 0
  for (let y = neckStart; y <= neckEnd; y += 1) {
    const rw = rowWidth(data, w, y)
    if (rw > peak) {
      peak = rw
      dropRun = 0
    } else if (neck == null && peak >= peakNeed && rw > 0 && rw <= peak * 0.7) {
      dropRun += 1
      if (dropRun >= 2) neck = y - 1
    } else {
      dropRun = 0
    }
  }
  const start = neck != null ? neck : full.miny + Math.round(bh * 0.22)
  const end = Math.min(full.maxy, full.miny + Math.round(bh * 0.78))
  let run = 0
  for (let y = start; y <= end; y += 1) {
    if (rowWidth(data, w, y) >= target) {
      run += 1
      if (run >= need) return y - need + 1
    } else {
      run = 0
    }
  }
  return start
}

function pixLum(data, i) {
  return 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]
}

function rowSpanAt(data, w, y) {
  let minx = w
  let maxx = -1
  for (let x = 0; x < w; x += 1) {
    if (data[(y * w + x) * 4 + 3] > 16) {
      if (x < minx) minx = x
      if (x > maxx) maxx = x
    }
  }
  if (maxx < 0) return null
  return { minx, maxx, w: maxx - minx + 1, cx: (minx + maxx + 1) / 2 }
}

function medianNum(vals) {
  if (!vals.length) return 0
  const sorted = vals.slice().sort((a, b) => a - b)
  return sorted[Math.floor(sorted.length / 2)]
}

// Face box ignores a thin straw/antenna and a wide cap or brim above the eyes.
function findFaceBox(data, w, h, full) {
  const bh = full.maxy - full.miny + 1
  const yEnd = Math.min(full.maxy, full.miny + Math.max(18, Math.round(bh * 0.48)))
  const rows = []
  for (let y = full.miny; y <= yEnd; y += 1) {
    const span = rowSpanAt(data, w, y)
    if (span) rows.push({ y, minx: span.minx, maxx: span.maxx, w: span.w, cx: span.cx })
  }
  if (!rows.length) return null
  const maxW = Math.max(...rows.map((row) => row.w))
  let start = 0
  while (start < rows.length - 4 && rows[start].w < Math.max(8, maxW * 0.38)) start += 1
  const head = rows.slice(start)
  const topN = Math.max(3, Math.round(head.length * 0.38))
  const botN = Math.max(3, Math.round(head.length * 0.38))
  const topW = medianNum(head.slice(0, topN).map((row) => row.w))
  const botW = medianNum(head.slice(-botN).map((row) => row.w))
  let faceRows = head
  if (topW >= 20 && botW >= 10 && topW > botW * 1.38) {
    let cut = 0
    for (let i = 0; i < head.length; i += 1) {
      if (head[i].w <= botW * 1.18) {
        cut = i
        break
      }
    }
    if (cut >= 2) faceRows = head.slice(cut)
  }
  const faceW = Math.max(8, medianNum(faceRows.map((row) => row.w)))
  const cx = medianNum(faceRows.map((row) => row.cx))
  return {
    miny: faceRows[0].y,
    maxy: faceRows[faceRows.length - 1].y,
    minx: Math.round(cx - faceW / 2),
    maxx: Math.round(cx + faceW / 2) - 1,
    w: faceW,
    cx,
  }
}

function findEyesDark(data, w, h, full, bh) {
  const face = findFaceBox(data, w, h, full) || {
    miny: full.miny,
    maxy: Math.min(h - 1, full.miny + Math.max(16, Math.round(bh * 0.36))),
    minx: full.minx,
    maxx: full.maxx,
    w: full.maxx - full.minx + 1,
    cx: (full.minx + full.maxx + 1) / 2,
  }
  const y0 = face.miny
  const y1 = Math.min(h - 1, face.maxy)
  let hminx = w
  let hmaxx = -1
  const lums = []
  for (let y = y0; y <= y1; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const i = (y * w + x) * 4
      if (data[i + 3] <= 16) continue
      if (x < hminx) hminx = x
      if (x > hmaxx) hmaxx = x
      lums.push(pixLum(data, i))
    }
  }
  if (hmaxx < 0 || !lums.length) return null
  lums.sort((a, b) => a - b)
  const med = lums[Math.floor(lums.length / 2)]
  const thresh = Math.min(88, Math.max(48, med * 0.62))
  const dark = new Set()
  for (let y = y0; y <= y1; y += 1) {
    for (let x = hminx; x <= hmaxx; x += 1) {
      const i = (y * w + x) * 4
      if (data[i + 3] <= 16) continue
      const lum = pixLum(data, i)
      if (lum > thresh && Math.max(data[i], data[i + 1], data[i + 2]) > thresh + 8) continue
      let outline = false
      const neigh = [[1, 0], [-1, 0], [0, 1], [0, -1]]
      for (const [dx, dy] of neigh) {
        const nx = x + dx
        const ny = y + dy
        if (nx < 0 || ny < 0 || nx >= w || ny >= h || data[(ny * w + nx) * 4 + 3] <= 16) {
          outline = true
          break
        }
      }
      if (!outline) dark.add(y * w + x)
    }
  }
  const seen = new Set()
  const blobs = []
  for (const start of dark) {
    if (seen.has(start)) continue
    const stack = [start]
    seen.add(start)
    const cells = []
    while (stack.length) {
      const key = stack.pop()
      cells.push(key)
      const x = key % w
      const y = (key - x) / w
      for (let dy = -1; dy <= 1; dy += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
          if (!dx && !dy) continue
          const nx = x + dx
          const ny = y + dy
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue
          const nk = ny * w + nx
          if (dark.has(nk) && !seen.has(nk)) {
            seen.add(nk)
            stack.push(nk)
          }
        }
      }
    }
    let minx = w
    let miny = h
    let maxx = -1
    let maxy = -1
    for (const key of cells) {
      const x = key % w
      const y = (key - x) / w
      if (x < minx) minx = x
      if (y < miny) miny = y
      if (x > maxx) maxx = x
      if (y > maxy) maxy = y
    }
    const bw = maxx - minx + 1
    const bhgt = maxy - miny + 1
    const maxBW = Math.max(8, Math.round(face.w * 0.48))
    const maxBH = Math.max(6, Math.round((face.maxy - face.miny + 1) * 0.5))
    if (cells.length < 3 || bw > maxBW || bhgt > maxBH) continue
    blobs.push({
      n: cells.length,
      minx,
      maxx,
      miny,
      maxy,
      cx: (minx + maxx + 1) / 2,
      cy: (miny + maxy + 1) / 2,
      bw,
      bh: bhgt,
    })
  }
  const pairs = []
  for (let i = 0; i < blobs.length; i += 1) {
    for (let j = i + 1; j < blobs.length; j += 1) {
      const a = blobs[i]
      const b = blobs[j]
      const left = a.cx < b.cx ? a : b
      const right = a.cx < b.cx ? b : a
      if (left.cx >= face.cx || right.cx <= face.cx) continue
      if (Math.abs(left.cy - right.cy) > 6) continue
      if (Math.abs(left.bw - right.bw) > Math.max(3, 0.6 * Math.max(left.bw, right.bw))) continue
      const gap = right.minx - left.maxx - 1
      if (gap < 1 || gap > face.w * 0.7) continue
      const span = right.maxx - left.minx + 1
      if (span < 6 || span > face.w * 1.05) continue
      pairs.push({ ey: (left.cy + right.cy) / 2, span, left, right })
    }
  }
  const targetY = face.miny + (face.maxy - face.miny) * 0.42
  if (pairs.length) {
    pairs.sort((a, b) => Math.abs(a.ey - targetY) - Math.abs(b.ey - targetY) || b.span - a.span)
    const pick = pairs[0]
    return {
      minx: pick.left.minx,
      maxx: pick.right.maxx,
      miny: Math.min(pick.left.miny, pick.right.miny),
      maxy: Math.max(pick.left.maxy, pick.right.maxy),
    }
  }
  const mid = blobs.filter((blob) => Math.abs(blob.cx - face.cx) <= face.w * 0.22 && blob.bw >= 4)
  if (!mid.length) return null
  mid.sort((a, b) => Math.abs(a.cy - targetY) - Math.abs(b.cy - targetY) || b.n - a.n)
  const one = mid[0]
  return { minx: one.minx, maxx: one.maxx, miny: one.miny, maxy: one.maxy }
}

function contrastEyePairs(data, w, h, full, bh) {
  const y0 = full.miny
  const y1 = Math.min(h - 1, full.miny + Math.max(18, Math.round(bh * 0.52)))
  const fullW = full.maxx - full.minx + 1
  const darkFeat = new Set()
  const lightFeat = new Set()
  for (let y = y0; y <= y1; y += 1) {
    for (let x = full.minx; x <= full.maxx; x += 1) {
      const i = (y * w + x) * 4
      if (data[i + 3] <= 16) continue
      let sum = 0
      let n = 0
      for (let dy = -3; dy <= 3; dy += 1) {
        for (let dx = -3; dx <= 3; dx += 1) {
          const nx = x + dx
          const ny = y + dy
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue
          const ni = (ny * w + nx) * 4
          if (data[ni + 3] <= 16) continue
          sum += pixLum(data, ni)
          n += 1
        }
      }
      if (n < 6) continue
      const delta = pixLum(data, i) - sum / n
      if (delta <= -26) darkFeat.add(y * w + x)
      else if (delta >= 26) lightFeat.add(y * w + x)
    }
  }
  const blobs = []
  const maxBW = Math.max(10, Math.round(fullW * 0.38))
  const maxBH = Math.max(8, Math.round(bh * 0.16))
  for (const feat of [darkFeat, lightFeat]) {
    const seen = new Set()
    for (const start of feat) {
      if (seen.has(start)) continue
      const stack = [start]
      seen.add(start)
      const cells = []
      while (stack.length) {
        const key = stack.pop()
        cells.push(key)
        const x = key % w
        const y = (key - x) / w
        for (let dy = -1; dy <= 1; dy += 1) {
          for (let dx = -1; dx <= 1; dx += 1) {
            if (!dx && !dy) continue
            const nx = x + dx
            const ny = y + dy
            if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue
            const nk = ny * w + nx
            if (feat.has(nk) && !seen.has(nk)) {
              seen.add(nk)
              stack.push(nk)
            }
          }
        }
      }
      let minx = w
      let miny = h
      let maxx = -1
      let maxy = -1
      for (const key of cells) {
        const x = key % w
        const y = (key - x) / w
        if (x < minx) minx = x
        if (y < miny) miny = y
        if (x > maxx) maxx = x
        if (y > maxy) maxy = y
      }
      const bw = maxx - minx + 1
      const bhgt = maxy - miny + 1
      if (cells.length < 3 || bw < 2 || bhgt < 2 || bw > maxBW || bhgt > maxBH) continue
      blobs.push({
        minx, maxx, miny, maxy,
        cx: (minx + maxx + 1) / 2,
        cy: (miny + maxy + 1) / 2,
        bw,
      })
    }
  }
  const midX = (full.minx + full.maxx + 1) / 2
  const pairs = []
  for (let i = 0; i < blobs.length; i += 1) {
    for (let j = i + 1; j < blobs.length; j += 1) {
      const a = blobs[i]
      const b = blobs[j]
      const left = a.cx < b.cx ? a : b
      const right = a.cx < b.cx ? b : a
      if (left.cx >= midX || right.cx <= midX) continue
      if (Math.abs(left.cy - right.cy) > 6) continue
      if (Math.abs(left.bw - right.bw) > Math.max(3, 0.7 * Math.max(left.bw, right.bw))) continue
      const gap = right.minx - left.maxx - 1
      if (gap < 1) continue
      const ey = (left.cy + right.cy) / 2
      if (ey > full.miny + bh * 0.5) continue
      const row = rowSpanAt(data, w, Math.round(ey))
      const rowW = row ? row.w : fullW
      const span = right.maxx - left.minx + 1
      if (span < 6 || span > rowW * 1.1 || gap > rowW * 0.75) continue
      pairs.push({
        ey,
        span,
        rowW,
        minx: left.minx,
        maxx: right.maxx,
        miny: Math.min(left.miny, right.miny),
        maxy: Math.max(left.maxy, right.maxy),
      })
    }
  }
  pairs.sort((a, b) => a.ey - b.ey || b.span - a.span)
  return pairs
}

function eyeBox(pair) {
  return { minx: pair.minx, maxx: pair.maxx, miny: pair.miny, maxy: pair.maxy }
}

function findEyes(data, w, h, full, bh) {
  const dark = findEyesDark(data, w, h, full, bh)
  const pairs = contrastEyePairs(data, w, h, full, bh)
  const fullW = full.maxx - full.minx + 1
  const face = findFaceBox(data, w, h, full)
  const darkCy = dark ? (dark.miny + dark.maxy + 1) / 2 : null
  const darkRow = darkCy != null ? rowSpanAt(data, w, Math.round(darkCy)) : null
  const darkRowW = darkRow ? darkRow.w : fullW
  const darkCx = dark ? (dark.minx + dark.maxx + 1) / 2 : null
  const midX = (full.minx + full.maxx + 1) / 2
  if (darkCy != null && bh <= 140 && darkCy < full.miny + bh * 0.12 && Math.abs(darkCx - midX) > 8) {
    const dashes = pairs.filter((pair) => pair.ey >= full.miny + bh * 0.28 && pair.ey <= full.miny + bh * 0.42 && pair.span <= 36)
    if (dashes.length) {
      dashes.sort((a, b) => Math.abs(a.ey - (full.miny + bh * 0.34)) - Math.abs(b.ey - (full.miny + bh * 0.34)))
      return eyeBox(dashes[0])
    }
  }
  if (pairs.length && darkCy != null && darkRowW > fullW * 0.4 && darkCy > full.miny + bh * 0.36) {
    const higher = pairs.filter((pair) => pair.ey < darkCy - 12 && pair.ey <= full.miny + bh * 0.36)
    if (higher.length) return eyeBox(higher[0])
  }
  if (dark) return dark
  if (face && face.w < fullW * 0.35) return null
  const upper = pairs.filter((pair) => pair.ey <= full.miny + bh * 0.34 && pair.rowW >= fullW * 0.55)
  return upper.length ? eyeBox(upper[0]) : null
}

// Tall narrow blades (cool-sword) have dark hilt marks that read as eyes.
// A face on that sprite sits on the upper blade, so drop a low hit and use the blade face.
function keepFaceEyes(data, w, full, bh, eyes) {
  if (!eyes) return null
  let upperMax = 0
  const yEnd = Math.min(full.maxy, full.miny + Math.round(bh * 0.34))
  for (let y = full.miny; y <= yEnd; y += 1) upperMax = Math.max(upperMax, rowWidth(data, w, y))
  const cy = (eyes.miny + eyes.maxy + 1) / 2
  if (upperMax > 0 && upperMax <= 22 && cy > full.miny + bh * 0.30) return null
  return eyes
}

function hatCrownFit(data, w, full, bh, eyes, fallbackW, fallbackCX) {
  const eyeY = eyes
    ? Math.round((eyes.miny + eyes.maxy + 1) / 2)
    : full.miny + Math.round(bh * 0.22)
  const limit = Math.max(full.miny + 2, Math.min(full.maxy - 1, eyeY - 3))
  const topW = rowWidth(data, w, full.miny)
  let nearPeak = topW
  const look = Math.min(limit, full.miny + 4)
  for (let y = full.miny; y <= look; y += 1) nearPeak = Math.max(nearPeak, rowWidth(data, w, y))
  const thinTip = topW > 0 && topW <= 9
  const suddenCrown = topW > 0 && topW < 28 && nearPeak >= 40 && nearPeak >= topW * 2.2
  if (!thinTip && !suddenCrown) return null
  // Seat just under a tip or star. Do not walk down to the widest row above the eyes:
  // a triangle or fruit slice keeps widening through the face.
  const localEnd = Math.min(limit, full.miny + Math.max(14, Math.round(bh * 0.10)))
  let localHead = topW
  for (let y = full.miny; y <= localEnd; y += 1) localHead = Math.max(localHead, rowWidth(data, w, y))
  const need = thinTip
    ? Math.max(12, Math.round(localHead * 0.70))
    : Math.max(topW + 3, Math.round(nearPeak * 0.72))
  let seat = full.miny
  while (seat < limit && rowWidth(data, w, seat) < need) seat += 1
  // Keep the brim above the lenses so a hat and glasses still stack.
  if (eyes) seat = Math.min(seat, Math.max(full.miny, eyeY - 16))
  const bandBot = Math.min(limit, seat + Math.max(5, Math.round(bh * 0.05)))
  const widths = []
  const cxs = []
  for (let y = seat; y <= bandBot; y += 1) {
    const span = rowSpanAt(data, w, y)
    if (!span) continue
    widths.push(span.w)
    cxs.push(span.cx)
  }
  const crownW = widths.length ? medianNum(widths) : fallbackW
  const hatW = Math.min(64, Math.max(24, Math.round(crownW * 1.38)))
  const hatH = Math.max(15, Math.round(hatW * 1.04 / 1.62))
  const cx = cxs.length ? medianNum(cxs) : fallbackCX
  return {
    top: pct(seat - Math.round(hatH * 0.62)),
    left: pct(cx),
    width: pct(hatW),
    height: pct(hatH),
  }
}

function faceAtEyes(data, w, full, eyes) {
  const cy = Math.round((eyes.miny + eyes.maxy + 1) / 2)
  const widths = []
  const cxs = []
  for (let y = Math.max(full.miny, cy - 3); y <= Math.min(full.maxy, cy + 3); y += 1) {
    const span = rowSpanAt(data, w, y)
    if (!span) continue
    widths.push(span.w)
    cxs.push(span.cx)
  }
  if (!widths.length) return null
  const faceW = Math.max(8, medianNum(widths))
  const cx = medianNum(cxs)
  return {
    miny: eyes.miny,
    maxy: eyes.maxy,
    minx: Math.round(cx - faceW / 2),
    maxx: Math.round(cx + faceW / 2) - 1,
    w: faceW,
    cx,
  }
}

function glassesFitFromFace(face, eyes) {
  const faceW = Math.max(10, face.w)
  let targetW = Math.round(faceW * 0.92)
  if (eyes) targetW = Math.max(targetW, eyes.maxx - eyes.minx + 5)
  targetW = Math.max(12, Math.min(targetW, Math.round(faceW * 1.08)))
  const targetH = Math.max(6, Math.round(targetW * 0.36))
  const cx = eyes ? (eyes.minx + eyes.maxx + 1) / 2 : face.cx
  const cy = eyes ? (eyes.miny + eyes.maxy + 1) / 2 : face.miny + (face.maxy - face.miny) * 0.42
  return {
    top: pct(cy - targetH / 2),
    left: pct(cx),
    width: pct(targetW),
    height: pct(targetH),
  }
}

export function eyewearAnchorFromImageData(data, w, h) {
  const full = bandBoxRange(data, w, h, 0, h)
  if (!full) return null
  const bh = full.maxy - full.miny + 1
  const face = findFaceBox(data, w, h, full)
  if (!face) return null
  const eyes = keepFaceEyes(data, w, full, bh, findEyes(data, w, h, full, bh))
  const eyeFace = eyes ? faceAtEyes(data, w, full, eyes) : null
  const fullW = full.maxx - full.minx + 1
  const fitted = eyeFace && face && eyeFace.w > face.w * 1.25 && face.w < fullW * 0.55
    ? eyeFace
    : face
  const glasses = glassesFitFromFace(fitted, eyes)
  return {
    face_cx: fitted.cx,
    face_w: fitted.w,
    eye_cx: eyes ? (eyes.minx + eyes.maxx + 1) / 2 : fitted.cx,
    eye_cy: eyes ? (eyes.miny + eyes.maxy + 1) / 2 : fitted.miny + (fitted.maxy - fitted.miny) * 0.42,
    glasses,
  }
}

function findHipY(data, w, h, full, bh) {
  const sampleTop = Math.max(full.miny, full.maxy - Math.max(6, Math.round(bh * 0.18)))
  const legW = medianSpan(data, w, h, sampleTop, full.maxy + 1) || 1
  const start = full.maxy - Math.max(4, Math.round(bh * 0.08))
  const end = full.miny + Math.round(bh * 0.4)
  let run = 0
  for (let y = start; y >= end; y -= 1) {
    if (rowWidth(data, w, y) >= legW * 1.45) {
      run += 1
      if (run >= 3) return y + 2
    } else {
      run = 0
    }
  }
  return full.miny + Math.round(bh * 0.62)
}

export function fitFromImageData(data, w, h) {
  const full = bandBoxRange(data, w, h, 0, h)
  const bounds = boundsFromImageData(data, w, h)
  if (!full || !bounds) return null
  const bh = full.maxy - full.miny + 1
  const y = (t) => full.miny + Math.round(bh * t)
  const neckY = findNeckY(data, w, h, full, bh)
  const hipY = Math.max(neckY + 8, findHipY(data, w, h, full, bh))
  const shoulderY = Math.min(hipY - 8, Math.max(full.miny, findShoulderY(data, w, h, full, bh)))
  const shoulderBot = Math.min(hipY, shoulderY + Math.max(6, Math.round(bh * 0.08)))
  const head = bandBoxRange(data, w, h, full.miny, neckY) || full
  const chest = bandBoxRange(data, w, h, neckY, hipY) || full
  const shoulders = bandBoxRange(data, w, h, shoulderY, shoulderBot) || chest
  const chestBand = bandBoxRange(data, w, h, y(0.4), y(0.68)) || full
  const grip = bandBoxRange(data, w, h, y(0.46), y(0.74)) || chestBand
  // Wide hats sit in the 0.40 chest band, so hand search uses the narrower torso.
  const torsoBand = bandBoxRange(data, w, h, y(0.48), y(0.58)) || chestBand
  const handBand = bandBoxRange(data, w, h, y(0.64), y(0.84)) || grip
  const held = rightHand(data, w, h, y(0.50), y(0.86), torsoBand.maxx + 1)
  const heldLeft = leftHand(data, w, h, y(0.50), y(0.86), torsoBand.minx)
  const headW = medianSpan(data, w, h, full.miny, neckY) || head.maxx - head.minx + 1
  const chestW = medianSpan(data, w, h, y(0.4), y(0.68)) || chestBand.maxx - chestBand.minx + 1
  const legsW = medianSpan(data, w, h, hipY, full.maxy + 1) || headW
  const legsWOld = medianSpan(data, w, h, y(0.78), full.maxy + 1) || legsW
  const headH = Math.max(8, neckY - full.miny)
  const torsoH = Math.max(12, hipY - neckY)
  const shoulderW = medianSpan(data, w, h, shoulderY, shoulderBot) || chestW
  const garmentW = Math.max(28, Math.min(Math.max(legsW * 1.55, headW * 1.05), bh * 0.4))
  const bottomsW = Math.max(28, Math.min(Math.max(legsWOld * 1.45, bh * 0.28), bh * 0.36))
  const bottomsTop = full.miny + Math.round(bh * 0.54)
  const hatW = Math.min(64, Math.max(26, Math.round(headW * 1.62)))
  const hatH = Math.max(15, Math.round(hatW * 1.04 / 1.62))
  const phonesH = Math.max(10, Math.round(Math.max(headW * 0.46, headH * 0.36)))
  const face = findFaceBox(data, w, h, full)
  const eyes = keepFaceEyes(data, w, full, bh, findEyes(data, w, h, full, bh))
  const eyeFace = eyes ? faceAtEyes(data, w, full, eyes) : null
  const fullW = full.maxx - full.minx + 1
  const fitted = eyeFace && face && eyeFace.w > face.w * 1.25 && face.w < fullW * 0.55
    ? eyeFace
    : (face || eyeFace)
  const glasses = fitted ? glassesFitFromFace(fitted, eyes) : undefined
  const crown = hatCrownFit(data, w, full, bh, eyes, headW, boxCX(head))
  return {
    ...bounds,
    glasses,
    head: crown || {
      top: pct(full.miny - Math.round(hatH * 0.80)),
      left: pct(boxCX(head)),
      width: pct(hatW),
      height: pct(hatH),
    },
    eyewear: glasses || {
      top: pct(full.miny + Math.round(headH * 0.46)),
      left: pct(boxCX(head)),
      width: pct(Math.max(18, Math.round(headW * 0.92))),
      height: pct(phonesH),
    },
    neck: {
      top: pct(neckY),
      left: pct(boxCX(chest)),
      width: pct(Math.max(18, Math.min(Math.round(headW * 1.15), Math.round(bh * 0.36)))),
    },
    clothing: {
      top: pct(neckY),
      left: pct(boxCX(head)),
      width: pct(garmentW),
      height: pct(torsoH),
    },
    cape: {
      top: pct(shoulderY),
      left: pct(boxCX(shoulders)),
      width: pct(Math.max(22, Math.round(shoulderW * 1.18))),
      height: pct(Math.max(16, hipY - shoulderY)),
    },
    hand: {
      top: pct(held ? held.y : Math.round((handBand.miny + handBand.maxy) / 2)),
      left: pct((held ? held.x : handBand.maxx) + 2),
      width: `calc(${SLOT_ANCHORS.hand.width}% * var(--hand-scale, 1))`,
      grip: true,
    },
    hand_left: {
      top: pct(heldLeft ? heldLeft.y : Math.round((handBand.miny + handBand.maxy) / 2)),
      left: pct((heldLeft ? heldLeft.x : handBand.minx) - 2),
      width: `calc(${SLOT_ANCHORS.hand_left.width}% * var(--hand-scale, 1))`,
      grip: true,
    },
    feet: {
      top: pct(bottomsTop),
      left: pct(boxCX(full)),
      width: pct(bottomsW),
      height: pct(Math.max(24, full.maxy - bottomsTop - Math.round(bh * 0.02))),
    },
  }
}


export function boundsOK(bounds) {
  if (!bounds) return false
  const keys = ['min_x', 'max_x', 'min_y', 'max_y', 'width_ratio', 'height_ratio', 'center_x']
  for (const key of keys) {
    if (!finite(bounds[key])) return false
  }
  return bounds.max_x >= bounds.min_x && bounds.max_y >= bounds.min_y && bounds.width_ratio > 0 && bounds.height_ratio > 0
}

const GROUND_MAX_Y = 246

export function groundShiftPct(bounds) {
  if (!boundsOK(bounds)) return 0
  const want = Math.max(0, GROUND_MAX_Y - bounds.max_y)
  const headroom = Math.max(0, bounds.min_y - 2)
  return (Math.min(want, headroom) / FRAME) * 100
}

export function resolveCharNudge(raw) {
  if (!raw || typeof raw !== 'object') return { dx: 0, dy: 0, scale: 1 }
  const hasNew = raw.dx != null || raw.dy != null || raw.scale != null
  if (hasNew) {
    const scale = raw.scale == null || raw.scale === 0 ? 1 : Number(raw.scale)
    return {
      dx: finite(Number(raw.dx)) ? Number(raw.dx) : 0,
      dy: finite(Number(raw.dy)) ? Number(raw.dy) : 0,
      scale: finite(scale) && scale > 0 ? scale : 1,
    }
  }
  return {
    dx: finite(Number(raw.x)) ? Number(raw.x) : 0,
    dy: finite(Number(raw.y)) ? Number(raw.y) : 0,
    scale: 1,
  }
}

function widthScale(bounds) {
  const ratio = boundsOK(bounds) ? bounds.width_ratio : WIDTH_BASE
  return clamp(ratio / WIDTH_BASE, WIDTH_MIN, WIDTH_MAX)
}

function slotBox(slot, baseline, sku) {
  const spec = SLOT_ANCHORS[slot] || SLOT_ANCHORS.neck
  const cx = boundsOK(baseline) ? pxToPct(baseline.center_x) : 50
  const wScale = widthScale(baseline)
  let left = cx
  if (slot === 'hand' || slot === 'hand_left') {
    const anchor = slot === 'hand_left' || LEFT_HAND_SKUS[sku] ? 22 : spec.left
    left = cx + (anchor - 50) * wScale
  }
  let top = spec.top
  if (slot === 'head' && boundsOK(baseline)) {
    top = spec.top + (pxToPct(baseline.min_y) - spec.top)
  }
  return { left, top, width: spec.width, origin: spec.origin, z: spec.z, rotation: spec.rotation || 0 }
}

function frameDelta(current, baseline) {
  if (!boundsOK(current) || !boundsOK(baseline)) return { x: 0, y: 0 }
  return {
    x: pxToPct(current.center_x) - pxToPct(baseline.center_x),
    y: pxToPct(current.min_y) - pxToPct(baseline.min_y),
  }
}

function overlayBox(slot, item, offsets, current, baseline) {
  const spec = SLOT_ANCHORS[slot]
  if (!spec) return null
  if (STAGE_SLOTS[slot]) {
    return {
      top: `${spec.top}%`,
      left: `${spec.left}%`,
      width: `${spec.width}%`,
      transform: 'translate(-50%, -50%)',
      transformOrigin: spec.origin,
      zIndex: String(spec.z),
    }
  }
  const sku = item && item.sku ? item.sku : ''
  const box = slotBox(slot, baseline, sku)
  const nudge = resolveCharNudge(offsets && offsets[slot])
  const delta = frameDelta(current, baseline)
  const itemDX = item && finite(Number(item.offset_x)) ? Number(item.offset_x) : 0
  const itemDY = item && finite(Number(item.offset_y)) ? Number(item.offset_y) : 0
  const itemScale = item && finite(Number(item.scale)) && Number(item.scale) !== 0 ? Number(item.scale) : 1
  const itemRot = item && finite(Number(item.rotation_deg)) ? Number(item.rotation_deg) : 0
  const left = box.left + itemDX + nudge.dx + delta.x
  const top = box.top + itemDY + nudge.dy + delta.y
  const bodyScale = slot === 'hand' || slot === 'hand_left' ? 1 : widthScale(baseline)
  const scale = clamp(bodyScale * itemScale * nudge.scale, SCALE_MIN, SCALE_MAX)
  const rot = box.rotation + itemRot
  const parts = []
  if (slot === 'hand' || slot === 'hand_left') parts.push(slot === 'hand_left' || LEFT_HAND_SKUS[sku] ? 'translate(-80%, -80%)' : 'translate(-20%, -80%)')
  else if (slot === 'feet') parts.push('translate(-50%, -100%)')
  else parts.push('translate(-50%, 0)')
  if (scale !== 1) parts.push(`scale(${scale})`)
  if (slot === 'hand_left' || LEFT_HAND_SKUS[sku]) parts.push('scaleX(-1)')
  if (rot) parts.push(`rotate(${rot}deg)`)
  return {
    top: `${top}%`,
    left: `${left}%`,
    width: slot === 'hand' || slot === 'hand_left' ? `calc(${box.width}% * var(--hand-scale, 1))` : `${box.width}%`,
    height: 'auto',
    transform: parts.join(' '),
    transformOrigin: box.origin,
    zIndex: overlayZIndex(sku, slot),
  }
}

export function portraitSrc(character, cacheKey) {
  character = canonicalAvatarId(character)
  if (isStaticMode) {
    const base = (import.meta.env && import.meta.env.BASE_URL) ? import.meta.env.BASE_URL : './'
    let norm = base.endsWith('/') ? base : base + '/'
    if (import.meta.env && import.meta.env.VITE_SHARED_HOMEPAGE) norm += 'app/'
    return norm + 'static-assets/avatars/' + encodeURIComponent(character || 'bacondude') + '.png'
  }
  const v = cacheKey || 0
  if (character) return `/v1/avatar/portraits/${character}.png?v=${v}`
  return `/v1/avatar.png?v=${v}`
}

export function spriteSrc(character, clip, cacheKey, currentSprite) {
  character = canonicalAvatarId(character)
  if (isStaticMode) return ''
  const v = cacheKey || 0
  const action = clip || 'idle'
  if (currentSprite) return `/v1/avatar/sprite.png?action=${action}&v=${v}`
  if (character) return `/v1/avatar/sprites/${character}/${action}.png?v=${v}`
  return ''
}

export function spriteFrameIndex(elapsed, duration, frames, loop) {
  const n = Math.max(1, frames || 1)
  const d = Math.max(1, duration || 1)
  if (elapsed <= 0) return 0
  if (!loop && elapsed >= d) return n - 1
  const t = loop ? elapsed % d : elapsed
  return Math.min(n - 1, Math.floor((t / d) * n))
}

export function measureAvatarFit(src) {
  return new Promise((resolve) => {
    if (typeof globalThis.Image === 'undefined' || !globalThis.document) {
      resolve(null)
      return
    }
    const img = new globalThis.Image()
    img.onload = () => {
      try {
        const canvas = globalThis.document.createElement('canvas')
        canvas.width = FRAME
        canvas.height = FRAME
        const ctx = canvas.getContext('2d', { willReadFrequently: true })
        if (!ctx) {
          resolve(null)
          return
        }
        const sw = Math.min(img.naturalWidth || FRAME, FRAME)
        const sh = Math.min(img.naturalHeight || FRAME, FRAME)
        ctx.drawImage(img, 0, 0, sw, sh, 0, 0, FRAME, FRAME)
        resolve(fitFromImageData(ctx.getImageData(0, 0, FRAME, FRAME).data, FRAME, FRAME))
      } catch {
        resolve(null)
      }
    }
    img.onerror = () => resolve(null)
    img.src = src
  })
}

export function measureSpriteFits(src, frames) {
  return new Promise((resolve) => {
    if (!src || typeof globalThis.Image === 'undefined' || !globalThis.document) {
      resolve(null)
      return
    }
    const img = new globalThis.Image()
    img.onload = () => {
      try {
        const n = Math.max(1, frames || 1)
        const fw = Math.max(1, Math.floor((img.naturalWidth || FRAME) / n))
        const fh = img.naturalHeight || FRAME
        const canvas = globalThis.document.createElement('canvas')
        canvas.width = FRAME
        canvas.height = FRAME
        const ctx = canvas.getContext('2d', { willReadFrequently: true })
        if (!ctx) {
          resolve(null)
          return
        }
        const fits = []
        for (let i = 0; i < n; i += 1) {
          ctx.clearRect(0, 0, FRAME, FRAME)
          ctx.drawImage(img, i * fw, 0, fw, fh, 0, 0, FRAME, FRAME)
          fits.push(fitFromImageData(ctx.getImageData(0, 0, FRAME, FRAME).data, FRAME, FRAME))
        }
        resolve(fits)
      } catch {
        resolve(null)
      }
    }
    img.onerror = () => resolve(null)
    img.src = src
  })
}


const HAND_GRIPS = {
}
const LEFT_HAND_SKUS = { 'cheesecake': true, 'chocolate-cake': true, 'matcha-cake': true, 'red-velvet-cake': true, 'strawberry-cake': true, 'brown-egg': true, 'fried-egg': true, 'over-easy-eggs': true, 'scrambled-eggs': true, 'soft-boiled-egg': true, 'white-egg': true, 'apple-slice': true, 'apple': true, 'banana': true, 'blueberry': true, 'cherry': true, 'red-grapes': true, 'green-grapes': true, 'kiwi': true, 'lemon': true, 'lime': true, 'orange': true, 'orange-slice': true, 'peach': true, 'strawberry': true, 'watermelon': true, 'watermelon-slice': true, 'ice-cream': true, 'double-scoop': true, 'triple-scoop': true, 'onigiri': true, 'salmon-onigiri': true, 'ume-onigiri': true, 'yaki-onigiri': true, 'nori-onigiri': true, 'baguette': true, 'bread': true, 'brioche': true, 'croissant': true, 'pretzel': true, 'blue-popsicle': true, 'green-popsicle': true, 'pink-popsicle': true, 'red-popsicle': true, 'yellow-popsicle': true, 'green-pepper': true, 'red-pepper': true, 'yellow-pepper': true, 'carrot': true, 'corn': true, 'cucumber': true, 'eggplant': true, 'garlic': true, 'ginger': true, 'jalapeno': true, 'onion': true, 'potato': true, 'pumpkin': true, 'tomato': true }
const HEAD_SKUS = { 'snowflake-beanie': true, 'baseball-cap': true, 'cowboy-hat': true, 'rainbow-cap': true, 'candy-stripe-top-hat': true, 'trapper-hat': true, 'elf-hat': true, 'jester-hat': true, 'rainbow-hat': true, 'top-hat': true, 'crown': true, 'wizard-hat': true, 'rainbow-pom-beanie': true, sombrero: true }
const EYE_SKUS = { 'round-glasses': true, 'nap-mask': true, 'pixel-shades': true, 'safety-goggles': true, 'arcade-visor-lens': true, 'heart-frames': true, 'gold-monocle': true, 'diner-aviators': true }
const GLASS_SKUS = { 'round-glasses': true, 'nap-mask': true, 'pixel-shades': true, 'safety-goggles': true, 'arcade-visor-lens': true, 'heart-frames': true, 'gold-monocle': true, 'diner-aviators': true }
const TOP_SKUS = {}
const VEST_APRON_SKUS = {}
const COAT_SKUS = {}
const BOTTOM_SKUS = {}
const TATTOO_SKUS = {}
const TATTOO_CHEST = 0.52
const GARMENT_CONTENT = {
  'snowflake-beanie': { x: 2, y: 0, w: 28, h: 31 },
  'baseball-cap': { x: 3, y: 12, w: 26, h: 19 },
  'round-glasses': { x: 2, y: 9, w: 29, h: 11 },
  'cowboy-hat': { x: 0, y: 12, w: 31, h: 19 },
  'rainbow-cap': { x: 2, y: 12, w: 27, h: 19 },
  'candy-stripe-top-hat': { x: 7, y: 13, w: 17, h: 18 },
  'trapper-hat': { x: 7, y: 15, w: 18, h: 16 },
  'elf-hat': { x: 2, y: 8, w: 28, h: 23 },
  'jester-hat': { x: 2, y: 17, w: 27, h: 14 },
  'rainbow-hat': { x: 5, y: 11, w: 22, h: 20 },
  'top-hat': { x: 5, y: 12, w: 21, h: 19 },
  'crown': { x: 6, y: 12, w: 20, h: 19 },
  'wizard-hat': { x: 4, y: 11, w: 24, h: 20 },
  'rainbow-pom-beanie': { x: 4, y: 8, w: 23, h: 23 },
  sombrero: { x: 2, y: 14, w: 28, h: 17 },
  'nap-mask': { x: 3, y: 10, w: 26, h: 8 },
  'pixel-shades': { x: 3, y: 10, w: 25, h: 7 },
  'safety-goggles': { x: 2, y: 9, w: 29, h: 8 },
  'arcade-visor-lens': { x: 2, y: 10, w: 28, h: 7 },
  'heart-frames': { x: 5, y: 9, w: 19, h: 9 },
  'gold-monocle': { x: 2, y: 8, w: 28, h: 11 },
  'diner-aviators': { x: 4, y: 10, w: 23, h: 7 },
}

const GARMENT_CANVAS = 32
const STRAP_BODY_Y = {}

function pctNum(value) {
  return value ? parseFloat(value) : 0
}

function tattooFit(fit) {
  const neck = fit && fit.neck
  if (!neck) return null
  let top = pctNum(neck.top)
  if (boundsOK(fit)) {
    top = Math.max(top, pxToPct(fit.min_y) + fit.height_ratio * 100 * TATTOO_CHEST)
  }
  const glasses = fit.glasses
  if (glasses && glasses.top && glasses.height) {
    const glassesH = pctNum(glasses.height)
    top = Math.max(top, pctNum(glasses.top) + glassesH + Math.max(6, glassesH))
  }
  return { ...neck, top: `${top}%` }
}

function fitForSku(sku, slot, fit) {
  if (!fit || !fit.head) return null
  if (HEAD_SKUS[sku] && fit.head) return fit.head
  if (GLASS_SKUS[sku] && fit.glasses) return fit.glasses
  if (EYE_SKUS[sku] && fit.eyewear) return fit.eyewear
  if (sku === 'cape' && fit.cape) return fit.cape
  if (TOP_SKUS[sku] && fit.clothing) return fit.clothing
  if (BOTTOM_SKUS[sku] && fit.feet) return fit.feet
  if (TATTOO_SKUS[sku]) return tattooFit(fit)
  if (slot === 'hand' || slot === 'hand_left') return (slot === 'hand_left' || LEFT_HAND_SKUS[sku]) && fit.hand_left ? fit.hand_left : fit.hand || null
  return slot && fit[slot] ? fit[slot] : null
}

function clothingFitForSku(sku, fitted) {
  if (!fitted || !fitted.height || !fitted.top) return fitted
  const dropRatio = COAT_SKUS[sku] ? 0.22 : (VEST_APRON_SKUS[sku] ? 0.1 : 0)
  if (!dropRatio) return fitted
  const top = pctNum(fitted.top)
  const height = pctNum(fitted.height)
  const drop = height * dropRatio
  return { ...fitted, top: `${top + drop}%`, height: `${height - drop}%` }
}

function garmentBoxStyle(sku, fitted) {
  const content = GARMENT_CONTENT[sku]
  if (!content || !fitted.height || !fitted.top) return null
  const boxW = pctNum(fitted.width)
  const boxH = pctNum(fitted.height)
  if (GLASS_SKUS[sku] || HEAD_SKUS[sku]) {
    const targetPx = (boxW / 100) * FRAME
    const scale = Math.max(1, Math.round(targetPx / content.w))
    const imgW = pxToPct(GARMENT_CANVAS * scale)
    const imgH = pxToPct(GARMENT_CANVAS * scale)
    if (HEAD_SKUS[sku]) {
      const contentBottom = content.y + content.h
      const fittedBottom = pctNum(fitted.top) + boxH
      return {
        top: `${fittedBottom - (contentBottom / GARMENT_CANVAS) * imgH}%`,
        width: `${imgW}%`,
        height: `${imgH}%`,
      }
    }
    const contentCY = content.y + content.h / 2
    const fittedCY = pctNum(fitted.top) + boxH / 2
    return {
      top: `${fittedCY - (contentCY / GARMENT_CANVAS) * imgH}%`,
      width: `${imgW}%`,
      height: `${imgH}%`,
    }
  }
  const imgW = (boxW * GARMENT_CANVAS) / content.w
  const imgH = (boxH * GARMENT_CANVAS) / content.h
  return {
    top: `${pctNum(fitted.top) - (content.y / GARMENT_CANVAS) * imgH}%`,
    width: `${imgW}%`,
    height: `${imgH}%`,
  }
}

const FIT_SLOTS = ['head', 'eyewear', 'glasses', 'neck', 'clothing', 'cape', 'hand', 'hand_left', 'feet']

function shiftPct(value, delta) {
  if (value == null || value === '') return value
  const n = parseFloat(value)
  if (!finite(n)) return value
  return `${n + delta}%`
}

function stickSlot(live, stable, dx, dy) {
  if (stable) {
    if (!dx && !dy) return stable
    return {
      ...stable,
      top: shiftPct(stable.top, dy),
      left: shiftPct(stable.left, dx),
      right: shiftPct(stable.right, dx),
      bottom: shiftPct(stable.bottom, dy),
    }
  }
  return live || null
}

function stickFit(current, baseline) {
  if (!baseline || !baseline.head) return current || baseline || null
  if (!current) return baseline
  const delta = frameDelta(current, baseline)
  const next = { ...baseline }
  if (finite(current.min_y)) next.min_y = current.min_y
  if (finite(current.center_x)) next.center_x = current.center_x
  for (const slot of FIT_SLOTS) next[slot] = stickSlot(current[slot], baseline[slot], delta.x, delta.y)
  return next
}

function overlayZIndex(sku, slot) {
  if (sku === 'cape') return '0'
  if (BOTTOM_SKUS[sku]) return '2'
  if (TOP_SKUS[sku]) return '3'
  if (slot === 'hand' || slot === 'hand_left' || slot === 'head' || slot === 'eyewear') return '4'
  return '2'
}

function fittedOverlayStyle(item, offsets, fit) {
  const slot = item.anchor || item.slot
  const sku = item.sku || ''
  const fitted = clothingFitForSku(sku, fitForSku(sku, slot, fit))
  if (!fitted) return null
  const nudge = resolveCharNudge(offsets && offsets[slot])
  const mapped = Boolean(GARMENT_CONTENT[sku])
  const ox = (mapped ? 0 : Number(item.offset_x) || 0) + nudge.dx
  const oy = (mapped ? 0 : Number(item.offset_y) || 0) + nudge.dy
  const scale = (mapped ? 1 : (Number(item.scale) || 1)) * nudge.scale
  const rot = Number(item.rotation_deg) || 0
  const grip = slot === 'hand' || slot === 'hand_left' ? (HAND_GRIPS[sku] || { x: 50, y: 82 }) : null
  const parts = []
  if (grip) parts.push(`translate(${-grip.x}%, ${-grip.y}%)`)
  else parts.push('translate(-50%, 0)')
  if (ox || oy) parts.push(`translate(${ox}%, ${oy}%)`)
  if (scale !== 1) parts.push(`scale(${scale})`)
  if (slot === 'hand_left' || LEFT_HAND_SKUS[sku]) parts.push('scaleX(-1)')
  if (rot) parts.push(`rotate(${rot}deg)`)
  const box = mapped ? garmentBoxStyle(sku, fitted) : null
  const style = {
    top: (box && box.top) || fitted.top || 'auto',
    bottom: box ? 'auto' : fitted.bottom || 'auto',
    left: fitted.left,
    right: 'auto',
    width: (box && box.width) || fitted.width,
    height: (box && box.height) || fitted.height || 'auto',
    transform: parts.join(' ') || undefined,
    zIndex: overlayZIndex(sku, slot),
  }
  if (grip) style.transformOrigin = `${grip.x}% ${grip.y}%`
  const bodyY = STRAP_BODY_Y[sku]
  if (bodyY && style.height) {
    const imgTop = pctNum(style.top)
    const imgH = pctNum(style.height)
    const clipY = fit && fit.cape && fit.cape.top ? pctNum(fit.cape.top) : (fit && fit.clothing && fit.clothing.top ? pctNum(fit.clothing.top) : 0)
    const clipInset = imgH && clipY ? ((clipY - imgTop) / imgH) * 100 : 0
    const inset = Math.max(0, Math.min((bodyY / GARMENT_CANVAS) * 100, clipInset))
    if (inset > 0.5) style.clipPath = `inset(${inset}% 0 0 0)`
  }
  return style
}

export function isHandSku(sku) {
  return Boolean(gearOverlays[sku] && gearOverlays[sku].slot === 'hand')
}

export function handSideForSku(sku) {
  if (!isHandSku(sku)) return ''
  return LEFT_HAND_SKUS[sku] ? 'left' : 'right'
}

// These cap drawings point left; the default character direction is right.
// Flip around the image center so the existing head anchor stays in place.
function orientOverlayArt(style, sku) {
  if (!style || !style.transform) return style
  const canon = canonicalGearId(sku)
  if ((canon === "baseball-cap" || canon === "rainbow-cap")) {
    return { ...style, transform: style.transform + " scaleX(-1)", transformOrigin: style.transformOrigin || "50% 50%" }
  }
  return style
}

export function overlayStyle(sku, offsets, fit, baseline) {
  sku = canonicalGearId(sku)
  const row = gearOverlays[sku]
  if (!row) return null
  const item = {
    sku,
    offset_x: row.offsetX || 0,
    offset_y: row.offsetY || 0,
    scale: row.scale || 1,
    rotation_deg: 0,
  }
  const stuck = stickFit(fit, baseline)
  const style = fittedOverlayStyle(item, offsets, stuck) || fittedOverlayStyle(item, offsets, baseline) || overlayBox(row.slot, item, offsets, fit, baseline || fit)
  return orientOverlayArt(style, sku)
}

export const gearGlyphs = {
  'snowflake-beanie': [
    [3, 3, 10, 6, '#f8ecd0', true],
    [2, 6, 2, 3, '#f8ecd0', true],
    [12, 6, 2, 3, '#f8ecd0', true],
    [3, 9, 10, 3, '#e4d4b4', true],
  ],
  'golden-whisk': [
    [7, 2, 2, 8, '#ffc82c', true],
    [4, 3, 8, 1, '#ffc82c', false],
    [5, 10, 6, 4, '#ffc82c', true],
  ],
  skateboard: [
    [1, 6, 14, 3, '#2ec4ff', true],
    [3, 10, 2, 2, '#ffc82c', true],
    [11, 10, 2, 2, '#ffc82c', true],
  ],
  'arcade-cabinet': [
    [4, 1, 8, 14, '#ff4d8d', true],
    [5, 3, 6, 4, '#2ec4ff', true],
  ],
  'bonsai-kit': [
    [7, 6, 2, 5, '#6b4423', false],
    [4, 2, 8, 5, '#2ec4ff', true],
    [4, 11, 8, 3, '#2ec4ff', true],
  ],
  'electric-guitar': [
    [7, 1, 2, 7, '#ffc82c', true],
    [4, 8, 8, 6, '#ff4d8d', true],
  ],
  'baseball-cap': [
    [4, 4, 8, 5, '#3868b0', true],
    [2, 9, 12, 3, '#7c5838', true],
    [7, 3, 2, 2, '#f8ecd0', true],
  ],
  'round-glasses': [
    [1, 6, 5, 5, '#7c5838', true],
    [2, 7, 3, 3, '#2ec4ff', false],
    [10, 6, 5, 5, '#7c5838', true],
    [11, 7, 3, 3, '#2ec4ff', false],
    [6, 8, 4, 1, '#7c5838', false],
  ],
  'cowboy-hat': [
    [4, 4, 8, 5, '#f8ecd0', true],
    [2, 9, 12, 3, '#7c5838', true],
  ],
  'rainbow-cap': [
    [2, 8, 12, 3, '#3868b0', true],
  ],
  'candy-stripe-top-hat': [
    [3, 6, 10, 5, '#4070b8', true],
    [12, 7, 2, 3, '#7c5838', true],
  ],
  'trapper-hat': [
    [4, 3, 8, 6, '#f8ecd0', true],
    [3, 9, 10, 2, '#d4a840', true],
  ],
  'elf-hat': [
    [3, 5, 10, 5, '#28447c', true],
    [7, 3, 2, 2, '#7c5838', true],
  ],
  'jester-hat': [
    [2, 3, 3, 4, '#e8d098', true],
    [11, 3, 3, 4, '#e8d098', true],
    [4, 7, 8, 2, '#f8ecd0', true],
  ],
  'rainbow-hat': [
    [6, 2, 4, 10, '#d4a840', true],
    [7, 5, 1, 1, '#4070b8', false],
  ],
  'top-hat': [
    [3, 5, 10, 6, '#f8ecd0', true],
    [7, 3, 2, 2, '#d4a840', true],
  ],
  'crown': [
    [2, 6, 12, 5, '#d4a840', true],
    [3, 3, 2, 4, '#d4a840', true],
    [7, 2, 2, 5, '#d4a840', true],
    [11, 3, 2, 4, '#d4a840', true],
  ],
  'nap-mask': [
    [1, 6, 14, 4, '#f8ecd0', true],
    [3, 7, 3, 2, '#201c28', false],
    [10, 7, 3, 2, '#201c28', false],
  ],
  'pixel-shades': [
    [1, 6, 6, 4, '#201c28', true],
    [2, 7, 2, 1, '#2ec4ff', false],
    [9, 6, 6, 4, '#201c28', true],
    [10, 7, 2, 1, '#2ec4ff', false],
  ],
  'safety-goggles': [
    [1, 7, 14, 2, '#f8ecd0', false],
    [2, 6, 5, 4, '#d4a840', true],
    [3, 7, 3, 2, '#2ec4ff', false],
    [9, 6, 5, 4, '#d4a840', true],
    [10, 7, 3, 2, '#2ec4ff', false],
  ],
  'arcade-visor-lens': [
    [1, 6, 14, 4, '#2ec4ff', true],
    [2, 7, 3, 1, '#bcecff', false],
  ],
  'heart-frames': [
    [1, 6, 2, 1, '#ff5c94', true],
    [4, 6, 2, 1, '#ff5c94', true],
    [1, 7, 5, 3, '#ff5c94', true],
    [2, 8, 3, 1, '#a8dcec', false],
    [2, 10, 3, 1, '#ff5c94', true],
    [9, 6, 2, 1, '#ff5c94', true],
    [12, 6, 2, 1, '#ff5c94', true],
    [9, 7, 5, 3, '#ff5c94', true],
    [10, 8, 3, 1, '#a8dcec', false],
    [10, 10, 3, 1, '#ff5c94', true],
    [6, 8, 3, 1, '#201c28', false],
  ],
  'gold-monocle': [
    [9, 6, 5, 5, '#d4a840', true],
    [10, 7, 3, 3, '#2ec4ff', false],
    [12, 11, 1, 3, '#d4a840', false],
  ],
  'diner-aviators': [
    [1, 6, 6, 3, '#d4a840', true],
    [2, 7, 4, 2, '#7c5838', false],
    [2, 9, 4, 1, '#d4a840', true],
    [9, 6, 6, 3, '#d4a840', true],
    [10, 7, 4, 2, '#7c5838', false],
    [10, 9, 4, 1, '#d4a840', true],
    [7, 7, 2, 1, '#d4a840', false],
  ],
  'recipe-book': [
    [4, 2, 8, 12, '#6b4423', true],
    [5, 3, 6, 10, '#fff7ea', false],
  ],
  'rolling-pin': [
    [2, 7, 12, 3, '#fff7ea', true],
    [2, 7, 2, 3, '#6b4423', true],
    [12, 7, 2, 3, '#6b4423', true],
  ],
  'timer-egg': [
    [5, 3, 6, 10, '#7ec8b0', true],
    [6, 6, 4, 3, '#fff7ea', false],
  ],
  'piping-bag': [
    [5, 2, 6, 8, '#ff4d8d', true],
    [6, 10, 4, 4, '#ffc82c', true],
  ],
  cartridge: [
    [4, 2, 8, 12, '#8c8c94', true],
    [5, 4, 6, 3, '#fff7ea', false],
  ],
  'desk-lamp': [
    [3, 2, 10, 4, '#2ec4ff', true],
    [7, 6, 2, 6, '#6b4423', true],
  ],
  'mug-warmer': [
    [3, 6, 10, 5, '#ffc82c', true],
  ],
  'floppy-disk': [
    [4, 2, 8, 12, '#2ec4ff', true],
    [5, 3, 6, 3, '#fff7ea', false],
  ],
  'donut-box': [
    [3, 5, 10, 8, '#ff4d8d', true],
    [7, 2, 2, 3, '#ffc82c', true],
  ],
  'yarn-ball': [
    [4, 3, 8, 8, '#ff4d8d', true],
    [11, 9, 3, 4, '#ff8cb4', false],
  ],
  'jump-rope': [
    [3, 10, 2, 3, '#ffc82c', true],
    [11, 10, 2, 3, '#ffc82c', true],
    [4, 4, 8, 2, '#ff4d8d', true],
  ],
  'stylus-pen': [
    [7, 2, 2, 10, '#2ec4ff', true],
    [7, 12, 2, 2, '#ffc82c', true],
  ],
  'handheld-console': [
    [4, 2, 8, 12, '#2ec4ff', true],
    [5, 3, 6, 4, '#6b4423', false],
  ],
  'paint-palette': [
    [3, 4, 10, 8, '#6b4423', true],
    [5, 6, 2, 2, '#ff4d8d', false],
    [9, 6, 2, 2, '#2ec4ff', false],
  ],
  ukulele: [
    [7, 1, 2, 6, '#6b4423', true],
    [5, 7, 6, 6, '#fff7ea', true],
  ],
  'fishing-rod': [
    [4, 12, 2, 3, '#6b4423', true],
    [5, 3, 2, 10, '#6b4423', true],
    [7, 3, 6, 1, '#2ec4ff', false],
  ],
  keytar: [
    [2, 6, 12, 5, '#b42846', true],
    [3, 7, 10, 2, '#fff7ea', false],
  ],
  'trophy-cup': [
    [4, 3, 8, 6, '#ffc82c', true],
    [6, 9, 4, 3, '#6b4423', true],
  ],
}

export function equippedIdsFromState(equipped) {
  if (!equipped || typeof equipped !== 'object') return []
  return Object.keys(equipped)
    .map((slot) => equipped[slot] && (equipped[slot].sku || equipped[slot].id))
    .filter(Boolean)
}

export function overlaysFromState(equipped) {
  if (!equipped || typeof equipped !== 'object') return []
  return Object.keys(equipped)
    .map((slot) => equipped[slot])
    .map((row) => row && LEFT_HAND_SKUS[row.sku] ? { ...row, anchor: 'hand_left' } : row)
    .filter((row) => row && row.url && (row.anchor || row.slot))
}

export function overlaysFromManifest(ids, items) {
  if (!Array.isArray(ids) || !Array.isArray(items)) return []
  const bySku = {}
  for (const row of items) {
    if (row && row.sku) bySku[row.sku] = row
  }
  return ids.map((id) => {
    const canon = canonicalGearId(id)
    const row = bySku[id] || bySku[canon]
    if (!row || !row.url || !row.slot) return null
    if (LEFT_HAND_SKUS[id] || LEFT_HAND_SKUS[canon]) return { ...row, anchor: 'hand_left' }
    return row
  }).filter(Boolean)
}

export function pngOverlayStyle(item, offsets, fit, baseline) {
  if (!item) return {}
  const slot = item.anchor || item.slot
  const stuck = stickFit(fit, baseline)
  const style = fittedOverlayStyle(item, offsets, stuck) || fittedOverlayStyle(item, offsets, baseline) || overlayBox(slot, item, offsets, fit, baseline || fit) || {}
  return orientOverlayArt(style, String(item.sku || "")) || {}
}

for (const [oldId, newId] of Object.entries(GEAR_ALIASES)) {
  if (gearOverlays[newId] && !gearOverlays[oldId]) gearOverlays[oldId] = gearOverlays[newId]
  if (gearGlyphs[newId] && !gearGlyphs[oldId]) gearGlyphs[oldId] = gearGlyphs[newId]
  if (GARMENT_CONTENT[newId] && !GARMENT_CONTENT[oldId]) GARMENT_CONTENT[oldId] = GARMENT_CONTENT[newId]
  if (LEFT_HAND_SKUS[newId]) LEFT_HAND_SKUS[oldId] = true
  if (HEAD_SKUS[newId]) HEAD_SKUS[oldId] = true
  if (EYE_SKUS[newId]) EYE_SKUS[oldId] = true
  if (GLASS_SKUS[newId]) GLASS_SKUS[oldId] = true
}
