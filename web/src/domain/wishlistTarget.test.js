import test from 'node:test'
import assert from 'node:assert/strict'
import { ownedPileCounts } from '../../../shared/cakePiles.js'
import { pickWishlistTarget } from '../../../shared/wishlistTarget.js'

const aliases = { 'ball-cap': 'baseball-cap', 'chef-hat': 'snowflake-beanie' }

test('available cake counts follow the spendable wallet, not lifetime slices', () => {
  assert.deepEqual(ownedPileCounts(8, 7), { wallet: 8, cakes: 1, slices: 1, slicesPerCake: 7 })
  assert.deepEqual(ownedPileCounts(4, 7), { wallet: 4, cakes: 0, slices: 4, slicesPerCake: 7 })
  assert.deepEqual(ownedPileCounts(0, 7), { wallet: 0, cakes: 0, slices: 0, slicesPerCake: 7 })
  assert.equal(ownedPileCounts(25, 7).cakes, 3)
  assert.equal(ownedPileCounts(25, 7).slices, 4)
})

test('pinned wishlist keeps a real unowned store item', () => {
  const items = [
    { id: 'baseball-cap', name: 'Baseball Cap', owned: false, price: 2 },
    { id: 'nap-mask', name: 'Nap Mask', owned: false, price: 2 },
  ]
  const pick = pickWishlistTarget(items, 'nap-mask', {
    storeIds: ['baseball-cap', 'nap-mask'],
    aliases,
  })
  assert.equal(pick.pinned, true)
  assert.equal(pick.item.id, 'nap-mask')
})

test('pinned wishlist rejects ids that are not in the bakery store', () => {
  const items = [
    { id: 'ghost-hat', name: 'Ghost Hat', owned: false, price: 2 },
    { id: 'ball-cap', name: 'Baseball Cap', owned: false, price: 2 },
    { id: 'nap-mask', name: 'Nap Mask', owned: false, price: 2 },
  ]
  const pick = pickWishlistTarget(items, 'ghost-hat', {
    storeIds: ['baseball-cap', 'nap-mask'],
    aliases,
  })
  assert.equal(pick.pinned, false)
  assert.equal(pick.item.id, 'ball-cap')
})

test('owned or unknown pins fall back to a real unowned store item', () => {
  const items = [
    { id: 'snowflake-beanie', name: 'Snowflake Beanie', owned: true, price: 3 },
    { id: 'baseball-cap', name: 'Baseball Cap', owned: false, price: 2 },
  ]
  const ownedPin = pickWishlistTarget(items, 'snowflake-beanie', {
    storeIds: ['snowflake-beanie', 'baseball-cap'],
    aliases,
  })
  assert.equal(ownedPin.pinned, false)
  assert.equal(ownedPin.item.id, 'baseball-cap')

  const aliasPin = pickWishlistTarget(items, 'ball-cap', {
    storeIds: ['baseball-cap'],
    aliases,
  })
  assert.equal(aliasPin.pinned, true)
  assert.equal(aliasPin.item.id, 'baseball-cap')
})

test('wishlist card hides when no real store item is left', () => {
  const pick = pickWishlistTarget(
    [{ id: 'ghost-hat', name: 'Ghost Hat', owned: false, price: 2 }],
    'ghost-hat',
    { storeIds: ['baseball-cap'], aliases },
  )
  assert.equal(pick.item, null)
  assert.equal(pick.pinned, false)
})
