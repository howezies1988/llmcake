import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import {
  candidateSpots,
  placeArcadeMachines,
  unlockedCountFromCartridges,
  unlockedCountFromLifetime,
} from '../../../shared/arcadeMachine.js'

const root = join(dirname(fileURLToPath(import.meta.url)), '../../../data/stages')

function loadRoom(id) {
  return JSON.parse(readFileSync(join(root, id, 'manifest.json'), 'utf8'))
}

function furnitureFromManifest(doc) {
  return (doc.objects || []).map((row) => ({
    id: row.id,
    slots: {
      [doc.id]: {
        left: row.left,
        top: row.top,
        width: row.width,
        height: row.height,
        bottom_y: row.bottom_y,
        anchor: row.anchor,
        z: row.z,
      },
    },
  }))
}

function layoutFrom(doc) {
  return { datums: doc.datums, avatar: doc.avatar }
}

describe('arcade machine unlock display', () => {
  it('shows nothing while every cartridge is locked', () => {
    assert.equal(unlockedCountFromCartridges([
      { id: 'dungeon-crawler', unlocked: false },
      { id: 'hidden-mud', unlocked: false },
    ]), 0)
    assert.equal(unlockedCountFromLifetime(4), 0)
    const kitchen = loadRoom('kitchen')
    assert.deepEqual(placeArcadeMachines({
      room: 'kitchen',
      layout: layoutFrom(kitchen),
      pieces: furnitureFromManifest(kitchen),
      unlockedCount: 0,
    }), [])
  })

  it('places one machine when a single game is unlocked', () => {
    assert.equal(unlockedCountFromCartridges([
      { id: 'dungeon-crawler', unlocked: true },
      { id: 'hidden-mud', unlocked: false },
    ]), 1)
    assert.equal(unlockedCountFromLifetime(5), 1)
    const kitchen = loadRoom('kitchen')
    const placed = placeArcadeMachines({
      room: 'kitchen',
      layout: layoutFrom(kitchen),
      pieces: [],
      unlockedCount: 1,
    })
    assert.equal(placed.length, 1)
    assert.equal(placed[0].spot, 'kitchen-spot-0')
  })

  it('places two machines when both games are unlocked and two spots are free', () => {
    assert.equal(unlockedCountFromCartridges([
      { id: 'dungeon-crawler', unlocked: true },
      { id: 'hidden-mud', unlocked: true },
    ]), 2)
    assert.equal(unlockedCountFromLifetime(10), 2)
    const bedroom = loadRoom('bedroom')
    const placed = placeArcadeMachines({
      room: 'bedroom',
      layout: layoutFrom(bedroom),
      pieces: [],
      unlockedCount: 2,
    })
    assert.equal(placed.length, 2)
    assert.equal(placed[0].spot, 'bedroom-spot-0')
    assert.equal(placed[1].spot, 'bedroom-spot-1')
  })

  it('skips occupied back-wall spots and uses the next free one', () => {
    const kitchen = loadRoom('kitchen')
    const spots = candidateSpots('kitchen', layoutFrom(kitchen))
    const blocker = {
      id: 'blocker',
      slots: {
        kitchen: {
          left: spots[0].left,
          top: spots[0].top,
          width: spots[0].width,
          height: spots[0].height,
          bottom_y: spots[0].bottom,
          anchor: 'bottom',
          z: 0,
        },
      },
    }
    const placed = placeArcadeMachines({
      room: 'kitchen',
      layout: layoutFrom(kitchen),
      pieces: [blocker],
      unlockedCount: 1,
    })
    assert.equal(placed.length, 1)
    assert.equal(placed[0].spot, 'kitchen-spot-1')
  })

  it('renders nothing when a room has no free back-wall spot', () => {
    const kitchen = loadRoom('kitchen')
    const spots = candidateSpots('kitchen', layoutFrom(kitchen))
    const pieces = spots.map((spot, index) => ({
      id: 'block-' + index,
      slots: {
        kitchen: {
          left: spot.left,
          top: spot.top,
          width: spot.width,
          height: spot.height,
          bottom_y: spot.bottom,
          anchor: 'bottom',
          z: 0,
        },
      },
    }))
    assert.deepEqual(placeArcadeMachines({
      room: 'kitchen',
      layout: layoutFrom(kitchen),
      pieces,
      unlockedCount: 2,
    }), [])
  })
})
