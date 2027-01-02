import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import { inflateSync } from 'node:zlib'
import { pngOverlayStyle } from '../assets/gear/catalog.js'
import {
  analyzeWalkLimbs,
  handArtCounterFlip,
  handSwing,
  paintWalkFrame,
  visualHandSide,
  WALK_FRAME,
} from './walkCycle.js'

function decodePng(buf) {
  let offset = 8
  let width = 0
  let height = 0
  let colorType = 0
  const idat = []
  while (offset < buf.length) {
    const length = buf.readUInt32BE(offset)
    const type = buf.toString('ascii', offset + 4, offset + 8)
    const data = buf.subarray(offset + 8, offset + 8 + length)
    if (type === 'IHDR') {
      width = data.readUInt32BE(0)
      height = data.readUInt32BE(4)
      colorType = data[9]
    } else if (type === 'IDAT') idat.push(data)
    else if (type === 'IEND') break
    offset += 12 + length
  }
  const bpp = colorType === 6 ? 4 : 3
  const raw = inflateSync(globalThis.Buffer.concat(idat))
  const stride = width * bpp
  const rgba = new Uint8ClampedArray(width * height * 4)
  let src = 0
  let prev = globalThis.Buffer.alloc(stride)
  for (let y = 0; y < height; y += 1) {
    const filter = raw[src]
    src += 1
    const row = globalThis.Buffer.from(raw.subarray(src, src + stride))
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
        row[i] = (row[i] + (pa <= pb && pa <= pc ? left : (pb <= pc ? up : upLeft))) & 255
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

function idleFrame0(png) {
  const out = new Uint8ClampedArray(WALK_FRAME * WALK_FRAME * 4)
  for (let y = 0; y < WALK_FRAME; y += 1) {
    for (let x = 0; x < WALK_FRAME; x += 1) {
      const si = (y * png.width + x) * 4
      const di = (y * WALK_FRAME + x) * 4
      out[di] = png.data[si]
      out[di + 1] = png.data[si + 1]
      out[di + 2] = png.data[si + 2]
      out[di + 3] = png.data[si + 3]
    }
  }
  return out
}

const avatarRoot = join(dirname(fileURLToPath(import.meta.url)), '../../../data/avatars')

function avatarIds() {
  return readdirSync(avatarRoot).filter((id) => {
    try {
      readFileSync(join(avatarRoot, id, 'idle.png'))
      return true
    } catch {
      return false
    }
  }).sort()
}

describe('hand anchors under flip', () => {
  it('mirrors each hand anchor to the other side when the body turns', () => {
    assert.equal(visualHandSide(78, 1), 78)
    assert.equal(visualHandSide(78, -1), 22)
    assert.equal(visualHandSide(22, 1), 22)
    assert.equal(visualHandSide(22, -1), 78)
    assert.equal(handArtCounterFlip(-1), 1)
    assert.equal(handArtCounterFlip(1), 1)
  })

  it('swings each hand in the sprite local direction', () => {
    const swing = handSwing(0, 1)
    const turned = handSwing(0, -1)
    assert.ok(swing.right.x > 0)
    assert.ok(swing.left.x < 0)
    assert.deepEqual(turned, swing)
  })

  it('does not counter-flip held-item art a second time when facing left', () => {
    const coffee = { sku: 'coffee-boba', slot: 'hand', anchor: 'hand' }
    const cake = { sku: 'strawberry-cake', slot: 'hand', anchor: 'hand_left' }
    for (const face of [1, -1]) {
      const right = pngOverlayStyle(coffee, null, null, null, face)
      const left = pngOverlayStyle(cake, null, null, null, face)
      assert.equal(String(right.transform || '').includes('scaleX(-1)'), false)
      assert.equal(String(left.transform || '').split('scaleX(-1)').length - 1, 1)
    }
  })

  it('mirrors static portrait overlays together with the body when facing left', () => {
    const root = dirname(fileURLToPath(import.meta.url))
    const css = readFileSync(join(root, '../styles.css'), 'utf8')
    const siteCss = readFileSync(join(root, '../../../site/src/index.css'), 'utf8')
    const vueAvatar = readFileSync(join(root, '../components/AgentAvatar.vue'), 'utf8')
    const reactAvatar = readFileSync(join(root, '../../../site/src/components/AgentAvatar.tsx'), 'utf8')
    const webCatalog = readFileSync(join(root, '../assets/gear/catalog.js'), 'utf8')
    const siteCatalog = readFileSync(join(root, '../../../site/src/assets/gear/catalog.ts'), 'utf8')
    for (const sheet of [css, siteCss]) {
      assert.match(sheet, /\.agent-avatar-ground \{\s*transform: translateY\(var\(--ground-shift, 0%\)\) scaleX\(var\(--walk-face, 1\)\);/)
      assert.match(sheet, /\.agent-avatar \.gear-layer-hands,\s*\.agent-avatar-sprite \.gear-layer-hands \{\s*transform: none;/)
    }
    assert.match(vueAvatar, /isStaticMode[\s\S]*portraitSrc\(props\.character, props\.cacheKey\)/)
    assert.match(vueAvatar, /class="gear-layer gear-layer-hands"/)
    assert.match(vueAvatar, /class="agent-avatar agent-avatar-sprite"/)
    assert.match(reactAvatar, /isStaticSite[\s\S]*portraitSrc\(character, cacheKey\)/)
    assert.match(reactAvatar, /className="gear-layer gear-layer-hands"/)
    assert.match(reactAvatar, /className=\{`agent-avatar \$\{className\}`\}/)
    assert.equal(webCatalog.includes('withHandFacing'), false)
    assert.equal(siteCatalog.includes('withHandFacing'), false)
    const portraitItem = {
      sku: 'coffee-boba',
      slot: 'hand',
      anchor: 'hand',
      url: './static-assets/gear/hand/boba_coffee.png',
    }
    const cakeItem = {
      sku: 'strawberry-cake',
      slot: 'hand',
      anchor: 'hand_left',
      url: './static-assets/gear/hand/cake_strawberry.png',
    }
    const coffeeLeft = pngOverlayStyle(portraitItem, null, null, null, -1)
    const cakeLeft = pngOverlayStyle(cakeItem, null, null, null, -1)
    assert.equal(String(coffeeLeft.transform || '').includes('scaleX(-1)'), false)
    assert.equal(String(cakeLeft.transform || '').includes('scaleX(-1)'), true)
    assert.equal(visualHandSide(78, -1), 22)
    assert.equal(visualHandSide(22, -1), 78)
  })
})

function countOpaque(data) {
  let n = 0
  for (let i = 3; i < data.length; i += 4) if (data[i] >= 24) n += 1
  return n
}

function diffPixels(a, b) {
  let n = 0
  for (let i = 0; i < a.length; i += 4) {
    if (a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2] || a[i + 3] !== b[i + 3]) n += 1
  }
  return n
}

function bigComponents(data, w, h) {
  const seen = new Uint8Array(w * h)
  let big = 0
  const qx = new Int32Array(w * h)
  const qy = new Int32Array(w * h)
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const idx = y * w + x
      if (seen[idx] || data[idx * 4 + 3] < 24) continue
      let head = 0
      let tail = 0
      qx[tail] = x
      qy[tail] = y
      tail += 1
      seen[idx] = 1
      let size = 0
      while (head < tail) {
        const cx = qx[head]
        const cy = qy[head]
        head += 1
        size += 1
        for (let dy = -1; dy <= 1; dy += 1) {
          for (let dx = -1; dx <= 1; dx += 1) {
            if (!dx && !dy) continue
            const nx = cx + dx
            const ny = cy + dy
            if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue
            const nidx = ny * w + nx
            if (seen[nidx] || data[nidx * 4 + 3] < 24) continue
            seen[nidx] = 1
            qx[tail] = nx
            qy[tail] = ny
            tail += 1
          }
        }
      }
      if (size >= 8) big += 1
    }
  }
  return big
}

describe('automatic walk cycle coverage', () => {
  it('classifies every avatar and paints a mid-stride frame', () => {
    const ids = avatarIds()
    assert.equal(ids.length, 185)
    const counts = { limbs: 0, partial: 0, fallback: 0 }
    const partial = []
    const fallback = []
    const dest = new Uint8ClampedArray(WALK_FRAME * WALK_FRAME * 4)
    for (const id of ids) {
      const png = decodePng(readFileSync(join(avatarRoot, id, 'idle.png')))
      const frame = idleFrame0(png)
      const analysis = analyzeWalkLimbs(frame)
      counts[analysis.mode] += 1
      if (analysis.mode === 'partial') partial.push(id)
      if (analysis.mode === 'fallback') fallback.push(id)
      const srcN = countOpaque(frame)
      const srcBig = bigComponents(frame, WALK_FRAME, WALK_FRAME)
      for (const stride of [0, 1, 2, 3]) {
        paintWalkFrame(frame, analysis, stride, dest)
        const painted = countOpaque(dest)
        assert.ok(painted > 20, `${id} stride ${stride} painted too few pixels`)
        assert.ok(painted >= srcN * 0.92, `${id} stride ${stride} lost pixels ${srcN}->${painted}`)
        const paintedBig = bigComponents(dest, WALK_FRAME, WALK_FRAME)
        assert.ok(paintedBig <= srcBig, `${id} stride ${stride} split silhouette ${srcBig}->${paintedBig}`)
        if (stride === 0 || stride === 2) {
          assert.ok(diffPixels(frame, dest) >= 8, `${id} stride ${stride} has no limb motion`)
        }
      }
    }
    assert.equal(counts.limbs + counts.partial + counts.fallback, 185)
    assert.equal(counts.limbs, 184)
    assert.deepEqual(partial, ['cool-cone'])
    assert.deepEqual(fallback, [])
  })

  it('keeps hollow and solid torsos intact while stick limbs still swing', () => {
    const load = (id) => {
      const png = decodePng(readFileSync(join(avatarRoot, id, 'idle.png')))
      return idleFrame0(png)
    }
    const circle = analyzeWalkLimbs(load('circle-boi'))
    assert.equal(circle.mode, 'limbs')
    const circleBox = circle.box
    const ringY = circleBox.minY + Math.round(circleBox.h * 0.32)
    let wall = 0
    let wallBody = 0
    for (let x = circleBox.minX; x <= circleBox.maxX; x += 1) {
      const part = circle.parts[ringY * WALK_FRAME + x]
      if (!part) continue
      wall += 1
      if (part === 1) wallBody += 1
    }
    assert.ok(wall > 8, 'circle-boi ring row should have torso pixels')
    assert.equal(wallBody, wall)

    const cone = analyzeWalkLimbs(load('cool-cone'))
    assert.equal(cone.mode, 'partial')
    assert.equal(cone.hasLegs, true)
    assert.equal(cone.hasArms, false)

    const stick = analyzeWalkLimbs(load('cool-stickman'))
    assert.equal(stick.mode, 'limbs')
    assert.equal(stick.hasArms, true)
    assert.equal(stick.hasLegs, true)
  })

  it('segments the static portrait stills used by the Pages build', () => {
    const ids = readdirSync(avatarRoot).filter((id) => id.endsWith('.png')).map((id) => id.slice(0, -4)).sort()
    assert.equal(ids.length, 185)
    const counts = { limbs: 0, partial: 0, fallback: 0 }
    const fallback = []
    const dest = new Uint8ClampedArray(WALK_FRAME * WALK_FRAME * 4)
    for (const id of ids) {
      const png = decodePng(readFileSync(join(avatarRoot, `${id}.png`)))
      assert.equal(png.width, WALK_FRAME, `${id} portrait width`)
      assert.equal(png.height, WALK_FRAME, `${id} portrait height`)
      const frame = idleFrame0(png)
      const analysis = analyzeWalkLimbs(frame)
      counts[analysis.mode] += 1
      if (analysis.mode === 'fallback') fallback.push(id)
      const srcN = countOpaque(frame)
      for (const stride of [0, 2]) {
        paintWalkFrame(frame, analysis, stride, dest)
        const painted = countOpaque(dest)
        assert.ok(painted >= srcN * 0.92, `${id} portrait stride ${stride} lost pixels ${srcN}->${painted}`)
        assert.ok(diffPixels(frame, dest) >= 8, `${id} portrait stride ${stride} has no motion`)
      }
    }
    assert.equal(counts.limbs + counts.partial + counts.fallback, 185)
    assert.equal(counts.limbs, 184)
    assert.equal(counts.partial, 1)
    assert.deepEqual(fallback, [])
  })
})
