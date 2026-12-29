<script setup>
import { TOD_DOTS } from '../domain/timeOfDay.js'

defineProps({
  band: { type: String, required: true },
  override: { type: String, default: '' },
  label: { type: String, required: true },
})

const emit = defineEmits(['pick'])
</script>

<template>
  <div
    class="tod-switcher"
    data-testid="tod-switcher"
  >
    <p
      class="tod-switcher-label"
      data-testid="tod-label"
    >
      {{ label }}
    </p>
    <div
      class="tod-switcher-dots"
      role="group"
      aria-label="Time of day preview"
    >
      <button
        class="tod-switcher-auto"
        type="button"
        data-testid="tod-auto"
        :aria-pressed="override ? 'false' : 'true'"
        @click="emit('pick', '')"
      >
        Auto
      </button>
      <button
        v-for="dot in TOD_DOTS"
        :key="dot.id"
        class="tod-switcher-dot"
        type="button"
        :data-tod-dot="dot.id"
        :data-testid="'tod-' + dot.id"
        :aria-pressed="band === dot.id ? 'true' : 'false'"
        :aria-label="dot.label"
        :title="dot.label"
        @click="emit('pick', dot.id)"
      >
        <span class="tod-switcher-pip" />
        <span class="tod-switcher-dot-label">{{ dot.label }}</span>
      </button>
    </div>
  </div>
</template>
