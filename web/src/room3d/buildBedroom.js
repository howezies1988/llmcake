import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { PMREMGenerator } from 'three'
import { VISUAL } from './visual.js'
import { bedroomFits, modelForItem } from './catalogMap.js'
import {
  createCharacterActor,
  floorPointFromPointer,
  restartCharacterActor,
  sendActorTo,
  setActorLook,
  updateActor,
} from '../characters/runtime.js'
import { readLook } from '../characters/persistence.js'
import {
  makeBackpack,
  makeBed,
  makeBook,
  makeBookshelf,
  makeCabinet,
  makeCake,
  makeChair,
  makeChest,
  makeDesk,
  makeDrink,
  makeDresser,
  makeFloorLamp,
  makeGlasses,
  makeHat,
  makeLamp,
  makeMirror,
  makeNightstand,
  makePainting,
  makePlant,
  makeProp,
  makeRug,
  makeSofa,
  makeStandin,
  makeStringLights,
  makeTable,
  makeWardrobe,
  makeWateringCan,
  makeWindow,
  plaster,
  roundedBox,
  wood,
} from './furniture.js'
import {
  applyEnvIntensity,
  disposeMaterialCaches,
  makeMaterial,
  mulberry32,
  setTextureAnisotropy,
} from './materials.js'
import { CC0_PROPS, cloneFurniture, cloneIronBed, loadCc0Assets } from './cc0Props.js'
import { applyWoodFloor, loadWoodFloor } from './woodFloor.js'
import { applyConcreteWall, loadConcreteWall } from './concreteWall.js'

export { VISUAL }

const ROOM = 7.2
const WALL_H = 3.55

function addFloor(scene) {
  const floor = roundedBox(ROOM + 0.35, 0.18, ROOM + 0.35, 0.045, wood('#c4845a', { floor: true }), 4)
  floor.position.y = -0.09
  floor.receiveShadow = true
  scene.add(floor)

  const base = roundedBox(ROOM + 0.55, 0.22, ROOM + 0.55, 0.07, wood('#8d5a3c'), 4)
  base.position.y = -0.22
  scene.add(base)
}

function addCornerDarkening(scene) {
  const makeStrip = (w, d, x, z, rotY) => {
    const canvas = globalThis.document.createElement('canvas')
    canvas.width = 64
    canvas.height = 64
    const ctx = canvas.getContext('2d')
    const gradient = ctx.createLinearGradient(0, 0, 0, 64)
    gradient.addColorStop(0, 'rgba(42, 24, 18, 0.16)')
    gradient.addColorStop(1, 'rgba(42, 24, 18, 0)')
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, 64, 64)
    const texture = new THREE.CanvasTexture(canvas)
    texture.minFilter = THREE.LinearFilter
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(w, d),
      new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, opacity: 0.85 }),
    )
    mesh.rotation.x = -Math.PI / 2
    mesh.rotation.z = rotY
    mesh.position.set(x, 0.02, z)
    mesh.renderOrder = 1
    mesh.userData.cornerDarkening = true
    return mesh
  }
  scene.add(makeStrip(ROOM - 0.3, 0.42, 0, -ROOM / 2 + 0.28, 0))
  scene.add(makeStrip(0.42, ROOM - 0.3, -ROOM / 2 + 0.28, 0, Math.PI / 2))
}

function addWalls(scene) {
  // Cream base under the textured interior faces, so the wall edges stay warm
  // if the concrete maps have not arrived yet.
  const wall = plaster('#f3e6d4')
  const trim = wood('#f0d2c4')
  const back = roundedBox(ROOM, WALL_H, 0.16, 0.04, wall, 5)
  back.position.set(0, WALL_H / 2, -ROOM / 2)
  const left = roundedBox(0.16, WALL_H, ROOM, 0.04, wall, 5)
  left.position.set(-ROOM / 2, WALL_H / 2, 0)
  scene.add(back, left)

  const backTrim = roundedBox(ROOM, 0.12, 0.2, 0.03, trim, 4)
  backTrim.position.set(0, 0.08, -ROOM / 2 + 0.02)
  const leftTrim = roundedBox(0.2, 0.12, ROOM, 0.03, trim, 4)
  leftTrim.position.set(-ROOM / 2 + 0.02, 0.08, 0)
  const backCap = roundedBox(ROOM + 0.04, 0.08, 0.22, 0.03, trim, 4)
  backCap.position.set(0, WALL_H + 0.02, -ROOM / 2)
  const leftCap = roundedBox(0.22, 0.08, ROOM + 0.04, 0.03, trim, 4)
  leftCap.position.set(-ROOM / 2, WALL_H + 0.02, 0)
  scene.add(backTrim, leftTrim, backCap, leftCap)

  const roofMat = makeMaterial('#eef3f8', { kind: 'snow' })
  const roofBack = roundedBox(ROOM + 0.9, 0.42, 1.45, 0.16, roofMat, 5)
  roofBack.position.set(0, WALL_H + 0.22, -ROOM / 2 + 0.18)
  roofBack.rotation.x = -0.32
  const roofLeft = roundedBox(1.45, 0.42, ROOM + 0.9, 0.16, roofMat, 5)
  roofLeft.position.set(-ROOM / 2 + 0.18, WALL_H + 0.22, 0)
  roofLeft.rotation.z = 0.32
  scene.add(roofBack, roofLeft)
}

function fitKeyShadow(light) {
  light.target.position.set(0, 0.7, 0)
  light.target.updateMatrixWorld()
  light.updateMatrixWorld()
  light.shadow.updateMatrices(light)
  const camera = light.shadow.camera
  const inverse = camera.matrixWorldInverse
  const corners = []
  for (const x of [-4.2, 4.2]) {
    for (const y of [-0.45, 4.6]) {
      for (const z of [-4.2, 4.2]) {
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
  const pad = 0.28
  camera.left = minX - pad
  camera.right = maxX + pad
  camera.bottom = minY - pad
  camera.top = maxY + pad
  camera.near = Math.max(0.4, minDepth - pad)
  camera.far = maxDepth + pad
  camera.updateProjectionMatrix()
}

function softwareRasterizer(renderer) {
  const gl = renderer.getContext()
  const info = gl && gl.getExtension && gl.getExtension('WEBGL_debug_renderer_info')
  const name = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL) || '') : ''
  return /swiftshader|llvmpipe|softpipe|software/i.test(name)
}

function addLights(scene, mobile, software) {
  scene.add(new THREE.HemisphereLight(0xd7e6f4, 0x6a4638, 0.42))
  scene.add(new THREE.AmbientLight(0xffd8c0, 0.1))

  const sun = new THREE.DirectionalLight(0xffe0bc, 1.05)
  sun.position.set(4.5, 7.5, 5.2)
  sun.castShadow = true
  // A 2048 map is fine on a GPU. SwiftShader, which Playwright uses, spends
  // seconds on each shadow rebuild at that size and starves the other tests.
  const map = mobile || software ? VISUAL.shadowMapMobile : VISUAL.shadowMapDesktop
  sun.shadow.mapSize.set(map, map)
  sun.shadow.radius = mobile ? VISUAL.shadowRadiusMobile : VISUAL.shadowRadiusDesktop
  sun.shadow.bias = VISUAL.shadowBias
  sun.shadow.normalBias = VISUAL.shadowNormalBias
  scene.add(sun)
  scene.add(sun.target)
  fitKeyShadow(sun)

  const fill = new THREE.DirectionalLight(0xc5ddf2, 0.38)
  fill.position.set(1.8, 3.4, -4.6)
  fill.castShadow = false
  scene.add(fill)

  const rim = new THREE.DirectionalLight(0xffe7d2, 0.28)
  rim.position.set(-3.6, 3.2, 2.4)
  rim.castShadow = false
  scene.add(rim)

  const lampA = new THREE.PointLight(0xffc98a, 1.05, 5.5, 2)
  lampA.position.set(1.55, 1.35, -1.55)
  lampA.castShadow = false
  const lampB = new THREE.PointLight(0xffc98a, 0.95, 5.5, 2)
  lampB.position.set(-1.55, 1.35, -1.55)
  lampB.castShadow = false
  const windowGlow = new THREE.PointLight(0xc5ddf2, 0.22, 5, 2)
  windowGlow.position.set(1.7, 2.1, -3.1)
  const stringGlow = new THREE.PointLight(0xffd7a0, 0.48, 5, 2)
  stringGlow.position.set(0.1, 2.95, -3.15)
  scene.add(lampA, lampB, windowGlow, stringGlow)
}

function makeRoomEnvironment(renderer) {
  const canvas = globalThis.document.createElement('canvas')
  canvas.width = 256
  canvas.height = 128
  const ctx = canvas.getContext('2d')
  const sky = ctx.createLinearGradient(0, 0, 0, 128)
  sky.addColorStop(0, '#f0d2b4')
  sky.addColorStop(0.42, '#e7c2a4')
  sky.addColorStop(0.72, '#8d6a58')
  sky.addColorStop(1, '#3a2a24')
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, 256, 128)
  const windowFill = ctx.createRadialGradient(188, 58, 4, 188, 58, 46)
  windowFill.addColorStop(0, 'rgba(186, 214, 236, 0.85)')
  windowFill.addColorStop(1, 'rgba(186, 214, 236, 0)')
  ctx.fillStyle = windowFill
  ctx.fillRect(0, 0, 256, 128)
  const ceiling = ctx.createRadialGradient(128, 8, 4, 128, 8, 70)
  ceiling.addColorStop(0, 'rgba(255, 214, 170, 0.7)')
  ceiling.addColorStop(1, 'rgba(255, 214, 170, 0)')
  ctx.fillStyle = ceiling
  ctx.fillRect(0, 0, 256, 128)
  const texture = new THREE.CanvasTexture(canvas)
  texture.mapping = THREE.EquirectangularReflectionMapping
  texture.colorSpace = THREE.SRGBColorSpace
  const pmrem = new PMREMGenerator(renderer)
  const env = pmrem.fromEquirectangular(texture)
  texture.dispose()
  pmrem.dispose()
  return env
}

function place(scene, object, x, y, z, rotY = 0) {
  object.position.set(x, y, z)
  object.rotation.y = rotY
  scene.add(object)
  return object
}

function starterRoom(scene) {
  const starterBed = place(scene, makeBed(), 0.15, 0, -1.55)
  starterBed.name = 'bed'
  place(scene, makeNightstand(), -1.45, 0, -2.55).name = 'nightstand-left'
  place(scene, makeNightstand(), 1.75, 0, -2.55).name = 'nightstand-right'
  place(scene, makeLamp(), -1.45, 0.58, -2.62).name = 'lamp-left'
  // The right lamp sits back so the alarm clock can read on the front of the nightstand.
  place(scene, makeLamp(), 1.75, 0.58, -2.7).name = 'lamp-right'
  place(scene, makeRug(), 0.2, 0, 0.85).name = 'rug-center'
  place(scene, makeDesk(), -2.15, 0, 1.55, Math.PI / 2).name = 'desk'
  place(scene, makeChair(), -1.25, 0, 1.55, Math.PI / 2).name = 'desk-chair'
  place(scene, makeWardrobe(), -2.85, 0, -1.7, Math.PI / 2).name = 'wardrobe'
  place(scene, makeBookshelf(), -2.85, 0, 0.55, Math.PI / 2).name = 'bookshelf'
  place(scene, makeDresser(), 2.55, 0, -2.35).name = 'dresser'
  place(scene, makeCabinet(), 3.05, 0, -0.35, -Math.PI / 2)
  place(scene, makePlant(), 2.55, 0, 2.35).name = 'plant-right'
  place(scene, makePlant(true), -2.55, 0, 2.45).name = 'houseplant'
  const window = makeWindow()
  window.name = 'window'
  window.position.set(1.55, 2.05, -ROOM / 2 + 0.12)
  scene.add(window)
  const lights = makeStringLights(4.4)
  lights.name = 'string-lights'
  lights.position.set(0.1, 3.15, -ROOM / 2 + 0.28)
  scene.add(lights)
  const artA = makePainting('#8fb7d9')
  artA.name = 'painting-a'
  artA.position.set(-1.15, 2.25, -ROOM / 2 + 0.12)
  const artB = makePainting('#e7b07a')
  artB.name = 'painting-b'
  artB.position.set(-2.15, 2.15, -ROOM / 2 + 0.12)
  const artC = makePainting('#d98aa0')
  artC.name = 'painting-c'
  artC.position.set(-ROOM / 2 + 0.12, 2.2, -1.4)
  artC.rotation.y = Math.PI / 2
  scene.add(artA, artB, artC)
  return lights
}

function extraSlots() {
  return {
    furniture: [
      [2.35, 0, 1.55, 0],
      [-0.2, 0, 2.45, 0],
      [1.35, 0, 2.35, 0],
    ],
    hats: [
      [-2.55, 2.15, -1.15, 0.4],
      [-2.55, 2.15, -0.55, -0.2],
      [2.15, 1.05, -2.35, 0.3],
    ],
    desk: [
      [-2.15, 0.78, 1.15, 0],
      [-2.15, 0.78, 1.55, 0],
      [-2.15, 0.78, 1.95, 0],
      [-1.45, 0.62, -2.55, 0],
      [1.75, 0.62, -2.55, 0],
    ],
    floor: [
      [0.9, 0, 2.15, 0],
      [-0.7, 0, 2.2, 0.4],
      [1.7, 0, 1.7, -0.3],
    ],
  }
}

function objectForModel(model, item) {
  const name = (item && (item.name || item.item_id || item.id)) || 'Item'
  if (model === 'bed') return cloneIronBed() || makeBed()
  if (model === 'wardrobe') return cloneFurniture('old_wardrobe') || makeWardrobe()
  if (model === 'dresser') return cloneFurniture('dresser') || makeDresser()
  if (model === 'nightstand') return cloneFurniture('nightstand') || makeNightstand()
  if (model === 'lamp') return cloneFurniture('desk_lamp') || makeLamp()
  if (model === 'floorLamp') return cloneFurniture('floor_lamp') || makeFloorLamp()
  if (model === 'stringLights') return cloneFurniture('string_lights') || makeStringLights(2.4)
  if (model === 'rug') return cloneFurniture('rug') || makeRug()
  if (model === 'bookshelf') return cloneFurniture('bookshelf') || makeBookshelf()
  if (model === 'plant') return cloneFurniture('houseplant_set') || makePlant()
  if (model === 'tallPlant') return cloneFurniture('houseplant_set') || makePlant(true)
  if (model === 'painting') return cloneFurniture('wall_art') || makePainting()
  if (model === 'window' || model === 'curtains') return cloneFurniture('curtains') || makeWindow()
  if (model === 'chair') return cloneFurniture('dining_chair') || makeChair()
  if (model === 'table') return makeTable()
  if (model === 'sofa') return makeSofa()
  if (model === 'mirror') return makeMirror()
  if (model === 'cabinet') return makeCabinet()
  if (model === 'chair') return makeChair()
  if (model === 'chest') return makeChest()
  if (model === 'backpack') return makeBackpack()
  if (model === 'wateringCan') return makeWateringCan()
  if (model === 'book') return makeBook()
  if (model === 'hat') return makeHat()
  if (model === 'glasses') return makeGlasses()
  if (model === 'drink') return makeDrink()
  if (model === 'cake') return makeCake()
  if (model === 'prop') return makeProp()
  return makeStandin(name)
}

function slotFor(model, slots, used) {
  const key = (model === 'hat' || model === 'glasses')
    ? 'hats'
    : (model === 'drink' || model === 'cake' || model === 'prop' || model === 'book' || model === 'glasses')
      ? 'desk'
      : (model === 'plant' || model === 'tallPlant' || model === 'standin' || model === 'backpack' || model === 'chest')
        ? 'floor'
        : 'furniture'
  const list = slots[key]
  const index = used[key] || 0
  used[key] = index + 1
  return list[index % list.length]
}

const STARTER_IDS = new Set([
  'bed', 'wardrobe', 'dresser', 'nightstand-left', 'nightstand-right', 'lamp-left', 'lamp-right',
  'string-lights', 'rug-center', 'bookshelf', 'houseplant',
])

export function placeOwnedItems(scene, items) {
  const slots = extraSlots()
  const used = {}
  const placed = []
  for (const item of items || []) {
    if (!bedroomFits(item)) continue
    const id = String(item.item_id || item.id || '')
    const mapped = modelForItem(item)
    if (STARTER_IDS.has(id)) {
      placed.push({ id, model: mapped.model, mapped: mapped.mapped, starter: true })
      continue
    }
    const object = objectForModel(mapped.model, item)
    const [x, y, z, rot] = slotFor(mapped.model, slots, used)
    place(scene, object, x, y, z, rot)
    placed.push({ id, model: mapped.model, mapped: mapped.mapped, starter: false })
  }
  return placed
}

const VIEW_DIR = {
  default: new THREE.Vector3(8.25, 5.95, 7.7).normalize(),
  side: new THREE.Vector3(7.45, 4.15, 1.7).normalize(),
}
const CLOSE_FOCUS = new THREE.Vector3(0.2, 0.75, 1.4)

function boxCorners(box) {
  const corners = []
  for (const x of [box.min.x, box.max.x]) {
    for (const y of [box.min.y, box.max.y]) {
      for (const z of [box.min.z, box.max.z]) {
        corners.push(new THREE.Vector3(x, y, z))
      }
    }
  }
  return corners
}

function belongsTo(node, root) {
  let current = node
  while (current) {
    if (current === root) return true
    current = current.parent
  }
  return false
}

function collectDioramaPoints(scene, actorRoot) {
  const points = []
  scene.updateMatrixWorld(true)
  scene.traverse((node) => {
    if (!node.isMesh) return
    if (node.userData.contact || node.userData.cornerDarkening) return
    if (actorRoot && belongsTo(node, actorRoot)) return
    const box = new THREE.Box3().setFromObject(node)
    if (!box.isEmpty()) points.push(...boxCorners(box))
  })
  return points
}

function centroid(points) {
  const center = new THREE.Vector3()
  if (!points.length) return center
  for (const point of points) center.add(point)
  return center.multiplyScalar(1 / points.length)
}

function fitDistance(fov, aspect, target, dir, right, up, points, margin) {
  const halfV = THREE.MathUtils.degToRad(fov) * 0.5
  const halfH = Math.atan(Math.tan(halfV) * aspect)
  const usableV = Math.tan(halfV) * (1 - margin)
  const usableH = Math.tan(halfH) * (1 - margin)
  let dist = 4
  for (const point of points) {
    const offset = point.clone().sub(target)
    const x = Math.abs(offset.dot(right))
    const y = Math.abs(offset.dot(up))
    const along = offset.dot(dir)
    dist = Math.max(dist, along + x / usableH, along + y / usableV, along + 0.6)
  }
  return dist
}

function ndcBounds(camera, points) {
  camera.updateMatrixWorld()
  camera.matrixWorldInverse.copy(camera.matrixWorld).invert()
  let minX = Infinity
  let maxX = -Infinity
  let minY = Infinity
  let maxY = -Infinity
  const projected = new THREE.Vector3()
  for (const point of points) {
    projected.copy(point).project(camera)
    minX = Math.min(minX, projected.x)
    maxX = Math.max(maxX, projected.x)
    minY = Math.min(minY, projected.y)
    maxY = Math.max(maxY, projected.y)
  }
  return { minX, maxX, minY, maxY }
}

function cameraFor(view, aspect, points) {
  const portrait = aspect < 1
  const fov = view === 'close' ? VISUAL.fovClose : (portrait ? VISUAL.fovPortrait : VISUAL.fov)
  const camera = new THREE.PerspectiveCamera(fov, aspect, 0.1, 80)
  if (view === 'close') {
    const target = CLOSE_FOCUS.clone()
    camera.position.set(3.4, 2.6, 4.0)
    camera.lookAt(target)
    camera.userData.target = target
    camera.userData.fitDistance = camera.position.distanceTo(target)
    return camera
  }
  const use = points.length ? points : [new THREE.Vector3()]
  const target = centroid(use)
  const dir = (VIEW_DIR[view] || VIEW_DIR.default).clone()
  camera.position.copy(target).add(dir)
  camera.lookAt(target)
  camera.updateMatrixWorld()
  let right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0).normalize()
  let up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1).normalize()
  let dist = fitDistance(fov, aspect, target, dir, right, up, use, VISUAL.frameMargin)
  camera.position.copy(target).addScaledVector(dir, dist)
  camera.lookAt(target)

  const want = 1 - 2 * VISUAL.frameMargin
  const halfV = Math.tan(THREE.MathUtils.degToRad(fov) * 0.5)
  const halfH = halfV * aspect
  for (let i = 0; i < 4; i += 1) {
    const bounds = ndcBounds(camera, use)
    const cx = (bounds.minX + bounds.maxX) * 0.5
    const cy = (bounds.minY + bounds.maxY) * 0.5
    dist = camera.position.distanceTo(target)
    camera.updateMatrixWorld()
    right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0).normalize()
    up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1).normalize()
    const shift = right.multiplyScalar(cx * halfH * dist).add(up.multiplyScalar(cy * halfV * dist))
    camera.position.add(shift)
    target.add(shift)
    camera.lookAt(target)
    const fitted = ndcBounds(camera, use)
    const extent = Math.max(Math.abs(fitted.minX), Math.abs(fitted.maxX), Math.abs(fitted.minY), Math.abs(fitted.maxY))
    if (extent > 1e-4) {
      dist = camera.position.distanceTo(target) * (extent / want)
      camera.position.copy(target).addScaledVector(dir, dist)
      camera.lookAt(target)
    }
  }

  camera.userData.target = target
  camera.userData.fitDistance = camera.position.distanceTo(target)
  return camera
}

function isMobileViewport(canvas) {
  const inner = globalThis.innerWidth || 1280
  const canvasWidth = canvas.clientWidth || inner
  return Math.min(inner, canvasWidth) < VISUAL.mobileBreakpoint || inner < VISUAL.mobileBreakpoint
}

function disposeObject(root) {
  root.traverse((node) => {
    if (node.geometry && !(node.geometry.userData && node.geometry.userData.shared)) node.geometry.dispose()
    const material = node.material
    if (!material) return
    const list = Array.isArray(material) ? material : [material]
    for (const item of list) {
      if (item.userData && item.userData.shared) continue
      for (const map of [item.map, item.bumpMap, item.normalMap, item.roughnessMap, item.metalnessMap]) {
        if (map && map.userData && map.userData.shared) continue
        if (map && map.userData && map.userData.local && !map.userData.shared) map.dispose()
      }
      item.dispose()
    }
  })
}

export function createBedroomScene({ canvas, view = '', look = null, botId = '', freeze = false }) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    preserveDrawingBuffer: true,
  })
  const mobile = isMobileViewport(canvas)
  renderer.setPixelRatio(Math.min(globalThis.devicePixelRatio || 1, VISUAL.dprCap))
  renderer.shadowMap.enabled = true
  // Three r182 remaps PCFSoftShadowMap to PCFShadowMap. This PCF path uses shadow.radius.
  renderer.shadowMap.type = THREE.PCFShadowMap
  renderer.shadowMap.autoUpdate = false
  renderer.shadowMap.needsUpdate = true
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = VISUAL.exposure
  setTextureAnisotropy(renderer)

  const scene = new THREE.Scene()
  scene.background = new THREE.Color('#1a1224')
  scene.fog = new THREE.Fog('#1a1224', 16, 28)

  const env = makeRoomEnvironment(renderer)
  scene.environment = env.texture
  scene.environmentIntensity = VISUAL.envIntensity

  addFloor(scene)
  addWalls(scene)
  if (mobile) addCornerDarkening(scene)
  addLights(scene, mobile, softwareRasterizer(renderer))
  const lights = starterRoom(scene)
  applyEnvIntensity(scene, VISUAL.envIntensity)

  let currentLook = look || readLook(botId)
  let rng = mulberry32(VISUAL.wanderSeed)
  let actor = createCharacterActor(currentLook.character_id, currentLook.accessories, rng)
  scene.add(actor.root)
  applyEnvIntensity(actor.root, VISUAL.envIntensity)

  let activeView = view
  let fitPoints = collectDioramaPoints(scene, actor.root)
  const camera = cameraFor(activeView, 1, fitPoints)
  const controls = new OrbitControls(camera, canvas)
  controls.enableDamping = true
  controls.dampingFactor = 0.08
  controls.enablePan = false
  controls.minDistance = 3.6
  controls.maxDistance = 28
  controls.minPolarAngle = 0.72
  controls.maxPolarAngle = 1.18
  controls.minAzimuthAngle = -0.35
  controls.maxAzimuthAngle = 1.15
  controls.target.copy(camera.userData.target)
  controls.update()

  let composerApi = null
  let renderPath = 'direct-webgl'
  let disposed = false
  canvas.dataset.renderPath = renderPath
  canvas.dataset.shadowsFrozen = '1'
  canvas.dataset.shadowEpoch = '0'
  canvas.dataset.cc0Ready = '0'

  function markSceneDirty() {
    renderer.shadowMap.needsUpdate = true
    canvas.dataset.shadowEpoch = String((Number(canvas.dataset.shadowEpoch) || 0) + 1)
  }

  function markShadowsDirty() {
    markSceneDirty()
  }

  function applyFraming() {
    const framed = cameraFor(activeView, camera.aspect, fitPoints)
    camera.fov = framed.fov
    camera.near = framed.near
    camera.far = framed.far
    camera.position.copy(framed.position)
    camera.quaternion.copy(framed.quaternion)
    camera.updateProjectionMatrix()
    controls.target.copy(framed.userData.target)
    controls.maxDistance = Math.max(28, framed.userData.fitDistance * 1.45)
    controls.update()
    if (scene.fog) {
      scene.fog.near = framed.userData.fitDistance + 8
      scene.fog.far = framed.userData.fitDistance + 22
    }
  }

  const clock = new THREE.Clock()
  let frame = 0
  let running = true
  let paused = Boolean(freeze)
  let simTime = 0
  let pointerDown = null

  function poseBulbs(t) {
    if (!lights.userData.bulbs) return
    lights.userData.bulbs.forEach((bulb, i) => {
      bulb.scale.setScalar(1 + Math.sin(t * 2 + i) * 0.06)
    })
  }

  function publishDebug() {
    canvas.dataset.characterId = actor.character.character_id
    canvas.dataset.characterX = actor.root.position.x.toFixed(3)
    canvas.dataset.characterZ = actor.root.position.z.toFixed(3)
    canvas.dataset.anim = actor.anim
    canvas.dataset.accessories = actor.accessories.join(',')
    canvas.dataset.simTime = simTime.toFixed(3)
    canvas.dataset.paused = paused ? '1' : '0'
    canvas.dataset.renderPath = renderPath
  }

  function draw() {
    if (composerApi) composerApi.composer.render()
    else renderer.render(scene, camera)
  }

  function replaceActor(nextLook, nextRng) {
    const previous = actor
    scene.remove(previous.root)
    disposeObject(previous.root)
    actor = createCharacterActor(nextLook.character_id, nextLook.accessories, nextRng)
    scene.add(actor.root)
    applyEnvIntensity(actor.root, VISUAL.envIntensity)
    fitPoints = collectDioramaPoints(scene, actor.root)
  }

  function sameLook(next) {
    if (!actor || actor.character.character_id !== next.character_id) return false
    const current = actor.accessories || []
    const wanted = next.accessories || []
    return current.length === wanted.length && current.every((id, index) => id === wanted[index])
  }

  function seek(time) {
    rng = mulberry32(VISUAL.wanderSeed)
    // Rebuilding the skinned elf on every frozen frame makes SwiftShader redraw
    // for tens of seconds. The same look can restart from the wander seed.
    if (sameLook(currentLook)) restartCharacterActor(actor, rng)
    else replaceActor(currentLook, rng)
    simTime = 0
    const step = 1 / 30
    while (simTime + 1e-6 < time) {
      const dt = Math.min(step, time - simTime)
      simTime += dt
      updateActor(actor, simTime, dt, rng)
    }
    poseBulbs(simTime)
    publishDebug()
  }

  function onPointerDown(event) {
    pointerDown = { x: event.clientX, y: event.clientY }
  }

  function hitCharacter(event, canvas, camera, root) {
    const rect = canvas.getBoundingClientRect()
    const ndc = new THREE.Vector2(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -((event.clientY - rect.top) / rect.height) * 2 + 1,
    )
    const ray = new THREE.Raycaster()
    ray.setFromCamera(ndc, camera)
    return ray.intersectObject(root, true).some((hit) => hit.object && hit.object.isMesh && !hit.object.userData.contact)
  }

  function onPointerUp(event) {
    if (!pointerDown) return
    const moved = Math.hypot(event.clientX - pointerDown.x, event.clientY - pointerDown.y)
    pointerDown = null
    if (moved > 8) return
    if (actor.root.userData.slime && hitCharacter(event, canvas, camera, actor.root)) {
      actor.anim = 'flinch'
      actor.actUntil = simTime + 0.75
      actor.pauseUntil = actor.actUntil
      return
    }
    const hit = floorPointFromPointer(event, canvas, camera)
    if (hit) sendActorTo(actor, hit.x, hit.z)
  }

  canvas.addEventListener('pointerdown', onPointerDown)
  canvas.addEventListener('pointerup', onPointerUp)

  function resize() {
    const width = canvas.clientWidth || 1
    const height = canvas.clientHeight || 1
    renderer.setSize(width, height, false)
    camera.aspect = width / height
    applyFraming()
    if (composerApi) composerApi.resize(width, height)
    markShadowsDirty()
    if (paused) draw()
  }

  function onViewportChange() {
    resize()
  }

  function tick() {
    if (!running) return
    frame = globalThis.requestAnimationFrame(tick)
    const dt = Math.min(clock.getDelta(), 0.05)
    if (!paused) {
      simTime += dt
      updateActor(actor, simTime, dt, rng)
      poseBulbs(simTime)
    }
    publishDebug()
    controls.update()
    draw()
  }

  function setView(next) {
    activeView = next || ''
    applyFraming()
    if (paused) draw()
  }

  function refreshLookAfterAssets() {
    const previous = actor
    scene.remove(previous.root)
    disposeObject(previous.root)
    actor = createCharacterActor(currentLook.character_id, currentLook.accessories, rng)
    actor.root.position.copy(previous.root.position)
    actor.yaw = previous.yaw
    actor.root.rotation.y = previous.yaw
    scene.add(actor.root)
    applyEnvIntensity(actor.root, VISUAL.envIntensity)
    fitPoints = collectDioramaPoints(scene, actor.root)
  }

  const assetsReady = Promise.all([loadCc0Assets(scene), loadWoodFloor(), loadConcreteWall()]).then(([, floorMaps, wallMaps]) => {
    if (disposed) return
    const anisotropy = renderer.capabilities.getMaxAnisotropy()
    applyWoodFloor(scene, floorMaps, anisotropy)
    applyConcreteWall(scene, wallMaps, anisotropy)
    refreshLookAfterAssets()
    canvas.dataset.cc0Ready = '1'
    canvas.dataset.cc0Props = CC0_PROPS.map((prop) => prop.id).join(',')
    canvas.dataset.floorReady = floorMaps ? '1' : 'fallback'
    canvas.dataset.wallReady = wallMaps ? '1' : 'fallback'
    markSceneDirty()
    if (paused) draw()
    publishDebug()
  }).catch(() => {
    canvas.dataset.cc0Ready = 'error'
  })

  const ready = (async () => {
    if (!mobile) {
      try {
        const mod = await import('./desktopComposer.js')
        if (disposed) return
        composerApi = mod.createDesktopComposer({ renderer, scene, camera, visual: VISUAL })
        renderPath = composerApi.renderPath
        canvas.dataset.renderPath = renderPath
      } catch {
        composerApi = null
        renderPath = 'direct-webgl'
        canvas.dataset.renderPath = renderPath
      }
    }
    if (disposed) return
    resize()
    // Live rooms stay interactive while props stream in. Frozen captures wait
    // so Playwright frames include the loaded models.
    if (freeze) await assetsReady
    if (disposed) return
    if (freeze) {
      seek(VISUAL.freezeTime)
      paused = true
      draw()
    } else {
      tick()
    }
  })()

  globalThis.addEventListener('resize', onViewportChange)
  globalThis.addEventListener('orientationchange', onViewportChange)

  return {
    scene,
    camera,
    renderer,
    controls,
    resize,
    ready,
    get renderPath() {
      return renderPath
    },
    placeOwnedItems: (items) => {
      const placed = placeOwnedItems(scene, items)
      applyEnvIntensity(scene, VISUAL.envIntensity)
      fitPoints = collectDioramaPoints(scene, actor.root)
      applyFraming()
      markShadowsDirty()
      if (paused) draw()
      return placed
    },
    setLook(next) {
      currentLook = next
      const previous = actor
      const replacement = setActorLook(actor, next.character_id, next.accessories, rng)
      if (replacement !== previous) {
        scene.remove(previous.root)
        disposeObject(previous.root)
        actor = replacement
        scene.add(actor.root)
        applyEnvIntensity(actor.root, VISUAL.envIntensity)
        fitPoints = collectDioramaPoints(scene, actor.root)
      }
      markSceneDirty()
      publishDebug()
      if (paused) draw()
    },
    playAction(kind) {
      actor.actUntil = simTime + 2.2
      actor.pauseUntil = actor.actUntil
      actor.anim = kind === 'celebrate' ? 'celebrate' : (kind || 'wave')
    },
    faceCamera() {
      actor.yaw = Math.PI * 0.28
      actor.root.rotation.y = actor.yaw
      actor.pauseUntil = simTime + 3
      actor.actUntil = 0
      actor.anim = 'idle'
      updateActor(actor, simTime, 0, rng)
      if (paused) draw()
      publishDebug()
    },
    getActorState() {
      return {
        character_id: actor.character.character_id,
        accessories: [...actor.accessories],
        x: actor.root.position.x,
        z: actor.root.position.z,
        anim: actor.anim,
        time: simTime,
        paused,
        renderPath,
      }
    },
    setView,
    renderOnce(options = {}) {
      const time = options.time ?? VISUAL.freezeTime
      if (options.view !== undefined) setView(options.view)
      if (options.paused !== false) paused = true
      seek(time)
      controls.update()
      draw()
      publishDebug()
      return {
        time: simTime,
        paused,
        renderPath,
        x: actor.root.position.x,
        z: actor.root.position.z,
      }
    },
    dispose() {
      disposed = true
      running = false
      globalThis.cancelAnimationFrame(frame)
      canvas.removeEventListener('pointerdown', onPointerDown)
      canvas.removeEventListener('pointerup', onPointerUp)
      globalThis.removeEventListener('resize', onViewportChange)
      globalThis.removeEventListener('orientationchange', onViewportChange)
      controls.dispose()
      if (composerApi) composerApi.dispose()
      disposeObject(scene)
      env.dispose()
      disposeMaterialCaches()
      renderer.dispose()
    },
  }
}

export function loadAvatarTexture(url) {
  return new Promise((resolve) => {
    if (!url) {
      resolve(null)
      return
    }
    const loader = new THREE.TextureLoader()
    loader.setCrossOrigin('anonymous')
    loader.load(url, (tex) => {
      tex.colorSpace = THREE.SRGBColorSpace
      resolve(tex)
    }, undefined, () => resolve(null))
  })
}
