import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { loadElfModel } from '../characters/elfModel.js'

// Compressed CC0 props. Placement is in room metres; fitSize scales the
// longest axis so each model reads beside the furniture without crowding it.
export const CC0_PROPS = [
  // Clock face points -Z in the source. Turn it toward the room camera and keep it on the nightstand.
  { id: 'alarm_clock_01', file: 'alarm_clock_01.glb', fitSize: 0.36, position: [1.68, 0.58, -2.44], rotation: [0, 2.75, 0] },
  { id: 'desk_lamp_arm_01', file: 'desk_lamp_arm_01.glb', fitSize: 0.66, position: [-1.94, 0.78, 0.84], rotation: [0, -0.4, 0] },
  { id: 'camera_01', file: 'camera_01.glb', fitSize: 0.32, position: [-2.08, 0.78, 1.92], rotation: [0, -0.55, 0] },
  // The cassette player is authored standing on its end. Leave it upright and turn the speaker toward the room.
  { id: 'cassette_player', file: 'cassette_player.glb', fitSize: 0.34, position: [-2.00, 0.78, 1.40], rotation: [0, 0.2, 0] },
  { id: 'strawberry_chocolate_cake', file: 'strawberry_chocolate_cake.glb', fitSize: 0.28, position: [1.98, 0.95, -2.24], rotation: [0, 0.3, 0] },
  { id: 'antique_ceramic_vase_01', file: 'antique_ceramic_vase_01.glb', fitSize: 0.38, position: [3.08, 0.95, -2.28], rotation: [0, 0, 0] },
  { id: 'binoculars', file: 'binoculars.glb', fitSize: 0.26, position: [3.05, 1.84, -0.68], rotation: [0, 0.4, 0] },
  { id: 'retro_tv', file: 'retro_tv.glb', fitSize: 0.62, fitAxis: 'width', position: [2.55, 0.95, -2.35], rotation: [0, 0.12, 0] },
  { id: 'boombox', file: 'boombox.glb', fitSize: 0.5, position: [3.05, 1.84, -0.18], rotation: [0, -0.85, 0] },
  { id: 'filmstrip_projector_8mm', file: 'filmstrip_projector_8mm.glb', fitSize: 0.36, position: [-1.45, 0.58, -2.55], rotation: [0, 0.55, 0] },
  { id: 'ukulele_01', file: 'ukulele_01.glb', fitSize: 0.86, position: [-1.78, 0, 0.32], rotation: [0.08, 0.55, 0.12] },
  { id: 'wooden_crate_01', file: 'wooden_crate_01.glb', fitSize: 0.62, position: [1.85, 0, 2.15], rotation: [0, 0.35, 0] },
  { id: 'potted_plant_02', file: 'potted_plant_02.glb', fitSize: 1.22, position: [2.72, 0, 1.05], rotation: [0, -0.4, 0] },
  { id: 'mid_century_lounge_chair', file: 'mid_century_lounge_chair.glb', fitSize: 1.02, position: [-0.42, 0, 2.78], rotation: [0, 0.55, 0] },
]

// Real double bed: about 1.37 m wide and 1.91 m long. The source is a little narrow,
// so width and length are fitted separately and the iron height stays as authored.
const BED_WIDTH = 1.37
const BED_LENGTH = 1.91
const BED_SPOT = [0.15, 0, -1.55]

const loader = new GLTFLoader()
loader.setMeshoptDecoder(MeshoptDecoder)

const sources = new Map()
let headphonesSource = null
let bedSource = null
let loadPromise = null

function assetUrl(file) {
  const base = import.meta.env.BASE_URL || '/app/'
  return `${base}models/cc0/${file}`
}

function tuneMaterials(root) {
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
      if (material.color) material.color.multiply(new THREE.Color('#f0e2d2'))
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

function prepareClone(source) {
  const root = source.clone(true)
  root.traverse((node) => {
    if (!node.isMesh || !node.material) return
    node.material = Array.isArray(node.material)
      ? node.material.map((material) => material.clone())
      : node.material.clone()
  })
  tuneMaterials(root)
  return root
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

function ensureSources() {
  if (loadPromise) return loadPromise
  loadPromise = Promise.all([
    ...CC0_PROPS.map(async (prop) => {
      const gltf = await loadGltf(prop.file)
      sources.set(prop.id, gltf.scene)
    }),
    loadGltf('headphones.glb').then((gltf) => {
      headphonesSource = gltf.scene
      headphonesSource.name = 'headphonesSource'
    }).catch(() => {
      headphonesSource = null
    }),
    loadGltf('old_iron_bed.glb').then((gltf) => {
      bedSource = gltf.scene
      bedSource.name = 'oldIronBedSource'
    }),
    loadElfModel(),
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
    if (node.material) node.material = node.material.clone()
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
