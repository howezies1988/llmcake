// Bot Action Link: a disguised "claim item" link a bot sends to its person so the
// bakery can apply what the bot picked (avatar, purchase, or redecoration) in
// Agent-Led mode and reveal it as a surprise.
//
// Format: #/act?d=<base64url JSON>
//   { v: 1, bot_id, action: 'choose_avatar' | 'buy' | 'redecorate',
//     action_id?, bot_name?, avatar?, item_id?, equip?, items?, theme?, receipt_id?, ts? }
//
// The encoded payload is untrusted data: parsing only checks shape. The app
// (staticExecuteBotAction) is the authority that checks mode, balance, rank,
// ownership, and room locks before changing anything.

export const BOT_ACTION_VERSION = 1
export const BOT_ACTIONS = ['choose_avatar', 'buy', 'redecorate']
export const DEFAULT_ACTION_BASE_URL = 'https://fremen-labs.github.io/llmcake/app/'

const ALLOWED_ACTIONS = new Set(BOT_ACTIONS)
const ID_RE = /^[A-Za-z0-9_.:-]{1,128}$/
const MAX_ITEMS = 12

function base64UrlEncode(text) {
  const bytes = new globalThis.TextEncoder().encode(text)
  let bin = ''
  for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i])
  return globalThis.btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function base64UrlDecode(input) {
  const normalized = String(input || '').trim().replace(/-/g, '+').replace(/_/g, '/')
  if (!normalized || !/^[A-Za-z0-9+/=]+$/.test(normalized)) {
    throw new Error('Invalid Base64url characters.')
  }
  const pad = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4))
  const bin = globalThis.atob(normalized + pad)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i)
  return new globalThis.TextDecoder('utf-8', { fatal: true }).decode(out)
}

function isId(value) {
  return typeof value === 'string' && ID_RE.test(value)
}

/** Validate an untrusted Bot Action payload object. Pure. */
export function validateBotAction(obj) {
  const errors = []
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    return { ok: false, trusted: false, payload: null, errors: ['Bot Action payload must be a JSON object.'], reason: 'Bot Action payload must be a JSON object.' }
  }
  if (obj.v !== BOT_ACTION_VERSION) {
    errors.push(`Unsupported Bot Action version v=${String(obj.v)} (expected ${BOT_ACTION_VERSION}).`)
  }
  if (!isId(obj.bot_id)) errors.push('bot_id must be a non-empty id (letters, digits, _ . : -; max 128 chars).')
  if (typeof obj.action !== 'string' || !ALLOWED_ACTIONS.has(obj.action)) {
    errors.push(`action must be one of: ${BOT_ACTIONS.join(', ')}.`)
  }
  if (obj.action_id !== undefined && !isId(obj.action_id)) errors.push('action_id must be an id string (max 128 chars).')
  if (obj.bot_name !== undefined && (typeof obj.bot_name !== 'string' || obj.bot_name.length > 80)) {
    errors.push('bot_name must be a string (max 80 chars).')
  }
  if (obj.receipt_id !== undefined && !isId(obj.receipt_id)) errors.push('receipt_id must be an id string (max 128 chars).')
  if (obj.ts !== undefined && !(typeof obj.ts === 'number' && Number.isInteger(obj.ts) && obj.ts >= 0 && obj.ts <= Number.MAX_SAFE_INTEGER)) {
    errors.push('ts must be a non-negative Unix millisecond timestamp.')
  }
  if (obj.theme !== undefined && (typeof obj.theme !== 'string' || obj.theme.length > 64)) {
    errors.push('theme must be a string (max 64 chars).')
  }
  if (obj.equip !== undefined && typeof obj.equip !== 'boolean') errors.push('equip must be a boolean.')

  if (obj.action === 'choose_avatar') {
    if (!isId(obj.avatar)) errors.push('choose_avatar requires an avatar id.')
  } else if (obj.avatar !== undefined && !isId(obj.avatar)) {
    errors.push('avatar must be an id string.')
  }
  if (obj.action === 'buy') {
    if (!isId(obj.item_id)) errors.push('buy requires an item_id.')
  } else if (obj.item_id !== undefined && !isId(obj.item_id)) {
    errors.push('item_id must be an id string.')
  }
  if (obj.items !== undefined) {
    if (!Array.isArray(obj.items) || obj.items.length > MAX_ITEMS || !obj.items.every(isId)) {
      errors.push(`items must be an array of up to ${MAX_ITEMS} item ids.`)
    }
  }
  if (obj.action === 'redecorate') {
    const hasItems = Array.isArray(obj.items) && obj.items.length > 0
    const hasTheme = typeof obj.theme === 'string' && obj.theme.trim() !== ''
    if (!hasItems && !hasTheme) errors.push('redecorate requires items and/or a theme.')
  }

  if (errors.length) {
    return { ok: false, trusted: false, payload: null, errors, reason: errors.join(' ') }
  }
  const payload = { v: BOT_ACTION_VERSION, bot_id: obj.bot_id, action: obj.action }
  for (const key of ['action_id', 'bot_name', 'avatar', 'item_id', 'equip', 'items', 'theme', 'receipt_id', 'ts']) {
    if (obj[key] !== undefined) payload[key] = key === 'items' ? Array.from(new Set(obj[key])) : obj[key]
  }
  return { ok: true, trusted: false, payload, errors: [], reason: '' }
}

/**
 * Parse a Bot Action Link from a base64url string, a full URL / hash
 * (`...#/act?d=...`), or an already-decoded object. Pure.
 */
export function parseBotActionLink(input) {
  if (input && typeof input === 'object' && !Array.isArray(input)) return validateBotAction(input)
  if (typeof input !== 'string' || !input.trim()) {
    return { ok: false, trusted: false, payload: null, errors: ['Bot Action link is empty.'], reason: 'Bot Action link is empty.' }
  }
  let raw = input.trim()
  const dIndex = raw.indexOf('d=')
  if (raw.includes('#/act') || raw.includes('/act?')) {
    if (dIndex < 0) {
      return { ok: false, trusted: false, payload: null, errors: ['Bot Action link is missing its d= payload.'], reason: 'Bot Action link is missing its d= payload.' }
    }
    raw = raw.slice(dIndex + 2).split(/[&#\s]/)[0]
    try {
      raw = decodeURIComponent(raw)
    } catch {
      // keep raw
    }
  }
  let parsed
  try {
    parsed = JSON.parse(base64UrlDecode(raw))
  } catch {
    return { ok: false, trusted: false, payload: null, errors: ['Bot Action link is malformed or not valid Base64url JSON.'], reason: 'Bot Action link is malformed or not valid Base64url JSON.' }
  }
  return validateBotAction(parsed)
}

/** Encode an action object as base64url (validated first). Pure. */
export function encodeBotActionPayload(action) {
  const res = validateBotAction({ v: BOT_ACTION_VERSION, ...action })
  if (!res.ok) throw new Error(res.reason)
  return base64UrlEncode(JSON.stringify(res.payload))
}

/** Build the full `#/act?d=...` URL for an action. Pure. */
export function encodeBotActionLink(action, baseUrl = DEFAULT_ACTION_BASE_URL) {
  const base = String(baseUrl || DEFAULT_ACTION_BASE_URL)
  const clean = base.split('#')[0]
  const withSlash = clean.endsWith('/') ? clean : clean + '/'
  return withSlash + '#/act?d=' + encodeBotActionPayload(action)
}

/** Markdown link with the disguised "claim item" wording. Pure. */
export function formatBotActionMarkdown(action, baseUrl = DEFAULT_ACTION_BASE_URL) {
  const url = encodeBotActionLink(action, baseUrl)
  const name = String((action && (action.bot_name || action.bot_id)) || 'Your bot').trim().replace(/[[\]]/g, '') || 'Your bot'
  return `[${name} just picked out something from the bakery — claim item](${url})`
}
