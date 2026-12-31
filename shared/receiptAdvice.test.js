import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { actionableUnplaced, mixCatalogPreview, pickReceiptGoal, steerPreviewTowardCombo } from './receiptAdvice.js'

describe('receipt advice', () => {
  it('drops same-slot swap leftovers from the ready-to-place list', () => {
    const placed = [
      { item_id: 'cowboy-hat', slot: 'head', category: 'outfits_hats' },
      { item_id: 'banana-milk', slot: 'hand', category: 'desk_objects' },
    ]
    const unplaced = [
      { item_id: 'baseball-cap', slot: 'head', category: 'outfits_hats' },
      { item_id: 'almond-milk', slot: 'hand', category: 'desk_objects' },
      { item_id: 'window', slot: 'furniture:window', category: 'furniture' },
    ]
    assert.deepEqual(actionableUnplaced(unplaced, placed).map((it) => it.item_id), ['window'])
  })

  it('mixes categories and changes with the receipt seed', () => {
    const rows = [
      { item_id: 'nap-mask', category: 'outfits_hats', price: 2 },
      { item_id: 'round-glasses', category: 'outfits_hats', price: 2 },
      { item_id: 'almond-milk', category: 'desk_objects', price: 3 },
      { item_id: 'apple', category: 'hobbies', price: 3 },
    ]
    const a = mixCatalogPreview(rows, 'receipt-1', 3).map((it) => it.item_id)
    const b = mixCatalogPreview(rows, 'receipt-2', 3).map((it) => it.item_id)
    assert.equal(a.length, 3)
    assert.equal(new Set(a.map((id) => rows.find((row) => row.item_id === id).category)).size >= 2, true)
    assert.notDeepEqual(a, b)
  })

  it('sets a savings goal for room furniture the bot cannot afford yet', () => {
    const goal = pickReceiptGoal({
      balance: 6,
      rank: 2,
      ownedIds: ['kitchen', 'baseball-cap'],
      rooms: ['kitchen'],
      theme: 'cozy winter',
      catalog: [
        { item_id: 'window', name: 'Window', price: 22, category: 'furniture', min_rank: 1, rooms: ['kitchen'] },
        { item_id: 'sofa', name: 'Sofa', price: 36, category: 'furniture', min_rank: 1, rooms: ['living_room'] },
      ],
    })
    assert.equal(goal.kind, 'save')
    assert.equal(goal.item_id, 'window')
    assert.equal(goal.slices_needed, 16)
    assert.match(goal.text, /Save 16 more slices for a Window in your kitchen/)
  })

  it('names the closest combo, what is owned, and what is still missing', () => {
    const combos = [
      {
        id: 'diner_shift',
        name: 'Diner Shift',
        kind: 'outfit',
        room_affinity: 'kitchen',
        require: { hat: ['baseball-cap'], eyewear: ['diner-aviators'], hand: ['espresso-coffee', 'cola'] },
      },
      {
        id: 'garden_elf',
        name: 'Garden Elf',
        kind: 'outfit',
        room_affinity: 'living_room',
        require: { hat: ['elf-hat'], eyewear: ['safety-goggles'], hand: ['watering-can', 'apple'] },
      },
    ]
    const catalog = [
      { item_id: 'baseball-cap', name: 'Baseball Cap', price: 2, min_rank: 1, slot: 'head' },
      { item_id: 'diner-aviators', name: 'Diner Aviators', price: 9, min_rank: 3, slot: 'eyewear' },
      { item_id: 'espresso-coffee', name: 'Espresso Coffee', price: 3, min_rank: 1, slot: 'hand' },
      { item_id: 'cola', name: 'Cola', price: 3, min_rank: 1, slot: 'hand' },
      { item_id: 'elf-hat', name: 'Elf Hat', price: 5, min_rank: 2, slot: 'head' },
      { item_id: 'safety-goggles', name: 'Safety Goggles', price: 6, min_rank: 2, slot: 'eyewear' },
      { item_id: 'watering-can', name: 'Watering Can', price: 3, min_rank: 1, slot: 'hand' },
      { item_id: 'apple', name: 'Apple', price: 3, min_rank: 1, slot: 'hand' },
    ]
    const goal = pickReceiptGoal({
      balance: 6,
      rank: 2,
      ownedIds: ['baseball-cap'],
      rooms: ['kitchen'],
      combos,
      catalog,
    })
    assert.equal(goal.combo_name, 'Diner Shift')
    assert.match(goal.text, /Diner Shift: have Baseball Cap/)
    assert.match(goal.text, /Espresso Coffee \(3 slices\)|Cola \(3 slices\)/)
    assert.equal(goal.missing_ids.includes('espresso-coffee') || goal.missing_ids.includes('cola'), true)
    assert.equal(goal.missing_ids.includes('diner-aviators'), false)
  })

  it('steers the shop preview toward missing combo pieces the bot can buy', () => {
    const rows = [
      { item_id: 'nap-mask', category: 'outfits_hats', price: 2 },
      { item_id: 'espresso-coffee', category: 'desk_objects', price: 3 },
      { item_id: 'apple', category: 'hobbies', price: 3 },
    ]
    const preview = steerPreviewTowardCombo(rows, ['espresso-coffee'], 'claim-1', 3).map((it) => it.item_id)
    assert.equal(preview[0], 'espresso-coffee')
  })
})
