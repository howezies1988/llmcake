import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  isBotPurchase,
  markRevealSeen,
  readSeenReveals,
  revealCopy,
  unseenBotPurchases,
} from '../../../shared/purchaseReveal.js'

function memoryStorage(seed = {}) {
  const data = { ...seed }
  return {
    getItem(key) { return Object.prototype.hasOwnProperty.call(data, key) ? data[key] : null },
    setItem(key, value) { data[key] = String(value) },
  }
}

describe('purchase reveal queue', () => {
  it('keeps unseen bot and bakery purchases, oldest first', () => {
    const rows = [
      { id: 'buy-2', item_id: 'cowboy-hat', decided_by: 'agent', ts: 20, event_type: 'buy' },
      { id: 'buy-human', item_id: 'baseball-cap', decided_by: 'human', ts: 15, event_type: 'buy' },
      { id: 'buy-1', item_id: 'round-glasses', decided_by: 'system', ts: 10, event_type: 'buy' },
      { id: 'deco', item_id: 'fridge', decided_by: 'agent', ts: 12, kind: 'redecorate' },
    ]
    assert.equal(isBotPurchase(rows[1]), false)
    assert.deepEqual(unseenBotPurchases(rows, ['buy-1']).map((row) => row.id), ['buy-2'])
    assert.deepEqual(unseenBotPurchases(rows, []).map((row) => row.id), ['buy-1', 'buy-2'])
  })

  it('remembers a dismissed purchase per bot', () => {
    const storage = memoryStorage()
    markRevealSeen(storage, 'grok-bot', 'buy-1')
    assert.deepEqual(readSeenReveals(storage, 'grok-bot'), ['buy-1'])
    assert.deepEqual(readSeenReveals(storage, 'other-bot'), [])
    const rows = [{ id: 'buy-1', item_id: 'cowboy-hat', decided_by: 'agent', ts: 1 }]
    assert.equal(unseenBotPurchases(rows, readSeenReveals(storage, 'grok-bot')).length, 0)
  })

  it('names the bot and the item in the reveal line', () => {
    assert.equal(revealCopy('Grok Bot', 'Cowboy Hat'), 'Grok Bot bought Cowboy Hat from the bakery!')
  })
})
