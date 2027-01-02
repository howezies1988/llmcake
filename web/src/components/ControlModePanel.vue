<script setup>
import { computed } from 'vue'
import { decidedByLabel, MODE_AGENT_LED, MODE_ASK_BEFORE_BUYING, MODE_HUMAN_OVERRIDE } from '../domain/controlMode.js'

const props = defineProps({
  simple: {
    type: Boolean,
    default: false,
  },
  mode: {
    type: String,
    default: MODE_AGENT_LED,
  },
  purchases: {
    type: Array,
    default: () => [],
  },
  promptText: {
    type: String,
    default: '',
  },
  decisionPrompt: {
    type: String,
    default: '',
  },
  showPrompt: {
    type: Boolean,
    default: false,
  },
  busy: {
    type: Boolean,
    default: false,
  },
  highlightPurchaseId: {
    type: String,
    default: '',
  },
  lookLocked: {
    type: Boolean,
    default: false,
  },
  redecorateHint: {
    type: String,
    default: '',
  },
})

const emit = defineEmits(['set-mode', 'copy-prompt', 'hold', 'set-lock', 'redecorate'])

const agentLed = computed(() => props.mode !== MODE_HUMAN_OVERRIDE && props.mode !== MODE_ASK_BEFORE_BUYING)
const askBeforeBuying = computed(() => props.mode === MODE_ASK_BEFORE_BUYING)
const humanOverride = computed(() => props.mode === MODE_HUMAN_OVERRIDE)
const promptBody = computed(() => props.promptText || props.decisionPrompt)
</script>

<template>
  <section
    class="control-mode-panel"
    data-testid="control-mode-panel"
  >
    <div
      aria-label="Choose who decides"
      class="control-mode-toggle"
      data-testid="control-mode-toggle"
      role="group"
    >
      <button
        :aria-pressed="agentLed"
        :class="['arcade-btn', agentLed ? 'btn-primary' : 'btn-secondary']"
        data-testid="mode-agent-led"
        type="button"
        @click="emit('set-mode', MODE_AGENT_LED)"
      >
        Let my bot pick items
      </button>
      <button
        :aria-pressed="askBeforeBuying"
        :class="['arcade-btn', askBeforeBuying ? 'btn-primary' : 'btn-secondary']"
        data-testid="mode-ask-before-buying"
        type="button"
        @click="emit('set-mode', MODE_ASK_BEFORE_BUYING)"
      >
        Ask me before buying
      </button>
      <button
        :aria-pressed="humanOverride"
        :class="['arcade-btn', humanOverride ? 'btn-primary' : 'btn-secondary']"
        data-testid="mode-human-override"
        type="button"
        @click="emit('set-mode', MODE_HUMAN_OVERRIDE)"
      >
        I'll pick items myself
      </button>
    </div>
    <button
      class="arcade-btn btn-secondary control-lock-switch"
      data-testid="look-lock-toggle"
      type="button"
      role="switch"
      :aria-checked="lookLocked"
      :aria-pressed="lookLocked"
      @click="emit('set-lock', !lookLocked)"
    >
      <span>Keep my look as is</span>
      <span
        class="control-switch-track"
        aria-hidden="true"
      ><span /></span>
    </button>
    <p
      class="control-mode-copy"
      data-testid="control-mode-copy"
    >
      {{ agentLed
        ? 'Your bot buys store items it can afford right away with no extra tap.'
        : (askBeforeBuying
          ? 'Your bot picks items and sends a confirmation link for you to approve before slices are spent.'
          : 'You choose what to buy and what your bot wears.') }}
    </p>
    <details
      v-if="simple && agentLed"
      class="control-extra"
    >
      <summary>More options</summary>
    <div
      v-if="showPrompt && agentLed"
      class="control-simple-extra"
      data-testid="agent-decision-prompt"
    >
      <details class="control-prompt-details">
        <summary>Show message for your bot</summary>
        <p class="control-mode-prompt-text">
          {{ promptBody }}
        </p>
      </details>
      <div class="control-mode-prompt-actions">
        <button
          class="arcade-btn btn-secondary"
          data-testid="prompt-agent-decide"
          type="button"
          @click="emit('copy-prompt')"
        >
          Copy a message asking your bot to choose
        </button>
        <button
          class="arcade-btn btn-secondary"
          data-testid="agent-hold"
          type="button"
          @click="emit('hold')"
        >
          Save slices for later
        </button>
        <button
          v-if="redecorateHint && !lookLocked"
          class="arcade-btn btn-secondary"
          data-testid="record-redecorate"
          type="button"
          @click="emit('redecorate')"
        >
          Save decoration
        </button>
      </div>
      <p
        v-if="redecorateHint"
        class="control-mode-prompt-text"
        data-testid="redecorate-hint"
      >
        Time for a new look? You can rearrange your saved items.
      </p>
    </div>
    </details>
    <div
      v-if="!simple && showPrompt && agentLed"
      class="arcade-card control-mode-prompt"
      data-testid="agent-decision-prompt"
    >
      <details class="control-prompt-details">
        <summary>Show message for your bot</summary>
        <p class="control-mode-prompt-text">
          {{ promptBody }}
        </p>
      </details>
      <div class="control-mode-prompt-actions">
        <button
          class="arcade-btn btn-secondary"
          data-testid="prompt-agent-decide"
          type="button"
          @click="emit('copy-prompt')"
        >
          Copy a message asking your bot to choose
        </button>
        <button
          class="arcade-btn btn-secondary"
          data-testid="agent-hold"
          type="button"
          @click="emit('hold')"
        >
          Save slices for later
        </button>
        <button
          v-if="redecorateHint && !lookLocked"
          class="arcade-btn btn-secondary"
          data-testid="record-redecorate"
          type="button"
          @click="emit('redecorate')"
        >
          Save decoration
        </button>
      </div>
      <p
        v-if="redecorateHint"
        class="control-mode-prompt-text"
        data-testid="redecorate-hint"
      >
        Time for a new look? You can rearrange your saved items.
      </p>
    </div>
    <details
      v-if="simple && purchases.length"
      class="control-extra"
    >
      <summary>Purchase history ({{ purchases.length }})</summary>
    <ol
      v-if="purchases.length"
      class="purchase-ledger"
      data-testid="purchase-ledger"
    >
      <li
        v-for="row in purchases"
        :key="row.id || row.itemId || row.item_id"
        :data-decided-by="row.decidedBy || row.decided_by || 'human'"
        :class="{ 'is-fresh': highlightPurchaseId && (row.itemId || row.item_id) === highlightPurchaseId }"
        data-testid="purchase-ledger-row"
      >
        <span class="mono">{{ row.summary || row.itemId || row.item_id }}</span>
        · {{ row.kind === 'redecorate' ? 'decoration · 0 slices' : (row.cost + ' ' + (row.cost === 1 ? 'slice' : 'slices')) }}
        · <strong data-testid="purchase-decided-by">{{ decidedByLabel(row.decidedBy || row.decided_by) }}</strong>
      </li>
    </ol>
    </details>
    <template v-if="!simple">
    <ol
      v-if="purchases.length"
      class="purchase-ledger"
      data-testid="purchase-ledger"
    >
      <li
        v-for="row in purchases"
        :key="row.id || row.itemId || row.item_id"
        :data-decided-by="row.decidedBy || row.decided_by || 'human'"
        :class="{ 'is-fresh': highlightPurchaseId && (row.itemId || row.item_id) === highlightPurchaseId }"
        data-testid="purchase-ledger-row"
      >
        <span class="mono">{{ row.summary || row.itemId || row.item_id }}</span>
        · {{ row.kind === 'redecorate' ? 'decoration · 0 slices' : (row.cost + ' ' + (row.cost === 1 ? 'slice' : 'slices')) }}
        · <strong data-testid="purchase-decided-by">{{ decidedByLabel(row.decidedBy || row.decided_by) }}</strong>
      </li>
    </ol>
    <p
      v-else
      class="purchase-ledger-empty"
      data-testid="purchase-ledger-empty"
    >
      No purchases yet.
    </p>
    </template>
  </section>
</template>

<style scoped>
.control-mode-panel {
  display: grid;
  gap: 0.75rem;
  margin: 0 0 1rem;
}
.control-mode-toggle {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}
.control-mode-copy,
.control-mode-prompt-text,
.purchase-ledger-empty {
  margin: 0;
  color: var(--fg);
}
.control-mode-prompt {
  display: grid;
  gap: 0.5rem;
  padding: 0.75rem;
  border: 0.125rem solid var(--ui-border);
  border-radius: 0.9rem;
  background: var(--surface);
  color: var(--fg);
  box-shadow: var(--ui-card-shadow);
}
.control-mode-prompt-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}
.purchase-ledger {
  margin: 0;
  padding-left: 1.25rem;
  color: var(--fg);
}
.purchase-ledger .is-fresh {
  outline: 2px solid var(--ui-border);
  background: rgba(255, 93, 152, 0.18);
}
.purchase-ledger strong {
  color: var(--accent-gold);
}
.control-lock-switch {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  text-align: left;
}
.control-switch-track {
  display: inline-flex;
  align-items: center;
  flex: 0 0 2.5rem;
  width: 2.5rem;
  height: 1.35rem;
  padding: 0.15rem;
  box-sizing: border-box;
  border-radius: 999px;
  background: #554c68;
}
.control-switch-track > span {
  width: 1rem;
  height: 1rem;
  border-radius: 50%;
  background: #f6ebd4;
}
.control-lock-switch[aria-checked="true"] .control-switch-track {
  justify-content: flex-end;
  background: var(--ui-accent, #ff70b5);
}
.control-lock-switch[aria-checked="true"] .control-switch-track > span {
  background: #101a33;
}
.control-extra > summary,
.control-prompt-details > summary {
  cursor: pointer;
  color: var(--ui-muted, #c9c1d6);
  font-size: 0.9rem;
}
.control-simple-extra {
  display: grid;
  gap: 0.5rem;
  margin-top: 0.65rem;
}
.control-extra > ol {
  margin-top: 0.65rem;
}
.control-prompt-details[open] > summary {
  margin-bottom: 0.5rem;
}
</style>
