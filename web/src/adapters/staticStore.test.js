import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { after, beforeEach, describe, it } from 'node:test'

// Static (GitHub Pages) wardrobe adapter tests: purchases, legacy gear ids,
// error codes, and wallet vs bot picker balance.

function makeStorage() {
  const map = new Map()
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)) },
    removeItem: (k) => { map.delete(k) },
    clear: () => map.clear(),
  }
}
globalThis.localStorage = makeStorage()

// Generate the real wardrobe-catalog.json the Pages build ships.
const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const outDir = mkdtempSync(join(tmpdir(), 'llmcake-static-catalog-'))
execFileSync(process.execPath, ['scripts/generate-static-catalog.mjs'], {
  cwd: repoRoot,
  env: { ...process.env, STATIC_ASSETS_OUT: outDir },
  stdio: 'ignore',
})
const CATALOG = JSON.parse(readFileSync(join(outDir, 'wardrobe-catalog.json'), 'utf8'))
after(() => rmSync(outDir, { recursive: true, force: true }))

const { GEAR_ALIASES } = await import('../domain/gearAliases.js')
const store = await import('./staticStore.js')

const LEDGER = 'llmcake.publicLedger.v1'
const WARDROBE = 'llmcake.publicWardrobe.v1'
const ARCADE = 'llmcake.publicArcade.v1'

let served = CATALOG
globalThis.fetch = async (url) => {
  if (String(url).endsWith('static-assets/wardrobe-catalog.json')) {
    return { ok: true, json: async () => JSON.parse(JSON.stringify(served)) }
  }
  return { ok: false, json: async () => null }
}

function seedClaims(n, botId = 'default') {
  const now = Date.now()
  const claims = Array.from({ length: n }, (_, i) => ({
    id: 'seed-' + botId + '-' + i,
    bot_id: botId,
    bot_name: 'Primary Baker',
    cake_id: 1 + (i % 200),
    cake_name: 'Seed Cake',
    created_unix_ms: now - i * 1000,
  }))
  globalThis.localStorage.setItem(LEDGER, JSON.stringify({
    v: 1, install_id: '0123456789abcdef0123456789abcdef', claims, seen_links: {}, notes: {}, shoutouts: [],
  }))
}

function setArcadeSpent(botId, spent) {
  globalThis.localStorage.setItem(ARCADE, JSON.stringify({ v: 1, state: null, spentByBot: { [botId]: spent }, activeSessions: {} }))
}

function wardrobe() {
  return JSON.parse(globalThis.localStorage.getItem(WARDROBE) || 'null')
}

// The catalog a browser would hold if it cached wardrobe-catalog.json before
// the gear SKU rename: same items, legacy ids.
function legacyCatalog() {
  const reverse = {}
  for (const [oldId, newId] of Object.entries(GEAR_ALIASES)) if (!reverse[newId]) reverse[newId] = oldId
  const cat = JSON.parse(JSON.stringify(CATALOG))
  for (const it of cat.shop_items) if (reverse[it.id]) it.id = reverse[it.id]
  return cat
}

async function pickerBalance(botId) {
  const { bots } = await store.staticGetBots()
  const bot = bots.find((b) => b.bot_id === botId)
  assert.ok(bot, 'bot ' + botId + ' is in the picker')
  return bot.balance
}

beforeEach(() => {
  globalThis.localStorage.clear()
  served = CATALOG
  store.resetStaticWardrobeCatalog()
  store.staticSetControlMode('default', 'human_override')
})

describe('static wardrobe purchases', () => {
  it('buys every catalog item', async () => {
    const items = CATALOG.shop_items
    assert.ok(items.length > 100, 'catalog has the full shop')
    const total = items.reduce((sum, it) => sum + (Number(it.price) || 0), 0)
    seedClaims(Math.max(total, 150) + 5) // Grand Cake Visionary rank, enough slices for everything
    for (const it of items) {
      const res = await store.staticPostGear(it.id, true, 'default')
      assert.deepEqual(res, { ok: true, error: '', reason: '' }, 'buy ' + it.id)
    }
    const b = wardrobe().bots.default
    assert.equal(b.owned.length, items.length)
    assert.deepEqual(new Set(b.owned), new Set(items.map((it) => it.id)))
    assert.equal(b.spent, total)
    const bal = await store.staticGetBalance('default')
    assert.equal(bal.balance, bal.slices - total)
    const gear = await store.staticGetGear('default')
    assert.ok(gear.items.every((it) => it.owned), 'every item shows as owned')
  })

  it('buys renamed items such as Wizard Hat, Cola and Baseball Cap', async () => {
    seedClaims(20)
    for (const id of ['round-glasses', 'wizard-hat', 'cola', 'baseball-cap']) {
      assert.equal((await store.staticPostGear(id, true, 'default')).ok, true, id)
    }
    // Legacy ids from old callers resolve to the same items.
    seedClaims(30)
    assert.equal((await store.staticPostGear('soda_dark', true, 'default')).ok, true)
    assert.ok(wardrobe().bots.default.owned.includes('dark-cola'))
  })

  it('still sells renamed items when the browser holds a stale legacy-id catalog', async () => {
    served = legacyCatalog()
    assert.ok(served.shop_items.some((it) => it.id === 'hat_wizard'), 'fixture uses legacy ids')
    seedClaims(20)
    const gear = await store.staticGetGear('default')
    const hat = gear.items.find((it) => it.name === 'Wizard Hat')
    assert.equal(hat.id, 'wizard-hat', 'shop lists canonical ids')
    for (const id of ['round-glasses', 'wizard-hat', 'cola', 'baseball-cap']) {
      assert.deepEqual(await store.staticPostGear(id, true, 'default'), { ok: true, error: '', reason: '' }, id)
    }
    assert.ok((await store.staticPostGear('hat_wizard', false, 'default')).ok, 'legacy id from an old card')
    const after = await store.staticGetGear('default')
    for (const id of ['round-glasses', 'wizard-hat', 'cola', 'baseball-cap']) {
      assert.equal(after.items.find((it) => it.id === id).owned, true, id + ' owned')
    }
    assert.equal(wardrobe().bots.default.spent, 10, 'each item charged once')
  })

  it('keeps legacy owned gear and spent slices without charging again', async () => {
    seedClaims(10)
    globalThis.localStorage.setItem(WARDROBE, JSON.stringify({
      v: 1,
      bots: { default: { owned: ['hat_wizard', 'soda_cola'], equipped: ['hat_wizard'], spent: 6, wishlist: 'ball-cap', character: 'bacondude', stage: 'none' } },
    }))
    assert.equal((await store.staticGetBalance('default')).balance, 4)
    const gear = await store.staticGetGear('default')
    assert.equal(gear.items.find((it) => it.id === 'wizard-hat').owned, true)
    assert.equal(gear.items.find((it) => it.id === 'cola').owned, true)
    assert.equal(gear.wishlistId, 'baseball-cap')
    assert.equal((await store.staticPostGear('cola', true, 'default')).ok, true)
    const b = wardrobe().bots.default
    assert.equal(b.spent, 6, 'equipping owned gear is free')
    assert.deepEqual(new Set(b.owned), new Set(['wizard-hat', 'cola']))
  })

  it('returns the error codes the UI expects', async () => {
    seedClaims(1) // rank 1, one slice
    const wizard = await store.staticPostGear('wizard-hat', true, 'default')
    assert.equal(wizard.ok, false)
    assert.equal(wizard.error, 'insufficient')
    assert.equal(wizard.reason, 'Need 3 slices (you have 1).')

    const locked = CATALOG.shop_items.find((it) => Number(it.min_rank) > 1)
    assert.ok(locked, 'catalog has a rank-locked item')
    const res = await store.staticPostGear(locked.id, true, 'default')
    assert.equal(res.ok, false)
    assert.equal(res.error, 'rank-locked')
    assert.match(res.reason, /^Requires Baker Rank \d \(.+\)\.$/)

    const missing = await store.staticPostGear('no-such-item', true, 'default')
    assert.equal(missing.ok, false)
    assert.equal(missing.error, 'not-found')
    assert.match(missing.reason, /Reload the page/)
    const saved = wardrobe()
    assert.equal(saved && saved.bots && saved.bots.default && (saved.bots.default.owned || []).length, 0, 'failed purchases change nothing')
  })

  it('retries the catalog after a failed load', async () => {
    seedClaims(5)
    served = null
    const realFetch = globalThis.fetch
    globalThis.fetch = async () => { throw new Error('offline') }
    const offline = await store.staticPostGear('cola', true, 'default')
    assert.equal(offline.error, 'not-found')
    assert.match(offline.reason, /did not load/)
    globalThis.fetch = realFetch
    served = CATALOG
    assert.equal((await store.staticPostGear('cola', true, 'default')).ok, true)
  })
})

describe('bot picker balance', () => {
  it('matches the wallet after arcade spend and a purchase', async () => {
    seedClaims(12)
    setArcadeSpent('default', 9)
    assert.equal((await store.staticGetBalance('default')).balance, 3)
    assert.equal(await pickerBalance('default'), 3)

    assert.equal((await store.staticPostGear('round-glasses', true, 'default')).ok, true)
    const wallet = await store.staticGetBalance('default')
    assert.equal(wallet.balance, 1)
    assert.equal(wallet.spent, 11)
    assert.equal(await pickerBalance('default'), wallet.balance)

    const tooMuch = await store.staticPostGear('wizard-hat', true, 'default')
    assert.equal(tooMuch.error, 'insufficient')
    assert.equal(await pickerBalance('default'), (await store.staticGetBalance('default')).balance)
  })
})

describe('control mode and decidedBy', () => {
  it('defaults to agent_led and blocks human buys until override', async () => {
    globalThis.localStorage.removeItem(WARDROBE)
    seedClaims(8)
    const blocked = await store.staticPostGear('baseball-cap', true, 'default')
    assert.equal(blocked.error, 'agent-led')
    store.staticSetControlMode('default', 'human_override')
    assert.equal((await store.staticPostGear('baseball-cap', true, 'default')).ok, true)
    const gear = await store.staticGetGear('default')
    assert.equal(gear.controlMode, 'human_override')
    assert.equal(gear.purchases[0].decidedBy, 'human')
  })

  it('migrates legacy owned gear to human decidedBy tags', async () => {
    globalThis.localStorage.setItem(WARDROBE, JSON.stringify({
      v: 1,
      bots: { default: { owned: ['baseball-cap'], equipped: [], spent: 2 } },
    }))
    const gear = await store.staticGetGear('default')
    assert.equal(gear.controlMode, 'agent_led')
    assert.equal(gear.purchases[0].itemId, 'baseball-cap')
    assert.equal(gear.purchases[0].decidedBy, 'human')
  })

  it('records a zero-cost agent redecorate and refuses it when locked', async () => {
    globalThis.localStorage.removeItem(WARDROBE)
    seedClaims(8)
    store.staticSetControlMode('default', 'agent_led')
    assert.equal((await store.staticPostGear('baseball-cap', false, 'default', 'agent')).ok, true)
    const look = await store.staticRedecorate('default', { theme: 'cozy winter', items: ['baseball-cap'], decidedBy: 'agent' })
    assert.equal(look.ok, true)
    assert.equal(look.cost, 0)
    const gear = await store.staticGetGear('default')
    assert.equal(gear.purchases.at(-1).kind, 'redecorate')
    assert.equal(gear.purchases.at(-1).decidedBy, 'agent')
    store.staticSetLookLock('default', true)
    const locked = await store.staticRedecorate('default', { theme: 'cozy winter', items: ['baseball-cap'], decidedBy: 'agent' })
    assert.equal(locked.error, 'look-locked')
  })
})
