import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { SSAOPass } from 'three/addons/postprocessing/SSAOPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js'
import { PMREMGenerator } from 'three'
import { bedroomFits, modelForItem } from './catalogMap.js'
import {
  createCharacterActor,
  floorPointFromPointer,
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

export const VISUAL = {
  exposure: 1.02,
  envIntensity: 0.34,
  fov: 32,
  fovPortrait: 35,
  fovClose: 30,
  shadowMapDesktop: 2048,
  shadowMapMobile: 1024,
  shadowRadiusDesktop: 4.5,
  shadowRadiusMobile: 3.5,
  shadowBias: -0.00015,
  shadowNormalBias: 0.035,
  ssaoKernelRadius: 6,
  ssaoMinDistance: 0.0015,
  ssaoMaxDistance: 0.09,
  dprCap: 2,
  wanderSeed: 0x51f15e,
  freezeTime: 0.8,
}

const ROOM = 7.2
const WALL_H = 3.55

function addFloor(scene) {
  const floor = roundedBox(ROOM + 0.35, 0.18, ROOM + 0.35, 0.045, wood('#c4845a', { floor: true }), 4)
  floor.position.y = -0.09
  floor.receiveShadow = true
  scene.add(floor)

  const plankColors = ['#b56f48', '#ae6844', '#bc7650', '#a86440']
  for (let i = 0; i < 12; i += 1) {
    const plank = roundedBox(ROOM, 0.02, 0.52, 0.008, wood(plankColors[i % plankColors.length], { floor: true }), 2)
    plank.position.set(0, 0.012, -ROOM / 2 + 0.35 + i * 0.58)
    plank.receiveShadow = true
    scene.add(plank)
  }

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
  const wall = plaster('#e7a090')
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

function addLights(scene) {
  scene.add(new THREE.HemisphereLight(0xd7e6f4, 0x6a4638, 0.42))
  scene.add(new THREE.AmbientLight(0xffd8c0, 0.1))

  const sun = new THREE.DirectionalLight(0xffe0bc, 1.05)
  sun.position.set(4.5, 7.5, 5.2)
  sun.castShadow = true
  const mobile = (globalThis.innerWidth || 1280) < 700
  const map = mobile ? VISUAL.shadowMapMobile : VISUAL.shadowMapDesktop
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
  place(scene, makeBed(), 0.15, 0, -1.55)
  place(scene, makeNightstand(), -1.45, 0, -2.55)
  place(scene, makeNightstand(), 1.75, 0, -2.55)
  place(scene, makeLamp(), -1.45, 0.58, -2.55)
  place(scene, makeLamp(), 1.75, 0.58, -2.55)
  place(scene, makeRug(), 0.2, 0, 0.85)
  place(scene, makeDesk(), -2.15, 0, 1.55, Math.PI / 2)
  place(scene, makeChair(), -1.25, 0, 1.55, Math.PI / 2)
  place(scene, makeWardrobe(), -2.85, 0, -1.7, Math.PI / 2)
  place(scene, makeBookshelf(), -2.85, 0, 0.55, Math.PI / 2)
  place(scene, makeDresser(), 2.55, 0, -2.35)
  place(scene, makeCabinet(), 3.05, 0, -0.35, -Math.PI / 2)
  place(scene, makePlant(), 2.55, 0, 2.35)
  place(scene, makePlant(true), -2.55, 0, 2.45)
  const window = makeWindow()
  window.position.set(1.55, 2.05, -ROOM / 2 + 0.12)
  scene.add(window)
  const lights = makeStringLights(4.4)
  lights.position.set(0.1, 3.15, -ROOM / 2 + 0.28)
  scene.add(lights)
  const artA = makePainting('#8fb7d9')
  artA.position.set(-1.15, 2.25, -ROOM / 2 + 0.12)
  const artB = makePainting('#e7b07a')
  artB.position.set(-2.15, 2.15, -ROOM / 2 + 0.12)
  const artC = makePainting('#d98aa0')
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
  if (model === 'bed') return makeBed()
  if (model === 'wardrobe') return makeWardrobe()
  if (model === 'dresser') return makeDresser()
  if (model === 'nightstand') return makeNightstand()
  if (model === 'lamp') return makeLamp()
  if (model === 'floorLamp') return makeFloorLamp()
  if (model === 'stringLights') return makeStringLights(2.4)
  if (model === 'rug') return makeRug()
  if (model === 'bookshelf') return makeBookshelf()
  if (model === 'plant') return makePlant()
  if (model === 'tallPlant') return makePlant(true)
  if (model === 'painting') return makePainting()
  if (model === 'window' || model === 'curtains') return makeWindow()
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

function cameraFor(view, aspect) {
  const portrait = aspect < 1
  const fov = view === 'close' ? VISUAL.fovClose : (portrait ? VISUAL.fovPortrait : VISUAL.fov)
  const camera = new THREE.PerspectiveCamera(fov, aspect, 0.1, 60)
  if (view === 'close') {
    camera.position.set(3.4, 2.6, 4.0)
  } else if (view === 'side') {
    camera.position.set(7.6, 5.0, 2.6)
  } else {
    camera.position.set(8.4, 6.8, 8.6)
  }
  camera.lookAt(0.15, 0.85, 0.9)
  return camera
}

function disposeObject(root) {
  root.traverse((node) => {
    if (node.geometry) node.geometry.dispose()
    const material = node.material
    if (!material) return
    const list = Array.isArray(material) ? material : [material]
    for (const item of list) {
      if (item.map && item.map.userData && item.map.userData.local) item.map.dispose()
      item.dispose()
    }
  })
}

function supportsMsaa(renderer) {
  const gl = renderer.getContext()
  return Boolean(gl && gl.getParameter && (renderer.capabilities.isWebGL2 || gl.SAMPLES))
}

export function createBedroomScene({ canvas, view = '', look = null, botId = '', freeze = false }) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    preserveDrawingBuffer: true,
  })
  const mobile = (canvas.clientWidth || globalThis.innerWidth || 1280) < 700
  renderer.setPixelRatio(Math.min(globalThis.devicePixelRatio || 1, VISUAL.dprCap))
  renderer.shadowMap.enabled = true
  // Three r182 remaps PCFSoftShadowMap to PCFShadowMap. This PCF path uses shadow.radius.
  renderer.shadowMap.type = THREE.PCFShadowMap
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
  addLights(scene)
  const lights = starterRoom(scene)
  applyEnvIntensity(scene, VISUAL.envIntensity)

  let currentLook = look || readLook(botId)
  let rng = mulberry32(VISUAL.wanderSeed)
  let actor = createCharacterActor(currentLook.character_id, currentLook.accessories, rng)
  scene.add(actor.root)
  applyEnvIntensity(actor.root, VISUAL.envIntensity)

  let activeView = view
  const camera = cameraFor(activeView, 1)
  const controls = new OrbitControls(camera, canvas)
  controls.enableDamping = true
  controls.dampingFactor = 0.08
  controls.enablePan = false
  controls.minDistance = 3.6
  controls.maxDistance = 18
  controls.minPolarAngle = 0.72
  controls.maxPolarAngle = 1.18
  controls.minAzimuthAngle = -0.35
  controls.maxAzimuthAngle = 1.15
  controls.target.set(0.15, 0.85, 0.9)
  if (activeView === 'close') controls.target.set(0.2, 0.75, 1.4)
  controls.update()

  let composer = null
  let renderPath = 'direct-webgl'
  if (!mobile) {
    const size = renderer.getDrawingBufferSize(new THREE.Vector2())
    const samples = supportsMsaa(renderer) ? 4 : 0
    const target = new THREE.WebGLRenderTarget(Math.max(1, size.x), Math.max(1, size.y), {
      type: THREE.HalfFloatType,
      samples,
    })
    composer = new EffectComposer(renderer, target)
    composer.addPass(new RenderPass(scene, camera))
    const ssao = new SSAOPass(scene, camera, Math.max(1, Math.floor(size.x * 0.5)), Math.max(1, Math.floor(size.y * 0.5)), 8)
    ssao.kernelRadius = VISUAL.ssaoKernelRadius
    ssao.minDistance = VISUAL.ssaoMinDistance
    ssao.maxDistance = VISUAL.ssaoMaxDistance
    ssao.output = SSAOPass.OUTPUT.Default
    composer.addPass(ssao)
    composer.userData = { ssao }
    if (!samples) composer.addPass(new SMAAPass())
    composer.addPass(new OutputPass())
    renderPath = samples ? 'composer-ssao-msaa4-output' : 'composer-ssao-smaa-output'
  }
  canvas.dataset.renderPath = renderPath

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
    if (composer) composer.render()
    else renderer.render(scene, camera)
  }

  function replaceActor(nextLook, nextRng) {
    const previous = actor
    scene.remove(previous.root)
    disposeObject(previous.root)
    actor = createCharacterActor(nextLook.character_id, nextLook.accessories, nextRng)
    scene.add(actor.root)
    applyEnvIntensity(actor.root, VISUAL.envIntensity)
  }

  function seek(time) {
    rng = mulberry32(VISUAL.wanderSeed)
    replaceActor(currentLook, rng)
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

  function onPointerUp(event) {
    if (!pointerDown) return
    const moved = Math.hypot(event.clientX - pointerDown.x, event.clientY - pointerDown.y)
    pointerDown = null
    if (moved > 8) return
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
    const framed = cameraFor(activeView, camera.aspect)
    camera.fov = framed.fov
    camera.updateProjectionMatrix()
    if (composer) {
      composer.setPixelRatio(renderer.getPixelRatio())
      composer.setSize(width, height)
      const ssao = composer.passes.find((pass) => pass instanceof SSAOPass)
      if (ssao) {
        const buffer = renderer.getDrawingBufferSize(new THREE.Vector2())
        ssao.setSize(Math.max(1, Math.floor(buffer.x * 0.5)), Math.max(1, Math.floor(buffer.y * 0.5)))
      }
    }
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
    const framed = cameraFor(activeView, camera.aspect)
    camera.fov = framed.fov
    camera.position.copy(framed.position)
    camera.updateProjectionMatrix()
    controls.target.set(activeView === 'close' ? 0.2 : 0.15, activeView === 'close' ? 0.75 : 0.85, activeView === 'close' ? 1.4 : 0.9)
    controls.update()
  }

  resize()
  if (freeze) seek(VISUAL.freezeTime)
  else tick()
  if (freeze) {
    paused = true
    draw()
  }

  return {
    scene,
    camera,
    renderer,
    controls,
    resize,
    renderPath,
    placeOwnedItems: (items) => {
      const placed = placeOwnedItems(scene, items)
      applyEnvIntensity(scene, VISUAL.envIntensity)
      return placed
    },
    setLook(next) {
      currentLook = next
      const previous = actor
      const replacement = setActorLook(actor, next.character_id, next.accessories, rng)
      scene.remove(previous.root)
      disposeObject(previous.root)
      actor = replacement
      scene.add(actor.root)
      applyEnvIntensity(actor.root, VISUAL.envIntensity)
      publishDebug()
      if (paused) draw()
    },
    playAction(kind) {
      actor.actUntil = simTime + 2.2
      actor.pauseUntil = actor.actUntil
      actor.anim = kind || (actor.character.rig_type === 'floating' ? 'celebrate' : 'wave')
    },
    faceCamera() {
      actor.yaw = Math.PI * 0.28
      actor.root.rotation.y = actor.yaw
      actor.pauseUntil = simTime + 3
      actor.actUntil = 0
      actor.anim = actor.character.rig_type === 'floating' ? 'hover' : 'idle'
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
      running = false
      globalThis.cancelAnimationFrame(frame)
      canvas.removeEventListener('pointerdown', onPointerDown)
      canvas.removeEventListener('pointerup', onPointerUp)
      controls.dispose()
      if (composer) composer.dispose()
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
