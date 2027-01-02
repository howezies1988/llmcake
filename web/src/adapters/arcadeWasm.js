// Lazy loader & browser persistence bridge for Go's arcade.wasm Cartridge Arcade engine.
// Loaded ONLY when the user opens the Arcade so initial bakery load never fetches arcade.wasm.
import { staticGetBotEconomy } from './staticStore.js'

export const ARCADE_STORAGE_KEY = 'llmcake.publicArcade.v1'
const ACTIVE_BOT_KEY = 'llmcake.activeBotId'

let arcadePromise = null
let lastStorageError = ''
const storageListeners = new Set()

function notifyStorageError(msg) {
  lastStorageError = msg || ''
  for (const fn of storageListeners) {
    try { fn(lastStorageError) } catch { /* ignore listener errors */ }
  }
}

export function getArcadeStorageError() {
  return lastStorageError
}

export function onArcadeStorageError(fn) {
  if (typeof fn !== 'function') return () => {}
  storageListeners.add(fn)
  return () => storageListeners.delete(fn)
}

function activeBotId(override) {
  if (typeof override === 'string' && override.trim()) return override.trim()
  try {
    const saved = globalThis.localStorage.getItem(ACTIVE_BOT_KEY)
    if (saved && saved.trim() && saved !== ':showcase:') return saved.trim()
  } catch {
    // ignore storage read errors
  }
  return 'default'
}

function normalizeBotKey(botId) {
  const s = String(botId || '').trim().toLowerCase()
  return s || 'default'
}

function browserTimeZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  } catch {
    return 'UTC'
  }
}

function assetUrl(relPath) {
  const base = (import.meta.env && import.meta.env.BASE_URL) ? import.meta.env.BASE_URL : '/app/'
  const norm = base.endsWith('/') ? base : base + '/'
  return norm + relPath.replace(/^\/+/, '')
}

function loadScript(src) {
  return new Promise((resolve, reject) => {
    if (typeof globalThis.Go === 'function') {
      resolve()
      return
    }
    const existing = globalThis.document.querySelector('script[data-llmcake-wasm-exec="1"]')
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true })
      existing.addEventListener('error', () => reject(new Error('Failed to load wasm_exec.js')), { once: true })
      return
    }
    const script = globalThis.document.createElement('script')
    script.src = src
    script.async = true
    script.dataset.llmcakeWasmExec = '1'
    script.onload = () => resolve()
    script.onerror = () => reject(new Error('Failed to load ' + src))
    globalThis.document.head.appendChild(script)
  })
}

async function instantiateWasm(url, importObject) {
  const response = await globalThis.fetch(url)
  if (!response.ok) {
    throw new Error('Arcade WASM fetch failed: HTTP ' + response.status)
  }
  if (typeof globalThis.WebAssembly.instantiateStreaming === 'function') {
    const contentType = response.headers.get('content-type') || ''
    if (contentType.includes('application/wasm')) {
      try {
        const res = await globalThis.WebAssembly.instantiateStreaming(response.clone(), importObject)
        return res.instance
      } catch {
        // Fall through to ArrayBuffer instantiation.
      }
    }
  }
  const bytes = await response.arrayBuffer()
  const res = await globalThis.WebAssembly.instantiate(bytes, importObject)
  return res.instance
}

async function waitForArcadeBridge(timeoutMs = 8000) {
  const start = Date.now()
  while (!globalThis.__llmcakeArcade) {
    if (Date.now() - start > timeoutMs) {
      throw new Error('Arcade WASM runtime initialized without __llmcakeArcade bridge')
    }
    await new Promise((r) => globalThis.setTimeout(r, 15))
  }
  return globalThis.__llmcakeArcade
}

function readStorageEnvelope() {
  try {
    const raw = globalThis.localStorage.getItem(ARCADE_STORAGE_KEY)
    if (!raw) return { v: 1, state: null, spentByBot: {}, activeSessions: {} }
    const parsed = JSON.parse(raw)
    if (parsed && typeof parsed === 'object') {
      return {
        v: 1,
        state: parsed.state && typeof parsed.state === 'object' ? parsed.state : null,
        spentByBot: parsed.spentByBot && typeof parsed.spentByBot === 'object' ? parsed.spentByBot : {},
        activeSessions: parsed.activeSessions && typeof parsed.activeSessions === 'object' ? parsed.activeSessions : {},
      }
    }
  } catch (err) {
    notifyStorageError('Could not read saved arcade progress: ' + (err?.message || String(err)))
  }
  return { v: 1, state: null, spentByBot: {}, activeSessions: {} }
}

function writeStorageEnvelope(env) {
  try {
    globalThis.localStorage.setItem(ARCADE_STORAGE_KEY, JSON.stringify(env))
    if (lastStorageError) notifyStorageError('')
    return true
  } catch (err) {
    const isQuota =
      err &&
      (err.name === 'QuotaExceededError' ||
        err.code === 22 ||
        err.code === 1014 ||
        String(err.message || '').toLowerCase().includes('quota'))
    const msg = isQuota
      ? "This browser is out of space and couldn't save your game progress. Clear some site data to keep saving."
      : 'Could not save arcade progress to browser storage: ' + (err?.message || String(err))
    notifyStorageError(msg)
    return false
  }
}

function persistFromBridge(bridge, mutator) {
  const env = readStorageEnvelope()
  try {
    const rawState = bridge.exportState()
    env.state = JSON.parse(rawState)
  } catch (err) {
    notifyStorageError("Couldn't export your game progress: " + (err?.message || String(err)))
    return
  }
  if (typeof mutator === 'function') mutator(env)
  writeStorageEnvelope(env)
}

export function getSavedArcadeSessions() {
  const env = readStorageEnvelope()
  return { ...(env.activeSessions || {}) }
}

export function loadArcadeWasm() {
  if (arcadePromise) return arcadePromise
  arcadePromise = (async () => {
    await loadScript(assetUrl('wasm/wasm_exec.js'))
    if (typeof globalThis.Go !== 'function') {
      throw new Error('Go WASM runtime unavailable after loading wasm_exec.js')
    }
    const go = new globalThis.Go()
    const instance = await instantiateWasm(assetUrl('wasm/arcade.wasm'), go.importObject)
    go.run(instance).catch((err) => {
      if (globalThis.console) globalThis.console.error('llmcake arcade wasm exited:', err)
    })
    const bridge = await waitForArcadeBridge()
    const env = readStorageEnvelope()
    if (env.state) {
      bridge.importState(JSON.stringify(env.state))
    }
    return bridge
  })().catch((err) => {
    arcadePromise = null
    throw err
  })
  return arcadePromise
}

async function economyJSON(botId) {
  const eco = await staticGetBotEconomy(activeBotId(botId))
  return JSON.stringify({
    claims: eco.claims || [],
    slices_earned: eco.slices_earned || 0,
    wallet_balance: eco.wallet_balance || 0,
  })
}

function parseResp(raw) {
  try {
    return JSON.parse(raw)
  } catch {
    return { ok: false, error: 'bad-response', reason: 'Invalid JSON from arcade engine' }
  }
}

export async function arcadeGetCartridges(includeHidden = false, botId = '') {
  const bridge = await loadArcadeWasm()
  const eco = await economyJSON(botId)
  const resp = parseResp(bridge.list(eco, Boolean(includeHidden)))
  if (!resp.ok || !resp.data) throw new Error(resp.reason || resp.error || 'cartridges failed')
  return resp.data
}

export async function arcadePostUnlock(id, botId = '') {
  const bridge = await loadArcadeWasm()
  const eco = await economyJSON(botId)
  const resp = parseResp(bridge.unlock(eco, String(id || '')))
  if (resp.ok) {
    persistFromBridge(bridge)
    return { ok: true, data: resp.data }
  }
  return { ok: false, error: resp.error || 'unlock-failed', reason: resp.reason || '' }
}

export async function arcadePostSession(id, payload = {}, botId = '') {
  const bridge = await loadArcadeWasm()
  const resolvedBot = activeBotId(botId || payload.bot_id)
  const eco = await economyJSON(resolvedBot)
  const tz = payload.tz || browserTimeZone()
  const reqBody = { tz, bot_id: resolvedBot, ...payload }
  const resp = parseResp(bridge.startSession(eco, String(id || ''), JSON.stringify(reqBody), tz))
  if (resp.ok) {
    const sess = resp.data
    persistFromBridge(bridge, (env) => {
      if (sess && sess.id && !sess.practice && sess.status === 'active') {
        env.activeSessions[id] = sess.id
      }
    })
    return { ok: true, session: sess }
  }
  return { ok: false, error: resp.error || 'session-failed', reason: resp.reason || '' }
}

export async function arcadeGetSession(id, sessionId) {
  const bridge = await loadArcadeWasm()
  const tz = browserTimeZone()
  const resp = parseResp(bridge.getSession(String(id || ''), String(sessionId || ''), tz))
  if (resp.ok) return { ok: true, session: resp.data }
  return { ok: false, error: resp.error || 'not-found', reason: resp.reason || '' }
}

export async function arcadePostAction(id, sessionId, action = {}) {
  const bridge = await loadArcadeWasm()
  const tz = action.tz || browserTimeZone()
  const resp = parseResp(bridge.action(String(id || ''), String(sessionId || ''), JSON.stringify(action), tz))
  if (resp.ok) {
    const data = resp.data
    persistFromBridge(bridge, (env) => {
      const sess = data && data.session
      if (sess && !sess.practice) {
        if (sess.status === 'active') {
          env.activeSessions[id] = sess.id
        } else if (env.activeSessions[id] === sess.id) {
          delete env.activeSessions[id]
        }
      }
    })
    return { ok: true, data }
  }
  return { ok: false, error: resp.error || 'action-failed', reason: resp.reason || '' }
}

export async function arcadeGetLeaderboard(id) {
  const bridge = await loadArcadeWasm()
  const resp = parseResp(bridge.leaderboard(String(id || '')))
  if (resp.ok && resp.data && Array.isArray(resp.data.entries)) return resp.data.entries
  return []
}

export async function arcadePostAutoDelve(payload = {}, botId = '') {
  const bridge = await loadArcadeWasm()
  const resolvedBot = activeBotId(botId || payload.bot_id)
  const eco = await economyJSON(resolvedBot)
  const tz = payload.tz || browserTimeZone()
  const reqBody = { tz, bot_id: resolvedBot, ...payload }
  const resp = parseResp(bridge.autoDelve(eco, JSON.stringify(reqBody), tz))
  if (resp.ok) {
    persistFromBridge(bridge)
    return { ok: true, replay: resp.data }
  }
  return { ok: false, error: resp.error || 'auto-delve-failed', reason: resp.reason || '' }
}

export async function arcadePostExpand(id, upgrade, botId = '') {
  const bridge = await loadArcadeWasm()
  const resolvedBot = activeBotId(botId)
  const eco = await economyJSON(resolvedBot)
  const resp = parseResp(bridge.expand(eco, String(id || ''), String(upgrade || '')))
  if (resp.ok) {
    const cost = Number(resp.data?.cost) || 0
    const bKey = normalizeBotKey(resolvedBot)
    persistFromBridge(bridge, (env) => {
      if (cost > 0) {
        env.spentByBot[bKey] = (Number(env.spentByBot[bKey]) || 0) + cost
      }
    })
    return { ok: true, data: resp.data }
  }
  return { ok: false, error: resp.error || 'expand-failed', reason: resp.reason || '' }
}

export async function arcadeGetAwards() {
  const bridge = await loadArcadeWasm()
  const resp = parseResp(bridge.awards())
  if (resp.ok && resp.data) return resp.data
  return { awards: [], stats: {}, unlocked_count: 0, total_count: 0 }
}

export async function arcadeGetDaily() {
  const bridge = await loadArcadeWasm()
  const resp = parseResp(bridge.daily(browserTimeZone()))
  if (resp.ok && resp.data) return resp.data
  return null
}

export async function arcadePostFloorNote(payload = {}) {
  const bridge = await loadArcadeWasm()
  const resp = parseResp(bridge.addFloorNote(JSON.stringify(payload || {})))
  if (resp.ok) {
    persistFromBridge(bridge)
    return { ok: true, data: resp.data }
  }
  return { ok: false, error: resp.error || 'note-failed' }
}
