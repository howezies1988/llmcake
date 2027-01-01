import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { loadSlimeModel } from '../characters/slimeModel.js'

// Compressed CC0 props. Placement is in room metres; fitSize scales the
// longest axis so each model reads beside the furniture without crowding it.
export const CC0_PROPS = [
  // Clock face points -Z in the source. Turn it toward the room camera and keep it on the nightstand.
  { id: 'alarm_clock_01', file: 'alarm_clock_01.glb', fitSize: 0.36, position: [1.62, 0.56, -2.42], rotation: [0, 2.75, 0] },
  { id: 'desk_lamp_arm_01', file: 'desk_lamp_arm_01.glb', fitSize: 0.66, position: [-1.94, 0.74, 0.84], rotation: [0, -0.4, 0] },
  { id: 'camera_01', file: 'camera_01.glb', fitSize: 0.32, position: [-2.08, 0.74, 1.92], rotation: [0, -0.55, 0] },
  // The cassette player is authored standing on its end. Leave it upright and turn the speaker toward the room.
  { id: 'cassette_player', file: 'cassette_player.glb', fitSize: 0.34, position: [-2.00, 0.74, 1.40], rotation: [0, 0.2, 0] },
  { id: 'strawberry_chocolate_cake', file: 'strawberry_chocolate_cake.glb', fitSize: 0.28, position: [2.15, 0.92, -2.28], rotation: [0, 0.3, 0] },
  { id: 'antique_ceramic_vase_01', file: 'antique_ceramic_vase_01.glb', fitSize: 0.38, position: [2.95, 0.92, -2.32], rotation: [0, 0, 0] },
  { id: 'binoculars', file: 'binoculars.glb', fitSize: 0.26, position: [3.05, 1.84, -0.68], rotation: [0, 0.4, 0] },
  { id: 'retro_tv', file: 'retro_tv.glb', fitSize: 0.52, fitAxis: 'width', position: [2.55, 0.92, -2.38], rotation: [0, 0.12, 0] },
  { id: 'boombox', file: 'boombox.glb', fitSize: 0.5, position: [3.05, 1.84, -0.18], rotation: [0, -0.85, 0] },
  { id: 'filmstrip_projector_8mm', file: 'filmstrip_projector_8mm.glb', fitSize: 0.32, position: [-1.45, 0.56, -2.52], rotation: [0, 0.55, 0] },
  { id: 'ukulele_01', file: 'ukulele_01.glb', fitSize: 0.86, position: [-1.78, 0, 0.32], rotation: [0.08, 0.55, 0.12] },
  { id: 'potted_plant_02', file: 'potted_plant_02.glb', fitSize: 1.05, position: [-2.95, 0, 2.95], rotation: [0, -0.4, 0] },
  { id: 'mid_century_lounge_chair', file: 'mid_century_lounge_chair.glb', fitSize: 0.96, position: [-0.72, 0, 2.62], rotation: [0, 0.2, 0] },
  { id: 'wooden_crate_01', file: 'wooden_crate_01.glb', fitSize: 0.52, position: [0.95, 0, 2.45], rotation: [0, 0.2, 0] },
]

// Grab3D furniture, already authored in metres. These replace the procedural starter pieces.
export const COZY_FURNITURE = [
  { id: 'old_wardrobe', file: 'old_wardrobe.glb', replace: 'wardrobe', position: [-2.92, 0, -1.72], rotation: [0, Math.PI / 2, 0], hide: ['old-wardrobe_web'] },
  { id: 'bookshelf', file: 'bookshelf.glb', replace: 'bookshelf', position: [-2.98, 0, 0.52], rotation: [0, Math.PI / 2, 0] },
  { id: 'dresser', file: 'dresser.glb', replace: 'dresser', position: [2.55, 0, -2.42], rotation: [0, 0, 0] },
  { id: 'nightstand_left', file: 'nightstand.glb', source: 'nightstand', replace: 'nightstand-left', position: [-1.45, 0, -2.55], rotation: [0, 0, 0] },
  { id: 'nightstand_right', file: 'nightstand.glb', source: 'nightstand', replace: 'nightstand-right', position: [1.75, 0, -2.55], rotation: [0, 0, 0] },
  { id: 'desk_lamp_left', file: 'desk_lamp.glb', source: 'desk_lamp', replace: 'lamp-left', position: [-1.52, 0.56, -2.62], rotation: [0, 0.4, 0] },
  { id: 'desk_lamp_right', file: 'desk_lamp.glb', source: 'desk_lamp', replace: 'lamp-right', position: [1.88, 0.56, -2.68], rotation: [0, -0.5, 0] },
  { id: 'office_desk', file: 'office_desk.glb', replace: 'desk', position: [-2.15, 0, 1.55], rotation: [0, Math.PI / 2, 0] },
  { id: 'dining_chair', file: 'dining_chair.glb', replace: 'desk-chair', position: [-1.28, 0, 1.55], rotation: [0, -Math.PI / 2, 0] },
  { id: 'rug', file: 'rug.glb', replace: 'rug-center', position: [0.15, 0, 0.95], rotation: [0, 0.08, 0] },
  { id: 'string_lights', file: 'string_lights.glb', replace: 'string-lights', position: [0.02, 0, -3.16], rotation: [0, 0, 0], scale: [0.62, 0.92, 1] },
  { id: 'curtains', file: 'curtains.glb', position: [1.55, 0.42, -3.38], rotation: [0, 0, 0], scale: [0.92, 0.98, 1], wall: true, fabric: 'green', recolor: '#f0e0d0' },
  { id: 'wall_art', file: 'wall_art.glb', replace: 'painting-a', position: [-1.35, 1.95, -3.46], rotation: [0, 0, 0], wall: true },
  { id: 'wall_clock', file: 'wall_clock.glb', position: [-2.55, 2.15, -3.46], rotation: [0, 0, 0], wall: true },
  { id: 'wingback_chair', file: 'wingback_chair.glb', position: [2.42, 0, 1.05], rotation: [0, -1.15, 0], fabric: 'blue', recolor: '#e7b7a6' },
  { id: 'side_table', file: 'side_table.glb', position: [1.48, 0, 1.22], rotation: [0, 0.2, 0] },
  { id: 'pouf', file: 'pouf.glb', position: [1.62, 0, 2.05], rotation: [0, 0.4, 0] },
  { id: 'floor_lamp', file: 'floor_lamp.glb', position: [3.18, 0, 1.98], rotation: [0, -0.2, 0] },
  { id: 'coat_rack', file: 'coat_rack.glb', position: [-2.15, 0, -2.85], rotation: [0, 0.3, 0] },
  { id: 'blanket', file: 'blanket.glb', source: 'blanket', part: 'stack', position: [0.14, 0.5, -1.02], rotation: [0, 1.57, 0], scale: [1.7, 1.7, 1.7], wall: true, fabric: 'cloth', recolor: '#e7b3b0' },
  { id: 'cushion', file: 'cushion.glb', position: [0.12, 0.5, -2.08], rotation: [0, 0.08, 0], scale: [0.82, 0.72, 0.82], wall: true },
  { id: 'houseplant_set', file: 'houseplant_set.glb', replace: 'houseplant', position: [2.48, 0, 2.88], rotation: [0, -0.3, 0] },
]

// Real double bed: about 1.37 m wide and 1.91 m long. The source is a little narrow,
// so width and length are fitted separately and the iron height stays as authored.
const BED_WIDTH = 1.37
const BED_LENGTH = 1.91
const BED_SPOT = [0.15, 0, -1.55]

const loader = new GLTFLoader()
loader.setMeshoptDecoder(MeshoptDecoder)

const sources = new Map()
const furnitureSources = new Map()
let headphonesSource = null
let bedSource = null
let loadPromise = null

function assetUrl(file) {
  const base = import.meta.env.BASE_URL || '/app/'
  return `${base}models/cc0/${file}`
}

function tuneMaterials(root, tint = '#f0e2d2') {
  root.traverse((node) => {
    if (!node.isMesh) return
    node.castShadow = true
    node.receiveShadow = true
    const materials = Array.isArray(node.material) ? node.material : [node.material]
    for (const material of materials) {
      if (!material) continue
      if (material.map) material.map.colorSpace = THREE.SRGBColorSpace
      // Photographed scans read a bit hard in this warm room. Lift roughness
      // slightly and keep reflections close to the procedural furniture.
      if (typeof material.roughness === 'number') {
        material.roughness = Math.min(0.94, Math.max(material.roughness, 0.62))
      }
      if (material.color) material.color.multiply(new THREE.Color(tint))
      material.envMapIntensity = 0.2
      material.needsUpdate = true
    }
  })
}

function fitOnGround(root, fitSize, fitAxis = 'longest') {
  root.updateMatrixWorld(true)
  const box = new THREE.Box3().setFromObject(root)
  const size = box.getSize(new THREE.Vector3())
  // Fit the longest side. A flat camera scaled by height alone becomes huge.
  const span = fitAxis === 'width'
    ? Math.max(size.x, size.z, 0.001)
    : Math.max(size.x, size.y, size.z, 0.001)
  root.scale.setScalar(fitSize / span)
  root.updateMatrixWorld(true)
  const fitted = new THREE.Box3().setFromObject(root)
  const center = fitted.getCenter(new THREE.Vector3())
  root.position.x -= center.x
  root.position.z -= center.z
  root.position.y -= fitted.min.y
}

function prepareClone(source, tint) {
  const root = source.clone(true)
  root.traverse((node) => {
    if (!node.isMesh || !node.material) return
    node.material = Array.isArray(node.material)
      ? node.material.map((material) => material.clone())
      : node.material.clone()
    const list = Array.isArray(node.material) ? node.material : [node.material]
    for (const material of list) material.userData.shared = false
  })
  tuneMaterials(root, tint)
  return root
}

function fabricMatch(kind, r, g, b) {
  if (kind === 'blue') return b > r + 10 && b >= g - 4 && b > 36
  if (kind === 'green') return g > r + 6 && g > b + 2 && g > 36
  if (kind === 'cloth') return !(r > 90 && g > 55 && b < 70 && r > b + 20)
  return true
}

function paintFabric(material, hex, kind) {
  const map = material.map
  const image = map && map.image
  if (!image || !image.width || typeof globalThis.document === 'undefined') {
    if (material.color) material.color.set(hex)
    return
  }
  const canvas = globalThis.document.createElement('canvas')
  canvas.width = image.width
  canvas.height = image.height
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  ctx.drawImage(image, 0, 0)
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height)
  const target = new THREE.Color(hex)
  const data = pixels.data
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 8) continue
    if (!fabricMatch(kind, data[i], data[i + 1], data[i + 2])) continue
    const lum = (0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]) / 255
    const shade = 0.42 + lum * 0.7
    data[i] = Math.min(255, Math.round(target.r * shade * 255))
    data[i + 1] = Math.min(255, Math.round(target.g * shade * 255))
    data[i + 2] = Math.min(255, Math.round(target.b * shade * 255))
  }
  ctx.putImageData(pixels, 0, 0)
  const next = new THREE.CanvasTexture(canvas)
  next.colorSpace = THREE.SRGBColorSpace
  next.flipY = map.flipY
  next.wrapS = map.wrapS
  next.wrapT = map.wrapT
  next.needsUpdate = true
  material.map = next
  if (material.color) material.color.set('#ffffff')
  material.needsUpdate = true
}

function recolorRoot(root, hex, kind) {
  if (!hex) return
  root.traverse((node) => {
    if (!node.isMesh || !node.material) return
    const materials = Array.isArray(node.material) ? node.material : [node.material]
    for (const material of materials) {
      if (!material) continue
      paintFabric(material, hex, kind)
    }
  })
}

function filterBlanket(root, part) {
  if (!part) return
  root.updateMatrixWorld(true)
  const point = new THREE.Vector3()
  root.traverse((node) => {
    if (!node.isMesh || !node.geometry) return
    const source = node.geometry.index ? node.geometry.toNonIndexed() : node.geometry.clone()
    const position = source.attributes.position
    const uv = source.attributes.uv
    const normal = source.attributes.normal
    const nextPos = []
    const nextUv = []
    const nextNormal = []
    for (let i = 0; i < position.count; i += 3) {
      let cx = 0
      for (let k = 0; k < 3; k += 1) {
        point.fromBufferAttribute(position, i + k)
        node.localToWorld(point)
        cx += point.x
      }
      const stack = cx / 3 >= 0.058
      if (stack !== (part === 'stack')) continue
      for (let k = 0; k < 3; k += 1) {
        nextPos.push(position.getX(i + k), position.getY(i + k), position.getZ(i + k))
        if (uv) nextUv.push(uv.getX(i + k), uv.getY(i + k))
        if (normal) nextNormal.push(normal.getX(i + k), normal.getY(i + k), normal.getZ(i + k))
      }
    }
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(nextPos, 3))
    if (nextUv.length) geometry.setAttribute('uv', new THREE.Float32BufferAttribute(nextUv, 2))
    if (nextNormal.length) geometry.setAttribute('normal', new THREE.Float32BufferAttribute(nextNormal, 3))
    else geometry.computeVertexNormals()
    node.geometry = geometry
  })
  root.updateMatrixWorld(true)
  const box = new THREE.Box3().setFromObject(root)
  if (!Number.isFinite(box.min.x)) return
  const center = box.getCenter(new THREE.Vector3())
  root.position.x -= center.x
  root.position.z -= center.z
  root.position.y -= box.min.y
}

function hideNamed(root, names) {
  if (!names || !names.length) return
  root.traverse((node) => {
    if (names.includes(node.name)) node.visible = false
  })
}

function placeFurniture(scene, item) {
  const source = furnitureSources.get(item.source || item.id)
  if (!source) return false
  const root = prepareClone(source, item.tint)
  filterBlanket(root, item.part)
  recolorRoot(root, item.recolor, item.fabric)
  hideNamed(root, item.hide)
  if (item.scale) root.scale.set(...item.scale)
  const holder = new THREE.Group()
  holder.name = item.id
  holder.userData.cc0Prop = item.id
  holder.position.set(...item.position)
  holder.rotation.set(...item.rotation)
  holder.add(root)
  if (!item.wall) {
    holder.updateMatrixWorld(true)
    const placed = new THREE.Box3().setFromObject(holder)
    if (Number.isFinite(placed.min.y)) holder.position.y += item.position[1] - placed.min.y
  }
  if (item.replace) {
    const previous = scene.getObjectByName(item.replace)
    if (previous) scene.remove(previous)
  }
  scene.add(holder)
  return true
}

export function cloneFurniture(id) {
  const source = furnitureSources.get(id)
  if (!source) return null
  const root = prepareClone(source)
  hideNamed(root, id === 'old_wardrobe' ? ['old-wardrobe_web'] : null)
  if (id === 'curtains') recolorRoot(root, '#f0e0d0', 'green')
  if (id === 'wingback_chair') recolorRoot(root, '#e7b7a6', 'blue')
  const holder = new THREE.Group()
  holder.name = id
  holder.userData.cc0Prop = id
  holder.add(root)
  holder.updateMatrixWorld(true)
  const box = new THREE.Box3().setFromObject(holder)
  if (Number.isFinite(box.min.y)) root.position.y -= box.min.y
  return holder
}

function replaceStarterFurniture(scene) {
  for (const item of COZY_FURNITURE) placeFurniture(scene, item)
  const window = scene.getObjectByName('window')
  if (window && furnitureSources.get('curtains')) {
    for (const name of ['curtainL', 'curtainR']) {
      const curtain = window.getObjectByName(name)
      if (curtain) curtain.visible = false
    }
  }
  for (const name of ['painting-b', 'painting-c', 'plant-right']) {
    const leftover = scene.getObjectByName(name)
    if (leftover && furnitureSources.get(name === 'plant-right' ? 'houseplant_set' : 'wall_art')) {
      scene.remove(leftover)
    }
  }
}

function tintBedding(root) {
  // The atlas already paints pink stripes on the bedding. A light rose multiply
  // keeps that cloth closer to the room blanket without recoloring the iron.
  root.traverse((node) => {
    if (!node.isMesh || !node.material) return
    const materials = Array.isArray(node.material) ? node.material : [node.material]
    for (const material of materials) {
      const name = material.name || ''
      if (name.includes('web_thread') || name.includes('web_gauze')) {
        material.color.set('#f0b7c4')
        material.needsUpdate = true
      }
    }
  })
}

export function cloneIronBed() {
  if (!bedSource) return null
  const root = prepareClone(bedSource)
  tintBedding(root)
  root.updateMatrixWorld(true)
  const box = new THREE.Box3().setFromObject(root)
  const size = box.getSize(new THREE.Vector3())
  root.scale.set(BED_WIDTH / Math.max(size.x, 0.001), 1, BED_LENGTH / Math.max(size.z, 0.001))
  root.updateMatrixWorld(true)
  const fitted = new THREE.Box3().setFromObject(root)
  const center = fitted.getCenter(new THREE.Vector3())
  root.position.x -= center.x
  root.position.z -= center.z
  root.position.y -= fitted.min.y
  const holder = new THREE.Group()
  holder.name = 'bed'
  holder.userData.cc0Bed = 'old_iron_bed'
  holder.userData.cc0Prop = 'old_iron_bed'
  holder.position.set(...BED_SPOT)
  // The source headboard faces +Z. Turn it toward the back wall.
  holder.rotation.y = Math.PI
  holder.add(root)
  return holder
}

export function replaceStarterBed(scene) {
  const next = cloneIronBed()
  if (!next) return false
  const current = scene.getObjectByName('bed')
  if (current) {
    next.position.copy(current.position)
    scene.remove(current)
  }
  scene.add(next)
  return true
}

function loadGltf(file) {
  return new Promise((resolve, reject) => {
    loader.load(assetUrl(file), resolve, undefined, reject)
  })
}

// Clones share the cached geometry. A look change disposes the previous actor,
// and that must not release buffers the next clone still draws.
function markShared(root) {
  root.traverse((node) => {
    if (node.geometry) node.geometry.userData.shared = true
    const material = node.material
    if (!material) return
    const list = Array.isArray(material) ? material : [material]
    for (const item of list) {
      if (!item) continue
      item.userData.shared = true
      for (const map of [item.map, item.normalMap, item.roughnessMap, item.metalnessMap, item.aoMap, item.emissiveMap]) {
        if (map) map.userData.shared = true
      }
    }
  })
}

function ensureSources() {
  if (loadPromise) return loadPromise
  loadPromise = Promise.all([
    ...CC0_PROPS.map(async (prop) => {
      const gltf = await loadGltf(prop.file)
      markShared(gltf.scene)
      sources.set(prop.id, gltf.scene)
    }),
    loadGltf('headphones.glb').then((gltf) => {
      headphonesSource = gltf.scene
      headphonesSource.name = 'headphonesSource'
      markShared(headphonesSource)
    }).catch(() => {
      headphonesSource = null
    }),
    loadGltf('old_iron_bed.glb').then((gltf) => {
      bedSource = gltf.scene
      bedSource.name = 'oldIronBedSource'
      markShared(bedSource)
    }),
    loadSlimeModel(),
    ...[...new Set(COZY_FURNITURE.map((item) => item.source || item.id))].map(async (id) => {
      const item = COZY_FURNITURE.find((entry) => (entry.source || entry.id) === id)
      try {
        const gltf = await loadGltf(item.file)
        markShared(gltf.scene)
        furnitureSources.set(id, gltf.scene)
      } catch {
        furnitureSources.delete(id)
      }
    }),
  ])
  return loadPromise
}

export function cloneHeadphones() {
  if (!headphonesSource) return null
  const clone = headphonesSource.clone(true)
  clone.name = 'headphonesMesh'
  clone.traverse((node) => {
    if (!node.isMesh) return
    node.castShadow = false
    node.receiveShadow = true
    if (node.material) {
      node.material = node.material.clone()
      node.material.userData.shared = false
    }
  })
  tuneMaterials(clone)
  clone.traverse((node) => {
    if (node.isMesh) node.castShadow = false
  })
  // The source stands on its cups. Center it so a head fit can sit the band on the crown.
  clone.updateMatrixWorld(true)
  const box = new THREE.Box3().setFromObject(clone)
  const center = box.getCenter(new THREE.Vector3())
  clone.position.sub(center)
  return clone
}

export function loadCc0Assets(scene) {
  return ensureSources().then(() => {
    replaceStarterBed(scene)
    replaceStarterFurniture(scene)
    for (const prop of CC0_PROPS) {
      const source = sources.get(prop.id)
      const root = prepareClone(source)
      fitOnGround(root, prop.fitSize, prop.fitAxis)
      const holder = new THREE.Group()
      holder.name = prop.id
      holder.userData.cc0Prop = prop.id
      holder.position.set(...prop.position)
      holder.rotation.set(...prop.rotation)
      holder.add(root)
      holder.updateMatrixWorld(true)
      const placed = new THREE.Box3().setFromObject(holder)
      if (placed.min.y < prop.position[1] - 0.001) holder.position.y += prop.position[1] - placed.min.y
      scene.add(holder)
    }
  })
}
