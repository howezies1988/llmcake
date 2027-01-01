import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  DEFAULT_LIGHTING_PRESET,
  LIGHTING_PRESETS,
  lightingPresetFromSearch,
  resolveLightingPreset,
} from './lightingPresets.js'

test('lighting presets are exactly the cozy default and the neutral smoke test', () => {
  assert.deepEqual(Object.keys(LIGHTING_PRESETS).sort(), ['cozy_bedroom', 'neutral_interior'])
  assert.equal(DEFAULT_LIGHTING_PRESET, 'cozy_bedroom')
  assert.equal(resolveLightingPreset('neutral_interior'), 'neutral_interior')
  assert.equal(resolveLightingPreset('nope'), 'cozy_bedroom')
  assert.equal(LIGHTING_PRESETS.cozy_bedroom.lamps.length, 2)
  assert.equal(LIGHTING_PRESETS.neutral_interior.lamps.length, 2)
  assert.notEqual(LIGHTING_PRESETS.cozy_bedroom.sun.color, LIGHTING_PRESETS.neutral_interior.sun.color)
})

test('the lighting query selects a preset from the page or the room hash', () => {
  assert.equal(lightingPresetFromSearch('?lighting=neutral_interior', ''), 'neutral_interior')
  assert.equal(lightingPresetFromSearch('', '#/room?fixture=1&lighting=neutral_interior'), 'neutral_interior')
  assert.equal(lightingPresetFromSearch('', '#/room?fixture=1'), 'cozy_bedroom')
})
