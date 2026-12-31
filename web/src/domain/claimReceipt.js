// Claim Receipt: a compact, copy-pasteable record of a served Cake Link slice
// that the person pastes back to their agent so it can hold, buy, or redecorate.
//
// buildClaimReceipt is pure and strictly read-only: it never modifies balances
// or storage, and its payload can later be POSTed as-is to a serverless event
// receiver or MCP endpoint without a schema redesign.
//
// Base64url / JSON receipt payloads are encoded informational data only—never
// authenticated or trusted to authorize purchases, override room locks, or
// mutate authoritative application state.

import {
  ITEM_STATE_UNPLACED,
  MODE_AGENT_LED,
  MODE_HUMAN_OVERRIDE,
  normalizeMode,
} from './controlMode.js'
import { seasonTheme } from './redecorate.js'
import { actionableUnplaced, pickReceiptGoal, steerPreviewTowardCombo } from '../../../shared/receiptAdvice.js'
import combosDoc from '../../../data/combos.json' with { type: 'json' }

export const RECEIPT_VERSION = 1
export const RECEIPT_SCHEMA_VERSION = 2
export const RECEIPT_STATE_VERSION = 2
export const RECEIPT_CURRENCY = 'slices'
export const CATALOG_PREVIEW_LIMIT = 3
export const UNPLACED_LIMIT = 5
export const AVATAR_OPTIONS_LIMIT = 5
export const NEXT_STEP_CHOOSE_AVATAR = 'choose_avatar'

const ALLOWED_MODES = new Set([MODE_AGENT_LED, MODE_HUMAN_OVERRIDE])
const ALLOWED_NEXT_STEPS = new Set([NEXT_STEP_CHOOSE_AVATAR])
const ALLOWED_CURRENCIES = new Set([RECEIPT_CURRENCY])

function randomHex(byteCount = 4) {
  const bytes = new Uint8Array(byteCount)
  if (globalThis.crypto && typeof globalThis.crypto.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes)
  } else {
    for (let i = 0; i < byteCount; i += 1) bytes[i] = Math.floor(Math.random() * 256)
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

/** Generate a compact unique receipt identifier. */
export function createReceiptId() {
  return 'rcpt_' + randomHex(4)
}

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

function shortName(value, max = 24) {
  const s = String(value || '').trim()
  return s.length > max ? s.slice(0, max - 1) + '…' : s
}

function addReceiptRoom(rooms, value) {
  const room = String(value || '').trim()
  if (room && room !== 'none') rooms.add(room)
}

/** Current room plus rooms the bot already owns. */
export function receiptAvailableRooms(gear = {}, items = []) {
  const rooms = new Set()
  addReceiptRoom(rooms, gear.stage)
  addReceiptRoom(rooms, gear.avatar && gear.avatar.stage)
  for (const it of items) {
    if (!it || it.category !== 'rooms') continue
    if (it.owned || it.equipped) addReceiptRoom(rooms, it.stage_id || it.id)
  }
  return rooms
}

function furnitureFitsAvailableRooms(item, availableRooms) {
  if (!item || item.category !== 'furniture') return true
  if (!Array.isArray(item.rooms) || item.rooms.length === 0) return false
  if (!availableRooms || availableRooms.size === 0) return false
  return item.rooms.some((room) => availableRooms.has(room))
}

function receiptPreviewItemAvailable(item, { wallet, rank, availableRooms }) {
  if (!item || item.owned || item.purchase_pending) return false
  const price = Number(item.price)
  const minRank = Number(item.min_rank) || 1
  if (!Number.isFinite(price) || price <= 0 || price > wallet || rank < minRank) return false
  return furnitureFitsAvailableRooms(item, availableRooms)
}

/**
 * Build a Claim Receipt. Strictly pure and read-only.
 * @param {object} state  { balance, gear, leaderboardPosition, stateVersion, currency, now }
 *   balance: staticGetBalance result; gear: staticGetGear result.
 * @param {object} claimResult  { claim, slicesAdded, receiptId, claimId, ts }
 */
export function buildClaimReceipt(state = {}, claimResult = {}) {
  const claim = claimResult.claim || {}
  const balance = state.balance || {}
  const gear = state.gear || {}
  const items = Array.isArray(gear.items) ? gear.items : []
  const mode = normalizeMode(gear.controlMode)
  const roomLocked = Boolean(gear.lookLocked)
  const agentLocked = mode === MODE_HUMAN_OVERRIDE || roomLocked
  const wallet = Math.max(0, Math.floor(Number(balance.balance) || 0))
  const rank = Math.max(1, Math.floor(Number(balance.baker_rank) || 1))
  const now = state.now instanceof Date ? state.now : new Date()
  const generatedAt = now.getTime()
  const currency = String(state.currency || RECEIPT_CURRENCY)
  const stateVersion = Math.max(1, Math.floor(Number(state.stateVersion || gear.stateVersion) || RECEIPT_STATE_VERSION))

  // Owned-but-unplaced inventory, minus wearables swapped out of a filled slot.
  const placedItems = items.filter((it) => it && it.owned && it.equipped)
  const ownedItems = items.filter((it) => it && it.owned)
  const rawUnplaced = Array.isArray(gear.unplacedIds)
    ? gear.unplacedIds.map((id) => items.find((it) => it && String(it.id) === String(id)) || { id })
    : items.filter((it) => it && (it.lifecycle_state === ITEM_STATE_UNPLACED || (Boolean(it.owned) && !it.equipped)))
  const unplaced = actionableUnplaced(
    rawUnplaced.map((it) => ({ ...it, item_id: it.item_id || it.id })),
    placedItems.map((it) => ({ ...it, item_id: it.item_id || it.id })),
  ).map((it) => String(it.item_id || it.id))

  // Compact informational preview: unowned store items the bot can buy now.
  // Furniture is limited to the current room and rooms the bot already owns.
  const availableRooms = receiptAvailableRooms(gear, items)
  const previewSeed = String(claimResult.claimId || claim.claim_id || claim.id || wallet)
  const goal = pickReceiptGoal({
    balance: wallet,
    rank,
    catalog: items,
    ownedIds: ownedItems.map((it) => String(it.id)),
    rooms: [...availableRooms],
    theme: seasonTheme(now),
    combos: Array.isArray(combosDoc.combos) ? combosDoc.combos : [],
  })
  const preview = steerPreviewTowardCombo(
    items
      .filter((it) => receiptPreviewItemAvailable(it, { wallet, rank, availableRooms }))
      .sort((a, b) => Number(a.price) - Number(b.price)),
    goal && goal.missing_ids,
    previewSeed,
    CATALOG_PREVIEW_LIMIT,
  ).map((it) => ({ id: String(it.id), name: shortName(it.name || it.id), price: Number(it.price) }))

  const claimId = String(claimResult.claimId || claim.claim_id || claim.id || '').trim()
  const receiptId = String(claimResult.receiptId || createReceiptId()).trim()

  const payload = {
    v: RECEIPT_VERSION,
    schema_version: RECEIPT_SCHEMA_VERSION,
    state_version: stateVersion,
    receipt_id: receiptId,
    claim_id: claimId,
    bot_id: String(claim.bot_id || 'default'),
    bot_name: shortName(claim.bot_name || claim.bot_id || 'Primary Baker', 40),
    slices_added: claimResult.slicesAdded === undefined ? 1 : Math.max(0, Math.floor(Number(claimResult.slicesAdded) || 0)),
    balance: wallet,
    currency,
    rank,
  }
  const pos = Math.floor(Number(state.leaderboardPosition) || 0)
  if (pos > 0) payload.pos = pos
  payload.mode = mode
  payload.room_locked = roomLocked
  payload.unplaced_items = unplaced.slice(0, UNPLACED_LIMIT)
  payload.catalog_preview = preview
  if (goal && goal.text) payload.goal = goal.text
  // First slice, or avatar never chosen: in Agent-Led mode the bot picks its avatar first.
  const avatarChosen = Boolean(gear.avatarChosen)
  const chooseAvatarFirst = !avatarChosen && !agentLocked
  if (chooseAvatarFirst) {
    payload.next_step = NEXT_STEP_CHOOSE_AVATAR
    const chars = Array.isArray(gear.characters) ? gear.characters : []
    payload.avatar_options = chars.slice(0, AVATAR_OPTIONS_LIMIT).map((c) => String(c && c.id ? c.id : c))
  } else if (avatarChosen && gear.character) {
    payload.avatar = String(gear.character)
  }
  payload.theme = seasonTheme(now)
  // Only present when the agent may act on redecorating.
  if (!agentLocked && unplaced.length) payload.redecorate_hint = true
  if (agentLocked) payload.agent_locked = true
  payload.ts = Number(claimResult.ts) || Number(claim.created_unix_ms) || generatedAt
  payload.generated_at = generatedAt

  const added = payload.slices_added
  const rankText = pos > 0 ? `Baker Rank ${rank}, Leaderboard #${pos}` : `Baker Rank ${rank}`
  let line = `🍰 Receipt: +${added} slice${added === 1 ? '' : 's'} served! Balance: ${wallet} (${rankText}). Mode: ${mode}. Unplaced items: ${unplaced.length}.`
  if (chooseAvatarFirst) {
    line += ' First step: paste this back so your bot can pick its avatar.'
  } else if (agentLocked) {
    line += mode === MODE_HUMAN_OVERRIDE
      ? ' Human Override: agent purchases are locked.'
      : ' Room locked: agent redecorating is locked.'
  } else {
    line += ' Paste this back to your agent to decide.'
    if (goal && goal.text) line += ' Goal: ' + goal.text
  }

  const json = JSON.stringify(payload)
  const encoded = base64UrlEncode(json)
  return {
    payload,
    line,
    json,
    encoded,
    text: `${line}\n${json}`,
    agentLocked,
    readOnly: true,
  }
}

function isIntInRange(val, min, max = Number.MAX_SAFE_INTEGER) {
  return typeof val === 'number' && Number.isInteger(val) && val >= min && val <= max
}

/**
 * Validate a decoded Claim Receipt object.
 * Preserves backward compatibility with older schema_version 1 / unversioned v:1 receipts
 * and tolerates unknown optional fields for forward compatibility.
 * Receipts are treated strictly as untrusted informational data (trusted: false).
 */
export function validateClaimReceipt(obj) {
  const errors = []
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    return { ok: false, trusted: false, payload: null, errors: ['Receipt payload must be a JSON object.'], reason: 'Receipt payload must be a JSON object.' }
  }
  if (obj.v !== RECEIPT_VERSION) {
    errors.push(`Unsupported receipt version v=${String(obj.v)} (expected ${RECEIPT_VERSION}).`)
  }
  const hasSchemaVersion = obj.schema_version !== undefined
  if (hasSchemaVersion && !isIntInRange(obj.schema_version, 1, 99)) {
    errors.push('schema_version must be an integer between 1 and 99.')
  }
  const schemaVersion = hasSchemaVersion && Number.isInteger(obj.schema_version) ? obj.schema_version : 1

  if (schemaVersion >= 2) {
    if (!isIntInRange(obj.state_version, 1, 999)) errors.push('state_version must be a positive integer.')
    if (typeof obj.receipt_id !== 'string' || !obj.receipt_id.trim() || obj.receipt_id.length > 64) {
      errors.push('receipt_id must be a non-empty string (max 64 chars).')
    }
    if (typeof obj.claim_id !== 'string' || obj.claim_id.length > 128) {
      errors.push('claim_id must be a string (max 128 chars).')
    }
    if (typeof obj.currency !== 'string' || !ALLOWED_CURRENCIES.has(obj.currency)) {
      errors.push(`currency must be one of: ${Array.from(ALLOWED_CURRENCIES).join(', ')}.`)
    }
    if (!isIntInRange(obj.generated_at, 1)) {
      errors.push('generated_at must be a positive Unix millisecond timestamp.')
    }
  } else {
    if (obj.state_version !== undefined && !isIntInRange(obj.state_version, 1, 999)) {
      errors.push('state_version must be a positive integer.')
    }
    if (obj.receipt_id !== undefined && (typeof obj.receipt_id !== 'string' || !obj.receipt_id.trim() || obj.receipt_id.length > 64)) {
      errors.push('receipt_id must be a non-empty string (max 64 chars).')
    }
    if (obj.claim_id !== undefined && (typeof obj.claim_id !== 'string' || obj.claim_id.length > 128)) {
      errors.push('claim_id must be a string (max 128 chars).')
    }
    if (obj.currency !== undefined && (typeof obj.currency !== 'string' || !ALLOWED_CURRENCIES.has(obj.currency))) {
      errors.push(`currency must be one of: ${Array.from(ALLOWED_CURRENCIES).join(', ')}.`)
    }
    if (obj.generated_at !== undefined && !isIntInRange(obj.generated_at, 1)) {
      errors.push('generated_at must be a positive Unix millisecond timestamp.')
    }
  }

  if (typeof obj.bot_id !== 'string' || !obj.bot_id.trim() || obj.bot_id.length > 64) {
    errors.push('bot_id must be a non-empty string (max 64 chars).')
  }
  if (obj.bot_name !== undefined && (typeof obj.bot_name !== 'string' || obj.bot_name.length > 80)) {
    errors.push('bot_name must be a string (max 80 chars).')
  }
  if (!isIntInRange(obj.slices_added, 0, 1000)) {
    errors.push('slices_added must be an integer between 0 and 1000.')
  }
  if (!isIntInRange(obj.balance, 0)) {
    errors.push('balance must be a non-negative integer.')
  }
  if (obj.rank !== undefined && !isIntInRange(obj.rank, 1, 99)) {
    errors.push('rank must be an integer between 1 and 99.')
  }
  if (obj.pos !== undefined && !isIntInRange(obj.pos, 1)) {
    errors.push('pos must be a positive integer.')
  }
  if (typeof obj.mode !== 'string' || !ALLOWED_MODES.has(obj.mode)) {
    errors.push(`mode must be one of: ${Array.from(ALLOWED_MODES).join(', ')}.`)
  }
  if (typeof obj.room_locked !== 'boolean') {
    errors.push('room_locked must be a boolean.')
  }
  if (obj.unplaced_items !== undefined) {
    if (!Array.isArray(obj.unplaced_items) || obj.unplaced_items.length > 50 || obj.unplaced_items.some((x) => typeof x !== 'string' || !x.trim())) {
      errors.push('unplaced_items must be an array of non-empty item id strings.')
    }
  }
  if (obj.catalog_preview !== undefined) {
    if (!Array.isArray(obj.catalog_preview) || obj.catalog_preview.length > 20) {
      errors.push('catalog_preview must be an array of at most 20 items.')
    } else {
      for (const it of obj.catalog_preview) {
        if (!it || typeof it !== 'object' || Array.isArray(it) || typeof it.id !== 'string' || !it.id.trim() || typeof it.name !== 'string' || !isIntInRange(it.price, 0)) {
          errors.push('Each catalog_preview item must have {id, name, price >= 0}.')
          break
        }
      }
    }
  }
  if (obj.next_step !== undefined && (typeof obj.next_step !== 'string' || !ALLOWED_NEXT_STEPS.has(obj.next_step))) {
    errors.push(`next_step must be one of: ${Array.from(ALLOWED_NEXT_STEPS).join(', ')}.`)
  }
  if (obj.avatar_options !== undefined) {
    if (!Array.isArray(obj.avatar_options) || obj.avatar_options.length > 20 || obj.avatar_options.some((x) => typeof x !== 'string' || !x.trim())) {
      errors.push('avatar_options must be an array of non-empty avatar id strings.')
    }
  }
  if (obj.theme !== undefined && (typeof obj.theme !== 'string' || obj.theme.length > 64)) {
    errors.push('theme must be a string (max 64 chars).')
  }
  if (obj.goal !== undefined && (typeof obj.goal !== 'string' || !obj.goal.trim() || obj.goal.length > 280)) {
    errors.push('goal must be a short string.')
  }
  if (obj.redecorate_hint !== undefined && typeof obj.redecorate_hint !== 'boolean') {
    errors.push('redecorate_hint must be a boolean.')
  }
  if (obj.agent_locked !== undefined && typeof obj.agent_locked !== 'boolean') {
    errors.push('agent_locked must be a boolean.')
  }
  if (!isIntInRange(obj.ts, 1)) {
    errors.push('ts must be a positive Unix millisecond timestamp.')
  }

  if (errors.length) {
    return { ok: false, trusted: false, payload: null, errors, reason: errors.join(' ') }
  }
  return { ok: true, trusted: false, payload: obj, errors: [], reason: '' }
}

/**
 * Parse and validate a Claim Receipt from an object, raw JSON string,
 * llmcake-receipt:<base64url>, raw base64url, or full copied two-line receipt text.
 */
export function parseClaimReceipt(input) {
  if (input && typeof input === 'object' && !Array.isArray(input)) {
    return validateClaimReceipt(input)
  }
  if (typeof input !== 'string' || !input.trim()) {
    return { ok: false, trusted: false, payload: null, errors: ['Receipt input is empty.'], reason: 'Receipt input is empty.' }
  }
  const lines = input.trim().split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
  let candidate = lines[lines.length - 1]
  // Strip markdown code fences if wrapped.
  if (candidate === '```' && lines.length >= 2) {
    candidate = lines[lines.length - 2]
  }
  let parsed
  if (candidate.startsWith('{')) {
    try {
      parsed = JSON.parse(candidate)
    } catch {
      return { ok: false, trusted: false, payload: null, errors: ['Receipt JSON is malformed.'], reason: 'Receipt JSON is malformed.' }
    }
  } else {
    const raw = candidate.replace(/^llmcake-receipt:/, '')
    try {
      const decoded = base64UrlDecode(raw)
      parsed = JSON.parse(decoded)
    } catch {
      return { ok: false, trusted: false, payload: null, errors: ['Receipt Base64url payload is malformed or invalid JSON.'], reason: 'Receipt Base64url payload is malformed or invalid JSON.' }
    }
  }
  return validateClaimReceipt(parsed)
}

/** Decode and validate a copied receipt (JSON, base64url, or two-line text). */
export function decodeClaimReceipt(text) {
  const res = parseClaimReceipt(text)
  return res.ok ? res.payload : null
}
