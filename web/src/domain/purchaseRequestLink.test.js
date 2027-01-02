import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildPurchaseRequestLink, parsePurchaseRequestParams, purchaseRequestId } from './purchaseRequestLink.js'
import { parseHashRoute } from '../adapters/cakeLinks.js'

test('plain purchase links carry only public ids and route to the buy page', () => {
  const link = buildPurchaseRequestLink('chatgpt-3kgc1j', 'nap-mask')
  assert.equal(link, 'https://fremen-labs.github.io/llmcake/app/#/buy?bot=chatgpt-3kgc1j&item=nap-mask')
  assert.equal(buildPurchaseRequestLink('b', 'nap-mask', 'http://127.0.0.1:8787/app/'), 'http://127.0.0.1:8787/app/#/buy?bot=b&item=nap-mask')
  const route = parseHashRoute('#/buy?bot=chatgpt-3kgc1j&item=nap-mask')
  assert.deepEqual(route, { route: 'buy', paramD: '', botId: 'chatgpt-3kgc1j', itemId: 'nap-mask' })
  assert.equal(parseHashRoute('#/buy').route, 'buy')
})

test('purchase link params reject missing or unsafe ids', () => {
  const p = (q) => parsePurchaseRequestParams(new globalThis.URLSearchParams(q))
  assert.equal(p('bot=a&item=nap-mask').ok, true)
  assert.equal(p('bot_id=a&item_id=nap-mask').ok, true)
  assert.equal(p('bot=a').ok, false)
  assert.equal(p('item=nap-mask').ok, false)
  assert.equal(p('bot=<script>&item=nap-mask').ok, false)
  assert.equal(p('bot=a&item=' + 'x'.repeat(200)).ok, false)
})

test('request ids are stable per bot and item, and keep an action id when given', () => {
  assert.equal(purchaseRequestId('bot-a', 'nap-mask'), 'chatbuy-bot-a-nap-mask')
  assert.equal(purchaseRequestId('bot-a', 'nap-mask', 'act-7'), 'act-7')
})
