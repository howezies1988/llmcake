import { test } from 'node:test'
import assert from 'node:assert/strict'
import { decodePurchasePayload, encodePurchasePayload, purchaseReplyLine } from './purchaseLinks.js'

test('purchase links omit praise and keep item, cost, and balance', () => {
  const encoded = encodePurchasePayload({
    bot_id: 'helper-bot',
    bot_name: 'Helper',
    item_id: 'baseball-cap',
    item_name: 'Baseball Cap',
    cost: 2,
    balance: 3,
    decided_by: 'agent',
    ts: 9,
    praise: 'thank you',
  })
  const decoded = decodePurchasePayload(encoded)
  assert.equal(decoded.ok, true)
  assert.equal(decoded.payload.item_name, 'Baseball Cap')
  assert.equal(decoded.payload.cost, 2)
  assert.equal(decoded.payload.balance, 3)
  assert.equal(decoded.payload.decided_by, 'agent')
  assert.equal('praise' in decoded.payload, false)
  assert.equal(purchaseReplyLine('Baseball Cap'), '🛍️ Baseball Cap purchased')
})

test('legacy purchase payloads missing optional fields still decode', () => {
  const raw = Buffer.from(JSON.stringify({ item_id: 'cola', item_name: 'Cola', cost: 1 }), 'utf8').toString('base64url')
  const decoded = decodePurchasePayload(raw)
  assert.equal(decoded.ok, true)
  assert.equal(decoded.payload.v, 1)
  assert.equal(decoded.payload.item_id, 'cola')
  assert.equal(decoded.payload.decided_by, 'agent')
})
