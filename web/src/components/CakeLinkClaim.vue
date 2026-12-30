<script setup>
import { isStaticMode } from '../adapters/mode.js'
import { cakeSvgUrl } from '../adapters/cakeLinks.js'
import { shareSliceCard } from '../utils/shareCard.js'
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { claimFromCakeLink, loadLedger, staticGetAvatarOptions, staticGetBalance } from '../adapters/staticStore.js'
import { autoPublishClaimIfEnabled, REGISTRY_CHANGED_EVENT } from '../adapters/registry.js'
import BrandLogo from './BrandLogo.vue'
import RegistryPublishControl from './RegistryPublishControl.vue'
import { sentenceForReason } from '../domain/reasons.js'
import { autoNamedBot, familyLabel } from '../adapters/botIdentity.js'

const props = defineProps({
  paramD: {
    type: String,
    default: '',
  },
})

const emit = defineEmits(['open-bench', 'open-setup', 'open-bot', 'claimed', 'import-sync'])
const publishing = ref(false)
const botAvatarConfig = ref({})
const localClaims = ref([])

const state = ref('loading')
const claim = ref(null)
const payload = ref(null)
const reason = ref('')
const message = ref('')
const botBalance = ref(null)
const revisited = ref(false)
const assignedBot = ref(null)

// When a shared default id (grok-bot, ...) or an unnamed bot was credited to this
// browser's own cake-named bot, say so and offer a rename.
function refreshAssignedBot(c) {
  const bot = c ? autoNamedBot(c.bot_id) : null
  assignedBot.value = bot ? { name: bot.bot_name, family: familyLabel(bot.kind) } : null
}

async function showCreditedBot(c) {
  botBalance.value = await staticGetBalance(c.bot_id)
  localClaims.value = loadLedger().claims || []
  try {
    const av = await staticGetAvatarOptions(c.bot_id)
    botAvatarConfig.value = (av && av.avatar) || {}
  } catch {
    botAvatarConfig.value = {}
  }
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
  claim.value = null
  payload.value = null
  reason.value = ''
  message.value = ''
  botBalance.value = null
  revisited.value = false
  assignedBot.value = null

  try {
    const res = await claimFromCakeLink(props.paramD)
    payload.value = res.payload || null
    if (res.awarded && res.claim) {
      claim.value = res.claim
      state.value = 'awarded'
      botBalance.value = await staticGetBalance(res.claim.bot_id)
      localClaims.value = loadLedger().claims || []
      try {
        const av = await staticGetAvatarOptions(res.claim.bot_id)
        botAvatarConfig.value = (av && av.avatar) || {}
      } catch {
        botAvatarConfig.value = {}
      }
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
  if (!event || !event.key || event.key === 'llmcake.publicLedger.v1') onRegistryChanged()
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
    class="cake-link-page"
    data-testid="cake-link-claim"
  >
    <div class="cake-link-shell">
      <div class="cake-link-nav">
        <BrandLogo />
        <button
          class="top-nav-btn"
          type="button"
          @click="emit('open-bench')"
        >
          ← Bakery Bench
        </button>
        <button
          class="top-nav-btn"
          type="button"
          @click="emit('open-setup')"
        >
          Cake Link Setup
        </button>
      </div>

      <section
        v-if="state === 'loading'"
        aria-live="polite"
        class="arcade-card cake-link-card"
        data-testid="cake-link-loading"
      >
        <p class="eyebrow">
          WebAssembly Praise Matcher
        </p>
        <h1>Warming the oven…</h1>
        <p class="card-sub">
          Checking your compliment locally in your browser.
        </p>
      </section>

      <section
        v-else-if="state === 'awarded' && claim"
        aria-live="polite"
        class="arcade-card cake-link-card cake-link-awarded"
        data-testid="cake-link-awarded"
      >
        <p class="eyebrow cake-link-eyebrow-good">
          🍰 Slice Awarded · Stored Locally
        </p>
        <h1 data-testid="cake-link-cake-name">
          {{ claim.cake_name }}
        </h1>
        <p class="cake-link-size">
          {{ claim.size_label || claim.size }}
          <span v-if="claim.origin"> · {{ claim.origin }}</span>
        </p>
        <p
          v-if="claim.description"
          class="card-sub"
        >
          {{ claim.description }}
        </p>

        <dl class="cake-link-meta">
          <div>
            <dt>Credited to</dt>
            <dd data-testid="cake-link-bot">
              <strong>{{ claim.bot_name }}</strong>
              <span class="mono"> ({{ claim.bot_id }})</span>
            </dd>
          </div>
          <div>
            <dt>Praise</dt>
            <dd data-testid="cake-link-praise">
              “{{ payload ? payload.praise : claim.feedback }}”
            </dd>
          </div>
          <div v-if="botBalance">
            <dt>{{ claim.bot_name }}’s wallet</dt>
            <dd data-testid="cake-link-wallet">
              {{ botBalance.balance }} {{ botBalance.balance === 1 ? 'slice' : 'slices' }}
              · {{ botBalance.full_cakes }} {{ botBalance.full_cakes === 1 ? 'Full Cake' : 'Full Cakes' }}
              · Rank {{ botBalance.baker_rank }} ({{ botBalance.baker_rank_title }})
            </dd>
          </div>
          <div>
            <dt>Receipt</dt>
            <dd class="mono">
              #{{ claim.seq }} · {{ claim.id.slice(0, 12) }}
            </dd>
          </div>
        </dl>

        <p
          v-if="assignedBot"
          class="cake-link-assigned"
          data-testid="cake-link-assigned-name"
        >
          Your {{ assignedBot.family }} is now <strong>{{ assignedBot.name }}</strong> 🍰
          <button
            class="cake-link-rename"
            data-testid="cake-link-rename"
            type="button"
            @click="emit('open-setup')"
          >
            (rename)
          </button>
        </p>

        <div class="cake-link-actions">
          <button
            class="arcade-btn btn-primary"
            data-testid="cake-link-open-bench"
            type="button"
            @click="emit('open-bench', claim.bot_id)"
          >
            View in Bakery Bench
          </button>
          <button
            class="arcade-btn"
            data-testid="cake-link-share-btn"
            type="button"
            :disabled="sharing"
            @click="onShare"
          >
            {{ shareMsg || (sharing ? 'Rendering PNG…' : 'Share Slice Card (PNG)') }}
          </button>
          <button
            class="arcade-btn btn-muted"
            type="button"
            @click="emit('open-setup')"
          >
            Add Cake Links to another AI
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

      <section
        v-else
        aria-live="polite"
        class="arcade-card cake-link-card cake-link-refused"
        data-testid="cake-link-refused"
      >
        <p class="eyebrow cake-link-eyebrow-bad">
          No Slice Awarded
        </p>
        <h1 v-if="reason === 'already-claimed'">
          Already Claimed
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
          >{{ reason }}</span>
        </p>
        <div class="cake-link-actions">
          <button
            class="arcade-btn btn-primary"
            type="button"
            @click="emit('open-bench')"
          >
            Open Bakery Bench
          </button>
          <button
            class="arcade-btn btn-muted"
            type="button"
            @click="emit('open-setup')"
          >
            Cake Link Setup
          </button>
        </div>
      </section>
    </div>
  </main>
</template>

<style scoped>
.cake-link-assigned {
  margin: 0.75rem 0 0;
  font-size: 1rem;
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
  .cake-link-awarded .cake-link-actions > button {
    width: 100%;
  }
}
.cake-link-rename:hover:not(:disabled) {
  transform: none;
  box-shadow: none;
}
</style>
