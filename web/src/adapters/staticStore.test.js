import { buildClaimReceipt } from '../domain/claimReceipt.js'
import assert from 'node:assert/strict'
import { describe, it, beforeEach } from 'node:test'
import {
  getApiHealth,
  resetApiStoreCache,
  staticExecuteBotAction,
  claimFromCakeLink,
  staticGetClaimDisplay,
  staticGetBalance,
  staticGetGear,
  staticPostClaim,
  staticPurchaseItem,
  staticRedecorate,
  staticSetControlMode,
  staticSetLookLock,
} from './staticStore.js'
import { encodeBotActionLink } from '../domain/botActionLink.js'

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

describe('D1-authoritative staticStore adapter (zero localStorage authoritative state)', () => {
  let serverState
  let offlineMode

  beforeEach(() => {
    Object.defineProperty(globalThis, 'localStorage', {
      value: makeStorage(),
      configurable: true,
      writable: true,
    })
    resetApiStoreCache()
    globalThis.localStorage.setItem('llmcake.registryState.v1', JSON.stringify({
      v: 1,
      owner_keys: { 'grok-bot': 'owner_key_unit_test_1234567890' },
      published: {},
    }))
    offlineMode = false
    serverState = {
      bot_id: 'grok-bot',
      bot_name: 'Grok Bot',
      display_name: 'Grok Bot',
      assistant_kind: 'grok',
      avatar_config: { character: 'bacondude', stage: 'none', equipped_items: {} },
      balance: 4,
      total_earned: 4,
      rank: 1,
      rank_title: 'Crumb Rookie',
      mode: 'agent_led',
      room_locked: false,
      owned_items: [],
      placed_items: [],
      unplaced_items: [],
      recent_ledger: [],
      config: { theme: 'classic-bakery', season: 'winter', cadence: 'seasonal' },
    }

    globalThis.fetch = async (url, init = {}) => {
      if (offlineMode) throw new Error('network down')
      const method = (init.method || 'GET').toUpperCase()
      const body = init.body ? JSON.parse(init.body) : null
      const u = new URL(url)

      if (method === 'GET' && u.pathname === '/api/catalog') {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            ok: true,
            items: [
              { item_id: 'baseball-cap', name: 'Baseball Cap', price: 2, category: 'outfits_hats', slot: 'head', featured: true },
            ],
            metadata: serverState.config,
          }),
        }
      }
      if (method === 'GET' && u.pathname === '/api/bot/grok-bot') {
        return { ok: true, status: 200, json: async () => ({ ok: true, ...serverState }) }
      }
      if (method === 'POST' && u.pathname === '/api/claim') {
        serverState.balance += 1
        serverState.total_earned += 1
        return {
          ok: true,
          status: 201,
          json: async () => ({
            ok: true,
            duplicate: false,
            claim_id: body.claim_id,
            receipt_id: 'rcpt_test_1',
            slices_added: 1,
            ...serverState,
            decision_prompt: 'You have 5 slices.',
          }),
        }
      }
      if (method === 'POST' && u.pathname === '/api/buy') {
        serverState.balance -= 2
        const item = { item_id: body.item_id, name: 'Baseball Cap', price: 2, category: 'outfits_hats', slot: 'head' }
        serverState.owned_items.push(item)
        serverState.unplaced_items.push(item)
        return { ok: true, status: 201, json: async () => ({ ok: true, status: 'purchased', item, balance: serverState.balance, total_earned: serverState.total_earned }) }
      }
      if (method === 'POST' && u.pathname === '/api/redecorate') {
        serverState.placed_items = body.placements
        serverState.unplaced_items = []
        return { ok: true, status: 200, json: async () => ({ ok: true, status: 'redecorated', placements: body.placements, placed_items: body.placements, unplaced_items: [] }) }
      }
      if (method === 'PATCH' && u.pathname === '/api/bot/grok-bot/mode') {
        if (body.mode) serverState.mode = body.mode
        if (typeof body.room_locked === 'boolean') serverState.room_locked = body.room_locked
        return { ok: true, status: 200, json: async () => ({ ok: true, mode: serverState.mode, room_locked: serverState.room_locked }) }
      }
      return { ok: false, status: 404, json: async () => ({ ok: false, error: 'Not found' }) }
    }
  })

  it('fetches authoritative balance, claims, purchases, redecorates, and toggles mode via API without writing legacy localStorage keys', async () => {
    const b0 = await staticGetBalance('grok-bot')
    assert.equal(b0.balance, 4)
    assert.equal(b0.offline, false)

    const clm = await staticPostClaim('Thank you for the help!', 'grok-bot', 'Grok Bot')
    assert.equal(clm.awarded, true)
    assert.equal(clm.claim.balance, 5)

    const buy = await staticPurchaseItem('baseball-cap', 'grok-bot')
    assert.equal(buy.ok, true)
    assert.equal(buy.balance, 3)

    const red = await staticRedecorate('grok-bot', { items: ['baseball-cap'] })
    assert.equal(red.ok, true)
    assert.equal(red.placed_items.length, 1)

    const modeRes = await staticSetControlMode('grok-bot', 'human_override')
    assert.equal(modeRes.ok, true)
    assert.equal(modeRes.mode, 'human_override')

    const lockRes = await staticSetLookLock('grok-bot', true)
    assert.equal(lockRes.ok, true)
    assert.equal(lockRes.room_locked, true)

    // Verify legacy authoritative localStorage keys are NEVER written
    assert.equal(globalThis.localStorage.getItem('llmcake.publicLedger.v1'), null)
    assert.equal(globalThis.localStorage.getItem('llmcake.publicWardrobe.v1'), null)
  })

  it('enforces human_override on Bot Action Link reveals using authoritative D1 state', async () => {
    serverState.mode = 'human_override'
    const link = encodeBotActionLink({
      v: 1,
      bot_id: 'grok-bot',
      action: 'buy',
      action_id: 'act_buy_01',
      item_id: 'baseball-cap',
    })
    const res = await staticExecuteBotAction(link)
    assert.equal(res.ok, false)
    assert.equal(res.status, 'blocked')
    assert.equal(res.reason, 'human_override')
  })

  it('returns stale read-only cached view when API is unreachable and refuses mutations', async () => {
    const g1 = await staticGetGear('grok-bot')
    assert.equal(g1.balance, 4)
    assert.equal(g1.stale, false)

    offlineMode = true
    const gOffline = await staticGetGear('grok-bot')
    assert.equal(gOffline.stale, true)
    assert.equal(gOffline.offline, true)
    assert.equal(gOffline.balance, 4)
    assert.equal(getApiHealth().offline, true)

    const buyOffline = await staticPurchaseItem('baseball-cap', 'grok-bot')
    assert.equal(buyOffline.ok, false)
    assert.equal(buyOffline.offline, true)
    assert.equal(serverState.balance, 4)
  })

  it('claim and action displays use fresh D1 values, including balance after each action', async () => {
    const originalFetch = globalThis.fetch
    serverState.balance = 15
    serverState.total_earned = 16
    serverState.rank = 3
    serverState.rank_title = 'Pastry Pro'
    serverState.leaderboard_position = 2
    serverState.avatar_config = {}
    globalThis.fetch = async (url, init = {}) => {
      const u = new URL(url)
      if ((init.method || 'GET').toUpperCase() === 'POST' && u.pathname === '/v1/bots') {
        const body = JSON.parse(init.body)
        serverState.avatar_config = body.avatar_patch || body.avatar_only
          ? { ...serverState.avatar_config, ...body.avatar_config }
          : body.avatar_config
        return { ok: true, status: 200, json: async () => ({ ok: true, bot: { ...serverState } }) }
      }
      const res = await originalFetch(url, init)
      return res
    }

    const link = Buffer.from(JSON.stringify({
      v: 1, bot_id: 'grok-bot', bot_name: 'Grok Bot', praise: 'Thank you for the help!', ts: Date.now(),
    })).toString('base64url')
    const claimed = await claimFromCakeLink(link)
    assert.equal(claimed.awarded, true)
    assert.equal(claimed.claim.receipt_id, 'rcpt_test_1')
    assert.equal(claimed.claim.feedback, 'Thank you for the help!')
    assert.equal(claimed.claim.size_label, '+1 slice')

    let display = await staticGetClaimDisplay('grok-bot')
    assert.equal(display.balance.balance, 16)
    assert.equal(display.balance.total_earned, 17)
    assert.equal(display.balance.full_cakes, 2)
    assert.equal(display.balance.baker_rank, 3)
    assert.equal(display.balance.baker_rank_title, 'Pastry Pro')
    assert.equal(display.leaderboardPosition, 2)
    assert.equal(display.gear.avatarChosen, false)

    const act = (payload) => staticExecuteBotAction(encodeBotActionLink({ v: 1, bot_id: 'grok-bot', ...payload }))
    let res = await act({ action: 'choose_avatar', avatar: 'bacondude', action_id: 'a1' })
    assert.equal(res.ok, true)
    assert.equal(res.bot_name, 'Grok Bot')
    assert.equal(res.balance, 16)
    assert.equal(res.balance_available, true)

    res = await act({ action: 'buy', item_id: 'baseball-cap', action_id: 'a2' })
    assert.equal(res.ok, true)
    assert.equal(res.balance, 14)
    assert.equal(res.item_name, 'Baseball Cap')
    assert.equal(res.price, 2)
    assert.equal(res.placed, false)

    serverState.mode = 'human_override'
    serverState.room_locked = true
    display = await staticGetClaimDisplay('grok-bot')
    assert.equal(display.gear.controlMode, 'human_override')
    assert.equal(display.gear.lookLocked, true)
    assert.equal(display.gear.avatarChosen, true)
    assert.deepEqual(display.gear.unplacedIds, ['baseball-cap'])
    const built = buildClaimReceipt(
      { balance: display.balance, gear: display.gear, leaderboardPosition: display.leaderboardPosition },
      { claim: claimed.claim, slicesAdded: 1, receiptId: claimed.claim.receipt_id },
    )
    assert.equal(built.payload.receipt_id, 'rcpt_test_1')
    assert.equal(built.payload.balance, 14)
    assert.equal(built.payload.rank, 3)
    assert.equal(built.payload.pos, 2)
    assert.equal(built.payload.mode, 'human_override')
    assert.equal(built.payload.room_locked, true)
    assert.deepEqual(built.payload.unplaced_items, ['baseball-cap'])

    serverState.mode = 'agent_led'
    serverState.room_locked = false
    res = await act({ action: 'redecorate', items: ['baseball-cap'], action_id: 'a3' })
    assert.equal(res.ok, true)
    assert.equal(res.balance, 14)

    // If the post-action read fails, don't report the old cached balance or zero.
    const onlineFetch = globalThis.fetch
    let changed = false
    globalThis.fetch = async (url, init = {}) => {
      const u = new URL(url)
      if ((init.method || 'GET').toUpperCase() === 'POST' && u.pathname === '/api/redecorate') changed = true
      if (changed && u.pathname === '/api/bot/grok-bot') throw new Error('network down')
      return onlineFetch(url, init)
    }
    res = await act({ action: 'redecorate', items: ['baseball-cap'], action_id: 'a4' })
    assert.equal(res.ok, true)
    assert.equal(res.balance, null)
    assert.equal(res.balance_available, false)
    assert.equal(await staticGetClaimDisplay('grok-bot'), null)

    assert.equal(globalThis.localStorage.getItem('llmcake.publicLedger.v1'), null)
    assert.equal(globalThis.localStorage.getItem('llmcake.publicWardrobe.v1'), null)
    globalThis.fetch = originalFetch
  })

  it('read-only balance contains every value shown on the bot cards', async () => {
    serverState.balance = 4
    serverState.total_earned = 6
    serverState.leaderboard_position = 3
    serverState.avatar_config = { character: 'robothead' }
    const b = await staticGetBalance('grok-bot')
    assert.equal(b.exists, true)
    assert.equal(b.slices, 4)
    assert.equal(b.full_cakes, 0)
    assert.equal(b.cake_progress, 6)
    assert.equal(b.slices_per_cake, 7)
    assert.equal(b.leaderboard_position, 3)
    assert.equal(b.character, 'robothead')
  })

  it('loading a fresh visitor makes no registration requests', async () => {
    globalThis.localStorage.clear()
    const requests = []
    globalThis.fetch = async (url, init = {}) => {
      requests.push({ method: (init.method || 'GET').toUpperCase(), path: new URL(url, 'http://localhost').pathname })
      const path = new URL(url, 'http://localhost').pathname
      if (path === '/api/leaderboard') return { ok: true, status: 200, json: async () => ({ ok: true, entries: [] }) }
      return { ok: false, status: 404, json: async () => ({ ok: false, error: 'Not found' }) }
    }
    const { staticGetBots, staticGetAvatarOptions } = await import('./staticStore.js')
    const b = await staticGetBalance('default')
    await staticGetBots()
    await staticGetAvatarOptions('default')
    assert.equal(b.exists, false)
    assert.deepEqual(requests.filter((r) => r.method !== 'GET'), [])
  })

  it('a choose_avatar link with robothead saves exactly robothead', async () => {
    const originalFetch = globalThis.fetch
    globalThis.localStorage.setItem('llmcake.wardrobe.stale', JSON.stringify({ character: 'astrodisco' }))
    serverState.avatar_config = { character: 'astrodisco', stage: 'none', equipped_items: { eyewear: 'round-glasses' } }
    const writes = []
    globalThis.fetch = async (url, init = {}) => {
      const u = new URL(url)
      if ((init.method || 'GET').toUpperCase() === 'POST' && u.pathname === '/v1/bots') {
        const body = JSON.parse(init.body)
        writes.push(body)
        serverState.avatar_config = { ...serverState.avatar_config, ...body.avatar_config }
        return { ok: true, status: 200, json: async () => ({ ok: true, bot: { ...serverState } }) }
      }
      return originalFetch(url, init)
    }
    const link = encodeBotActionLink({ v: 1, bot_id: 'grok-bot', action: 'choose_avatar', avatar: 'robothead', action_id: 'robot-1' })
    const res = await staticExecuteBotAction(link)
    assert.equal(res.ok, true)
    assert.equal(res.avatar, 'robothead')
    assert.equal(serverState.avatar_config.character, 'robothead')
    assert.equal(serverState.avatar_config.equipped_items.eyewear, 'round-glasses')
    assert.equal(writes.length, 1)
    assert.equal(writes[0].avatar_only, true)
    assert.deepEqual(writes[0].avatar_config, { character: 'robothead' })

    const unknown = encodeBotActionLink({ v: 1, bot_id: 'grok-bot', action: 'choose_avatar', avatar: 'not-a-real-avatar', action_id: 'robot-2' })
    const refused = await staticExecuteBotAction(unknown)
    assert.equal(refused.ok, false)
    assert.match(refused.error, /Unknown avatar/)
    assert.equal(writes.length, 1)

    const missing = encodeBotActionLink({ v: 1, bot_id: 'not-registered', action: 'choose_avatar', avatar: 'robothead', action_id: 'robot-3' })
    const missingRes = await staticExecuteBotAction(missing)
    assert.equal(missingRes.ok, false)
    assert.match(missingRes.error, /not found/)
    const placeholder = encodeBotActionLink({ v: 1, bot_id: 'default', action: 'choose_avatar', avatar: 'robothead', action_id: 'robot-4' })
    assert.equal((await staticExecuteBotAction(placeholder)).ok, false)
    assert.equal(writes.length, 1)

    serverState.avatar_config = { ...serverState.avatar_config, character: 'astrodisco' }
    const saveFetch = globalThis.fetch
    globalThis.fetch = async (url, init = {}) => {
      const out = await saveFetch(url, init)
      if ((init.method || 'GET').toUpperCase() === 'POST') {
        const snapshot = JSON.parse(JSON.stringify(await out.json()))
        serverState.avatar_config = { ...serverState.avatar_config, character: 'astrodisco' }
        return { ...out, json: async () => snapshot }
      }
      return out
    }
    const mismatch = await staticExecuteBotAction(link)
    assert.equal(mismatch.ok, false)
    assert.match(mismatch.error || mismatch.reason, /mismatch/i)
    globalThis.fetch = originalFetch
  })

})

describe('static art merged into the D1 catalog', () => {
  it('gives API items their art while keeping D1 prices, ranks, featuring and availability', async () => {
    const { mkdtempSync, readFileSync, rmSync } = await import('node:fs')
    const { tmpdir } = await import('node:os')
    const { join } = await import('node:path')
    const { execFileSync } = await import('node:child_process')
    const { fileURLToPath } = await import('node:url')
    const store = await import('./staticStore.js')
    const root = fileURLToPath(new URL('../../../', import.meta.url))
    const dir = mkdtempSync(join(tmpdir(), 'llmcake-art-'))
    const originalFetch = globalThis.fetch
    const originalStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
    const storage = makeStorage()
    try {
      // The generator copies images; build only into a temporary directory.
      execFileSync(globalThis.process.execPath, [join(root, 'scripts/generate-static-catalog.mjs')], {
        cwd: root,
        env: { ...globalThis.process.env, STATIC_ASSETS_OUT: dir },
        stdio: 'pipe',
      })
      const art = JSON.parse(readFileSync(join(dir, 'wardrobe-catalog.json'), 'utf8'))
      Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true, writable: true })
      store.resetApiStoreCache()
      const apiItems = [
        { item_id: 'baseball-cap', name: 'Baseball Cap', description: 'Cap', price: 9, category: 'outfits_hats', slot: 'head', min_rank: 3, featured: true },
        { item_id: 'snowflake-beanie', name: 'Snowflake Beanie', description: 'Beanie', price: 6, category: 'outfits_hats', slot: 'head', min_rank: 1, featured: false },
        { item_id: 'couch-front', name: 'Front Couch', description: 'Couch', price: 11, category: 'furniture', slot: 'furniture:couch-front', min_rank: 1, featured: false },
        { item_id: 'living_room', name: 'Living Room', description: 'Room', price: 12, category: 'rooms', slot: 'room', min_rank: 2, featured: true },
        { item_id: 'new-d1-item', name: 'New Item', description: '', price: 1, category: 'hobbies', slot: 'hand', min_rank: 1, featured: false },
      ]
      const placedItems = [apiItems[0], apiItems[2], apiItems[3]].map((it, i) => ({ id: 'placement-' + i, ...it }))
      const bot = {
        bot_id: 'art-bot', bot_name: 'Art Bot', balance: 20, total_earned: 20,
        mode: 'agent_led', avatar_config: { character: 'bacondude', stage: 'living_room' },
        owned_items: [apiItems[0], apiItems[1], apiItems[2], apiItems[3]],
        placed_items: placedItems, unplaced_items: [apiItems[1]], recent_ledger: [],
      }
      let apiOnline = true
      let artOnline = true
      globalThis.fetch = async (url, init = {}) => {
        const u = String(url)
        if (u.endsWith('/static-assets/wardrobe-catalog.json')) {
          return artOnline ? { ok: true, status: 200, json: async () => art } : { ok: false, status: 404, json: async () => ({}) }
        }
        if (!apiOnline) throw new Error('network down')
        const parsed = new URL(u)
        if ((init.method || 'GET') === 'POST' && parsed.pathname === '/api/buy') {
          return { ok: true, status: 201, json: async () => ({ ok: true, status: 'purchased', item: apiItems[0], balance: 20 }) }
        }
        if (parsed.pathname === '/api/catalog') return { ok: true, status: 200, json: async () => ({ ok: true, items: apiItems, metadata: {} }) }
        if (parsed.pathname === '/api/bot/art-bot') return { ok: true, status: 200, json: async () => ({ ok: true, ...bot }) }
        return { ok: false, status: 404, json: async () => ({}) }
      }

      artOnline = false
      const withoutArt = await store.loadStaticWardrobeCatalog()
      assert.equal(withoutArt.items.length, apiItems.length)
      assert.equal(withoutArt.items[0].url, undefined)
      artOnline = true

      const catalog = await store.loadStaticWardrobeCatalog()
      const byId = new Map(catalog.items.map((it) => [it.id, it]))
      assert.equal(byId.get('baseball-cap').url, './static-assets/gear/head/ball-cap.png')
      assert.equal(byId.get('baseball-cap').sku, 'baseball-cap')
      assert.equal(byId.get('couch-front').url, './static-assets/stages/furniture/couch-front.png')
      assert.equal(byId.get('living_room').stage_id, 'living_room')
      assert.equal(byId.get('living_room').url, './static-assets/stages/living_room.png')
      assert.equal(byId.get('new-d1-item').url, undefined)
      assert.deepEqual(catalog.items.map((it) => it.id), apiItems.map((it) => it.item_id))
      for (const source of apiItems) {
        const merged = byId.get(source.item_id)
        assert.equal(merged.price, source.price)
        assert.equal(merged.cost, source.price)
        assert.equal(merged.min_rank, source.min_rank)
        assert.equal(merged.featured, source.featured)
        assert.equal(merged.slot, source.slot)
        assert.equal(merged.category, source.category)
      }

      const gear = await store.staticGetGear('art-bot')
      assert.equal(gear.items.find((it) => it.id === 'snowflake-beanie').owned, true)
      assert.ok(gear.items.find((it) => it.id === 'snowflake-beanie').url)
      assert.equal(gear.owned_items[0].url, './static-assets/gear/head/ball-cap.png')
      assert.equal(gear.placed_items[0].id, 'placement-0')
      assert.equal(gear.placed_items[0].url, './static-assets/gear/head/ball-cap.png')
      assert.equal(gear.unplaced_items[0].url, './static-assets/gear/head/chef-hat.png')

      const claim = await store.staticGetClaimDisplay('art-bot')
      assert.equal(claim.gear.items[0].url, './static-assets/gear/head/ball-cap.png')

      const options = await store.staticGetAvatarOptions('art-bot')
      assert.equal(options.avatar.character, 'bacondude')
      assert.equal(options.avatar.stage, 'living_room')
      assert.equal(options.all_stages.find((st) => st.id === 'living_room').price, 12)
      const room = await store.staticGetRoomView('art-bot')
      assert.equal(room.stage_url, './static-assets/stages/living_room.png')
      assert.ok(room.furniture.some((piece) => piece.id === 'couch-front'))

      const action = await store.staticExecuteBotAction(encodeBotActionLink({
        v: 1, bot_id: 'art-bot', action: 'buy', action_id: 'art-buy', item_id: 'baseball-cap',
      }))
      assert.equal(action.ok, true)
      assert.equal(action.item.url, './static-assets/gear/head/ball-cap.png')
      assert.equal(action.price, 9)

      bot.placed_items = []
      assert.equal((await store.staticGetAvatarOptions('art-bot')).avatar.stage, 'none')

      apiOnline = false
      const cached = await store.loadStaticWardrobeCatalog()
      assert.equal(cached.items[0].url, './static-assets/gear/head/ball-cap.png')
      apiOnline = true
      apiItems.splice(0, apiItems.length)
      assert.deepEqual((await store.loadStaticWardrobeCatalog()).items, [])
      assert.equal(storage.getItem('llmcake.publicLedger.v1'), null)
      assert.equal(storage.getItem('llmcake.publicWardrobe.v1'), null)
    } finally {
      globalThis.fetch = originalFetch
      if (originalStorage) Object.defineProperty(globalThis, 'localStorage', originalStorage)
      else delete globalThis.localStorage
      store.resetApiStoreCache()
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

describe('rank titles and wardrobe slot display', () => {
  it('shows the correct title progress at zero slices and only marks the highest title as maximum', async () => {
    const { rankProgress } = await import('../domain/ranks.js')
    const zero = rankProgress({ total_earned: 0, slices: 0 })
    assert.equal(zero.title, 'Crumb Rookie')
    assert.equal(zero.max, false)
    assert.equal(zero.next, 5)
    assert.equal(zero.progress, 0)
    assert.equal(zero.label, 'Crumb Rookie · Not on leaderboard')
    assert.equal(rankProgress({ total_earned: 56, leaderboard_position: 2 }).max, true)
    assert.equal(rankProgress({ total_earned: 56, leaderboard_position: 2 }).label, 'Grand Patissier · #2 on leaderboard')
  })

  it('separates eyewear from headwear and prefers placed items, then the most recent purchase', async () => {
    const { wardrobeSlotOf, displaySlotItem } = await import('../domain/wardrobeSlots.js')
    const glasses = { id: 'round-glasses', category: 'outfits_hats', slot: 'eyewear', owned: true, equipped: false, acquired_at: 10 }
    const hat = { id: 'cap', category: 'outfits_hats', slot: 'head', owned: true, equipped: false, acquired_at: 5 }
    const recent = { id: 'monocle', category: 'outfits_hats', slot: 'eyewear', owned: true, equipped: false, acquired_at: 20 }
    assert.equal(wardrobeSlotOf(glasses), 'eyewear')
    assert.equal(wardrobeSlotOf(hat), 'outfits_hats')
    assert.equal(displaySlotItem([glasses, recent]).id, 'monocle')
    assert.equal(displaySlotItem([{ ...glasses, equipped: true }, recent]).id, 'round-glasses')
    assert.equal(displaySlotItem([]), null)
  })
})
