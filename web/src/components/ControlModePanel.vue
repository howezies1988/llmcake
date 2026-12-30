<script setup>
import { computed } from 'vue'
import { decidedByLabel, MODE_AGENT_LED, MODE_HUMAN_OVERRIDE } from '../domain/controlMode.js'

const props = defineProps({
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

const agentLed = computed(() => props.mode !== MODE_HUMAN_OVERRIDE)
const promptBody = computed(() => props.promptText || props.decisionPrompt)
</script>

<template>
  <section
    class="control-mode-panel"
    data-testid="control-mode-panel"
  >
    <div
      aria-label="LLM Avatar control mode"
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
        Agent-Led
      </button>
      <button
        :aria-pressed="!agentLed"
        :class="['arcade-btn', !agentLed ? 'btn-primary' : 'btn-secondary']"
        data-testid="mode-human-override"
        type="button"
        @click="emit('set-mode', MODE_HUMAN_OVERRIDE)"
      >
        Human Override
      </button>
    </div>
    <button
      class="arcade-btn btn-secondary"
      data-testid="look-lock-toggle"
      type="button"
      :aria-pressed="lookLocked"
      @click="emit('set-lock', !lookLocked)"
    >
      {{ lookLocked ? 'Unlock my room/look' : 'Lock my room/look' }}
    </button>
    <p
      class="control-mode-copy"
      data-testid="control-mode-copy"
    >
      {{ agentLed
        ? 'Agent-Led: this LLM Avatar owns its slices and decides whether to hold or spend.'
        : 'Human Override: you approve, redirect, or spend this LLM Avatar’s slices.' }}
    </p>
    <div
      v-if="showPrompt && agentLed"
      class="arcade-card control-mode-prompt"
      data-testid="agent-decision-prompt"
    >
      <p class="control-mode-prompt-text">
        {{ promptBody }}
      </p>
      <div class="control-mode-prompt-actions">
        <button
          class="arcade-btn btn-primary"
          data-testid="prompt-agent-decide"
          type="button"
          @click="emit('copy-prompt')"
        >
          Prompt Agent to Decide
        </button>
        <button
          class="arcade-btn btn-secondary"
          data-testid="agent-hold"
          type="button"
          @click="emit('hold')"
        >
          Hold slices
        </button>
        <button
          v-if="redecorateHint && !lookLocked"
          class="arcade-btn btn-secondary"
          data-testid="record-redecorate"
          type="button"
          @click="emit('redecorate')"
        >
          Record redecorate
        </button>
      </div>
      <p
        v-if="redecorateHint"
        class="control-mode-prompt-text"
        data-testid="redecorate-hint"
      >
        {{ redecorateHint }}
      </p>
    </div>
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
        · {{ row.kind === 'redecorate' ? 'redecorate · 0 slices' : (row.cost + ' ' + (row.cost === 1 ? 'slice' : 'slices')) }}
        · <strong data-testid="purchase-decided-by">{{ decidedByLabel(row.decidedBy || row.decided_by) }}</strong>
      </li>
    </ol>
    <p
      v-else
      class="purchase-ledger-empty"
      data-testid="purchase-ledger-empty"
    >
      No wardrobe spends yet.
    </p>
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
  border: 0.125rem solid var(--border);
  border-radius: 0.9rem;
  background: var(--surface);
  color: var(--fg);
  box-shadow: 0.1875rem 0.1875rem 0 var(--shadow);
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
  outline: 2px solid var(--primary);
  background: rgba(255, 93, 152, 0.18);
}
.purchase-ledger strong {
  color: var(--accent-gold);
}
</style>
