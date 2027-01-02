<script setup>
import { computed, ref } from 'vue'
import { isStaticMode } from '../adapters/mode.js'
import { cakeSvgUrl } from '../adapters/cakeLinks.js'
import { sizeLabel } from '../domain/claims.js'
import { isoTime, localTime, relativeTime } from '../domain/time.js'
import { shareSliceCard } from '../utils/shareCard.js'

const props = defineProps({
  claim: {
    type: Object,
    required: true,
  },
})

const open = ref(false)
const copied = ref(false)
const sharing = ref(false)
const shareMsg = ref('')

const name = computed(() => (
  typeof props.claim.cake_name === 'string' && props.claim.cake_name !== ''
    ? props.claim.cake_name
    : 'Cake'
))
const cakeSvg = computed(() => cakeSvgUrl(props.claim.cake_id, isStaticMode))
const label = computed(() => sizeLabel(props.claim))
const receiptOrigin = computed(() => {
  const o = String(props.claim.receipt_origin || (isStaticMode ? 'public' : 'local')).toLowerCase()
  if (o === 'both') return { key: 'both', label: 'BOTH', title: 'Synced across local & public ledgers' }
  if (o === 'public') return { key: 'public', label: 'PUBLIC', title: 'Claimed on the public web bakery' }
  return { key: 'local', label: 'LOCAL', title: 'Claimed on your local Docker bakery' }
})
const when = computed(() => relativeTime(props.claim.created_unix_ms))
const iso = computed(() => isoTime(props.claim.created_unix_ms))
const exactTime = computed(() => localTime(props.claim.created_unix_ms))
const claimId = computed(() => (typeof props.claim.id === 'string' ? props.claim.id : ''))
const shortId = computed(() => (
  claimId.value.length > 12 ? `${claimId.value.slice(0, 12)}…` : claimId.value
))
const note = computed(() => (typeof props.claim.feedback === 'string' ? props.claim.feedback : ''))
const long = computed(() => Array.from(note.value).length > 96)

function toggleNote() {
  open.value = !open.value
}

async function copyId() {
  if (!claimId.value) return
  try {
    if (globalThis.navigator && globalThis.navigator.clipboard) {
      await globalThis.navigator.clipboard.writeText(claimId.value)
      copied.value = true
      globalThis.setTimeout(() => {
        copied.value = false
      }, 1500)
    }
  } catch {
    // Clipboard unavailable
  }
}

async function onShareCard() {
  sharing.value = true
  shareMsg.value = ''
  try {
    const res = await shareSliceCard(props.claim, { cakeImgUrl: cakeSvg.value })
    if (res && res.ok) {
      shareMsg.value = res.method === 'web-share' ? 'Shared!' : 'PNG Saved!'
      globalThis.setTimeout(() => {
        shareMsg.value = ''
      }, 2200)
    }
  } catch {
    shareMsg.value = 'Share failed'
  } finally {
    sharing.value = false
  }
}
</script>

<template>
  <article class="claim-row">
    <div class="claim-head">
      <img
        v-if="cakeSvg"
        :alt="name"
        :src="cakeSvg"
        class="claim-thumb"
        height="64"
        loading="lazy"
        width="64"
      >
      <div class="claim-body">
        <div class="claim-title-row">
          <h3>{{ name }}</h3>
          <span
            v-if="label"
            class="size-pill"
          >{{ label }}</span>
          <span
            :class="['origin-badge', 'origin-' + receiptOrigin.key]"
            :title="receiptOrigin.title"
            data-testid="origin-badge"
          >{{ receiptOrigin.label }}</span>
        </div>
        <p class="when">
          <time
            v-if="iso"
            :datetime="iso"
            :title="exactTime"
          >{{ when }}</time>
          <span v-else>{{ when }}</span>
          <template v-if="claimId">
            <span
              :title="claimId"
              class="claim-id mono"
            >#{{ shortId }}</span>
            <button
              :aria-label="`Copy full receipt ID ${claimId}`"
              class="copy-btn"
              type="button"
              @click="copyId"
            >
              {{ copied ? 'Copied!' : 'Copy ID' }}
            </button>
          </template>
          <button
            :disabled="sharing"
            class="copy-btn share-card-btn"
            data-testid="share-slice-btn"
            type="button"
            @click="onShareCard"
          >
            {{ shareMsg || (sharing ? 'Rendering…' : 'Share PNG') }}
          </button>
        </p>
        <div
          v-if="note"
          class="note"
        >
          <p :class="{ 'note-clamp': long && !open }">
            “{{ note }}”
          </p>
          <button
            v-if="long"
            :aria-expanded="open"
            class="quiet"
            type="button"
            @click="toggleNote"
          >
            {{ open ? 'Hide note' : 'Show note' }}
          </button>
        </div>
      </div>
    </div>
  </article>
</template>
