import test from 'node:test'
import assert from 'node:assert/strict'
import { sliceLedger, slicesLabel } from './sliceLedger.js'

test('local /v1/bots rows report earned and spent', () => {
  assert.deepEqual(sliceLedger({ slices: 12, spent: 5, balance: 7 }), { earned: 12, spent: 5 })
})

test('zero spending is reported as 0, not missing', () => {
  assert.deepEqual(sliceLedger({ slices: 3, spent: 0 }), { earned: 3, spent: 0 })
})

test('public registry rows have earned slices and no spending', () => {
  assert.deepEqual(sliceLedger({ slice_count: 9, full_cakes: 1 }), { earned: 9, spent: null })
})

test('explicit earned and spent fields win', () => {
  assert.deepEqual(sliceLedger({ slices_earned: 4, slices: 99, slices_spent: 2, spent: 50 }), { earned: 4, spent: 2 })
})

test('missing or invalid values degrade safely', () => {
  assert.deepEqual(sliceLedger(null), { earned: 0, spent: null })
  assert.deepEqual(sliceLedger({ slices: 'x', spent: -1 }), { earned: 0, spent: null })
  assert.deepEqual(sliceLedger({ slices: '6', spent: '2' }), { earned: 6, spent: 2 })
})

test('labels pluralize', () => {
  assert.equal(slicesLabel(1, 'earned'), '1 slice earned')
  assert.equal(slicesLabel(0, 'spent'), '0 slices spent')
  assert.equal(slicesLabel(5), '5 slices')
})
