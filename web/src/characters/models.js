import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { contactShadow, mulberry32 } from '../room3d/materials.js'

const SKIN = '#6d824c'
const SKIN_DARK = '#586c3c'
const VEST = '#8a7a58'
const SOLE = '#3a342c'
const SNEAKER = '#cfc6b6'
const CAP = '#6a4336'
const PLUM = '#5c4d66'
const SLATE = '#6d7380'
const GUNMETAL = '#4a4e58'
const AMBER = '#d7a15c'

function mesh(geo, color, extras = {}) {
  const material = new THREE.MeshStandardMaterial({
    color,
    roughness: extras.roughness ?? 0.68,
    metalness: extras.metalness ?? 0.04,
    emissive: extras.emissive ?? 0x000000,
    emissiveIntensity: extras.emissiveIntensity ?? 0,
    transparent: Boolean(extras.transparent),
    opacity: extras.opacity ?? 1,
    envMapIntensity: extras.envMapIntensity ?? 0.32,
    bumpMap: extras.bumpMap || null,
    bumpScale: extras.bumpScale ?? 0,
    flatShading: Boolean(extras.flatShading),
  })
  const item = new THREE.Mesh(geo, material)
  // Characters keep a blob contact shadow. Leaving them out of the key-light
  // map lets that map stay frozen while they wander.
  item.castShadow = false
  item.receiveShadow = true
  return item
}

function box(w, h, d, color, r = 0.04, extras = {}) {
  return mesh(new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2, h / 2, d / 2)), color, extras)
}

function ball(radius, color, extras) {
  return mesh(new THREE.SphereGeometry(radius, 16, 12), color, extras)
}

function cyl(rt, rb, h, color, extras) {
  return mesh(new THREE.CylinderGeometry(rt, rb, h, 14), color, extras)
}

function shadowBlob(radius = 0.28) {
  const blob = contactShadow(radius, 0.12)
  blob.userData.contact = true
  return blob
}

let pickleBumpTexture = null

function pickleBumpMap() {
  // Freeze and screenshots rebuild the actor on every seek. Reuse one bump map
  // so those rebuilds do not upload a new canvas texture each time.
  if (pickleBumpTexture) return pickleBumpTexture
  const size = 64
  const canvas = globalThis.document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  const image = ctx.createImageData(size, size)
  const rand = mulberry32(0x51c1e)
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const n = rand()
      const v = Math.round(118 + n * 70)
      const i = (y * size + x) * 4
      image.data[i] = v
      image.data[i + 1] = v
      image.data[i + 2] = v
      image.data[i + 3] = 255
    }
  }
  ctx.putImageData(image, 0, 0)
  for (let i = 0; i < 28; i += 1) {
    const x = rand() * size
    const y = rand() * size
    const r = 1.4 + rand() * 2.2
    const g = ctx.createRadialGradient(x, y, 0.2, x, y, r)
    g.addColorStop(0, 'rgba(230,230,230,0.9)')
    g.addColorStop(1, 'rgba(120,120,120,0)')
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fill()
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.NoColorSpace
  texture.wrapS = THREE.RepeatWrapping
  texture.wrapT = THREE.RepeatWrapping
  texture.repeat.set(2, 3)
  texture.anisotropy = 2
  texture.userData.local = true
  texture.userData.shared = true
  texture.needsUpdate = true
  pickleBumpTexture = texture
  return texture
}

function sneaker(side = 1) {
  const g = new THREE.Group()
  g.name = side < 0 ? 'sneakerL' : 'sneakerR'
  const sole = box(0.16, 0.04, 0.28, SOLE, 0.014, { roughness: 0.82 })
  sole.position.set(0, 0.02, 0.035)
  const upper = box(0.145, 0.08, 0.21, SNEAKER, 0.022, { roughness: 0.7 })
  upper.position.set(0, 0.068, 0.012)
  const toe = box(0.14, 0.05, 0.08, '#ddd4c6', 0.018, { roughness: 0.62 })
  toe.position.set(0, 0.062, 0.115)
  const heel = box(0.135, 0.055, 0.055, '#b7ad9e', 0.014, { roughness: 0.74 })
  heel.position.set(0, 0.062, -0.08)
  g.add(sole, upper, toe, heel)
  for (let i = 0; i < 3; i += 1) {
    const lace = box(0.085, 0.01, 0.014, '#efe8dc', 0.003, { roughness: 0.55 })
    lace.position.set(0, 0.105, 0.02 + i * 0.03)
    g.add(lace)
  }
  g.userData.sole = sole
  return g
}

export function makePickle() {
  const root = new THREE.Group()
  root.name = 'pickle_001'
  const bump = pickleBumpMap()
  const skin = { roughness: 0.82, metalness: 0.02, bumpMap: bump, bumpScale: 0.062 }

  const legs = new THREE.Group()
  legs.name = 'legs'
  const body = new THREE.Group()
  body.name = 'body'

  const torso = mesh(new THREE.LatheGeometry([
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.145, 0.02),
    new THREE.Vector2(0.195, 0.16),
    new THREE.Vector2(0.21, 0.42),
    new THREE.Vector2(0.195, 0.68),
    new THREE.Vector2(0.16, 0.86),
    new THREE.Vector2(0.08, 0.98),
    new THREE.Vector2(0.0, 1.02),
  ], 22), SKIN, skin)
  torso.position.y = 0.46
  torso.name = 'torso'

  const head = new THREE.Group()
  head.name = 'head'
  head.position.y = 1.18

  const eyeL = ball(0.026, '#1c2218', { roughness: 0.35 })
  eyeL.name = 'eyeL'
  eyeL.scale.set(1.28, 0.52, 0.62)
  eyeL.position.set(-0.052, 0.018, 0.188)
  const eyeR = eyeL.clone()
  eyeR.name = 'eyeR'
  eyeR.position.x = 0.052
  const browL = box(0.058, 0.011, 0.016, SKIN_DARK, 0.004, { roughness: 0.8 })
  browL.position.set(-0.052, 0.05, 0.192)
  browL.rotation.z = 0.1
  const browR = browL.clone()
  browR.position.x = 0.052
  browR.rotation.z = -0.1
  const mouth = box(0.078, 0.009, 0.014, '#3d4a30', 0.003, { roughness: 0.7 })
  mouth.position.set(0, -0.048, 0.196)
  head.add(eyeL, eyeR, browL, browR, mouth)

  const lumpRand = mulberry32(0x9e11)
  for (let i = 0; i < 14; i += 1) {
    const lump = ball(0.022 + lumpRand() * 0.016, i % 2 ? SKIN : SKIN_DARK, skin)
    const y = 0.58 + lumpRand() * 0.72
    const a = lumpRand() * Math.PI * 2
    const r = 0.168 + lumpRand() * 0.028
    lump.position.set(Math.cos(a) * r, y, Math.sin(a) * r * 0.92)
    lump.scale.set(1.05, 0.72, 1.05)
    body.add(lump)
  }

  function arm(side) {
    const group = new THREE.Group()
    group.name = side < 0 ? 'armL' : 'armR'
    group.position.set(side * 0.23, 1.08, 0)
    const upper = cyl(0.032, 0.036, 0.28, SKIN, skin)
    upper.position.y = -0.14
    const fore = cyl(0.028, 0.032, 0.26, SKIN_DARK, skin)
    fore.position.y = -0.4
    const hand = ball(0.044, SKIN, skin)
    hand.scale.set(0.7, 1.15, 0.55)
    hand.position.y = -0.56
    group.add(upper, fore, hand)
    return group
  }
  const armL = arm(-1)
  const armR = arm(1)

  function leg(side) {
    const group = new THREE.Group()
    group.name = side < 0 ? 'legL' : 'legR'
    group.position.set(side * 0.07, 0.5, 0)
    const thigh = cyl(0.032, 0.036, 0.24, SKIN_DARK, skin)
    thigh.position.y = -0.12
    const shin = cyl(0.026, 0.03, 0.22, SKIN, skin)
    shin.position.y = -0.34
    const shoe = sneaker(side)
    shoe.position.set(0, -0.492, 0.02)
    group.add(thigh, shin, shoe)
    return group
  }
  const legL = leg(-1)
  const legR = leg(1)

  body.add(torso, head, armL, armR)
  legs.add(legL, legR)
  root.add(shadowBlob(0.28), legs, body)
  root.userData.rig = { body, legs, head, armL, armR, legL, legR, eyeL, eyeR, torso }
  root.userData.contact = root.children.find((child) => child.userData.contact)
  return root
}

export function makeAlien() {
  const root = new THREE.Group()
  root.name = 'alien_001'
  const body = new THREE.Group()
  body.name = 'body'
  body.position.y = 0.34

  const torso = mesh(new THREE.LatheGeometry([
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.1, 0.02),
    new THREE.Vector2(0.145, 0.14),
    new THREE.Vector2(0.138, 0.38),
    new THREE.Vector2(0.1, 0.54),
    new THREE.Vector2(0.0, 0.58),
  ], 18), PLUM, { roughness: 0.48, metalness: 0.18 })
  torso.position.y = 0.2
  torso.name = 'torso'

  const chest = mesh(new THREE.CylinderGeometry(0.132, 0.142, 0.18, 6), SLATE, {
    roughness: 0.38,
    metalness: 0.42,
    flatShading: true,
  })
  chest.position.y = 0.46

  const helmet = mesh(new THREE.IcosahedronGeometry(0.2, 0), '#5c616c', {
    roughness: 0.34,
    metalness: 0.48,
    flatShading: true,
  })
  helmet.scale.set(1.06, 1.02, 1.0)
  helmet.position.y = 0.78

  const visor = box(0.28, 0.05, 0.042, '#2a241c', 0.012, {
    roughness: 0.16,
    metalness: 0.32,
    emissive: AMBER,
    emissiveIntensity: 1.05,
  })
  visor.name = 'visor'
  visor.position.set(0, 0.77, 0.165)

  const eyeL = ball(0.016, '#1a140e', { roughness: 0.3 })
  eyeL.name = 'eyeL'
  eyeL.scale.set(1.35, 0.55, 0.7)
  eyeL.position.set(-0.048, 0.77, 0.182)
  const eyeR = eyeL.clone()
  eyeR.name = 'eyeR'
  eyeR.position.x = 0.048

  const ear = mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.028, 12), SLATE, {
    roughness: 0.32,
    metalness: 0.5,
  })
  ear.rotation.z = Math.PI / 2
  ear.position.set(0.19, 0.76, 0)

  function limb(side) {
    const group = new THREE.Group()
    group.position.set(side * 0.17, 0.48, 0)
    const upper = mesh(new THREE.CylinderGeometry(0.026, 0.03, 0.2, 6), GUNMETAL, {
      roughness: 0.36,
      metalness: 0.5,
      flatShading: true,
    })
    upper.position.y = -0.09
    const joint = ball(0.028, SLATE, { roughness: 0.34, metalness: 0.45 })
    joint.position.y = -0.2
    const fore = mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.18, 6), PLUM, {
      roughness: 0.4,
      metalness: 0.28,
      flatShading: true,
    })
    fore.position.y = -0.31
    group.add(upper, joint, fore)
    return group
  }

  const thruster = mesh(new THREE.CylinderGeometry(0.062, 0.1, 0.07, 12), GUNMETAL, {
    roughness: 0.3,
    metalness: 0.55,
  })
  thruster.position.y = 0.14
  const glow = mesh(new THREE.SphereGeometry(0.085, 12, 8), '#c9844a', {
    emissive: 0xc9844a,
    emissiveIntensity: 0.7,
    transparent: true,
    opacity: 0.45,
    roughness: 0.4,
  })
  glow.position.y = 0.05
  glow.scale.set(1, 0.45, 1)
  glow.castShadow = false

  body.add(torso, chest, helmet, visor, eyeL, eyeR, ear, limb(-1), limb(1), thruster, glow)
  root.add(shadowBlob(0.24), body)
  root.userData.rig = { body, glow, torso, visor, eyeL, eyeR, helmet }
  root.userData.contact = root.children.find((child) => child.userData.contact)
  return root
}

export function makeBaseballCap() {
  const g = new THREE.Group()
  g.name = 'baseball_cap'
  const cloth = { roughness: 0.9, metalness: 0.02 }
  const crown = mesh(new THREE.LatheGeometry([
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.15, 0.0),
    new THREE.Vector2(0.165, 0.04),
    new THREE.Vector2(0.13, 0.1),
    new THREE.Vector2(0.05, 0.13),
    new THREE.Vector2(0.0, 0.135),
  ], 20), CAP, cloth)
  crown.position.y = 0.01
  const brim = mesh(new THREE.LatheGeometry([
    new THREE.Vector2(0.06, 0.0),
    new THREE.Vector2(0.2, 0.0),
    new THREE.Vector2(0.205, 0.012),
    new THREE.Vector2(0.08, 0.016),
  ], 20), '#5a382e', cloth)
  brim.position.set(0, 0.008, 0.05)
  brim.scale.set(1, 1, 1.15)
  const button = ball(0.018, '#8a6a45', { roughness: 0.55 })
  button.position.y = 0.14
  g.add(crown, brim, button)
  return g
}

export function makeSunglasses() {
  const g = new THREE.Group()
  g.name = 'sunglasses'
  const lensMat = { roughness: 0.04, metalness: 0.28, envMapIntensity: 0.85 }
  const lensL = mesh(new RoundedBoxGeometry(0.11, 0.052, 0.024, 3, 0.012), '#121216', lensMat)
  lensL.position.x = -0.062
  const lensR = lensL.clone()
  lensR.position.x = 0.062
  const bridge = box(0.028, 0.012, 0.014, '#1c1c22', 0.004, { roughness: 0.22, metalness: 0.45 })
  g.add(lensL, lensR, bridge)
  return g
}

export function makeUtilityVest() {
  const g = new THREE.Group()
  g.name = 'utility_vest'
  const cloth = { roughness: 0.88, metalness: 0.02 }
  const shell = mesh(
    new THREE.CylinderGeometry(0.225, 0.24, 0.42, 16, 1, true, 0.55, Math.PI * 1.55),
    VEST,
    cloth,
  )
  shell.material.side = THREE.DoubleSide
  const pocketL = box(0.1, 0.11, 0.035, '#7a6c4c', 0.008, cloth)
  pocketL.position.set(-0.1, -0.04, 0.22)
  const pocketR = pocketL.clone()
  pocketR.position.x = 0.1
  const flapL = box(0.102, 0.024, 0.036, '#6e6144', 0.006, cloth)
  flapL.position.set(-0.1, 0.025, 0.225)
  const flapR = flapL.clone()
  flapR.position.x = 0.1
  g.add(shell, pocketL, pocketR, flapL, flapR)
  return g
}

export function makeAntenna() {
  const g = new THREE.Group()
  g.name = 'alien_antenna'
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.004, 0.1, 0.004),
    new THREE.Vector3(-0.004, 0.2, 0),
    new THREE.Vector3(0, 0.28, 0),
  ])
  const stem = mesh(
    new THREE.TubeGeometry(curve, 12, 0.008, 6, false),
    SLATE,
    { roughness: 0.28, metalness: 0.72 },
  )
  const tip = ball(0.028, AMBER, { emissive: 0xc9844a, emissiveIntensity: 0.7, roughness: 0.3, metalness: 0.25 })
  tip.position.y = 0.3
  g.add(stem, tip)
  return g
}

export function makeAccessory(accessoryId) {
  if (accessoryId === 'baseball_cap') return makeBaseballCap()
  if (accessoryId === 'sunglasses') return makeSunglasses()
  if (accessoryId === 'alien_antenna') return makeAntenna()
  if (accessoryId === 'utility_vest') return makeUtilityVest()
  return null
}

export function makeCharacter(builder) {
  if (builder === 'alien') return makeAlien()
  return makePickle()
}
