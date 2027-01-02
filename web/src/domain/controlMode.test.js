import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  MODE_AGENT_LED,
  MODE_ASK_BEFORE_BUYING,
  MODE_HUMAN_OVERRIDE,
  buildDecisionPrompt,
  canHumanPurchase,
  migratePurchases,
  normalizeMode,
  walletState,
} from './controlMode.js'

test('new bots default to agent_led', () => {
  assert.equal(normalizeMode(''), MODE_AGENT_LED)
  assert.equal(normalizeMode(undefined), MODE_AGENT_LED)
  assert.equal(normalizeMode('human_override'), MODE_HUMAN_OVERRIDE)
  assert.equal(canHumanPurchase('agent_led'), false)
  assert.equal(canHumanPurchase('human_override'), true)
})

test('legacy purchases migrate to decidedBy human', () => {
  const rows = migratePurchases({ owned: ['baseball-cap', 'cola'], spent: 3 })
  assert.equal(rows.length, 2)
  assert.equal(rows[0].decidedBy, 'human')
  assert.equal(rows[0].itemId, 'baseball-cap')
  assert.equal(rows[0].cost, 3)
})

test('wallet state keeps claim payload separate from mode', () => {
  const claim = { v: 1, bot_id: 'grok', bot_name: 'Grok', praise: 'thanks', ts: 1 }
  const state = walletState({ botId: 'grok', mode: '', balance: 2, pendingClaim: claim, purchases: [] })
  assert.equal(state.mode, MODE_AGENT_LED)
  assert.deepEqual(state.pendingClaim, claim)
})

test('decision prompt asks for hold or buy and lists prices', () => {
  const text = buildDecisionPrompt({
    botName: 'Grok',
    balance: 4,
    items: [
      { id: 'baseball-cap', name: 'Baseball Cap', price: 2, owned: false },
      { id: 'round-glasses', name: 'Round Glasses', price: 2, owned: false },
      { id: 'nap-mask', name: 'Nap Mask', price: 2, owned: false },
      { id: 'cowboy-hat', name: 'Cowboy Hat', price: 3, owned: false },
    ],
  })
  assert.match(text, /bal 4/)
  assert.match(text, /Baseball Cap 2/)
  assert.doesNotMatch(text, /Cowboy Hat/)
  assert.match(text, /hold, buy, or redecorate/)
  assert.match(text, /browse_shop/)
  assert.doesNotMatch(text, /redecorate:/)
})

test('ask_before_buying mode is preserved by normalizeMode', () => {
  assert.equal(normalizeMode(MODE_ASK_BEFORE_BUYING), MODE_ASK_BEFORE_BUYING)
  assert.equal(normalizeMode('ask_before_buying'), 'ask_before_buying')
  assert.equal(normalizeMode('unknown_mode'), MODE_AGENT_LED)
})
