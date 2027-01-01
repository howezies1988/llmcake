import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { VISUAL } from './visual.js'
import {
  DEFAULT_LIGHTING_PRESET,
  LIGHTING_PRESETS,
  resolveLightingPreset,
} from './lightingPresets.js'
import { normalizeMaterials } from './materialNormalize.js'
import { contactShadow } from './materials.js'

const ROOM = 7.2
const WALL_H = 3.55

function fitShadowFrustum(light) {
  light.target.updateMatrixWorld()
  light.updateMatrixWorld()
  light.shadow.updateMatrices(light)
  const camera = light.shadow.camera
  const inverse = camera.matrixWorldInverse
  const corners = []
  const half = ROOM / 2 + 0.35
  for (const x of [-half, half]) {
    for (const y of [-0.35, WALL_H + 0.55]) {
      for (const z of [-half, half]) {
        corners.push(new THREE.Vector3(x, y, z).applyMatrix4(inverse))
      }
    }
  }
  let minX = Infinity
  let maxX = -Infinity
  let minY = Infinity
  let maxY = -Infinity
  let minDepth = Infinity
  let maxDepth = -Infinity
  for (const point of corners) {
    minX = Math.min(minX, point.x)
    maxX = Math.max(maxX, point.x)
    minY = Math.min(minY, point.y)
    maxY = Math.max(maxY, point.y)
    const depth = -point.z
    minDepth = Math.min(minDepth, depth)
    maxDepth = Math.max(maxDepth, depth)
  }
  const pad = 0.18
  camera.left = minX - pad
  camera.right = maxX + pad
  camera.bottom = minY - pad
  camera.top = maxY + pad
  camera.near = Math.max(0.35, minDepth - pad)
  camera.far = maxDepth + pad
  camera.updateProjectionMatrix()
}

function buildEnvironment(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer)
  const room = new RoomEnvironment()
  const target = pmrem.fromScene(room, 0.04)
  room.dispose()
  pmrem.dispose()
  return target
}

function lampFrom(spec) {
  const light = new THREE.PointLight(spec.color, spec.intensity, spec.distance, spec.decay)
  light.position.set(...spec.position)
  light.castShadow = false
  light.name = 'practical-lamp'
  return light
}

export function configureRenderer(renderer) {
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = VISUAL.exposure
  renderer.shadowMap.enabled = true
  // r182 accepts PCFSoftShadowMap and renders it through the PCF path.
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  renderer.shadowMap.autoUpdate = false
  renderer.shadowMap.needsUpdate = true
}

export function createLightingManager({ renderer, scene, mobile = false, software = false, onDirty = null }) {
  configureRenderer(renderer)

  const hemisphere = new THREE.HemisphereLight(0xffffff, 0x444444, 0.5)
  hemisphere.name = 'lighting-hemisphere'
  const sun = new THREE.DirectionalLight(0xffffff, 1)
  sun.name = 'lighting-sun'
  sun.castShadow = true
  const map = mobile || software ? VISUAL.shadowMapMobile : VISUAL.shadowMapDesktop
  sun.shadow.mapSize.set(map, map)
  sun.shadow.radius = mobile || software ? 4.8 : 6.4
  sun.shadow.blurSamples = mobile || software ? 8 : 16
  sun.shadow.bias = -0.00016
  sun.shadow.normalBias = 0.045
  const lamps = [lampFrom(LIGHTING_PRESETS[DEFAULT_LIGHTING_PRESET].lamps[0]), lampFrom(LIGHTING_PRESETS[DEFAULT_LIGHTING_PRESET].lamps[1])]

  scene.add(hemisphere, sun, sun.target, lamps[0], lamps[1])

  const envTarget = buildEnvironment(renderer)
  scene.environment = envTarget.texture

  let presetId = DEFAULT_LIGHTING_PRESET

  function markDirty() {
    renderer.shadowMap.needsUpdate = true
    if (onDirty) onDirty()
  }

  function applyPreset(name) {
    const id = resolveLightingPreset(name)
    const preset = LIGHTING_PRESETS[id]
    presetId = id
    renderer.toneMappingExposure = preset.exposure
    scene.environmentIntensity = preset.environmentIntensity
    hemisphere.color.set(preset.hemisphere.sky)
    hemisphere.groundColor.set(preset.hemisphere.ground)
    hemisphere.intensity = preset.hemisphere.intensity
    sun.color.set(preset.sun.color)
    sun.intensity = preset.sun.intensity
    sun.position.set(...preset.sun.position)
    sun.target.position.set(...preset.sun.target)
    fitShadowFrustum(sun)
    preset.lamps.forEach((spec, index) => {
      const lamp = lamps[index]
      lamp.color.set(spec.color)
      lamp.intensity = spec.intensity
      lamp.distance = spec.distance
      lamp.decay = spec.decay
      lamp.position.set(...spec.position)
    })
    markDirty()
    return id
  }

  applyPreset(DEFAULT_LIGHTING_PRESET)

  return {
    sun,
    hemisphere,
    lamps,
    get preset() {
      return presetId
    },
    applyPreset,
    normalize: normalizeMaterials,
    markDirty,
    rendererInfo() {
      return {
        programs: renderer.info.programs ? renderer.info.programs.length : 0,
        geometries: renderer.info.memory.geometries,
        textures: renderer.info.memory.textures,
        calls: renderer.info.render.calls,
        triangles: renderer.info.render.triangles,
        lights: countLights(scene),
      }
    },
    dispose() {
      scene.remove(hemisphere, sun, sun.target, lamps[0], lamps[1])
      if (sun.shadow.map) sun.shadow.map.dispose()
      if (scene.environment === envTarget.texture) scene.environment = null
      envTarget.dispose()
    },
  }
}

function countLights(scene) {
  let count = 0
  scene.traverse((node) => {
    if (node.isLight) count += 1
  })
  return count
}

const OUTER_SHADOWLESS = [
  'wall-cap-back',
  'wall-cap-left',
  'wall-trim-back',
  'wall-trim-left',
  'roof-back',
  'roof-left',
]

function disableCast(root) {
  if (!root) return
  root.traverse((node) => {
    if (node.isMesh) node.castShadow = false
  })
}

function warmMaterial(material, hex, emissive, intensity) {
  if (!material) return
  if (material.color) material.color.set(hex)
  if (material.emissive) {
    material.emissive.set(emissive)
    material.emissiveIntensity = intensity
  }
  material.roughness = Math.max(material.roughness ?? 0.8, 0.82)
  material.needsUpdate = true
}

function addWallShade(scene, width, height, position, rotationY, strength) {
  const canvas = globalThis.document.createElement('canvas')
  canvas.width = 64
  canvas.height = 64
  const ctx = canvas.getContext('2d')
  const gradient = ctx.createLinearGradient(0, 0, width > height ? 64 : 0, width > height ? 0 : 64)
  gradient.addColorStop(0, `rgba(48, 28, 20, ${strength})`)
  gradient.addColorStop(1, 'rgba(48, 28, 20, 0)')
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, 64, 64)
  const texture = new THREE.CanvasTexture(canvas)
  texture.minFilter = THREE.LinearFilter
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(width, height),
    new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false }),
  )
  mesh.position.set(...position)
  mesh.rotation.y = rotationY
  mesh.renderOrder = 1
  mesh.userData.cornerDarkening = true
  mesh.castShadow = false
  mesh.receiveShadow = false
  scene.add(mesh)
  return mesh
}

export function prepareRoomLighting(scene) {
  for (const name of OUTER_SHADOWLESS) disableCast(scene.getObjectByName(name))
  // The window is a prop on a solid wall, not an opening. A key light outside
  // that wall makes the wall box cast its own silhouette across the interior face.
  for (const name of ['wall-back', 'wall-left']) disableCast(scene.getObjectByName(name))

  for (const name of ['wall-cap-back', 'wall-cap-left']) {
    const cap = scene.getObjectByName(name)
    if (!cap || !cap.material) continue
    if (!cap.userData.capTuned) {
      cap.material = cap.material.clone()
      cap.userData.capTuned = true
    }
    cap.material.color.set('#d8c0a6')
    cap.material.roughness = 0.9
    cap.material.metalness = 0
    cap.material.userData.surface = 'plaster'
    cap.material.needsUpdate = true
    cap.castShadow = false
    cap.receiveShadow = true
  }

  const curtains = scene.getObjectByName('curtains')
  if (curtains) {
    disableCast(curtains)
    curtains.traverse((node) => {
      if (!node.isMesh || !node.material) return
      const list = Array.isArray(node.material) ? node.material : [node.material]
      for (const material of list) warmMaterial(material, '#f0c9a4', '#d08958', 0.16)
    })
  }

  for (const name of ['curtainL', 'curtainR']) {
    const curtain = scene.getObjectByName(name)
    if (!curtain) continue
    disableCast(curtain)
    curtain.traverse((node) => {
      if (!node.isMesh || !node.material) return
      const list = Array.isArray(node.material) ? node.material : [node.material]
      for (const material of list) warmMaterial(material, '#f0c4b0', '#d08958', 0.12)
    })
  }

  const window = scene.getObjectByName('window')
  if (window) {
    window.traverse((node) => {
      if (!node.isMesh || !node.material || !node.material.isMeshBasicMaterial) return
      const hex = node.material.color.getHexString()
      if (hex === '5d86a8' || hex === '9ec8ea' || hex === 'a9d4f2') node.material.color.set('#a9d4f2')
    })
    if (!window.getObjectByName('window-backlight')) {
      const glow = new THREE.Mesh(
        new THREE.PlaneGeometry(1.4, 1.14),
        new THREE.MeshBasicMaterial({ color: '#c5e4f8' }),
      )
      glow.name = 'window-backlight'
      // Behind the painted sky, still inside the frame, so the glass stays cool
      // without covering the hills.
      glow.position.set(0, 0.02, 0.052)
      glow.castShadow = false
      glow.receiveShadow = false
      window.add(glow)
    }
  }

  const leftWall = scene.getObjectByName('concreteWallLeft')
  if (leftWall && leftWall.material && !leftWall.userData.wallTuned) {
    leftWall.material = leftWall.material.clone()
    leftWall.material.color.multiplyScalar(0.86)
    leftWall.material.needsUpdate = true
    leftWall.userData.wallTuned = true
  }

  if (!scene.getObjectByName('corner-shade-back')) {
    const back = addWallShade(scene, 1.9, 2.6, [-2.45, 1.4, -ROOM / 2 + 0.11], 0, 0.42)
    back.name = 'corner-shade-back'
    const left = addWallShade(scene, 1.9, 2.6, [-ROOM / 2 + 0.11, 1.4, -2.45], Math.PI / 2, 0.38)
    left.name = 'corner-shade-left'
    const wardrobe = addWallShade(scene, 1.25, 2.2, [-ROOM / 2 + 0.11, 1.2, -1.7], Math.PI / 2, 0.28)
    wardrobe.name = 'wardrobe-shade'
    const shelf = addWallShade(scene, 1.15, 2.0, [-ROOM / 2 + 0.11, 1.1, 0.52], Math.PI / 2, 0.26)
    shelf.name = 'shelf-shade'
  }
}

const FLOOR_CONTACT = [
  ['bed', 1.75, 0.62],
  ['old_wardrobe', 0.94, 0.56],
  ['wardrobe', 0.94, 0.56],
  ['bookshelf', 0.82, 0.54],
  ['dresser', 0.74, 0.34],
  ['nightstand_left', 0.4, 0.42],
  ['nightstand_right', 0.4, 0.42],
  ['nightstand-left', 0.4, 0.42],
  ['nightstand-right', 0.4, 0.42],
  ['office_desk', 1.0, 0.56],
  ['desk', 1.0, 0.56],
  ['dining_chair', 0.34, 0.3],
  ['desk-chair', 0.34, 0.3],
  ['houseplant_set', 0.38, 0.3],
  ['houseplant', 0.34, 0.3],
  ['wooden_crate_01', 0.3, 0.3],
  ['potted_plant_02', 0.28, 0.28],
  ['wingback_chair', 0.55, 0.32],
  ['side_table', 0.4, 0.46],
  ['pouf', 0.3, 0.3],
  ['floor_lamp', 0.28, 0.3],
  ['coat_rack', 0.3, 0.28],
  ['rug', 1.05, 0.08],
  ['rug-center', 1.05, 0.08],
]

export function boostPracticals(scene) {
  scene.traverse((node) => {
    if (!node.isMesh || !node.material) return
    const list = Array.isArray(node.material) ? node.material : [node.material]
    for (const material of list) {
      if (!material || !material.emissive) continue
      const glow = material.emissive.r + material.emissive.g + material.emissive.b
      if (glow < 0.2) continue
      material.emissiveIntensity = Math.max(material.emissiveIntensity ?? 1, 1.25)
      material.needsUpdate = true
    }
  })
}

export function groundFurniture(scene) {
  for (const [name, radius, opacity] of FLOOR_CONTACT) {
    const object = scene.getObjectByName(name)
    if (!object) continue
    let hasContact = false
    object.traverse((node) => {
      if (node.userData && node.userData.contact) hasContact = true
    })
    if (hasContact) {
      object.traverse((node) => {
        if (node.userData && node.userData.contact && node.material) {
          node.material.opacity = Math.max(node.material.opacity ?? 0, opacity)
        }
      })
      continue
    }
    const blob = contactShadow(radius, opacity)
    blob.position.y = 0.03
    object.add(blob)
  }
}
