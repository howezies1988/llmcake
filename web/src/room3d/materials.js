import * as THREE from 'three'
import { VISUAL } from './visual.js'

const textureCache = new Map()
const materialCache = new Map()
const ownedTextures = new Set()

export const ENV_INTENSITY = 0.34

export function mulberry32(seed) {
  let t = seed >>> 0
  return function next() {
    t += 0x6D2B79F5
    let r = Math.imul(t ^ (t >>> 15), 1 | t)
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r)
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296
  }
}

function makeCanvas(size) {
  const canvas = globalThis.document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  return canvas
}

function canvasTexture(canvas, { color = false, repeat = 1, aniso = false } = {}) {
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace
  texture.wrapS = THREE.RepeatWrapping
  texture.wrapT = THREE.RepeatWrapping
  texture.repeat.set(repeat, repeat)
  texture.anisotropy = 2
  texture.userData.aniso = aniso
  texture.needsUpdate = true
  ownedTextures.add(texture)
  return texture
}

function hash2(x, y, seed) {
  const n = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453
  return n - Math.floor(n)
}

function valueNoise(x, y, seed) {
  const x0 = Math.floor(x)
  const y0 = Math.floor(y)
  const fx = x - x0
  const fy = y - y0
  const sx = fx * fx * (3 - 2 * fx)
  const sy = fy * fy * (3 - 2 * fy)
  const a = hash2(x0, y0, seed)
  const b = hash2(x0 + 1, y0, seed)
  const c = hash2(x0, y0 + 1, seed)
  const d = hash2(x0 + 1, y0 + 1, seed)
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy
}

function fillNoise(ctx, size, alpha, seed, freq = 0.18) {
  const image = ctx.getImageData(0, 0, size, size)
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const n = (valueNoise(x * freq, y * freq, seed) - 0.5) * 255 * alpha
      const i = (y * size + x) * 4
      image.data[i] = Math.max(0, Math.min(255, image.data[i] + n))
      image.data[i + 1] = Math.max(0, Math.min(255, image.data[i + 1] + n))
      image.data[i + 2] = Math.max(0, Math.min(255, image.data[i + 2] + n))
    }
  }
  ctx.putImageData(image, 0, 0)
}

function heightToNormal(height, size, strength) {
  const canvas = makeCanvas(size)
  const ctx = canvas.getContext('2d')
  const image = ctx.createImageData(size, size)
  const at = (x, y) => height[((y + size) % size) * size + ((x + size) % size)]
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * strength
      const dy = (at(x, y + 1) - at(x, y - 1)) * strength
      const inv = 1 / Math.hypot(dx, dy, 1)
      const i = (y * size + x) * 4
      image.data[i] = Math.round((-dx * inv * 0.5 + 0.5) * 255)
      image.data[i + 1] = Math.round((-dy * inv * 0.5 + 0.5) * 255)
      image.data[i + 2] = Math.round((inv * 0.5 + 0.5) * 255)
      image.data[i + 3] = 255
    }
  }
  ctx.putImageData(image, 0, 0)
  return canvas
}

function grayCanvas(size, paint) {
  const canvas = makeCanvas(size)
  const ctx = canvas.getContext('2d')
  const image = ctx.createImageData(size, size)
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const v = Math.max(0, Math.min(255, Math.round(paint(x, y) * 255)))
      const i = (y * size + x) * 4
      image.data[i] = v
      image.data[i + 1] = v
      image.data[i + 2] = v
      image.data[i + 3] = 255
    }
  }
  ctx.putImageData(image, 0, 0)
  return canvas
}

function cachedMaps(key, build) {
  if (textureCache.has(key)) return textureCache.get(key)
  const maps = build()
  textureCache.set(key, maps)
  return maps
}

function shadeHex(hex, delta) {
  const n = hex.replace('#', '')
  const rgb = [0, 2, 4].map((i) => Math.max(0, Math.min(255, parseInt(n.slice(i, i + 2), 16) + delta)))
  return `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`
}

export function woodMaps(color = '#c9956a', { floor = false } = {}) {
  const key = `wood-${color}-${floor ? 'floor' : 'prop'}`
  return cachedMaps(key, () => {
    const size = floor ? 256 : 128
    const colorCanvas = makeCanvas(size)
    const ctx = colorCanvas.getContext('2d')
    const rand = mulberry32(floor ? 91 : 17)
    ctx.fillStyle = color
    ctx.fillRect(0, 0, size, size)
    const planks = floor ? 8 : 1
    const plankH = size / planks
    const height = new Float32Array(size * size)
    for (let p = 0; p < planks; p += 1) {
      const hue = Math.round((rand() - 0.5) * (floor ? 28 : 10))
      ctx.fillStyle = shadeHex(color, hue)
      ctx.fillRect(0, p * plankH, size, plankH)
      if (floor) {
        ctx.fillStyle = 'rgba(62, 32, 16, 0.38)'
        ctx.fillRect(0, p * plankH, size, 2)
        ctx.fillStyle = 'rgba(255, 230, 200, 0.08)'
        ctx.fillRect(0, p * plankH + 2, size, 1)
      }
    }
    for (let y = 0; y < size; y += 2) {
      const wave = Math.sin(y * 0.11 + rand() * 0.2) * 3
      ctx.strokeStyle = y % 8 === 0 ? 'rgba(78, 42, 22, 0.18)' : 'rgba(92, 52, 28, 0.08)'
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.moveTo(0, y)
      ctx.bezierCurveTo(size * 0.3, y + wave, size * 0.7, y - wave, size, y)
      ctx.stroke()
    }
    fillNoise(ctx, size, 0.05, floor ? 23 : 17)
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        const seam = floor ? Math.min(1, (y % plankH) / 3) : 1
        const grain = valueNoise(x * 0.08, y * 0.35, 5)
        height[y * size + x] = 0.45 + grain * 0.25 * seam - (1 - seam) * 0.35
      }
    }
    const rough = grayCanvas(size, (x, y) => {
      const seam = floor && (y % plankH) < 2 ? 0.18 : 0
      return 0.52 + valueNoise(x * 0.07, y * 0.2, 8) * 0.22 + seam
    })
    const bump = grayCanvas(size, (x, y) => height[y * size + x])
    const normal = heightToNormal(height, size, floor ? 2.4 : 1.6)
    const repeat = floor ? 1 : 2
    return {
      map: canvasTexture(colorCanvas, { color: true, repeat, aniso: floor }),
      roughnessMap: canvasTexture(rough, { repeat, aniso: floor }),
      bumpMap: canvasTexture(bump, { repeat, aniso: floor }),
      normalMap: canvasTexture(normal, { repeat, aniso: floor }),
    }
  })
}

export function plasterMaps(color = '#e7a090') {
  return cachedMaps('plaster-' + color, () => {
    const size = 128
    const colorCanvas = makeCanvas(size)
    const ctx = colorCanvas.getContext('2d')
    ctx.fillStyle = color
    ctx.fillRect(0, 0, size, size)
    fillNoise(ctx, size, VISUAL.plasterContrast, 29, VISUAL.plasterFillFreq)
    const height = new Float32Array(size * size)
    const freq = VISUAL.plasterNoiseFreq
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        height[y * size + x] = valueNoise(x * freq, y * freq, 29)
      }
    }
    const rough = grayCanvas(size, (x, y) => (
      VISUAL.plasterRoughMin + valueNoise(x * freq, y * freq, 31) * VISUAL.plasterRoughSpan
    ))
    return {
      map: canvasTexture(colorCanvas, { color: true, repeat: 2 }),
      roughnessMap: canvasTexture(rough, { repeat: 2 }),
      bumpMap: canvasTexture(grayCanvas(size, (x, y) => height[y * size + x]), { repeat: 2 }),
      normalMap: canvasTexture(heightToNormal(height, size, 0.55), { repeat: 2 }),
    }
  })
}

export function fabricMaps(color = '#e89aaa') {
  return cachedMaps('fabric-' + color, () => {
    const size = 128
    const colorCanvas = makeCanvas(size)
    const ctx = colorCanvas.getContext('2d')
    ctx.fillStyle = color
    ctx.fillRect(0, 0, size, size)
    const height = new Float32Array(size * size)
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        const weave = ((x % 4 < 2) ^ (y % 4 < 2)) ? 0.72 : 0.38
        height[y * size + x] = weave
        const shade = weave > 0.5 ? 14 : -10
        ctx.fillStyle = shadeHex(color, shade)
        ctx.fillRect(x, y, 1, 1)
      }
    }
    fillNoise(ctx, size, 0.04, 41)
    const rough = grayCanvas(size, (x, y) => 0.78 + (1 - height[y * size + x]) * 0.16)
    return {
      map: canvasTexture(colorCanvas, { color: true, repeat: 3, aniso: true }),
      roughnessMap: canvasTexture(rough, { repeat: 3, aniso: true }),
      bumpMap: canvasTexture(grayCanvas(size, (x, y) => height[y * size + x]), { repeat: 3, aniso: true }),
      normalMap: canvasTexture(heightToNormal(height, size, 1.8), { repeat: 3, aniso: true }),
    }
  })
}

export function woodTexture(color = '#c9956a') {
  return woodMaps(color).map
}

export function plasterTexture(color = '#e7a090') {
  return plasterMaps(color).map
}

export function fabricTexture(color = '#e89aaa') {
  return fabricMaps(color).map
}

function applyMaps(material, maps, extras) {
  if (!maps) return
  material.map = extras.map || maps.map
  material.roughnessMap = maps.roughnessMap
  material.bumpMap = maps.bumpMap
  material.bumpScale = extras.bumpScale ?? 0.035
  material.normalMap = maps.normalMap
  material.normalScale = new THREE.Vector2(extras.normalScale ?? 0.45, extras.normalScale ?? 0.45)
}

export function makeMaterial(color, extras = {}) {
  const kind = extras.kind || 'plain'
  const key = kind + color + JSON.stringify(extras)
  if (materialCache.has(key)) return materialCache.get(key)

  let material
  if (kind === 'glass') {
    material = new THREE.MeshStandardMaterial({
      color: extras.color || '#d7eef6',
      roughness: extras.roughness ?? 0.08,
      metalness: 0.04,
      transparent: true,
      opacity: extras.opacity ?? 0.16,
      side: THREE.DoubleSide,
      depthWrite: false,
      envMapIntensity: extras.envMapIntensity ?? 0.55,
    })
  } else if (kind === 'fabric') {
    const maps = fabricMaps(color)
    material = new THREE.MeshPhysicalMaterial({
      color: '#ffffff',
      roughness: extras.roughness ?? 0.9,
      metalness: 0,
      sheen: extras.sheen ?? 0.42,
      sheenRoughness: 0.72,
      sheenColor: new THREE.Color('#fff4ea'),
      envMapIntensity: extras.envMapIntensity ?? ENV_INTENSITY,
    })
    applyMaps(material, maps, { ...extras, bumpScale: 0.028, normalScale: 0.55 })
  } else {
    // Build maps only for the requested kind. A plain lookup table would still
    // evaluate woodMaps and plasterMaps for every new color.
    let profile
    if (kind === 'wood') {
      profile = { roughness: 0.72, metalness: 0.04, maps: woodMaps(color, { floor: Boolean(extras.floor) }) }
    } else if (kind === 'plaster') {
      profile = { roughness: VISUAL.plasterRoughness, metalness: 0.0, maps: plasterMaps(color) }
    } else if (kind === 'ceramic') {
      profile = { roughness: 0.34, metalness: 0.06 }
    } else if (kind === 'metal') {
      profile = { roughness: 0.28, metalness: 0.78 }
    } else if (kind === 'organic') {
      profile = { roughness: 0.7, metalness: 0.02 }
    } else if (kind === 'snow') {
      profile = { roughness: 0.95, metalness: 0 }
    } else {
      profile = { roughness: extras.roughness ?? 0.72, metalness: extras.metalness ?? 0.04 }
    }

    material = new THREE.MeshStandardMaterial({
      color: (extras.map || profile.maps) ? '#ffffff' : color,
      roughness: extras.roughness ?? profile.roughness,
      metalness: extras.metalness ?? profile.metalness,
      map: extras.map || null,
      emissive: extras.emissive ?? 0x000000,
      emissiveIntensity: extras.emissiveIntensity ?? 0,
      transparent: Boolean(extras.transparent),
      opacity: extras.opacity ?? 1,
      side: extras.side ?? THREE.FrontSide,
      envMapIntensity: extras.envMapIntensity ?? ENV_INTENSITY,
    })
    if (profile.maps) {
      applyMaps(material, profile.maps, {
        ...extras,
        bumpScale: kind === 'plaster' ? VISUAL.plasterBumpScale : 0.03,
        normalScale: kind === 'plaster' ? VISUAL.plasterNormalScale : 0.5,
      })
    }
  }
  material.userData.surface = kind === 'plain' ? 'plain' : kind
  materialCache.set(key, material)
  return material
}

export function setTextureAnisotropy(renderer) {
  const max = renderer.capabilities.getMaxAnisotropy()
  for (const maps of textureCache.values()) {
    for (const texture of Object.values(maps)) {
      if (texture && texture.userData && texture.userData.aniso) {
        texture.anisotropy = max
        texture.needsUpdate = true
      }
    }
  }
}

export function applyEnvIntensity(root, intensity = ENV_INTENSITY) {
  root.traverse((node) => {
    const material = node.material
    if (!material) return
    const list = Array.isArray(material) ? material : [material]
    for (const item of list) {
      if (item && 'envMapIntensity' in item && item.envMapIntensity < 0.5) {
        item.envMapIntensity = intensity
      }
    }
  })
}

let contactTexture = null

function contactTextureMap() {
  if (contactTexture) return contactTexture
  const canvas = makeCanvas(256)
  const ctx = canvas.getContext('2d')
  const gradient = ctx.createRadialGradient(128, 128, 18, 128, 128, 124)
  gradient.addColorStop(0, 'rgba(28, 14, 10, 1)')
  gradient.addColorStop(0.62, 'rgba(28, 14, 10, 0.72)')
  gradient.addColorStop(0.86, 'rgba(28, 14, 10, 0.22)')
  gradient.addColorStop(1, 'rgba(28, 14, 10, 0)')
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, 256, 256)
  contactTexture = new THREE.CanvasTexture(canvas)
  contactTexture.minFilter = THREE.LinearFilter
  contactTexture.magFilter = THREE.LinearFilter
  ownedTextures.add(contactTexture)
  return contactTexture
}

export function contactShadow(radius = 0.4, opacity = 0.16) {
  const mesh = new THREE.Mesh(
    new THREE.CircleGeometry(radius, 48),
    new THREE.MeshBasicMaterial({
      map: contactTextureMap(),
      transparent: true,
      opacity,
      depthWrite: false,
    }),
  )
  mesh.rotation.x = -Math.PI / 2
  mesh.position.y = 0.028
  mesh.renderOrder = 1
  mesh.userData.contact = true
  mesh.castShadow = false
  mesh.receiveShadow = false
  return mesh
}

export function disposeMaterialCaches() {
  for (const maps of textureCache.values()) {
    for (const texture of Object.values(maps)) texture.dispose()
  }
  textureCache.clear()
  for (const material of materialCache.values()) material.dispose()
  materialCache.clear()
  for (const texture of ownedTextures) texture.dispose()
  ownedTextures.clear()
  contactTexture = null
}
