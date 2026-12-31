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
    host.add(mesh)
  }
}

function setPicklePose(rig, anim, t) {
  if (!rig) return
  const swing = Math.sin(t * 8)
  if (anim === 'walk') {
    rig.legL.rotation.x = swing * 0.55
    rig.legR.rotation.x = -swing * 0.55
    rig.armL.rotation.x = -swing * 0.45
    rig.armR.rotation.x = swing * 0.45
    rig.body.position.y = Math.abs(swing) * 0.035
    rig.body.scale.set(1 + Math.abs(swing) * 0.03, 1 - Math.abs(swing) * 0.04, 1 + Math.abs(swing) * 0.03)
    rig.head.rotation.z = swing * 0.06
    rig.armR.rotation.z = 0
  } else if (anim === 'wave') {
    rig.legL.rotation.x = 0
    rig.legR.rotation.x = 0
    rig.armL.rotation.x = 0.1
    rig.armR.rotation.z = -2.2
    rig.armR.rotation.x = Math.sin(t * 10) * 0.35
    rig.body.position.y = Math.sin(t * 3) * 0.015
    rig.body.scale.set(1, 1, 1)
    rig.head.rotation.z = 0
  } else {
    rig.legL.rotation.x = 0
    rig.legR.rotation.x = 0
    rig.armL.rotation.x = Math.sin(t * 2) * 0.08
    rig.armR.rotation.x = -Math.sin(t * 2) * 0.08
    rig.armR.rotation.z = 0
    rig.body.position.y = Math.sin(t * 2.2) * 0.02
    rig.body.scale.set(1, 1, 1)
    rig.head.rotation.z = Math.sin(t * 1.6) * 0.04
  }
}

function setAlienPose(rig, anim, t, root) {
  if (!rig) return
  const hover = 0.28 + Math.sin(t * 2.4) * 0.06
  rig.body.position.y = hover
  if (anim === 'celebrate') {
    root.rotation.y += 0.08
    rig.body.position.y = hover + Math.abs(Math.sin(t * 8)) * 0.08
    rig.body.scale.set(1.04, 0.94, 1.04)
    rig.glow.material.emissiveIntensity = 0.9 + Math.sin(t * 10) * 0.3
    rig.torso.material.emissiveIntensity = 0.7
  } else if (anim === 'glide') {
    rig.body.scale.set(1, 1, 1)
    rig.body.rotation.y = Math.sin(t * 1.4) * 0.15
    rig.glow.material.emissiveIntensity = 0.5 + Math.sin(t * 3) * 0.15
    rig.torso.material.emissiveIntensity = 0.4
  } else {
    rig.body.scale.set(1, 1, 1)
    rig.body.rotation.y += 0.01
    rig.glow.material.emissiveIntensity = 0.45 + Math.sin(t * 2.5) * 0.2
    rig.torso.material.emissiveIntensity = 0.35 + Math.sin(t * 2.5) * 0.1
  }
}

export function createCharacterActor(characterId, accessories = []) {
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
    target: pickWanderTarget(),
    pauseUntil: 0,
    actUntil: 0,
    yaw,
  }
}

export function setActorLook(actor, characterId, accessories) {
  const next = createCharacterActor(characterId, accessories)
  next.root.position.copy(actor.root.position)
  next.yaw = actor.yaw
  next.root.rotation.y = actor.yaw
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
    setAlienPose(actor.root.userData.rig, actor.anim, t, actor.root)
    actor.root.position.y = 0
  } else {
    setPicklePose(actor.root.userData.rig, actor.anim, t)
    actor.root.position.y = 0
  }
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
