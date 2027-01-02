import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import {
  END_PAUSE_MAX_MS,
  END_PAUSE_MIN_MS,
  MID_IDLE_AFTER_MAX_MS,
  MID_IDLE_AFTER_MIN_MS,
  MID_IDLE_HOLD_MAX_MS,
  MID_IDLE_HOLD_MIN_MS,
  WALK_STEP_PX,
  advanceWalk,
  createWalkState,
  snapPx,
  walkPace,
  walkShiftPx,
  walkableRange,
} from './walk.js'
import { arcadeWalkPieces, placeArcadeMachines } from '../../../shared/arcadeMachine.js'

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

describe('walkableRange', () => {
  it('keeps the living-room stand inside an open floor corridor', () => {
    const doc = loadRoom('living_room')
    const range = walkableRange(doc, furnitureFromManifest(doc), 'living_room', 8)
    assert.ok(range.max - range.min >= 8)
    assert.ok(range.home >= range.min && range.home <= range.max)
    assert.ok(range.min > 8)
    assert.ok(range.max < 92)
    // Couch-front and the dining chairs sit on the stand line, so the walk stays in the open middle.
    assert.ok(range.min >= 34)
    assert.ok(range.max <= 60)
  })

  it('keeps the kitchen stand off the dining set and plate edges', () => {
    const doc = loadRoom('kitchen')
    const range = walkableRange(doc, furnitureFromManifest(doc), 'kitchen', 8)
    assert.ok(range.home >= range.min && range.home <= range.max)
    assert.ok(range.min >= 44)
    assert.ok(range.max <= 92)
    assert.ok(range.max - range.min >= 8)
  })

  it('lets bedroom and bathroom walk the open front floor', () => {
    for (const id of ['bedroom', 'bathroom']) {
      const doc = loadRoom(id)
      const range = walkableRange(doc, furnitureFromManifest(doc), id, 8)
      assert.ok(range.home >= range.min && range.home <= range.max, id)
      assert.ok(range.max - range.min >= 20, id)
      assert.ok(range.min >= 8, id)
      assert.ok(range.max <= 92, id)
    }
  })

  it('ignores rugs so the avatar can cross them', () => {
    const layout = {
      datums: { floor_y: 0.4, floor_bottom_y: 1 },
      avatar: { left: 50, bottom_y: 84 },
    }
    const furniture = [{
      slots: {
        living_room: { left: 40, top: 70, width: 20, height: 16, bottom_y: 86, anchor: 'bottom', z: -1 },
      },
    }]
    const range = walkableRange(layout, furniture, 'living_room', 8)
    assert.ok(range.min < 40)
    assert.ok(range.max > 60)
  })

  it('keeps the walk and idle x-range off arcade machine footprints', () => {
    const half = 8
    const gap = 2
    const rooms = [
      { room: 'none', walkRoom: 'living_room', layout: { avatar: { left: 50, bottom_y: 84 }, datums: { floor_y: 0.4, floor_bottom_y: 1 } }, furniture: [] },
      { room: 'kitchen', walkRoom: 'kitchen', layout: loadRoom('kitchen'), furniture: furnitureFromManifest(loadRoom('kitchen')) },
      { room: 'living_room', walkRoom: 'living_room', layout: loadRoom('living_room'), furniture: [] },
      { room: 'living_room', walkRoom: 'living_room', layout: loadRoom('living_room'), furniture: furnitureFromManifest(loadRoom('living_room')) },
    ]
    for (const scene of rooms) {
      const machines = placeArcadeMachines({
        room: scene.room,
        layout: scene.layout,
        pieces: scene.furniture,
        unlockedCount: 2,
      })
      if (!machines.length) continue
      const range = walkableRange(
        scene.layout,
        [...scene.furniture, ...arcadeWalkPieces(machines, scene.room)],
        scene.walkRoom,
        half,
      )
      assert.ok(range.home >= range.min && range.home <= range.max, scene.room)
      for (const machine of machines) {
        const bodyLeft = range.min - half
        const bodyRight = range.max + half
        const clear = bodyRight <= machine.left - gap || bodyLeft >= machine.left + machine.width + gap
        assert.equal(clear, true, `${scene.room} walk ${range.min}-${range.max} overlaps ${machine.id} at ${machine.left}`)
        const idleLeft = range.home - half
        const idleRight = range.home + half
        const idleClear = idleRight <= machine.left - gap || idleLeft >= machine.left + machine.width + gap
        assert.equal(idleClear, true, `${scene.room} idle ${range.home} overlaps ${machine.id}`)
      }
    }
  })

  it('stays on the plate when furniture fills the stand line', () => {
    const layout = {
      datums: { floor_y: 0.4, floor_bottom_y: 1 },
      avatar: { left: 50, bottom_y: 84 },
    }
    const furniture = [{
      slots: {
        living_room: { left: 10, top: 70, width: 80, height: 20, bottom_y: 90, anchor: 'bottom', z: 0 },
      },
    }]
    const range = walkableRange(layout, furniture, 'living_room', 8)
    assert.equal(range.min, range.max)
    assert.equal(range.home, 50)
  })
})

describe('walk stepping', () => {
  it('snaps to whole even pixels', () => {
    assert.equal(snapPx(5), 6)
    assert.equal(snapPx(4), 4)
    assert.equal(WALK_STEP_PX, 2)
  })

  it('varies pace by seed so two bots do not lockstep', () => {
    const a = walkPace('default:chad')
    const b = walkPace('sous:chad')
    assert.notEqual(`${a.stepMs}:${a.startDelayMs}:${a.startDir}`, `${b.stepMs}:${b.startDelayMs}:${b.startDir}`)
  })

  it('pauses at each end, then flips, and never leaves the range', () => {
    const range = { min: 40, max: 60, home: 50, standY: 84 }
    let state = createWalkState({ seed: 'test-bot', range, stageW: 200, now: 0 })
    state = { ...state, pauseUntil: 0, nextAt: 0, pauseKind: '', dir: 1, face: 1, idleFace: 1 }
    const seen = new Set()
    let flipped = false
    let pausedAtEnd = false
    for (let t = 0; t < 20000; t += 16) {
      state = advanceWalk(state, t, false)
      seen.add(state.x)
      assert.ok(state.x >= state.min && state.x <= state.max)
      assert.equal(state.x % 2, 0)
      if (!state.walking && (state.x === state.min || state.x === state.max) && state.pauseKind === 'end') pausedAtEnd = true
      if (pausedAtEnd && state.face === -1) flipped = true
    }
    assert.ok(pausedAtEnd)
    assert.ok(flipped)
    assert.ok(seen.size > 4)
    assert.equal(walkShiftPx({ ...state, x: state.home }), 0)
    assert.ok(['walk', 'anticipate', 'breathe', 'glance', 'idle'].includes(state.pose))
  })

  it('holds still while paused', () => {
    const range = { min: 20, max: 80, home: 50, standY: 84 }
    let state = createWalkState({ seed: 'hold', range, stageW: 400, now: 0 })
    state = { ...state, pauseUntil: 0, nextAt: 0, pauseKind: '' }
    const moved = advanceWalk(state, 20, false)
    const held = advanceWalk(moved, 40, true)
    assert.equal(held.x, moved.x)
    assert.equal(held.walking, false)
  })
})

function runWalk(seed, range, stageW, durationMs, stepMs = 16) {
  let state = createWalkState({ seed, range, stageW, now: 0 })
  const samples = []
  for (let t = 0; t <= durationMs; t += stepMs) {
    state = advanceWalk(state, t, false)
    samples.push({
      t,
      x: state.x,
      walking: state.walking,
      pose: state.pose,
      face: state.face,
      dir: state.dir,
      pauseKind: state.pauseKind,
      min: state.min,
      max: state.max,
    })
  }
  return { state, samples }
}

function segments(samples) {
  const rows = []
  let cur = null
  for (const sample of samples) {
    const kind = sample.walking ? 'walk' : (sample.pauseKind || 'hold')
    if (!cur || cur.kind !== kind || cur.x !== sample.x && kind !== 'walk') {
      if (cur) rows.push(cur)
      cur = { kind, start: sample.t, end: sample.t, x: sample.x, faces: new Set([sample.face]), poses: new Set([sample.pose]), dir: sample.dir }
    } else {
      cur.end = sample.t
      cur.faces.add(sample.face)
      cur.poses.add(sample.pose)
    }
  }
  if (cur) rows.push(cur)
  return rows
}

describe('walk pauses and mid-walk idles', () => {
  it('holds each end pause in the 1.5-4s range and varies the length', () => {
    const range = { min: 40, max: 60, home: 50, standY: 84 }
    const { samples } = runWalk('end-pause-bot', range, 200, 45000)
    const ends = segments(samples).filter((row) => row.kind === 'end' && row.end < samples[samples.length - 1].t)
    assert.ok(ends.length >= 3, `expected several end pauses, got ${ends.length}`)
    const lengths = ends.map((row) => row.end - row.start)
    for (const ms of lengths) {
      assert.ok(ms >= END_PAUSE_MIN_MS - 32, `end pause too short: ${ms}`)
      assert.ok(ms <= END_PAUSE_MAX_MS + 32, `end pause too long: ${ms}`)
    }
    assert.ok(new Set(lengths).size >= 2, 'end pauses should not be one fixed length')
  })

  it('stops mid-path for 1.5-5s after a few seconds of walking', () => {
    const range = { min: 8, max: 92, home: 50, standY: 84 }
    const { samples } = runWalk('idle-bot', range, 2400, 60000)
    const rows = segments(samples)
    const idles = rows.filter((row) => row.kind === 'idle' && row.end < samples[samples.length - 1].t)
    assert.ok(idles.length >= 2, `expected mid-walk idles, got ${idles.length}`)
    for (const idle of idles) {
      const ms = idle.end - idle.start
      assert.ok(ms >= MID_IDLE_HOLD_MIN_MS - 32, `mid idle too short: ${ms}`)
      assert.ok(ms <= MID_IDLE_HOLD_MAX_MS + 32, `mid idle too long: ${ms}`)
      assert.ok(idle.x > samples[0].min && idle.x < samples[0].max)
      assert.equal(idle.x % 2, 0)
      const poses = [...idle.poses]
      assert.ok(poses.some((pose) => pose === 'idle' || pose === 'breathe' || pose === 'glance'))
    }
    const walks = rows.filter((row) => row.kind === 'walk')
    const walkMs = walks.map((row) => row.end - row.start).filter((ms) => ms > 200)
    assert.ok(walkMs.length >= 2)
    for (const ms of walkMs) {
      assert.ok(ms <= MID_IDLE_AFTER_MAX_MS + 800, `walked too long before an idle or end: ${ms}`)
    }
    assert.ok(walkMs.some((ms) => ms >= MID_IDLE_AFTER_MIN_MS - 400), 'expected a walk stretch near the 3s idle floor')
  })

  it('sometimes looks around during a mid-walk idle and sometimes turns after it', () => {
    const range = { min: 8, max: 92, home: 50, standY: 84 }
    let sawLook = false
    let sawTurn = false
    let sawContinue = false
    for (const seed of ['look-a', 'look-b', 'look-c', 'look-d', 'look-e', 'look-f', 'look-g', 'look-h']) {
      const { samples } = runWalk(seed, range, 2400, 50000)
      const rows = segments(samples)
      for (let i = 0; i < rows.length; i += 1) {
        const row = rows[i]
        if (row.kind !== 'idle') continue
        if (row.faces.size > 1) sawLook = true
        const next = rows[i + 1]
        if (!next || next.kind !== 'walk') continue
        if (next.dir === -row.dir) sawTurn = true
        if (next.dir === row.dir) sawContinue = true
      }
    }
    assert.ok(sawLook, 'expected a mid-walk idle to glance the other way')
    assert.ok(sawTurn, 'expected a mid-walk idle to turn around afterward')
    assert.ok(sawContinue, 'expected a mid-walk idle to keep the same heading')
  })

  it('replays the same walk and idle timeline for one seed', () => {
    const range = { min: 8, max: 92, home: 50, standY: 84 }
    const a = runWalk('same-seed', range, 1800, 24000)
    const b = runWalk('same-seed', range, 1800, 24000)
    assert.deepEqual(a.samples, b.samples)
    const c = runWalk('other-seed', range, 1800, 24000)
    assert.notDeepEqual(a.samples.map((row) => `${row.x}:${row.pauseKind}:${row.face}`), c.samples.map((row) => `${row.x}:${row.pauseKind}:${row.face}`))
  })
})
