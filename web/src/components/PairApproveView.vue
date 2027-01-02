<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import AppHeader from './AppHeader.vue'
import { isStaticMode } from '../adapters/mode.js'
import { cakeApiBase } from '../adapters/cakeApi.js'
import { getOrCreateOwnerKey } from '../adapters/registry.js'

const props = defineProps({
  initialCode: {
    type: String,
    default: '',
  },
})

const emit = defineEmits(['open-bench'])

const codeInput = ref('')
const loading = ref(false)
const acting = ref(false)
const error = ref('')
const pairing = ref(null)
const resultState = ref('')


function friendlyPairError(body, approving) {
  const reason = body && body.reason
  if (reason === 'bot-already-owned') {
    return 'This bot belongs to another bakery key. Open this link in the browser that owns it, or import your owner key, then try again.'
  }
  if (reason === 'owner-key-required') {
    return "Approving a new bot needs this browser's bakery owner key. Reload the pairing page and try again."
  }
  if (reason === 'pairing-expired' || reason === 'expired') {
    return 'This pairing code expired. Ask your bot to start a fresh pairing.'
  }
  if (reason === 'pairing-not-found') {
    return 'Pairing code not found. Check the short code and try again.'
  }
  if (reason === 'pairing-denied' || reason === 'denied') {
    return 'This pairing was denied.'
  }
  if (reason === 'pairing-approved' || reason === 'pairing-delivered') {
    return 'This pairing code was already used. Ask your bot to start a fresh pairing.'
  }
  if (reason === 'ip-rate-limited') {
    return 'Too many pairing requests from this network. Wait a minute and try again.'
  }
  if (body && body.error) return body.error
  return approving ? 'Could not complete pairing approval.' : 'Pairing code not found or expired. Ask your bot to start a fresh pairing.'
}

const normalizedCode = computed(() => {
  const s = String(codeInput.value || '').trim().toUpperCase()
  return s.length === 4 ? 'CAKE-' + s : s
})

function pairBase() {
  if (isStaticMode) {
    return cakeApiBase().replace(/\/+$/, '') + '/api/pair'
  }
  return '/v1/pair'
}

async function lookupCode() {
  const code = normalizedCode.value
  error.value = ''
  resultState.value = ''
  if (!code) {
    pairing.value = null
    return
  }
  loading.value = true
  try {
    const res = await globalThis.fetch(pairBase() + '/status?user_code=' + encodeURIComponent(code), {
      headers: { Accept: 'application/json' },
    })
    const body = await res.json().catch(() => null)
    if (!res.ok || !body || !body.ok) {
      pairing.value = null
      error.value = friendlyPairError(body, false) || 'Pairing code not found or expired. Ask your bot to start a fresh pairing.'
      return
    }
    pairing.value = body
  } catch {
    pairing.value = null
    error.value = 'Could not reach the bakery server to look up this pairing code.'
  } finally {
    loading.value = false
  }
}

async function submitDecision(approve) {
  if (!pairing.value || acting.value) return
  acting.value = true
  error.value = ''
  try {
    const headers = {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    }
    if (isStaticMode && pairing.value.bot_id) {
      headers['X-Owner-Key'] = getOrCreateOwnerKey(pairing.value.bot_id)
    }
    const res = await globalThis.fetch(pairBase() + '/approve', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        user_code: pairing.value.user_code,
        approve,
      }),
    })
    const body = await res.json().catch(() => null)
    if (!res.ok || !body || !body.ok) {
      error.value = friendlyPairError(body, approve)
      return
    }
    pairing.value = { ...pairing.value, status: body.status }
    resultState.value = approve ? 'approved' : 'denied'
  } catch {
    error.value = 'Could not reach the bakery server.'
  } finally {
    acting.value = false
  }
}

onMounted(() => {
  if (props.initialCode) {
    codeInput.value = props.initialCode
    lookupCode()
  }
})

watch(() => props.initialCode, (next) => {
  if (next && next !== codeInput.value) {
    codeInput.value = next
    lookupCode()
  }
})
</script>

<template>
  <main class="onboarding-page pair-page">
    <div class="cake-link-shell">
      <AppHeader />
      <section
        class="pair-card"
        data-testid="pair-card"
      >
        <p class="pair-kicker">
          {{ isStaticMode ? 'PUBLIC BAKERY · ONE-CLICK PAIRING' : 'LOCAL BAKERY · ONE-CLICK PAIRING' }}
        </p>
        <h1 class="pair-title">
          Connect your AI bot
        </h1>
        <p class="pair-copy">
          Approve a bot with a short code instead of pasting secrets. Scoped tokens can claim slices only when you give genuine praise, and can be revoked anytime.
        </p>

        <form
          class="pair-lookup"
          @submit.prevent="lookupCode"
        >
          <label
            for="pair-code-input"
            class="pair-label"
          >Short pairing code</label>
          <div class="pair-input-row">
            <input
              id="pair-code-input"
              v-model="codeInput"
              class="pair-input mono"
              data-testid="pair-code-input"
              placeholder="CAKE-4829"
              autocomplete="off"
              spellcheck="false"
            >
            <button
              type="submit"
              class="pair-btn pair-btn-secondary"
              :disabled="loading || !normalizedCode"
            >
              {{ loading ? 'Checking...' : 'Check code' }}
            </button>
          </div>
        </form>

        <p
          v-if="error"
          class="notice notice-bad"
          role="alert"
          data-testid="pair-error"
        >
          {{ error }}
        </p>

        <div
          v-if="pairing"
          class="pair-details"
          data-testid="pair-details"
        >
          <div class="pair-row">
            <span class="pair-key">Bot</span>
            <strong
              class="pair-val"
              data-testid="pair-bot-name"
            >{{ pairing.bot_name }}</strong>
          </div>
          <div class="pair-row">
            <span class="pair-key">Bot ID</span>
            <code
              class="pair-val mono"
              data-testid="pair-bot-id"
            >{{ pairing.bot_id }}</code>
          </div>
          <div
            v-if="pairing.harness"
            class="pair-row"
          >
            <span class="pair-key">Harness</span>
            <span class="pair-val">{{ pairing.harness }}</span>
          </div>
          <div class="pair-row">
            <span class="pair-key">Code</span>
            <code
              class="pair-val mono"
              data-testid="pair-user-code"
            >{{ pairing.user_code }}</code>
          </div>
          <div class="pair-row">
            <span class="pair-key">Status</span>
            <span
              class="pair-status"
              :class="'is-' + pairing.status"
              data-testid="pair-status"
            >{{ pairing.status }}</span>
          </div>

          <ul class="pair-scope">
            <li>Can claim a slice only when you give genuine praise, thanks, or celebration.</li>
            <li>Server-side praise checks stay active — sarcasm and busywork earn no cake.</li>
            <li>Token is delivered once directly to the bot and can be revoked anytime.</li>
          </ul>

          <div
            v-if="pairing.status === 'pending'"
            class="pair-actions"
          >
            <button
              type="button"
              class="pair-btn pair-btn-primary"
              data-testid="pair-approve-btn"
              :disabled="acting"
              @click="submitDecision(true)"
            >
              {{ acting ? 'Approving...' : 'Approve bot' }}
            </button>
            <button
              type="button"
              class="pair-btn pair-btn-danger"
              data-testid="pair-deny-btn"
              :disabled="acting"
              @click="submitDecision(false)"
            >
              Deny
            </button>
          </div>

          <div
            v-else-if="resultState === 'approved' || pairing.status === 'approved' || pairing.status === 'delivered'"
            class="pair-outcome is-approved"
            data-testid="pair-approved-banner"
          >
            <strong>Bot paired!</strong> You can return to your terminal or chat — your bot now has its scoped token.
          </div>

          <div
            v-else-if="resultState === 'denied' || pairing.status === 'denied'"
            class="pair-outcome is-denied"
            data-testid="pair-denied-banner"
          >
            <strong>Pairing denied.</strong> No token was issued.
          </div>

          <div
            v-else-if="pairing.status === 'expired'"
            class="pair-outcome is-expired"
          >
            <strong>Code expired.</strong> Ask your bot to start a new pairing.
          </div>
        </div>

        <div class="pair-footer">
          <button
            type="button"
            class="pair-btn pair-btn-secondary"
            @click="emit('open-bench', pairing?.bot_id || '')"
          >
            Open Bakery
          </button>
        </div>
      </section>
    </div>
  </main>
</template>

<style scoped>
.pair-card {
  max-width: 560px;
  margin: 24px auto 48px;
  padding: 28px;
  border-radius: 16px;
  border: 2px solid rgba(56, 232, 255, 0.35);
  background: rgba(16, 10, 30, 0.92);
  box-shadow: 0 18px 48px rgba(0, 0, 0, 0.45);
}
.pair-kicker {
  margin: 0 0 8px;
  font-size: 0.78rem;
  letter-spacing: 0.12em;
  color: #38e8ff;
  font-weight: 700;
}
.pair-title {
  margin: 0 0 10px;
  font-size: 1.7rem;
  color: #fff;
}
.pair-copy {
  margin: 0 0 20px;
  color: rgba(235, 230, 255, 0.85);
  line-height: 1.5;
}
.pair-lookup {
  margin-bottom: 18px;
}
.pair-label {
  display: block;
  margin-bottom: 6px;
  font-size: 0.85rem;
  color: rgba(235, 230, 255, 0.8);
}
.pair-input-row {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
}
.pair-input {
  flex: 1 1 180px;
  padding: 10px 14px;
  border-radius: 10px;
  border: 1px solid rgba(255, 255, 255, 0.2);
  background: rgba(8, 4, 18, 0.85);
  color: #fff;
  font-size: 1.05rem;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}
.pair-details {
  margin-top: 18px;
  padding: 18px;
  border-radius: 12px;
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: rgba(255, 255, 255, 0.04);
}
.pair-row {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  padding: 6px 0;
  border-bottom: 1px solid rgba(255, 255, 255, 0.07);
}
.pair-row:last-of-type {
  border-bottom: none;
}
.pair-key {
  color: rgba(215, 205, 245, 0.72);
  font-size: 0.9rem;
}
.pair-val {
  color: #fff;
  word-break: break-all;
}
.pair-status {
  padding: 2px 10px;
  border-radius: 999px;
  font-size: 0.8rem;
  font-weight: 700;
  text-transform: uppercase;
}
.pair-status.is-pending { background: rgba(255, 211, 78, 0.2); color: #ffd34e; }
.pair-status.is-approved, .pair-status.is-delivered { background: rgba(74, 222, 128, 0.2); color: #4ade80; }
.pair-status.is-denied, .pair-status.is-expired { background: rgba(248, 113, 113, 0.2); color: #f87171; }
.pair-scope {
  margin: 14px 0;
  padding-left: 18px;
  color: rgba(235, 230, 255, 0.85);
  font-size: 0.9rem;
  line-height: 1.5;
}
.pair-actions {
  display: flex;
  gap: 12px;
  margin-top: 16px;
  flex-wrap: wrap;
}
.pair-btn {
  padding: 10px 18px;
  border-radius: 10px;
  border: 1px solid transparent;
  font-weight: 700;
  cursor: pointer;
}
.pair-btn:disabled { opacity: 0.6; cursor: not-allowed; }
.pair-btn-primary {
  background: #ff5ca8;
  color: #14081e;
}
.pair-btn-danger {
  background: transparent;
  border-color: rgba(248, 113, 113, 0.6);
  color: #fca5a5;
}
.pair-btn-secondary {
  background: transparent;
  border-color: rgba(56, 232, 255, 0.5);
  color: #a5f3fc;
}
.pair-outcome {
  margin-top: 14px;
  padding: 12px 14px;
  border-radius: 10px;
  font-size: 0.95rem;
}
.pair-outcome.is-approved { background: rgba(74, 222, 128, 0.14); border: 1px solid rgba(74, 222, 128, 0.45); color: #bbf7d0; }
.pair-outcome.is-denied, .pair-outcome.is-expired { background: rgba(248, 113, 113, 0.14); border: 1px solid rgba(248, 113, 113, 0.45); color: #fecaca; }
.pair-footer {
  margin-top: 20px;
  display: flex;
  justify-content: flex-end;
}
</style>
