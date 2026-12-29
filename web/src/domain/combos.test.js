import assert from 'node:assert/strict'
import test from 'node:test'
import { comboChipForItem, comboComplete, presentCombos, progressCombos } from './combos.js'

const combos = [
  {
    id: 'royal_bakery',
    name: 'Royal Bakery',
    kind: 'outfit',
    room_affinity: 'kitchen',
    require: { hat: ['crown'], eyewear: ['gold-monocle'], hand: ['matcha-cake'] },
    reward: { badge: 'Patisserie Sovereign', aura: 'gold_crown', fx: 'crown_glint' },
  },
  {
    id: 'boba_flight',
    name: 'Boba Flight',
    kind: 'owned',
    items: ['coffee-boba', 'mango-boba', 'matcha-boba', 'taro-boba'],
    count: 3,
    reward: { badge: 'Boba Fan', aura: 'pearl_pop', fx: 'pearl_pop' },
  },
]

test('outfit combo needs hat eyewear and hand', () => {
  assert.equal(comboComplete(combos[0], [], ['crown', 'gold-monocle'], 'kitchen', {}), false)
  assert.equal(comboComplete(combos[0], [], ['crown', 'gold-monocle', 'matcha-cake'], 'kitchen', {}), true)
})

test('owned combo uses count threshold', () => {
  const rows = progressCombos(combos, ['coffee-boba', 'mango-boba', 'matcha-boba'], [], '', {})
  const boba = rows.find((row) => row.id === 'boba_flight')
  assert.equal(boba.complete, true)
})

test('presentCombos toggles aura', () => {
  const on = presentCombos(combos, ['coffee-boba', 'mango-boba', 'matcha-boba'], [], '', 'boba_flight', true, {})
  assert.equal(on.badge, 'Boba Fan')
  assert.equal(on.activeAura, 'pearl_pop')
})

const chipCombos = [
  {
    id: 'midnight_study',
    name: 'Midnight Study',
    kind: 'outfit',
    require: { hat: ['snowflake-beanie'], eyewear: ['round-glasses'], hand: ['coffee-boba'] },
    reward: { badge: 'Night Owl', aura: 'lamp_halo', fx: 'lamp_mote' },
  },
  {
    id: 'boba_flight',
    name: 'Boba Flight',
    kind: 'owned',
    items: ['coffee-boba', 'mango-boba', 'matcha-boba'],
    count: 3,
    reward: { badge: 'Boba Fan', aura: 'pearl_pop', fx: 'pearl_pop' },
  },
  {
    id: 'boba_completionist',
    name: 'Boba Completionist',
    kind: 'owned',
    items: ['coffee-boba', 'mango-boba', 'matcha-boba'],
    count: 3,
    reward: { badge: 'Tapioca Legend', aura: 'milky_swirl', fx: 'milky_swirl' },
  },
]

test('combo chip picks the incomplete combo closest to completion', () => {
  const chip = comboChipForItem(chipCombos, ['coffee-boba', 'mango-boba'], 'coffee-boba')
  assert.equal(chip.id, 'boba_flight')
  assert.equal(chip.label, 'Boba Flight · 2/3 +2')
  assert.equal(chip.rows.length, 3)
})

test('legacy catalog ids still match renamed combo items', () => {
  const chip = comboChipForItem(chipCombos, ['boba_coffee', 'boba_mango'], 'boba_coffee')
  assert.equal(chip.id, 'boba_flight')
  assert.equal(chip.owned, 2)
  assert.equal(comboComplete(chipCombos[0], [], ['chef-hat', 'round-glasses', 'boba_coffee'], 'bedroom', {
    'chef-hat': 'hair',
    'round-glasses': 'eyewear',
    boba_coffee: 'held_prop',
  }), true)
})

test('combo chip shows a completed combo when every match is done', () => {
  const chip = comboChipForItem(
    chipCombos,
    ['coffee-boba', 'mango-boba', 'matcha-boba'],
    'coffee-boba',
    ['snowflake-beanie', 'round-glasses', 'coffee-boba'],
    'bedroom',
    { 'snowflake-beanie': 'hair', 'round-glasses': 'eyewear', 'coffee-boba': 'held_prop' },
  )
  assert.equal(chip.complete, true)
  assert.equal(chip.extra, 2)
  assert.match(chip.label, /\+2$/)
})
