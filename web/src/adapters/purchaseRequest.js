// Chat purchase links (#/buy?bot=..&item=.. and buy links on #/act?d=..).
//
// previewPurchaseRequest only reads (GET /api/bot, GET /api/catalog), so opening
// or prefetching a link never spends slices. confirmPurchaseRequest is the only
// write, and it runs only after the owner taps Confirm. It sends the owner key
// this browser already stores for the bot and never creates a new one.

import { apiGetBot, apiGetCatalog, apiPostBuy, OFFLINE_ERROR_MESSAGE } from './cakeApi.js'
import { isStaticMode, getGear, getBalance, postGear } from './api.js'
import { getOwnerKey } from './registry.js'
import { canonicalGearId } from '../domain/gearAliases.js'
import { loadStaticWardrobeCatalog } from './staticStore.js'
import { purchaseRequestId } from '../domain/purchaseRequestLink.js'

export const NOT_OWNER_MESSAGE =
  'This browser does not hold the bakery key for this bot, so it cannot buy anything for it. Open this link in the browser where you set up this bot, or import your owner key there, then try again.'

function ownedIds(bot) {
  return new Set((Array.isArray(bot?.owned_items) ? bot.owned_items : []).map((i) => canonicalGearId(String(i.item_id || i.id || ''))))
}

/** Read-only preview of a purchase link. Never writes. */
async function previewLocalPurchaseRequest({ botId, itemId, actionId = '' }) {
  const id = String(botId || '').trim() || 'default'
  const item = canonicalGearId(String(itemId || '').trim())
  try {
    const [gearRes, balRes] = await Promise.all([getGear(id), getBalance(id)])
    const items = Array.isArray(gearRes?.items) ? gearRes.items : []
    const found = items.find((it) => canonicalGearId(String(it.id || it.item_id || '')) === item)
    const base = {
      bot_id: id,
      bot_name: balRes?.bot_name || id,
      item_id: item,
      request_id: purchaseRequestId(id, item, actionId),
      owner_ready: true,
      mode: gearRes?.control_mode || 'agent_led',
    }
    if (!found) {
      return { ...base, ok: false, status: 'item_not_found', error: 'This item is not in the Bakery.' }
    }
    const price = Number(found.price ?? 0)
    const balance = Number(balRes?.balance ?? 0)
    const preview = {
      ...base,
      ok: true,
      item_name: found.name || item,
      category: found.category || '',
      slot: found.slot || '',
      url: found.url || '',
      ...(found.stage_id ? { stage_id: found.stage_id } : {}),
      price,
      balance,
      expected_balance: Math.max(0, balance - price),
    }
    if (found.owned) return { ...preview, status: 'already_owned', expected_balance: balance }
    if (!(balance >= price)) return { ...preview, status: 'insufficient' }
    return { ...preview, status: 'ready' }
  } catch {
    return { ok: false, status: 'offline', bot_id: id, item_id: item, error: OFFLINE_ERROR_MESSAGE }
  }
}

async function confirmLocalPurchaseRequest(preview) {
  const id = String(preview?.bot_id || '').trim() || 'default'
  try {
    const res = await postGear(preview.item_id, true, id)
    return {
      ok: true,
      status: 'purchased',
      bot_id: id,
      item_id: preview.item_id,
      item_name: preview.item_name || res?.name || preview.item_id,
      cost: Number(res?.cost ?? preview.price ?? 0),
      balance: Number.isFinite(Number(res?.balance)) ? Number(res.balance) : preview.expected_balance,
      owned: true,
      purchase_url: res?.purchase_url || '',
      reply_line: res?.reply_line || '',
    }
  } catch (err) {
    return { ok: false, status: 'failed', error: err?.message || 'The purchase could not be completed.' }
  }
}

export async function previewPurchaseRequest({ botId, itemId, actionId = '' }) {
  if (!isStaticMode && typeof globalThis.window !== 'undefined') return previewLocalPurchaseRequest({ botId, itemId, actionId })
  const id = String(botId || '').trim()
  const item = canonicalGearId(String(itemId || '').trim())
  const [botRes, catRes] = await Promise.all([apiGetBot(id, { ownerKey: getOwnerKey(id) }), apiGetCatalog()])
  if (botRes.offline || catRes.offline) {
    return { ok: false, status: 'offline', bot_id: id, item_id: item, error: OFFLINE_ERROR_MESSAGE }
  }
  if (botRes.status === 404 || (botRes.ok && botRes.data && !botRes.data.bot_id)) {
    return { ok: false, status: 'not_found', bot_id: id, item_id: item, error: 'No bot with this id is in the bakery.' }
  }
  if (!botRes.ok || !botRes.data || !botRes.data.bot_id) {
    return { ok: false, status: 'error', bot_id: id, item_id: item, error: botRes.error || 'Could not load this bot.' }
  }
  const bot = botRes.data
  // Use the app's catalog view so item art (including room vignettes) resolves.
  const artCatalog = await loadStaticWardrobeCatalog().catch(() => null)
  const items = artCatalog && Array.isArray(artCatalog.items) && artCatalog.items.length
    ? artCatalog.items
    : (catRes.ok && catRes.data && Array.isArray(catRes.data.items) ? catRes.data.items : [])
  const found = items.find((it) => canonicalGearId(String(it.item_id || it.id || '')) === item)
  const base = {
    bot_id: bot.bot_id,
    bot_name: bot.bot_name || bot.display_name || bot.bot_id,
    item_id: item,
    request_id: purchaseRequestId(bot.bot_id, item, actionId),
    owner_ready: Boolean(getOwnerKey(id)),
    mode: bot.mode,
  }
  if (!found) {
    return { ...base, ok: false, status: 'item_not_found', error: 'This item is not in the Bakery.' }
  }
  const price = Number(found.price ?? found.cost ?? 0)
  const balance = Number(bot.balance)
  const preview = {
    ...base,
    ok: true,
    item_name: found.name || item,
    category: found.category || '',
    slot: found.slot || '',
    url: found.url || '',
    ...(found.stage_id ? { stage_id: found.stage_id } : {}),
    price,
    balance,
    expected_balance: Math.max(0, balance - price),
  }
  if (ownedIds(bot).has(item)) {
    return { ...preview, status: 'already_owned', expected_balance: balance }
  }
  if (!(balance >= price)) {
    return { ...preview, status: 'insufficient' }
  }
  return { ...preview, status: 'ready' }
}

/** Owner-confirmed purchase. Call only from the Confirm button. */
export async function confirmPurchaseRequest(preview) {
  if (!isStaticMode && typeof globalThis.window !== 'undefined') return confirmLocalPurchaseRequest(preview)
  const id = String(preview?.bot_id || '').trim()
  const ownerKey = getOwnerKey(id)
  if (!ownerKey) {
    return { ok: false, status: 'not_owner', error: NOT_OWNER_MESSAGE }
  }
  const res = await apiPostBuy(
    { bot_id: id, item_id: preview.item_id, request_id: preview.request_id },
    { ownerKey },
  )
  if (!res.ok) {
    const reason = res.reason || ''
    if (res.status === 401 || res.status === 403 || reason === 'invalid-owner-key' || reason === 'unauthorized') {
      return { ok: false, status: 'not_owner', error: NOT_OWNER_MESSAGE }
    }
    return { ok: false, status: 'failed', reason, error: res.error || (res.offline ? OFFLINE_ERROR_MESSAGE : 'The purchase could not be completed.') }
  }
  const fresh = await apiGetBot(id, { ownerKey })
  const data = res.data || {}
  const balance = fresh.ok && fresh.data && Number.isFinite(Number(fresh.data.balance))
    ? Number(fresh.data.balance)
    : (Number.isFinite(Number(data.balance)) ? Number(data.balance) : null)
  const owned = fresh.ok && fresh.data ? ownedIds(fresh.data).has(preview.item_id) : true
  return {
    ok: true,
    status: data.idempotent_replay || data.status === 'already_processed' ? 'already_processed' : 'purchased',
    verified: owned,
    balance,
    item_name: (data.item && data.item.name) || preview.item_name,
  }
}
