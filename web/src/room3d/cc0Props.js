import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'

// Compressed CC0 props. Placement is in room metres; fitHeight scales the
// loaded model so it sits with the cozy furniture around it.
export const CC0_PROPS = [
  { id: 'alarm_clock_01', file: 'alarm_clock_01.glb', fitSize: 0.24, position: [1.52, 0.58, -2.28], rotation: [0, 0.35, 0] },
  { id: 'desk_lamp_arm_01', file: 'desk_lamp_arm_01.glb', fitSize: 0.5, position: [-2.05, 0.78, 1.18], rotation: [0, 1.1, 0] },
  { id: 'camera_01', file: 'camera_01.glb', fitSize: 0.22, position: [-2.12, 0.78, 1.88], rotation: [0, -0.7, 0] },
  { id: 'strawberry_chocolate_cake', file: 'strawberry_chocolate_cake.glb', fitSize: 0.28, position: [2.28, 0.95, -2.38], rotation: [0, 0.3, 0] },
  { id: 'antique_ceramic_vase_01', file: 'antique_ceramic_vase_01.glb', fitSize: 0.26, position: [2.82, 0.95, -2.4], rotation: [0, 0, 0] },
  { id: 'binoculars', file: 'binoculars.glb', fitSize: 0.18, position: [2.58, 0.95, -2.32], rotation: [0, 0.8, 0] },
  { id: 'ukulele_01', file: 'ukulele_01.glb', fitSize: 0.58, position: [-2.2, 0, 0.22], rotation: [0.08, 0.5, 0.12] },
  { id: 'potted_plant_02', file: 'potted_plant_02.glb', fitSize: 0.9, position: [2.9, 0, 1.2], rotation: [0, -0.4, 0] },
]

const loader = new GLTFLoader()
loader.setMeshoptDecoder(MeshoptDecoder)

const sources = new Map()
let headphonesSource = null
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
        material.roughness = Math.min(0.92, Math.max(material.roughness, 0.48))
      }
      material.envMapIntensity = 0.28
      material.needsUpdate = true
    }
  })
}

function fitOnGround(root, fitSize) {
  root.updateMatrixWorld(true)
  const box = new THREE.Box3().setFromObject(root)
  const size = box.getSize(new THREE.Vector3())
  // Fit the longest side. A flat camera scaled by height alone becomes huge.
  const longest = Math.max(size.x, size.y, size.z, 0.001)
  root.scale.setScalar(fitSize / longest)
  root.updateMatrixWorld(true)
  const fitted = new THREE.Box3().setFromObject(root)
  const center = fitted.getCenter(new THREE.Vector3())
  root.position.x -= center.x
  root.position.z -= center.z
  root.position.y -= fitted.min.y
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
  return clone
}

export function loadCc0Assets(scene) {
  return ensureSources().then(() => {
    for (const prop of CC0_PROPS) {
      const source = sources.get(prop.id)
      const root = source.clone(true)
      root.traverse((node) => {
        if (!node.isMesh || !node.material) return
        node.material = Array.isArray(node.material)
          ? node.material.map((material) => material.clone())
          : node.material.clone()
      })
      tuneMaterials(root)
      fitOnGround(root, prop.fitSize)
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
