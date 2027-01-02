import { isKnownAvatar } from '../../../registry/src/avatars.js'
import { checkPublicName, NAME_NOT_ALLOWED_MESSAGE } from '../../../shared/namefilter.js'
import { sharedKindFor, defaultFamilyFor, browserOwnsSharedId, resolveClaimIdentity, rehomeLocalClaims, autoNamedBot, regenerateCakeBot } from './botIdentity.js'
// Client adapter for llmcake's free public bot registry (Cloudflare Workers + D1).
// All network calls degrade gracefully when the Worker is unconfigured or unreachable.

const STATE_KEY = 'llmcake.registryState.v1'
const URL_OVERRIDE_KEY = 'llmcake.registryUrlOverride'
const DEDUPE_WINDOW_MS = 15 * 60 * 1000
const SLICES_PER_CAKE = 7
const UPLOADED_KEY = 'llmcake.registryUploaded.v1'
const ALTERNATE_KEYS_KEY = 'llmcake.registryImportedKeys.v1'
export const REGISTRY_CHANGED_EVENT = 'llmcake:registry-changed'
export const OWNERSHIP_CONFLICT_MESSAGE = 'This bot is connected to another device. Import the transfer code from that device to connect it here. Your slices are still saved in this browser.'

function readMap(key) {
  try {
    const value = JSON.parse(globalThis.localStorage.getItem(key) || '{}')
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {}
  } catch {
    return {}
  }
}

function writeMap(key, value) {
  try {
    globalThis.localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // The registry still deduplicates receipts if local bookkeeping is unavailable.
  }
}

function markUploaded(id, receiptId) {
  const map = readMap(UPLOADED_KEY)
  const list = Array.isArray(map[id]) ? map[id] : []
  if (!list.includes(receiptId)) list.push(receiptId)
  map[id] = list
  writeMap(UPLOADED_KEY, map)
}

function notifyRegistryChanged(botId) {
  try {
    globalThis.dispatchEvent(new globalThis.CustomEvent(REGISTRY_CHANGED_EVENT, { detail: { botId } }))
  } catch {
    // Non-browser callers do not need UI notifications.
  }
  try {
    if (typeof globalThis.BroadcastChannel === 'function') {
      const channel = new globalThis.BroadcastChannel(REGISTRY_CHANGED_EVENT)
      channel.postMessage({ botId })
      channel.close()
    }
  } catch {
    // Polling covers browsers without BroadcastChannel.
  }
}

function localLedgerClaims() {
  // Deprecated: authoritative claims live in Cloudflare D1, not browser localStorage.
  return []
}

function receiptIdFor(c) {
  if (c.id !== undefined && c.id !== null && String(c.id).trim()) return String(c.id)
  return 'legacy-' + (Number(c.created_unix_ms || c.ts) || 0) + '-' + String(c.cake_id || '') + '-' + String(c.seq || '')
}

const publishQueues = new Map()
function enqueuePublish(id, task) {
  const previous = publishQueues.get(id) || Promise.resolve()
  const next = previous.catch(() => {}).then(task)
  publishQueues.set(id, next)
  next.finally(() => {
    if (publishQueues.get(id) === next) publishQueues.delete(id)
  }).catch(() => {})
  return next
}

function normalizeBotId(botId) {
  const cleaned = String(botId || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return cleaned || 'default'
}

function randomHex32() {
  const bytes = new Uint8Array(24)
  if (globalThis.crypto && typeof globalThis.crypto.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes)
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256)
    }
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

export function getRegistryBaseUrl() {
  try {
    const override = globalThis.localStorage && globalThis.localStorage.getItem(URL_OVERRIDE_KEY)
    if (override && /^https?:\/\//i.test(override.trim())) {
      return override.trim().replace(/\/+$/, '')
    }
  } catch {
    // Ignore storage errors
  }
  const envUrl = (import.meta.env && import.meta.env.VITE_REGISTRY_URL) || ''
  return String(envUrl).trim().replace(/\/+$/, '')
}

export function isRegistryConfigured() {
  return Boolean(getRegistryBaseUrl())
}

export function loadRegistryState() {
  const empty = { v: 1, owner_keys: {}, published: {} }
  try {
    const raw = globalThis.localStorage && globalThis.localStorage.getItem(STATE_KEY)
    if (!raw) return empty
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return empty
    return {
      v: 1,
      owner_keys: parsed.owner_keys && typeof parsed.owner_keys === 'object' ? { ...parsed.owner_keys } : {},
      published: parsed.published && typeof parsed.published === 'object' ? { ...parsed.published } : {},
    }
  } catch {
    return empty
  }
}

export function saveRegistryState(state) {
  try {
    if (globalThis.localStorage) {
      globalThis.localStorage.setItem(STATE_KEY, JSON.stringify(state))
    }
  } catch {
    // Ignore quota/private-mode storage failures
  }
}

export function getOwnerKey(botId) {
  const id = normalizeBotId(botId)
  const state = loadRegistryState()
  return typeof state.owner_keys[id] === 'string' ? state.owner_keys[id] : ''
}

export function getOrCreateOwnerKey(botId) {
  const id = normalizeBotId(botId)
  const state = loadRegistryState()
  if (typeof state.owner_keys[id] === 'string' && state.owner_keys[id].length >= 16) {
    return state.owner_keys[id]
  }
  const key = 'lk_' + randomHex32()
  state.owner_keys[id] = key
  saveRegistryState(state)
  return key
}

export function getOwnerKeysMap() {
  const state = loadRegistryState()
  return { ...state.owner_keys }
}

export function importOwnerKeysMap(incoming) {
  if (!incoming || typeof incoming !== 'object' || Array.isArray(incoming)) {
    return 0
  }
  const state = loadRegistryState()
  const alternates = readMap(ALTERNATE_KEYS_KEY)
  let added = 0
  let changedAlternates = false
  for (const [rawId, rawKey] of Object.entries(incoming)) {
    const id = normalizeBotId(rawId)
    const key = typeof rawKey === 'string' ? rawKey.trim() : ''
    if (!id || key.length < 16 || key.length > 128) continue
    const current = state.owner_keys[id]
    const row = state.published[id]
    if (!current || (current !== key && row && row.ownershipConflict)) {
      state.owner_keys[id] = key
      if (row && row.ownershipConflict) {
        state.published[id] = { ...row, ownershipConflict: false, lastError: '' }
      }
      added += 1
    } else if (current !== key) {
      // Keep the current key until the registry confirms which imported key is valid.
      const list = Array.isArray(alternates[id]) ? alternates[id] : []
      alternates[id] = [key, ...list.filter((k) => k !== key)].slice(0, 5)
      changedAlternates = true
    }
  }
  if (changedAlternates) writeMap(ALTERNATE_KEYS_KEY, alternates)
  if (added > 0) saveRegistryState(state)
  return added
}

export function getBotPublishSettings(botId) {
  const id = normalizeBotId(botId)
  const state = loadRegistryState()
  const row = state.published[id]
  return {
    enabled: Boolean(row && row.enabled),
    showPraise: Boolean(row && row.showPraise),
    assistantKind: (row && row.assistantKind) || inferAssistantKind(id, ''),
    lastSyncedAt: Number(row && row.lastSyncedAt) || 0,
    hasOwnerKey: Boolean(state.owner_keys[id]),
    ownershipConflict: Boolean(row && row.ownershipConflict),
    lastError: (row && row.lastError) || '',
  }
}

export function setBotPublishSettings(botId, patch = {}) {
  const id = normalizeBotId(botId)
  const state = loadRegistryState()
  const prev = state.published[id] || {
    enabled: false,
    showPraise: false,
    assistantKind: inferAssistantKind(id, ''),
    lastSyncedAt: 0,
  }
  state.published[id] = {
    ...prev,
    ...patch,
  }
  saveRegistryState(state)
  return state.published[id]
}

export function inferAssistantKind(botId = '', botName = '') {
  const hay = (String(botId) + ' ' + String(botName)).toLowerCase()
  if (/chatgpt|gpt-|openai/.test(hay)) return 'chatgpt'
  if (/claude|anthropic/.test(hay)) return 'claude'
  if (/gemini|bard/.test(hay)) return 'gemini'
  if (/grok|xai/.test(hay)) return 'grok'
  if (/meta|llama/.test(hay)) return 'meta'
  if (/copilot/.test(hay)) return 'copilot'
  if (/cursor/.test(hay)) return 'cursor'
  if (/llmcake|local|bimble|investabot/.test(hay)) return 'local'
  return 'custom'
}

export function assistantKindLabel(kind) {
  const labels = {
    chatgpt: 'ChatGPT',
    claude: 'Claude',
    gemini: 'Gemini',
    grok: 'Grok',
    meta: 'Meta AI',
    copilot: 'Copilot',
    cursor: 'Cursor',
    local: 'Local Bot',
    custom: 'AI Assistant',
  }
  return labels[kind] || 'AI Assistant'
}

async function registryFetch(path, { method = 'GET', body, ownerKey, timeoutMs = 8000 } = {}) {
  const base = getRegistryBaseUrl()
  if (!base) {
    return {
      ok: false,
      status: 0,
      offline: true,
      unconfigured: true,
      error: "Public profiles aren't available here yet.",
      data: null,
    }
  }
  const ctrl = typeof globalThis.AbortController === 'function' ? new globalThis.AbortController() : null
  const timer = ctrl ? globalThis.setTimeout(() => ctrl.abort(), timeoutMs) : null
  try {
    const headers = {}
    if (body !== undefined) headers['Content-Type'] = 'application/json'
    if (ownerKey) headers['X-Owner-Key'] = ownerKey
    const res = await globalThis.fetch(base + path, {
      method,
      mode: 'cors',
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: ctrl ? ctrl.signal : undefined,
    })
    if (timer) globalThis.clearTimeout(timer)
    const data = await res.json().catch(() => null)
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        offline: false,
        unconfigured: false,
        reason: (data && data.reason) || '',
        ownershipConflict: res.status === 403,
        error: res.status === 403 ? OWNERSHIP_CONFLICT_MESSAGE : ((data && (data.error || data.message)) || ('Registry error (HTTP ' + res.status + ')')),
        data,
      }
    }
    return { ok: true, status: res.status, offline: false, unconfigured: false, error: '', data }
  } catch {
    if (timer) globalThis.clearTimeout(timer)
    return {
      ok: false,
      status: 0,
      offline: true,
      unconfigured: false,
      error: "Couldn't reach the public profiles. Your slices are safe.",
      data: null,
    }
  }
}

function publishedInitialAvatar(avatar) {
  // Publishing creates or reveals a bot; it never substitutes or overwrites an avatar.
  // Profile colors and seed are copied too, so the public avatar keeps the local background.
  if (!avatar || typeof avatar !== 'object') return {}
  const out = {}
  if (isKnownAvatar(avatar.character)) out.character = avatar.character
  if (typeof avatar.seed === 'string' && /^[0-9a-fA-F]{1,16}$/.test(avatar.seed.trim())) {
    out.seed = avatar.seed.trim().toLowerCase()
  }
  if (avatar.profile_config && typeof avatar.profile_config === 'object' && !Array.isArray(avatar.profile_config)) {
    out.profile_config = avatar.profile_config
  }
  return out
}

async function copyPublishedProfileColors(id, avatar, result) {
  // Existing public bots keep their saved avatar (preserve_avatar), so fill in
  // missing profile colors with a merge patch that cannot change the character or gear.
  const wanted = publishedInitialAvatar(avatar)
  if (!wanted.profile_config && !wanted.seed) return
  const saved = result && result.data && result.data.bot && result.data.bot.avatar_config
  const have = saved && typeof saved === 'object' ? saved : {}
  const patch = {}
  if (wanted.profile_config && !have.profile_config) patch.profile_config = wanted.profile_config
  if (wanted.seed && !have.seed) patch.seed = wanted.seed
  if (!Object.keys(patch).length) return
  await registryFetch('/v1/bots', {
    method: 'POST',
    ownerKey: getOrCreateOwnerKey(id),
    body: { bot_id: id, update_only: true, avatar_patch: true, avatar_config: patch },
  })
}

export async function registerOrUpdateBot({
  bot_id,
  display_name,
  assistant_kind,
  avatar_config,
  isPublic = true,
}) {
  const id = normalizeBotId(bot_id)
  const nameToCheck = String(display_name || id).trim()
  if (id === 'default' || nameToCheck.toLowerCase() === 'default') {
    return {
      ok: false,
      status: 400,
      offline: false,
      unconfigured: false,
      reason: 'reserved-bot',
      error: '"default" is reserved. Choose a different bot name.',
      data: null,
    }
  }
  if (!checkPublicName(id, { kind: 'bot_id' }).ok || !checkPublicName(nameToCheck, { kind: 'display_name' }).ok) {
    return {
      ok: false,
      status: 400,
      offline: false,
      unconfigured: false,
      reason: 'name_not_allowed',
      error: NAME_NOT_ALLOWED_MESSAGE,
      data: { error: 'name_not_allowed', message: NAME_NOT_ALLOWED_MESSAGE },
    }
  }
  const ownerKey = getOrCreateOwnerKey(id)
  const kind = assistant_kind || inferAssistantKind(id, display_name)
  const res = await registryFetch('/v1/bots', {
    method: 'POST',
    ownerKey,
    body: {
      bot_id: id,
      display_name: display_name || id,
      assistant_kind: kind,
      avatar_config: publishedInitialAvatar(avatar_config),
      preserve_avatar: true,
      public: Boolean(isPublic),
    },
  })
  let result = res
  if (!result.ok && result.status === 403) {
    const alternates = readMap(ALTERNATE_KEYS_KEY)
    for (const alternative of (Array.isArray(alternates[id]) ? alternates[id] : [])) {
      const retry = await registryFetch('/v1/bots', {
        method: 'POST',
        ownerKey: alternative,
        body: {
          bot_id: id,
          display_name: display_name || id,
          assistant_kind: kind,
          avatar_config: publishedInitialAvatar(avatar_config),
          preserve_avatar: true,
          public: Boolean(isPublic),
        },
      })
      if (retry.ok) {
        const latest = loadRegistryState()
        latest.owner_keys[id] = alternative
        saveRegistryState(latest)
        delete alternates[id]
        writeMap(ALTERNATE_KEYS_KEY, alternates)
        result = retry
        break
      }
      if (retry.status !== 403) {
        result = retry
        break
      }
    }
  }
  if (result.ok) {
    setBotPublishSettings(id, {
      enabled: Boolean(isPublic),
      assistantKind: kind,
      lastSyncedAt: Date.now(),
      ownershipConflict: false,
      lastError: '',
    })
    await copyPublishedProfileColors(id, avatar_config, result)
  } else if (result.status === 403) {
    setBotPublishSettings(id, { ownershipConflict: true, lastError: OWNERSHIP_CONFLICT_MESSAGE })
  }
  return result
}

export async function publishSliceReceipt({
  bot_id,
  id,
  cake_id,
  cake_name,
  size,
  ts,
  praise,
  praise_public,
}) {
  const normId = normalizeBotId(bot_id)
  const ownerKey = getOrCreateOwnerKey(normId)
  const settings = getBotPublishSettings(normId)
  const showPraise = praise_public !== undefined ? Boolean(praise_public) : settings.showPraise
  return registryFetch('/v1/slices', {
    method: 'POST',
    ownerKey,
    body: {
      id: id || '',
      bot_id: normId,
      cake_id: cake_id || 'birthday-cake',
      cake_name: cake_name || cake_id || 'Cake',
      size: size || 'slice',
      ts: Number(ts) || Date.now(),
      praise: String(praise || ''),
      praise_public: showPraise,
    },
  })
}

function collectBotClaims(id, claims, includeLocal = false) {
  const all = [...(Array.isArray(claims) ? claims : []), ...(includeLocal ? localLedgerClaims() : [])]
  const seen = new Set()
  const result = []
  for (const c of all) {
    if (!c || normalizeBotId(c.bot_id) !== id) continue
    const receiptId = receiptIdFor(c)
    if (seen.has(receiptId)) continue
    seen.add(receiptId)
    result.push({ ...c, id: receiptId })
  }
  return result.sort((a, b) => (Number(a.created_unix_ms || a.ts) || 0) - (Number(b.created_unix_ms || b.ts) || 0))
}

async function uploadClaim(id, c, showPraise) {
  const receiptId = receiptIdFor(c)
  const r = await publishSliceReceipt({
    bot_id: id,
    id: receiptId,
    cake_id: c.cake_id,
    cake_name: c.cake_name,
    size: c.size,
    ts: Number(c.created_unix_ms || c.ts) || Date.now(),
    praise: c.feedback || c.praise || '',
    praise_public: Boolean(showPraise),
  })
  if (r.ok) markUploaded(id, receiptId)
  return r
}

async function backfillClaims(id, claims, { showPraise, onlyPending = false } = {}) {
  let uploaded = 0
  let deduped = 0
  let skipped = 0
  let lastError = ''
  let ownershipConflict = false
  const known = readMap(UPLOADED_KEY)[id]
  const uploadedIds = new Set(Array.isArray(known) ? known : [])
  let stop = false
  for (const c of claims) {
    if (onlyPending && uploadedIds.has(receiptIdFor(c))) continue
    const latest = getBotPublishSettings(id)
    if (stop || !latest.enabled) {
      skipped += 1
      continue
    }
    if (!(c.feedback || c.praise)) {
      skipped += 1
      continue
    }
    // Respect the latest privacy choice if it changed while uploads were queued.
    const r = await uploadClaim(id, c, Boolean(showPraise) && latest.showPraise)
    if (r.ok && r.data && r.data.deduped) deduped += 1
    else if (r.ok) uploaded += 1
    else {
      skipped += 1
      lastError = r.error || 'Some slices could not be published.'
      ownershipConflict = ownershipConflict || r.status === 403
      if (r.offline || r.status === 403 || r.reason === 'ip-rate-limited' || r.status === 404) stop = true
    }
  }
  return { uploaded, deduped, skipped, lastError, ownershipConflict }
}

export function publishBotWithLocalSlices(botId, opts = {}) {
  const id = normalizeBotId(botId)
  return enqueuePublish(id, () => publishBotInner(id, opts, false))
}

async function rehomeSharedBotAfterConflict(id, botName) {
  if (!defaultFamilyFor(id)) return null
  const target = resolveClaimIdentity(id, botName, { createIfMissing: true })
  if (!target.remappedFrom || target.bot_id === id) return null
  rehomeLocalClaims(id, target.bot_id, target.bot_name)
  // The shared id belongs to someone else; stop treating it as this browser's bot.
  setBotPublishSettings(id, { enabled: false, ownershipConflict: false, lastError: '' })
  // Tell open views (the cake link claim page) that the slice changed bots.
  notifyRegistryChanged(target.bot_id)
  return target
}

async function publishBotInner(id, {
  botName = '',
  avatarConfig = {},
  claims = [],
  showPraise = false,
  assistantKind = '',
  isPublic = true,
  includeLocal = false,
} = {}, rehomed = false) {
  {
    if (!rehomed && isPublic && defaultFamilyFor(id) && !browserOwnsSharedId(id)) {
      const own = resolveClaimIdentity(id, botName)
      if (own.remappedFrom && own.bot_id !== id) {
        rehomeLocalClaims(id, own.bot_id, own.bot_name)
        const retried = await enqueuePublish(own.bot_id, () => publishBotInner(own.bot_id, {
          botName: own.bot_name,
          avatarConfig,
          claims: [],
          showPraise,
          assistantKind: assistantKind || (sharedKindFor(id) ? inferAssistantKind(id, botName) : ''),
          isPublic: true,
          includeLocal: true,
        }, true))
        notifyRegistryChanged(own.bot_id)
        return { ...retried, rehomed_from: id, bot_id: retried.bot_id || own.bot_id, bot_name: retried.bot_name || own.bot_name }
      }
    }
    const kind = assistantKind || inferAssistantKind(id, botName)
    const reg = await registerOrUpdateBot({
      bot_id: id,
      display_name: botName || id,
      assistant_kind: kind,
      avatar_config: avatarConfig,
      isPublic,
    })
    if (!reg.ok && reg.status === 403 && rehomed && isPublic && autoNamedBot(id)) {
      // Our generated cake id is taken by someone else: mint a new one and retry.
      const fresh = regenerateCakeBot(id)
      const retried = await enqueuePublish(fresh.bot_id, () => publishBotInner(fresh.bot_id, {
        botName: fresh.bot_name,
        avatarConfig,
        claims: [],
        showPraise,
        assistantKind,
        isPublic: true,
        includeLocal: true,
      }, true))
      notifyRegistryChanged(fresh.bot_id)
      return { ...retried, bot_id: fresh.bot_id, bot_name: fresh.bot_name }
    }
    if (!reg.ok && reg.status === 403 && !rehomed && isPublic) {
      const target = await rehomeSharedBotAfterConflict(id, botName)
      if (target) {
        const retried = await enqueuePublish(target.bot_id, () => publishBotInner(target.bot_id, {
          botName: target.bot_name,
          avatarConfig,
          claims: [],
          showPraise,
          assistantKind: sharedKindFor(id),
          isPublic: true,
          includeLocal: true,
        }, true))
        return { ...retried, rehomed_from: id, bot_id: target.bot_id, bot_name: target.bot_name }
      }
    }
    if (!reg.ok) return reg

    setBotPublishSettings(id, {
      enabled: Boolean(isPublic),
      showPraise: Boolean(showPraise),
      assistantKind: kind,
      lastSyncedAt: Date.now(),
    })
    if (!isPublic) {
      notifyRegistryChanged(id)
      return { ok: true, bot: reg.data && reg.data.bot, uploaded: 0, deduped: 0, skipped: 0 }
    }

    const initial = collectBotClaims(id, claims, includeLocal)
    let counts = await backfillClaims(id, initial, { showPraise })
    if (includeLocal && !counts.ownershipConflict) {
      // Pick up claims saved while the initial backfill was running.
      const attempted = new Set(initial.map(receiptIdFor))
      const added = collectBotClaims(id, [], true).filter((c) => !attempted.has(receiptIdFor(c)))
      const later = await backfillClaims(id, added, { showPraise, onlyPending: true })
      counts = {
        uploaded: counts.uploaded + later.uploaded,
        deduped: counts.deduped + later.deduped,
        skipped: counts.skipped + later.skipped,
        lastError: counts.lastError || later.lastError,
        ownershipConflict: later.ownershipConflict,
      }
    }
    setBotPublishSettings(id, {
      lastSyncedAt: Date.now(),
      lastError: counts.lastError,
      ownershipConflict: counts.ownershipConflict,
    })
    notifyRegistryChanged(id)
    return {
      ok: true,
      bot: reg.data && reg.data.bot,
      ...counts,
    }
  }
}

export async function autoPublishClaimIfEnabled(claim, { avatarConfig = {} } = {}) {
  if (!claim || !isRegistryConfigured()) return { ok: false, skipped: true }
  const id = normalizeBotId(claim.bot_id)
  const includeLocal = Boolean(import.meta.env && import.meta.env.VITE_STATIC_MODE === '1')
  const pre = getBotPublishSettings(id)
  if (sharedKindFor(id) && pre.ownershipConflict && !publishQueues.has(id)) {
    return rehomeAndPublishAfterConflict(id, claim, avatarConfig)
  }
  // A claim made before or without consent must never publish automatically.
  if (!pre.enabled && !publishQueues.has(id)) return { ok: false, skipped: true }

  return enqueuePublish(id, async () => {
    const settings = getBotPublishSettings(id)
    if (!settings.enabled) return { ok: false, skipped: true }
    if (!getOwnerKey(id)) {
      const error = OWNERSHIP_CONFLICT_MESSAGE
      setBotPublishSettings(id, { lastError: error, ownershipConflict: true })
      notifyRegistryChanged(id)
      return { ok: false, error, ownershipConflict: true }
    }

    // The bot is already registered. Send the new receipt immediately.
    let res = await uploadClaim(id, claim, settings.showPraise)
    if (!res.ok && res.status === 404) {
      const reg = await registerOrUpdateBot({
        bot_id: id,
        display_name: claim.bot_name || id,
        assistant_kind: settings.assistantKind || inferAssistantKind(id, claim.bot_name),
        avatar_config: avatarConfig,
        isPublic: true,
      })
      res = reg.ok ? await uploadClaim(id, claim, getBotPublishSettings(id).showPraise) : reg
    } else if (!res.ok && res.status === 403 && (readMap(ALTERNATE_KEYS_KEY)[id] || []).length) {
      const reg = await registerOrUpdateBot({
        bot_id: id,
        display_name: claim.bot_name || id,
        assistant_kind: settings.assistantKind,
        avatar_config: avatarConfig,
        isPublic: true,
      })
      res = reg.ok ? await uploadClaim(id, claim, getBotPublishSettings(id).showPraise) : reg
    }

    let lastError = res.ok ? '' : (res.error || 'Could not publish this slice.')
    let ownershipConflict = res.status === 403
    if (res.ok && includeLocal) {
      const pending = await backfillClaims(id, collectBotClaims(id, [], true), {
        showPraise: getBotPublishSettings(id).showPraise,
        onlyPending: true,
      })
      lastError = pending.lastError
      ownershipConflict = pending.ownershipConflict
    }
    setBotPublishSettings(id, {
      ...(!res.ok ? {} : { lastSyncedAt: Date.now() }),
      lastError,
      ownershipConflict,
    })
    notifyRegistryChanged(id)
    return res
  })
}

// Explicit ledger imports may add slices for bots this browser already publishes.
// Importing an owner key alone does not opt an unpublished browser into publishing.
export function syncPublishedLocalSlices(botIds = []) {
  if (!isRegistryConfigured()) return Promise.resolve([])
  const allowed = Array.isArray(botIds) ? new Set(botIds.map(normalizeBotId)) : new Set()
  const state = loadRegistryState()
  const tasks = []
  for (const [id, row] of Object.entries(state.published)) {
    if (!row || !row.enabled || !state.owner_keys[id]) continue
    if (!allowed.has(id)) continue
    tasks.push(enqueuePublish(id, async () => {
      const settings = getBotPublishSettings(id)
      if (!settings.enabled) return { ok: false, skipped: true }
      const result = await backfillClaims(id, collectBotClaims(id, [], true), {
        showPraise: settings.showPraise,
        onlyPending: true,
      })
      setBotPublishSettings(id, { lastError: result.lastError, ownershipConflict: result.ownershipConflict })
      notifyRegistryChanged(id)
      return { ok: true, ...result }
    }))
  }
  return Promise.all(tasks)
}

export async function deletePublishedBot(botId) {
  const id = normalizeBotId(botId)
  const ownerKey = getOwnerKey(id)
  if (!ownerKey) {
    return { ok: false, error: 'This browser does not hold the owner key for ' + id + '.' }
  }
  const res = await registryFetch('/v1/bots/' + encodeURIComponent(id), {
    method: 'DELETE',
    ownerKey,
  })
  if (res.ok) {
    setBotPublishSettings(id, { enabled: false, lastSyncedAt: 0, lastError: '' })
    const uploaded = readMap(UPLOADED_KEY)
    delete uploaded[id]
    writeMap(UPLOADED_KEY, uploaded)
    notifyRegistryChanged(id)
  }
  return res
}

export async function fetchLeaderboard(period = 'week', limit = 50) {
  const p = period === 'all' ? 'all' : 'week'
  return registryFetch('/v1/leaderboard?period=' + encodeURIComponent(p) + '&limit=' + encodeURIComponent(String(limit)))
}

export async function fetchBotGallery(sort = 'recent', limit = 50) {
  const s = sort === 'top' ? 'top' : 'recent'
  return registryFetch('/v1/bots?sort=' + encodeURIComponent(s) + '&limit=' + encodeURIComponent(String(limit)))
}

export async function fetchPublicBotProfile(botId) {
  const id = normalizeBotId(botId)
  const ownerKey = getOwnerKey(id)
  return registryFetch('/v1/bots/' + encodeURIComponent(id), { ownerKey })
}

export async function fetchRegistryStats() {
  return registryFetch('/v1/stats')
}

function mergeLocalAndCloudSlices(localClaims, cloudSlices) {
  const merged = []
  for (const s of cloudSlices || []) {
    merged.push({
      id: s.id,
      bot_id: s.bot_id,
      cake_id: s.cake_id,
      cake_name: s.cake_name || s.cake_id,
      size: s.size || 'slice',
      ts: Number(s.ts) || 0,
      praise: s.praise || null,
      praise_public: Boolean(s.praise_public),
      source: 'cloud',
    })
  }
  for (const c of localClaims || []) {
    const ts = Number(c.created_unix_ms || c.ts) || 0
    const cid = c.id || ''
    const already = merged.find((m) => {
      if (cid && m.id === cid) return true
      if (Math.abs(m.ts - ts) <= DEDUPE_WINDOW_MS && m.cake_id === c.cake_id) return true
      return false
    })
    if (already) {
      already.source = 'both'
    } else {
      merged.push({
        id: cid || ('local-' + ts),
        bot_id: normalizeBotId(c.bot_id),
        cake_id: c.cake_id || '',
        cake_name: c.cake_name || c.cake_id || 'Cake',
        size: c.size || 'slice',
        ts,
        praise: c.feedback || null,
        praise_public: false,
        source: 'local',
      })
    }
  }
  merged.sort((a, b) => b.ts - a.ts)
  return merged
}

// Cross-device view: combines all bots this browser owns (including owner keys imported
// from another device's sync bundle/QR) with their cloud slices + local slices.
export async function fetchMyBotsEverywhere(localClaims = []) {
  const state = loadRegistryState()
  const botIdSet = new Set(Object.keys(state.owner_keys))
  for (const [id, row] of Object.entries(state.published)) {
    if (row && row.enabled) botIdSet.add(id)
  }

  const botIds = Array.from(botIdSet)
  if (!botIds.length) {
    return { ok: true, bots: [], offline: false }
  }

  const results = await Promise.all(
    botIds.map(async (id) => {
      const localForBot = (localClaims || []).filter((c) => normalizeBotId(c && c.bot_id) === id)
      const remote = await fetchPublicBotProfile(id)
      const cloudBot = remote.ok && remote.data && remote.data.bot ? remote.data.bot : null
      const cloudSlices = remote.ok && remote.data && Array.isArray(remote.data.slices) ? remote.data.slices : []
      const merged = mergeLocalAndCloudSlices(localForBot, cloudSlices)
      const settings = getBotPublishSettings(id)
      return {
        bot_id: id,
        display_name: (cloudBot && cloudBot.display_name) || (localForBot[0] && localForBot[0].bot_name) || id,
        assistant_kind: (cloudBot && cloudBot.assistant_kind) || settings.assistantKind || inferAssistantKind(id, ''),
        avatar_config: (cloudBot && cloudBot.avatar_config) || {},
        public: cloudBot ? Boolean(cloudBot.public) : settings.enabled,
        in_registry: Boolean(cloudBot),
        offline: Boolean(remote.offline),
        local_count: localForBot.length,
        cloud_count: cloudBot ? Number(cloudBot.slice_count || cloudSlices.length) : 0,
        total_slices: merged.length,
        full_cakes: Math.floor(merged.length / SLICES_PER_CAKE),
        slices: merged,
      }
    }),
  )

  results.sort((a, b) => b.total_slices - a.total_slices)
  return {
    ok: true,
    bots: results,
    offline: results.some((r) => r.offline),
  }
}

// A shared default id (grok-bot, chatgpt, ...) is owned by another person. If this
// browser already tried to publish it and was refused, move its local slices to this
// browser's own named identity. They publish automatically only if that identity is
// already published; otherwise they stay local until the owner taps publish.
async function rehomeAndPublishAfterConflict(id, claim, avatarConfig) {
  const target = await rehomeSharedBotAfterConflict(id, claim.bot_name)
  if (!target) return { ok: false, skipped: true }
  notifyRegistryChanged(target.bot_id)
  const moved = { ...claim, bot_id: target.bot_id, bot_name: target.bot_name }
  if (!getBotPublishSettings(target.bot_id).enabled) {
    return { ok: false, skipped: true, rehomed_from: id, bot_id: target.bot_id }
  }
  const res = await autoPublishClaimIfEnabled(moved, { avatarConfig })
  return { ...res, rehomed_from: id, bot_id: target.bot_id }
}
