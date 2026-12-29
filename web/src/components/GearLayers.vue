<script setup>
import { computed } from 'vue'
import { gearGlyphs, gearOverlays, overlayStyle } from '../assets/gear/catalog.js'

const props = defineProps({
  equippedIds: {
    type: Array,
    default: () => [],
  },
  treatIds: {
    type: Array,
    default: () => [],
  },
  clip: {
    type: String,
    default: 'idle',
  },
  offsets: {
    type: Object,
    default: null,
  },
  fit: {
    type: Object,
    default: null,
  },
  baseline: {
    type: Object,
    default: null,
  },
  skipIds: {
    type: Array,
    default: () => [],
  },
  setAura: {
    type: String,
    default: '',
  },
  setFx: {
    type: String,
    default: '',
  },
  setShape: {
    type: String,
    default: '',
  },
  roomVibe: {
    type: Boolean,
    default: false,
  },
})

const worn = computed(() =>
  props.equippedIds
    .map((id) => ({
      id,
      meta: gearOverlays[id],
      style: overlayStyle(id, props.offsets, props.fit, props.baseline),
      cells: gearGlyphs[id] || [],
    }))
    .filter((row) => row.meta && row.style && !props.skipIds.includes(row.id)),
)

const wornBack = computed(() => worn.value.filter((row) => row.id === 'cape'))
const wornFront = computed(() => worn.value.filter((row) => row.id !== 'cape'))

const showFx = computed(() => props.clip === 'celebrate' || props.clip === 'victory' || props.treatIds.length > 0)
</script>

<template>
  <div
    v-if="setAura"
    class="gear-layer set-layer-aura"
    :data-aura="setAura"
    aria-hidden="true"
  >
    <div
      class="set-aura"
      :class="`set-aura-${setAura}`"
      :data-aura="setAura"
      :data-shape="setShape || 'ring'"
    />
  </div>
  <div
    class="gear-layer gear-layer-aura"
    aria-hidden="true"
  >
    <div
      v-if="treatIds.length"
      class="gear-aura"
      :class="{ shimmer: treatIds.includes('frosting-refill'), notes: treatIds.includes('hobby-club') }"
    />
  </div>
  <div
    class="gear-layer gear-layer-back"
    aria-hidden="true"
  >
    <svg
      v-for="row in wornBack"
      :key="row.id"
      class="gear-item"
      :data-sku="row.id"
      :data-slot="row.meta.slot"
      :style="row.style"
      viewBox="0 0 16 16"
      shape-rendering="crispEdges"
    >
      <rect
        v-for="(cell, idx) in row.cells"
        :key="`${row.id}-${idx}`"
        :x="cell[0]"
        :y="cell[1]"
        :width="cell[2]"
        :height="cell[3]"
        :fill="cell[4]"
        :stroke="cell[5] ? '#2a1b2e' : 'none'"
        :stroke-width="cell[5] ? 1 : 0"
      />
    </svg>
  </div>
  <div
    class="gear-layer gear-layer-body"
    aria-hidden="true"
  >
    <svg
      v-for="row in wornFront"
      :key="row.id"
      class="gear-item"
      :data-sku="row.id"
      :data-slot="row.meta.slot"
      :style="row.style"
      viewBox="0 0 16 16"
      shape-rendering="crispEdges"
    >
      <rect
        v-for="(cell, idx) in row.cells"
        :key="`${row.id}-${idx}`"
        :x="cell[0]"
        :y="cell[1]"
        :width="cell[2]"
        :height="cell[3]"
        :fill="cell[4]"
        :stroke="cell[5] ? '#2a1b2e' : 'none'"
        :stroke-width="cell[5] ? 1 : 0"
      />
    </svg>
  </div>
  <div
    v-if="showFx"
    class="gear-layer gear-layer-fx"
    aria-hidden="true"
  >
    <span class="gear-spark gear-spark-a" />
    <span class="gear-spark gear-spark-b" />
    <span class="gear-spark gear-spark-c" />
  </div>
  <div
    v-if="setFx || roomVibe"
    class="gear-layer set-layer-fx"
    :data-fx="setFx || 'room_vibe'"
    aria-hidden="true"
  >
    <span
      class="set-fx-pixel set-fx-a"
      :data-fx="setFx || 'room_vibe'"
      :class="setFx ? `set-fx-${setFx}` : 'set-fx-room'"
    />
    <span
      class="set-fx-pixel set-fx-b"
      :data-fx="setFx || 'room_vibe'"
      :class="setFx ? `set-fx-${setFx}` : 'set-fx-room'"
    />
    <span
      class="set-fx-pixel set-fx-c"
      :data-fx="setFx || 'room_vibe'"
      :class="setFx ? `set-fx-${setFx}` : 'set-fx-room'"
    />
    <span
      class="set-fx-pixel set-fx-mote set-fx-d"
      :data-fx="setFx || 'room_vibe'"
    />
    <span
      class="set-fx-pixel set-fx-mote set-fx-e"
      :data-fx="setFx || 'room_vibe'"
    />
    <span
      class="set-fx-pixel set-fx-mote set-fx-f"
      :data-fx="setFx || 'room_vibe'"
    />
    <span
      class="set-fx-pixel set-fx-mote set-fx-g"
      :data-fx="setFx || 'room_vibe'"
    />
  </div>
</template>
