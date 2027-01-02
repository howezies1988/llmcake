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
import { placeArcadeMachines } from '../../../shared/arcadeMachine.js'

function kinds(pile) {
  return pile.items.map((item) => item.kind)
}

function assertSlicesOnlyOnTop(piles) {
  const cakes = piles.flatMap((pile) => pile.items).filter((item) => item.kind === 'cake').length
  for (const pile of piles) {
    let seenSlice = false
    let cakeCount = 0
    let sliceCount = 0
    for (const item of pile.items) {
      if (item.kind === 'slice') {
        seenSlice = true
        sliceCount += 1
      } else {
        assert.equal(seenSlice, false, 'a cake sat on top of a slice')
        cakeCount += 1
      }
    }
    assert.equal(cakeCount <= PILE_CAP, true)
    if (cakes > 0) {
      assert.equal(cakeCount > 0, true, 'a slice-only pile appeared while cakes were showing')
      assert.equal(sliceCount <= 2, true)
    } else {
      assert.equal(pile.items.length <= PILE_CAP, true)
    }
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
  assert.equal(ownedPileCounts(25).cakes, 3)
  assert.equal(ownedPileCounts(25).slices, 4)
  assert.deepEqual(tall.map(kinds), [
    ['cake', 'cake', 'cake', 'slice', 'slice'],
  ])
  assert.equal(tall.flatMap((pile) => pile.items).filter((item) => item.kind === 'cake').length, 3)
  assert.equal(tall.flatMap((pile) => pile.items).filter((item) => item.kind === 'slice').length, 2)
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
  assert.equal(large.every((pile) => pile.items.filter((item) => item.kind === 'cake').length <= 3), true)
  assert.equal(large.flatMap((pile) => pile.items).filter((item) => item.kind === 'cake').length, 15)
  assert.equal(large.flatMap((pile) => pile.items).filter((item) => item.kind === 'slice').length, 2)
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

  const split = buildCakePiles({ balance: 30, botId: 'cone-bot', room: 'kitchen' })
  assert.equal(split.length, 2)
  assert.ok(Math.abs(split[0].left - split[1].left) >= 9 || Math.abs(split[0].bottom - split[1].bottom) >= 18)
})

test('kitchen piles stay off the dining table, chairs, and the walk spot', () => {
  const furniture = [
    { id: 'stairs-left', width: 93, height: 201, slots: { kitchen: { left: 0, top: 18, width: 10.5, height: 42, bottom_y: 60, anchor: 'bottom' } } },
    { id: 'refrigerator', width: 96, height: 183, slots: { kitchen: { left: 44, top: 22, width: 11, height: 38, bottom_y: 60, anchor: 'bottom' } } },
    { id: 'sink-cabinet', width: 90, height: 141, slots: { kitchen: { left: 55.5, top: 26.5, width: 11, height: 28.5, bottom_y: 55, anchor: 'bottom' } } },
    { id: 'stove-oven', width: 96, height: 126, slots: { kitchen: { left: 66.5, top: 29.5, width: 10.5, height: 25.5, bottom_y: 55, anchor: 'bottom' } } },
    { id: 'dining-table-kitchen', width: 96, height: 96, slots: { kitchen: { left: 22, top: 59.5, width: 11, height: 18.5, bottom_y: 78, anchor: 'bottom' } } },
    { id: 'chair-left', width: 48, height: 96, slots: { kitchen: { left: 16.5, top: 60, width: 5.5, height: 20, bottom_y: 80, anchor: 'bottom' } } },
    { id: 'chair-right', width: 48, height: 96, slots: { kitchen: { left: 33, top: 60, width: 5.5, height: 20, bottom_y: 80, anchor: 'bottom' } } },
    { id: 'chair-front', width: 48, height: 75, slots: { kitchen: { left: 24.5, top: 70, width: 6, height: 16, bottom_y: 86, anchor: 'bottom' } } },
    { id: 'fridge-white', width: 72, height: 168, slots: { kitchen: { left: 0, top: 70.5, width: 5, height: 29.5, bottom_y: 100, anchor: 'bottom' } } },
    { id: 'plant-yellow-pot', width: 48, height: 93, slots: { kitchen: { left: 10.5, top: 29.5, width: 7.5, height: 19.5, bottom_y: 49, anchor: 'bottom' } } },
    { id: 'rug-kitchen', fixture: true, width: 144, height: 96, slots: { kitchen: { left: 61, top: 60.5, width: 18, height: 21.5, anchor: 'center' } } },
  ]
  const stageAspect = 512 / 290
  const dining = furniture.filter((piece) => !piece.fixture).map((piece) => {
    const slot = piece.slots.kitchen
    const fitted = slot.height * (piece.width / piece.height) / stageAspect
    const left = slot.left + (slot.width - fitted) / 2
    const bottom = slot.anchor === 'bottom' ? slot.bottom_y : slot.top + slot.height
    const top = slot.anchor === 'bottom' ? slot.bottom_y - slot.height : slot.top
    return { left, right: left + fitted, top, bottom }
  })
  const layout = { avatar: { left: 70, bottom_y: 80 } }
  const towerHeight = (pile) => {
    let height = 0
    pile.items.forEach((item, index) => {
      height += index === 0 ? (item.kind === 'slice' ? 10 : 15) : (item.kind === 'slice' ? 4.8 : 8.3)
    })
    return height + 1
  }
  const hitsFurniture = (pile) => dining.some((box) => (
    pile.left + 4.2 > box.left && pile.left - 4.2 < box.right
    && pile.bottom > box.top && pile.bottom - towerHeight(pile) < box.bottom
  ))
  const piles = buildCakePiles({ balance: 25, botId: 'default', room: 'kitchen', furniture, layout })
  assert.equal(piles.length, 1)
  assert.deepEqual(kinds(piles[0]), ['cake', 'cake', 'cake', 'slice', 'slice'])
  for (const pile of piles) {
    assert.equal(hitsFurniture(pile), false, `pile at ${pile.left},${pile.bottom} sits on furniture`)
    assert.ok(pile.bottom >= 90, `pile at ${pile.bottom} is not on the open floor`)
    assert.ok(Math.abs(pile.left - 70) >= 13 || Math.abs(pile.bottom - 80) >= 18)
    assert.equal(pile.left + 4.4 > 64.2 && pile.bottom > 70, false)
  }

  const crowded = buildCakePiles({ balance: 200, botId: 'default', room: 'kitchen', furniture, layout })
  assert.ok(crowded.length >= 1 && crowded.length <= 5)
  assertSlicesOnlyOnTop(crowded)
  for (const pile of crowded) {
    assert.equal(hitsFurniture(pile), false, `pile at ${pile.left},${pile.bottom} sits on furniture`)
    assert.ok(Math.abs(pile.left - 70) >= 13 || Math.abs(pile.bottom - 80) >= 18)
    assert.equal(pile.left + 4.4 > 64.2 && pile.bottom > 70, false)
  }

  const plain = buildCakePiles({ balance: 200, botId: 'default', room: 'none' })
  assert.equal(plain.length, 5)
})

function pileTowerHeight(pile) {
  let height = 0
  pile.items.forEach((item, index) => {
    const piece = item.kind === 'slice' ? 10 : 15
    height += index === 0 ? piece : (item.kind === 'slice' ? 4.8 : 8.3)
  })
  return Math.max(16, height + 1)
}

function pileHitsMachine(pile, machine) {
  const left = pile.left - 4.2
  const right = pile.left + 4.2
  const bottom = pile.bottom
  const top = pile.bottom - pileTowerHeight(pile)
  const machineRight = machine.left + machine.width
  const machineBottom = Number.isFinite(machine.bottom) ? machine.bottom : machine.top + machine.height
  return left < machineRight && right > machine.left && top < machineBottom && bottom > machine.top
}

test('cake piles stay off arcade machines and keep the 10px zoom gap', () => {
  const rooms = [
    { room: 'none', layout: { avatar: { left: 50, bottom_y: 84 } }, furniture: [] },
    { room: 'kitchen', layout: { avatar: { left: 70, bottom_y: 80 }, datums: { floor_y: 0.395 } }, furniture: [] },
    { room: 'living_room', layout: { avatar: { left: 50, bottom_y: 84 }, datums: { floor_y: 0.435 } }, furniture: [] },
  ]
  for (const scene of rooms) {
    const machines = placeArcadeMachines({
      room: scene.room,
      layout: scene.layout,
      pieces: scene.furniture,
      unlockedCount: 2,
    })
    assert.ok(machines.length >= 1, `${scene.room} should place an arcade machine`)
    const kept = placeArcadeMachines({
      room: scene.room,
      layout: scene.layout,
      pieces: scene.furniture,
      unlockedCount: 2,
    })
    assert.deepEqual(kept.map((machine) => machine.spot), machines.map((machine) => machine.spot))

    const uncovered = buildCakePiles({
      balance: 30,
      botId: 'default',
      room: scene.room,
      furniture: scene.furniture,
      layout: scene.layout,
    })
    if (scene.room === 'none') {
      assert.equal(
        uncovered.some((pile) => machines.some((machine) => pileHitsMachine(pile, machine))),
        true,
        'plain-room piles cover an arcade machine when placement ignores it',
      )
    }

    const piles = buildCakePiles({
      balance: 30,
      botId: 'default',
      room: scene.room,
      furniture: scene.furniture,
      layout: scene.layout,
      occupied: machines,
    })
    assert.ok(piles.length >= 1, `${scene.room} should still place cake piles`)
    for (const pile of piles) {
      assert.equal(
        machines.some((machine) => pileHitsMachine(pile, machine)),
        false,
        `${scene.room} pile at ${pile.left},${pile.bottom} covers an arcade machine`,
      )
      assert.equal(pile.left + 4.4 > 64.2 && pile.bottom > 70, false)
    }
  }
})
