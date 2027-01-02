import test from 'node:test'
import assert from 'node:assert/strict'
import {
  MAX_PILES,
  PILE_CAP,
  buildCakePiles,
  flavorFor,
  itemJitter,
  ownedPileCounts,
} from '../../../shared/cakePiles.js'

function kinds(pile) {
  return pile.items.map((item) => item.kind)
}

function assertSlicesOnlyOnTop(piles) {
  for (const pile of piles) {
    let seenSlice = false
    for (const item of pile.items) {
      if (item.kind === 'slice') seenSlice = true
      else assert.equal(seenSlice, false, 'a cake sat on top of a slice')
    }
    assert.equal(pile.items.length <= PILE_CAP, true)
  }
}

test('pile counts follow the wallet and seven slices to a cake', () => {
  assert.deepEqual(ownedPileCounts(0), { wallet: 0, cakes: 0, slices: 0, slicesPerCake: 7 })
  assert.deepEqual(ownedPileCounts(3), { wallet: 3, cakes: 0, slices: 3, slicesPerCake: 7 })
  assert.deepEqual(ownedPileCounts(7), { wallet: 7, cakes: 1, slices: 0, slicesPerCake: 7 })
  assert.deepEqual(ownedPileCounts(9), { wallet: 9, cakes: 1, slices: 2, slicesPerCake: 7 })
  assert.deepEqual(ownedPileCounts(25), { wallet: 25, cakes: 3, slices: 4, slicesPerCake: 7 })
})

test('piles put cakes under slices and disappear at zero', () => {
  assert.equal(PILE_CAP, 3)
  assert.equal(MAX_PILES, 5)
  assert.deepEqual(buildCakePiles({ balance: 0, botId: 'baker' }), [])

  const slicesOnly = buildCakePiles({ balance: 3, botId: 'baker', room: 'none' })
  assert.equal(slicesOnly.length, 1)
  assert.deepEqual(kinds(slicesOnly[0]), ['slice', 'slice', 'slice'])

  const cakesOnly = buildCakePiles({ balance: 14, botId: 'baker', room: 'none' })
  assert.equal(cakesOnly.flatMap((pile) => pile.items).every((item) => item.kind === 'cake'), true)
  assert.equal(cakesOnly.flatMap((pile) => pile.items).length, 2)

  const mixed = buildCakePiles({ balance: 9, botId: 'baker', room: 'kitchen' })
  assert.deepEqual(kinds(mixed[0]), ['cake', 'slice', 'slice'])
  assertSlicesOnlyOnTop(mixed)

  const tall = buildCakePiles({ balance: 25, botId: 'baker', room: 'kitchen' })
  assert.deepEqual(tall.map(kinds), [
    ['cake', 'cake', 'cake'],
    ['slice', 'slice', 'slice'],
    ['slice'],
  ])
  assertSlicesOnlyOnTop(tall)
})

test('leftover slices sit on one pile top when there is room', () => {
  const roomy = buildCakePiles({ balance: 30, botId: 'baker', room: 'kitchen' })
  assert.equal(ownedPileCounts(30).cakes, 4)
  assert.equal(ownedPileCounts(30).slices, 2)
  assert.deepEqual(roomy.map(kinds), [
    ['cake', 'cake', 'cake'],
    ['cake', 'slice', 'slice'],
  ])
  assertSlicesOnlyOnTop(roomy)
})

test('large counts stay within the pile cap and shrink back to nothing', () => {
  const large = buildCakePiles({ balance: 200, botId: 'baker', room: 'kitchen' })
  assert.equal(large.length, 5)
  assert.equal(large.every((pile) => pile.items.length <= 3), true)
  assert.equal(large.flatMap((pile) => pile.items).length, 15)
  assert.equal(large[0].items[0].kind, 'cake')
  assertSlicesOnlyOnTop(large)

  const spent = buildCakePiles({ balance: 2, botId: 'baker', room: 'kitchen' })
  assert.equal(spent.flatMap((pile) => pile.items).length, 2)
  assert.deepEqual(buildCakePiles({ balance: 0, botId: 'baker', room: 'kitchen' }), [])
})

test('flavors, jitter, and pile spots stay stable for the same bot', () => {
  assert.equal(flavorFor('cone-bot', 0), flavorFor('cone-bot', 0))
  assert.notEqual(flavorFor('cone-bot', 0), flavorFor('cone-bot', 1))
  assert.equal(itemJitter('cone-bot', 0), itemJitter('cone-bot', 0))
  assert.notEqual(itemJitter('cone-bot', 0), 0)
  const first = buildCakePiles({ balance: 9, botId: 'cone-bot', room: 'kitchen' })
  const second = buildCakePiles({ balance: 9, botId: 'cone-bot', room: 'kitchen' })
  assert.deepEqual(first, second)
  assert.equal(first[0].items.every((item) => Number.isInteger(item.jitter) && item.jitter !== 0), true)
  assert.ok(Math.abs(first[0].items[0].jitter) <= 3)

  const split = buildCakePiles({ balance: 25, botId: 'cone-bot', room: 'kitchen' })
  assert.equal(split.length, 3)
  assert.ok(Math.abs(split[0].left - split[1].left) >= 10 || Math.abs(split[0].bottom - split[1].bottom) >= 18)
})

test('kitchen piles stay off the dining table and the walk spot', () => {
  const furniture = [
    { width: 96, height: 96, slots: { kitchen: { left: 22, top: 59.5, width: 11, height: 18.5, bottom_y: 78, anchor: 'bottom' } } },
    { width: 48, height: 96, slots: { kitchen: { left: 33, top: 60, width: 5.5, height: 20, bottom_y: 80, anchor: 'bottom' } } },
    { width: 48, height: 75, slots: { kitchen: { left: 24.5, top: 70, width: 6, height: 16, bottom_y: 86, anchor: 'bottom' } } },
    { width: 72, height: 168, slots: { kitchen: { left: 0, top: 70.5, width: 5, height: 29.5, bottom_y: 100, anchor: 'bottom' } } },
    { fixture: true, width: 144, height: 96, slots: { kitchen: { left: 61, top: 60.5, width: 18, height: 21.5, anchor: 'center' } } },
  ]
  const layout = { avatar: { left: 70, bottom_y: 80 } }
  const piles = buildCakePiles({ balance: 25, botId: 'default', room: 'kitchen', furniture, layout })
  assert.equal(piles.length, 3)
  for (const pile of piles) {
    assert.ok(pile.left > 12, `pile at ${pile.left} sits on the fridge`)
    assert.ok(pile.bottom >= 66, `pile at ${pile.bottom} is not on the floor`)
    assert.ok(Math.abs(pile.left - 70) >= 12 || Math.abs(pile.bottom - 80) >= 16)
    assert.equal(pile.left > 70 && pile.bottom > 74, false)
  }

  const crowded = buildCakePiles({ balance: 200, botId: 'default', room: 'kitchen', furniture, layout })
  assert.equal(crowded.length, 5)
  for (const pile of crowded) {
    assert.ok(pile.left > 12, `pile at ${pile.left} sits on the fridge`)
    assert.ok(Math.abs(pile.left - 70) >= 12 || Math.abs(pile.bottom - 80) >= 16)
    assert.equal(pile.left > 70 && pile.bottom > 74, false)
  }
})
