import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import { inflateSync } from 'node:zlib'

const Buf = globalThis.Buffer
import { eyewearAnchorFromImageData, fitFromImageData, pngOverlayStyle } from './catalog.js'

const root = join(dirname(fileURLToPath(import.meta.url)), '../../../..')

function decodePNG(buf) {
  if (buf.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') throw new Error('png signature')
  let offset = 8
  let width = 0
  let height = 0
  let bitDepth = 0
  let colorType = 0
  const idat = []
  while (offset < buf.length) {
    const len = buf.readUInt32BE(offset)
    const type = buf.subarray(offset + 4, offset + 8).toString('ascii')
    const data = buf.subarray(offset + 8, offset + 8 + len)
    if (type === 'IHDR') {
      width = data.readUInt32BE(0)
      height = data.readUInt32BE(4)
      bitDepth = data[8]
      colorType = data[9]
    } else if (type === 'IDAT') {
      idat.push(data)
    } else if (type === 'IEND') {
      break
    }
    offset += 12 + len
  }
  if (bitDepth !== 8 || (colorType !== 6 && colorType !== 2)) throw new Error(`unsupported png ${bitDepth}/${colorType}`)
  const bpp = colorType === 6 ? 4 : 3
  const raw = inflateSync(Buf.concat(idat))
  const stride = width * bpp
  const rgba = new Uint8ClampedArray(width * height * 4)
  let src = 0
  let prev = Buf.alloc(stride)
  for (let y = 0; y < height; y += 1) {
    const filter = raw[src]
    src += 1
    const row = Buf.from(raw.subarray(src, src + stride))
    src += stride
    for (let i = 0; i < stride; i += 1) {
      const left = i >= bpp ? row[i - bpp] : 0
      const up = prev[i]
      const upLeft = i >= bpp ? prev[i - bpp] : 0
      if (filter === 1) row[i] = (row[i] + left) & 255
      else if (filter === 2) row[i] = (row[i] + up) & 255
      else if (filter === 3) row[i] = (row[i] + Math.floor((left + up) / 2)) & 255
      else if (filter === 4) {
        const p = left + up - upLeft
        const pa = Math.abs(p - left)
        const pb = Math.abs(p - up)
        const pc = Math.abs(p - upLeft)
        const pr = pa <= pb && pa <= pc ? left : pb <= pc ? up : upLeft
        row[i] = (row[i] + pr) & 255
      } else if (filter !== 0) {
        throw new Error(`filter ${filter}`)
      }
    }
    for (let x = 0; x < width; x += 1) {
      const di = (y * width + x) * 4
      const si = x * bpp
      rgba[di] = row[si]
      rgba[di + 1] = row[si + 1]
      rgba[di + 2] = row[si + 2]
      rgba[di + 3] = bpp === 4 ? row[si + 3] : 255
    }
    prev = row
  }
  return { width, height, data: rgba }
}

function portrait(id) {
  const png = decodePNG(readFileSync(join(root, 'data/avatars', `${id}.png`)))
  assert.equal(png.width, 256)
  assert.equal(png.height, 256)
  return png
}

function idleFrame0(id) {
  const png = decodePNG(readFileSync(join(root, 'data/avatars', id, 'idle.png')))
  const data = new Uint8ClampedArray(256 * 256 * 4)
  for (let y = 0; y < 256; y += 1) {
    const src = y * png.width * 4
    data.set(png.data.subarray(src, src + 256 * 4), y * 256 * 4)
  }
  return data
}

const SAMPLE = [
  'cool-ramen',
  'cool-coconut',
  'cool-sword',
  'cool-asparagoose',
  'xmas-tree',
  'pencil-being',
  'chad',
  'bloody',
  'awesome-lemon',
  'circle-boi',
  'lup-lup-voxel',
  'watermelon',
  'aesthetica',
  'fungus',
  'chill-palm',
  'eye-mouth-eye',
]

test('eyewear anchors stay on the face and scale with face width', () => {
  const widths = []
  for (const id of SAMPLE) {
    const data = idleFrame0(id)
    const anchor = eyewearAnchorFromImageData(data, 256, 256)
    assert.ok(anchor, id)
    assert.ok(anchor.face_w >= 8, `${id} face ${anchor.face_w}`)
    assert.ok(anchor.eye_cy > 20 && anchor.eye_cy < 180, `${id} eye y ${anchor.eye_cy}`)
    const glassesW = parseFloat(anchor.glasses.width) / 100 * 256
    assert.ok(glassesW >= 12, `${id} glasses ${glassesW}`)
    assert.ok(glassesW <= anchor.face_w * 1.15 + 1, `${id} glasses ${glassesW} face ${anchor.face_w}`)
    widths.push({ id, face: anchor.face_w, glasses: glassesW })
  }
  const ramen = widths.find((row) => row.id === 'cool-ramen')
  const sword = widths.find((row) => row.id === 'cool-sword')
  const fungus = widths.find((row) => row.id === 'fungus')
  assert.ok(sword.glasses < ramen.glasses, 'narrow sword glasses smaller than ramen')
  assert.ok(fungus.face < 40, `fungus face should be the body under the cap, got ${fungus.face}`)
  assert.ok(fungus.glasses < 40, `fungus glasses should not span the cap, got ${fungus.glasses}`)
  const byId = Object.fromEntries(SAMPLE.map((id) => [id, eyewearAnchorFromImageData(idleFrame0(id), 256, 256)]))
  assert.ok(byId['cool-ramen'].eye_cy < 90, 'ramen eyes stay on the bowl')
  assert.ok(byId['cool-coconut'].eye_cy > 95, 'coconut eyes sit on the dash eyes')
  assert.ok(byId.bloody.eye_cy < 90, 'bloody eyes stay on the face')
  assert.ok(byId['lup-lup-voxel'].eye_cy < 80, 'lup-lup eyes stay on the binoculars')
  assert.ok(byId['xmas-tree'].eye_cy < 90, 'xmas tree eyes stay near the top')
  assert.ok(byId['circle-boi'].eye_cy < 60, 'circle-boi eyes stay on the square head')
  assert.ok(byId['eye-mouth-eye'].eye_cy < 70, 'tv eyes stay above the mouth')
})

test('every avatar gets a glasses box no wider than its face', () => {
  const manifest = JSON.parse(readFileSync(join(root, 'data/avatars/manifest.json'), 'utf8'))
  assert.equal(manifest.characters.length, 185)
  for (const ch of manifest.characters) {
    const fit = fitFromImageData(idleFrame0(ch.id), 256, 256)
    assert.ok(fit && fit.glasses, ch.id)
    const anchor = eyewearAnchorFromImageData(idleFrame0(ch.id), 256, 256)
    const glassesW = parseFloat(fit.glasses.width) / 100 * 256
    assert.ok(glassesW <= Math.max(14, anchor.face_w * 1.15 + 1), `${ch.id} ${glassesW} vs face ${anchor.face_w}`)
    const style = pngOverlayStyle(
      { sku: 'round-glasses', slot: 'eyewear', anchor: 'eyewear', scale: 1, offset_x: 0, offset_y: 0, rotation_deg: 0 },
      ch.anchor_offsets || null,
      fit,
      fit,
    )
    const overlayW = parseFloat(style.width)
    const scale = overlayW / (32 / 256 * 100)
    assert.ok(Math.abs(scale - Math.round(scale)) < 1e-6, `${ch.id} non-integer scale ${scale}`)
    assert.ok(scale >= 1, `${ch.id} scale ${scale}`)
  }
})

test('hat overlay size is unchanged by the eyewear fit', () => {
  const fit = fitFromImageData(idleFrame0('chad'), 256, 256)
  const hat = pngOverlayStyle(
    { sku: 'ball-cap', slot: 'head', anchor: 'head', scale: 1, offset_x: 0, offset_y: 0, rotation_deg: 0 },
    null,
    fit,
    fit,
  )
  assert.ok(hat.width)
  assert.equal(hat.left, fit.head.left)
})

function silhouetteTop(data) {
  for (let y = 0; y < 256; y += 1) {
    for (let x = 0; x < 256; x += 1) {
      if (data[(y * 256 + x) * 4 + 3] > 16) return y
    }
  }
  return 0
}

function overlayScale(style) {
  return parseFloat(style.width) / (32 / 256 * 100)
}

test('cool-sword glasses sit on the upper blade, not the hilt', () => {
  const data = idleFrame0('cool-sword')
  const anchor = eyewearAnchorFromImageData(data, 256, 256)
  const top = silhouetteTop(data)
  assert.ok(anchor.eye_cy > top + 24, `sword eyes ${anchor.eye_cy} too close to the tip`)
  assert.ok(anchor.eye_cy < top + 62, `sword eyes ${anchor.eye_cy} fell toward the hilt`)
  for (const id of SAMPLE) {
    const frame = idleFrame0(id)
    const other = eyewearAnchorFromImageData(frame, 256, 256)
    const otherTop = silhouetteTop(frame)
    if (id === 'cool-sword') continue
    assert.ok(other.eye_cy > 20 && other.eye_cy < 180, `${id} eye y ${other.eye_cy}`)
    assert.ok(otherTop >= 0)
  }
})

test('hats seat on the head and keep integer scale', () => {
  const tipped = ['cool-sword', 'cool-asparagoose', 'xmas-tree', 'watermelon', 'pencil-being', 'aesthetica', 'chill-palm']
  for (const id of SAMPLE) {
    const data = idleFrame0(id)
    const fit = fitFromImageData(data, 256, 256)
    const hat = pngOverlayStyle(
      { sku: 'ball-cap', slot: 'head', anchor: 'head', scale: 1, offset_x: 0, offset_y: 0, rotation_deg: 0 },
      null,
      fit,
      fit,
    )
    const scale = overlayScale(hat)
    assert.ok(Math.abs(scale - Math.round(scale)) < 1e-6, `${id} hat scale ${scale}`)
    assert.ok(scale >= 1, `${id} hat scale ${scale}`)
    const glasses = pngOverlayStyle(
      { sku: 'round-glasses', slot: 'eyewear', anchor: 'eyewear', scale: 1, offset_x: 0, offset_y: 0, rotation_deg: 0 },
      null,
      fit,
      fit,
    )
    const hatBottom = (parseFloat(fit.head.top) + parseFloat(fit.head.height)) / 100 * 256
    const glassMid = (parseFloat(glasses.top) + parseFloat(glasses.height) / 2) / 100 * 256
    if (id !== 'chill-palm' && id !== 'fungus' && id !== 'cool-coconut') {
      assert.ok(hatBottom < glassMid + 8, `${id} hat brim ${hatBottom} covers glasses ${glassMid}`)
    }
  }
  for (const id of tipped) {
    const data = idleFrame0(id)
    const fit = fitFromImageData(data, 256, 256)
    const top = silhouetteTop(data)
    const brim = (parseFloat(fit.head.top) + parseFloat(fit.head.height)) / 100 * 256
    const hatW = parseFloat(fit.head.width) / 100 * 256
    assert.ok(brim > top + 4, `${id} hat brim ${brim} still perched on tip ${top}`)
    assert.ok(hatW >= 22, `${id} hat width ${hatW}`)
  }
  const chad = fitFromImageData(idleFrame0('chad'), 256, 256)
  const chadBrim = (parseFloat(chad.head.top) + parseFloat(chad.head.height)) / 100 * 256
  assert.ok(chadBrim > 40 && chadBrim < 80, `chad hat brim ${chadBrim}`)
})

test('portrait fallback matches idle frame anchors', () => {
  const idle = eyewearAnchorFromImageData(idleFrame0('chad'), 256, 256)
  const still = portrait('chad')
  const portraitAnchor = eyewearAnchorFromImageData(still.data, still.width, still.height)
  assert.equal(Math.round(idle.face_w), Math.round(portraitAnchor.face_w))
})
