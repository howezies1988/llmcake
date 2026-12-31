import * as THREE from 'three'

const textureCache = new Map()
const materialCache = new Map()

function mulberry32(seed) {
  let t = seed >>> 0
  return function next() {
    t += 0x6D2B79F5
    let r = Math.imul(t ^ (t >>> 15), 1 | t)
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r)
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296
  }
}

function canvasTexture(key, draw, size = 128, repeat = 1) {
  if (textureCache.has(key)) return textureCache.get(key)
  const canvas = globalThis.document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  draw(ctx, size)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.wrapS = THREE.RepeatWrapping
  texture.wrapT = THREE.RepeatWrapping
  texture.repeat.set(repeat, repeat)
  texture.anisotropy = 2
  textureCache.set(key, texture)
  return texture
}

function noise(ctx, size, alpha, seed) {
  const rand = mulberry32(seed)
  const image = ctx.getImageData(0, 0, size, size)
  for (let i = 0; i < image.data.length; i += 4) {
    const n = (rand() - 0.5) * 255 * alpha
    image.data[i] = Math.max(0, Math.min(255, image.data[i] + n))
    image.data[i + 1] = Math.max(0, Math.min(255, image.data[i + 1] + n))
    image.data[i + 2] = Math.max(0, Math.min(255, image.data[i + 2] + n))
  }
  ctx.putImageData(image, 0, 0)
}

export function woodTexture(color = '#c9956a') {
  return canvasTexture('wood-' + color, (ctx, size) => {
    ctx.fillStyle = color
    ctx.fillRect(0, 0, size, size)
    for (let y = 0; y < size; y += 3) {
      const wave = Math.sin(y * 0.14) * 4
      ctx.strokeStyle = y % 9 === 0 ? 'rgba(78, 42, 22, 0.16)' : 'rgba(92, 52, 28, 0.09)'
      ctx.lineWidth = y % 9 === 0 ? 1.4 : 1
      ctx.beginPath()
      ctx.moveTo(0, y)
      ctx.bezierCurveTo(size * 0.3, y + wave, size * 0.7, y - wave, size, y)
      ctx.stroke()
    }
    noise(ctx, size, 0.045, 17)
  }, 128, 2)
}

export function plasterTexture(color = '#e7a090') {
  return canvasTexture('plaster-' + color, (ctx, size) => {
    ctx.fillStyle = color
    ctx.fillRect(0, 0, size, size)
    noise(ctx, size, 0.12, 29)
  }, 64, 3)
}

export function fabricTexture(color = '#e89aaa') {
  return canvasTexture('fabric-' + color, (ctx, size) => {
    ctx.fillStyle = color
    ctx.fillRect(0, 0, size, size)
    ctx.strokeStyle = 'rgba(255,255,255,0.1)'
    ctx.lineWidth = 1
    for (let i = 0; i < size; i += 3) {
      ctx.beginPath()
      ctx.moveTo(i, 0)
      ctx.lineTo(i, size)
      ctx.stroke()
      ctx.beginPath()
      ctx.moveTo(0, i)
      ctx.lineTo(size, i)
      ctx.stroke()
    }
    noise(ctx, size, 0.06, 41)
  }, 64, 2)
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
    })
  } else {
    const profile = {
      wood: { roughness: 0.62, metalness: 0.04, map: woodTexture(color) },
      plaster: { roughness: 0.88, metalness: 0.0, map: plasterTexture(color) },
      fabric: { roughness: 0.92, metalness: 0.0, map: fabricTexture(color) },
      ceramic: { roughness: 0.34, metalness: 0.06 },
      metal: { roughness: 0.32, metalness: 0.72 },
      organic: { roughness: 0.7, metalness: 0.02 },
      snow: { roughness: 0.95, metalness: 0 },
      plain: { roughness: extras.roughness ?? 0.72, metalness: extras.metalness ?? 0.04 },
    }[kind] || { roughness: 0.72, metalness: 0.04 }

    material = new THREE.MeshStandardMaterial({
      color: (extras.map || profile.map) ? '#ffffff' : color,
      roughness: extras.roughness ?? profile.roughness,
      metalness: extras.metalness ?? profile.metalness,
      map: extras.map || profile.map || null,
      emissive: extras.emissive ?? 0x000000,
      emissiveIntensity: extras.emissiveIntensity ?? 0,
      transparent: Boolean(extras.transparent),
      opacity: extras.opacity ?? 1,
      side: extras.side ?? THREE.FrontSide,
    })
  }
  materialCache.set(key, material)
  return material
}

export function contactShadow(radius = 0.4, opacity = 0.22) {
  const canvas = globalThis.document.createElement('canvas')
  canvas.width = 64
  canvas.height = 64
  const ctx = canvas.getContext('2d')
  const gradient = ctx.createRadialGradient(32, 32, 4, 32, 32, 30)
  gradient.addColorStop(0, `rgba(40, 22, 16, ${opacity})`)
  gradient.addColorStop(1, 'rgba(40, 22, 16, 0)')
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, 64, 64)
  const texture = new THREE.CanvasTexture(canvas)
  const mesh = new THREE.Mesh(
    new THREE.CircleGeometry(radius, 20),
    new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false }),
  )
  mesh.rotation.x = -Math.PI / 2
  mesh.position.y = 0.018
  mesh.renderOrder = 1
  return mesh
}
