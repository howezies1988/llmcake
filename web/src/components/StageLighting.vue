<script setup>
import { computed } from 'vue'
import { lightsFromLayout, projectFloorPoolStyle, projectLightStyle, visibleStageLights } from '../domain/timeOfDay.js'

const props = defineProps({
  layout: { type: Object, default: null },
  pieces: { type: Array, default: () => [] },
  layer: { type: String, default: 'all' },
})

const lights = computed(() => visibleStageLights(lightsFromLayout(props.layout), props.pieces))
const hearthLights = computed(() => lights.value.filter((light) => light && light.kind === 'hearth'))
const showHalos = computed(() => props.layer !== 'scrim')
const showScrim = computed(() => props.layer !== 'halos')
</script>

<template>
  <div
    v-if="showHalos"
    class="stage-tod-halo-layer"
    data-testid="stage-tod-halo-layer"
    aria-hidden="true"
  >
    <div
      v-for="(light, index) in lights"
      :key="(light.id || light.kind) + '-' + index"
      class="stage-tod-halo"
      :data-kind="light.kind"
      :style="projectLightStyle(light)"
    />
    <div
      v-for="(light, index) in hearthLights"
      :key="'pool-' + (light.id || light.kind) + '-' + index"
      class="stage-tod-floor-pool"
      data-kind="hearth"
      :style="projectFloorPoolStyle(light)"
    />
  </div>
  <div
    v-if="showScrim"
    class="stage-tod-layer"
    data-testid="stage-tod-layer"
    aria-hidden="true"
  >
    <div class="stage-tod-scrim" />
  </div>
</template>
