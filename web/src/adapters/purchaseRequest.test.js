import assert from 'node:assert/strict'
import { beforeEach, describe, it } from 'node:test'
import { previewPurchaseRequest, confirmPurchaseRequest, NOT_OWNER_MESSAGE } from './purchaseRequest.js'

function makeStorage() {
  const map = new Map()
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    clear: () => map.clear(),
  }
}

describe('chat purchase links', () => {
  let bot
  let calls
  let ownerOk

  beforeEach(() => {
    Object.defineProperty(globalThis, 'localStorage', { value: makeStorage(), configurable: true, writable: true })
    globalThis.localStorage.setItem('llmcake.registryState.v1', JSON.stringify({
      v: 1, owner_keys: { 'chatgpt-3kgc1j': 'owner_key_chat_test_1234567890' }, published: {},
    }))
    bot = {
      bot_id: 'chatgpt-3kgc1j', bot_name: "Chris' ChatGPT", balance: 11, total_earned: 19,
      mode: 'agent_led', room_locked: false, owned_items: [{ item_id: 'cowboy-hat' }], placed_items: [],
    }
    calls = []
    ownerOk = true
    globalThis.fetch = async (url, init = {}) => {
      const u = new URL(String(url), 'https://api.llmcake.workers.dev')
      const method = (init.method || 'GET').toUpperCase()
      calls.push({ method, path: u.pathname, headers: init.headers || {}, body: init.body ? JSON.parse(init.body) : null })
      const json = (data, status = 200) => new globalThis.Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } })
      if (method === 'GET' && u.pathname === '/api/catalog') {
        return json({ ok: true, items: [
          { item_id: 'nap-mask', name: 'Nap Mask', price: 2, category: 'outfits_hats', slot: 'eyewear' },
          { item_id: 'cowboy-hat', name: 'Cowboy Hat', price: 3, category: 'outfits_hats', slot: 'head' },
        ] })
      }
      if (method === 'GET' && u.pathname.startsWith('/api/bot/')) {
        return u.pathname === '/api/bot/chatgpt-3kgc1j' ? json({ ok: true, ...bot }) : json({ ok: false, error: 'Bot not found.' }, 404)
      }
      if (method === 'POST' && u.pathname === '/api/buy') {
        if (!ownerOk) return json({ ok: false, reason: 'invalid-owner-key', error: 'Invalid X-Owner-Key for this bot.' }, 403)
        const body = JSON.parse(init.body)
        bot.balance -= 2
        bot.owned_items.push({ item_id: body.item_id })
        return json({ ok: true, status: 'purchased', item: { item_id: body.item_id, name: 'Nap Mask' }, balance: bot.balance }, 201)
      }
      return json({ ok: false, error: 'unexpected' }, 400)
    }
  })

  it('preview only reads and reports the purchase request numbers', async () => {
    const p = await previewPurchaseRequest({ botId: 'chatgpt-3kgc1j', itemId: 'nap-mask' })
    assert.equal(p.status, 'ready')
    assert.equal(p.item_name, 'Nap Mask')
    assert.equal(p.price, 2)
    assert.equal(p.balance, 11)
    assert.equal(p.expected_balance, 9)
    assert.equal(p.owner_ready, true)
    assert.ok(calls.every((c) => c.method === 'GET'), 'preview must not write')
  })

  it('preview flags owned items, missing items, and unknown bots without writing', async () => {
    assert.equal((await previewPurchaseRequest({ botId: 'chatgpt-3kgc1j', itemId: 'cowboy-hat' })).status, 'already_owned')
    assert.equal((await previewPurchaseRequest({ botId: 'chatgpt-3kgc1j', itemId: 'no-such-item' })).status, 'item_not_found')
    assert.equal((await previewPurchaseRequest({ botId: 'missing-bot', itemId: 'nap-mask' })).status, 'not_found')
    bot.balance = 1
    assert.equal((await previewPurchaseRequest({ botId: 'chatgpt-3kgc1j', itemId: 'nap-mask' })).status, 'insufficient')
    assert.ok(calls.every((c) => c.method === 'GET'))
  })

  it('confirm buys with the stored owner key and a stable request id', async () => {
    const p = await previewPurchaseRequest({ botId: 'chatgpt-3kgc1j', itemId: 'nap-mask' })
    const res = await confirmPurchaseRequest(p)
    assert.equal(res.ok, true)
    assert.equal(res.verified, true)
    assert.equal(res.balance, 9)
    const buy = calls.find((c) => c.method === 'POST')
    assert.equal(buy.path, '/api/buy')
    assert.equal(buy.body.request_id, 'chatbuy-chatgpt-3kgc1j-nap-mask')
    const h = buy.headers
    const owner = h['X-Owner-Key'] || h['x-owner-key']
    assert.equal(owner, 'owner_key_chat_test_1234567890')
  })

  it('confirm without a stored owner key never writes and never creates a key', async () => {
    globalThis.localStorage.setItem('llmcake.registryState.v1', JSON.stringify({ v: 1, owner_keys: {}, published: {} }))
    const p = await previewPurchaseRequest({ botId: 'chatgpt-3kgc1j', itemId: 'nap-mask' })
    assert.equal(p.owner_ready, false)
    const res = await confirmPurchaseRequest(p)
    assert.equal(res.ok, false)
    assert.equal(res.status, 'not_owner')
    assert.equal(res.error, NOT_OWNER_MESSAGE)
    assert.ok(calls.every((c) => c.method === 'GET'))
    assert.deepEqual(JSON.parse(globalThis.localStorage.getItem('llmcake.registryState.v1')).owner_keys, {})
  })

  it('confirm with a wrong owner key is refused by the server', async () => {
    ownerOk = false
    const p = await previewPurchaseRequest({ botId: 'chatgpt-3kgc1j', itemId: 'nap-mask' })
    const res = await confirmPurchaseRequest(p)
    assert.equal(res.ok, false)
    assert.equal(res.status, 'not_owner')
    assert.equal(bot.balance, 11)
  })
})
