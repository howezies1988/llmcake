// Agent-Led vs Human Override for LLM Avatar slice spending.
// Claim links stay {v, bot_id, bot_name, praise, ts}; mode lives in app state.

export const MODE_AGENT_LED = 'agent_led'
export const MODE_ASK_BEFORE_BUYING = 'ask_before_buying'
export const MODE_HUMAN_OVERRIDE = 'human_override'
export const DECIDED_BY_AGENT = 'agent'
export const DECIDED_BY_HUMAN = 'human'

export const ITEM_STATE_OWNED = 'owned'
export const ITEM_STATE_UNPLACED = 'unplaced'
export const ITEM_STATE_PLACED = 'placed'
export const ITEM_STATE_PURCHASE_PENDING = 'purchase_pending'
export const ITEM_STATES = [
  ITEM_STATE_OWNED,
  ITEM_STATE_UNPLACED,
  ITEM_STATE_PLACED,
  ITEM_STATE_PURCHASE_PENDING,
]

export const TX_STATUS_RECOMMENDED = 'recommended'
export const TX_STATUS_REQUESTED = 'requested'
export const TX_STATUS_COMPLETED = 'completed'
export const TX_STATUS_FAILED = 'failed'
export const TX_STATUSES = [
  TX_STATUS_RECOMMENDED,
  TX_STATUS_REQUESTED,
  TX_STATUS_COMPLETED,
  TX_STATUS_FAILED,
]

export function resolveItemState({ owned = false, equipped = false, purchasePending = false } = {}) {
  if (owned) return equipped ? ITEM_STATE_PLACED : ITEM_STATE_UNPLACED
  if (purchasePending) return ITEM_STATE_PURCHASE_PENDING
  return ''
}

export function normalizeMode(mode) {
  if (mode === MODE_HUMAN_OVERRIDE) return MODE_HUMAN_OVERRIDE
  if (mode === MODE_ASK_BEFORE_BUYING) return MODE_ASK_BEFORE_BUYING
  return MODE_AGENT_LED
}

export function normalizeDecidedBy(value) {
  return value === DECIDED_BY_AGENT ? DECIDED_BY_AGENT : DECIDED_BY_HUMAN
}

export function normalizeTxStatus(value) {
  return TX_STATUSES.includes(value) ? value : TX_STATUS_COMPLETED
}

export function decidedByLabel(value) {
  return normalizeDecidedBy(value) === DECIDED_BY_AGENT ? 'Bot chose' : 'You chose'
}

// Legacy wardrobe rows had owned ids and a spent total, but no purchase log.
// Those buys were made by the person at the keyboard, so they tag as human.
export function migratePurchases(bot) {
  const row = bot && typeof bot === 'object' ? bot : {}
  const existing = Array.isArray(row.purchases) ? row.purchases : []
  if (existing.length) {
    return existing.map((p, i) => ({
      id: typeof p.id === 'string' && p.id ? p.id : `legacy-${p.itemId || p.item_id || i}`,
      itemId: String(p.itemId || p.item_id || ''),
      cost: Number(p.cost) || 0,
      decidedBy: normalizeDecidedBy(p.decidedBy || p.decided_by),
      ts: Number(p.ts) || 0,
      kind: typeof p.kind === 'string' ? p.kind : '',
      summary: typeof p.summary === 'string' ? p.summary : '',
      theme: typeof p.theme === 'string' ? p.theme : '',
      status: normalizeTxStatus(p.status),
      ...(Number.isFinite(Number(p.prevBalance)) ? { prevBalance: Number(p.prevBalance) } : {}),
      ...(Number.isFinite(Number(p.nextBalance)) ? { nextBalance: Number(p.nextBalance) } : {}),
      ...(typeof p.claimId === 'string' && p.claimId ? { claimId: p.claimId } : {}),
      ...(typeof p.receiptId === 'string' && p.receiptId ? { receiptId: p.receiptId } : {}),
    })).filter((p) => p.itemId)
  }
  const owned = Array.isArray(row.owned) ? row.owned : []
  if (!owned.length) return []
  const spent = Number(row.spent) || 0
  return owned.map((id, i) => ({
    id: `legacy-${id}-${i}`,
    itemId: String(id),
    cost: i === 0 ? spent : 0,
    decidedBy: DECIDED_BY_HUMAN,
    ts: 0,
    status: TX_STATUS_COMPLETED,
  }))
}

export function walletState({ botId, mode, balance, pendingClaim, purchases }) {
  return {
    botId: String(botId || 'default'),
    mode: normalizeMode(mode),
    balance: Number(balance) || 0,
    pendingClaim: pendingClaim || undefined,
    purchases: Array.isArray(purchases) ? purchases : [],
  }
}

export function buildDecisionPrompt({ botName, botId, balance, items, hint }) {
  void botName
  void botId
  const picks = (Array.isArray(items) ? items : [])
    .filter((it) => it && !it.owned && Number(it.price) > 0 && Number(it.price) <= Number(balance))
    .slice(0, 3)
    .map((it) => `${it.name || it.id} ${it.price}`)
  let text = `bal ${Number(balance) || 0}.`
  if (picks.length) text += ` buy: ${picks.join(', ')}.`
  text += ' hold, buy, or redecorate. more: browse_shop'
  if (hint) text += `. ${hint}`
  return text
}

export function canHumanPurchase(mode) {
  return normalizeMode(mode) === MODE_HUMAN_OVERRIDE
}
