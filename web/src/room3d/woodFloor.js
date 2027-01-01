import * as THREE from 'three'

const ROOM = 7.2
// WoodFloor064 is about 30 planks across a 1024px tile. Two repeats over the
// 7.2 m room put each plank near 12 cm.
const FLOOR_REPEAT = 2

let floorMaps = null
let loadPromise = null

function textureUrl(file) {
  const base = import.meta.env.BASE_URL || '/app/'
  return `${base}textures/woodfloor064/${file}`
}

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const image = new globalThis.Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error(url))
    image.src = url
  })
}

function configure(texture, { color = false, anisotropy = 1 } = {}) {
  texture.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace
  texture.wrapS = THREE.RepeatWrapping
  texture.wrapT = THREE.RepeatWrapping
  texture.repeat.set(FLOOR_REPEAT, FLOOR_REPEAT)
  texture.anisotropy = anisotropy
  texture.needsUpdate = true
  return texture
}

function roughnessFromAlpha(image) {
  const canvas = globalThis.document.createElement('canvas')
  canvas.width = image.width
  canvas.height = image.height
  const ctx = canvas.getContext('2d')
  ctx.drawImage(image, 0, 0)
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height)
  for (let i = 0; i < pixels.data.length; i += 4) {
    const rough = pixels.data[i + 3]
    pixels.data[i] = rough
    pixels.data[i + 1] = rough
    pixels.data[i + 2] = rough
    pixels.data[i + 3] = 255
  }
  ctx.putImageData(pixels, 0, 0)
  return canvas
}

export function loadWoodFloor() {
  if (floorMaps) return Promise.resolve(floorMaps)
  if (loadPromise) return loadPromise
  loadPromise = Promise.all([
    loadImage(textureUrl('color.webp')),
    loadImage(textureUrl('normal-rough.webp')),
  ]).then(([colorImage, packedImage]) => {
    const map = configure(new THREE.Texture(colorImage), { color: true })
    const normalMap = configure(new THREE.Texture(packedImage))
    const roughnessMap = configure(new THREE.CanvasTexture(roughnessFromAlpha(packedImage)))
    floorMaps = { map, normalMap, roughnessMap }
    return floorMaps
  }).catch(() => {
    floorMaps = null
    return null
  })
  return loadPromise
}

export function applyWoodFloor(scene, maps, anisotropy = 1) {
  if (!maps) return null
  for (const texture of Object.values(maps)) {
    texture.anisotropy = anisotropy
    texture.needsUpdate = true
  }
  const material = new THREE.MeshStandardMaterial({
    // Pull the honey map slightly off orange so it sits with the cozy furniture.
    color: '#f3e6d6',
    map: maps.map,
    normalMap: maps.normalMap,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughnessMap: maps.roughnessMap,
    roughness: 0.78,
    metalness: 0.02,
    envMapIntensity: 0.24,
  })
  material.userData.surface = 'wood'
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(ROOM, ROOM), material)
  floor.name = 'woodFloor064'
  floor.rotation.x = -Math.PI / 2
  floor.position.y = 0.004
  floor.receiveShadow = true
  scene.add(floor)
  return floor
}
