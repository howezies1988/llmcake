// Three-tier $0 sync transport between local Docker llmcake and public GitHub Pages bakery.
import { isStaticMode } from './mode.js'
import { LOCAL_APP_URL, PUBLIC_APP_URL, buildSyncHandoffUrl } from './cakeLinks.js'
import {
  exportPublicReceipts,
  applyMergedPublicReceipts,
  loadLedger,
} from './staticStore.js'
import {
  mergeSyncReceipts,
  decodeSyncBundle,
  encodeSyncBundle,
} from './wasm.js'
import { getOwnerKeysMap, importOwnerKeysMap, syncPublishedLocalSlices } from './registry.js'

const LOCAL_API_BASE = 'http://127.0.0.1:8787'
const AUTO_SYNC_KEY = 'llmcake.autoSyncLocal.v1'

export function getAutoSyncEnabled() {
  try {
    return globalThis.localStorage && globalThis.localStorage.getItem(AUTO_SYNC_KEY) === '1'
  } catch {
    return false
  }
}

export function setAutoSyncEnabled(enabled) {
  try {
    if (globalThis.localStorage) {
      globalThis.localStorage.setItem(AUTO_SYNC_KEY, enabled ? '1' : '0')
    }
  } catch {
    // Ignore storage errors
  }
}

export function isLikelySafariOrWebKit() {
  const ua = (globalThis.navigator && globalThis.navigator.userAgent) || ''
  return /Safari/i.test(ua) && !/Chrome|Chromium|Edg|OPR|Firefox/i.test(ua)
}

// Tier 1: Probe local Docker bakery on 127.0.0.1:8787 with short timeout.
export async function probeLocalBakery(localBase = LOCAL_API_BASE, timeoutMs = 1800) {
  if (!isStaticMode) {
    return { available: false, blockedByBrowser: false, reason: 'already-local' }
  }
  const ctrl = typeof globalThis.AbortController === 'function' ? new globalThis.AbortController() : null
  const timer = ctrl ? globalThis.setTimeout(() => ctrl.abort(), timeoutMs) : null
  try {
    const res = await globalThis.fetch(localBase + '/v1/health', {
      method: 'GET',
      mode: 'cors',
      cache: 'no-store',
      signal: ctrl ? ctrl.signal : undefined,
    })
    if (timer) globalThis.clearTimeout(timer)
    if (res.ok) {
      return { available: true, blockedByBrowser: false, reason: '' }
    }
    return { available: false, blockedByBrowser: false, reason: 'http-' + res.status }
  } catch {
    if (timer) globalThis.clearTimeout(timer)
    return {
      available: false,
      blockedByBrowser: isLikelySafariOrWebKit(),
      reason: isLikelySafariOrWebKit() ? 'browser-blocked' : 'unreachable',
    }
  }
}

// Tier 1: Two-way live sync from public Pages site <-> local Docker server.
export async function syncPublicWithLocal(localBase = LOCAL_API_BASE) {
  const publicReceipts = exportPublicReceipts()
  const outgoingBundle = {
    v: 2,
    origin: 'public',
    exported: Date.now(),
    receipts: publicReceipts,
  }
  const res = await globalThis.fetch(localBase + '/v1/sync', {
    method: 'POST',
    mode: 'cors',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ bundle: outgoingBundle }),
  })
  if (!res.ok) {
    throw new Error('Local sync failed (HTTP ' + res.status + ')')
  }
  const data = await res.json()
  const incomingReceipts = (data && data.bundle && Array.isArray(data.bundle.receipts))
    ? data.bundle.receipts
    : []

  const mergeRes = await mergeSyncReceipts(publicReceipts, incomingReceipts)
  if (!mergeRes || !mergeRes.ok || !mergeRes.result) {
    throw new Error((mergeRes && mergeRes.error) || 'WASM merge failed')
  }
  applyMergedPublicReceipts(mergeRes.result.merged || [])
  syncPublishedLocalSlices((mergeRes.result.merged || []).map((r) => r && r.bot_id).filter(Boolean)).catch(() => {})
  return {
    ok: true,
    addedToLocal: Number(data.added) || 0,
    mergedOnLocal: Number(data.merged) || 0,
    addedToPublic: Number(mergeRes.result.added_count) || 0,
    mergedOnPublic: Number(mergeRes.result.merged_count) || 0,
    rejected: Number(data.rejected) || 0,
    total: Number(mergeRes.result.total_count) || 0,
  }
}

// Export current ledger as v2 bundle (both uncompressed LLMCAKE2: and compressed LLMCAKE2Z:)
export async function exportCurrentSyncBundle() {
  if (isStaticMode) {
    const receipts = exportPublicReceipts()
    const ownerKeys = getOwnerKeysMap()
    const bundle = {
      v: 2,
      origin: 'public',
      exported: Date.now(),
      receipts,
      ...(Object.keys(ownerKeys).length ? { owner_keys: ownerKeys } : {}),
    }
    const [encPlain, encZip] = await Promise.all([
      encodeSyncBundle(bundle, false),
      encodeSyncBundle(bundle, true),
    ])
    const code = (encPlain && encPlain.ok && encPlain.code) || ''
    const compressedCode = (encZip && encZip.ok && encZip.code) || code
    return {
      ok: true,
      origin: 'public',
      receiptCount: receipts.length,
      bundle,
      code,
      compressedCode,
      handoffUrl: buildSyncHandoffUrl(compressedCode, LOCAL_APP_URL),
      qrUrl: buildSyncHandoffUrl(compressedCode, PUBLIC_APP_URL),
    }
  }

  const res = await globalThis.fetch('/v1/sync/export', {
    headers: { Accept: 'application/json' },
    cache: 'no-store',
  })
  if (!res.ok) {
    throw new Error('Could not export local ledger (HTTP ' + res.status + ')')
  }
  const data = await res.json()
  const compressedCode = data.compressed_code || data.code || ''
  return {
    ok: true,
    origin: 'local',
    receiptCount: Number(data.receipt_count) || 0,
    bundle: data.bundle,
    code: data.code || '',
    compressedCode,
    handoffUrl: buildSyncHandoffUrl(compressedCode, PUBLIC_APP_URL),
    qrUrl: buildSyncHandoffUrl(compressedCode, PUBLIC_APP_URL),
  }
}

// Decode a bundle code for preview before applying (works in both static and local mode).
export async function previewIncomingBundle(rawCode) {
  const trimmed = String(rawCode || '').trim()
  if (!trimmed) {
    return { ok: false, error: 'Paste a transfer code or open a transfer link first.', bundle: null }
  }
  if (isStaticMode) {
    const decoded = await decodeSyncBundle(trimmed)
    if (!decoded || !decoded.ok || !decoded.bundle) {
      return { ok: false, error: (decoded && decoded.error) || "Couldn't read that transfer code.", bundle: null }
    }
    return { ok: true, error: '', bundle: decoded.bundle }
  }
  // Local mode: decode client-side if LLMCAKE2:/LLMCAKE1: or let server decode on apply.
  if (trimmed.startsWith('LLMCAKE2:') || trimmed.startsWith('LLMCAKE1:')) {
    try {
      const b64 = trimmed.slice(9).replace(/-/g, '+').replace(/_/g, '/')
      const pad = b64.length % 4 === 0 ? '' : '='.repeat(4 - (b64.length % 4))
      const bin = globalThis.atob(b64 + pad)
      const bytes = new Uint8Array(bin.length)
      for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i)
      const obj = JSON.parse(new globalThis.TextDecoder('utf-8').decode(bytes))
      const receipts = Array.isArray(obj.receipts) ? obj.receipts : (Array.isArray(obj.claims) ? obj.claims : [])
      return {
        ok: true,
        error: '',
        bundle: { v: 2, origin: obj.origin || 'public', receipts },
      }
    } catch {
      return { ok: false, error: "Couldn't read that transfer code.", bundle: null }
    }
  }
  if (trimmed.startsWith('LLMCAKE2Z:')) {
    // Use browser DecompressionStream('deflate-raw') if available for instant preview!
    if (typeof globalThis.DecompressionStream === 'function') {
      try {
        const b64 = trimmed.slice(10).replace(/-/g, '+').replace(/_/g, '/')
        const pad = b64.length % 4 === 0 ? '' : '='.repeat(4 - (b64.length % 4))
        const bin = globalThis.atob(b64 + pad)
        const bytes = new Uint8Array(bin.length)
        for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i)
        const ds = new globalThis.DecompressionStream('deflate-raw')
        const writer = ds.writable.getWriter()
        writer.write(bytes)
        writer.close()
        const outBuf = await new globalThis.Response(ds.readable).arrayBuffer()
        const obj = JSON.parse(new globalThis.TextDecoder('utf-8').decode(outBuf))
        return { ok: true, error: '', bundle: obj }
      } catch {
        // Fall through: server will still decode it via Go flate!
      }
    }
    return {
      ok: true,
      error: '',
      bundle: { v: 2, origin: 'public', receipts: [], compressedPreviewPending: true },
    }
  }
  return { ok: false, error: "That transfer code isn't recognized.", bundle: null }
}

// Tier 2/3: Apply an incoming bundle code to whichever ledger is active (static or local).
export async function applyIncomingSyncCode(rawCode) {
  const trimmed = String(rawCode || '').trim()
  if (!trimmed) {
    return { ok: false, error: 'The transfer code is empty.' }
  }
  if (isStaticMode) {
    const decoded = await decodeSyncBundle(trimmed)
    if (!decoded || !decoded.ok || !decoded.bundle) {
      return { ok: false, error: (decoded && decoded.error) || "Couldn't read that transfer code." }
    }
    if (decoded.bundle.owner_keys && typeof decoded.bundle.owner_keys === 'object') {
      importOwnerKeysMap(decoded.bundle.owner_keys)
    }
    const existing = exportPublicReceipts()
    const mergeRes = await mergeSyncReceipts(existing, decoded.bundle.receipts || [])
    if (!mergeRes || !mergeRes.ok || !mergeRes.result) {
      return { ok: false, error: (mergeRes && mergeRes.error) || 'Merge failed.' }
    }
    applyMergedPublicReceipts(mergeRes.result.merged || [])
    const importedIds = [
      ...Object.keys(decoded.bundle.owner_keys || {}),
      ...(decoded.bundle.receipts || []).map((r) => r && r.bot_id),
    ].filter(Boolean)
    syncPublishedLocalSlices(importedIds).catch(() => {})
    return {
      ok: true,
      added: Number(mergeRes.result.added_count) || 0,
      merged: Number(mergeRes.result.merged_count) || 0,
      rejected: Number(mergeRes.result.rejected_count) || 0,
      total: Number(mergeRes.result.total_count) || loadLedger().claims.length,
    }
  }

  const res = await globalThis.fetch('/v1/sync', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code: trimmed }),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    return { ok: false, error: data.message || data.reason || 'Sync failed (HTTP ' + res.status + ')' }
  }
  return {
    ok: true,
    added: Number(data.added) || 0,
    merged: Number(data.merged) || 0,
    rejected: Number(data.rejected) || 0,
    total: Number(data.total) || 0,
  }
}
