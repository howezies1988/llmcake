// In-memory event bus for newly claimed slices (UI celebration toasts only).
// Authoritative slice history lives in Cloudflare D1, not browser localStorage.
export const SLICE_CHANNEL = 'llmcake.publicSlices.v1'

const subscribers = new Set()
const known = new Set()
let active = false

function receiptIds(claim) {
  if (!claim || typeof claim !== 'object') return []
  const ids = []
  if ((typeof claim.id === 'string' && claim.id) || typeof claim.id === 'number') {
    ids.push(String(claim.id))
  }
  if (typeof claim.claim_id === 'string' && claim.claim_id) {
    ids.push(claim.claim_id)
  }
  return ids
}

function summary(claim) {
  return {
    id: claim.id ?? claim.claim_id ?? '',
    seq: claim.seq || 0,
    created_unix_ms: claim.created_unix_ms || Date.now(),
    cake_id: claim.cake_id || '',
    cake_name: typeof claim.cake_name === 'string' ? claim.cake_name : '',
    bot_id: claim.bot_id || '',
    aliases: Array.isArray(claim.aliases) ? claim.aliases.filter((a) => typeof a === 'string') : [],
  }
}

function emit(claims, source) {
  if (!active || !Array.isArray(claims)) return []
  const added = []
  for (const claim of claims) {
    const ids = receiptIds(claim)
    if (!ids.length) continue
    const seen = ids.some((id) => known.has(id))
    for (const id of ids) known.add(id)
    if (!seen) added.push(summary(claim))
  }
  if (added.length) {
    for (const listener of [...subscribers]) {
      try {
        listener({ claims: added, source })
      } catch {
        // Notification failures never interrupt claim flows.
      }
    }
  }
  return added
}

export function publishPublicLedger(ledger) {
  if (!active || !ledger) return
  emit(ledger.claims, 'api')
}

export function subscribeToPublicSlices(listener) {
  if (typeof listener !== 'function') return () => {}
  subscribers.add(listener)
  active = true
  return () => {
    subscribers.delete(listener)
    if (subscribers.size === 0) {
      active = false
      known.clear()
    }
  }
}

export const subscribePublicSlices = subscribeToPublicSlices
