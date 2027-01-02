// Chat purchase link: a plain link a chat-only bot can write without base64.
//
// Format: #/buy?bot=<bot_id>&item=<item_id>
//
// The link carries no secret and opening it never spends slices. The app shows
// the item, price, and balances, and only the owner's tap on "Confirm purchase"
// sends the authenticated POST /api/buy with the owner key stored in that browser.

export const PURCHASE_REQUEST_ROUTE = 'buy'
export const PUBLIC_APP_URL = 'https://fremen-labs.github.io/llmcake/app/'
export const LOCAL_APP_URL = 'http://127.0.0.1:8787/app/'

const ID_RE = /^[A-Za-z0-9_.:-]{1,128}$/

export function isPurchaseLinkId(value) {
  return typeof value === 'string' && ID_RE.test(value)
}

/** Read bot and item ids from a #/buy hash or its query string. Pure. */
export function parsePurchaseRequestParams(params) {
  const get = (k) => String((params && params.get(k)) || '').trim()
  const botId = get('bot') || get('bot_id')
  const itemId = get('item') || get('item_id')
  const errors = []
  if (!isPurchaseLinkId(botId)) errors.push('This purchase link is missing a valid bot id.')
  if (!isPurchaseLinkId(itemId)) errors.push('This purchase link is missing a valid item id.')
  return { ok: errors.length === 0, botId, itemId, reason: errors.join(' ') }
}

/** Build the plain purchase link for a bot and item. Pure. */
export function buildPurchaseRequestLink(botId, itemId, baseUrl = PUBLIC_APP_URL) {
  const base = String(baseUrl || PUBLIC_APP_URL).split('#')[0]
  const withSlash = base.endsWith('/') ? base : base + '/'
  return withSlash + '#/buy?bot=' + encodeURIComponent(String(botId || '').trim()) + '&item=' + encodeURIComponent(String(itemId || '').trim())
}

/**
 * Stable idempotency key for one chat purchase link, so reopening the link or
 * tapping Confirm twice never charges twice. Pure.
 */
export function purchaseRequestId(botId, itemId, actionId = '') {
  const act = String(actionId || '').trim()
  if (act && isPurchaseLinkId(act)) return act
  return ('chatbuy-' + String(botId || '').trim() + '-' + String(itemId || '').trim()).slice(0, 128)
}
