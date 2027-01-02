<script setup>
import { countLabel, pluralWord } from '../domain/plural.js'
import { computed, onMounted, ref } from 'vue'
import { isStaticMode } from '../adapters/mode.js'
import {
  probeLocalBakery,
  syncPublicWithLocal,
  exportCurrentSyncBundle,
  applyIncomingSyncCode,
  getAutoSyncEnabled,
  setAutoSyncEnabled,
} from '../adapters/syncBridge.js'
import { generateQrSvg } from '../utils/qr.js'

const emit = defineEmits(['synced'])

const localStatus = ref('idle') // 'idle' | 'probing' | 'found' | 'blocked' | 'unreachable' | 'local-app'
const autoSync = ref(getAutoSyncEnabled())
const syncing = ref(false)
const syncSummary = ref('')
const syncError = ref('')

const exportInfo = ref(null)
const showCode = ref(false)
const showQr = ref(false)
const qrSvg = ref('')
const qrTooLarge = ref(false)
const copied = ref(false)
const importInput = ref('')
const importing = ref(false)

const primaryHandoffLabel = computed(() => (
  isStaticMode ? 'Open in my local bakery →' : 'Publish to public bakery →'
))

async function checkLocalBridge(runAuto = false) {
  if (!isStaticMode) {
    localStatus.value = 'local-app'
    return
  }
  localStatus.value = 'probing'
  const res = await probeLocalBakery()
  if (res.available) {
    localStatus.value = 'found'
    if (runAuto && autoSync.value) {
      await onLiveSync()
    }
  } else if (res.blockedByBrowser) {
    localStatus.value = 'blocked'
  } else {
    localStatus.value = 'unreachable'
  }
}

function onToggleAutoSync() {
  setAutoSyncEnabled(autoSync.value)
  if (autoSync.value && localStatus.value === 'found') {
    onLiveSync()
  }
}

async function onLiveSync() {
  syncError.value = ''
  syncSummary.value = ''
  syncing.value = true
  try {
    const res = await syncPublicWithLocal()
    syncSummary.value =
      'Synced with localhost:8787! ' +
      res.total + ' total ' + pluralWord(res.total, 'slice') + ' (' +
      res.addedToLocal + ' sent to local, ' +
      res.addedToPublic + ' pulled to public, ' +
      (res.mergedOnLocal + res.mergedOnPublic) + ' dual-claimed merged).'
    emit('synced')
  } catch (err) {
    syncError.value = (err && err.message) || "Couldn't transfer your slices. Use the transfer link below instead."
  } finally {
    syncing.value = false
  }
}

async function ensureExport() {
  syncError.value = ''
  const info = await exportCurrentSyncBundle()
  exportInfo.value = info
  return info
}

async function onOpenHandoff() {
  try {
    const info = await ensureExport()
    if (info && info.handoffUrl) {
      globalThis.window.open(info.handoffUrl, '_blank', 'noopener')
    }
  } catch (err) {
    syncError.value = (err && err.message) || 'Could not build handoff link.'
  }
}

async function onToggleCode() {
  if (showCode.value) {
    showCode.value = false
    return
  }
  try {
    await ensureExport()
    showCode.value = true
  } catch (err) {
    syncError.value = (err && err.message) || "Couldn't create a transfer code."
  }
}

async function onToggleQr() {
  if (showQr.value) {
    showQr.value = false
    return
  }
  try {
    const info = await ensureExport()
    qrTooLarge.value = false
    const svg = generateQrSvg(info.qrUrl)
    if (!svg) {
      qrTooLarge.value = true
      qrSvg.value = ''
    } else {
      qrSvg.value = svg
    }
    showQr.value = true
  } catch (err) {
    syncError.value = (err && err.message) || 'Could not build QR code.'
  }
}

async function onCopyCode() {
  try {
    const info = exportInfo.value || await ensureExport()
    const text = info.compressedCode || info.code
    if (globalThis.navigator && globalThis.navigator.clipboard) {
      await globalThis.navigator.clipboard.writeText(text)
      copied.value = true
      globalThis.setTimeout(() => {
        copied.value = false
      }, 2000)
    }
  } catch {
    copied.value = false
  }
}

async function onImportCode() {
  syncError.value = ''
  syncSummary.value = ''
  if (!importInput.value.trim()) {
    syncError.value = 'Paste an LLMCAKE2:, LLMCAKE2Z:, or LLMCAKE1: code first.'
    return
  }
  importing.value = true
  try {
    const res = await applyIncomingSyncCode(importInput.value)
    if (!res.ok) {
      syncError.value = res.error || 'Import failed.'
      return
    }
    importInput.value = ''
    syncSummary.value =
      'Merged bundle: ' + res.added + ' new, ' + res.merged + ' deduplicated' +
      (res.rejected ? ', ' + res.rejected + ' non-praise skipped' : '') +
      ' (' + res.total + ' total ' + pluralWord(res.total, 'slice') + ').'
    emit('synced')
  } catch (err) {
    syncError.value = (err && err.message) || 'Import failed.'
  } finally {
    importing.value = false
  }
}

onMounted(() => {
  // Only contact localhost when the visitor opted in to auto-sync. Otherwise the
  // probe would log a CORS/connection error for everyone without a local bakery.
  // Anyone else can press "Check for Local Bakery" to start the live bridge.
  if (isStaticMode && !autoSync.value) {
    localStatus.value = 'idle'
    return
  }
  checkLocalBridge(true)
})
</script>

<template>
  <section
    aria-labelledby="sync-hub-heading"
    class="arcade-card sync-hub-card"
    data-testid="sync-hub-card"
  >
    <div class="card-head">
      <p class="eyebrow">
        Transfer your slices
      </p>
      <div class="sync-hub-badges">
        <span
          v-if="isStaticMode && localStatus === 'found'"
          class="sync-pill sync-pill-live"
          data-testid="local-bridge-badge"
        >
          ● Local bakery found (localhost:8787)
        </span>
        <span
          v-else-if="isStaticMode && localStatus === 'blocked'"
          class="sync-pill sync-pill-warn"
        >
          Safari/WebKit blocks localhost bridge — use Handoff Link
        </span>
        <span
          v-else-if="isStaticMode && localStatus === 'probing'"
          class="sync-pill"
        >
          Checking localhost:8787…
        </span>
        <span
          v-else-if="!isStaticMode"
          class="sync-pill sync-pill-live"
        >
          Ready to transfer
        </span>
      </div>
    </div>

    <h2 id="sync-hub-heading">
      Move your cake slices between devices
    </h2>
    <p class="card-sub">
      Combine the slices saved on your devices. Duplicate slices are counted only once, and each device keeps its own outfits.
    </p>

    <!-- Tier 1: Live Bridge (public site when localhost:8787 is reachable) -->
    <div
      v-if="isStaticMode && localStatus === 'found'"
      class="sync-live-bar"
      data-testid="live-bridge-bar"
    >
      <button
        :disabled="syncing"
        class="arcade-btn btn-primary"
        data-testid="live-sync-btn"
        type="button"
        @click="onLiveSync"
      >
        {{ syncing ? 'Syncing…' : 'Transfer now' }}
      </button>
      <label class="sync-toggle">
        <input
          v-model="autoSync"
          type="checkbox"
          @change="onToggleAutoSync"
        >
        <span>Update automatically when opened</span>
      </label>
    </div>

    <!-- Tier 2 & 3: Universal Handoff Link + QR Code + Copy/Paste -->
    <div class="sync-action-row">
      <button
        class="arcade-btn btn-sm btn-primary"
        data-testid="handoff-link-btn"
        type="button"
        @click="onOpenHandoff"
      >
        {{ primaryHandoffLabel }}
      </button>
      <button
        class="arcade-btn btn-sm btn-muted"
        data-testid="sync-qr-btn"
        type="button"
        @click="onToggleQr"
      >
        {{ showQr ? 'Hide QR Code' : 'QR code for your phone' }}
      </button>
      <button
        class="arcade-btn btn-sm btn-muted"
        data-testid="sync-export-btn"
        type="button"
        @click="onToggleCode"
      >
        {{ showCode ? 'Hide transfer code' : 'Create transfer code' }}
      </button>
      <button
        v-if="isStaticMode && localStatus !== 'found'"
        class="arcade-btn btn-sm btn-muted"
        type="button"
        data-testid="check-local-bridge-btn"
        @click="checkLocalBridge(false)"
      >
        {{ localStatus === 'idle' ? 'Check for Local Bakery' : 'Retry Local Bridge' }}
      </button>
    </div>

    <div
      v-if="showQr"
      class="sync-qr-panel"
      data-testid="sync-qr-panel"
    >
      <img
        v-if="qrSvg"
        :src="'data:image/svg+xml;utf8,' + encodeURIComponent(qrSvg)"
        alt="Transfer QR code"
        class="sync-qr-box"
      >
      <p
        v-else-if="qrTooLarge"
        class="sync-note"
      >
        There are too many slices for a single QR code ({{ exportInfo && exportInfo.receiptCount }} {{ pluralWord(exportInfo && exportInfo.receiptCount, 'slice') }}).
        Use the <strong>Create transfer code</strong> button or the Handoff Link instead.
      </p>
      <p
        v-if="qrSvg"
        class="sync-note"
      >
        Scan with your phone camera to merge {{ exportInfo && exportInfo.receiptCount }} {{ pluralWord(exportInfo && exportInfo.receiptCount, 'slice') }} into the mobile bakery.
      </p>
    </div>

    <div
      v-if="showCode && exportInfo"
      class="sync-code-panel"
    >
      <div class="sync-code-head">
        <span class="mono">LLMCAKE2Z ({{ countLabel(exportInfo.receiptCount, 'slice') }}, deflate-compressed)</span>
        <button
          class="arcade-btn btn-sm btn-primary"
          type="button"
          @click="onCopyCode"
        >
          {{ copied ? 'Copied!' : 'Copy Code' }}
        </button>
      </div>
      <textarea
        :value="exportInfo.compressedCode || exportInfo.code"
        class="backup-textarea mono"
        data-testid="sync-export-output"
        readonly
        rows="3"
      />
    </div>

    <div class="backup-import-row">
      <input
        v-model="importInput"
        class="backup-input mono"
        data-testid="sync-import-input"
        placeholder="Paste a transfer code from your other device"
        type="text"
      >
      <button
        :disabled="importing"
        class="arcade-btn btn-sm btn-primary"
        data-testid="sync-import-btn"
        type="button"
        @click="onImportCode"
      >
        {{ importing ? 'Merging…' : 'Combine slices' }}
      </button>
    </div>

    <p
      v-if="syncSummary"
      class="sync-status-ok"
      data-testid="sync-status-ok"
      role="status"
    >
      {{ syncSummary }}
    </p>
    <p
      v-if="syncError"
      class="sync-status-err"
      role="alert"
    >
      {{ syncError }}
    </p>
  </section>
</template>
