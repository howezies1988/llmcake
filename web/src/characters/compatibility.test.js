import { test } from 'node:test'
import assert from 'node:assert/strict'
import { CHARACTERS, getCharacter, listCharacters } from './definitions.js'
import { canEquip, compatibilityMessage, equipAccessory, sanitizeLook } from './compatibility.js'
import { readLook, saveLook } from './persistence.js'
import { isWalkable, pickWanderTarget, stepToward } from './wander.js'

test('character definitions stay data-driven and distinct', () => {
  const pickle = getCharacter('pickle_001')
  const alien = getCharacter('alien_001')
  assert.equal(pickle.name, 'Slime')
  assert.equal(pickle.builder, 'slime')
  assert.equal(pickle.rig_type, 'skinned_blob')
  assert.equal(alien.rig_type, 'small_biped')
  assert.deepEqual(pickle.animations, ['idle', 'hop', 'flinch', 'wave', 'celebrate'])
  assert.deepEqual(alien.animations, ['idle', 'walk', 'wave'])
  assert.equal(alien.hover, 0)
  assert.equal(listCharacters().length, 2)
  assert.ok(pickle.attachment_points.head)
  assert.ok(pickle.attachment_points.face)
  assert.ok(alien.attachment_points.face)
  assert.notEqual(CHARACTERS.pickle_001.builder, CHARACTERS.alien_001.builder)
})

test('compatibility rejects the wrong accessory without changing the look', () => {
  assert.equal(canEquip('pickle_001', 'baseball_cap'), false)
  assert.equal(canEquip('pickle_001', 'sunglasses'), true)
  assert.equal(canEquip('pickle_001', 'utility_vest'), false)
  assert.equal(canEquip('pickle_001', 'headphones'), true)
  assert.equal(canEquip('alien_001', 'headphones'), true)
  assert.equal(canEquip('alien_001', 'alien_antenna'), true)
  assert.equal(canEquip('alien_001', 'utility_vest'), false)
  assert.equal(canEquip('alien_001', 'sunglasses'), true)
  assert.equal(canEquip('pickle_001', 'alien_antenna'), false)
  assert.equal(canEquip('alien_001', 'baseball_cap'), false)
  assert.match(compatibilityMessage('pickle_001', 'alien_antenna'), /antenna/i)
  assert.match(compatibilityMessage('pickle_001', 'baseball_cap'), /cap/i)
  assert.match(compatibilityMessage('pickle_001', 'utility_vest'), /vest/i)
  const rejected = equipAccessory('alien_001', ['sunglasses'], 'baseball_cap')
  assert.equal(rejected.ok, false)
  assert.deepEqual(rejected.equipped, ['sunglasses'])
  assert.deepEqual(sanitizeLook('pickle_001', ['baseball_cap', 'alien_antenna', 'utility_vest', 'sunglasses']).accessories, ['sunglasses'])
  assert.deepEqual(sanitizeLook('alien_001', ['headphones', 'baseball_cap']).accessories, ['headphones'])
})

test('saved looks round-trip through local storage', () => {
  const store = {
    data: {},
    getItem(key) { return this.data[key] ?? null },
    setItem(key, value) { this.data[key] = String(value) },
  }
  const saved = saveLook('chatgpt-3kgc1j', {
    character_id: 'alien_001',
    accessories: ['alien_antenna', 'sunglasses', 'baseball_cap'],
  }, store)
  assert.equal(saved.character_id, 'alien_001')
  assert.deepEqual(saved.accessories, ['alien_antenna', 'sunglasses'])
  const loaded = readLook('chatgpt-3kgc1j', store)
  assert.deepEqual(loaded, saved)
  assert.equal(readLook('other-bot', store).character_id, 'pickle_001')
  const picklePhones = saveLook('pickle-phones', {
    character_id: 'pickle_001',
    accessories: ['headphones', 'sunglasses'],
  }, store)
  assert.deepEqual(picklePhones.accessories, ['headphones', 'sunglasses'])
  assert.deepEqual(readLook('pickle-phones', store), picklePhones)
})

test('wander stays on open floor and moves toward a target', () => {
  assert.equal(isWalkable(0.2, 1.6), true)
  assert.equal(isWalkable(0.15, -1.55), false)
  const target = pickWanderTarget(() => 0.5)
  assert.equal(isWalkable(target.x, target.z), true)
  const stepped = stepToward({ x: 0.2, z: 1.6, yaw: 0 }, { x: 1.2, z: 1.6 }, 0.8, 0.25)
  assert.ok(stepped.x > 0.2)
  assert.equal(stepped.arrived, false)
})
