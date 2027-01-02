// Purchase reveal queue. Seen ids live in localStorage per bot.
// Reads existing purchase rows only; it never writes bakery state.

export const SEEN_REVEAL_PREFIX = 'llmcake.seenReveals.'

export function seenRevealKey(botId) {
  return SEEN_REVEAL_PREFIX + String(botId || 'default')
}

export function purchaseRowId(row) {
  if (!row || typeof row !== 'object') return ''
  return String(row.id || row.purchase_id || row.purchaseId || '').trim()
}

export function purchaseItemId(row) {
  if (!row || typeof row !== 'object') return ''
  return String(row.item_id || row.itemId || '').trim()
}

export function purchaseDecidedBy(row) {
  if (!row || typeof row !== 'object') return ''
  return String(row.decided_by || row.decidedBy || '').trim()
}

// Bot buys and bakery auto-buys. A person tapping Buy already saw the item.
export function isBotPurchase(row) {
  if (!row || typeof row !== 'object') return false
  if (String(row.kind || '') === 'redecorate') return false
  if (row.event_type && row.event_type !== 'buy') return false
  const who = purchaseDecidedBy(row)
  return who === 'agent' || who === 'system'
}

export function readSeenReveals(storage, botId) {
  try {
    const raw = storage.getItem(seenRevealKey(botId))
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.map((id) => String(id)).filter(Boolean) : []
  } catch {
    return []
  }
}

export function writeSeenReveals(storage, botId, ids) {
  const unique = []
  const seen = new Set()
  for (const id of ids || []) {
    const value = String(id || '').trim()
    if (!value || seen.has(value)) continue
    seen.add(value)
    unique.push(value)
  }
  storage.setItem(seenRevealKey(botId), JSON.stringify(unique.slice(-80)))
}

export function markRevealSeen(storage, botId, purchaseId) {
  const id = String(purchaseId || '').trim()
  if (!id) return readSeenReveals(storage, botId)
  const next = readSeenReveals(storage, botId)
  if (!next.includes(id)) next.push(id)
  writeSeenReveals(storage, botId, next)
  return next
}

export function unseenBotPurchases(purchases, seenIds) {
  const seen = new Set((seenIds || []).map((id) => String(id)))
  const rows = []
  for (const row of Array.isArray(purchases) ? purchases : []) {
    if (!isBotPurchase(row)) continue
    const id = purchaseRowId(row)
    if (!id || seen.has(id)) continue
    rows.push(row)
  }
  rows.sort((a, b) => (Number(a.ts) || 0) - (Number(b.ts) || 0))
  return rows
}

export function purchasesFromLedger(ledger) {
  return (Array.isArray(ledger) ? ledger : []).filter((row) => row && row.event_type === 'buy')
}

export function revealCopy(botName, itemName) {
  const bot = String(botName || 'Your bot').trim() || 'Your bot'
  const item = String(itemName || 'an item').trim() || 'an item'
  return bot + ' bought ' + item + ' from the bakery!'
}

export function lookupRevealItem(items, itemId, fallbackName) {
  const id = String(itemId || '').trim()
  const row = (Array.isArray(items) ? items : []).find((item) => {
    if (!item) return false
    return String(item.id || item.item_id || '') === id
  })
  const name = String((row && (row.name || row.label)) || fallbackName || id || 'an item')
  const url = String((row && (row.url || row.image)) || '')
  return { id, name, url }
}

export function revealAssetBase(baseUrl) {
  const base = String(baseUrl || '/')
  return (base.endsWith('/') ? base : base + '/') + 'reveal/'
}
