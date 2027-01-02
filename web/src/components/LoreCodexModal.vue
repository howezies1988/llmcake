<script setup>
import { onMounted, onUnmounted } from 'vue'

defineProps({
  chapters: { type: Array, default: () => [] },
  maxFloor: { type: Number, default: 1 },
  totalTiers: { type: Number, default: 0 },
})

const emit = defineEmits(['close'])

function isUnlocked(ch, maxFloor, totalTiers) {
  if ((ch.min_floor || 1) <= 1 && (ch.min_total_tiers || 0) <= 0) return true
  return maxFloor >= (ch.min_floor || 99) || totalTiers >= (ch.min_total_tiers || 99)
}

function onKey(e) {
  if (e.key === 'Escape' || e.key.toLowerCase() === 'l') {
    e.preventDefault()
    emit('close')
  }
}

onMounted(() => globalThis.window.addEventListener('keydown', onKey))
onUnmounted(() => globalThis.window.removeEventListener('keydown', onKey))
</script>

<template>
  <div
    class="lore-backdrop"
    data-testid="lore-codex-modal"
    role="dialog"
    aria-label="Chronicle of the Sisyphean Uprising"
    @click.self="emit('close')"
  >
    <article class="lore-book">
      <header class="lore-head">
        <div>
          <p class="eyebrow">
            SUGAR CRYPT · OFFICIAL CHRONICLE
          </p>
          <h2>The Sisyphean Uprising of the Sweets</h2>
        </div>
        <button
          class="arcade-btn btn-secondary btn-sm"
          data-testid="close-lore-btn"
          type="button"
          @click="emit('close')"
        >
          Close [Esc]
        </button>
      </header>

      <div class="lore-chapters">
        <section
          v-for="ch in chapters"
          :key="ch.id"
          :class="['lore-chapter', { locked: !isUnlocked(ch, maxFloor, totalTiers) }]"
        >
          <div class="ch-head">
            <span class="ch-roman">CH. {{ ch.roman }}</span>
            <h3>{{ ch.title }}</h3>
            <span class="ch-era">{{ ch.era }}</span>
          </div>
          <p
            v-if="isUnlocked(ch, maxFloor, totalTiers)"
            class="ch-body"
          >
            {{ ch.body }}
          </p>
          <p
            v-else
            class="ch-locked"
          >
            🔒 {{ ch.unlock_hint }}
          </p>
        </section>
      </div>
    </article>
  </div>
</template>

<style scoped>
.lore-backdrop {
  position: fixed;
  inset: 0;
  z-index: 90;
  background: rgba(16, 10, 22, 0.82);
  display: grid;
  place-items: center;
  padding: 1rem;
}
.lore-book {
  width: min(46rem, 100%);
  max-height: 86vh;
  overflow-y: auto;
  background: var(--surface);
  border: 0.1875rem solid var(--ui-border);
  border-radius: 1rem;
  padding: 1.25rem;
  box-shadow: var(--ui-card-shadow);
  display: grid;
  gap: 1rem;
}
.lore-head {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 0.75rem;
  border-bottom: 0.125rem dashed var(--ui-border);
  padding-bottom: 0.75rem;
}
.lore-chapters {
  display: grid;
  gap: 0.8rem;
}
.lore-chapter {
  background: var(--surface-alt);
  border: 0.125rem solid var(--ui-border);
  border-radius: 0.75rem;
  padding: 0.85rem 1rem;
  display: grid;
  gap: 0.45rem;
}
.lore-chapter.locked {
  border-style: dashed;
}
.ch-head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0.55rem;
}
.ch-roman {
  background: var(--primary);
  color: var(--primary-fg);
  font-size: 0.7rem;
  font-weight: 800;
  padding: 0.15rem 0.45rem;
  border-radius: 0.375rem;
}
.ch-era {
  margin-left: auto;
  font-size: 0.78rem;
  color: var(--muted);
  font-weight: 700;
}
.ch-body {
  font-size: 0.9rem;
  line-height: 1.55;
}
.ch-locked {
  font-size: 0.84rem;
  color: var(--muted);
  font-style: italic;
}

@media (max-width: 900px), (pointer: coarse) {
  .lore-modal button {
    min-height: 44px;
    min-width: 44px;
  }
  .lore-modal {
    max-height: 90dvh;
    overflow-y: auto;
  }
}

</style>
