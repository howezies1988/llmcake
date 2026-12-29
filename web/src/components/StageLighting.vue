<script setup>
import { computed } from 'vue'
import { lightsFromLayout, projectLightStyle, visibleStageLights } from '../domain/timeOfDay.js'

const props = defineProps({
  layout: { type: Object, default: null },
  pieces: { type: Array, default: () => [] },
})

const lights = computed(() => visibleStageLights(lightsFromLayout(props.layout), props.pieces))
</script>

<template>
  <div
    class="stage-tod-layer"
    data-testid="stage-tod-layer"
    aria-hidden="true"
  >
    <div class="stage-tod-scrim" />
    <div
      v-for="(light, index) in lights"
      :key="(light.id || light.kind) + '-' + index"
      class="stage-tod-halo"
      :data-kind="light.kind"
      :style="projectLightStyle(light)"
    />
  </div>
</template>
