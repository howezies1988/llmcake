<script setup>
import { computed, onUnmounted, ref } from 'vue'

const props = defineProps({
  disabled: { type: Boolean, default: false },
  burstReady: { type: Boolean, default: false },
  burstCooldown: { type: Number, default: 0 },
  showGear: { type: Boolean, default: false },
  gearCount: { type: Number, default: 0 },
  healCount: { type: Number, default: 0 },
  interactLabel: { type: String, default: 'Search' },
  interactActive: { type: Boolean, default: false },
  layout: { type: String, default: 'portrait' }, // 'portrait' | 'landscape-split'
})

const emit = defineEmits(['move', 'burst', 'heal', 'interact', 'wait', 'konami-dir', 'gear'])

const stickRef = ref(null)
const stickActive = ref(false)
const nubX = ref(0)
const nubY = ref(0)
const activeDir = ref('')
const turboMode = ref(false)

let activePointerId = null
let repeatTimer = null
const DEADZONE = 16
const MAX_RADIUS = 38

const nubStyle = computed(() => ({
  transform: 'translate(' + nubX.value + 'px, ' + nubY.value + 'px)',
}))

function stopRepeat() {
  if (repeatTimer !== null) {
    globalThis.clearInterval(repeatTimer)
    repeatTimer = null
  }
}

function triggerHaptic(ms = 10) {
  try {
    globalThis.navigator?.vibrate?.(ms)
  } catch {
    // Haptics are optional
  }
}

function emitMove(dir) {
  if (props.disabled || !dir) return
  emit('move', dir)
}

function startRepeat(dir) {
  stopRepeat()
  emitMove(dir)
  emit('konami-dir', dir)
  triggerHaptic(8)
  const intervalMs = turboMode.value ? 125 : 175
  repeatTimer = globalThis.setInterval(() => {
    if (!stickActive.value || activeDir.value !== dir || props.disabled) {
      stopRepeat()
      return
    }
    emitMove(dir)
  }, intervalMs)
}

function updateStickFromEvent(e) {
  const el = stickRef.value
  if (!el) return
  const rect = el.getBoundingClientRect()
  const cx = rect.left + rect.width / 2
  const cy = rect.top + rect.height / 2
  const dx = e.clientX - cx
  const dy = e.clientY - cy
  const dist = Math.hypot(dx, dy)
  const clamped = Math.min(dist, MAX_RADIUS)
  const angle = Math.atan2(dy, dx)
  nubX.value = Math.round(Math.cos(angle) * clamped)
  nubY.value = Math.round(Math.sin(angle) * clamped)

  if (dist < DEADZONE) {
    if (activeDir.value) {
      activeDir.value = ''
      stopRepeat()
    }
    return
  }

  const nextDir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'e' : 'w') : (dy > 0 ? 's' : 'n')
  if (nextDir !== activeDir.value) {
    activeDir.value = nextDir
    startRepeat(nextDir)
  }
}

function onStickDown(e) {
  if (props.disabled) return
  if (activePointerId !== null) return
  e.preventDefault()
  activePointerId = e.pointerId
  stickActive.value = true
  try {
    stickRef.value?.setPointerCapture?.(e.pointerId)
  } catch {
    // ignore
  }
  updateStickFromEvent(e)
}

function onStickMove(e) {
  if (!stickActive.value || e.pointerId !== activePointerId) return
  e.preventDefault()
  updateStickFromEvent(e)
}

function resetStick(e) {
  if (e && activePointerId !== null && e.pointerId !== activePointerId) return
  if (e && activePointerId !== null) {
    try {
      stickRef.value?.releasePointerCapture?.(activePointerId)
    } catch {
      // ignore
    }
  }
  activePointerId = null
  stickActive.value = false
  activeDir.value = ''
  nubX.value = 0
  nubY.value = 0
  stopRepeat()
}

function tapDirection(dir, e) {
  if (e) e.preventDefault()
  if (props.disabled) return
  emitMove(dir)
  emit('konami-dir', dir)
  triggerHaptic(8)
}

function onAction(name, e) {
  if (e) e.preventDefault()
  if (props.disabled) return
  triggerHaptic(name === 'burst' ? 18 : 10)
  emit(name)
}

onUnmounted(() => {
  stopRepeat()
})
</script>

<template>
  <div
    :class="['mobile-gamepad', 'layout-' + layout]"
    data-testid="mobile-gamepad"
    @contextmenu.prevent
  >
    <!-- Left Thumb: Virtual Analog Stick with tap-arrows -->
    <div class="pad-left">
      <div
        ref="stickRef"
        :class="['vstick-base', { active: stickActive }]"
        aria-label="Virtual movement joystick"
        data-testid="virtual-joystick"
        role="group"
        @pointerdown="onStickDown"
        @pointermove="onStickMove"
        @pointerup="resetStick"
        @pointercancel="resetStick"
        @lostpointercapture="resetStick"
      >
        <button
          :class="['vstick-arrow up', { lit: activeDir === 'n' }]"
          aria-label="Move north"
          data-testid="touch-move-n"
          type="button"
          @pointerdown.stop="tapDirection('n', $event)"
        >
          ▲
        </button>
        <button
          :class="['vstick-arrow down', { lit: activeDir === 's' }]"
          aria-label="Move south"
          data-testid="touch-move-s"
          type="button"
          @pointerdown.stop="tapDirection('s', $event)"
        >
          ▼
        </button>
        <button
          :class="['vstick-arrow left', { lit: activeDir === 'w' }]"
          aria-label="Move west"
          data-testid="touch-move-w"
          type="button"
          @pointerdown.stop="tapDirection('w', $event)"
        >
          ◀
        </button>
        <button
          :class="['vstick-arrow right', { lit: activeDir === 'e' }]"
          aria-label="Move east"
          data-testid="touch-move-e"
          type="button"
          @pointerdown.stop="tapDirection('e', $event)"
        >
          ▶
        </button>
        <div
          :style="nubStyle"
          class="vstick-nub"
        />
      </div>
      <button
        :class="['turbo-pill', { on: turboMode }]"
        :aria-pressed="turboMode"
        data-testid="touch-turbo-btn"
        title="90s Handheld Turbo repeat speed"
        type="button"
        @click="turboMode = !turboMode"
      >
        {{ turboMode ? '⚡ TURBO' : 'TURBO' }}
      </button>
    </div>

    <!-- Right Thumb: Tactile Action Cluster (multitouch-ready) -->
    <div class="pad-right">
      <div class="pad-action-row">
        <button
          :class="['pad-btn pad-btn-interact', { hot: interactActive }]"
          :disabled="disabled"
          data-testid="touch-interact-btn"
          type="button"
          @pointerdown="onAction('interact', $event)"
        >
          <span class="pad-ico">✋</span>
          <span class="pad-lbl">{{ interactLabel }}</span>
        </button>
        <button
          :disabled="disabled || healCount <= 0"
          class="pad-btn pad-btn-heal"
          data-testid="touch-heal-btn"
          type="button"
          @pointerdown="onAction('heal', $event)"
        >
          <span class="pad-ico">🧪</span>
          <span class="pad-lbl">Heal<em v-if="healCount > 0"> {{ healCount }}</em></span>
        </button>
      </div>
      <div class="pad-action-row">
        <button
          v-if="showGear"
          :disabled="disabled"
          aria-label="Gear and belt"
          class="pad-btn pad-btn-gear"
          data-testid="touch-gear-btn"
          type="button"
          @pointerdown="onAction('gear', $event)"
        >
          <span class="pad-ico">🎒</span>
          <span class="pad-lbl">Gear<em v-if="gearCount > 0"> {{ gearCount }}</em></span>
        </button>
        <button
          :disabled="disabled"
          class="pad-btn pad-btn-wait"
          data-testid="touch-wait-btn"
          type="button"
          @pointerdown="onAction('wait', $event)"
        >
          <span class="pad-ico">⏳</span>
          <span class="pad-lbl">Wait</span>
        </button>
        <button
          :class="['pad-btn pad-btn-burst', { ready: burstReady }]"
          :disabled="disabled || !burstReady"
          data-testid="touch-burst-btn"
          type="button"
          @pointerdown="onAction('burst', $event)"
        >
          <span class="pad-ico">💥</span>
          <span class="pad-lbl">{{ burstReady ? 'BURST' : burstCooldown + 't' }}</span>
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.mobile-gamepad {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  width: 100%;
  padding: 0.45rem 0.5rem;
  box-sizing: border-box;
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
  -webkit-touch-callout: none;
}

.mobile-gamepad.layout-landscape-split {
  position: absolute;
  inset: 0;
  padding: 0.5rem max(0.5rem, env(safe-area-inset-right)) 0.5rem max(0.5rem, env(safe-area-inset-left));
  pointer-events: none;
  z-index: 12;
  align-items: flex-end;
}

.mobile-gamepad.layout-landscape-split .pad-left,
.mobile-gamepad.layout-landscape-split .pad-right {
  pointer-events: auto;
}

.pad-left {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.35rem;
  flex: 0 0 auto;
}

.vstick-base {
  position: relative;
  width: 128px;
  height: 128px;
  border-radius: 50%;
  background: radial-gradient(circle at 50% 45%, rgba(42, 24, 62, 0.92), rgba(14, 9, 24, 0.94));
  border: 2px solid rgba(192, 132, 252, 0.45);
  box-shadow: inset 0 0 18px rgba(0, 0, 0, 0.65), 0 4px 16px rgba(0, 0, 0, 0.45);
  touch-action: none;
  display: flex;
  align-items: center;
  justify-content: center;
}

.vstick-base.active {
  border-color: #38e8ff;
  box-shadow: inset 0 0 18px rgba(56, 232, 255, 0.2), 0 0 16px rgba(56, 232, 255, 0.35);
}

.vstick-arrow {
  position: absolute;
  width: 44px;
  height: 44px;
  border: none;
  background: transparent;
  color: rgba(235, 225, 255, 0.55);
  font-size: 0.95rem;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  cursor: pointer;
  touch-action: none;
  z-index: 2;
}

.vstick-arrow.up { top: -2px; left: 50%; transform: translateX(-50%); }
.vstick-arrow.down { bottom: -2px; left: 50%; transform: translateX(-50%); }
.vstick-arrow.left { left: -2px; top: 50%; transform: translateY(-50%); }
.vstick-arrow.right { right: -2px; top: 50%; transform: translateY(-50%); }
.vstick-arrow.lit { color: #38e8ff; text-shadow: 0 0 8px rgba(56, 232, 255, 0.9); }

.vstick-nub {
  width: 48px;
  height: 48px;
  border-radius: 50%;
  background: radial-gradient(circle at 35% 30%, #ff79c6, #9b2c7c 68%, #4c1142);
  border: 2px solid rgba(255, 255, 255, 0.55);
  box-shadow: 0 3px 10px rgba(0, 0, 0, 0.65);
  pointer-events: none;
  transition: transform 40ms linear;
  z-index: 3;
}

.turbo-pill {
  min-height: 32px;
  padding: 0.2rem 0.6rem;
  border-radius: 999px;
  border: 1px solid rgba(192, 132, 252, 0.35);
  background: rgba(18, 11, 28, 0.85);
  color: rgba(226, 214, 245, 0.72);
  font-family: var(--font-sans);
  font-size: 0.65rem;
  font-weight: 800;
  letter-spacing: 0.08em;
  cursor: pointer;
}
.turbo-pill.on {
  border-color: #ffd24d;
  color: #ffd24d;
  background: rgba(255, 210, 77, 0.16);
}

.pad-right {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  align-items: flex-end;
  flex: 0 0 auto;
}

.pad-action-row {
  display: flex;
  gap: 0.5rem;
  align-items: center;
}

.pad-btn {
  min-width: 64px;
  min-height: 52px;
  padding: 0.35rem 0.65rem;
  border-radius: 14px;
  border: 1.5px solid rgba(255, 255, 255, 0.22);
  background: rgba(22, 14, 34, 0.92);
  color: #f8f4ff;
  font-family: var(--font-sans);
  font-weight: 800;
  display: inline-flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.1rem;
  cursor: pointer;
  touch-action: none;
  box-shadow: 0 3px 10px rgba(0, 0, 0, 0.45);
}

.pad-btn:active:not(:disabled) {
  transform: scale(0.94);
}

.pad-btn:disabled {
  opacity: 0.42;
}

.pad-ico {
  font-size: 1.05rem;
  line-height: 1;
}

.pad-lbl {
  font-size: 0.7rem;
  line-height: 1.1;
  white-space: nowrap;
}

.pad-lbl em {
  font-style: normal;
  color: #86efac;
}

.pad-btn-burst {
  min-width: 76px;
  min-height: 58px;
  border-radius: 18px;
  background: linear-gradient(145deg, #2d1b4e, #1a0f2e);
  border-color: rgba(56, 232, 255, 0.45);
}

.pad-btn-burst.ready {
  background: linear-gradient(145deg, #06b6d4, #2563eb);
  border-color: #a5f3fc;
  color: #fff;
  box-shadow: 0 0 16px rgba(56, 232, 255, 0.45);
}

.pad-btn-interact.hot {
  border-color: #ffd24d;
  background: linear-gradient(145deg, rgba(255, 210, 77, 0.25), rgba(45, 27, 78, 0.92));
  color: #fef08a;
}

.pad-btn-heal {
  border-color: rgba(74, 222, 128, 0.45);
}

.pad-btn-wait {
  min-width: 56px;
  min-height: 48px;
}

.mobile-gamepad.layout-landscape-split .vstick-base {
  width: 112px;
  height: 112px;
  background: radial-gradient(circle at 50% 45%, rgba(42, 24, 62, 0.74), rgba(14, 9, 24, 0.78));
}

.mobile-gamepad.layout-landscape-split .pad-btn {
  min-width: 58px;
  min-height: 48px;
  background: rgba(22, 14, 34, 0.8);
}

.mobile-gamepad.layout-landscape-split .pad-btn-burst {
  min-width: 68px;
  min-height: 54px;
}
.pad-btn-gear {
  border-color: rgba(255, 210, 77, 0.5);
}
.pad-btn .pad-lbl {
  white-space: nowrap;
}
/* Leave room for wider fallback fonts on narrow portrait phones. */
@media (max-width: 390px) and (orientation: portrait) {
  .mobile-gamepad {
    gap: 0.35rem;
    padding-left: 0.35rem;
    padding-right: 0.35rem;
  }
  .vstick-base {
    width: 112px;
    height: 112px;
  }
  .pad-action-row {
    gap: 0.25rem;
  }
  .pad-btn {
    min-width: 52px;
    padding-left: 0.3rem;
    padding-right: 0.3rem;
    box-sizing: border-box;
  }
  .pad-btn-wait {
    min-width: 48px;
  }
  .pad-btn-burst {
    min-width: 64px;
  }
  .pad-btn .pad-lbl {
    font-size: 0.65rem;
    letter-spacing: 0;
  }
}
</style>
