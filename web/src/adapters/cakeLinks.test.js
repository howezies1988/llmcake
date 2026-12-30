import { test } from 'node:test'
import assert from 'node:assert/strict'
import { decodeCakeLinkPayload, encodeCakeLinkPayload } from './cakeLinks.js'

function encodeRaw(obj) {
  const json = JSON.stringify(obj)
  return Buffer.from(json, 'utf8').toString('base64url')
}

test('legacy cake links without optional fields still decode', () => {
  const decoded = decodeCakeLinkPayload(encodeRaw({
    bot_id: 'helper-bot',
    bot_name: 'Helper',
    praise: 'thanks',
  }))
  assert.equal(decoded.ok, true)
  assert.equal(decoded.payload.v, 1)
  assert.equal(decoded.payload.bot_id, 'helper-bot')
  assert.equal(decoded.payload.praise, 'thanks')
  assert.equal(decoded.payload.ts, 0)
})

test('cake links ignore extra optional fields and keep the v1 payload', () => {
  const decoded = decodeCakeLinkPayload(encodeRaw({
    v: 1,
    bot_id: 'helper-bot',
    bot_name: 'Helper',
    praise: 'nice work',
    ts: 42,
    mode: 'human_override',
    decidedBy: 'human',
  }))
  assert.equal(decoded.ok, true)
  assert.deepEqual(decoded.payload, {
    v: 1,
    bot_id: 'helper-bot',
    bot_name: 'Helper',
    praise: 'nice work',
    ts: 42,
  })
})

test('encodeCakeLinkPayload still emits only the v1 claim fields', () => {
  const encoded = encodeCakeLinkPayload({
    bot_id: 'helper-bot',
    bot_name: 'Helper',
    praise: 'thanks',
    ts: 9,
  })
  const decoded = decodeCakeLinkPayload(encoded)
  assert.equal(decoded.ok, true)
  assert.equal(decoded.payload.v, 1)
  assert.equal(decoded.payload.ts, 9)
})
