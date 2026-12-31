import * as THREE from 'three'
import { getAccessory, getCharacter } from './definitions.js'
import { makeAccessory, makeCharacter } from './models.js'
import { nearestWalkable, pickWanderTarget, stepToward } from './wander.js'

function applyAttachment(object, point) {
  object.position.set(...point.position)
  object.rotation.set(...point.rotation)
  object.scale.set(...point.scale)
}

function clearAccessories(root) {
  const doomed = []
  root.traverse((node) => {
    if (node.userData && node.userData.accessory) doomed.push(node)
  })
  for (const node of doomed) {
    if (node.parent) node.parent.remove(node)
  }
}

export function attachAccessories(root, character, accessoryIds) {
  clearAccessories(root)
  const host = (root.userData.rig && root.userData.rig.body) || root
  for (const id of accessoryIds || []) {
    const accessory = getAccessory(id)
    const point = accessory && character.attachment_points[accessory.attach]
    const mesh = accessory && makeAccessory(id)
    if (!mesh || !point) continue
    mesh.userData.accessory = id
    applyAttachment(mesh, point)
    mesh.userData.basePosition = mesh.position.clone()
    mesh.userData.baseRotation = mesh.rotation.clone()
    host.add(mesh)
  }
}

function blinkAmount(t) {
  const cycle = t % 3.6
  if (cycle < 3.38) return 1
  const u = (cycle - 3.38) / 0.22
  return u < 0.5 ? 1 - u * 1.7 : 0.15 + (u - 0.5) * 1.7
}

function setBlink(rig, t, names) {
  const open = Math.max(0.08, blinkAmount(t))
  for (const name of names) {
    if (rig[name]) rig[name].scale.y = (rig[name].userData.baseScaleY || rig[name].scale.y) * open
  }
}

function rememberEyeScale(rig, names) {
  for (const name of names) {
    if (rig[name] && rig[name].userData.baseScaleY == null) {
      rig[name].userData.baseScaleY = rig[name].scale.y
    }
  }
}

function setPicklePose(rig, anim, t, stride) {
  if (!rig) return
  const swing = Math.sin(stride)
  const breath = Math.sin(t * 2.15)
  rememberEyeScale(rig, ['eyeL', 'eyeR'])
  setBlink(rig, t, ['eyeL', 'eyeR'])
  if (anim === 'walk') {
    rig.legL.rotation.x = swing * 0.42
    rig.legR.rotation.x = -swing * 0.42
    rig.armL.rotation.x = -swing * 0.32
    rig.armR.rotation.x = swing * 0.32
    rig.body.position.y = Math.abs(swing) * 0.012
    rig.body.scale.set(1, 1, 1)
    rig.head.rotation.z = swing * 0.03
    rig.armR.rotation.z = 0
  } else if (anim === 'wave') {
    rig.legL.rotation.x = 0
    rig.legR.rotation.x = 0
    rig.armL.rotation.x = 0.08
    rig.armR.rotation.z = -2.05
    rig.armR.rotation.x = Math.sin(t * 10) * 0.28
    rig.body.position.y = Math.sin(t * 3) * 0.008
    rig.body.scale.set(1, 1 + breath * 0.012, 1)
    rig.head.rotation.z = 0
  } else {
    rig.legL.rotation.x = 0
    rig.legR.rotation.x = 0
    rig.armL.rotation.x = Math.sin(t * 2) * 0.05
    rig.armR.rotation.x = -Math.sin(t * 2) * 0.05
    rig.armR.rotation.z = 0
    rig.body.position.y = breath * 0.01
    rig.body.scale.set(1 + breath * 0.008, 1 + breath * 0.016, 1 + breath * 0.008)
    rig.head.rotation.z = Math.sin(t * 1.6) * 0.02
  }
}

function setAlienPose(rig, anim, t, root, hoverBase) {
  if (!rig) return
  const hover = hoverBase + Math.sin(t * 2.4) * 0.045
  const breath = Math.sin(t * 2.05)
  rememberEyeScale(rig, ['eyeL', 'eyeR'])
  setBlink(rig, t, ['eyeL', 'eyeR'])
  rig.body.position.y = hover
  rig.body.scale.set(1 + breath * 0.01, 1 + breath * 0.018, 1 + breath * 0.01)
  if (rig.visor) {
    rig.visor.material.emissiveIntensity = 0.7 + Math.sin(t * 2.2) * 0.12
  }
  if (anim === 'celebrate') {
    root.rotation.y += 0.08
    rig.body.position.y = hover + Math.abs(Math.sin(t * 8)) * 0.06
    rig.body.scale.set(1.03, 0.96, 1.03)
    rig.glow.material.emissiveIntensity = 1.05 + Math.sin(t * 10) * 0.25
  } else if (anim === 'glide') {
    rig.body.rotation.y = Math.sin(t * 1.4) * 0.12
    rig.glow.material.emissiveIntensity = 0.62 + Math.sin(t * 3) * 0.12
  } else {
    rig.body.rotation.y = t * 0.28
    rig.glow.material.emissiveIntensity = 0.55 + Math.sin(t * 2.5) * 0.1
  }
}

export function createCharacterActor(characterId, accessories = [], rng = Math.random) {
  const character = getCharacter(characterId) || getCharacter('pickle_001')
  const root = makeCharacter(character.builder)
  root.scale.setScalar(character.scale)
  attachAccessories(root, character, accessories)
  const start = nearestWalkable(0.2, 1.55)
  root.position.set(start.x, 0, start.z)
  const yaw = Math.PI * 0.28
  root.rotation.y = yaw
  return {
    character,
    root,
    accessories: [...accessories],
    anim: character.rig_type === 'floating' ? 'hover' : 'idle',
    target: pickWanderTarget(rng),
    pauseUntil: 0.25,
    actUntil: 0,
    yaw,
    stride: 0,
  }
}

function applyAccessoryLag(actor, t) {
  const host = (actor.root.userData.rig && actor.root.userData.rig.body) || actor.root
  const moving = actor.anim === 'walk' || actor.anim === 'glide' || actor.anim === 'celebrate'
  host.traverse((node) => {
    if (!node.userData || !node.userData.accessory || !node.userData.basePosition) return
    const lag = Math.sin(t * 2.15 - 0.42)
    node.position.copy(node.userData.basePosition)
    node.rotation.copy(node.userData.baseRotation)
    node.position.y += lag * (moving ? 0.018 : 0.008)
    node.rotation.z += lag * (moving ? 0.08 : 0.035)
  })
}

function scaleContact(actor) {
  const blob = actor.root.userData.contact
  if (!blob) return
  const moving = actor.anim === 'walk' || actor.anim === 'glide'
  const hover = actor.character.rig_type === 'floating' ? 0.9 : 1
  blob.scale.setScalar((moving ? 0.92 : 1) * hover)
}

export function setActorLook(actor, characterId, accessories, rng = Math.random) {
  const next = createCharacterActor(characterId, accessories, rng)
  next.root.position.copy(actor.root.position)
  next.yaw = actor.yaw
  next.root.rotation.y = actor.yaw
  next.target = actor.target
  next.pauseUntil = actor.pauseUntil
  next.actUntil = actor.actUntil
  return next
}

export function updateActor(actor, t, dt, rng = Math.random) {
  const pos = { x: actor.root.position.x, z: actor.root.position.z, yaw: actor.yaw }
  if (t < actor.actUntil) {
    actor.anim = actor.character.rig_type === 'floating' ? 'celebrate' : 'wave'
  } else if (t < actor.pauseUntil) {
    actor.anim = actor.character.rig_type === 'floating' ? 'hover' : 'idle'
  } else {
    const speed = actor.character.rig_type === 'floating' ? 0.72 : 0.62
    const step = stepToward(pos, actor.target, speed, dt)
    if (actor.character.rig_type !== 'floating') {
      // Cadence tracks ground speed so the longer legs do not skate.
      actor.stride = (actor.stride || 0) + speed * dt * 9.2
    }
    actor.root.position.x = step.x
    actor.root.position.z = step.z
    actor.yaw = step.yaw
    actor.root.rotation.y = actor.yaw
    actor.anim = actor.character.rig_type === 'floating' ? 'glide' : 'walk'
    if (step.arrived) {
      actor.pauseUntil = t + 1.1 + rng() * 1.4
      if (rng() < 0.45) actor.actUntil = actor.pauseUntil
      actor.target = pickWanderTarget(rng)
      actor.anim = actor.character.rig_type === 'floating' ? 'hover' : 'idle'
    }
  }

  if (actor.character.rig_type === 'floating') {
    setAlienPose(actor.root.userData.rig, actor.anim, t, actor.root, actor.character.hover || 0.34)
    actor.root.position.y = 0
  } else {
    setPicklePose(actor.root.userData.rig, actor.anim, t, actor.stride || 0)
    actor.root.position.y = 0
  }
  applyAccessoryLag(actor, t)
  scaleContact(actor)
}

export function sendActorTo(actor, x, z) {
  actor.target = nearestWalkable(x, z)
  actor.pauseUntil = 0
  actor.actUntil = 0
}

export function floorPointFromPointer(event, canvas, camera) {
  const rect = canvas.getBoundingClientRect()
  const ndc = new THREE.Vector2(
    ((event.clientX - rect.left) / rect.width) * 2 - 1,
    -((event.clientY - rect.top) / rect.height) * 2 + 1,
  )
  const raycaster = new THREE.Raycaster()
  raycaster.setFromCamera(ndc, camera)
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)
  const hit = new THREE.Vector3()
  if (!raycaster.ray.intersectPlane(plane, hit)) return null
  return { x: hit.x, z: hit.z }
}
