import assert from 'node:assert/strict'
import { describe, it, beforeEach } from 'node:test'
import {
  DEFAULT_CAKE_API_BASE,
  OFFLINE_ERROR_MESSAGE,
  apiGetBot,
  apiGetCatalog,
  apiPatchMode,
  apiPostBuy,
  apiPostClaim,
  apiPostRedecorate,
  cakeApiBase,
  migrateAndClearLegacyLocalStorage,
} from './cakeApi.js'

function makeStorage() {
  const map = new Map()
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    clear: () => map.clear(),
    _map: map,
  }
}

describe('cakeApi client and legacy localStorage migration', () => {
  beforeEach(() => {
    Object.defineProperty(globalThis, 'localStorage', {
      value: makeStorage(),
      configurable: true,
      writable: true,
    })
  })

  it('defaults to https://api.llmcake.workers.dev and honors localStorage override', () => {
    assert.equal(cakeApiBase(), DEFAULT_CAKE_API_BASE)
    assert.equal(DEFAULT_CAKE_API_BASE, 'https://api.llmcake.workers.dev')
    globalThis.localStorage.setItem('llmcake.cakeApiBaseOverride', 'http://127.0.0.1:8787/')
    assert.equal(cakeApiBase(), 'http://127.0.0.1:8787')
  })

  it('sends X-Owner-Key for human owner requests and never embeds Authorization Bearer secrets', async () => {
    const calls = []
    const fetchImpl = async (url, init) => {
      calls.push({ url, init })
      return {
        ok: true,
        status: 200,
        json: async () => ({ ok: true, mode: 'human_override', room_locked: true }),
      }
    }

    const res = await apiPatchMode(
      'grok-bot',
      { mode: 'human_override', room_locked: true },
      { ownerKey: 'owner_key_web_0123456789abcdef', base: 'https://api.llmcake.workers.dev', fetchImpl },
    )
    assert.equal(res.ok, true)
    assert.equal(calls.length, 1)
    assert.equal(calls[0].url, 'https://api.llmcake.workers.dev/api/bot/grok-bot/mode')
    assert.equal(calls[0].init.method, 'PATCH')
    assert.equal(calls[0].init.headers['X-Owner-Key'], 'owner_key_web_0123456789abcdef')
    assert.equal(calls[0].init.headers.Authorization, undefined)
  })

  it('returns clear offline error when fetch throws (API unreachable)', async () => {
    const fetchImpl = async () => {
      throw new Error('ECONNREFUSED')
    }
    const res = await apiGetBot('grok-bot', { base: 'https://api.llmcake.workers.dev', fetchImpl })
    assert.equal(res.ok, false)
    assert.equal(res.offline, true)
    assert.equal(res.error, OFFLINE_ERROR_MESSAGE)
  })

  it('routes catalog, claim, buy, and redecorate to the expected endpoints', async () => {
    const urls = []
    const fetchImpl = async (url) => {
      urls.push(url)
      return { ok: true, status: 200, json: async () => ({ ok: true }) }
    }
    const base = 'https://api.llmcake.workers.dev'
    await apiGetCatalog({ base, fetchImpl })
    await apiPostClaim({ bot_id: 'grok-bot', claim_id: 'c1' }, { base, fetchImpl })
    await apiPostBuy({ bot_id: 'grok-bot', item_id: 'baseball-cap', request_id: 'r1' }, { ownerKey: 'k'.repeat(20), base, fetchImpl })
    await apiPostRedecorate({ bot_id: 'grok-bot', placements: [], request_id: 'r2' }, { ownerKey: 'k'.repeat(20), base, fetchImpl })
    assert.deepEqual(urls, [
      'https://api.llmcake.workers.dev/api/catalog',
      'https://api.llmcake.workers.dev/api/claim',
      'https://api.llmcake.workers.dev/api/buy',
      'https://api.llmcake.workers.dev/api/redecorate',
    ])
  })

  it('migrateAndClearLegacyLocalStorage verifies only owner-key claims and deletes legacy keys without pushing client balances', async () => {
    globalThis.localStorage.setItem('llmcake.registryState.v1', JSON.stringify({
      v: 1,
      owner_keys: { 'grok-bot': 'owner_key_migration_fedcba9876543210' },
      published: {},
    }))
    globalThis.localStorage.setItem('llmcake.publicLedger.v1', JSON.stringify({
      v: 2,
      claims: [
        { id: 'clm_1', bot_id: 'grok-bot', bot_name: 'Grok Bot', praise: 'Thank you so much!', created_unix_ms: Date.now() },
        { id: 'clm_no_key', bot_id: 'other-bot', praise: 'Awesome work!', created_unix_ms: Date.now() },
      ],
    }))
    globalThis.localStorage.setItem('llmcake.publicWardrobe.v1', JSON.stringify({
      v: 2,
      bots: { 'grok-bot': { balance: 9999, owned: ['crown'] } },
    }))

    const posted = []
    const fetchImpl = async (url, init) => {
      posted.push({ url, body: JSON.parse(init.body), ownerKey: init.headers['X-Owner-Key'] })
      return { ok: true, status: 201, json: async () => ({ ok: true, duplicate: false, slices_added: 1 }) }
    }

    const res = await migrateAndClearLegacyLocalStorage({ base: 'https://api.llmcake.workers.dev', fetchImpl })
    assert.equal(res.migrated, true)
    assert.equal(res.verifiedClaims, 1)
    assert.equal(res.skippedCount, 1)
    assert.deepEqual(res.clearedKeys, ['llmcake.publicLedger.v1', 'llmcake.publicWardrobe.v1'])

    // Only the owner-authenticated claim was submitted to /api/claim; never client balances/wardrobe!
    assert.equal(posted.length, 1)
    assert.equal(posted[0].url, 'https://api.llmcake.workers.dev/api/claim')
    assert.equal(posted[0].body.bot_id, 'grok-bot')
    assert.equal(posted[0].body.balance, undefined)
    assert.equal(posted[0].ownerKey, 'owner_key_migration_fedcba9876543210')

    // Legacy authoritative keys are deleted; owner key handle remains intact
    assert.equal(globalThis.localStorage.getItem('llmcake.publicLedger.v1'), null)
    assert.equal(globalThis.localStorage.getItem('llmcake.publicWardrobe.v1'), null)
    assert.notEqual(globalThis.localStorage.getItem('llmcake.registryState.v1'), null)
  })

  it('migrateAndClearLegacyLocalStorage safely clears corrupt legacy JSON without throwing', async () => {
    globalThis.localStorage.setItem('llmcake.publicLedger.v1', '{not-valid-json')
    globalThis.localStorage.setItem('llmcake.publicWardrobe.v1', '{also-corrupt')
    const res = await migrateAndClearLegacyLocalStorage({ base: 'https://api.llmcake.workers.dev', fetchImpl: async () => { throw new Error('offline') } })
    assert.equal(res.migrated, true)
    assert.equal(res.verifiedClaims, 0)
    assert.equal(globalThis.localStorage.getItem('llmcake.publicLedger.v1'), null)
    assert.equal(globalThis.localStorage.getItem('llmcake.publicWardrobe.v1'), null)
  })
})
