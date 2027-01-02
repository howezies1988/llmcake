import { staticAssetUrl } from './mode.js'
import { previewFurniture } from '../domain/rooms.js'
// D1-authoritative bakery store adapter for the GitHub Pages frontend.
// All balances, claims, inventory, placements, control mode, room lock, avatar choice,
// and transaction history live in Cloudflare D1 via the Worker REST API (cakeApi.js).
// Legacy browser localStorage state (llmcake.publicLedger.v1 / llmcake.publicWardrobe.v1)
// is deprecated and removed on first load via migrateAndClearLegacyLocalStorage().
import { decodeCakeLinkPayload, hashLinkPayload } from './cakeLinks.js'
import { evaluatePraise, getWasmCatalog } from './wasm.js'
import { publishPublicLedger } from './sliceEvents.js'
import { canonicalGearId, GEAR_ALIASES } from '../domain/gearAliases.js'
import { displayItemStatus } from '../../../shared/displayItems.js'
import { bakeryStoreItems } from '../../../shared/bakeryStore.js'
import {
  DECIDED_BY_AGENT,
  DECIDED_BY_HUMAN,
  MODE_AGENT_LED,
  MODE_HUMAN_OVERRIDE,
  normalizeMode,
} from '../domain/controlMode.js'
import { canonicalAvatarId } from '../domain/avatarAliases.js'
import { isKnownAvatar, avatarLabel } from '../../../registry/src/avatars.js'
import { getOrCreateOwnerKey, getOwnerKey } from './registry.js'
import { resolveClaimIdentity } from './botIdentity.js'
import { parseBotActionLink } from '../domain/botActionLink.js'
import {
  OFFLINE_ERROR_MESSAGE,
  apiGetBot,
  apiGetCatalog,
  apiGetLeaderboard,
  apiPatchMode,
  apiPostBuy,
  apiPostClaim,
  apiPostRedecorate,
  apiUpsertBot,
  makeRequestId,
  migrateAndClearLegacyLocalStorage,
} from './cakeApi.js'

export const STATE_VERSION = 2
const SLICES_PER_CAKE = 7

// Non-authoritative in-memory read cache (display-only fallback when API is temporarily unreachable).
const inMemoryBotCache = new Map()
const inMemoryProcessedActions = new Set()
let inMemoryCatalogCache = null
let inMemoryCatalogSource = null
let staticArtPromise = null
let lastApiOffline = false
let lastApiError = ''
let legacyMigrationPromise = null
let legacyMigrationResult = null

const RANKS = [
  { rank: 1, title: 'Crumb Rookie', min: 0 },
  { rank: 2, title: 'Sous Whisk', min: 5 },
  { rank: 3, title: 'Pastry Pro', min: 14 },
  { rank: 4, title: 'Tier Architect', min: 28 },
  { rank: 5, title: 'Grand Patissier', min: 56 },
]

function rankFor(totalEarned) {
  const n = Math.max(0, Number(totalEarned || 0))
  let cur = RANKS[0]
  let next = RANKS[1]?.min || 0
  for (let i = 0; i < RANKS.length; i += 1) {
    if (n >= RANKS[i].min) {
      cur = RANKS[i]
      next = RANKS[i + 1] ? RANKS[i + 1].min : 0
    }
  }
  return { rank: cur.rank, title: cur.title, nextSlices: next }
}

function normBotId(botId) {
  const s = String(botId || '').trim().toLowerCase()
  return s || 'default'
}

export function runLegacyMigration(opts = {}) {
  if (!legacyMigrationPromise) {
    legacyMigrationPromise = migrateAndClearLegacyLocalStorage(opts)
      .then((res) => {
        legacyMigrationResult = res
        return res
      })
      .catch(() => ({ migrated: false, clearedKeys: [], verifiedClaims: 0, skippedCount: 0, note: '' }))
  }
  return legacyMigrationPromise
}

export function getLegacyMigrationResult() {
  return legacyMigrationResult
}

export function resetApiStoreCache() {
  inMemoryBotCache.clear()
  inMemoryProcessedActions.clear()
  inMemoryCatalogCache = null
  inMemoryCatalogSource = null
  staticArtPromise = null
  lastApiOffline = false
  lastApiError = ''
  legacyMigrationPromise = null
  legacyMigrationResult = null
}

export function getApiHealth() {
  return {
    authoritativeSource: 'd1-api',
    offline: lastApiOffline,
    lastError: lastApiError,
    stateVersion: STATE_VERSION,
  }
}

// Backward-compatible alias for UI components inspecting storage/API health.
export function getStorageHealth() {
  return {
    available: !lastApiOffline,
    fallbackActive: lastApiOffline,
    authoritativeSource: 'd1-api',
    offline: lastApiOffline,
    lastError: lastApiError,
    stateVersion: STATE_VERSION,
  }
}

export function resetStorageFallback() {
  lastApiOffline = false
  lastApiError = ''
}

function recordApiResult(res) {
  if (res && res.offline) {
    lastApiOffline = true
    lastApiError = res.error || OFFLINE_ERROR_MESSAGE
  } else if (res && res.ok) {
    lastApiOffline = false
    lastApiError = ''
  }
}

function emptyBotView(botId) {
  return {
    bot_id: botId,
    bot_name: botId,
    display_name: botId,
    assistant_kind: 'custom',
    avatar_config: { style: 'character', character: '', stage: 'none', equipped_items: {} },
    balance: 0,
    total_earned: 0,
    rank: 1,
    rank_title: 'Crumb Rookie',
    mode: MODE_AGENT_LED,
    room_locked: false,
    owned_items: [],
    placed_items: [],
    unplaced_items: [],
    recent_ledger: [],
    config: { theme: 'classic-bakery', season: 'winter', cadence: 'seasonal' },
    stale: false,
    offline: false,
  }
}

async function fetchAuthoritativeBot(botId) {
  await runLegacyMigration()
  const id = normBotId(botId)
  const ownerKey = getOwnerKey(id)
  const res = await apiGetBot(id, { ownerKey })
  recordApiResult(res)

  if (res.ok && res.data) {
    const view = { ...res.data, stale: false, offline: false }
    inMemoryBotCache.set(id, view)
    return { ok: true, bot: view, offline: false, notFound: false }
  }
  if (res.status === 404) {
    const empty = emptyBotView(id)
    inMemoryBotCache.set(id, empty)
    return { ok: true, bot: empty, offline: false, notFound: true }
  }
  const cached = inMemoryBotCache.get(id)
  if (cached) {
    return { ok: false, bot: { ...cached, stale: true, offline: Boolean(res.offline) }, offline: Boolean(res.offline), error: res.error }
  }
  return { ok: false, bot: { ...emptyBotView(id), stale: true, offline: Boolean(res.offline) }, offline: Boolean(res.offline), error: res.error }
}

// Legacy compatibility stubs (authoritative ledger lives in D1, never localStorage).
export function loadLedger() {
  const claims = []
  for (const bot of inMemoryBotCache.values()) {
    for (const row of bot.recent_ledger || []) {
      if (row.event_type === 'claim') {
        claims.push({
          id: row.claim_id || row.id,
          bot_id: bot.bot_id,
          bot_name: bot.bot_name,
          created_unix_ms: row.ts,
          cake_id: row.metadata?.cake_id || 'celebration-cake',
          cake_name: 'Celebration Cake',
        })
      }
    }
  }
  return { v: STATE_VERSION, claims, notes: {}, shoutouts: {} }
}

export function saveLedger() {
  // No-op: D1 is the authoritative source of truth.
  return false
}

export function exportLedgerCode() {
  return ''
}

export function importLedgerCode() {
  return { ok: false, error: "Your slices are now saved online, so this old backup can't be imported." }
}

export function exportPublicReceipts() {
  return []
}

export function applyMergedPublicReceipts() {
  return { added: 0 }
}

export async function staticPostClaim(feedback, botId = '', botName = '') {
  await runLegacyMigration()
  const id = normBotId(botId)
  const ownerKey = getOrCreateOwnerKey(id)
  const ts = Date.now()
  const claimId = makeRequestId('clm')

  const res = await apiPostClaim(
    {
      bot_id: id,
      bot_name: botName || id,
      praise: String(feedback || ''),
      ts,
      claim_id: claimId,
    },
    { ownerKey },
  )
  recordApiResult(res)

  if (!res.ok) {
    return {
      awarded: false,
      status: res.status || 0,
      reason: res.reason || (res.offline ? 'offline' : ''),
      error: res.error || OFFLINE_ERROR_MESSAGE,
      offline: Boolean(res.offline),
      claim: null,
    }
  }

  const d = res.data
  const claim = {
    id: d.claim_id,
    claim_id: d.claim_id,
    receipt_id: d.receipt_id,
    bot_id: d.bot_id,
    bot_name: d.bot_name,
    created_unix_ms: ts,
    cake_id: 'celebration-cake',
    cake_name: 'Celebration Cake',
    slices_added: d.slices_added,
    balance: d.balance,
    total_earned: d.total_earned,
    auto_buy: d.auto_buy || null,
    decision_prompt: d.decision_prompt,
    config: d.config,
  }
  await fetchAuthoritativeBot(d.bot_id)
  publishPublicLedger({ claims: [claim] })
  return { awarded: !d.duplicate, duplicate: Boolean(d.duplicate), status: res.status, reason: '', claim, apiResponse: d }
}

export async function claimFromCakeLink(rawParam) {
  await runLegacyMigration()
  const decoded = decodeCakeLinkPayload(rawParam)
  if (!decoded || !decoded.ok) {
    return { ok: false, awarded: false, reason: 'invalid-link', error: decoded?.error || 'Invalid cake link.' }
  }
  const payload = decoded.payload || {}
  const identity = resolveClaimIdentity(payload.bot_id || payload.b || '', payload.bot_name || payload.n || '')
  const botId = normBotId(identity.bot_id || payload.bot_id || payload.b)
  const botName = identity.bot_name || payload.bot_name || payload.n || botId
  const ownerKey = getOrCreateOwnerKey(botId)
  const claimId = payload.claim_id || payload.cid || (await hashLinkPayload(rawParam))

  const res = await apiPostClaim(
    {
      d: typeof rawParam === 'string' ? rawParam : undefined,
      bot_id: botId,
      bot_name: botName,
      praise: payload.praise || payload.p || '',
      ts: payload.ts || Date.now(),
      claim_id: claimId,
      claim_token: payload.claim_token || undefined,
    },
    { ownerKey },
  )
  recordApiResult(res)

  if (!res.ok) {
    return {
      ok: false,
      awarded: false,
      offline: Boolean(res.offline),
      status: res.status,
      reason: res.reason || (res.offline ? 'offline' : 'claim-failed'),
      error: res.error || OFFLINE_ERROR_MESSAGE,
    }
  }

  const d = res.data
  await fetchAuthoritativeBot(d.bot_id)
  const claim = {
    id: d.claim_id,
    claim_id: d.claim_id,
    receipt_id: d.receipt_id,
    bot_id: d.bot_id,
    bot_name: d.bot_name,
    created_unix_ms: Date.now(),
    cake_id: 'celebration-cake',
    cake_name: 'Celebration Cake',
    size: 'slice',
    size_label: d.duplicate ? 'Already credited' : '+1 slice',
    feedback: payload.praise || '',
    auto_buy: d.auto_buy || null,
    balance: d.balance,
    total_earned: d.total_earned,
  }
  if (!d.duplicate) publishPublicLedger({ claims: [claim] })

  return {
    ok: true,
    awarded: !d.duplicate,
    duplicate: Boolean(d.duplicate),
    assignedIdentity: identity && identity.assigned ? identity : null,
    claim,
    claim_id: d.claim_id,
    receipt_id: d.receipt_id,
    slices_added: d.slices_added,
    balance: d.balance,
    total_earned: d.total_earned,
    rank: d.rank,
    rank_title: d.rank_title,
    mode: d.mode,
    room_locked: d.room_locked,
    owned_items: d.owned_items,
    placed_items: d.placed_items,
    unplaced_items: d.unplaced_items,
    catalog_preview: d.catalog_preview,
    config: d.config,
    redecorate_hint: d.redecorate_hint,
    decision_prompt: d.decision_prompt,
  }
}

export async function staticGetClaims(botId = '') {
  const { bot } = await fetchAuthoritativeBot(botId)
  const claims = (bot.recent_ledger || [])
    .filter((r) => r.event_type === 'claim')
    .map((r) => ({
      id: r.claim_id || r.id,
      bot_id: bot.bot_id,
      bot_name: bot.bot_name,
      created_unix_ms: r.ts,
      cake_id: r.metadata?.cake_id || 'celebration-cake',
      cake_name: 'Celebration Cake',
      decided_by: r.decided_by,
    }))
  return { claims, total: bot.total_earned, stale: Boolean(bot.stale), offline: Boolean(bot.offline) }
}

export async function staticGetCakes() {
  try {
    const cat = await getWasmCatalog()
    // Match the local API adapter, which returns the cake array itself.
    return Array.isArray(cat?.cakes) ? cat.cakes : []
  } catch {
    return []
  }
}

export async function staticGetBalance(botId = '') {
  const { bot, offline, notFound, ok, error } = await fetchAuthoritativeBot(botId)
  const total = Number(bot.total_earned || 0)
  const bal = Number(bot.balance || 0)
  const spent = Math.max(0, total - bal)
  const r = rankFor(total)
  return {
    exists: ok ? !notFound : null,
    error: error || '',
    slices: bal,
    cake_progress: total % SLICES_PER_CAKE,
    baker_rank: r.rank,
    baker_rank_title: r.title,
    leaderboard_position: bot.leaderboard_position ?? null,
    avatar_config: bot.avatar_config || {},
    character: botCharacter(bot),
    streak_days: Math.max(0, Number(bot.streak_days) || 0),
    best_streak_days: Math.max(0, Number(bot.best_streak_days) || 0),
    bot_id: bot.bot_id,
    bot_name: bot.bot_name,
    total,
    total_earned: total,
    earned: total,
    spent,
    balance: bal,
    cakes: Math.floor(total / SLICES_PER_CAKE),
    full_cakes: Math.floor(total / SLICES_PER_CAKE),
    progress: total % SLICES_PER_CAKE,
    slices_per_cake: SLICES_PER_CAKE,
    rank: r.rank,
    rank_title: r.title,
    next_rank_slices: r.nextSlices,
    mode: bot.mode,
    room_locked: Boolean(bot.room_locked),
    stale: Boolean(bot.stale),
    offline: Boolean(offline || bot.offline),
  }
}

export async function staticGetBots() {
  await runLegacyMigration()
  const res = await apiGetLeaderboard({ limit: 50 })
  recordApiResult(res)
  if (!res.ok || !res.data) {
    const bots = [...inMemoryBotCache.values()].map((b) => ({
      bot_id: b.bot_id,
      bot_name: b.bot_name,
      total: b.total_earned,
      balance: b.balance,
      stale: true,
    }))
    return { bots, stale: true, offline: Boolean(res.offline) }
  }
  const bots = (res.data.entries || []).map((e) => ({
    bot_id: e.bot_id,
    bot_name: e.bot_name,
    total: e.total_earned,
    total_earned: e.total_earned,
    balance: e.balance,
    rank: e.rank,
    leaderboard_position: e.rank,
    avatar_config: e.avatar_config || {},
    character_id: e.avatar_config && typeof e.avatar_config.character === 'string' ? canonicalAvatarId(e.avatar_config.character) : '',
  })).filter((e) => e.bot_id !== 'default')
  return { bots, stale: false, offline: false }
}

export async function staticGetPraise() {
  return { praise: [] }
}

export async function staticGetCakesGallery() {
  return { cakes: await staticGetCakes() }
}

export async function staticPostCakeNote() {
  return { ok: false, error: 'Cake notes require server persistence.' }
}

export async function staticPostBotShoutout() {
  return { ok: false, error: 'Shoutouts require server persistence.' }
}

// Presentation only: prices, ranks, featuring and availability always come from D1.
function loadStaticArtCatalog() {
  if (staticArtPromise) return staticArtPromise
  const pending = (async () => {
    try {
      const res = await globalThis.fetch(staticAssetUrl('wardrobe-catalog.json'))
      if (!res || !res.ok) return null
      const data = await res.json()
      return data && typeof data === 'object' && Array.isArray(data.shop_items) ? data : null
    } catch {
      return null
    }
  })()
  staticArtPromise = pending
  pending.then((data) => {
    if (!data && staticArtPromise === pending) staticArtPromise = null
  })
  return pending
}

const ART_FIELDS = ['url', 'stage_id', 'rarity', 'wardrobe_slot', 'scale', 'offset_x', 'offset_y', 'rotation_deg', 'file', 'width', 'height', 'rooms', 'x', 'y', 'slots', 'fixture']

function staticArtIndex(art) {
  const index = new Map()
  if (!art) return index
  const add = (id, source) => {
    if (!source || typeof id !== 'string' || !id) return
    const entry = index.get(id) || {}
    for (const field of ART_FIELDS) {
      if (source[field] !== undefined && source[field] !== null && source[field] !== '') entry[field] = source[field]
    }
    index.set(id, entry)
  }
  const list = (key) => (Array.isArray(art[key]) ? art[key] : [])
  for (const m of list('manifest')) {
    add(m.sku, m)
    index.get(m.sku).sku = m.sku
    index.get(m.sku).label = m.label
    index.get(m.sku).art_slot = m.slot
  }
  for (const it of list('shop_items')) {
    add(it.id, it)
    if (it.category === 'rooms' && it.stage_id) add(it.stage_id, it)
  }
  for (const st of list('stages')) {
    if (st.id && st.id !== 'none') {
      add(st.id, { url: st.url, stage_id: st.id, width: st.width, height: st.height })
    }
  }
  for (const fn of list('furniture')) add(fn.id, fn)
  return index
}

function findArt(index, id) {
  if (!id) return {}
  return index.get(id) || index.get(canonicalGearId(id)) || {}
}

export function normalizeWardrobeCatalog(cat, art = null) {
  if (!cat) return { items: [], metadata: {} }
  const items = bakeryStoreItems(Array.isArray(cat.items) ? cat.items : (Array.isArray(cat) ? cat : []), GEAR_ALIASES)
  const index = staticArtIndex(art)
  return {
    items: items.map((it) => {
      const id = it.item_id || it.id
      const visual = { ...findArt(index, id) }
      if (it.url) visual.url = it.url
      if (it.category && it.category !== 'rooms') delete visual.stage_id
      delete visual.art_slot
      if (it.category === 'rooms' || it.category === 'furniture') {
        delete visual.sku
        delete visual.label
      }
      return {
        ...visual,
        id,
        item_id: id,
        name: it.name || it.item_id || it.id,
        description: it.description || it.blurb || '',
        blurb: it.description || it.blurb || '',
        price: Number(it.price ?? it.cost ?? 0),
        cost: Number(it.price ?? it.cost ?? 0),
        category: it.category || 'outfits_hats',
        slot: it.slot || 'accessory',
        min_rank: Number(it.min_rank || 1),
        featured: Boolean(it.featured),
      }
    }),
    metadata: cat.metadata || {},
  }
}

export async function loadStaticWardrobeCatalog() {
  await runLegacyMigration()
  const [res, art] = await Promise.all([apiGetCatalog(), loadStaticArtCatalog()])
  recordApiResult(res)
  if (res.ok && res.data) {
    inMemoryCatalogSource = res.data
    inMemoryCatalogCache = normalizeWardrobeCatalog(res.data, art)
    return inMemoryCatalogCache
  }
  if (inMemoryCatalogCache) {
    if (art && inMemoryCatalogSource) inMemoryCatalogCache = normalizeWardrobeCatalog(inMemoryCatalogSource, art)
    return inMemoryCatalogCache
  }
  return { items: [], metadata: {} }
}

export function resetStaticWardrobeCatalog() {
  inMemoryCatalogCache = null
  inMemoryCatalogSource = null
  staticArtPromise = null
}

export function staticBotArcadeSpent() {
  return 0
}

export async function staticGetBotEconomy(botId = 'default') {
  const bal = await staticGetBalance(botId)
  return { earned: bal.total_earned, spent: bal.spent, balance: bal.balance, stale: bal.stale, offline: bal.offline }
}

export function staticBotSpent(botId) {
  const cached = inMemoryBotCache.get(normBotId(botId))
  if (!cached) return 0
  return Math.max(0, Number(cached.total_earned || 0) - Number(cached.balance || 0))
}

export function staticBotTotalSpent(botId) {
  return staticBotSpent(botId)
}

export async function staticGetGearManifest() {
  return loadStaticWardrobeCatalog()
}

export async function staticGetGearCatalog() {
  return loadStaticWardrobeCatalog()
}

export async function staticGetGear(botId = 'default') {
  const [{ bot, offline }, catalog] = await Promise.all([
    fetchAuthoritativeBot(botId),
    loadStaticWardrobeCatalog(),
  ])
  const artIndex = staticArtIndex(await loadStaticArtCatalog())
  const withArt = (rows) => (rows || []).map((row) => {
    const visual = findArt(artIndex, row.item_id)
    const out = { ...row }
    // Placement records keep their own id; only presentation fields are added.
    for (const field of ['url', 'stage_id', 'rarity']) {
      if (!out[field] && visual[field]) out[field] = visual[field]
    }
    if (out.stage_id && row.category !== 'rooms') delete out.stage_id
    return out
  })
  const ownedSet = new Set((bot.owned_items || []).map((i) => canonicalGearId(String(i.item_id || i.id || ''))))
  const placedSet = new Set((bot.placed_items || []).map((p) => canonicalGearId(String(p.item_id || p.id || ''))))
  const acquired = new Map((bot.owned_items || []).map((i) => [canonicalGearId(String(i.item_id || i.id || '')), Number(i.acquired_at) || 0]))
  const items = (catalog.items || []).map((it) => ({
    ...it,
    owned: ownedSet.has(it.item_id),
    equipped: placedSet.has(it.item_id),
    acquired_at: acquired.get(it.item_id) || 0,
  }))
  const r = rankFor(bot.total_earned)
  return {
    bot_id: bot.bot_id,
    bot_name: bot.bot_name,
    balance: bot.balance,
    total_earned: bot.total_earned,
    rank: r.rank,
    rank_title: r.title,
    mode: bot.mode,
    control_mode: bot.mode,
    room_locked: Boolean(bot.room_locked),
    look_locked: Boolean(bot.room_locked),
    avatar: bot.avatar_config || {},
    items,
    wishlistId: canonicalGearId(String((bot.avatar_config && (bot.avatar_config.wishlist_id || bot.avatar_config.wishlist_item_id)) || bot.wishlist_id || '')),
    owned_items: withArt(bot.owned_items),
    placed_items: withArt(bot.placed_items),
    unplaced_items: withArt(bot.unplaced_items),
    recent_ledger: bot.recent_ledger || [],
    config: bot.config || catalog.metadata || {},
    stale: Boolean(bot.stale),
    offline: Boolean(offline || bot.offline),
  }
}

function botStage(bot, index) {
  const placed = Array.isArray(bot && bot.placed_items) ? bot.placed_items : null
  // Derive the room from D1 placements: the stored avatar config can retain an
  // earlier room after the bot switches back to the plain background.
  if (placed) {
    const room = placed.find((row) => row && (row.slot === 'room' || row.category === 'rooms'))
    if (!room) return 'none'
    return findArt(index, room.item_id).stage_id || room.item_id
  }
  const stage = bot && bot.avatar_config && bot.avatar_config.stage
  return stage ? (findArt(index, stage).stage_id || stage) : 'none'
}

function botCharacter(bot) {
  const value = bot && bot.avatar_config && bot.avatar_config.character
  return typeof value === 'string' && value ? canonicalAvatarId(value) : ''
}

export async function staticGetAvatarOptions(botId = 'default') {
  const [{ bot }, art, catalog] = await Promise.all([
    fetchAuthoritativeBot(botId),
    loadStaticArtCatalog(),
    loadStaticWardrobeCatalog(),
  ])
  if (!art) return { characters: [] }
  const index = staticArtIndex(art)
  const owned = new Set((bot.owned_items || []).map((i) => i.item_id))
  const roomByStage = new Map()
  for (const it of catalog.items || []) {
    if (it.category === 'rooms') roomByStage.set(it.stage_id || it.id, it)
  }
  const ownedStages = new Set(['none'])
  for (const id of owned) {
    const visual = findArt(index, id)
    if (visual.stage_id) ownedStages.add(visual.stage_id)
  }
  const allStages = []
  for (const st of Array.isArray(art.stages) ? art.stages : []) {
    if (st.id === 'none') {
      allStages.push({ ...st })
      continue
    }
    const room = roomByStage.get(st.id)
    const isOwned = ownedStages.has(st.id)
    // Retired rooms remain visible only to bots that already own them.
    if (!room && !isOwned) continue
    allStages.push({
      ...st,
      owned: isOwned,
      ...(room ? { price: room.price, min_rank: room.min_rank } : {}),
    })
  }
  return {
    avatar: {
      ...(bot.avatar_config || {}),
      character: botCharacter(bot),
      stage: botStage(bot, index),
    },
    characters: Array.isArray(art.characters) ? art.characters : [],
    stages: allStages.filter((st) => st.id === 'none' || st.owned),
    all_stages: allStages,
    furniture: Array.isArray(art.furniture) ? art.furniture : [],
    layouts: art.layouts || {},
  }
}

// Additional presentation data for the live room view.
export async function staticGetRoomView(botId = 'default') {
  const [{ bot }, art] = await Promise.all([fetchAuthoritativeBot(botId), loadStaticArtCatalog()])
  const index = staticArtIndex(art)
  const stage = botStage(bot, index)
  const stages = art && Array.isArray(art.stages) ? art.stages : []
  const furniture = art && Array.isArray(art.furniture) ? art.furniture : []
  const equippedItems = {}
  const equippedGear = []
  for (const row of bot.placed_items || []) {
    const visual = findArt(index, row.item_id)
    if (row.category === 'furniture') {
      equippedGear.push({ id: row.item_id, category: 'furniture', equipped: true })
    } else if (row.category !== 'rooms' && visual.sku && visual.url) {
      const { art_slot: artSlot, ...details } = visual
      equippedItems[row.slot || row.item_id] = {
        ...details,
        id: row.item_id,
        name: row.name || visual.label,
        slot: artSlot,
        ...(row.slot === 'hand_left' ? { anchor: 'hand_left' } : {}),
      }
    }
  }
  const stageRow = stages.find((st) => st.id === stage)
  const view = {
    bot_name: bot.bot_name,
    stage,
    stage_url: stage !== 'none' && stageRow ? stageRow.url : '',
    stage_layout: (art && art.layouts && art.layouts[stage]) || null,
    furniture: previewFurniture(equippedGear, null, furniture, stage),
    equipped_items: equippedItems,
    owned_ids: (bot.owned_items || []).map((i) => i.item_id),
  }
  return { ...view, state_hash: JSON.stringify([bot.bot_id, botCharacter(bot), view]) }
}

function avatarRefusal(error, extra = {}) {
  return { ok: false, error, reason: error, ...extra }
}

async function writableAvatarBot(botId) {
  const raw = typeof botId === 'string' ? botId.trim().toLowerCase() : ''
  if (!raw || raw === 'default') {
    return { failure: avatarRefusal('No bot yet. Connect your bot before changing an avatar.') }
  }
  const id = normBotId(raw)
  const current = await fetchAuthoritativeBot(id)
  if (!current.ok || current.offline) {
    return { failure: avatarRefusal(OFFLINE_ERROR_MESSAGE, { offline: Boolean(current.offline) }) }
  }
  if (current.notFound || !current.bot || current.bot.bot_id !== id) {
    return { failure: avatarRefusal('Bot "' + id + '" was not found. Connect your bot before changing its avatar.') }
  }
  const ownerKey = getOwnerKey(id)
  if (!ownerKey) {
    return { failure: avatarRefusal('This browser does not hold the owner key for ' + id + '. No changes were saved.') }
  }
  return { id, ownerKey, bot: current.bot }
}

export async function staticChooseAvatar(botId = '', character = '', decidedBy = DECIDED_BY_HUMAN, requestId = '') {
  if (!isKnownAvatar(character)) {
    return avatarRefusal('Unknown avatar "' + String(character ?? '') + '". Use an exact avatar id from /avatars. No changes were saved.')
  }
  await runLegacyMigration()
  const target = await writableAvatarBot(botId)
  if (target.failure) return target.failure
  const { id, ownerKey } = target

  const res = await apiUpsertBot(
    {
      bot_id: id,
      update_only: true,
      avatar_only: true,
      avatar_config: { character },
      decided_by: decidedBy === DECIDED_BY_AGENT ? DECIDED_BY_AGENT : DECIDED_BY_HUMAN,
      ...(requestId ? { request_id: requestId } : {}),
    },
    { ownerKey },
  )
  recordApiResult(res)
  if (!res.ok) {
    return avatarRefusal(res.error || OFFLINE_ERROR_MESSAGE, { offline: Boolean(res.offline) })
  }
  const stored = res.data && res.data.bot && res.data.bot.avatar_config
  if (!stored || stored.character !== character) {
    return avatarRefusal('The server did not confirm that ' + avatarLabel(character) + ' was saved. Check your bot page.')
  }
  const fresh = await fetchAuthoritativeBot(id)
  if (fresh.ok && !fresh.notFound) {
    const actual = fresh.bot.avatar_config && fresh.bot.avatar_config.character
    if (actual !== character) {
      return avatarRefusal('Avatar mismatch: requested ' + avatarLabel(character) + ', but the saved avatar is ' + (actual ? avatarLabel(actual) : 'not chosen') + '.')
    }
  }
  return { ok: true, avatar: stored, character }
}

export async function staticPurchaseItem(itemId, botId = 'default', decidedBy = DECIDED_BY_HUMAN, opts = {}) {
  void decidedBy
  await runLegacyMigration()
  const id = normBotId(botId)
  const canonicalId = canonicalGearId(itemId)
  const ownerKey = getOrCreateOwnerKey(id)
  const requestId = opts.requestId || makeRequestId('buy')

  const res = await apiPostBuy({ bot_id: id, item_id: canonicalId, request_id: requestId }, { ownerKey })
  recordApiResult(res)
  if (!res.ok) {
    return {
      ok: false,
      offline: Boolean(res.offline),
      status: res.status,
      reason: res.reason || (res.offline ? 'offline' : 'buy-failed'),
      error: res.error || OFFLINE_ERROR_MESSAGE,
    }
  }
  await fetchAuthoritativeBot(id)
  return { ok: true, ...res.data }
}

export async function staticAssignItem(botId = 'default', itemId = '', equip = true, decidedBy = DECIDED_BY_HUMAN, opts = {}) {
  void decidedBy
  await runLegacyMigration()
  const id = normBotId(botId)
  const canonicalId = canonicalGearId(itemId)
  const ownerKey = getOrCreateOwnerKey(id)
  const [{ bot }, catalog] = await Promise.all([fetchAuthoritativeBot(id), loadStaticWardrobeCatalog()])
  const catItem = (catalog.items || []).find((i) => i.item_id === canonicalId)
  if (!catItem) return { ok: false, reason: 'item-not-found', error: 'Catalog item not found.' }

  const current = (bot.placed_items || []).map((p) => ({
    item_id: p.item_id,
    slot: p.slot,
    ...(p.position ? { position_json: p.position } : {}),
  }))
  const filtered = current.filter((p) => p.item_id !== canonicalId && (!equip || p.slot !== catItem.slot))
  if (equip) {
    filtered.push({ item_id: canonicalId, slot: catItem.slot })
  }

  const res = await apiPostRedecorate(
    { bot_id: id, placements: filtered, request_id: opts.requestId || makeRequestId('red') },
    { ownerKey },
  )
  recordApiResult(res)
  if (!res.ok) {
    return { ok: false, offline: Boolean(res.offline), reason: res.reason, error: res.error || OFFLINE_ERROR_MESSAGE }
  }
  await fetchAuthoritativeBot(id)
  return { ok: true, ...res.data }
}

export async function staticPostGear(itemId, equip = true, botId = 'default', decidedBy = DECIDED_BY_HUMAN, opts = {}) {
  const { bot } = await fetchAuthoritativeBot(botId)
  const canonicalId = canonicalGearId(itemId)
  const alreadyOwned = (bot.owned_items || []).some((i) => i.item_id === canonicalId)
  if (!alreadyOwned) {
    const buyRes = await staticPurchaseItem(canonicalId, botId, decidedBy, opts)
    if (!buyRes.ok) return buyRes
  }
  // Purchases are equipped by the server in the same transaction.
  // Do not follow up with another write that could override the look lock.
  if (!alreadyOwned) return { ok: true }
  if (equip) {
    return staticAssignItem(botId, canonicalId, true, decidedBy, opts)
  }
  return { ok: true }
}

export async function staticPatchAvatar(patch = {}, botId = '') {
  await runLegacyMigration()
  if (patch && Object.prototype.hasOwnProperty.call(patch, 'character')) {
    const keys = Object.keys(patch)
    if (keys.length === 1) return staticChooseAvatar(botId, patch.character, DECIDED_BY_HUMAN)
    if (!isKnownAvatar(patch.character)) {
      return avatarRefusal('Unknown avatar "' + String(patch.character ?? '') + '". Use an exact avatar id from /avatars. No changes were saved.')
    }
  }
  const target = await writableAvatarBot(botId)
  if (target.failure) return target.failure
  const { id, ownerKey } = target
  const clean = {}
  for (const key of ['style', 'character', 'stage', 'equipped_items', 'seed', 'profile_config']) {
    if (patch && Object.prototype.hasOwnProperty.call(patch, key)) clean[key] = patch[key]
  }
  // A change to clothing or rooms must never send back an older character.
  if (clean.character === undefined) delete clean.character
  const res = await apiUpsertBot(
    { bot_id: id, update_only: true, avatar_patch: true, avatar_config: clean, decided_by: DECIDED_BY_HUMAN },
    { ownerKey },
  )
  recordApiResult(res)
  if (!res.ok) {
    return avatarRefusal(res.error || OFFLINE_ERROR_MESSAGE, { offline: Boolean(res.offline) })
  }
  await fetchAuthoritativeBot(id)
  return { ok: true, avatar: res.data?.bot?.avatar_config || clean }
}

export async function staticPostWishlist() {
  return { ok: true }
}

export async function staticSetControlMode(botId, mode) {
  await runLegacyMigration()
  const id = normBotId(botId)
  const normalized = normalizeMode(mode)
  const ownerKey = getOrCreateOwnerKey(id)
  const res = await apiPatchMode(id, { mode: normalized }, { ownerKey })
  recordApiResult(res)
  if (!res.ok) {
    return { ok: false, offline: Boolean(res.offline), status: res.status, reason: res.reason, error: res.error || OFFLINE_ERROR_MESSAGE }
  }
  await fetchAuthoritativeBot(id)
  return { ok: true, ...res.data }
}

export async function staticSetLookLock(botId, locked) {
  await runLegacyMigration()
  const id = normBotId(botId)
  const ownerKey = getOrCreateOwnerKey(id)
  const res = await apiPatchMode(id, { room_locked: Boolean(locked) }, { ownerKey })
  recordApiResult(res)
  if (!res.ok) {
    return { ok: false, offline: Boolean(res.offline), status: res.status, reason: res.reason, error: res.error || OFFLINE_ERROR_MESSAGE }
  }
  await fetchAuthoritativeBot(id)
  return { ok: true, ...res.data }
}

export async function staticRedecorate(botId = 'default', { items = [], placements = null, avatar = '', requestId = '' } = {}) {
  await runLegacyMigration()
  const id = normBotId(botId)
  const ownerKey = getOrCreateOwnerKey(id)
  const catalog = await loadStaticWardrobeCatalog()
  const byId = new Map((catalog.items || []).map((it) => [it.item_id, it]))

  const normalizedPlacements = Array.isArray(placements)
    ? placements
    : (items || []).map((rawId) => {
        const cid = canonicalGearId(rawId)
        const cat = byId.get(cid)
        return { item_id: cid, slot: cat?.slot || 'accessory' }
      })

  const res = await apiPostRedecorate(
    {
      bot_id: id,
      placements: normalizedPlacements,
      request_id: requestId || makeRequestId('red'),
      ...(avatar ? { avatar } : {}),
    },
    { ownerKey },
  )
  recordApiResult(res)
  if (!res.ok) {
    return { ok: false, offline: Boolean(res.offline), status: res.status, reason: res.reason, error: res.error || OFFLINE_ERROR_MESSAGE }
  }
  await fetchAuthoritativeBot(id)
  return { ok: true, ...res.data }
}

export function staticSetPendingClaim() {
  return null
}

export function staticClearPendingClaim() {
  return null
}

export async function staticGetWallet(botId = 'default') {
  return staticGetBalance(botId)
}

export function botActionKey(payload, botId) {
  const id = normBotId(botId || payload?.bot_id)
  const actId = String(payload?.action_id || '').trim()
  return `${id}:${actId}`
}

async function applyBotAction(input) {
  await runLegacyMigration()
  const parsed = typeof input === 'string' ? parseBotActionLink(input) : { ok: true, payload: input }
  if (!parsed || !parsed.ok || !parsed.payload) {
    return { ok: false, status: 'invalid', error: parsed?.error || 'Malformed bot action link.' }
  }
  const payload = parsed.payload
  const botId = normBotId(payload.bot_id)
  const key = botActionKey(payload, botId)

  const { bot, offline } = await fetchAuthoritativeBot(botId)
  if (offline) {
    return { ok: false, offline: true, status: 'offline', error: OFFLINE_ERROR_MESSAGE }
  }
  if (bot.mode === MODE_HUMAN_OVERRIDE) {
    return { ok: false, status: 'blocked', reason: 'human_override', error: "You're picking items yourself, so your bot can't buy this item." }
  }

  if (payload.action === 'choose_avatar') {
    if (typeof payload.bot_id !== 'string' || !payload.bot_id.trim()) {
      return avatarRefusal('choose_avatar requires a bot id. No changes were saved.', { status: 'invalid' })
    }
    const res = await staticChooseAvatar(botId, payload.avatar, DECIDED_BY_AGENT, payload.action_id || '')
    if (!res.ok) return { ok: false, status: 'failed', error: res.error, reason: res.error }
    inMemoryProcessedActions.add(key)
    return { ok: true, status: 'applied', action: 'choose_avatar', avatar: res.character, avatar_name: avatarLabel(res.character), bot_id: botId }
  }

  if (payload.action === 'buy') {
    const res = await staticPurchaseItem(payload.item_id, botId, DECIDED_BY_AGENT, { requestId: payload.action_id || makeRequestId('act') })
    if (!res.ok) return { ok: false, status: 'failed', reason: res.reason, error: res.error }
    inMemoryProcessedActions.add(key)
    return {
      ok: true,
      status: res.idempotent_replay ? 'already_claimed' : 'applied',
      action: 'buy',
      item: res.item,
      balance: res.balance,
      bot_id: botId,
    }
  }

  if (payload.action === 'redecorate') {
    if (bot.room_locked) {
      return { ok: false, status: 'blocked', reason: 'room_locked', error: 'Room is locked.' }
    }
    const res = await staticRedecorate(botId, { items: payload.items || [], requestId: payload.action_id || makeRequestId('act') })
    if (!res.ok) return { ok: false, status: 'failed', reason: res.reason, error: res.error }
    inMemoryProcessedActions.add(key)
    return {
      ok: true,
      status: res.idempotent_replay ? 'already_claimed' : 'applied',
      action: 'redecorate',
      placements: res.placements,
      bot_id: botId,
    }
  }

  return { ok: false, status: 'invalid', error: 'Unsupported bot action.' }
}


async function fetchFreshApiBot(botId) {
  const id = normBotId(botId)
  const res = await apiGetBot(id, { ownerKey: getOwnerKey(id) })
  recordApiResult(res)
  if (!res.ok || !res.data || !res.data.bot_id) return null
  inMemoryBotCache.set(id, { ...res.data, stale: false, offline: false })
  return res.data
}

// Read-only snapshot of D1 for the claim page. Never falls back to cached or legacy state.
export async function staticGetClaimDisplay(botId = 'default') {
  await runLegacyMigration()
  const [bot, catalogRes, art] = await Promise.all([fetchFreshApiBot(botId), apiGetCatalog(), loadStaticArtCatalog()])
  recordApiResult(catalogRes)
  if (!bot) return null
  const catalog = catalogRes.ok && catalogRes.data ? normalizeWardrobeCatalog(catalogRes.data, art) : { items: [], metadata: {} }
  const owned = Array.isArray(bot.owned_items) ? bot.owned_items : []
  const placed = Array.isArray(bot.placed_items) ? bot.placed_items : []
  const unplaced = Array.isArray(bot.unplaced_items)
    ? bot.unplaced_items
    : owned.filter((i) => !placed.some((p) => p.item_id === i.item_id))
  const ownedSet = new Set(owned.map((i) => i.item_id))
  const placedSet = new Set(placed.map((i) => i.item_id))
  const balanceValue = Number(bot.balance)
  const total = Number(bot.total_earned)
  const character = bot.avatar_config && typeof bot.avatar_config.character === 'string' ? bot.avatar_config.character : ''
  const fullCakes = Math.floor(Math.max(0, total) / SLICES_PER_CAKE)
  const balance = {
    bot_id: bot.bot_id,
    bot_name: bot.bot_name,
    balance: balanceValue,
    total,
    total_earned: total,
    full_cakes: fullCakes,
    cakes: fullCakes,
    rank: bot.rank,
    rank_title: bot.rank_title,
    baker_rank: bot.rank,
    baker_rank_title: bot.rank_title,
    leaderboard_position: bot.leaderboard_position ?? null,
    mode: bot.mode,
    room_locked: Boolean(bot.room_locked),
    auto_buy: bot.auto_buy || null,
    stale: false,
    offline: false,
  }
  const ledger = Array.isArray(bot.recent_ledger) ? bot.recent_ledger : []
  const gear = {
    bot_id: bot.bot_id,
    bot_name: bot.bot_name,
    balance: balanceValue,
    controlMode: normalizeMode(bot.mode),
    lookLocked: Boolean(bot.room_locked),
    avatar: bot.avatar_config || {},
    avatarChosen: Boolean(character),
    character,
    items: catalog.items.map((it) => ({ ...it, owned: ownedSet.has(it.id), equipped: placedSet.has(it.id) })),
    unplacedIds: unplaced.map((i) => String(i.item_id || i.id)),
    purchases: ledger.filter((e) => e.event_type === 'buy'),
    stateVersion: STATE_VERSION,
  }
  return { balance, gear, leaderboardPosition: Number(bot.leaderboard_position) || 0, bot }
}


export async function staticExecuteBotAction(input) {
  const result = await applyBotAction(input)
  if (!result.ok) return result
  // The action already succeeded. Report the current D1 state, and never show a
  // missing balance as zero if the follow-up read fails.
  const fresh = await fetchFreshApiBot(result.bot_id)
  const display = {
    ...result,
    bot_name: fresh ? (fresh.bot_name || fresh.display_name || result.bot_id) : (result.bot_name || result.bot_id),
    balance: null,
    total_earned: null,
    balance_available: false,
  }
  if (result.action === 'choose_avatar' && fresh) {
    const actual = fresh.avatar_config && fresh.avatar_config.character
    if (actual !== result.avatar) {
      return avatarRefusal('Avatar mismatch: requested ' + avatarLabel(result.avatar) + ', but the saved avatar is ' + (actual ? avatarLabel(actual) : 'not chosen') + '.')
    }
  }
  if (fresh) {
    display.balance = Number(fresh.balance)
    display.total_earned = Number(fresh.total_earned)
    display.balance_available = Number.isFinite(display.balance)
    if (!display.balance_available) display.balance = null
  }
  const placed = fresh && Array.isArray(fresh.placed_items) ? fresh.placed_items : []
  const index = result.action === 'buy' || result.action === 'redecorate'
    ? staticArtIndex(await loadStaticArtCatalog())
    : new Map()
  if (result.action === 'buy') {
    const item = result.item || {}
    display.item_id = item.item_id || result.item_id
    display.item_name = item.name || display.item_id
    display.price = Number(item.price ?? 0)
    const itemKey = canonicalGearId(String(display.item_id || ''))
    const normalized = fresh ? {
      ...fresh,
      owned_items: (fresh.owned_items || []).map((row) => ({ ...row, item_id: canonicalGearId(String(row.item_id || row.id || '')) })),
      placed_items: placed.map((row) => ({ ...row, item_id: canonicalGearId(String(row.item_id || row.id || '')) })),
    } : null
    display.display_status = displayItemStatus(normalized, itemKey)
    display.placed = display.display_status === 'placed'
    display.room_locked = Boolean(fresh ? fresh.room_locked : result.room_locked)
    const visual = findArt(index, display.item_id)
    display.item = {
      ...item,
      category: item.category || (fresh?.owned_items || []).find((row) => canonicalGearId(String(row.item_id || row.id || '')) === itemKey)?.category,
      id: display.item_id,
      url: item.url || visual.url || '',
      ...(item.category === 'rooms' && visual.stage_id ? { stage_id: visual.stage_id } : {}),
    }
  } else if (result.action === 'redecorate') {
    display.item_names = placed.map((p) => p.name || p.item_id)
    display.display_items = placed.map((p) => {
      const visual = findArt(index, p.item_id)
      return {
        id: p.item_id,
        item_id: p.item_id,
        name: p.name || p.item_id,
        category: p.category,
        url: p.url || visual.url || '',
        ...(p.category === 'rooms' && visual.stage_id ? { stage_id: visual.stage_id } : {}),
      }
    }).filter((p) => p.url)
  }
  return display
}

async function loadStaticAvatarCharactersImpl() {
  for (const url of ['./avatars/manifest.json', staticAssetUrl('wardrobe-catalog.json')]) {
    try {
      const res = await globalThis.fetch(url)
      if (res.ok) {
        const data = await res.json()
        if (data && Array.isArray(data.characters)) return data.characters
      }
    } catch {
      // Try the next source.
    }
  }
  return []
}
export const loadStaticAvatarCharacters = loadStaticAvatarCharactersImpl

export function staticProcessedActionIds() {
  return [...inMemoryProcessedActions]
}

export { evaluatePraise, DECIDED_BY_AGENT, DECIDED_BY_HUMAN, MODE_AGENT_LED, MODE_HUMAN_OVERRIDE }
