<script setup>
import { computed } from 'vue'
import BrandLogo from './BrandLogo.vue'
import { decodePurchasePayload } from '../adapters/purchaseLinks.js'
import { decidedByLabel } from '../domain/controlMode.js'

const props = defineProps({
  paramD: {
    type: String,
    default: '',
  },
})

const emit = defineEmits(['open-bench'])
const decoded = computed(() => decodePurchasePayload(props.paramD))
const payload = computed(() => decoded.value.payload)
</script>

<template>
  <main
    class="cake-link-page"
    data-testid="purchase-receipt"
  >
    <div class="cake-link-shell">
      <div class="cake-link-nav">
        <BrandLogo />
        <button
          class="top-nav-btn"
          type="button"
          @click="emit('open-bench', payload && payload.bot_id)"
        >
          ← Bakery Bench
        </button>
      </div>
      <section
        v-if="decoded.ok && payload"
        class="arcade-card cake-link-card"
        data-testid="purchase-receipt-card"
      >
        <p class="eyebrow">
          🛍️ Purchase recorded
        </p>
        <h1 data-testid="purchase-receipt-item">
          {{ payload.item_name || payload.item_id }}
        </h1>
        <p
          class="card-sub"
          data-testid="purchase-receipt-summary"
        >
          {{ payload.bot_name || payload.bot_id }} spent {{ payload.cost }} {{ payload.cost === 1 ? 'slice' : 'slices' }}.
          {{ payload.balance }} {{ payload.balance === 1 ? 'slice' : 'slices' }} left.
          {{ decidedByLabel(payload.decided_by) }}.
        </p>
        <button
          class="arcade-btn btn-primary"
          type="button"
          @click="emit('open-bench', payload.bot_id)"
        >
          View wallet ledger
        </button>
      </section>
      <section
        v-else
        class="arcade-card cake-link-card"
        data-testid="purchase-receipt-bad"
      >
        <h1>Purchase link unreadable</h1>
        <p class="card-sub">
          {{ decoded.error }}
        </p>
      </section>
    </div>
  </main>
</template>
