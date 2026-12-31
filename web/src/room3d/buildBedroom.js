import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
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
  shadow,
  wood,
} from './furniture.js'
import { makeMaterial } from './materials.js'

const ROOM = 7.2
const WALL_H = 3.55

function addFloor(scene) {
  const floor = shadow(new THREE.Mesh(
    new THREE.BoxGeometry(ROOM + 0.35, 0.18, ROOM + 0.35),
    wood('#c4845a'),
  ))
  floor.position.y = -0.09
  floor.receiveShadow = true
  scene.add(floor)

  const plankMat = wood('#b56f48')
  for (let i = 0; i < 12; i += 1) {
    const plank = shadow(new THREE.Mesh(new THREE.BoxGeometry(ROOM, 0.02, 0.52), plankMat))
    plank.position.set(0, 0.01, -ROOM / 2 + 0.35 + i * 0.58)
    plank.receiveShadow = true
    scene.add(plank)
  }

  const base = roundedBox(ROOM + 0.55, 0.22, ROOM + 0.55, 0.08, wood('#8d5a3c'))
  base.position.y = -0.22
  scene.add(base)
}

function addWalls(scene) {
  const wall = plaster('#e7a090')
  const trim = wood('#f0d2c4')
  const back = roundedBox(ROOM, WALL_H, 0.16, 0.04, wall)
  back.position.set(0, WALL_H / 2, -ROOM / 2)
  const left = roundedBox(0.16, WALL_H, ROOM, 0.04, wall)
  left.position.set(-ROOM / 2, WALL_H / 2, 0)
  scene.add(back, left)

  const backTrim = roundedBox(ROOM, 0.12, 0.2, 0.03, trim)
  backTrim.position.set(0, 0.08, -ROOM / 2 + 0.02)
  const leftTrim = roundedBox(0.2, 0.12, ROOM, 0.03, trim)
  leftTrim.position.set(-ROOM / 2 + 0.02, 0.08, 0)
  scene.add(backTrim, leftTrim)

  const roofMat = makeMaterial('#eef3f8', { kind: 'snow' })
  const roofBack = roundedBox(ROOM + 0.9, 0.42, 1.45, 0.16, roofMat)
  roofBack.position.set(0, WALL_H + 0.22, -ROOM / 2 + 0.18)
  roofBack.rotation.x = -0.32
  const roofLeft = roundedBox(1.45, 0.42, ROOM + 0.9, 0.16, roofMat)
  roofLeft.position.set(-ROOM / 2 + 0.18, WALL_H + 0.22, 0)
  roofLeft.rotation.z = 0.32
  scene.add(roofBack, roofLeft)
}

function addLights(scene) {
  scene.add(new THREE.HemisphereLight(0xffe6d2, 0x6a4638, 0.78))
  scene.add(new THREE.AmbientLight(0xffd8c0, 0.16))
  const sun = new THREE.DirectionalLight(0xffe0bc, 1.12)
  sun.position.set(4.5, 7.5, 5.2)
  sun.castShadow = true
  const mobile = (globalThis.innerWidth || 1280) < 700
  const map = mobile ? 512 : 1024
  sun.shadow.mapSize.set(map, map)
  sun.shadow.radius = 3
  sun.shadow.bias = -0.0008
  sun.shadow.camera.near = 1
  sun.shadow.camera.far = 24
  sun.shadow.camera.left = -8
  sun.shadow.camera.right = 8
  sun.shadow.camera.top = 8
  sun.shadow.camera.bottom = -8
  scene.add(sun)

  const lampA = new THREE.PointLight(0xffc98a, 1.15, 5.5, 2)
  lampA.position.set(1.55, 1.35, -1.55)
  const lampB = new THREE.PointLight(0xffc98a, 1.05, 5.5, 2)
  lampB.position.set(-1.55, 1.35, -1.55)
  const windowGlow = new THREE.PointLight(0xc5ddf2, 0.28, 5, 2)
  windowGlow.position.set(1.7, 2.1, -3.1)
  const stringGlow = new THREE.PointLight(0xffd7a0, 0.55, 5, 2)
  stringGlow.position.set(0.1, 2.95, -3.15)
  scene.add(lampA, lampB, windowGlow, stringGlow)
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
  const camera = new THREE.PerspectiveCamera(36, aspect, 0.1, 60)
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

export function createBedroomScene({ canvas, view = '', look = null, botId = '' }) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    preserveDrawingBuffer: true,
  })
  const mobile = (canvas.clientWidth || globalThis.innerWidth || 1280) < 700
  renderer.setPixelRatio(Math.min(globalThis.devicePixelRatio || 1, mobile ? 1.5 : 2))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.05

  const scene = new THREE.Scene()
  scene.background = new THREE.Color('#1a1224')
  scene.fog = new THREE.Fog('#1a1224', 16, 28)

  addFloor(scene)
  addWalls(scene)
  addLights(scene)
  const lights = starterRoom(scene)

  const saved = look || readLook(botId)
  let actor = createCharacterActor(saved.character_id, saved.accessories)
  scene.add(actor.root)

  const camera = cameraFor(view, 1)
  const controls = new OrbitControls(camera, canvas)
  controls.enableDamping = true
  controls.dampingFactor = 0.08
  controls.enablePan = false
  controls.minDistance = 3.6
  controls.maxDistance = 14
  controls.minPolarAngle = 0.72
  controls.maxPolarAngle = 1.18
  controls.minAzimuthAngle = -0.35
  controls.maxAzimuthAngle = 1.15
  controls.target.set(0.15, 0.85, 0.9)
  if (view === 'close') controls.target.set(0.2, 0.75, 1.4)
  controls.update()

  const clock = new THREE.Clock()
  let frame = 0
  let running = true
  let pointerDown = null

  function publishDebug() {
    canvas.dataset.characterId = actor.character.character_id
    canvas.dataset.characterX = actor.root.position.x.toFixed(3)
    canvas.dataset.characterZ = actor.root.position.z.toFixed(3)
    canvas.dataset.anim = actor.anim
    canvas.dataset.accessories = actor.accessories.join(',')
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
    camera.fov = camera.aspect < 1 ? 44 : 36
    camera.updateProjectionMatrix()
  }

  function tick() {
    if (!running) return
    frame = globalThis.requestAnimationFrame(tick)
    const dt = Math.min(clock.getDelta(), 0.05)
    const t = clock.elapsedTime
    updateActor(actor, t, dt)
    publishDebug()
    if (lights.userData.bulbs) {
      lights.userData.bulbs.forEach((bulb, i) => {
        bulb.scale.setScalar(1 + Math.sin(t * 2 + i) * 0.06)
      })
    }
    controls.update()
    renderer.render(scene, camera)
  }

  resize()
  tick()

  return {
    scene,
    camera,
    renderer,
    controls,
    resize,
    placeOwnedItems: (items) => placeOwnedItems(scene, items),
    setLook(next) {
      const replacement = setActorLook(actor, next.character_id, next.accessories)
      scene.remove(actor.root)
      actor = replacement
      scene.add(actor.root)
      publishDebug()
    },
    playAction(kind) {
      actor.actUntil = clock.elapsedTime + 2.2
      actor.pauseUntil = actor.actUntil
      actor.anim = kind || (actor.character.rig_type === 'floating' ? 'celebrate' : 'wave')
    },
    faceCamera() {
      actor.yaw = Math.PI * 0.28
      actor.root.rotation.y = actor.yaw
      actor.pauseUntil = clock.elapsedTime + 3
      actor.actUntil = 0
    },
    getActorState() {
      return {
        character_id: actor.character.character_id,
        accessories: [...actor.accessories],
        x: actor.root.position.x,
        z: actor.root.position.z,
        anim: actor.anim,
      }
    },
    setView(next) {
      const pos = cameraFor(next, camera.aspect).position
      camera.position.copy(pos)
      controls.target.set(next === 'close' ? 0.2 : 0.15, next === 'close' ? 0.75 : 0.85, next === 'close' ? 1.4 : 0.9)
      controls.update()
    },
    dispose() {
      running = false
      globalThis.cancelAnimationFrame(frame)
      canvas.removeEventListener('pointerdown', onPointerDown)
      canvas.removeEventListener('pointerup', onPointerUp)
      controls.dispose()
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
