import { test } from 'node:test'
import assert from 'node:assert/strict'
import { maybeRedecorateHint } from './redecorate.js'

const items = [{ id: 'baseball-cap', owned: true, equipped: false }]

test('redecorate hint needs a reason, a chance hit, agent-led, and an unlocked look', () => {
  const now = new Date('2026-12-30T12:00:00Z')
  const hit = maybeRedecorateHint({ mode: 'agent_led', items, claimCount: 1, now, rng: () => 0 })
  assert.equal(hit.theme, 'cozy winter')
  assert.equal(maybeRedecorateHint({ mode: 'agent_led', items, claimCount: 1, now, rng: () => 0.99 }), null)
  assert.equal(maybeRedecorateHint({ mode: 'agent_led', lookLocked: true, items, claimCount: 1, now, rng: () => 0 }), null)
  assert.equal(maybeRedecorateHint({ mode: 'human_override', items, claimCount: 1, now, rng: () => 0 }), null)
})
