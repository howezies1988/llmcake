<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import {
  lookupRevealItem,
  markRevealSeen,
  purchaseItemId,
  purchaseRowId,
  readSeenReveals,
  revealAssetBase,
  revealCopy,
  unseenBotPurchases,
} from '../../../shared/purchaseReveal.js'

const props = defineProps({
  botId: { type: String, default: '' },
  botName: { type: String, default: '' },
  purchases: { type: Array, default: () => [] },
  items: { type: Array, default: () => [] },
})

const queue = ref([])
const phase = ref('closed')
const dialog = ref(null)
const okButton = ref(null)
let timers = []
let previousFocus = null

const current = computed(() => queue.value[0] || null)
const item = computed(() => {
  const row = current.value
  if (!row) return { id: '', name: '', url: '' }
  const meta = row.metadata && typeof row.metadata === 'object' ? row.metadata : {}
  return lookupRevealItem(props.items, purchaseItemId(row), meta.item_name || row.summary || row.name)
})
const copy = computed(() => revealCopy(props.botName, item.value.name))
const assetBase = revealAssetBase(import.meta.env.BASE_URL || '/app/')
const more = computed(() => queue.value.length > 1)

function clearTimers() {
  for (const id of timers) globalThis.clearTimeout(id)
  timers = []
}

function reducedMotion() {
  return Boolean(globalThis.matchMedia && globalThis.matchMedia('(prefers-reduced-motion: reduce)').matches)
}

function startReveal() {
  clearTimers()
  if (!current.value) return
  if (reducedMotion()) {
    phase.value = 'reveal'
  } else {
    phase.value = 'closed'
    timers.push(globalThis.setTimeout(() => { phase.value = 'open' }, 780))
    timers.push(globalThis.setTimeout(() => { phase.value = 'pop' }, 980))
    timers.push(globalThis.setTimeout(() => { phase.value = 'reveal' }, 1500))
  }
  nextTick(() => {
    if (okButton.value) okButton.value.focus()
  })
}

function refreshQueue() {
  if (!props.botId) {
    queue.value = []
    return
  }
  const seen = readSeenReveals(globalThis.localStorage, props.botId)
  const next = unseenBotPurchases(props.purchases, seen)
  const currentId = current.value ? purchaseRowId(current.value) : ''
  queue.value = next
  if (currentId && next[0] && purchaseRowId(next[0]) === currentId) return
  if (next.length) startReveal()
  else clearTimers()
}

function dismiss() {
  const row = current.value
  if (!row) return
  markRevealSeen(globalThis.localStorage, props.botId, purchaseRowId(row))
  refreshQueue()
  if (!queue.value.length && previousFocus && typeof previousFocus.focus === 'function') {
    previousFocus.focus()
    previousFocus = null
  }
}

function onKey(event) {
  if (!current.value) return
  if (event.key === 'Escape') {
    event.preventDefault()
    dismiss()
    return
  }
  if (event.key !== 'Tab' || !dialog.value) return
  const nodes = [...dialog.value.querySelectorAll('button')]
  if (!nodes.length) return
  const first = nodes[0]
  const last = nodes[nodes.length - 1]
  if (event.shiftKey && globalThis.document.activeElement === first) {
    event.preventDefault()
    last.focus()
  } else if (!event.shiftKey && globalThis.document.activeElement === last) {
    event.preventDefault()
    first.focus()
  }
}

watch(() => [props.botId, props.purchases], () => {
  if (current.value) {
    const seen = readSeenReveals(globalThis.localStorage, props.botId)
    const next = unseenBotPurchases(props.purchases, seen)
    const currentId = purchaseRowId(current.value)
    if (next.some((row) => purchaseRowId(row) === currentId)) {
      queue.value = next
      return
    }
  }
  if (!current.value) previousFocus = globalThis.document.activeElement
  refreshQueue()
}, { deep: true })

onMounted(() => {
  previousFocus = globalThis.document.activeElement
  refreshQueue()
  globalThis.document.addEventListener('keydown', onKey)
})

onBeforeUnmount(() => {
  clearTimers()
  globalThis.document.removeEventListener('keydown', onKey)
})
</script>

<template>
  <div
    v-if="current"
    class="purchase-reveal-backdrop"
    data-testid="purchase-reveal"
    @click.self="dismiss"
  >
    <div
      ref="dialog"
      class="purchase-reveal-dialog"
      role="dialog"
      aria-modal="true"
      aria-labelledby="purchase-reveal-title"
      :data-phase="phase"
    >
      <div
        class="purchase-reveal-stage"
        :data-phase="phase"
      >
        <img
          class="purchase-reveal-box purchase-reveal-box-closed"
          :class="{ 'is-hidden': phase !== 'closed' }"
          data-testid="purchase-reveal-closed"
          alt=""
          :src="assetBase + 'box-closed.webp'"
          :srcset="assetBase + 'box-closed.webp 320w, ' + assetBase + 'box-closed-2x.webp 640w'"
          width="320"
          height="258"
        >
        <img
          class="purchase-reveal-box purchase-reveal-box-open"
          :class="{ 'is-hidden': phase === 'closed' }"
          data-testid="purchase-reveal-open"
          alt=""
          :src="assetBase + 'box-open.webp'"
          :srcset="assetBase + 'box-open.webp 320w, ' + assetBase + 'box-open-2x.webp 640w'"
          width="320"
          height="258"
        >
        <img
          v-if="item.url"
          class="purchase-reveal-item"
          data-testid="purchase-reveal-item"
          alt=""
          :src="item.url"
        >
      </div>
      <p
        id="purchase-reveal-title"
        class="purchase-reveal-copy"
        :class="{ 'is-pending': phase !== 'reveal' }"
        data-testid="purchase-reveal-copy"
      >
        {{ copy }}
      </p>
      <button
        ref="okButton"
        class="purchase-reveal-ok"
        type="button"
        data-testid="purchase-reveal-ok"
        @click="dismiss"
      >
        {{ more ? 'Next' : 'OK' }}
      </button>
    </div>
  </div>
</template>
