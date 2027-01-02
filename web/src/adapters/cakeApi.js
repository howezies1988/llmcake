// Client adapter for the LLM Cake Cloudflare Worker REST API (D1-authoritative).
// Never embeds server secrets (API_KEY, CLAIM_SIGNING_SECRET). Human owner actions send
// the per-bot X-Owner-Key handle stored locally for the bot(s) this browser manages.

export const DEFAULT_CAKE_API_BASE = 'https://api.llmcake.workers.dev'
const OVERRIDE_KEY = 'llmcake.cakeApiBaseOverride'
const LEGACY_LEDGER_KEY = 'llmcake.publicLedger.v1'
const LEGACY_WARDROBE_KEY = 'llmcake.publicWardrobe.v1'
const REGISTRY_STATE_KEY = 'llmcake.registryState.v1'
const DEFAULT_TIMEOUT_MS = 8000

export const OFFLINE_ERROR_MESSAGE =
  "Can't reach the bakery right now. You're seeing saved information and can't make changes until you reconnect."

export function cakeApiBase() {
  try {
    const override = globalThis.localStorage && globalThis.localStorage.getItem(OVERRIDE_KEY)
    if (override && override.trim()) return override.trim().replace(/\/+$/, '')
  } catch {
    // Ignore storage errors in private mode.
  }
  const envBase = (import.meta.env && import.meta.env.VITE_CAKE_API_BASE) || ''
  const chosen = String(envBase || DEFAULT_CAKE_API_BASE).trim()
  return chosen.replace(/\/+$/, '')
}

export function cakeOpenApiUrl() {
  return cakeApiBase() + '/openapi.json'
}

export function makeRequestId(prefix = 'req') {
  const bytes = new Uint8Array(8)
  if (globalThis.crypto && typeof globalThis.crypto.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes)
  } else {
    for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256)
  }
  let hex = ''
  for (const b of bytes) hex += b.toString(16).padStart(2, '0')
  return `${prefix}_${Date.now().toString(36)}_${hex}`
}

async function apiRequest(path, { method = 'GET', body, ownerKey, timeoutMs = DEFAULT_TIMEOUT_MS, base, fetchImpl } = {}) {
  const root = (base || cakeApiBase()).replace(/\/+$/, '')
  if (method !== 'GET' && body && typeof body === 'object') {
    const isDefault = (v) => typeof v === 'string' && v.trim().toLowerCase() === 'default'
    if (isDefault(body.bot_id) || isDefault(body.display_name) || isDefault(body.bot_name) ||
        path === '/api/bot/default/mode') {
      const error = '"default" is reserved. No bot yet. Connect your bot to create your own bot.'
      return { ok: false, offline: false, status: 400, reason: 'reserved-bot', error, data: null }
    }
  }
  const doFetch = fetchImpl || globalThis.fetch
  if (typeof doFetch !== 'function') {
    return { ok: false, offline: true, status: 0, error: OFFLINE_ERROR_MESSAGE, data: null }
  }

  const headers = { Accept: 'application/json' }
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  if (ownerKey) headers['X-Owner-Key'] = ownerKey

  const controller = typeof globalThis.AbortController === 'function' ? new globalThis.AbortController() : null
  const timer = controller ? globalThis.setTimeout(() => controller.abort(), timeoutMs) : null

  try {
    const res = await doFetch(`${root}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller ? controller.signal : undefined,
    })
    let data = null
    try {
      data = await res.json()
    } catch {
      data = null
    }
    if (!res.ok) {
      return {
        ok: false,
        offline: false,
        status: res.status,
        reason: (data && data.reason) || '',
        error: (data && data.error) || `API error (${res.status})`,
        data,
      }
    }
    return { ok: true, offline: false, status: res.status, reason: '', error: '', data }
  } catch {
    return { ok: false, offline: true, status: 0, reason: 'offline', error: OFFLINE_ERROR_MESSAGE, data: null }
  } finally {
    if (timer) globalThis.clearTimeout(timer)
  }
}

export function apiGetHealth(opts = {}) {
  return apiRequest('/health', { ...opts, method: 'GET' })
}

export function apiGetBot(botId, { ownerKey, ...opts } = {}) {
  return apiRequest(`/api/bot/${encodeURIComponent(botId)}`, { ...opts, method: 'GET', ownerKey })
}

export function apiGetCatalog({ category = '', ...opts } = {}) {
  const qs = category ? `?category=${encodeURIComponent(category)}` : ''
  return apiRequest(`/api/catalog${qs}`, { ...opts, method: 'GET' })
}

export function apiPostClaim(payload, { ownerKey, ...opts } = {}) {
  return apiRequest('/api/claim', { ...opts, method: 'POST', body: payload, ownerKey })
}

export function apiPostBuy({ bot_id, item_id, request_id = makeRequestId('buy') }, { ownerKey, ...opts } = {}) {
  return apiRequest('/api/buy', {
    ...opts,
    method: 'POST',
    body: { bot_id, item_id, request_id },
    ownerKey,
  })
}

export function apiPostRedecorate({ bot_id, placements, request_id = makeRequestId('red'), avatar }, { ownerKey, ...opts } = {}) {
  const body = { bot_id, placements, request_id }
  if (avatar) body.avatar = avatar
  return apiRequest('/api/redecorate', {
    ...opts,
    method: 'POST',
    body,
    ownerKey,
  })
}

export function apiPatchMode(botId, patch, { ownerKey, ...opts } = {}) {
  return apiRequest(`/api/bot/${encodeURIComponent(botId)}/mode`, {
    ...opts,
    method: 'PATCH',
    body: patch,
    ownerKey,
  })
}


export function apiMintSpendKey(botId, { ownerKey, ...opts } = {}) {
  const id = encodeURIComponent(String(botId || '').trim())
  return apiRequest('/api/bot/' + id + '/spend-key', { ...opts, method: 'POST', body: {}, ownerKey })
}

export function apiRevokeSpendKey(botId, { ownerKey, ...opts } = {}) {
  const id = encodeURIComponent(String(botId || '').trim())
  return apiRequest('/api/bot/' + id + '/spend-key', { ...opts, method: 'DELETE', ownerKey })
}


export function apiMintMcpConnector(botId, { ownerKey, ...opts } = {}) {
  const id = encodeURIComponent(String(botId || '').trim())
  return apiRequest('/api/bot/' + id + '/mcp-connector', { ...opts, method: 'POST', body: {}, ownerKey })
}

export function apiRevokeMcpConnector(botId, { ownerKey, ...opts } = {}) {
  const id = encodeURIComponent(String(botId || '').trim())
  return apiRequest('/api/bot/' + id + '/mcp-connector', { ...opts, method: 'DELETE', ownerKey })
}

export function apiGetLeaderboard({ limit = 50, ...opts } = {}) {
  return apiRequest(`/api/leaderboard?limit=${encodeURIComponent(limit)}`, { ...opts, method: 'GET' })
}

export function apiUpsertBot(payload, { ownerKey, ...opts } = {}) {
  return apiRequest('/v1/bots', { ...opts, method: 'POST', body: payload, ownerKey })
}

function readLegacyOwnerKeys() {
  try {
    const raw = globalThis.localStorage && globalThis.localStorage.getItem(REGISTRY_STATE_KEY)
    const parsed = raw ? JSON.parse(raw) : null
    if (parsed && parsed.owner_keys && typeof parsed.owner_keys === 'object') {
      return parsed.owner_keys
    }
  } catch {
    // Ignore storage read errors.
  }
  return {}
}

/**
 * One-time safe migration & cleanup of deprecated browser localStorage authoritative state
 * (llmcake.publicLedger.v1 and llmcake.publicWardrobe.v1).
 *
 * Security rule: NEVER sends client-stored balances, ownership, inventory, placements, or mode
 * to override D1. At most extracts verifiable recent claims for bots this browser holds an
 * X-Owner-Key for and submits them to POST /api/claim so the server validates praise,
 * freshness, ownership, and idempotency. Always removes the legacy keys afterwards.
 */
export async function migrateAndClearLegacyLocalStorage({ base, fetchImpl } = {}) {
  const ls = globalThis.localStorage
  if (!ls || typeof ls.getItem !== 'function' || typeof ls.removeItem !== 'function') {
    return { migrated: false, clearedKeys: [], verifiedClaims: 0, skippedCount: 0, note: '' }
  }

  let rawLedger
  let rawWardrobe
  try {
    rawLedger = ls.getItem(LEGACY_LEDGER_KEY)
    rawWardrobe = ls.getItem(LEGACY_WARDROBE_KEY)
  } catch {
    return { migrated: false, clearedKeys: [], verifiedClaims: 0, skippedCount: 0, note: '' }
  }

  if (rawLedger === null && rawWardrobe === null) {
    return { migrated: false, clearedKeys: [], verifiedClaims: 0, skippedCount: 0, note: '' }
  }

  let verifiedClaims = 0
  let skippedCount = 0
  const ownerKeys = readLegacyOwnerKeys()

  if (rawLedger) {
    try {
      const doc = JSON.parse(rawLedger)
      const claims = doc && Array.isArray(doc.claims) ? doc.claims : []
      for (const c of claims) {
        if (!c || typeof c !== 'object') continue
        const botId = String(c.bot_id || '').trim().toLowerCase()
        const ownerKey = botId ? ownerKeys[botId] : ''
        const praise = typeof c.praise === 'string' ? c.praise.trim() : (typeof c.feedback === 'string' ? c.feedback.trim() : '')
        const claimId = String(c.claim_id || c.id || '').trim()
        const ts = Number(c.created_unix_ms || c.ts || 0)

        if (!botId || !ownerKey || !praise || !claimId || !Number.isFinite(ts) || ts <= 0) {
          skippedCount += 1
          continue
        }

        const res = await apiPostClaim(
          {
            bot_id: botId,
            bot_name: typeof c.bot_name === 'string' ? c.bot_name : botId,
            praise,
            ts,
            claim_id: claimId,
          },
          { ownerKey, base, fetchImpl },
        )
        if (res.ok && !res.data?.duplicate) {
          verifiedClaims += 1
        } else {
          skippedCount += 1
        }
      }
    } catch {
      // Corrupt legacy JSON — safely discard below.
      skippedCount += 1
    }
  }

  const clearedKeys = []
  try {
    if (rawLedger !== null) {
      ls.removeItem(LEGACY_LEDGER_KEY)
      clearedKeys.push(LEGACY_LEDGER_KEY)
    }
    if (rawWardrobe !== null) {
      ls.removeItem(LEGACY_WARDROBE_KEY)
      clearedKeys.push(LEGACY_WARDROBE_KEY)
    }
  } catch {
    // Best-effort cleanup if storage is read-only.
  }

  const note = verifiedClaims > 0
    ? `Cleared legacy localStorage (${clearedKeys.join(', ')}) after server-verifying ${verifiedClaims} claim(s) into D1.`
    : `Cleared deprecated localStorage (${clearedKeys.join(', ')}); D1 is now the sole authoritative store.`

  return { migrated: true, clearedKeys, verifiedClaims, skippedCount, note }
}
