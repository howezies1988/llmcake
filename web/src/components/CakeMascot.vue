<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'

const props = defineProps({
  activeTreatIds: {
    type: Array,
    default: () => [],
  },
  previewName: {
    type: String,
    default: '',
  },
  wishlistName: {
    type: String,
    default: '',
  },
  celebrateToken: {
    type: Number,
    default: 0,
  },
})

const hasTreat = computed(() => {
  const set = new Set(props.activeTreatIds)
  return (id) => set.has(id)
})

const QUIPS = [
  'Shipped clean, earned cream.',
  '0 loops detected. Candle stays gold.',
  'Tests green? Drop flour in the bowl!',
  'Verified work bakes the best slices.',
]

const poked = ref(false)
const quip = ref('')
const bursting = ref(false)
const reduceMotion = ref(false)
let quipIndex = 0
let pokeTimer = null
let burstTimer = null
let motionMedia = null

const mascotSrc = computed(() => {
  const base = import.meta.env.BASE_URL
  return reduceMotion.value ? `${base}cake-mascot-still.png` : `${base}cake-mascot.gif`
})

function syncReduceMotion() {
  reduceMotion.value = Boolean(motionMedia && motionMedia.matches)
}

function poke() {
  poked.value = true
  const saving = props.wishlistName ? ` Saving up for the ${props.wishlistName}!` : ''
  quip.value = QUIPS[quipIndex % QUIPS.length] + saving
  quipIndex += 1
  if (pokeTimer !== null) globalThis.clearTimeout(pokeTimer)
  pokeTimer = globalThis.setTimeout(() => {
    poked.value = false
    quip.value = ''
    pokeTimer = null
  }, 2600)
}

watch(
  () => props.celebrateToken,
  (next, prev) => {
    if (!next || next === prev) return
    bursting.value = false
    if (burstTimer !== null) globalThis.clearTimeout(burstTimer)
    // Restart the burst on the next frame so repeated celebrations replay it.
    globalThis.requestAnimationFrame(() => {
      bursting.value = true
    })
    burstTimer = globalThis.setTimeout(() => {
      bursting.value = false
      burstTimer = null
    }, 1300)
  },
)

onMounted(() => {
  motionMedia = globalThis.matchMedia('(prefers-reduced-motion: reduce)')
  syncReduceMotion()
  motionMedia.addEventListener('change', syncReduceMotion)
})

onBeforeUnmount(() => {
  if (pokeTimer !== null) globalThis.clearTimeout(pokeTimer)
  if (burstTimer !== null) globalThis.clearTimeout(burstTimer)
  if (motionMedia) motionMedia.removeEventListener('change', syncReduceMotion)
})
</script>

<template>
  <div
    :class="[
      'mascot-stage',
      'mascot-wrap',
      {
        'is-poked': poked,
        'has-shimmer': hasTreat('frosting-refill'),
      },
    ]"
    aria-label="Poke the cake mascot"
    role="button"
    tabindex="0"
    @click="poke"
    @keydown.enter.prevent="poke"
    @keydown.space.prevent="poke"
  >
    <div
      v-if="previewName"
      class="tryon-pill"
      data-testid="tryon-pill"
      role="status"
    >
      Try-On: {{ previewName }}
    </div>
    <div
      v-else-if="quip"
      class="mascot-bubble"
      role="status"
    >
      {{ quip }}
    </div>
    <div
      v-if="bursting"
      aria-hidden="true"
      class="sprinkle-burst"
    >
      <span
        v-for="n in 8"
        :key="n"
        :class="['sp', `sp-${n}`]"
      />
    </div>
    <img
      alt="Bouncing birthday cake mascot with frosting, a cherry, and a blue bow"
      class="mascot-img"
      draggable="false"
      height="394"
      :src="mascotSrc"
      width="443"
    >
    <div
      v-if="hasTreat('frosting-refill')"
      aria-hidden="true"
      class="treat-shimmer mascot-treat"
    >
      ✦ ✧ ✦
    </div>
    <div
      v-if="hasTreat('hobby-club')"
      aria-hidden="true"
      class="treat-notes mascot-treat"
    >
      ♪ ♫ ★
    </div>
    <div
      v-if="hasTreat('studio-tab')"
      class="studio-badge"
    >
      Cozy Studio · Paid Up
    </div>
  </div>
</template>
