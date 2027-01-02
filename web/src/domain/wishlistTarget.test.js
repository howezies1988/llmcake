import test from 'node:test'
import assert from 'node:assert/strict'
import { ownedPileCounts } from '../../../shared/cakePiles.js'
import { bakeryStoreItems } from '../../../shared/bakeryStore.js'
import { pickWishlistTarget } from '../../../shared/wishlistTarget.js'

const aliases = { 'ball-cap': 'baseball-cap', 'chef-hat': 'snowflake-beanie' }

test('available cake counts follow the spendable wallet, not lifetime slices', () => {
  assert.deepEqual(ownedPileCounts(8, 7), { wallet: 8, cakes: 1, slices: 1, slicesPerCake: 7 })
  assert.deepEqual(ownedPileCounts(4, 7), { wallet: 4, cakes: 0, slices: 4, slicesPerCake: 7 })
  assert.deepEqual(ownedPileCounts(0, 7), { wallet: 0, cakes: 0, slices: 0, slicesPerCake: 7 })
  assert.equal(ownedPileCounts(25, 7).cakes, 3)
  assert.equal(ownedPileCounts(25, 7).slices, 4)
})

test('bakery store list keeps active catalog rows and drops inactive ones', () => {
  const store = bakeryStoreItems([
    { item_id: 'nap-mask', name: 'Nap Mask', price: 2, active: true },
    { item_id: 'ghost-hat', name: 'Ghost Hat', price: 2, active: false },
    { item_id: 'ball-cap', name: 'Baseball Cap', price: 2, active: 0 },
  ], aliases)
  assert.deepEqual(store.map((item) => item.id), ['nap-mask'])
})

test('pinned wishlist keeps a real unowned store item', () => {
  const items = bakeryStoreItems([
    { id: 'nap-mask', name: 'Nap Mask', owned: false, price: 2 },
    { id: 'snowflake-beanie', name: 'Snowflake Beanie', owned: false, price: 3 },
  ], aliases)
  const pick = pickWishlistTarget(items, 'snowflake-beanie', { aliases })
  assert.equal(pick.pinned, true)
  assert.equal(pick.item.id, 'snowflake-beanie')
})

test('wishlist ignores wardrobe-only items that the bakery store does not sell', () => {
  const wardrobeOnly = [
    { id: 'baseball-cap', name: 'Baseball Cap', owned: false, price: 2 },
    { id: 'ghost-hat', name: 'Ghost Hat', owned: false, price: 2, active: false },
  ]
  const store = bakeryStoreItems([
    { item_id: 'nap-mask', name: 'Nap Mask', owned: false, price: 2, active: true },
    { item_id: 'snowflake-beanie', name: 'Snowflake Beanie', owned: true, price: 3, active: true },
  ], aliases)
  const pick = pickWishlistTarget(store, 'ghost-hat', { aliases })
  assert.equal(pick.pinned, false)
  assert.equal(pick.item.id, 'nap-mask')
  assert.equal(wardrobeOnly.some((item) => item.id === pick.item.id), false)
})

test('owned or unknown pins fall back to a real unowned store item', () => {
  const items = bakeryStoreItems([
    { id: 'snowflake-beanie', name: 'Snowflake Beanie', owned: true, price: 3 },
    { id: 'nap-mask', name: 'Nap Mask', owned: false, price: 2 },
  ], aliases)
  const ownedPin = pickWishlistTarget(items, 'snowflake-beanie', { aliases })
  assert.equal(ownedPin.pinned, false)
  assert.equal(ownedPin.item.id, 'nap-mask')
})

test('wishlist card hides when no real store item is left', () => {
  const pick = pickWishlistTarget(
    bakeryStoreItems([{ id: 'ghost-hat', name: 'Ghost Hat', owned: false, price: 2, active: false }], aliases),
    'ghost-hat',
    { aliases },
  )
  assert.equal(pick.item, null)
  assert.equal(pick.pinned, false)
})
