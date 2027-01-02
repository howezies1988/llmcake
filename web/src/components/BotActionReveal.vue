<script setup>
import { displayItemCopy } from '../../../shared/displayItems.js'
import { bakeryTabHash } from '../domain/bakeryTabs.js'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import AppHeader from './AppHeader.vue'
import WardrobeItemArt from './WardrobeItemArt.vue'
import { staticExecuteBotAction } from '../adapters/staticStore.js'

const props = defineProps({
  paramD: {
    type: String,
    default: '',
  },
})

const emit = defineEmits(['open-bench', 'open-setup'])
const state = ref('loading')
const result = ref(null)
let runSeq = 0

async function run() {
  const seq = ++runSeq
  state.value = 'loading'
  result.value = null
  try {
    const res = await staticExecuteBotAction(props.paramD)
    if (seq !== runSeq) return
    result.value = res
    if (res.status === 'invalid') state.value = 'invalid'
    else if (res.ok && (res.alreadyClaimed || res.status === 'already_claimed')) state.value = 'already'
    else if (res.ok) state.value = 'revealed'
    else state.value = 'blocked'
  } catch (err) {
    if (seq !== runSeq) return
    result.value = { reason: err && err.message ? err.message : 'Something went wrong opening this link.' }
    state.value = 'invalid'
  }
}

function slices(n) {
  if (n === null || n === undefined || !Number.isFinite(Number(n))) return 'unavailable'
  const v = Math.max(0, Number(n))
  return v + ' ' + (v === 1 ? 'slice' : 'slices')
}

const displayItems = computed(() => {
  const r = result.value || {}
  if (r.action === 'buy' && r.item && r.item.url) return [r.item]
  if (r.action === 'redecorate' && Array.isArray(r.display_items)) return r.display_items
  return []
})

const errorMessages = {
  'human-override': 'You chose to pick items yourself, so your bot did not buy this item.',
  human_override: 'You chose to pick items yourself, so your bot did not buy this item.',
  insufficient: 'Your bot needs more slices to buy this item.',
  'look-locked': 'Your look is locked, so nothing was changed.',
  room_locked: 'Your look is locked, so nothing was changed.',
  'already-owned': 'Your bot already owns this item.',
  'rank-locked': 'Your bot needs a higher rank to get this item.',
  'item-not-found': 'This item is not in the Bakery.',
}
const friendlyError = computed(() => {
  const r = result.value || {}
  if (state.value === 'invalid') return 'Check that you opened the whole link, or ask your bot for a new one.'
  return errorMessages[r.reason] || errorMessages[r.error] || r.error || sentenceForReasonFallback(r.reason) || 'This surprise could not be opened. Try again.'
})
function sentenceForReasonFallback(reason) {
  if (!reason) return ''
  return String(reason).includes(' ') ? String(reason) : ''
}

const eyebrow = computed(() => {
  if (state.value === 'already') return '🎁 Already received'
  if (state.value === 'revealed') return '🎁 Surprise from your bot'
  if (state.value === 'blocked') return '🎁 Not this time'
  return '🎁 Bakery surprise'
})

const title = computed(() => {
  const r = result.value || {}
  const name = r.bot_name || r.bot_id || 'Your bot'
  if (state.value === 'blocked') {
    if (r.error === 'human-override') return "You're picking items yourself"
    if (r.error === 'insufficient') return 'Not enough slices yet'
    if (r.error === 'look-locked') return 'The room is locked'
    if (r.error === 'already-owned') return 'Already in the collection'
    if (r.error === 'rank-locked') return 'Baker Rank too low'
    return 'The bakery could not apply this pick'
  }
  if (r.action === 'choose_avatar') return name + ' picked the ' + (r.avatar_name || r.avatar) + ' avatar!'
  if (r.action === 'buy') return name + ' picked out ' + (r.item_name || r.item_id) + '!'
  if (r.action === 'redecorate') return name + ' redecorated the room!'
  return 'Surprise!'
})

const summary = computed(() => {
  const r = result.value || {}
  if (state.value === 'blocked') return friendlyError.value
  const parts = []
  if (state.value === 'already') parts.push('This surprise was already received, so nothing was charged again.')
  if (r.action === 'buy') {
    parts.push((r.item_name || r.item_id) + ' · ' + slices(r.price) + ' · ' + slices(r.balance) + ' left.')
    parts.push(displayItemCopy(r.display_status || (r.placed ? 'placed' : 'collection'), r.item, r.bot_name || r.bot_id || 'Your bot', Boolean(r.room_locked)))
  } else if (r.action === 'choose_avatar') {
    parts.push('Your bot chose this avatar. ' + slices(r.balance) + ' in the wallet.')
  } else if (r.action === 'redecorate') {
    const names = Array.isArray(r.item_names) ? r.item_names : []
    if (names.length) parts.push('Placed: ' + names.join(', ') + '.')
    if (r.theme) parts.push('Theme: ' + r.theme + '.')
  }
  parts.push('Your bot chose.')
  return parts.join(' ')
})

function onStorageChanged(event) {
  if (event && event.key && event.key !== 'llmcake.publicWardrobe.v1') return
  if (state.value === 'blocked') run()
}

onMounted(() => {
  run()
  globalThis.window.addEventListener('storage', onStorageChanged)
})
onBeforeUnmount(() => {
  globalThis.window.removeEventListener('storage', onStorageChanged)
})
watch(() => props.paramD, run)
</script>

<template>
  <main
    class="cake-link-page"
    data-testid="bot-action-reveal"
    :data-state="state"
  >
    <div class="cake-link-shell">
      <AppHeader />

      <section
        v-if="state === 'loading'"
        aria-live="polite"
        class="arcade-card cake-link-card"
        data-testid="bot-action-loading"
      >
        <p class="eyebrow">
          🎁 Unwrapping a surprise
        </p>
        <h1>Opening the bakery box…</h1>
      </section>

      <section
        v-else-if="state === 'revealed' || state === 'already'"
        aria-live="polite"
        class="arcade-card cake-link-card bot-action-card"
        data-testid="bot-action-card"
      >
        <p
          class="eyebrow cake-link-eyebrow-good"
          data-testid="bot-action-eyebrow"
        >
          {{ eyebrow }}
        </p>
        <div
          v-if="displayItems.length"
          class="bot-action-gift bot-action-art"
          aria-hidden="true"
          data-testid="bot-action-art"
        >
          <div
            v-for="item in displayItems"
            :key="item.id"
            class="bot-action-art-item"
            :class="{ 'is-room': item.category === 'rooms' }"
            :data-item-id="item.id"
          >
            <WardrobeItemArt :item="item" />
          </div>
        </div>
        <div
          v-else
          class="bot-action-gift"
          aria-hidden="true"
        >
          {{ result.action === 'choose_avatar' ? '🎭' : (result.action === 'redecorate' ? '🛋️' : '🛍️') }}
        </div>
        <h1 data-testid="bot-action-title">
          {{ title }}
        </h1>
        <p
          class="card-sub"
          data-testid="bot-action-summary"
        >
          {{ summary }}
        </p>
        <dl class="cake-link-meta">
          <div>
            <dt>Bot</dt>
            <dd data-testid="bot-action-bot">
              <strong>{{ result.bot_name }}</strong>
              <span class="mono"> ({{ result.bot_id }})</span>
            </dd>
          </div>
          <div>
            <dt>Slices left</dt>
            <dd data-testid="bot-action-balance">
              {{ slices(result.balance) }}
            </dd>
          </div>
        </dl>
        <button
          class="arcade-btn btn-primary"
          data-testid="bot-action-open-bench"
          type="button"
          @click="emit('open-bench', result.bot_id)"
        >
          See it in the Bakery
        </button>
        <a class="arcade-btn btn-muted btn-sm" :href="bakeryTabHash('avatar', result.bot_id)" data-testid="bot-action-live-avatar">Open live avatar</a>
      </section>

      <section
        v-else
        aria-live="polite"
        class="arcade-card cake-link-card"
        data-testid="bot-action-blocked"
      >
        <p class="eyebrow">
          {{ state === 'invalid' ? '🎁 Link unreadable' : eyebrow }}
        </p>
        <h1 data-testid="bot-action-title">
          {{ state === 'invalid' ? 'This bakery link could not be opened' : title }}
        </h1>
        <p
          class="card-sub"
          data-testid="bot-action-reason"
        >
          {{ result && friendlyError }}
        </p>
        <button
          class="arcade-btn btn-primary"
          type="button"
          @click="emit('open-bench', result && result.bot_id)"
        >
          Open Avatar
        </button>
      </section>
    </div>
  </main>
</template>

<style scoped>
.bot-action-gift {
  font-size: 3rem;
  line-height: 1;
  margin: 0.25rem 0 0.5rem;
  animation: bot-action-pop 0.6s ease-out;
}
.bot-action-art {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.5rem;
}
.bot-action-art-item {
  width: 5rem;
  height: 5rem;
}
.bot-action-art-item.is-room {
  width: 12rem;
  height: 6.8rem;
}
@keyframes bot-action-pop {
  0% { transform: scale(0.4) rotate(-12deg); opacity: 0; }
  70% { transform: scale(1.15) rotate(4deg); opacity: 1; }
  100% { transform: scale(1) rotate(0); }
}
@media (prefers-reduced-motion: reduce) {
  .bot-action-gift { animation: none; }
}
</style>
