import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js'
import { contactShadow } from '../room3d/materials.js'

const BONE_NAMES = [
  'Hips', 'LeftUpLeg', 'LeftLeg', 'LeftFoot', 'RightUpLeg', 'RightLeg', 'RightFoot',
  'Spine02', 'Spine01', 'Spine', 'LeftShoulder', 'LeftArm', 'LeftForeArm', 'LeftHand',
  'RightShoulder', 'RightArm', 'RightForeArm', 'RightHand', 'neck', 'Head', 'headfront',
]

const loader = new GLTFLoader()
loader.setMeshoptDecoder(MeshoptDecoder)

let elfSource = null
let loadPromise = null
let loadFailed = false

function assetUrl() {
  const base = import.meta.env.BASE_URL || '/app/'
  return `${base}models/cc0/christmas_elf.glb`
}

function shadowBlob() {
  const blob = contactShadow(0.3, 0.12)
  blob.userData.contact = true
  return blob
}

function markShared(root) {
  root.traverse((node) => {
    if (node.geometry) node.geometry.userData.shared = true
    const material = node.material
    if (!material) return
    const list = Array.isArray(material) ? material : [material]
    for (const item of list) {
      item.userData.shared = true
      for (const map of [item.map, item.normalMap, item.roughnessMap, item.metalnessMap, item.aoMap]) {
        if (map) map.userData.shared = true
      }
    }
  })
}

function addSocket(root, boneName, socketName) {
  const bone = root.getObjectByName(boneName)
  const socket = new THREE.Group()
  socket.name = socketName
  bone.add(socket)
  root.updateMatrixWorld(true)
  const boneQuat = new THREE.Quaternion()
  const boneScale = new THREE.Vector3()
  bone.getWorldQuaternion(boneQuat)
  bone.getWorldScale(boneScale)
  // Bone space is centimetres under the armature. Keep accessory offsets in metres
  // and aligned with the character, not the bone's rest twist.
  socket.quaternion.copy(boneQuat).invert()
  socket.scale.setScalar(1 / Math.max(boneScale.x, 0.0001))
  return socket
}

function rememberRest(root) {
  const bones = []
  root.traverse((node) => {
    if (!node.isBone) return
    node.userData.restQuat = node.quaternion.clone()
    node.userData.restPos = node.position.clone()
    bones.push(node)
  })
  return bones
}

export function elfReady() {
  return Boolean(elfSource)
}

export function elfLoadFailed() {
  return loadFailed
}

export function loadElfModel() {
  if (elfSource || loadFailed) return Promise.resolve(elfSource)
  if (loadPromise) return loadPromise
  loadPromise = new Promise((resolve) => {
    loader.load(assetUrl(), (gltf) => {
      elfSource = gltf.scene
      elfSource.name = 'elfSource'
      markShared(elfSource)
      resolve(elfSource)
    }, undefined, () => {
      loadFailed = true
      elfSource = null
      resolve(null)
    })
  })
  return loadPromise
}

export function makeElfPlaceholder() {
  const root = new THREE.Group()
  root.name = 'pickle_001'
  root.userData.elfPending = true
  root.add(shadowBlob())
  root.userData.contact = root.children[0]
  return root
}

export function cloneElf() {
  if (!elfSource) return null
  const model = cloneSkinned(elfSource)
  model.name = 'elfModel'
  model.traverse((node) => {
    if (!node.isMesh) return
    node.castShadow = false
    node.receiveShadow = true
    node.frustumCulled = false
    if (node.material) {
      node.material = Array.isArray(node.material)
        ? node.material.map((material) => material.clone())
        : node.material.clone()
      const list = Array.isArray(node.material) ? node.material : [node.material]
      for (const material of list) {
        material.userData.shared = false
        if (material.map) material.map.colorSpace = THREE.SRGBColorSpace
        material.envMapIntensity = 0.35
        material.needsUpdate = true
      }
    }
  })
  const bones = rememberRest(model)
  const rig = { bones, model }
  for (const name of BONE_NAMES) rig[name] = model.getObjectByName(name)
  addSocket(model, 'Head', 'socket_head')
  addSocket(model, 'headfront', 'socket_face')
  addSocket(model, 'Spine', 'socket_chest')

  const root = new THREE.Group()
  root.name = 'pickle_001'
  root.userData.rig = rig
  root.userData.elf = true
  // The source faces +Z. Turn the model so the face matches Pickle's room heading.
  model.rotation.y = Math.PI
  const blob = shadowBlob()
  root.add(blob, model)
  root.userData.contact = blob
  plantElf(root)
  return root
}

function skinnedMinY(root) {
  let minY = Infinity
  root.updateMatrixWorld(true)
  root.traverse((node) => {
    if (!node.isSkinnedMesh) return
    node.skeleton.update()
    node.computeBoundingBox()
    const box = node.boundingBox.clone().applyMatrix4(node.matrixWorld)
    minY = Math.min(minY, box.min.y)
  })
  return minY
}

export function plantElf(root) {
  const model = root.userData.rig && root.userData.rig.model
  if (!model) return
  model.position.y = 0
  const minY = skinnedMinY(root)
  if (Number.isFinite(minY)) model.position.y -= minY
}

function resetPose(rig) {
  for (const bone of rig.bones) {
    bone.quaternion.copy(bone.userData.restQuat)
    bone.position.copy(bone.userData.restPos)
  }
}

function swingBone(bone, x = 0, y = 0, z = 0) {
  if (!bone) return
  if (x) bone.rotateX(x)
  if (y) bone.rotateY(y)
  if (z) bone.rotateZ(z)
}

// Hip, knee, shoulder, and elbow follow the same stride phase as Pickle.
// Local +X on the thighs swings a foot backward, matching Pickle's leg swing.
export function setElfPose(root, anim, t, stride) {
  const rig = root && root.userData.rig
  if (!rig || !rig.Hips) return
  resetPose(rig)
  const swing = Math.sin(stride)
  const breath = Math.sin(t * 2.15)
  if (anim === 'walk') {
    swingBone(rig.LeftUpLeg, swing * 0.46)
    swingBone(rig.RightUpLeg, -swing * 0.46)
    swingBone(rig.LeftLeg, Math.max(0, -swing) * 0.62)
    swingBone(rig.RightLeg, Math.max(0, swing) * 0.62)
    swingBone(rig.LeftArm, swing * 0.34)
    swingBone(rig.RightArm, -swing * 0.34)
    swingBone(rig.LeftForeArm, 0.16 + Math.max(0, swing) * 0.22)
    swingBone(rig.RightForeArm, 0.16 + Math.max(0, -swing) * 0.22)
    rig.Hips.position.y += Math.abs(swing) * 1.1
    swingBone(rig.Head, 0, 0, swing * 0.03)
    swingBone(rig.Spine, Math.abs(swing) * 0.03)
  } else if (anim === 'wave' || anim === 'celebrate') {
    const lift = anim === 'celebrate' ? -2.15 : -1.85
    swingBone(rig.RightArm, anim === 'celebrate' ? -0.35 : -0.15, 0, lift)
    swingBone(rig.RightForeArm, Math.sin(t * 10) * 0.35, 0, -0.35)
    if (anim === 'celebrate') {
      swingBone(rig.LeftArm, -0.35, 0, 2.15)
      swingBone(rig.LeftForeArm, 0.2, 0, 0.35)
    } else {
      swingBone(rig.LeftArm, 0.08)
    }
    rig.Hips.position.y += Math.sin(t * 3) * 0.8
    swingBone(rig.Spine, breath * 0.02)
  } else {
    swingBone(rig.LeftArm, Math.sin(t * 2) * 0.05)
    swingBone(rig.RightArm, -Math.sin(t * 2) * 0.05)
    swingBone(rig.LeftForeArm, 0.12)
    swingBone(rig.RightForeArm, 0.12)
    rig.Hips.position.y += breath * 0.7
    swingBone(rig.Spine, breath * 0.025)
    swingBone(rig.Head, 0, 0, Math.sin(t * 1.6) * 0.02)
  }
  plantElf(root)
}
