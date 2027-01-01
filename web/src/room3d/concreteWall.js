import * as THREE from 'three'

const ROOM = 7.2
const WALL_H = 3.55
// One tile covers about 2.4 m, so the faint cracks stay readable and the
// repeat across a 7.2 m wall is three tiles rather than a tight grid.
const TILE_M = 2.4

let wallMaps = null
let loadPromise = null

function textureUrl(file) {
  const base = import.meta.env.BASE_URL || '/app/'
  return `${base}textures/concrete_wall_01/${file}`
}

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const image = new globalThis.Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error(url))
    image.src = url
  })
}

function configure(texture, { color = false, repeatX = 1, repeatY = 1, anisotropy = 1 } = {}) {
  texture.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace
  texture.wrapS = THREE.RepeatWrapping
  texture.wrapT = THREE.RepeatWrapping
  texture.repeat.set(repeatX, repeatY)
  texture.anisotropy = anisotropy
  texture.needsUpdate = true
  return texture
}

function withUv2(geometry) {
  const uv = geometry.getAttribute('uv')
  geometry.setAttribute('uv2', uv.clone())
  return geometry
}

export function loadConcreteWall() {
  if (wallMaps) return Promise.resolve(wallMaps)
  if (loadPromise) return loadPromise
  loadPromise = Promise.all([
    loadImage(textureUrl('color.webp')),
    loadImage(textureUrl('normal.webp')),
    loadImage(textureUrl('rough-ao.webp')),
  ]).then(([colorImage, normalImage, packedImage]) => {
    wallMaps = {
      colorImage,
      normalImage,
      packedImage,
    }
    return wallMaps
  }).catch(() => {
    wallMaps = null
    return null
  })
  return loadPromise
}

function wallMaterial(maps, width, height, anisotropy) {
  const repeatX = width / TILE_M
  const repeatY = height / TILE_M
  const map = configure(new THREE.Texture(maps.colorImage), { color: true, repeatX, repeatY, anisotropy })
  const normalMap = configure(new THREE.Texture(maps.normalImage), { repeatX, repeatY, anisotropy })
  const packed = configure(new THREE.Texture(maps.packedImage), { repeatX, repeatY, anisotropy })
  const material = new THREE.MeshStandardMaterial({
    // Keep the texture's own pale cream. A warm white multiply lets the room
    // lights warm it without turning the plaster pink or grey.
    color: '#fff8f0',
    map,
    normalMap,
    normalScale: new THREE.Vector2(0.32, 0.32),
    roughnessMap: packed,
    roughness: 0.92,
    aoMap: packed,
    aoMapIntensity: 0.55,
    metalness: 0,
    envMapIntensity: 0.16,
  })
  material.userData.surface = 'plaster'
  return material
}

export function applyConcreteWall(scene, maps, anisotropy = 1) {
  if (!maps) return null
  const width = ROOM - 0.18
  const height = WALL_H - 0.22
  const material = wallMaterial(maps, width, height, anisotropy)

  const back = new THREE.Mesh(withUv2(new THREE.PlaneGeometry(width, height)), material)
  back.name = 'concreteWallBack'
  back.position.set(0, height / 2 + 0.12, -ROOM / 2 + 0.09)
  back.receiveShadow = true

  const left = new THREE.Mesh(withUv2(new THREE.PlaneGeometry(width, height)), material)
  left.name = 'concreteWallLeft'
  left.rotation.y = Math.PI / 2
  left.position.set(-ROOM / 2 + 0.09, height / 2 + 0.12, 0)
  left.receiveShadow = true

  scene.add(back, left)
  return { back, left }
}
