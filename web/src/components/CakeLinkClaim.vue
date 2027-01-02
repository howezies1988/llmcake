<script setup>
import { portraitSrc } from '../assets/gear/catalog.js'
import { bakeryTabHash } from '../domain/bakeryTabs.js'
import { isStaticMode } from '../adapters/mode.js'
import { cakeSvgUrl, decodeCakeLinkPayload } from '../adapters/cakeLinks.js'
import { shareSliceCard } from '../utils/shareCard.js'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { claimFromCakeLink, staticGetClaimDisplay, loadStaticAvatarCharacters, getStorageHealth, loadLedger, staticAssignItem, staticChooseAvatar, staticClearPendingClaim, staticPurchaseItem, staticRedecorate, staticSetControlMode, staticSetLookLock } from '../adapters/staticStore.js'
import ControlModePanel from './ControlModePanel.vue'
import { buildDecisionPrompt, canHumanPurchase, normalizeMode } from '../domain/controlMode.js'
import { maybeRedecorateHint } from '../domain/redecorate.js'
import { autoPublishClaimIfEnabled, REGISTRY_CHANGED_EVENT } from '../adapters/registry.js'
import AppHeader from './AppHeader.vue'
import RegistryPublishControl from './RegistryPublishControl.vue'
import { sentenceForReason } from '../domain/reasons.js'
import { buildClaimReceipt } from '../domain/claimReceipt.js'
import { autoNamedBot, familyLabel } from '../adapters/botIdentity.js'
import { apiPatchMode } from '../adapters/cakeApi.js'
import { getOrCreateOwnerKey } from '../adapters/registry.js'

const props = defineProps({
  paramD: {
    type: String,
    default: '',
  },
})

const emit = defineEmits(['open-bench', 'open-setup', 'open-bot', 'claimed', 'import-sync', 'toast'])
const publishing = ref(false)
const botAvatarConfig = ref({})
const localClaims = ref([])
const receipt = ref(null)
const receiptCopied = ref('')
const clipboardFallback = ref(false)
const fallbackTextarea = ref(null)
const storageWarning = ref('')
const slicesAdded = ref(1)
const avatarChoices = ref([])
const avatarChosen = ref(true)
const avatarPickMsg = ref('')
const showAvatarPicker = computed(() => Boolean(claim.value) && !avatarChosen.value && (humanCanBuy.value || lookLocked.value))

async function onPickAvatar(id) {
  if (!claim.value) return
  const res = await staticChooseAvatar(claim.value.bot_id, id, 'human')
  avatarPickMsg.value = res.ok ? 'Avatar set to ' + id + '.' : (res.reason || 'Could not set that avatar.')
  if (res.ok) await showCreditedBot(claim.value)
}

async function refreshReceipt(c) {
  if (!c) {
    receipt.value = null
    return null
  }
  try {
    const display = await staticGetClaimDisplay(c.bot_id)
    if (!display) throw new Error("Can't load this bot's information right now.")
    const { balance, gear, leaderboardPosition } = display
    botBalance.value = balance
    awardAssistantKind.value = display.bot?.assistant_kind || ''
    avatarChosen.value = Boolean(gear.avatarChosen)
    avatarChoices.value = []
    if (!gear.avatarChosen) {
      try {
        const options = await loadStaticAvatarCharacters()
        avatarChoices.value = options.slice(0, 12)
        gear.characters = options
      } catch {
        gear.characters = []
      }
    }
    receipt.value = buildClaimReceipt(
      { balance, gear, leaderboardPosition, stateVersion: gear.stateVersion },
      {
        claim: { ...c, bot_name: balance.bot_name || c.bot_name },
        slicesAdded: slicesAdded.value,
        claimId: c.claim_id || c.id,
        receiptId: c.receipt_id || undefined,
        autoBuy: c.auto_buy || null,
      },
    )
    displayUnavailable.value = false
    const health = getStorageHealth()
    storageWarning.value = health.fallbackActive
      ? "Your browser couldn't save your preferences. Your cake is still saved."
      : ''
    return display
  } catch {
    receipt.value = null
    botBalance.value = null
    displayUnavailable.value = true
    return null
  }
}

async function onCopyReceipt() {
  if (!receipt.value) return
  try {
    if (!globalThis.navigator || !globalThis.navigator.clipboard || typeof globalThis.navigator.clipboard.writeText !== 'function') {
      throw new Error('clipboard-unavailable')
    }
    await globalThis.navigator.clipboard.writeText(receipt.value.text)
    clipboardFallback.value = false
    receiptCopied.value = receipt.value.agentLocked
      ? 'Receipt copied.'
      : 'Receipt copied.'
  } catch {
    clipboardFallback.value = true
    await nextTick()
    let copied = false
    const el = fallbackTextarea.value
    if (el && typeof el.select === 'function') {
      el.focus()
      el.select()
      try {
        copied = Boolean(globalThis.document && typeof globalThis.document.execCommand === 'function' && globalThis.document.execCommand('copy'))
      } catch {
        copied = false
      }
    }
    receiptCopied.value = copied
      ? 'Receipt copied.'
      : "Couldn't copy automatically. Select the text below and copy it."
  }
}

const state = ref('loading')
const claim = ref(null)
const payload = ref(null)
const reason = ref('')
const message = ref('')
const botBalance = ref(null)
const displayUnavailable = ref(false)
const receiptLabel = computed(() => {
  const c = claim.value
  if (!c) return ''
  if (c.receipt_id) return '#' + c.receipt_id
  if (Number.isFinite(c.seq)) return '#' + c.seq + ' · ' + c.id.slice(0, 12)
  if (receipt.value && receipt.value.payload) return '#' + receipt.value.payload.receipt_id
  return '#' + c.id.slice(0, 12)
})
const revisited = ref(false)
const assignedBot = ref(null)
const controlMode = ref('agent_led')
const purchases = ref([])
const shopItems = ref([])
const promptCopied = ref('')
const buyBusy = ref('')
const lookLocked = ref(false)
const lastLookUnixMs = ref(0)
const lastLookClaimCount = ref(0)
const lastLookTheme = ref('')
const redecorateHint = computed(() => maybeRedecorateHint({
  mode: controlMode.value,
  lookLocked: lookLocked.value,
  items: shopItems.value,
  claimCount: localClaims.value.filter((c) => c && claim.value && c.bot_id === claim.value.bot_id).length,
  lastLookClaimCount: lastLookClaimCount.value,
  lastLookUnixMs: lastLookUnixMs.value,
  lastLookTheme: lastLookTheme.value,
}))
const decisionPrompt = computed(() => buildDecisionPrompt({
  botName: claim.value && claim.value.bot_name,
  botId: claim.value && claim.value.bot_id,
  balance: botBalance.value ? botBalance.value.balance : 0,
  items: shopItems.value,
  hint: redecorateHint.value ? redecorateHint.value.prompt : '',
}))
const humanCanBuy = computed(() => canHumanPurchase(controlMode.value))
const affordableItems = computed(() => shopItems.value.filter((it) => it && !it.owned && botBalance.value && it.price <= botBalance.value.balance).slice(0, 6))
const ownedItems = computed(() => shopItems.value.filter((it) => it && it.owned).slice(0, 6))

// When a shared default id (grok-bot, ...) or an unnamed bot was credited to this
// browser's own cake-named bot, say so and offer a rename.
function refreshAssignedBot(c) {
  const bot = c ? autoNamedBot(c.bot_id) : null
  assignedBot.value = bot ? { name: bot.bot_name, family: familyLabel(bot.kind) } : null
}

async function showCreditedBot(c) {
  const display = await refreshReceipt(c)
  localClaims.value = loadLedger().claims || []
  if (!display) {
    shopItems.value = []
    return
  }
  botAvatarConfig.value = display.gear.avatar
  controlMode.value = normalizeMode(display.gear.controlMode)
  purchases.value = display.gear.purchases
  shopItems.value = display.gear.items
  lookLocked.value = Boolean(display.gear.lookLocked)
  lastLookUnixMs.value = 0
  lastLookClaimCount.value = 0
  lastLookTheme.value = ''
}

async function onSetMode(mode) {
  if (!claim.value) return
  staticSetControlMode(claim.value.bot_id, mode)
  await showCreditedBot(claim.value)
}

const autoBuyStatus = computed(() => {
  const fromClaim = claim.value && claim.value.auto_buy
  if (fromClaim && fromClaim.enabled !== undefined && autoBuyOverride.value === null) return fromClaim
  const bot = botBalance.value
  return bot && bot.auto_buy ? bot.auto_buy : null
})
const autoBuyOverride = ref(null)

async function onSetAutoBuy(enabled) {
  if (!claim.value) return
  const res = await apiPatchMode(claim.value.bot_id, { auto_buy: enabled }, { ownerKey: getOrCreateOwnerKey(claim.value.bot_id) })
  if (res && res.ok) {
    autoBuyOverride.value = enabled
    if (claim.value.auto_buy) claim.value = { ...claim.value, auto_buy: { ...claim.value.auto_buy, enabled } }
    await showCreditedBot(claim.value)
  }
}

async function onSetLock(locked) {
  if (!claim.value) return
  staticSetLookLock(claim.value.bot_id, locked)
  await showCreditedBot(claim.value)
}

async function onRedecorate() {
  if (!claim.value || !redecorateHint.value) return
  const res = await staticRedecorate(claim.value.bot_id, {
    theme: redecorateHint.value.theme,
    items: redecorateHint.value.items,
    decidedBy: 'agent',
  })
  if (!res.ok) {
    promptCopied.value = res.reason || 'Could not redecorate.'
    return
  }
  promptCopied.value = res.replyLine
  emit('toast', res.replyLine)
  await showCreditedBot(claim.value)
}

async function onCopyPrompt() {
  try {
    if (globalThis.navigator && globalThis.navigator.clipboard) {
      await globalThis.navigator.clipboard.writeText(decisionPrompt.value)
    }
    promptCopied.value = 'Message copied. Paste it into your AI chat.'
  } catch {
    promptCopied.value = decisionPrompt.value
  }
}

function onHold() {
  if (!claim.value) return
  staticClearPendingClaim(claim.value.bot_id)
  promptCopied.value = `${claim.value.bot_name} is holding slices.`
}

async function onBuyNow(item, decidedBy) {
  if (!claim.value || !item) return
  buyBusy.value = item.id
  const receiptId = receipt.value && receipt.value.payload ? receipt.value.payload.receipt_id : ''
  const res = await staticPurchaseItem(item.id, claim.value.bot_id, decidedBy, { equip: !lookLocked.value, receiptId })
  buyBusy.value = ''
  if (!res.ok) {
    promptCopied.value = res.reason || 'Could not buy that item.'
    return
  }
  const left = botBalance.value ? Math.max(0, botBalance.value.balance - (item.price || 0)) : 0
  promptCopied.value = `🛍️ ${item.name} purchased · ${item.price} ${item.price === 1 ? 'slice' : 'slices'} · ${left} left`
  emit('toast', promptCopied.value)
  await showCreditedBot(claim.value)
}

async function onAssignItem(item) {
  if (!claim.value || !item) return
  buyBusy.value = item.id
  const receiptId = receipt.value && receipt.value.payload ? receipt.value.payload.receipt_id : ''
  const res = await staticAssignItem(claim.value.bot_id, item.id, true, 'human', { receiptId })
  buyBusy.value = ''
  if (!res.ok) {
    promptCopied.value = res.reason || 'Could not assign that item.'
    return
  }
  promptCopied.value = `Equipped ${item.name}.`
  await showCreditedBot(claim.value)
}

// Publishing can move a shared-id slice (grok-bot, chatgpt, ...) to this
// browser's own named bot after an ownership conflict; show where it landed.
async function refreshCreditedBot() {
  if (!claim.value) return
  const ledger = loadLedger()
  const fresh = (ledger.claims || []).find((c) => c && claim.value && String(c.id) === String(claim.value.id))
  localClaims.value = ledger.claims || []
  if (fresh && fresh.bot_id !== claim.value.bot_id) {
    claim.value = fresh
    await showCreditedBot(fresh)
    refreshAssignedBot(fresh)
    emit('claimed', fresh)
  }
}

async function runClaim() {
  state.value = 'loading'
  displayUnavailable.value = false
  claim.value = null
  payload.value = null
  reason.value = ''
  message.value = ''
  botBalance.value = null
  revisited.value = false
  assignedBot.value = null
  promptCopied.value = ''
  receipt.value = null
  receiptCopied.value = ''
  clipboardFallback.value = false
  slicesAdded.value = 1

  try {
    const res = await claimFromCakeLink(props.paramD)
    // claimFromCakeLink does not echo the link payload back. Decode the link itself
    // so the page shows the praise the human gave, including when a claim is refused.
    const decodedLink = decodeCakeLinkPayload(props.paramD)
    payload.value = res.payload || (decodedLink.ok ? decodedLink.payload : null)
    if (res.awarded && res.claim) {
      claim.value = res.claim
      state.value = 'awarded'
      botBalance.value = null
      await showCreditedBot(res.claim)
      publishing.value = true
      autoPublishClaimIfEnabled(res.claim, { avatarConfig: botAvatarConfig.value })
        .then(() => refreshCreditedBot())
        .catch(() => {})
        .finally(() => { publishing.value = false })
      refreshAssignedBot(res.claim)
      emit('claimed', res.claim)
    } else if (res.reason === 'already-claimed' && res.existingClaim) {
      // Reopening or reloading a redeemed link: keep showing the slice and its
      // publish control so the bot can still be added to the public leaderboard.
      claim.value = res.existingClaim
      state.value = 'awarded'
      revisited.value = true
      slicesAdded.value = 0
      await showCreditedBot(res.existingClaim)
      refreshAssignedBot(res.existingClaim)
    } else {
      reason.value = res.reason || 'refused'
      message.value = res.message || sentenceForReason(res.reason) || 'This cake link did not award a slice.'
      state.value = 'refused'
    }
  } catch (err) {
    reason.value = 'wasm-error'
    message.value = err && err.message ? err.message : 'Could not run the WebAssembly matcher.'
    state.value = 'refused'
  }
}

const detailsOpen = ref(false)
const awardAvatarFailed = ref(false)
const awardAvatar = computed(() => {
  const character = botAvatarConfig.value && botAvatarConfig.value.character
  return character && typeof character === 'string' ? portraitSrc(character, 0) : ''
})
const awardAssistantKind = ref('')
const isChatGpt = computed(() => {
  const c = claim.value
  if (!c) return false
  const kind = String(awardAssistantKind.value || '').toLowerCase()
  if (kind === 'chatgpt' || kind === 'openai' || kind === 'gpt') return true
  if (kind && kind !== 'custom' && kind !== 'other') return false
  const id = String(c.bot_id || '').toLowerCase()
  const name = String(c.bot_name || '')
  return /^chatgpt($|[-_])/.test(id) || /\bchatgpt\b/i.test(name)
})

const sharing = ref(false)
const shareMsg = ref('')

async function onShare() {
  if (!claim.value || sharing.value) return
  sharing.value = true
  shareMsg.value = ''
  try {
    const current = claim.value
    const res = await shareSliceCard(current, { cakeImgUrl: cakeSvgUrl(current.cake_id, isStaticMode) })
    if (res && res.ok) {
      shareMsg.value = res.method === 'web-share' ? 'Shared!' : 'Share card downloaded!'
      globalThis.setTimeout(() => {
        shareMsg.value = ''
      }, 2400)
    }
  } catch {
    shareMsg.value = 'Could not generate share card'
  } finally {
    sharing.value = false
  }
}

// A manual publish (the "Add to public leaderboard" button) can also move a
// shared-id slice to this browser's own bot after an ownership conflict.
function onRegistryChanged() {
  refreshCreditedBot().catch(() => {})
}
function onStorageChanged(event) {
  if (!event || !event.key || event.key === 'llmcake.publicLedger.v1') {
    onRegistryChanged()
    if (claim.value) showCreditedBot(claim.value).catch(() => {})
  } else if (event.key === 'llmcake.publicWardrobe.v1') {
    if (claim.value) showCreditedBot(claim.value).catch(() => {})
  }
}

onMounted(() => {
  runClaim()
  globalThis.window.addEventListener(REGISTRY_CHANGED_EVENT, onRegistryChanged)
  globalThis.window.addEventListener('storage', onStorageChanged)
})
onBeforeUnmount(() => {
  globalThis.window.removeEventListener(REGISTRY_CHANGED_EVENT, onRegistryChanged)
  globalThis.window.removeEventListener('storage', onStorageChanged)
})
watch(() => props.paramD, runClaim)
</script>

<template>
  <main
    class="cake-link-page claim-flow-page"
    data-testid="cake-link-claim"
  >
    <div class="cake-link-shell setup-shell claim-flow">
      <AppHeader />

      <section
        v-if="state === 'loading'"
        aria-live="polite"
        class="arcade-card cake-link-card"
        data-testid="cake-link-loading"
      >
        <p class="eyebrow">
          Checking your compliment
        </p>
        <h1>Warming the oven…</h1>
        <p class="card-sub">
          Checking your compliment…
        </p>
      </section>

      <template v-else-if="state === 'awarded' && claim">
        <section
          aria-live="polite"
          class="arcade-card cake-link-card setup-step claim-award"
          data-testid="cake-link-awarded"
        >
          <p class="eyebrow">
            {{ revisited ? 'Already received' : 'Cake served' }}
          </p>
          <div class="claim-award-main">
            <img
              v-if="awardAvatar && !awardAvatarFailed"
              class="claim-award-avatar"
              :src="awardAvatar"
              alt=""
              @error="awardAvatarFailed = true"
            >
            <span
              v-else
              class="claim-award-avatar"
              aria-hidden="true"
            >🍰</span>
            <div>
              <h1 data-testid="cake-link-bot">
                <template v-if="revisited">{{ claim.bot_name }} already received this cake</template>
                <template v-else>+{{ slicesAdded }} {{ slicesAdded === 1 ? 'slice' : 'slices' }} for {{ claim.bot_name }}</template>
              </h1>
              <p
                v-if="botBalance"
                class="claim-award-total"
              >
                <strong data-testid="cake-link-wallet">{{ botBalance.balance }} {{ botBalance.balance === 1 ? 'slice' : 'slices' }}</strong>
                <span
                  v-if="botBalance.leaderboard_position"
                  data-testid="cake-link-leaderboard"
                > · Number {{ botBalance.leaderboard_position }} on the leaderboard</span>
              </p>
              <p
                v-if="displayUnavailable"
                class="card-sub"
                data-testid="cake-link-display-unavailable"
              >
                Your slice is saved, but we couldn't load the current total. Reload this page to try again.
              </p>
            </div>
          </div>
          <p
            v-if="(payload ? payload.praise : claim.feedback)"
            class="claim-award-praise"
          >
            <span data-testid="cake-link-cake-name">{{ claim.cake_name }}</span>
            · <span data-testid="cake-link-praise">“{{ payload ? payload.praise : claim.feedback }}”</span>
          </p>
          <p
            v-if="assignedBot"
            class="cake-link-assigned"
            data-testid="cake-link-assigned-name"
          >
            Your {{ assignedBot.family }} is now <strong>{{ assignedBot.name }}</strong>
            <button
              class="cake-link-rename"
              data-testid="cake-link-rename"
              type="button"
              @click="emit('open-setup')"
            >
              (rename)
            </button>
          </p>
          <div
            v-if="showAvatarPicker"
            class="claim-avatar-picker"
            data-testid="claim-avatar-picker"
          >
            <p class="eyebrow">Pick this bot's avatar</p>
            <button
              v-for="c in avatarChoices"
              :key="c.id"
              class="arcade-btn btn-secondary"
              :data-testid="'pick-avatar-' + c.id"
              type="button"
              @click="onPickAvatar(c.id)"
            >
              {{ c.name }}
            </button>
          </div>
          <p
            v-if="avatarPickMsg"
            class="card-sub"
            data-testid="claim-avatar-status"
          >
            {{ avatarPickMsg }}
          </p>
        </section>

        <section
          class="arcade-card setup-step"
          data-testid="claim-step-copy"
        >
          <p class="eyebrow">Step 1</p>
          <h2>Copy your receipt</h2>
          <div
            v-if="receipt"
            class="claim-receipt"
            data-testid="claim-receipt"
          >
            <button
              class="arcade-btn btn-primary"
              data-testid="copy-claim-receipt"
              type="button"
              @click="onCopyReceipt"
            >
              Copy receipt
            </button>
            <p
              v-if="receiptCopied"
              class="card-sub"
              role="status"
              data-testid="claim-receipt-copy-status"
            >
              {{ receiptCopied }}
            </p>
            <textarea
              v-if="clipboardFallback"
              ref="fallbackTextarea"
              aria-label="Receipt to copy manually"
              class="claim-receipt-fallback"
              data-testid="claim-receipt-fallback"
              readonly
              rows="4"
              :value="receipt.text"
              @focus="$event.target.select()"
            />
            <details
              class="claim-details"
              data-testid="claim-receipt-details"
              @toggle="detailsOpen = $event.target.open"
            >
              <summary>
                <span>{{ detailsOpen ? 'Hide details' : 'Show details' }}</span>
              </summary>
              <pre
                v-show="detailsOpen"
                class="claim-receipt-json"
                data-testid="claim-receipt-json"
              >{{ receipt.json }}</pre>
              <p
                class="claim-receipt-line"
                data-testid="cake-link-receipt"
              >Receipt: {{ receiptLabel }} · Bot: {{ claim.bot_id }}</p>
            </details>
            <p
              v-if="storageWarning"
              class="card-sub"
              data-testid="claim-storage-warning"
            >
              {{ storageWarning }}
            </p>
          </div>
          <p
            v-else
            class="card-sub"
          >
            Your receipt isn't available yet. Reload this page to try again.
          </p>
        </section>

        <section
          class="arcade-card setup-step"
          data-testid="claim-step-paste"
        >
          <p class="eyebrow">Step 2</p>
          <h2>Paste it into your AI chat</h2>
          <p class="card-sub">
            Paste it into the chat with your bot so it knows about the new slice and can pick something for you.
          </p>
          <a
            v-if="isChatGpt"
            class="claim-chat-link"
            href="https://chatgpt.com/"
            target="_blank"
            rel="noopener noreferrer"
            data-testid="claim-open-chatgpt"
          >Open ChatGPT</a>
        </section>

        <section
          class="arcade-card setup-step"
          data-testid="claim-step-decide"
        >
          <p class="eyebrow">Step 3</p>
          <h2>Choose who decides</h2>
          <ControlModePanel
            simple
            :decision-prompt="decisionPrompt"
            :look-locked="lookLocked"
            :mode="controlMode"
            :purchases="purchases"
            :redecorate-hint="redecorateHint ? redecorateHint.prompt : ''"
            :show-prompt="true"
            @copy-prompt="onCopyPrompt"
            @hold="onHold"
            @redecorate="onRedecorate"
            @set-lock="onSetLock"
            @set-mode="onSetMode"
          />
          <div
            v-if="autoBuyStatus"
            class="auto-buy-switch"
            data-testid="auto-buy-switch"
          >
            <button
              class="arcade-btn btn-secondary"
              data-testid="auto-buy-toggle"
              type="button"
              role="switch"
              :aria-checked="autoBuyStatus.enabled"
              @click="onSetAutoBuy(!autoBuyStatus.enabled)"
            >
              {{ autoBuyStatus.enabled ? 'Turn off automatic buying' : 'Turn on automatic buying' }}
            </button>
            <p class="card-sub">
              {{ autoBuyStatus.enabled
                ? 'Automatic buying is on for this bot when it is in a chat that cannot buy for itself.'
                : 'Automatic buying is off. Slices stay saved until someone buys.' }}
            </p>
          </div>
          <p
            v-if="promptCopied"
            class="card-sub"
            data-testid="claim-decision-status"
          >
            {{ promptCopied }}
          </p>
          <details
            class="setup-optional"
            :open="humanCanBuy || lookLocked"
          >
            <summary>{{ humanCanBuy || lookLocked ? 'Buy or use items' : 'Save an item your bot picked' }}</summary>
        <div
          v-if="humanCanBuy || lookLocked"
          class="cake-link-override"
          data-testid="human-override-actions"
        >
          <p class="eyebrow">
            {{ humanCanBuy ? 'Choose an item' : 'Your look is locked' }}
          </p>
          <button
            v-for="item in affordableItems"
            :key="'buy-' + item.id"
            class="arcade-btn btn-secondary"
            :data-testid="'buy-now-' + item.id"
            :disabled="buyBusy === item.id"
            type="button"
            @click="onBuyNow(item, 'human')"
          >
            Buy · {{ item.name }} · {{ item.price }}
          </button>
          <button
            v-for="item in ownedItems"
            :key="'assign-' + item.id"
            class="arcade-btn btn-secondary"
            :data-testid="'assign-item-' + item.id"
            :disabled="buyBusy === item.id || lookLocked"
            type="button"
            @click="onAssignItem(item)"
          >
            Use · {{ item.name }}
          </button>
        </div>
        <div
          v-else
          class="cake-link-agent-buy"
          data-testid="agent-record-buy"
        >
          <p class="card-sub">
            If your bot picked an item in chat, choose it here to record the purchase.
          </p>
          <button
            v-for="item in affordableItems"
            :key="'agent-buy-' + item.id"
            class="arcade-btn btn-secondary"
            :data-testid="'record-agent-buy-' + item.id"
            :disabled="buyBusy === item.id"
            type="button"
            @click="onBuyNow(item, 'agent')"
          >
            Save pick · {{ item.name }}
          </button>
        </div>

          </details>
        </section>

        <section class="arcade-card setup-step claim-more">
          <div class="cake-link-actions">
            <button
              class="arcade-btn btn-secondary"
              data-testid="cake-link-open-bench"
              type="button"
              @click="emit('open-bench', claim.bot_id)"
            >
              Open Avatar
            </button>
            <a
              class="arcade-btn btn-secondary"
              :href="bakeryTabHash('avatar', claim.bot_id)"
              data-testid="cake-link-live-avatar"
            >See live avatar</a>
            <button
              class="arcade-btn btn-secondary"
              data-testid="cake-link-share-btn"
              type="button"
              :disabled="sharing"
              @click="onShare"
            >
              {{ shareMsg || (sharing ? 'Creating image…' : 'Share this cake') }}
            </button>
            <button
              class="arcade-btn btn-secondary"
              type="button"
              @click="emit('open-setup')"
            >
              Connect another AI
            </button>
          </div>
        <RegistryPublishControl
          v-if="claim"
          :avatar-config="botAvatarConfig"
          :bot-id="claim.bot_id"
          :bot-name="claim.bot_name"
          :claims="localClaims"
          claim-prompt
          compact
          :publishing="publishing"
          @import-sync="emit('import-sync')"
          @open-profile="(id) => emit('open-bot', id)"
          @published="onRegistryChanged"
        />

        </section>
      </template>

      <section
        v-else
        aria-live="polite"
        class="arcade-card cake-link-card cake-link-refused"
        data-testid="cake-link-refused"
      >
        <p class="eyebrow cake-link-eyebrow-bad">
          No slice given
        </p>
        <h1 v-if="reason === 'already-claimed'">
          Already received
        </h1>
        <h1 v-else>
          The oven stayed closed
        </h1>
        <p
          class="card-sub"
          data-testid="cake-link-refused-message"
        >
          {{ message }}
        </p>
        <p
          v-if="payload && payload.praise"
          class="cake-link-quote"
        >
          Text checked: “{{ payload.praise }}”
          <span v-if="payload.bot_name"> (for {{ payload.bot_name }})</span>
        </p>
        <p
          v-if="reason"
          class="cake-link-reason"
        >
          Reason:
          <span
            class="mono"
            data-testid="cake-link-refused-reason"
          >{{ sentenceForReason(reason) || 'This link could not be used.' }}</span>
        </p>
        <div class="cake-link-actions">
          <button
            class="arcade-btn btn-primary"
            type="button"
            @click="emit('open-bench')"
          >
            Open Avatar
          </button>
          <button
            class="arcade-btn btn-muted"
            type="button"
            @click="emit('open-setup')"
          >
            Connect your bot
          </button>
        </div>
      </section>
    </div>
  </main>
</template>

<style scoped>
.claim-avatar-picker {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
  margin: 0.5rem 0;
}
.claim-avatar-picker .eyebrow {
  flex: 1 0 100%;
  margin: 0;
}
.claim-award-main {
  display: flex;
  align-items: center;
  gap: 0.9rem;
  margin-top: 0.5rem;
}
.claim-award-main > div {
  min-width: 0;
}
.claim-award h1 {
  margin: 0;
  font-size: 1.45rem;
  line-height: 1.25;
  overflow-wrap: anywhere;
}
.claim-award-avatar {
  display: grid;
  place-items: center;
  flex: 0 0 4rem;
  width: 4rem;
  height: 4rem;
  border-radius: 0.75rem;
  background: var(--ui-surface-inset, #2a223b);
  object-fit: contain;
  font-size: 2rem;
}
.claim-award-total {
  margin: 0.4rem 0 0;
}
.claim-award-praise {
  margin: 0.85rem 0 0;
  color: var(--ui-muted, #c9c1d6);
  overflow-wrap: anywhere;
}
.claim-receipt {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.65rem;
  margin: 0;
  padding: 0;
  border: 0;
}
.claim-receipt .card-sub,
.claim-details p {
  margin: 0;
}
.claim-details {
  width: 100%;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 0.85rem;
  color: var(--ui-muted, #c9c1d6);
}
.claim-details > summary {
  display: list-item;
  width: fit-content;
  cursor: pointer;
}
.claim-chat-link {
  display: inline-block;
  margin-top: 0.6rem;
  color: var(--ui-accent, #ff70b5);
  font-size: 0.9rem;
  text-decoration: underline;
  text-underline-offset: 0.2em;
}
.claim-receipt-fallback {
  width: 100%;
  margin-top: 0.5rem;
  padding: 0.5rem;
  font-family: monospace;
  font-size: 0.8rem;
  border-radius: 6px;
}
.claim-receipt-json {
  margin: 0.5rem 0;
  padding: 0.6rem;
  background: var(--ui-surface-inset, #2a223b);
  border-radius: 0.4rem;
  white-space: pre-wrap;
  word-break: break-all;
  font: inherit;
  user-select: all;
}
.cake-link-assigned {
  margin: 0.75rem 0 0;
  font-size: 1rem;
}
.cake-link-override,
.cake-link-agent-buy {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin: 0.75rem 0;
}
.cake-link-override .eyebrow,
.cake-link-agent-buy .card-sub {
  flex: 1 0 100%;
  margin: 0;
  color: var(--fg);
}
.cake-link-rename {
  min-height: 0;
  background: none;
  border: 0;
  border-radius: 0;
  box-shadow: none;
  padding: 0 0.15rem;
  color: inherit;
  font: inherit;
  text-decoration: underline;
  cursor: pointer;
}
@media (max-width: 600px) {
  .cake-link-awarded .cake-link-actions {
    flex-direction: column;
  }
  .cake-link-awarded .cake-link-actions > button,
  .cake-link-override > button,
  .cake-link-agent-buy > button {
    flex: 1 1 100%;
    width: 100%;
  }
}
.cake-link-rename:hover:not(:disabled) {
  transform: none;
  box-shadow: none;
}
</style>
