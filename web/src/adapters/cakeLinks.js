// Cake Link encoding, decoding, hash routing, and replay-dedupe hashing.
// Format: #/claim?d=<base64url UTF-8 JSON { v: 1, bot_id, bot_name, praise, ts }>

function bytesToBase64Url(bytes) {
  let bin = ''
  for (let i = 0; i < bytes.length; i += 1) {
    bin += String.fromCharCode(bytes[i])
  }
  return globalThis.btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function base64UrlToBytes(input) {
  const normalized = String(input || '').trim().replace(/-/g, '+').replace(/_/g, '/')
  if (!normalized) throw new Error('Empty payload')
  const pad = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4))
  const bin = globalThis.atob(normalized + pad)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i += 1) {
    out[i] = bin.charCodeAt(i)
  }
  return out
}

export function encodeCakeLinkPayload({ bot_id = '', bot_name = '', praise = '', ts = Date.now() }) {
  const obj = {
    v: 1,
    bot_id: String(bot_id || '').trim(),
    bot_name: String(bot_name || '').trim(),
    praise: String(praise || '').trim(),
    ts: Number.isFinite(Number(ts)) ? Math.floor(Number(ts)) : Date.now(),
  }
  const json = JSON.stringify(obj)
  const bytes = new globalThis.TextEncoder().encode(json)
  return bytesToBase64Url(bytes)
}

export function decodeCakeLinkPayload(raw) {
  if (typeof raw !== 'string' || !raw.trim()) {
    return { ok: false, error: 'Missing cake link payload (?d=...).', payload: null }
  }
  let parsed
  try {
    const bytes = base64UrlToBytes(raw)
    const text = new globalThis.TextDecoder('utf-8', { fatal: true }).decode(bytes)
    parsed = JSON.parse(text)
  } catch {
    return { ok: false, error: 'This cake link is malformed or incomplete.', payload: null }
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'Cake link payload must be a JSON object.', payload: null }
  }
  const praise = typeof parsed.praise === 'string'
    ? parsed.praise
    : (typeof parsed.feedback === 'string' ? parsed.feedback : '')
  const botId = typeof parsed.bot_id === 'string' ? parsed.bot_id.trim() : ''
  const botName = typeof parsed.bot_name === 'string' ? parsed.bot_name.trim() : ''
  const v = typeof parsed.v === 'number' ? parsed.v : 1
  const ts = Number.isFinite(Number(parsed.ts)) ? Math.floor(Number(parsed.ts)) : 0
  return {
    ok: true,
    error: '',
    payload: {
      v,
      bot_id: botId || 'default',
      bot_name: botName || botId || 'Primary Baker',
      praise,
      ts,
    },
  }
}

export function canonicalAppOriginUrl() {
  try {
    const loc = globalThis.location
    if (loc && loc.origin && loc.pathname) {
      const basePath = loc.pathname.endsWith('/') ? loc.pathname : loc.pathname + '/'
      return loc.origin + basePath
    }
  } catch {
    // Fallback below
  }
  return 'https://fremen-labs.github.io/llmcake/app/'
}

export function buildCakeLinkUrl(payload, baseUrl = canonicalAppOriginUrl()) {
  const cleanBase = baseUrl.endsWith('/') ? baseUrl : baseUrl + '/'
  const encoded = encodeCakeLinkPayload(payload)
  return cleanBase + '#/claim?d=' + encoded
}

export function parseHashRoute(hashStr = '') {
  const raw = String(hashStr || '').replace(/^#/, '')
  if (!raw || raw === '/') {
    return { route: 'bench', paramD: '' }
  }
  const qIndex = raw.indexOf('?')
  const pathPart = (qIndex >= 0 ? raw.slice(0, qIndex) : raw).replace(/^\/+|\/+$/g, '').toLowerCase()
  const queryPart = qIndex >= 0 ? raw.slice(qIndex + 1) : ''
  const params = new globalThis.URLSearchParams(queryPart)

  if (pathPart === 'claim') {
    return { route: 'claim', paramD: params.get('d') || '' }
  }
  if (pathPart === 'purchase') {
    return { route: 'purchase', paramD: params.get('d') || '' }
  }
  if (pathPart === 'act') {
    return { route: 'act', paramD: params.get('d') || '' }
  }
  if (pathPart === 'setup' || pathPart === 'onboarding' || pathPart === 'arcade') {
    return { route: 'bench', paramD: '' }
  }
  if (pathPart === 'sync') {
    return { route: 'sync', paramD: params.get('d') || '' }
  }
  if (pathPart === 'leaderboard') {
    return { route: 'bench', paramD: '' }
  }
  if (pathPart === 'bots' || pathPart === 'gallery') {
    return { route: 'bots', paramD: '' }
  }
  if (pathPart.startsWith('bot/')) {
    const rawBot = raw.slice(0, qIndex >= 0 ? qIndex : raw.length).replace(/^\/+|\/+$/g, '').slice(4)
    try {
      return { route: 'bot', paramD: decodeURIComponent(rawBot) }
    } catch {
      return { route: 'bot', paramD: rawBot }
    }
  }
  if (pathPart === 'room' || pathPart.startsWith('room/')) {
    const queryBot = (params.get('bot') || params.get('bot_id') || '').trim()
    let pathBot = ''
    if (pathPart.startsWith('room/')) {
      const rawBot = raw.slice(0, qIndex >= 0 ? qIndex : raw.length).replace(/^\/+|\/+$/g, '').slice(5)
      try {
        pathBot = decodeURIComponent(rawBot)
      } catch {
        pathBot = rawBot
      }
    }
    return {
      route: 'room',
      paramD: queryBot || pathBot,
      fixture: params.get('fixture') === '1',
      view: params.get('view') || '',
    }
  }
  return { route: 'bench', paramD: '' }
}

function fnv1aHex(str) {
  let h1 = 0x811c9dc5
  let h2 = 0x9e3779b9
  for (let i = 0; i < str.length; i += 1) {
    const c = str.charCodeAt(i)
    h1 ^= c
    h1 = Math.imul(h1, 0x01000193) >>> 0
    h2 ^= c + i
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0
  }
  return h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0')
}

export async function hashLinkPayload(rawParam) {
  const clean = String(rawParam || '').trim()
  try {
    if (globalThis.crypto && globalThis.crypto.subtle && typeof globalThis.crypto.subtle.digest === 'function') {
      const data = new globalThis.TextEncoder().encode(clean)
      const buf = await globalThis.crypto.subtle.digest('SHA-256', data)
      const arr = new Uint8Array(buf)
      return Array.from(arr, (b) => b.toString(16).padStart(2, '0')).join('')
    }
  } catch {
    // Fall back to deterministic hash on non-secure origins.
  }
  return 'fnv-' + fnv1aHex(clean)
}

export const LOCAL_APP_URL = 'http://localhost:8787/app/'
export const PUBLIC_APP_URL = 'https://fremen-labs.github.io/llmcake/app/'

export function buildSyncHandoffUrl(bundleCode, targetBase = PUBLIC_APP_URL) {
  const cleanBase = targetBase.endsWith('/') ? targetBase : targetBase + '/'
  return cleanBase + '#/sync?d=' + encodeURIComponent(String(bundleCode || '').trim())
}

export function buildBookmarkletCode({ botId = 'chatgpt', botName = 'ChatGPT', baseUrl = PUBLIC_APP_URL } = {}) {
  const cleanBase = baseUrl.endsWith('/') ? baseUrl : baseUrl + '/'
  const bid = JSON.stringify(String(botId || 'default').trim())
  const bname = JSON.stringify(String(botName || botId || 'My AI').trim())
  const base = JSON.stringify(cleanBase)
  return (
    'javascript:(()=>{' +
    'const s=(window.getSelection?String(window.getSelection()):"").trim()' +
    '||prompt("Paste the compliment you gave your AI:","");' +
    'if(!s||!s.trim())return;' +
    'const o={v:1,bot_id:' + bid + ',bot_name:' + bname + ',praise:s.trim(),ts:Date.now()};' +
    'const b=new TextEncoder().encode(JSON.stringify(o));' +
    'let t="";for(let i=0;i<b.length;i++)t+=String.fromCharCode(b[i]);' +
    'const d=btoa(t).replace(/[+]/g,"-").replace(/[/]/g,"_").replace(/=+$/,"");' +
    'window.open(' + base + '+"#/claim?d="+d,"_blank","noopener");' +
    '})()'
  )
}

export function cakeSvgUrl(cakeId, staticMode = false) {
  if (typeof cakeId !== 'string' || !/^[a-z0-9-]{2,64}$/.test(cakeId)) return ''
  if (staticMode) {
    const base = (import.meta.env && import.meta.env.BASE_URL) ? import.meta.env.BASE_URL : './'
    const norm = base.endsWith('/') ? base : base + '/'
    return norm + 'static-assets/cakes/' + encodeURIComponent(cakeId) + '.svg'
  }
  return '/v1/cakes/' + encodeURIComponent(cakeId) + '/svg'
}
