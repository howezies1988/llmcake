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
  const half = ROOM / 2 + 0.15
  for (const x of [-half, half]) {
    for (const y of [-0.28, WALL_H + 0.2]) {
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
  sun.shadow.radius = mobile ? 2.6 : 3.4
  sun.shadow.bias = -0.00022
  sun.shadow.normalBias = 0.032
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

const FLOOR_CONTACT = [
  ['bed', 1.55, 0.42],
  ['old_wardrobe', 0.78, 0.3],
  ['wardrobe', 0.78, 0.3],
  ['bookshelf', 0.66, 0.28],
  ['dresser', 0.74, 0.28],
  ['nightstand_left', 0.36, 0.28],
  ['nightstand_right', 0.36, 0.28],
  ['nightstand-left', 0.36, 0.28],
  ['nightstand-right', 0.36, 0.28],
  ['office_desk', 0.82, 0.26],
  ['desk', 0.82, 0.26],
  ['dining_chair', 0.34, 0.26],
  ['desk-chair', 0.34, 0.26],
  ['houseplant_set', 0.38, 0.26],
  ['houseplant', 0.34, 0.26],
  ['wooden_crate_01', 0.3, 0.26],
  ['potted_plant_02', 0.28, 0.24],
  ['mid_century_lounge_chair', 0.58, 0.28],
  ['wingback_chair', 0.55, 0.28],
  ['side_table', 0.32, 0.26],
  ['pouf', 0.3, 0.26],
  ['floor_lamp', 0.26, 0.24],
  ['coat_rack', 0.3, 0.24],
  ['ukulele_01', 0.24, 0.22],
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
    blob.position.y = 0.012
    object.add(blob)
  }
}
