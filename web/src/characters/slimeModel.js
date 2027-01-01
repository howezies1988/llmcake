import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js'
import { contactShadow } from '../room3d/materials.js'

const loader = new GLTFLoader()
loader.setMeshoptDecoder(MeshoptDecoder)

const BLEND = new Set(['Air', 'Depth', 'Syrup'])
const HOP_SECONDS = 0.85
// The hop clip stays planted until about 0.12s, then the blob is airborne until about 0.48s.
const HOP_AIR_START = 0.12
const HOP_AIR_END = 0.48

let slimeSource = null
let slimeClips = []
let loadPromise = null
let loadFailed = false

function assetUrl() {
  const base = import.meta.env.BASE_URL || '/app/'
  return `${base}models/cc0/jelly_slime.glb`
}

function shadowBlob() {
  const blob = contactShadow(1.02, 0.66)
  // The CC0 rug top sits just under 0.03, so the blob has to clear that surface.
  blob.position.y = 0.046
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
    }
  })
}

export function slimeReady() {
  return Boolean(slimeSource)
}

export function slimeLoadFailed() {
  return loadFailed
}

export function loadSlimeModel() {
  if (slimeSource || loadFailed) return Promise.resolve(slimeSource)
  if (loadPromise) return loadPromise
  loadPromise = new Promise((resolve) => {
    loader.load(assetUrl(), (gltf) => {
      slimeSource = gltf.scene
      slimeSource.name = 'slimeSource'
      slimeClips = gltf.animations || []
      markShared(slimeSource)
      resolve(slimeSource)
    }, undefined, () => {
      loadFailed = true
      slimeSource = null
      slimeClips = []
      resolve(null)
    })
  })
  return loadPromise
}

export function makeSlimePlaceholder() {
  const root = new THREE.Group()
  root.name = 'pickle_001'
  root.userData.slimePending = true
  root.add(shadowBlob())
  root.userData.contact = root.children[0]
  return root
}

function tuneMaterials(root) {
  root.traverse((node) => {
    if (!node.isMesh || !node.material) return
    node.material = Array.isArray(node.material)
      ? node.material.map((material) => material.clone())
      : node.material.clone()
    const list = Array.isArray(node.material) ? node.material : [node.material]
    node.castShadow = false
    node.receiveShadow = true
    node.frustumCulled = false
    for (const material of list) {
      material.userData.shared = false
      material.vertexColors = true
      material.envMapIntensity = 0.28
      // Keep the jelly glossy, but lift roughness so the cozy room light does not blow out the blob.
      if (typeof material.roughness === 'number') {
        material.roughness = Math.min(0.46, Math.max(material.roughness, 0.22))
      }
      if (material.color) material.color.offsetHSL(0.01, 0.04, -0.02)
      const blend = BLEND.has(material.name) || material.transparent
      if (blend) {
        material.transparent = true
        material.depthWrite = false
        material.side = THREE.FrontSide
        node.renderOrder = material.name === 'Syrup' ? 3 : 2
      } else {
        material.transparent = false
        material.depthWrite = true
        node.castShadow = material.name === 'Jelly' || material.name === 'Film'
        node.renderOrder = 1
      }
      material.needsUpdate = true
    }
  })
}

function addSocket(parent, name, position) {
  const socket = new THREE.Group()
  socket.name = name
  socket.position.set(...position)
  parent.add(socket)
  return socket
}

export function cloneSlime() {
  if (!slimeSource) return null
  const model = cloneSkinned(slimeSource)
  model.name = 'slimeModel'
  tuneMaterials(model)
  const root = new THREE.Group()
  root.name = 'pickle_001'
  root.userData.slime = true
  // The source faces +Z. Turn it so the face matches the room heading used by Pickle.
  model.rotation.y = Math.PI
  const blob = shadowBlob()
  root.add(blob, model)
  root.userData.contact = blob
  plantSlime(root)

  const mixer = new THREE.AnimationMixer(model)
  const actions = {}
  for (const clip of slimeClips) {
    const action = mixer.clipAction(clip)
    action.enabled = true
    action.setLoop(clip.name === 'flinch' ? THREE.LoopOnce : THREE.LoopRepeat, Infinity)
    action.clampWhenFinished = clip.name === 'flinch'
    actions[clip.name] = action
  }
  root.userData.rig = {
    model,
    mixer,
    actions,
    current: '',
    hopTime: 0,
  }
  // Top of the blob and the front face, in the model's own metres after planting.
  addSocket(root, 'socket_head', [0, 0.94, 0])
  addSocket(root, 'socket_face', [0, 0.62, 0.58])
  playSlimeClip(root, 'idle', 0)
  mixer.update(0)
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

export function plantSlime(root) {
  const model = root.userData.rig && root.userData.rig.model
  if (!model) {
    // Planting happens once before the rig is stored.
    const body = root.getObjectByName('slimeModel')
    if (!body) return
    body.position.y = 0
    root.updateMatrixWorld(true)
    let minY = Infinity
    root.traverse((node) => {
      if (!node.isSkinnedMesh) return
      node.computeBoundingBox()
      const box = node.boundingBox.clone().applyMatrix4(node.matrixWorld)
      minY = Math.min(minY, box.min.y)
    })
    if (Number.isFinite(minY)) body.position.y -= minY
    return
  }
  model.position.y = 0
  const minY = skinnedMinY(root)
  if (Number.isFinite(minY)) model.position.y -= minY
}

function playSlimeClip(root, name, fade) {
  const rig = root.userData.rig
  if (!rig || !rig.actions[name] || rig.current === name) return
  const next = rig.actions[name]
  const previous = rig.current ? rig.actions[rig.current] : null
  next.reset()
  next.setEffectiveWeight(1)
  next.play()
  if (previous && fade > 0) previous.crossFadeTo(next, fade, false)
  else if (previous) previous.stop()
  rig.current = name
}

export function resetSlimeMotion(root) {
  const rig = root && root.userData.rig
  if (!rig) return
  rig.mixer.stopAllAction()
  rig.current = ''
  rig.hopTime = 0
  playSlimeClip(root, 'idle', 0)
  rig.mixer.setTime(0)
}

export function slimeAirborne(root) {
  const rig = root && root.userData.rig
  if (!rig || rig.current !== 'hop') return false
  const phase = rig.hopTime % HOP_SECONDS
  return phase >= HOP_AIR_START && phase <= HOP_AIR_END
}

function followSlimeSockets(root) {
  const head = root.getObjectByName('socket_head')
  const face = root.getObjectByName('socket_face')
  if (!head || !face) return
  root.updateMatrixWorld(true)
  const box = new THREE.Box3()
  let started = false
  root.traverse((node) => {
    if (!node.isSkinnedMesh) return
    node.skeleton.update()
    node.computeBoundingBox()
    const meshBox = node.boundingBox.clone().applyMatrix4(node.matrixWorld)
    if (!started) {
      box.copy(meshBox)
      started = true
    } else box.union(meshBox)
  })
  if (!started) return
  const center = root.worldToLocal(box.getCenter(new THREE.Vector3()))
  const top = root.worldToLocal(new THREE.Vector3(
    (box.min.x + box.max.x) * 0.5,
    box.max.y,
    (box.min.z + box.max.z) * 0.5,
  ))
  head.position.set(center.x, top.y - 0.04, center.z)
  const eye = root.getObjectByName('mesh_0_3')
  if (eye) {
    eye.skeleton.update()
    eye.computeBoundingBox()
    const eyeBox = eye.boundingBox.clone().applyMatrix4(eye.matrixWorld)
    const eyeCenter = root.worldToLocal(eyeBox.getCenter(new THREE.Vector3()))
    const outward = eyeCenter.clone().sub(center)
    outward.y = 0
    if (outward.lengthSq() < 1e-6) outward.set(0, 0, 1)
    outward.normalize()
    face.position.copy(eyeCenter).addScaledVector(outward, 0.05)
    face.rotation.y = Math.atan2(outward.x, outward.z)
  } else {
    face.position.set(center.x, center.y + 0.2, center.z)
  }
}

export function setSlimePose(root, anim, dt) {
  const rig = root && root.userData.rig
  if (!rig) return
  let clip = 'idle'
  if (anim === 'walk' || anim === 'wave' || anim === 'celebrate') clip = 'hop'
  else if (anim === 'flinch') clip = 'flinch'
  const fade = rig.current && rig.current !== clip ? 0.16 : 0
  playSlimeClip(root, clip, fade)
  if (clip === 'hop') {
    const action = rig.actions.hop
    action.timeScale = anim === 'celebrate' ? 1.35 : anim === 'wave' ? 1.15 : 1
    rig.hopTime += dt * action.timeScale
  }
  if (clip === 'flinch') rig.actions.flinch.timeScale = 1
  rig.mixer.update(dt)
  followSlimeSockets(root)
  // A happy hop gets a small extra squash on the model, without moving the planted root.
  if (anim === 'celebrate') {
    const squash = 1 + Math.sin(rig.hopTime * 9) * 0.04
    rig.model.scale.set(squash, 2 - squash, squash)
  } else {
    rig.model.scale.set(1, 1, 1)
  }
}
