import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  buildClaimReceipt,
  decodeClaimReceipt,
  parseClaimReceipt,
  validateClaimReceipt,
  CATALOG_PREVIEW_LIMIT,
  RECEIPT_SCHEMA_VERSION,
  RECEIPT_STATE_VERSION,
  RECEIPT_CURRENCY,
} from './claimReceipt.js'
import { decodeCakeLinkPayload, encodeCakeLinkPayload } from '../adapters/cakeLinks.js'
import { maybeRedecorateHint } from './redecorate.js'

const NOW = new Date('2026-12-30T12:00:00Z')
const TS = 1798632000000

function items(n = 8) {
  const out = []
  for (let i = 1; i <= n; i += 1) {
    out.push({ id: 'shop-' + i, name: 'Shop Item ' + i, price: i, owned: false, equipped: false, min_rank: 1 })
  }
  out.push({ id: 'party-hat', name: 'Party Hat', price: 2, owned: true, equipped: false, min_rank: 1, lifecycle_state: 'unplaced' })
  out.push({ id: 'scarf', name: 'Scarf', price: 2, owned: true, equipped: false, min_rank: 1, lifecycle_state: 'unplaced' })
  out.push({ id: 'apron', name: 'Apron', price: 2, owned: true, equipped: true, min_rank: 1, lifecycle_state: 'placed' })
  return out
}

function state(overrides = {}) {
  return {
    balance: { balance: 42, baker_rank: 3, slices: 42 },
    gear: { controlMode: 'agent_led', lookLocked: false, items: items(), avatarChosen: true, character: 'kate', stateVersion: 2 },
    leaderboardPosition: 7,
    now: NOW,
    ...overrides,
  }
}

const claim = {
  claim: { id: 'clm_abc123', claim_id: 'clm_abc123', bot_id: 'chris-chatgpt', bot_name: "Chris' ChatGPT" },
  slicesAdded: 1,
  receiptId: 'rcpt_fixed001',
  ts: TS,
}

describe('buildClaimReceipt', () => {
  it('builds the agent_led receipt with required v2 metadata and compact payload', () => {
    const inputState = state()
    const beforeSnapshot = JSON.stringify(inputState)
    const r = buildClaimReceipt(inputState, claim)
    // Pure and read-only: never mutates state or balance.
    assert.equal(JSON.stringify(inputState), beforeSnapshot)
    assert.equal(r.readOnly, true)

    assert.match(r.line, /^🍰 Receipt: \+1 slice served! Balance: 42 \(Baker Rank 3, Leaderboard #7\)\. Mode: agent_led\. Unplaced items: 2\. Paste this back to your agent to decide\./)
    if (r.payload.goal) assert.match(r.line, / Goal: /)
    assert.equal(r.payload.catalog_preview.length, 3)
    assert.deepEqual(r.payload, {
      v: 1,
      schema_version: RECEIPT_SCHEMA_VERSION,
      state_version: RECEIPT_STATE_VERSION,
      receipt_id: 'rcpt_fixed001',
      claim_id: 'clm_abc123',
      bot_id: 'chris-chatgpt',
      bot_name: "Chris' ChatGPT",
      slices_added: 1,
      balance: 42,
      currency: RECEIPT_CURRENCY,
      rank: 3,
      pos: 7,
      mode: 'agent_led',
      room_locked: false,
      unplaced_items: ['party-hat', 'scarf'],
      catalog_preview: r.payload.catalog_preview,
      avatar: 'kate',
      theme: 'cozy winter',
      redecorate_hint: true,
      ts: TS,
      generated_at: NOW.getTime(),
    })
    assert.equal(r.text, r.line + '\n' + r.json)
    assert.equal(r.json.includes('\n'), false)
    assert.deepEqual(decodeClaimReceipt(r.encoded), r.payload)
    assert.deepEqual(decodeClaimReceipt('llmcake-receipt:' + r.encoded), r.payload)
    assert.deepEqual(decodeClaimReceipt(r.text), r.payload)
  })

  it('assigns unique receipt_id values when omitted', () => {
    const r1 = buildClaimReceipt(state(), { claim: claim.claim, slicesAdded: 1 })
    const r2 = buildClaimReceipt(state(), { claim: claim.claim, slicesAdded: 1 })
    assert.match(r1.payload.receipt_id, /^rcpt_[0-9a-f]{8}$/)
    assert.match(r2.payload.receipt_id, /^rcpt_[0-9a-f]{8}$/)
    assert.notEqual(r1.payload.receipt_id, r2.payload.receipt_id)
  })

  it('suggests only purchasable store items the bot can afford and has the rank for', () => {
    const shop = [
      { id: 'baseball-cap', name: 'Baseball Cap', price: 2, owned: true, min_rank: 1, category: 'outfits_hats' },
      { id: 'nap-mask', name: 'Nap Mask', price: 2, owned: false, min_rank: 1, category: 'outfits_hats', featured: true },
      { id: 'round-glasses', name: 'Round Glasses', price: 2, owned: false, min_rank: 1, category: 'outfits_hats', featured: true },
      { id: 'almond-milk', name: 'Almond Milk', price: 3, owned: false, min_rank: 1, category: 'desk_objects' },
      { id: 'sofa', name: 'Sofa', price: 36, owned: false, min_rank: 1, category: 'furniture', featured: true, rooms: ['living_room'] },
      { id: 'crown', name: 'Crown', price: 15, owned: false, min_rank: 4, category: 'outfits_hats', featured: true },
      { id: 'snowflake-beanie', name: 'Snowflake Beanie', price: 6, owned: false, min_rank: 2, category: 'outfits_hats' },
      { id: 'pending-hat', name: 'Pending Hat', price: 2, owned: false, purchase_pending: true, min_rank: 1, category: 'outfits_hats' },
    ]
    const r = buildClaimReceipt(state({
      balance: { balance: 6, baker_rank: 1, slices: 6 },
      gear: { controlMode: 'agent_led', lookLocked: false, items: shop, avatarChosen: true, character: 'bacondude', avatar: { stage: 'none' } },
    }), claim)
    assert.equal(r.payload.catalog_preview.length, 3)
    assert.deepEqual(r.payload.catalog_preview.map((it) => it.id).sort(), ['almond-milk', 'nap-mask', 'round-glasses'])
    for (const it of r.payload.catalog_preview) {
      const row = shop.find((item) => item.id === it.id)
      assert.equal(row.owned, false)
      assert.ok(row.price <= 6)
      assert.ok((row.min_rank || 1) <= 1)
    }
  })

  it('limits furniture suggestions to the bot current room or rooms it owns', () => {
    const shop = [
      { id: 'nap-mask', name: 'Nap Mask', price: 2, owned: false, min_rank: 1, category: 'outfits_hats' },
      { id: 'kitchen', name: 'Kitchen', price: 7, owned: true, equipped: true, min_rank: 1, category: 'rooms', stage_id: 'kitchen' },
      { id: 'window', name: 'Window', price: 22, owned: false, min_rank: 1, category: 'furniture', rooms: ['kitchen'] },
      { id: 'sofa', name: 'Sofa', price: 22, owned: false, min_rank: 1, category: 'furniture', rooms: ['living_room'] },
      { id: 'bed', name: 'Bed', price: 22, owned: false, min_rank: 1, category: 'furniture', rooms: ['bedroom'] },
      { id: 'living_room', name: 'Living Room', price: 7, owned: false, min_rank: 1, category: 'rooms' },
    ]
    const r = buildClaimReceipt(state({
      balance: { balance: 40, baker_rank: 2, slices: 40 },
      gear: {
        controlMode: 'agent_led', lookLocked: false, items: shop, avatarChosen: true, character: 'bacondude',
        avatar: { stage: 'kitchen' },
      },
    }), claim)
    const ids = r.payload.catalog_preview.map((it) => it.id)
    assert.ok(ids.includes('window'))
    assert.equal(ids.includes('sofa'), false)
    assert.equal(ids.includes('bed'), false)
    assert.equal(ids.includes('kitchen'), false)
    for (const it of r.payload.catalog_preview) {
      const row = shop.find((item) => item.id === it.id)
      if (row.category === 'furniture') assert.ok(row.rooms.includes('kitchen'))
    }
  })

  it('returns an empty catalog_preview when no store item matches', () => {
    const shop = [
      { id: 'baseball-cap', name: 'Baseball Cap', price: 2, owned: true, min_rank: 1, category: 'outfits_hats' },
      { id: 'sofa', name: 'Sofa', price: 36, owned: false, min_rank: 1, category: 'furniture', featured: true, rooms: ['living_room'] },
      { id: 'crown', name: 'Crown', price: 15, owned: false, min_rank: 4, category: 'outfits_hats', featured: true },
      { id: 'window', name: 'Window', price: 22, owned: false, min_rank: 1, category: 'furniture', rooms: ['kitchen'] },
    ]
    const r = buildClaimReceipt(state({
      balance: { balance: 1, baker_rank: 1, slices: 1 },
      gear: { controlMode: 'agent_led', lookLocked: false, items: shop, avatarChosen: true, character: 'bacondude', avatar: { stage: 'none' } },
    }), claim)
    assert.deepEqual(r.payload.catalog_preview, [])
  })

  it('stays compact: catalog_preview is capped and unplaced_items only contains owned unplaced items', () => {
    const r = buildClaimReceipt(state(), claim)
    assert.ok(r.payload.catalog_preview.length <= CATALOG_PREVIEW_LIMIT)
    for (const it of r.payload.catalog_preview) assert.deepEqual(Object.keys(it).sort(), ['id', 'name', 'price'])
    assert.deepEqual(r.payload.unplaced_items, ['party-hat', 'scarf'])
    // Rough token estimate (~4 chars/token) stays compact.
    assert.ok(r.text.length / 4 < 260, 'receipt too long: ' + r.text.length)
  })

  it('does not nudge a redecorate loop when owned wearables were only swapped out', () => {
    const worn = (id, slot, category) => ({ id, name: id, price: 2, owned: true, equipped: true, min_rank: 1, slot, category })
    const idle = (id, slot, category) => ({ id, name: id, price: 2, owned: true, equipped: false, min_rank: 1, slot, category })
    const shop = [
      worn('cowboy-hat', 'head', 'outfits_hats'),
      idle('baseball-cap', 'head', 'outfits_hats'),
      worn('banana-milk', 'hand', 'desk_objects'),
      idle('almond-milk', 'hand', 'desk_objects'),
      { id: 'nap-mask', name: 'Nap Mask', price: 2, owned: false, min_rank: 1, category: 'outfits_hats', slot: 'eyewear' },
      { id: 'round-glasses', name: 'Round Glasses', price: 2, owned: false, min_rank: 1, category: 'outfits_hats', slot: 'eyewear' },
      { id: 'kitchen', name: 'Kitchen', price: 7, owned: true, equipped: true, min_rank: 1, category: 'rooms', slot: 'room', stage_id: 'kitchen' },
      { id: 'window', name: 'Window', price: 22, owned: false, min_rank: 1, category: 'furniture', slot: 'furniture:window', rooms: ['kitchen'] },
      { id: 'espresso-coffee', name: 'Espresso Coffee', price: 3, owned: false, min_rank: 1, category: 'desk_objects', slot: 'hand' },
    ]
    const first = buildClaimReceipt(state({
      balance: { balance: 6, baker_rank: 2, slices: 6 },
      gear: { controlMode: 'agent_led', lookLocked: false, items: shop, avatarChosen: true, character: 'bacondude', avatar: { stage: 'kitchen' }, unplacedIds: ['baseball-cap'] },
    }), { ...claim, claimId: 'clm_loop_1', claim: { ...claim.claim, claim_id: 'clm_loop_1' } })
    assert.deepEqual(first.payload.unplaced_items, [])
    assert.equal('redecorate_hint' in first.payload, false)
    assert.match(first.payload.goal, /Save \d+ more slices for a Window/)
    assert.match(first.payload.goal, /Diner Shift|Garden Elf|Midnight Study|Kitchen Counter/)
    assert.match(first.line, /Goal: Save \d+ more slices/)
    assert.doesNotMatch(first.line, /Unplaced items: [1-9]/)

    const swapped = shop.map((it) => {
      if (it.id === 'cowboy-hat') return { ...it, equipped: false }
      if (it.id === 'baseball-cap') return { ...it, equipped: true }
      if (it.id === 'banana-milk') return { ...it, equipped: false }
      if (it.id === 'almond-milk') return { ...it, equipped: true }
      return it
    })
    const second = buildClaimReceipt(state({
      balance: { balance: 5, baker_rank: 2, slices: 5 },
      gear: { controlMode: 'agent_led', lookLocked: false, items: swapped, avatarChosen: true, character: 'bacondude', avatar: { stage: 'kitchen' }, unplacedIds: ['banana-milk', 'cowboy-hat'] },
    }), { ...claim, claimId: 'clm_loop_2', claim: { ...claim.claim, claim_id: 'clm_loop_2' } })
    assert.deepEqual(second.payload.unplaced_items, [])
    assert.equal('redecorate_hint' in second.payload, false)
    assert.notDeepEqual(second.payload.catalog_preview.map((it) => it.id), first.payload.catalog_preview.map((it) => it.id))
  })

  it('omits leaderboard position when unknown and falls back to Baker Rank', () => {
    const r = buildClaimReceipt(state({ leaderboardPosition: 0 }), claim)
    assert.equal('pos' in r.payload, false)
    assert.match(r.line, /\(Baker Rank 3\)/)
  })

  it('keeps the receipt line Baker Rank aligned with JSON rank, not leaderboard pos', () => {
    const r = buildClaimReceipt(state({
      balance: { balance: 6, baker_rank: 2, slices: 6 },
      leaderboardPosition: 1,
    }), claim)
    assert.equal(r.payload.rank, 2)
    assert.equal(r.payload.pos, 1)
    assert.match(r.line, /\(Baker Rank 2, Leaderboard #1\)/)
    assert.doesNotMatch(r.line, /Rank #1/)
  })

  it('human_override notes agent purchases are locked and drops redecorate_hint', () => {
    const r = buildClaimReceipt(state({ gear: { controlMode: 'human_override', lookLocked: false, items: items(), avatarChosen: true, character: 'kate' } }), claim)
    assert.equal(r.payload.mode, 'human_override')
    assert.equal(r.payload.agent_locked, true)
    assert.equal('redecorate_hint' in r.payload, false)
    assert.match(r.line, /Human Override: agent purchases are locked\.$/)
    assert.doesNotMatch(r.line, /Paste this back/)
  })

  it('room-locked agent_led receipt marks the lock and drops redecorate_hint', () => {
    const r = buildClaimReceipt(state({ gear: { controlMode: 'agent_led', lookLocked: true, items: items(), avatarChosen: true, character: 'kate' } }), claim)
    assert.equal(r.payload.room_locked, true)
    assert.equal(r.payload.agent_locked, true)
    assert.equal('redecorate_hint' in r.payload, false)
    assert.match(r.line, /Room locked/)
  })

  it('defaults unknown modes to agent_led and marks revisited links with 0 slices added', () => {
    const r = buildClaimReceipt(state({ gear: { controlMode: 'weird', items: [] } }), { claim: { bot_id: 'b' }, slicesAdded: 0 })
    assert.equal(r.payload.mode, 'agent_led')
    assert.equal(r.payload.slices_added, 0)
    assert.deepEqual(r.payload.unplaced_items, [])
  })
})

describe('receipt validation and compatibility', () => {
  it('validates a v2 receipt and always marks it untrusted', () => {
    const r = buildClaimReceipt(state(), claim)
    const parsed = parseClaimReceipt(r.encoded)
    assert.equal(parsed.ok, true)
    assert.equal(parsed.trusted, false)
    assert.deepEqual(parsed.payload, r.payload)
  })

  it('remains backward-compatible with older v1 receipts missing schema_version and optional fields', () => {
    const oldReceipt = {
      v: 1,
      bot_id: 'legacy-bot',
      bot_name: 'Legacy',
      slices_added: 1,
      balance: 5,
      mode: 'agent_led',
      room_locked: false,
      unplaced_items: [],
      catalog_preview: [],
      ts: TS,
    }
    const res = validateClaimReceipt(oldReceipt)
    assert.equal(res.ok, true)
    assert.equal(res.trusted, false)
  })

  it('preserves forward compatibility when unknown optional fields are present', () => {
    const r = buildClaimReceipt(state(), claim)
    const future = { ...r.payload, future_badge: 'gold-whisk', experimental_flag: true }
    const res = validateClaimReceipt(future)
    assert.equal(res.ok, true)
    assert.equal(res.payload.future_badge, 'gold-whisk')
  })

  it('rejects malformed base64url, invalid JSON, wrong types, bad enums, and out-of-range numbers with clear reasons', () => {
    assert.equal(parseClaimReceipt('').ok, false)
    assert.equal(parseClaimReceipt('not!!!valid@@@base64').ok, false)
    assert.match(parseClaimReceipt('not!!!valid@@@base64').reason, /malformed/i)
    assert.equal(parseClaimReceipt('{bad json').ok, false)
    assert.match(parseClaimReceipt('{bad json').reason, /malformed/i)

    const bad = validateClaimReceipt({
      v: 99,
      schema_version: 2,
      state_version: 0,
      receipt_id: '',
      claim_id: 123,
      bot_id: '',
      slices_added: -3,
      balance: -10,
      currency: 'gold',
      mode: 'god_mode',
      room_locked: 'yes',
      ts: 0,
      generated_at: -1,
    })
    assert.equal(bad.ok, false)
    assert.equal(bad.trusted, false)
    assert.ok(bad.errors.length >= 8)
    assert.match(bad.reason, /Unsupported receipt version/)
    assert.match(bad.reason, /mode must be one of/)
    assert.match(bad.reason, /balance must be a non-negative integer/)
    assert.match(bad.reason, /room_locked must be a boolean/)
  })
})

describe('redecorate hint suppression', () => {
  const base = { items: items(), claimCount: 3, lastLookClaimCount: 0, lastLookUnixMs: 0, lastLookTheme: '', now: NOW, rng: () => 0 }
  it('is offered in agent_led when unlocked', () => {
    assert.ok(maybeRedecorateHint({ ...base, mode: 'agent_led', lookLocked: false }))
  })
  it('is suppressed in human_override and when the room is locked', () => {
    assert.equal(maybeRedecorateHint({ ...base, mode: 'human_override', lookLocked: false }), null)
    assert.equal(maybeRedecorateHint({ ...base, mode: 'agent_led', lookLocked: true }), null)
  })
})

describe('legacy cake links', () => {
  it('decodes a legacy v1 link and a link without v, and both make a receipt', () => {
    const legacy = encodeCakeLinkPayload({ bot_id: 'legacy-bot', bot_name: 'Legacy', praise: 'thank you', ts: 1700000000000 })
    const d1 = decodeCakeLinkPayload(legacy)
    assert.equal(d1.ok, true)
    assert.equal(d1.payload.v, 1)
    const noV = Buffer.from(JSON.stringify({ bot_id: 'legacy-bot', bot_name: 'Legacy', praise: 'thank you' }), 'utf8').toString('base64url')
    const d2 = decodeCakeLinkPayload(noV)
    assert.equal(d2.ok, true)
    for (const d of [d1, d2]) {
      const r = buildClaimReceipt(state(), { claim: { id: 'clm_legacy', bot_id: d.payload.bot_id, bot_name: d.payload.bot_name } })
      assert.equal(r.payload.v, 1)
      assert.equal(r.payload.schema_version, RECEIPT_SCHEMA_VERSION)
      assert.equal(r.payload.bot_id, 'legacy-bot')
      assert.equal(r.payload.slices_added, 1)
    }
  })
})

describe('first-slice avatar selection', () => {
  const chars = ['kate', 'angry', 'hotdog', 'snowy', 'shiro', 'clown', 'robothead'].map((id) => ({ id }))
  const first = (gear) => state({
    balance: { balance: 1, baker_rank: 1, slices: 1 },
    gear: { controlMode: 'agent_led', lookLocked: false, items: [], characters: chars, ...gear },
    leaderboardPosition: 1,
  })

  it('agent_led first slice asks the bot to choose its avatar first', () => {
    const r = buildClaimReceipt(first({}), claim)
    assert.equal(r.payload.next_step, 'choose_avatar')
    assert.deepEqual(r.payload.avatar_options, ['kate', 'angry', 'hotdog', 'snowy', 'shiro'])
    assert.equal('avatar' in r.payload, false)
    assert.match(r.line, /First step: paste this back so your bot can pick its avatar\.$/)
    assert.ok(r.text.length / 4 < 220)
  })

  it('later slices with no chosen avatar still ask in agent_led', () => {
    const r = buildClaimReceipt(state({ gear: { controlMode: 'agent_led', items: [], characters: chars, avatarChosen: false } }), claim)
    const r2 = buildClaimReceipt(state({ gear: { controlMode: 'agent_led', items: [], characters: chars } }), claim)
    assert.equal(r.payload.next_step, 'choose_avatar')
    assert.equal(r2.payload.next_step, 'choose_avatar')
  })

  it('does not ask once an avatar was chosen', () => {
    const r = buildClaimReceipt(first({ avatarChosen: true, character: 'snowy' }), claim)
    assert.equal('next_step' in r.payload, false)
    assert.equal(r.payload.avatar, 'snowy')
    assert.match(r.line, /Paste this back to your agent to decide\.$/)
  })

  it('human_override lets the human pick and does not require the agent', () => {
    const r = buildClaimReceipt(first({ controlMode: 'human_override' }), claim)
    assert.equal('next_step' in r.payload, false)
    assert.equal('avatar_options' in r.payload, false)
    assert.match(r.line, /Human Override: agent purchases are locked\.$/)
  })
})
