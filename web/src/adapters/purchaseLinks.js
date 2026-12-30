// Purchase receipt links. Format: #/purchase?d=<base64url JSON>
// The payload never includes praise, matching Cake Link privacy.

function bytesToBase64Url(bytes) {
  let bin = ''
  for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i])
  return globalThis.btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function base64UrlToBytes(input) {
  const normalized = String(input || '').trim().replace(/-/g, '+').replace(/_/g, '/')
  if (!normalized) throw new Error('Empty payload')
  const pad = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4))
  const bin = globalThis.atob(normalized + pad)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i)
  return out
}

export function encodePurchasePayload(input = {}) {
  const obj = {
    v: 1,
    kind: 'purchase',
    bot_id: String(input.bot_id || '').trim(),
    bot_name: String(input.bot_name || '').trim(),
    item_id: String(input.item_id || '').trim(),
    item_name: String(input.item_name || '').trim(),
    cost: Number(input.cost) || 0,
    balance: Number(input.balance) || 0,
    decided_by: input.decided_by === 'human' ? 'human' : 'agent',
    ts: Number.isFinite(Number(input.ts)) ? Math.floor(Number(input.ts)) : Date.now(),
  }
  return bytesToBase64Url(new globalThis.TextEncoder().encode(JSON.stringify(obj)))
}

export function decodePurchasePayload(raw) {
  try {
    const text = new globalThis.TextDecoder('utf-8', { fatal: true }).decode(base64UrlToBytes(raw))
    const parsed = JSON.parse(text)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, error: 'Purchase link payload must be a JSON object.', payload: null }
    }
    return {
      ok: true,
      error: '',
      payload: {
        v: typeof parsed.v === 'number' ? parsed.v : 1,
        kind: 'purchase',
        bot_id: typeof parsed.bot_id === 'string' ? parsed.bot_id : '',
        bot_name: typeof parsed.bot_name === 'string' ? parsed.bot_name : '',
        item_id: typeof parsed.item_id === 'string' ? parsed.item_id : '',
        item_name: typeof parsed.item_name === 'string' ? parsed.item_name : '',
        cost: Number(parsed.cost) || 0,
        balance: Number(parsed.balance) || 0,
        decided_by: parsed.decided_by === 'human' ? 'human' : 'agent',
        ts: Number(parsed.ts) || 0,
      },
    }
  } catch {
    return { ok: false, error: 'This purchase link is malformed or incomplete.', payload: null }
  }
}

export function purchaseReplyLine(itemName) {
  const name = String(itemName || 'Item').trim() || 'Item'
  return `🛍️ ${name} purchased`
}

export function buildPurchaseLinkUrl(payload, baseUrl) {
  const base = String(baseUrl || 'https://fremen-labs.github.io/llmcake/app/')
  const clean = base.endsWith('/') ? base : base + '/'
  return clean + '#/purchase?d=' + encodePurchasePayload(payload)
}
