// Agent-Led vs Human Override for LLM Avatar slice spending.
// Claim links stay {v, bot_id, bot_name, praise, ts}; mode lives in app state.

export const MODE_AGENT_LED = 'agent_led'
export const MODE_HUMAN_OVERRIDE = 'human_override'
export const DECIDED_BY_AGENT = 'agent'
export const DECIDED_BY_HUMAN = 'human'

export function normalizeMode(mode) {
  return mode === MODE_HUMAN_OVERRIDE ? MODE_HUMAN_OVERRIDE : MODE_AGENT_LED
}

export function normalizeDecidedBy(value) {
  return value === DECIDED_BY_AGENT ? DECIDED_BY_AGENT : DECIDED_BY_HUMAN
}

export function decidedByLabel(value) {
  return normalizeDecidedBy(value) === DECIDED_BY_AGENT ? 'Agent chose' : 'Human override'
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
