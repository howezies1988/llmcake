<script setup>
import { pluralWord } from '../domain/plural.js'
import { computed, onMounted, ref, watch } from 'vue'
import { isStaticMode } from '../adapters/mode.js'
import { previewIncomingBundle, applyIncomingSyncCode } from '../adapters/syncBridge.js'

const props = defineProps({
  rawBundle: {
    type: String,
    default: '',
  },
})

const emit = defineEmits(['done', 'back'])

const loading = ref(true)
const applying = ref(false)
const error = ref('')
const preview = ref(null)
const result = ref(null)

const botCounts = computed(() => {
  const map = new Map()
  const list = (preview.value && Array.isArray(preview.value.receipts)) ? preview.value.receipts : []
  for (const r of list) {
    const key = r.bot_name || r.bot_id || 'Primary Baker'
    map.set(key, (map.get(key) || 0) + 1)
  }
  return Array.from(map.entries()).sort((a, b) => b[1] - a[1])
})

async function loadPreview() {
  loading.value = true
  error.value = ''
  result.value = null
  const decoded = await previewIncomingBundle(props.rawBundle)
  if (!decoded.ok) {
    error.value = decoded.error
    preview.value = null
  } else {
    preview.value = decoded.bundle
  }
  loading.value = false
}

async function onApply() {
  applying.value = true
  error.value = ''
  try {
    const res = await applyIncomingSyncCode(props.rawBundle)
    if (!res.ok) {
      error.value = res.error || "Couldn't transfer your slices."
    } else {
      result.value = res
      emit('done', res)
    }
  } catch (err) {
    error.value = (err && err.message) || "Couldn't transfer your slices."
  } finally {
    applying.value = false
  }
}

watch(() => props.rawBundle, loadPreview)
onMounted(loadPreview)
</script>

<template>
  <section
    aria-labelledby="sync-handoff-title"
    class="arcade-card sync-handoff-card"
    data-testid="sync-handoff-view"
  >
    <div class="card-head">
      <p class="eyebrow">
        Transfer slices · {{ isStaticMode ? 'Public Browser Bakery' : 'Local Docker Bakery' }}
      </p>
      <button
        class="arcade-btn btn-sm btn-muted"
        type="button"
        @click="emit('back')"
      >
        ← Back to Bakery
      </button>
    </div>

    <h1 id="sync-handoff-title">
      Incoming Cake Receipts
    </h1>

    <p
      v-if="loading"
      class="card-sub"
    >
      Checking your transfer code…
    </p>

    <p
      v-else-if="error"
      class="sync-status-err"
      role="alert"
    >
      {{ error }}
    </p>

    <div
      v-else-if="result"
      class="sync-handoff-done"
      data-testid="sync-handoff-done"
    >
      <p class="sync-status-ok">
        Your slices have been added!
      </p>
      <ul class="sync-stat-list">
        <li><strong>{{ result.added }}</strong> new {{ pluralWord(result.added, 'slice') }} added</li>
        <li><strong>{{ result.merged }}</strong> duplicates {{ pluralWord(result.merged, 'slice') }} deduplicated (marked <code>BOTH</code>)</li>
        <li v-if="result.rejected">
          <strong>{{ result.rejected }}</strong> invalid/non-praise {{ pluralWord(result.rejected, 'receipt') }} skipped
        </li>
        <li><strong>{{ result.total }}</strong> total {{ pluralWord(result.total, 'slice') }} saved</li>
      </ul>
      <button
        class="arcade-btn btn-primary"
        type="button"
        @click="emit('back')"
      >
        View Merged Bakery 🍰
      </button>
    </div>

    <div
      v-else-if="preview"
      class="sync-handoff-preview"
    >
      <p class="card-sub">
        <template v-if="preview.compressedPreviewPending">
          Your slices are ready to check and add.
        </template>
        <template v-else>
          Found <strong>{{ preview.receipts.length }}</strong> {{ pluralWord(preview.receipts.length, 'slice receipt') }} from <strong>{{ preview.origin || 'another device' }}</strong>. Duplicate slices given within 15 minutes are counted only once.
        </template>
      </p>

      <div
        v-if="botCounts.length"
        class="sync-bot-chips"
      >
        <span
          v-for="[name, count] in botCounts"
          :key="name"
          class="sync-pill"
        >
          {{ name }}: {{ count }}
        </span>
      </div>

      <div class="sync-action-row">
        <button
          :disabled="applying"
          class="arcade-btn btn-primary"
          data-testid="sync-handoff-apply-btn"
          type="button"
          @click="onApply"
        >
          {{ applying ? 'Merging…' : 'Merge Receipts Now' }}
        </button>
      </div>
    </div>
  </section>
</template>
