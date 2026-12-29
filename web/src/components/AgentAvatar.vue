<script setup>
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { boundsOK, groundShiftPct, measureAvatarFit, measureSpriteFits, pngOverlayStyle, portraitSrc, spriteFrameIndex, spriteSrc } from '../assets/gear/catalog.js'
import GearLayers from './GearLayers.vue'

const props = defineProps({
  character: { type: String, default: '' },
  animations: { type: Object, default: null },
  celebrateToken: { type: Number, default: 0 },
  clipRequest: { type: String, default: '' },
  clipToken: { type: Number, default: 0 },
  cacheKey: { type: [Number, String], default: 0 },
  currentSprite: { type: Boolean, default: false },
  botId: { type: String, default: '' },
  equippedIds: { type: Array, default: () => [] },
  treatIds: { type: Array, default: () => [] },
  anchorOffsets: { type: Object, default: null },
  bounds: { type: Object, default: null },
  boundsSource: { type: String, default: '' },
  gearItems: { type: Array, default: () => [] },
  setAura: { type: String, default: '' },
  setFx: { type: String, default: '' },
  setShape: { type: String, default: '' },
  roomVibe: { type: Boolean, default: false },
})

const MOVES = {
  hop: 800,
  bounce: 1000,
  sway: 1100,
  nod: 900,
  dance: 1200,
  wiggle: 800,
  squash: 700,
  floss: 1280,
  shuffle: 960,
  victory: 1100,
}
const hoverOrder = ['floss', 'hop', 'shuffle', 'celebrate', 'victory', 'sway', 'dance', 'nod', 'bounce', 'wiggle', 'squash', 'idle']
const shadowClips = { hop: true, bounce: true, dance: true, victory: true }
const IDLE_REST_MS = 4000

const clip = ref('idle')
const playKey = ref(0)
const idleRest = ref(true)
const fit = ref(null)
const baseline = ref(null)
const hovering = ref(false)
const failedGear = ref({})
let hoverTimer = null
let moveTimer = null
let idleRestTimer = null
let hoverIndex = 0
let frameFits = null
let fitRaf = null
let fitStarted = 0
let fitLoad = 0

function hasSprite(name) {
  const row = props.animations && props.animations[name]
  return Boolean(row && row.frames && row.duration_ms)
}

function isCssMove(name) {
  return Boolean(MOVES[name]) && !hasSprite(name)
}

function currentSpriteUrl(action) {
  const bot = props.botId ? `&bot_id=${encodeURIComponent(props.botId)}` : ''
  return `/v1/avatar/sprite.png?action=${action}&v=${props.cacheKey}${bot}`
}

const spriteClip = computed(() => (hasSprite(clip.value) ? clip.value : 'idle'))

const pngGear = computed(() =>
  (props.gearItems || []).filter((row) => row && row.url && (row.anchor || row.slot) && !failedGear.value[row.url]),
)

const pngSkipIds = computed(() => pngGear.value.map((row) => row.sku).filter(Boolean))

function gearSlot(row) {
  return row.anchor || row.slot
}

function hideGear(url) {
  failedGear.value = { ...failedGear.value, [url]: true }
}

const spec = computed(() => {
  const anims = props.animations
  if (!anims || typeof anims !== 'object') return null
  const row = anims[spriteClip.value]
  if (!row || !row.frames || !row.duration_ms) return null
  return row
})

const groundStyle = computed(() => {
  const planted = clip.value === 'idle'
    ? (fit.value || baseline.value || props.bounds)
    : (baseline.value || props.bounds)
  const sil = boundsOK(planted) ? Number(planted.height_ratio) : 0.7
  return {
    '--ground-shift': `${groundShiftPct(planted)}%`,
    '--sil-h': String(sil > 0.2 ? sil : 0.7),
  }
})

const clipDuration = computed(() => {
  if (hasSprite(clip.value)) return props.animations[clip.value].duration_ms
  return MOVES[clip.value] || (spec.value && spec.value.duration_ms) || 900
})

const idleHolding = computed(() => clip.value === 'idle' && idleRest.value && !hovering.value)

const stripStyle = computed(() => {
  if (!spec.value || !props.character) return {}
  const frames = spec.value.frames
  const action = spriteClip.value
  const src = props.currentSprite
    ? `url(${currentSpriteUrl(action)})`
    : `url(/v1/avatar/sprites/${props.character}/${action}.png?v=${props.cacheKey})`
  if (idleHolding.value || reducedMotion() || frames < 2) {
    return {
      width: `${frames * 100}%`,
      backgroundImage: src,
      animation: 'none',
      '--sprite-frames': String(frames),
    }
  }
  const loop = hovering.value && hasSprite(clip.value)
    ? 'infinite'
    : (clip.value !== 'idle' && spec.value.loop ? 'infinite' : '1')
  return {
    width: `${frames * 100}%`,
    backgroundImage: src,
    animation: `agent-avatar-play ${spec.value.duration_ms}ms steps(${frames}, jump-none) ${loop} both`,
    '--sprite-frames': String(frames),
  }
})

function reducedMotion() {
  return typeof globalThis.matchMedia === 'function'
    && globalThis.matchMedia('(prefers-reduced-motion: reduce)').matches
}

function stopFitLoop() {
  if (fitRaf === null) return
  globalThis.cancelAnimationFrame(fitRaf)
  fitRaf = null
}

function clipLoops() {
  if (idleHolding.value) return false
  return Boolean(spec.value && ((hovering.value && hasSprite(clip.value)) || (clip.value !== 'idle' && spec.value.loop)))
}

function applyFrameFit(now) {
  if (reducedMotion() || idleHolding.value) {
    fit.value = (frameFits && frameFits[0]) || baseline.value || fit.value
    return
  }
  if (!frameFits || !frameFits.length) return
  const frames = (spec.value && spec.value.frames) || frameFits.length
  const duration = (spec.value && spec.value.duration_ms) || 900
  const i = spriteFrameIndex(now - fitStarted, duration, frames, clipLoops())
  const next = frameFits[i] || frameFits[0]
  if (next) fit.value = next
}

function tickFit(now) {
  fitRaf = null
  applyFrameFit(now)
  if (reducedMotion() || idleHolding.value || !frameFits || frameFits.length < 2) return
  fitRaf = globalThis.requestAnimationFrame(tickFit)
}

function startFitLoop() {
  stopFitLoop()
  fitStarted = globalThis.performance.now()
  applyFrameFit(fitStarted)
  if (reducedMotion() || idleHolding.value || !frameFits || frameFits.length < 2) return
  fitRaf = globalThis.requestAnimationFrame(tickFit)
}

function stopHoverCycle() {
  if (hoverTimer === null) return
  globalThis.clearTimeout(hoverTimer)
  hoverTimer = null
}

function stopMoveTimer() {
  if (moveTimer === null) return
  globalThis.clearTimeout(moveTimer)
  moveTimer = null
}

function stopIdleRest() {
  if (idleRestTimer === null) return
  globalThis.clearTimeout(idleRestTimer)
  idleRestTimer = null
}

function enterIdleRest() {
  stopIdleRest()
  idleRest.value = true
  clip.value = 'idle'
  playKey.value += 1
  if (reducedMotion() || hovering.value) return
  idleRestTimer = globalThis.setTimeout(() => {
    idleRestTimer = null
    if (hovering.value || clip.value !== 'idle' || !idleRest.value) return
    idleRest.value = false
    playKey.value += 1
  }, IDLE_REST_MS)
}

function play(name) {
  if (hasSprite(name)) {
    if (reducedMotion() && name !== 'idle') return
  } else if (MOVES[name]) {
    if (reducedMotion() || !hasSprite('idle')) return
  } else {
    return
  }
  stopMoveTimer()
  stopIdleRest()
  if (name === 'idle' && !hovering.value) {
    enterIdleRest()
    return
  }
  idleRest.value = false
  clip.value = name
  playKey.value += 1
  if (hovering.value) return
  moveTimer = globalThis.setTimeout(() => {
    moveTimer = null
    if (hovering.value || clip.value !== name) return
    enterIdleRest()
  }, clipDuration.value)
}

function playCelebrate() {
  if (hasSprite('victory') || MOVES.victory) {
    play('victory')
    return
  }
  play('celebrate')
}

function nextHoverClip() {
  const name = hoverOrder[hoverIndex]
  hoverIndex = (hoverIndex + 1) % hoverOrder.length
  play(name)
}

function onClick() {
  nextHoverClip()
}

function onEnd(event) {
  if (isCssMove(clip.value)) return
  if (String(event.currentTarget.dataset.play) !== String(playKey.value)) return
  if (clip.value === 'idle') {
    if (idleRest.value) return
    enterIdleRest()
    return
  }
  if (spec.value && spec.value.loop) return
  enterIdleRest()
}

onMounted(() => {
  enterIdleRest()
})

onUnmounted(() => {
  stopHoverCycle()
  stopMoveTimer()
  stopIdleRest()
  stopFitLoop()
})

watch(
  () => props.celebrateToken,
  (next, prev) => {
    if (!next || next === prev) return
    playCelebrate()
  },
)

watch(
  () => props.clipToken,
  (next, prev) => {
    if (!next || next === prev) return
    if (props.clipRequest) play(props.clipRequest)
  },
)

watch(
  () => [props.character, props.cacheKey, props.bounds, props.boundsSource],
  async () => {
    const live = await measureAvatarFit(portraitSrc(props.character, props.cacheKey))
    if (live) {
      baseline.value = { ...live, bounds_source: 'runtime-frame0' }
      if (!fit.value || !fit.value.head) fit.value = baseline.value
      return
    }
    if (boundsOK(props.bounds)) {
      baseline.value = { ...props.bounds, bounds_source: props.boundsSource || 'idle-median' }
      if (!fit.value) fit.value = baseline.value
      return
    }
    baseline.value = null
  },
  { immediate: true },
)

watch(
  () => [props.character, props.cacheKey, spriteClip.value, spec.value && spec.value.frames, props.currentSprite, props.botId],
  async () => {
    const frames = spec.value && spec.value.frames
    const src = props.currentSprite
      ? currentSpriteUrl(spriteClip.value)
      : spriteSrc(props.character, spriteClip.value, props.cacheKey, props.currentSprite)
    const load = ++fitLoad
    if (!src || !frames) {
      frameFits = null
      stopFitLoop()
      return
    }
    const next = await measureSpriteFits(src, frames)
    if (load !== fitLoad || !next || !next.length) return
    frameFits = next
    if (next[0]) baseline.value = { ...next[0], bounds_source: 'runtime-frame0' }
    startFitLoop()
  },
  { immediate: true },
)

watch(
  () => [playKey.value, clip.value, idleRest.value],
  () => {
    if (frameFits) startFitLoop()
  },
)

watch(
  () => props.character,
  () => {
    // First award can change the default character in the same tick as last_seq.
    if (clip.value === 'celebrate' || clip.value === 'victory') return
    enterIdleRest()
  },
)
</script>

<template>
  <div
    v-if="spec"
    aria-label="Agent avatar"
    class="agent-avatar agent-avatar-sprite"
    :data-clip="clip"
    :data-idle-rest="idleHolding ? '1' : '0'"
    data-testid="agent-avatar"
    role="img"
    :style="groundStyle"
    @click="onClick"
  >
    <div
      class="agent-avatar-shadow"
      :class="{ pulse: shadowClips[clip] }"
    />
    <div
      :key="isCssMove(clip) ? `${character}-${clip}-${playKey}` : `${character}-${clip}`"
      class="agent-avatar-motion"
      :class="isCssMove(clip) ? `agent-avatar-move-${clip}` : ''"
    >
      <div class="agent-avatar-ground">
        <GearLayers
          :clip="clip"
          :equipped-ids="equippedIds"
          :baseline="baseline"
          :fit="fit"
          :offsets="anchorOffsets"
          :skip-ids="pngSkipIds"
          :treat-ids="treatIds"
          :set-aura="setAura"
          :set-fx="setFx"
          :set-shape="setShape"
          :room-vibe="roomVibe"
        />
        <img
          v-for="row in pngGear"
          :key="row.url"
          alt=""
          class="agent-avatar-gear"
          :class="[`agent-avatar-gear-${gearSlot(row)}`, { 'agent-avatar-gear-behind': row.sku === 'cape' }]"
          :src="row.url"
          :style="pngOverlayStyle(row, anchorOffsets, fit, baseline)"
          @error="hideGear(row.url)"
        >
        <div class="agent-avatar-viewport">
          <div
            class="agent-avatar-strip"
            :data-play="playKey"
            :style="stripStyle"
            @animationend="onEnd"
          />
        </div>
      </div>
    </div>
  </div>
  <div
    v-else
    class="agent-avatar agent-avatar-sprite"
    data-testid="agent-avatar"
    :style="groundStyle"
  >
    <div class="agent-avatar-motion">
      <div class="agent-avatar-ground">
        <GearLayers
          clip="idle"
          :equipped-ids="equippedIds"
          :baseline="baseline"
          :fit="fit"
          :offsets="anchorOffsets"
          :skip-ids="pngSkipIds"
          :treat-ids="treatIds"
          :set-aura="setAura"
          :set-fx="setFx"
          :set-shape="setShape"
          :room-vibe="roomVibe"
        />
        <img
          v-for="row in pngGear"
          :key="row.url"
          alt=""
          class="agent-avatar-gear"
          :class="[`agent-avatar-gear-${gearSlot(row)}`, { 'agent-avatar-gear-behind': row.sku === 'cape' }]"
          :src="row.url"
          :style="pngOverlayStyle(row, anchorOffsets, fit, baseline)"
          @error="hideGear(row.url)"
        >
        <img
          alt="Agent avatar"
          class="agent-avatar-fallback"
          :src="`/v1/avatar.png?v=${cacheKey}`"
        >
      </div>
    </div>
  </div>
</template>
