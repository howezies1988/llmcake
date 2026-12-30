<script setup>
import { isStaticMode } from '../adapters/mode.js'
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { boundsOK, groundShiftPct, handSideForSku, measureAvatarFit, measureSpriteFits, pngOverlayStyle, portraitSrc, spriteFrameIndex, spriteSrc } from '../assets/gear/catalog.js'
import { advanceWalk, createWalkState, walkFace, walkShiftPx, walkableRange } from '../domain/walk.js'
import { handSwing } from '../domain/walkCycle.js'
import { buildWalkSprites, drawWalkSprite } from '../domain/walkSprite.js'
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
  walkEnabled: { type: Boolean, default: false },
  walkRoom: { type: String, default: '' },
  walkLayout: { type: Object, default: null },
  walkFurniture: { type: Array, default: () => [] },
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
const rootEl = ref(null)
const walkShift = ref(0)
const walkFacing = ref(1)
const walkMoving = ref(false)
const walkPose = ref('idle')
const walkStride = ref(0)
const walkCycleOn = ref(false)
const walkCanvas = ref(null)
let walkPack = null
let walkPackKey = ''
let hoverTimer = null
let moveTimer = null
let idleRestTimer = null
let hoverIndex = 0
let frameFits = null
let fitRaf = null
let fitStarted = 0
let fitLoad = 0
let walkRaf = null
let walkState = null
let walkStageW = 512
let walkHalfPct = 8
let walkHeld = false
let walkHidden = false
let walkMotionQuery = null
let walkStageEl = null

function hasSprite(name) {
  const row = props.animations && props.animations[name]
  return Boolean(row && row.frames && row.duration_ms)
}

function isCssMove(name) {
  return Boolean(MOVES[name]) && !hasSprite(name)
}

const fallbackAvatarSrc = computed(() => '/v1/avatar.png?v=' + props.cacheKey)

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
  if (anims && typeof anims === 'object') {
    const row = anims[spriteClip.value]
    if (row && row.frames && row.duration_ms) return row
  }
  // Static Pages ships portrait stills, not sprite strips. One frame is enough
  // for the walk canvas to replace the still while the avatar is moving.
  if (isStaticMode && props.character) {
    return { frames: 1, frame_width: 256, frame_height: 256, duration_ms: 1, loop: false }
  }
  return null
})

const portraitBox = ref(null)
const portraitImage = ref(null)
function measurePortrait(img) {
  if (!img || !img.naturalWidth || !img.naturalHeight) return
  try {
    const w = img.naturalWidth
    const h = img.naturalHeight
    const canvas = globalThis.document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    ctx.drawImage(img, 0, 0)
    const data = ctx.getImageData(0, 0, w, h).data
    let x0 = w, y0 = h, x1 = -1, y1 = -1
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (data[(y * w + x) * 4 + 3] > 20) {
          if (x < x0) x0 = x
          if (x > x1) x1 = x
          if (y < y0) y0 = y
          if (y > y1) y1 = y
        }
      }
    }
    if (x1 < 0) return
    portraitBox.value = {
      h: Math.max(0.15, (y1 - y0 + 1) / h),
      w: Math.max(0.15, (x1 - x0 + 1) / w),
      cx: (x0 + x1 + 1) / 2 / w * 100,
      cy: (y0 + y1 + 1) / 2 / h * 100,
    }
  } catch {
    portraitBox.value = null
  }
}

const groundStyle = computed(() => {
  const planted = clip.value === 'idle'
    ? (fit.value || baseline.value || props.bounds)
    : (baseline.value || props.bounds)
  const sil = boundsOK(planted) ? Number(planted.height_ratio) : 0.7
  const shift = groundShiftPct(planted)
  const style = {
    '--ground-shift': String(shift) + '%',
    '--sil-h': String(sil > 0.2 ? sil : 0.7),
    '--walk-shift': `${walkShift.value}px`,
    '--walk-face': String(walkFacing.value),
    '--walk-hand-l-x': `${walkHands.value.left.x}px`,
    '--walk-hand-l-y': `${walkHands.value.left.y}px`,
    '--walk-hand-r-x': `${walkHands.value.right.x}px`,
    '--walk-hand-r-y': `${walkHands.value.right.y}px`,
  }
  let box = portraitBox.value
  if ((!box || spec.value) && boundsOK(planted)) {
    box = {
      h: Math.min(1, Math.max(0.15, planted.height_ratio)),
      w: Math.min(1, Math.max(0.15, planted.width_ratio)),
      cx: Number(planted.center_x) / 256 * 100,
      // Preview framing cancels the ground plant, so center on the unshifted silhouette.
      cy: (Number(planted.min_y) + Number(planted.max_y)) / 512 * 100,
    }
  }
  if (box) {
    if (box === portraitBox.value) style['--bench-ground'] = '0%'
    style['--vis-h'] = String(box.h)
    style['--vis-w'] = String(box.w)
    style['--vis-cx'] = String(box.cx) + '%'
    style['--vis-cy'] = String(box.cy) + '%'
    style['--center-dy'] = String(50 - box.cy) + '%'
    style['--center-dx'] = String(50 - box.cx) + '%'
  }
  return style
})

const walkHands = computed(() => {
  if (!walkCycleOn.value || walkPose.value !== 'walk') {
    return { left: { x: 0, y: 0 }, right: { x: 0, y: 0 } }
  }
  return handSwing(walkStride.value, walkFacing.value)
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
  const src = isStaticMode
    ? `url(${portraitSrc(props.character, props.cacheKey)})`
    : props.currentSprite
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

function walkPaused() {
  return !props.walkEnabled
    || reducedMotion()
    || walkHidden
    || walkHeld
    || hovering.value
    || clip.value !== 'idle'
}

function measureWalkBox() {
  const el = rootEl.value
  const stage = el && el.closest ? (el.closest('.stage-world') || el.closest('.stage-viewport')) : null
  const stageW = stage && stage.clientWidth ? stage.clientWidth : 512
  const avatarW = el && el.offsetWidth ? el.offsetWidth : stageW * 0.16
  walkStageW = stageW
  walkHalfPct = Math.max(4, (avatarW / 2 / stageW) * 100)
}

function walkRangeNow() {
  measureWalkBox()
  return walkableRange(props.walkLayout, props.walkFurniture, props.walkRoom, walkHalfPct)
}

function resetWalk() {
  walkShift.value = 0
  walkFacing.value = 1
  walkMoving.value = false
  if (!props.walkEnabled || !props.walkRoom || props.walkRoom === 'none') {
    walkState = null
    return
  }
  const range = walkRangeNow()
  const seed = `${props.botId || 'default'}:${props.character || 'avatar'}:${props.walkRoom}`
  walkState = createWalkState({
    seed,
    range,
    stageW: walkStageW,
    now: globalThis.performance.now(),
  })
}

function syncWalkRange() {
  if (!walkState || !props.walkEnabled || !props.walkRoom || props.walkRoom === 'none') {
    resetWalk()
    return
  }
  const range = walkRangeNow()
  const next = createWalkState({
    seed: `${props.botId || 'default'}:${props.character || 'avatar'}:${props.walkRoom}`,
    range,
    stageW: walkStageW,
    now: globalThis.performance.now(),
  })
  const x = Math.min(next.max, Math.max(next.min, walkState.x))
  walkState = {
    ...walkState,
    min: next.min,
    max: next.max,
    home: next.home,
    x,
  }
  paintWalk()
}

function paintWalk() {
  walkShift.value = walkShiftPx(walkState)
  walkFacing.value = walkFace(walkState)
  walkMoving.value = Boolean(walkState && walkState.walking && !walkPaused())
  walkPose.value = (walkState && walkState.pose) || 'idle'
  walkStride.value = (walkState && walkState.stride) || 0
  const show = Boolean(props.walkEnabled && !reducedMotion() && walkPack && clip.value === 'idle' && walkPose.value !== 'idle')
  walkCycleOn.value = show
  if (show) drawWalkSprite(walkCanvas.value, walkPack, walkPose.value, walkStride.value)
}

async function loadWalkPack() {
  if (!props.walkEnabled || !props.character) {
    walkPack = null
    walkCycleOn.value = false
    return
  }
  const src = isStaticMode
    ? portraitSrc(props.character, props.cacheKey)
    : props.currentSprite
      ? currentSpriteUrl('idle')
      : `/v1/avatar/sprites/${props.character}/idle.png?v=${props.cacheKey}`
  const key = `${src}|${props.cacheKey}`
  if (key === walkPackKey && walkPack) return
  walkPackKey = key
  walkPack = await buildWalkSprites(src)
  paintWalk()
}

function tickWalk(now) {
  walkRaf = null
  if (!props.walkEnabled) {
    paintWalk()
    return
  }
  if (!walkState) resetWalk()
  walkState = advanceWalk(walkState, now, walkPaused())
  paintWalk()
  walkRaf = globalThis.requestAnimationFrame(tickWalk)
}

function startWalkLoop() {
  if (walkRaf !== null) return
  if (!props.walkEnabled) return
  walkRaf = globalThis.requestAnimationFrame(tickWalk)
}

function stopWalkLoop() {
  if (walkRaf === null) return
  globalThis.cancelAnimationFrame(walkRaf)
  walkRaf = null
}

function onWalkPointerDown() {
  walkHeld = true
  walkMoving.value = false
}

function onWalkPointerUp() {
  walkHeld = false
}

function onWalkVisibility() {
  walkHidden = Boolean(globalThis.document && globalThis.document.hidden)
  if (walkHidden) walkMoving.value = false
}

function onWalkMotionChange() {
  if (reducedMotion()) {
    walkShift.value = 0
    walkFacing.value = 1
    walkMoving.value = false
    if (walkState) walkState = { ...walkState, x: walkState.home, face: 1, walking: false }
  }
}

function bindWalkChrome() {
  const el = rootEl.value
  walkStageEl = el && el.closest ? el.closest('.stage-viewport') : null
  if (walkStageEl) {
    walkStageEl.addEventListener('pointerdown', onWalkPointerDown)
    walkStageEl.addEventListener('pointerup', onWalkPointerUp)
    walkStageEl.addEventListener('pointercancel', onWalkPointerUp)
  }
  if (globalThis.document) globalThis.document.addEventListener('visibilitychange', onWalkVisibility)
  onWalkVisibility()
  if (typeof globalThis.matchMedia === 'function') {
    walkMotionQuery = globalThis.matchMedia('(prefers-reduced-motion: reduce)')
    if (walkMotionQuery.addEventListener) walkMotionQuery.addEventListener('change', onWalkMotionChange)
  }
}

function unbindWalkChrome() {
  if (walkStageEl) {
    walkStageEl.removeEventListener('pointerdown', onWalkPointerDown)
    walkStageEl.removeEventListener('pointerup', onWalkPointerUp)
    walkStageEl.removeEventListener('pointercancel', onWalkPointerUp)
    walkStageEl = null
  }
  if (globalThis.document) globalThis.document.removeEventListener('visibilitychange', onWalkVisibility)
  if (walkMotionQuery && walkMotionQuery.removeEventListener) {
    walkMotionQuery.removeEventListener('change', onWalkMotionChange)
  }
  walkMotionQuery = null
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
  bindWalkChrome()
  resetWalk()
  startWalkLoop()
  loadWalkPack()
  if (portraitImage.value && portraitImage.value.complete) measurePortrait(portraitImage.value)
})

onUnmounted(() => {
  stopHoverCycle()
  stopMoveTimer()
  stopIdleRest()
  stopFitLoop()
  stopWalkLoop()
  unbindWalkChrome()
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

watch(
  () => [props.walkEnabled, props.walkRoom, props.botId, props.character, Boolean(spec.value)],
  () => {
    unbindWalkChrome()
    bindWalkChrome()
    resetWalk()
    startWalkLoop()
    loadWalkPack()
  },
)

watch(
  () => [props.walkLayout, props.walkFurniture],
  () => {
    syncWalkRange()
  },
)
</script>

<template>
  <div
    v-if="spec"
    ref="rootEl"
    aria-label="Agent avatar"
    class="agent-avatar agent-avatar-sprite"
    :data-clip="clip"
    :data-idle-rest="idleHolding ? '1' : '0'"
    :data-walk-face="walkFacing < 0 ? 'left' : 'right'"
    :data-walking="walkMoving ? '1' : '0'"
    :data-walk-cycle="walkCycleOn ? '1' : '0'"
    :data-walk-pose="walkPose"
    :data-walk-stride="String(walkStride)"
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
          :face="walkFacing"
        />
        <div class="gear-layer gear-layer-hands">
          <img
            v-for="row in pngGear.filter((item) => gearSlot(item) === 'hand' || gearSlot(item) === 'hand_left')"
            :key="row.url"
            alt=""
            class="agent-avatar-gear"
            :class="[`agent-avatar-gear-${gearSlot(row)}`]"
            :data-hand="gearSlot(row) === 'hand_left' || handSideForSku(row.sku) === 'left' ? 'left' : 'right'"
            :src="row.url"
            :style="pngOverlayStyle(row, anchorOffsets, fit, baseline, walkFacing)"
            @error="hideGear(row.url)"
          >
        </div>
        <img
          v-for="row in pngGear.filter((item) => gearSlot(item) !== 'hand' && gearSlot(item) !== 'hand_left')"
          :key="row.url"
          alt=""
          class="agent-avatar-gear"
          :class="[`agent-avatar-gear-${gearSlot(row)}`, { 'agent-avatar-gear-behind': row.sku === 'cape' }]"
          :src="row.url"
          :style="pngOverlayStyle(row, anchorOffsets, fit, baseline, walkFacing)"
          @error="hideGear(row.url)"
        >
        <canvas
          ref="walkCanvas"
          class="agent-avatar-walk"
          aria-hidden="true"
        />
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
    ref="rootEl"
    class="agent-avatar agent-avatar-sprite"
    :data-walk-face="walkFacing < 0 ? 'left' : 'right'"
    :data-walking="walkMoving ? '1' : '0'"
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
          :face="walkFacing"
        />
        <div class="gear-layer gear-layer-hands">
          <img
            v-for="row in pngGear.filter((item) => gearSlot(item) === 'hand' || gearSlot(item) === 'hand_left')"
            :key="row.url"
            alt=""
            class="agent-avatar-gear"
            :class="[`agent-avatar-gear-${gearSlot(row)}`]"
            :data-hand="gearSlot(row) === 'hand_left' || handSideForSku(row.sku) === 'left' ? 'left' : 'right'"
            :src="row.url"
            :style="pngOverlayStyle(row, anchorOffsets, fit, baseline, walkFacing)"
            @error="hideGear(row.url)"
          >
        </div>
        <img
          v-for="row in pngGear.filter((item) => gearSlot(item) !== 'hand' && gearSlot(item) !== 'hand_left')"
          :key="row.url"
          alt=""
          class="agent-avatar-gear"
          :class="[`agent-avatar-gear-${gearSlot(row)}`, { 'agent-avatar-gear-behind': row.sku === 'cape' }]"
          :src="row.url"
          :style="pngOverlayStyle(row, anchorOffsets, fit, baseline, walkFacing)"
          @error="hideGear(row.url)"
        >
        <img
          ref="portraitImage"
          alt="Agent avatar"
          class="agent-avatar-fallback"
          :src="isStaticMode ? portraitSrc(character, cacheKey) : fallbackAvatarSrc"
          @load="measurePortrait($event.target)"
        >
      </div>
    </div>
  </div>
</template>
