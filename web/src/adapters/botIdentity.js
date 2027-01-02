// Public-site bot attribution: shared default assistant ids (grok-bot, chatgpt,
// claude, ...) and unnamed bots (default / "Primary Baker") are used by many
// unrelated people. The first browser to publish a shared id owns it in the
// registry, and everyone else's slices are then refused.
//
// When a claim or publish would use such a shared or unnamed identity, credit it
// to this browser's own bot instead: the "Name your AI" bot of the same family
// if there is one, otherwise a unique per-browser bot with a random cake-themed
// name ("Red Velvet Grok", id grok-red-velvet-4k2), created once and persisted.

import { loadMyBots, saveMyBots, loadActiveBotId, kindLabel } from './myBots.js'
import { checkPublicName } from '../../../shared/namefilter.js'
import { CAKE_NAMES } from './cakeNames.js'

const STATE_KEY = 'llmcake.registryState.v1'

// Shared ids -> "Name your AI" kind.
const SHARED_IDS = {
  chatgpt: 'chatgpt', 'chatgpt-bot': 'chatgpt', gpt: 'chatgpt', openai: 'chatgpt',
  claude: 'claude', 'claude-bot': 'claude', anthropic: 'claude',
  gemini: 'gemini', 'gemini-bot': 'gemini', bard: 'gemini', google: 'gemini',
  grok: 'grok', 'grok-bot': 'grok', xai: 'grok',
  'meta-ai': 'meta-ai', meta: 'meta-ai', metaai: 'meta-ai', llama: 'meta-ai',
  copilot: 'copilot', 'copilot-bot': 'copilot',
}

// Unnamed / generic ids -> family "baker".
const UNNAMED_IDS = new Set(['default', 'primary-baker', 'primary', 'bot', 'assistant', 'ai', 'my-bot', 'unnamed'])

// Default display names (lowercased) that do not identify one person's bot.
const DEFAULT_NAMES = new Set([
  'grok', 'grok bot', 'grokbot', 'xai', 'chatgpt', 'chatgpt bot', 'gpt', 'openai',
  'claude', 'claude bot', 'anthropic', 'gemini', 'gemini bot', 'bard', 'google',
  'copilot', 'copilot bot', 'meta ai', 'meta-ai', 'meta', 'llama',
  'primary baker', 'default', 'bot', 'assistant', 'ai', 'ai assistant', 'my bot', 'unnamed',
])

const FAMILY_LABELS = {
  chatgpt: 'ChatGPT', claude: 'Claude', gemini: 'Gemini', grok: 'Grok',
  'meta-ai': 'Meta AI', copilot: 'Copilot', baker: 'Baker',
}

export function normalizeBotId(botId) {
  const cleaned = String(botId || '').trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '')
  return cleaned || 'default'
}

export function sharedKindFor(botId) {
  return SHARED_IDS[normalizeBotId(botId)] || ''
}

/** Family for a shared default id or an unnamed id, else ''. */
export function defaultFamilyFor(botId) {
  const id = normalizeBotId(botId)
  if (SHARED_IDS[id]) return SHARED_IDS[id]
  if (UNNAMED_IDS.has(id)) return 'baker'
  return ''
}

export function isDefaultBotName(botName) {
  const name = String(botName || '').trim().toLowerCase().replace(/\s+/g, ' ')
  return !name || DEFAULT_NAMES.has(name)
}

export function familyLabel(kind) {
  return FAMILY_LABELS[kind] || kindLabel(kind)
}

function readJson(key, fallback) {
  try {
    const raw = globalThis.localStorage && globalThis.localStorage.getItem(key)
    if (!raw) return fallback
    const parsed = JSON.parse(raw)
    return parsed == null ? fallback : parsed
  } catch {
    return fallback
  }
}

/** True when this browser successfully published the shared id itself (it is the owner). */
export function browserOwnsSharedId(botId) {
  const id = normalizeBotId(botId)
  const state = readJson(STATE_KEY, {}) || {}
  const row = state.published && state.published[id]
  return Boolean(row && row.enabled && !row.ownershipConflict && state.owner_keys && state.owner_keys[id])
}

function kindOfNamedBot(bot) {
  if (bot && typeof bot.kind === 'string' && bot.kind) return bot.kind
  const id = String(bot && bot.bot_id || '')
  const m = /^([a-z-]+?)-/.exec(id)
  return m ? m[1] : ''
}

function pickNamedBot(kind) {
  const bots = loadMyBots()
  const sameKind = bots.filter((b) => kindOfNamedBot(b) === kind)
  const active = normalizeBotId(loadActiveBotId())
  return sameKind.find((b) => normalizeBotId(b.bot_id) === active) || sameKind[0] || null
}

// ---- Cake-themed names -----------------------------------------------------

function randomInt(max) {
  const cryptoObj = globalThis.crypto
  if (cryptoObj && typeof cryptoObj.getRandomValues === 'function') {
    const buf = new Uint32Array(1)
    cryptoObj.getRandomValues(buf)
    return buf[0] % max
  }
  return Math.floor(Math.random() * max)
}

function randomBase36(len) {
  const alphabet = '0123456789abcdefghijklmnopqrstuvwxyz'
  let out = ''
  for (let i = 0; i < len; i += 1) out += alphabet[randomInt(36)]
  return out
}

function titleCase(text) {
  return String(text).split(/\s+/).map((w) => (w ? w[0].toUpperCase() + w.slice(1) : w)).join(' ')
}

export function cakeSlug(name) {
  return String(name || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

/** "Red velvet cake" -> "Red Velvet"; "Tiramisu" -> "Tiramisu". */
export function cakeShortName(name) {
  const trimmed = String(name || '').trim()
  const stripped = trimmed.replace(/\s+cake$/i, '')
  return titleCase(stripped || trimmed)
}

/**
 * Pick a random cake-themed identity for a family.
 * Returns { bot_id, bot_name, cake } whose name and id pass the shared name filter
 * and whose id is not in `taken`.
 */
export function generateCakeIdentity(kind, taken = [], rng = null) {
  const takenIds = new Set([...taken].map((t) => normalizeBotId(typeof t === 'string' ? t : (t && t.bot_id) || '')))
  const pick = rng || randomInt
  const label = familyLabel(kind)
  // Walk the catalog from a random start so a filtered-out cake (or a caller
  // that always picks the same index) still lands on an allowed cake.
  const start = pick(CAKE_NAMES.length)
  for (let attempt = 0; attempt < 200; attempt += 1) {
    const cake = CAKE_NAMES[(start + attempt) % CAKE_NAMES.length]
    const bot_name = cakeShortName(cake) + ' ' + label
    const bot_id = normalizeBotId(kind + '-' + cakeSlug(cakeShortName(cake)) + '-' + randomBase36(3))
    if (takenIds.has(bot_id)) continue
    if (!checkPublicName(bot_name, { kind: 'display_name' }).ok) continue
    if (!checkPublicName(bot_id, { kind: 'bot_id' }).ok) continue
    return { bot_id, bot_name, cake }
  }
  // Extremely unlikely fallback: still unique and filter-safe.
  const bot_id = normalizeBotId(kind + '-slice-' + randomBase36(6))
  return { bot_id, bot_name: 'Slice ' + label, cake: '' }
}

function createCakeBot(kind) {
  const bots = loadMyBots()
  const gen = generateCakeIdentity(kind, bots)
  const bot = {
    bot_id: gen.bot_id,
    bot_name: gen.bot_name,
    kind,
    nickname: '',
    auto_named: true,
    created_at: Date.now(),
  }
  saveMyBots([...bots, bot])
  return bot
}

/** The auto-assigned cake bot record for an id, if this browser created it. */
export function autoNamedBot(botId) {
  const id = normalizeBotId(botId)
  return loadMyBots().find((b) => normalizeBotId(b.bot_id) === id && b.auto_named) || null
}

/**
 * Decide which bot a public claim belongs to.
 * Returns { bot_id, bot_name, remappedFrom, autoNamed }.
 * Shared default ids and unnamed bots are credited to this browser's own bot,
 * creating a cake-themed one when needed. opts.createIfMissing is kept for
 * callers and no longer changes behaviour (creation is always allowed).
 */
export function resolveClaimIdentity(botId, botName, opts = {}) {
  void opts
  const id = normalizeBotId(botId)
  const name = String(botName || '').trim()
  const family = defaultFamilyFor(id, name)
  const plain = { bot_id: id, bot_name: name, remappedFrom: '', autoNamed: false }
  if (!family) return plain
  if (sharedKindFor(id) && browserOwnsSharedId(id)) return plain
  let named = pickNamedBot(family)
  if (!named) named = createCakeBot(family)
  return {
    bot_id: normalizeBotId(named.bot_id),
    bot_name: named.bot_name || name,
    remappedFrom: id,
    autoNamed: Boolean(named.auto_named),
  }
}

/**
 * Replace one of this browser's bots with a fresh cake-themed identity
 * (used when the registry says the generated id is taken). Returns the new bot.
 */
export function regenerateCakeBot(botId) {
  const id = normalizeBotId(botId)
  const bots = loadMyBots()
  const current = bots.find((b) => normalizeBotId(b.bot_id) === id)
  const kind = current ? kindOfNamedBot(current) : (sharedKindFor(id) || 'baker')
  const gen = generateCakeIdentity(kind || 'baker', bots)
  const next = { ...(current || { kind, nickname: '', created_at: Date.now() }), bot_id: gen.bot_id, bot_name: gen.bot_name, auto_named: true }
  saveMyBots(current ? bots.map((b) => (b === current ? next : b)) : [...bots, next])
  rehomeLocalClaims(id, gen.bot_id, gen.bot_name)
  return next
}

/**
 * Move this browser's local slices recorded under a shared id to a unique id.
 * Only touches localStorage. Returns the number of moved claims.
 */
export function rehomeLocalClaims() {
  // Deprecated: authoritative claims live in Cloudflare D1, not browser localStorage.
  return 0
}
