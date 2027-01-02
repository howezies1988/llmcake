<script setup>
import { pluralWord } from '../domain/plural.js'
import { ref } from 'vue'
import { exportLedgerCode, importLedgerCode } from '../adapters/staticStore.js'

const emit = defineEmits(['imported'])

const exported = ref('')
const importInput = ref('')
const statusMsg = ref('')
const statusError = ref('')
const copied = ref(false)

function onExport() {
  statusError.value = ''
  exported.value = exportLedgerCode()
  statusMsg.value = 'Created a backup code for the slices saved in this browser.'
}

async function onCopy() {
  if (!exported.value) onExport()
  try {
    if (globalThis.navigator && globalThis.navigator.clipboard) {
      await globalThis.navigator.clipboard.writeText(exported.value)
    }
    copied.value = true
    globalThis.setTimeout(() => {
      copied.value = false
    }, 2000)
  } catch {
    copied.value = false
  }
}

function onImport(replace) {
  statusError.value = ''
  statusMsg.value = ''
  const res = importLedgerCode(importInput.value, { replace })
  if (!res.ok) {
    statusError.value = res.error
    return
  }
  importInput.value = ''
  statusMsg.value = replace
    ? 'Restored slices (' + res.count + ' total ' + pluralWord(res.count, 'slice') + ').'
    : 'Combined slices (' + res.added + ' new, ' + res.count + ' total ' + pluralWord(res.count, 'slice') + ').'
  emit('imported')
}
</script>

<template>
  <section
    aria-labelledby="backup-heading"
    class="arcade-card backup-card"
    data-testid="ledger-backup-card"
  >
    <div class="card-head">
      <p class="eyebrow">
        Back up slices saved in this browser
      </p>
      <div class="backup-head-actions">
        <button
          class="arcade-btn btn-sm btn-muted"
          data-testid="ledger-export-btn"
          type="button"
          @click="onExport"
        >
          Export Code
        </button>
        <button
          v-if="exported"
          class="arcade-btn btn-sm btn-primary"
          type="button"
          @click="onCopy"
        >
          {{ copied ? 'Copied!' : 'Copy' }}
        </button>
      </div>
    </div>
    <h2 id="backup-heading">
      Move Your Cake Between Devices
    </h2>
    <p class="card-sub">
      Your bakery lives in this browser’s local storage — no account or server needed.
      Copy a backup code to save your slices or move them to another phone or laptop.
    </p>

    <textarea
      v-if="exported"
      :value="exported"
      class="backup-textarea mono"
      data-testid="ledger-export-output"
      readonly
      rows="3"
    />

    <div class="backup-import-row">
      <input
        v-model="importInput"
        class="backup-input mono"
        data-testid="ledger-import-input"
        placeholder="Paste LLMCAKE1:... code here"
        type="text"
      >
      <button
        :disabled="!importInput.trim()"
        class="arcade-btn btn-sm btn-primary"
        data-testid="ledger-import-merge-btn"
        type="button"
        @click="onImport(false)"
      >
        Merge
      </button>
      <button
        :disabled="!importInput.trim()"
        class="arcade-btn btn-sm btn-muted"
        data-testid="ledger-import-replace-btn"
        type="button"
        @click="onImport(true)"
      >
        Replace
      </button>
    </div>

    <p
      v-if="statusMsg"
      class="backup-status good"
      role="status"
    >
      {{ statusMsg }}
    </p>
    <p
      v-if="statusError"
      class="backup-status bad"
      role="alert"
    >
      {{ statusError }}
    </p>
  </section>
</template>
