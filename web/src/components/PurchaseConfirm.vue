<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import AppHeader from './AppHeader.vue'
import WardrobeItemArt from './WardrobeItemArt.vue'
import { bakeryTabHash } from '../domain/bakeryTabs.js'
import { parseBotActionLink } from '../domain/botActionLink.js'
import { parsePurchaseRequestParams } from '../domain/purchaseRequestLink.js'
import { previewPurchaseRequest, confirmPurchaseRequest } from '../adapters/purchaseRequest.js'

const props = defineProps({
  // Plain chat link: #/buy?bot=<bot_id>&item=<item_id>
  botId: { type: String, default: '' },
  itemId: { type: String, default: '' },
  // Older base64url Bot Action link: #/act?d=<payload> with action "buy"
  paramD: { type: String, default: '' },
})

const emit = defineEmits(['open-bench'])

const state = ref('loading')
const preview = ref(null)
const outcome = ref(null)
const busy = ref(false)
let seq = 0

function request() {
  if (props.paramD) {
    const parsed = parseBotActionLink(props.paramD)
    if (!parsed.ok || !parsed.payload || parsed.payload.action !== 'buy') {
      return { ok: false, reason: parsed.reason || 'This bakery link is not a purchase.' }
    }
    return { ok: true, botId: parsed.payload.bot_id, itemId: parsed.payload.item_id, actionId: parsed.payload.action_id || '' }
  }
  const params = new globalThis.URLSearchParams()
  params.set('bot', props.botId || '')
  params.set('item', props.itemId || '')
  const parsed = parsePurchaseRequestParams(params)
  return { ...parsed, actionId: '' }
}

async function load() {
  const mine = ++seq
  state.value = 'loading'
  preview.value = null
  outcome.value = null
  const req = request()
  if (!req.ok) {
    preview.value = { error: req.reason }
    state.value = 'invalid'
    return
  }
  try {
    const res = await previewPurchaseRequest(req)
    if (mine !== seq) return
    preview.value = res
    state.value = res.ok ? res.status : (res.status || 'error')
  } catch (err) {
    if (mine !== seq) return
    preview.value = { error: err && err.message ? err.message : 'Could not load this purchase.' }
    state.value = 'error'
  }
}

async function confirm() {
  if (busy.value || state.value !== 'ready' || !preview.value) return
  busy.value = true
  try {
    const res = await confirmPurchaseRequest(preview.value)
    outcome.value = res
    if (res.ok) state.value = res.verified ? 'purchased' : 'unverified'
    else state.value = res.status || 'failed'
  } catch (err) {
    outcome.value = { ok: false, error: err && err.message ? err.message : 'The purchase could not be completed.' }
    state.value = 'failed'
  } finally {
    busy.value = false
  }
}

function slices(n) {
  if (n === null || n === undefined || !Number.isFinite(Number(n))) return 'unavailable'
  const v = Math.max(0, Number(n))
  return v + ' ' + (v === 1 ? 'slice' : 'slices')
}

const botName = computed(() => (preview.value && (preview.value.bot_name || preview.value.bot_id)) || 'Your bot')
const itemName = computed(() => (preview.value && (preview.value.item_name || preview.value.item_id)) || 'this item')

const blockedTitle = computed(() => {
  switch (state.value) {
    case 'already_owned': return botName.value + ' already owns ' + itemName.value
    case 'insufficient': return 'Not enough slices yet'
    case 'item_not_found': return 'This item is not in the Bakery'
    case 'not_found': return 'Bot not found'
    case 'not_owner': return 'This browser cannot buy for this bot'
    case 'offline': return 'Bakery offline'
    case 'invalid': return 'This purchase link could not be opened'
    default: return 'The purchase could not be completed'
  }
})

const blockedText = computed(() => {
  const p = preview.value || {}
  if (state.value === 'already_owned') return 'Nothing was charged. ' + slices(p.balance) + ' in the wallet.'
  if (state.value === 'insufficient') return itemName.value + ' costs ' + slices(p.price) + ', and ' + botName.value + ' has ' + slices(p.balance) + '. Nothing was charged.'
  if (outcome.value && outcome.value.error) return outcome.value.error + ' Nothing was charged.'
  return (p.error || 'Try again in a moment.') + ' Nothing was charged.'
})

const doneBalance = computed(() => (outcome.value && outcome.value.balance !== null && outcome.value.balance !== undefined) ? outcome.value.balance : null)

onMounted(load)
watch(() => [props.botId, props.itemId, props.paramD], load)
</script>

<template>
  <main
    class="cake-link-page"
    data-testid="purchase-confirm"
    :data-state="state"
  >
    <div class="cake-link-shell">
      <AppHeader />

      <section
        v-if="state === 'loading'"
        aria-live="polite"
        class="arcade-card cake-link-card"
      >
        <p class="eyebrow">
          🛍️ Purchase request
        </p>
        <h1>Checking the bakery…</h1>
      </section>

      <section
        v-else-if="state === 'ready'"
        class="arcade-card cake-link-card"
        data-testid="purchase-request-card"
      >
        <p class="eyebrow">
          🛍️ Purchase request
        </p>
        <div
          class="purchase-confirm-art"
          aria-hidden="true"
        >
          <WardrobeItemArt :item="{ id: preview.item_id, item_id: preview.item_id, name: preview.item_name, category: preview.category, url: preview.url, ...(preview.stage_id ? { stage_id: preview.stage_id } : {}) }" />
        </div>
        <h1 data-testid="purchase-request-title">
          {{ botName }} wants to buy {{ itemName }}
        </h1>
        <p class="card-sub">
          Nothing is bought until you tap Confirm purchase.
        </p>
        <dl class="cake-link-meta purchase-confirm-meta">
          <div>
            <dt>Item</dt>
            <dd data-testid="purchase-request-item">
              <strong>{{ itemName }}</strong>
            </dd>
          </div>
          <div>
            <dt>Cost</dt>
            <dd data-testid="purchase-request-cost">
              {{ slices(preview.price) }}
            </dd>
          </div>
          <div>
            <dt>Current balance</dt>
            <dd data-testid="purchase-request-balance">
              {{ slices(preview.balance) }}
            </dd>
          </div>
          <div>
            <dt>Expected balance</dt>
            <dd data-testid="purchase-request-expected">
              {{ slices(preview.expected_balance) }}
            </dd>
          </div>
        </dl>
        <p
          v-if="!preview.owner_ready"
          class="card-sub"
          data-testid="purchase-request-not-owner"
        >
          This browser does not hold the bakery key for {{ botName }}. Open this link in the browser where you set up this bot.
        </p>
        <div class="purchase-confirm-actions">
          <button
            class="arcade-btn btn-primary"
            type="button"
            data-testid="purchase-request-confirm"
            :disabled="busy || !preview.owner_ready"
            @click="confirm"
          >
            {{ busy ? 'Buying…' : 'Confirm purchase' }}
          </button>
          <a
            class="arcade-btn btn-muted btn-sm"
            :href="bakeryTabHash('wardrobe', preview.bot_id)"
            data-testid="purchase-request-cancel"
          >Not now</a>
        </div>
      </section>

      <section
        v-else-if="state === 'purchased' || state === 'unverified'"
        aria-live="polite"
        class="arcade-card cake-link-card"
        data-testid="purchase-request-done"
      >
        <p class="eyebrow cake-link-eyebrow-good">
          🛍️ {{ outcome && outcome.status === 'already_processed' ? 'Already purchased' : 'Purchased' }}
        </p>
        <h1 data-testid="purchase-request-done-title">
          {{ botName }} got {{ (outcome && outcome.item_name) || itemName }}!
        </h1>
        <p
          class="card-sub"
          data-testid="purchase-request-done-summary"
        >
          <template v-if="state === 'purchased'">
            {{ slices(preview.price) }} spent · {{ slices(doneBalance) }} left.
          </template>
          <template v-else>
            The bakery accepted the purchase, but the item is not showing on the bot page yet. Check the bot page before telling your bot it arrived.
          </template>
        </p>
        <a
          class="arcade-btn btn-primary"
          :href="bakeryTabHash('wardrobe', preview.bot_id)"
        >See it in the Bakery</a>
      </section>

      <section
        v-else
        aria-live="polite"
        class="arcade-card cake-link-card"
        data-testid="purchase-request-blocked"
      >
        <p class="eyebrow">
          🛍️ Not purchased
        </p>
        <h1 data-testid="purchase-request-blocked-title">
          {{ blockedTitle }}
        </h1>
        <p
          class="card-sub"
          data-testid="purchase-request-blocked-reason"
        >
          {{ blockedText }}
        </p>
        <button
          class="arcade-btn btn-primary"
          type="button"
          @click="emit('open-bench', preview && preview.bot_id)"
        >
          Open the Bakery
        </button>
      </section>
    </div>
  </main>
</template>

<style scoped>
.purchase-confirm-art {
  width: 6rem;
  height: 6rem;
  margin: 0.25rem auto 0.5rem;
}
.purchase-confirm-meta {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}
.purchase-confirm-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
  align-items: center;
  justify-content: center;
}
</style>
