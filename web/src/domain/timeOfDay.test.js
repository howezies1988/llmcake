import assert from 'node:assert/strict'
import test from 'node:test'
import {
  projectFloorPoolStyle,
  projectLightStyle,
  readTodQuery,
  resolveTod,
  timeOfDayBand,
  todLabel,
  visibleStageLights,
} from './timeOfDay.js'

function atHour(hour) {
  return new Date(2026, 11, 29, hour, 0, 0)
}

test('time-of-day bands follow local wall-clock hours', () => {
  assert.equal(timeOfDayBand(atHour(5)), 'night')
  assert.equal(timeOfDayBand(atHour(6)), 'morning')
  assert.equal(timeOfDayBand(atHour(10)), 'morning')
  assert.equal(timeOfDayBand(atHour(11)), 'day')
  assert.equal(timeOfDayBand(atHour(16)), 'day')
  assert.equal(timeOfDayBand(atHour(17)), 'evening')
  assert.equal(timeOfDayBand(atHour(20)), 'evening')
  assert.equal(timeOfDayBand(atHour(21)), 'night')
  assert.equal(timeOfDayBand(atHour(0)), 'night')
})

test('preview override wins over the clock', () => {
  assert.equal(resolveTod('night', atHour(12)), 'night')
  assert.equal(resolveTod('', atHour(12)), 'day')
  assert.equal(resolveTod('dusk', atHour(8)), 'morning')
  assert.equal(readTodQuery('?tod=evening'), 'evening')
  assert.equal(readTodQuery('tod=nope'), '')
})

test('manifest lights project into CSS custom properties', () => {
  assert.deepEqual(projectLightStyle({ x: 23.3, y: 44, radius: 18 }), {
    '--light-x': '23.3%',
    '--light-y': '44%',
    '--light-r': '18%',
  })
})

test('hearth floor pools sit lower than the wall halo', () => {
  assert.deepEqual(projectFloorPoolStyle({ x: 71.8, y: 38, radius: 14 }), {
    '--light-x': '71.8%',
    '--light-y': '60.4%',
    '--light-r': '14%',
  })
})

test('halos hide when the matching furniture is not on stage', () => {
  const lights = [
    { id: 'fireplace', x: 23.3, y: 44, radius: 18, kind: 'hearth' },
    { id: 'floor-lamp', x: 94.5, y: 71, radius: 12, kind: 'lamp' },
  ]
  const visible = visibleStageLights(lights, [{ id: 'fireplace' }])
  assert.equal(visible.length, 1)
  assert.equal(visible[0].id, 'fireplace')
})

test('state labels include optional room reactions', () => {
  assert.equal(todLabel('evening', 'living_room', [{ kind: 'hearth' }]), 'Evening · Hearth lit')
  assert.equal(todLabel('night', 'bedroom', [{ kind: 'lamp' }]), 'Night · Tucked in')
  assert.equal(todLabel('morning', 'kitchen', [{ kind: 'hearth' }]), 'Morning · Coffee time')
})
