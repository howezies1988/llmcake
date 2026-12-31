import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'

function mesh(geo, color, extras = {}) {
  const material = new THREE.MeshStandardMaterial({
    color,
    roughness: extras.roughness ?? 0.62,
    metalness: extras.metalness ?? 0.05,
    emissive: extras.emissive ?? 0x000000,
    emissiveIntensity: extras.emissiveIntensity ?? 0,
    transparent: Boolean(extras.transparent),
    opacity: extras.opacity ?? 1,
  })
  const item = new THREE.Mesh(geo, material)
  item.castShadow = true
  item.receiveShadow = true
  return item
}

function box(w, h, d, color, r = 0.04) {
  return mesh(new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2, h / 2, d / 2)), color)
}

function ball(radius, color, extras) {
  return mesh(new THREE.SphereGeometry(radius, 16, 12), color, extras)
}

function cyl(rt, rb, h, color) {
  return mesh(new THREE.CylinderGeometry(rt, rb, h, 14), color)
}

function shadowBlob(radius = 0.28) {
  const blob = new THREE.Mesh(
    new THREE.CircleGeometry(radius, 18),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.24 }),
  )
  blob.rotation.x = -Math.PI / 2
  blob.position.y = 0.025
  return blob
}

export function makePickle() {
  const root = new THREE.Group()
  root.name = 'pickle_001'
  const body = new THREE.Group()
  body.name = 'body'
  const torso = ball(0.28, '#6fbf4a')
  torso.scale.set(0.85, 1.35, 0.8)
  torso.position.y = 0.52
  const belly = ball(0.16, '#d7ef9a')
  belly.scale.set(0.9, 1.1, 0.5)
  belly.position.set(0, 0.46, 0.16)
  const head = new THREE.Group()
  head.name = 'head'
  head.position.y = 0.78
  const skull = ball(0.2, '#7dcc55')
  skull.scale.set(0.95, 1.05, 0.9)
  const eyeL = ball(0.055, '#1b2414')
  eyeL.position.set(-0.07, 0.03, 0.16)
  const eyeR = eyeL.clone()
  eyeR.position.x = 0.07
  const shineL = ball(0.016, '#ffffff')
  shineL.position.set(-0.055, 0.045, 0.195)
  const shineR = shineL.clone()
  shineR.position.x = 0.085
  const smile = mesh(new THREE.TorusGeometry(0.06, 0.012, 8, 12, Math.PI), '#2d4a22')
  smile.rotation.x = Math.PI
  smile.position.set(0, -0.05, 0.17)
  const cheekL = ball(0.03, '#f0a0a8')
  cheekL.position.set(-0.12, -0.02, 0.12)
  const cheekR = cheekL.clone()
  cheekR.position.x = 0.12
  head.add(skull, eyeL, eyeR, shineL, shineR, smile, cheekL, cheekR)

  const armL = new THREE.Group()
  armL.name = 'armL'
  armL.position.set(-0.26, 0.58, 0)
  const armLMesh = cyl(0.045, 0.05, 0.28, '#63b043')
  armLMesh.position.y = -0.12
  armL.add(armLMesh)
  const armR = new THREE.Group()
  armR.name = 'armR'
  armR.position.set(0.26, 0.58, 0)
  const armRMesh = cyl(0.045, 0.05, 0.28, '#63b043')
  armRMesh.position.y = -0.12
  armR.add(armRMesh)

  const legL = new THREE.Group()
  legL.name = 'legL'
  legL.position.set(-0.1, 0.28, 0)
  const legLMesh = cyl(0.05, 0.055, 0.26, '#4f9a38')
  legLMesh.position.y = -0.13
  const footL = box(0.12, 0.06, 0.16, '#3f7f2e', 0.02)
  footL.position.set(0, -0.26, 0.03)
  legL.add(legLMesh, footL)
  const legR = new THREE.Group()
  legR.name = 'legR'
  legR.position.set(0.1, 0.28, 0)
  const legRMesh = cyl(0.05, 0.055, 0.26, '#4f9a38')
  legRMesh.position.y = -0.13
  const footR = box(0.12, 0.06, 0.16, '#3f7f2e', 0.02)
  footR.position.set(0, -0.26, 0.03)
  legR.add(legRMesh, footR)

  body.add(torso, belly, head, armL, armR, legL, legR)
  root.add(shadowBlob(0.26), body)
  root.userData.rig = { body, head, armL, armR, legL, legR }
  return root
}

export function makeAlien() {
  const root = new THREE.Group()
  root.name = 'alien_001'
  const body = new THREE.Group()
  body.name = 'body'
  body.position.y = 0.28
  const torso = ball(0.3, '#7b6cff', { emissive: 0x4a3ad4, emissiveIntensity: 0.35 })
  torso.scale.set(1.05, 0.9, 1)
  torso.position.y = 0.28
  const belly = ball(0.18, '#c9c2ff', { emissive: 0x8f86ff, emissiveIntensity: 0.2 })
  belly.position.set(0, 0.22, 0.16)
  const eyeWhiteL = ball(0.11, '#f4f1ff')
  eyeWhiteL.position.set(-0.12, 0.36, 0.22)
  const eyeWhiteR = eyeWhiteL.clone()
  eyeWhiteR.position.x = 0.12
  const pupilL = ball(0.055, '#1a1430')
  pupilL.position.set(-0.12, 0.36, 0.3)
  const pupilR = pupilL.clone()
  pupilR.position.x = 0.12
  const glow = ball(0.34, '#9b8cff', { emissive: 0x7a6cff, emissiveIntensity: 0.55, transparent: true, opacity: 0.18 })
  glow.position.y = 0.3
  glow.castShadow = false
  body.add(torso, belly, eyeWhiteL, eyeWhiteR, pupilL, pupilR, glow)
  const blob = shadowBlob(0.22)
  blob.material.opacity = 0.16
  root.add(blob, body)
  root.userData.rig = { body, glow, torso }
  return root
}

export function makeBaseballCap() {
  const g = new THREE.Group()
  g.name = 'baseball_cap'
  const crown = ball(0.2, '#d64545')
  crown.scale.set(1, 0.7, 1)
  crown.position.y = 0.06
  const brim = cyl(0.24, 0.24, 0.03, '#b83333')
  brim.position.set(0, 0.01, 0.08)
  brim.scale.set(1, 1, 1.15)
  const button = ball(0.025, '#f2d36b')
  button.position.y = 0.16
  g.add(crown, brim, button)
  return g
}

export function makeSunglasses() {
  const g = new THREE.Group()
  g.name = 'sunglasses'
  const lensL = box(0.12, 0.07, 0.03, '#1b1b22', 0.02)
  lensL.position.x = -0.08
  const lensR = lensL.clone()
  lensR.position.x = 0.08
  const bridge = box(0.05, 0.02, 0.02, '#2a2a33', 0.008)
  g.add(lensL, lensR, bridge)
  return g
}

export function makeAntenna() {
  const g = new THREE.Group()
  g.name = 'alien_antenna'
  const stem = cyl(0.015, 0.02, 0.28, '#d7d0ff')
  stem.position.y = 0.14
  const tip = ball(0.055, '#ffe27a', { emissive: 0xffc84a, emissiveIntensity: 0.9 })
  tip.position.y = 0.3
  g.add(stem, tip)
  return g
}

export function makeAccessory(accessoryId) {
  if (accessoryId === 'baseball_cap') return makeBaseballCap()
  if (accessoryId === 'sunglasses') return makeSunglasses()
  if (accessoryId === 'alien_antenna') return makeAntenna()
  return null
}

export function makeCharacter(builder) {
  if (builder === 'alien') return makeAlien()
  return makePickle()
}
