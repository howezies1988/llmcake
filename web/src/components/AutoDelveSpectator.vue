<script setup>
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { chiptune } from '../audio/chiptune.js'

const props = defineProps({
  replay: { type: Object, required: true },
  busy: { type: Boolean, default: false },
})

const emit = defineEmits(['close', 'run-again'])

const canvasRef = ref(null)
const frameIdx = ref(0)
const playing = ref(true)
const speed = ref(2)
const isFullscreen = ref(false)
let resumeAfterHidden = false

function onVisibilityChange() {
  if (globalThis.document?.hidden) {
    resumeAfterHidden = playing.value
    if (playing.value) stopLoop()
  } else if (resumeAfterHidden) {
    resumeAfterHidden = false
    startLoop()
  }
}

function toggleFullscreen() {
  isFullscreen.value = !isFullscreen.value
  const doc = globalThis.document
  if (!doc) return
  for (const el of [doc.documentElement, doc.body]) {
    if (el) el.style.overflow = isFullscreen.value ? 'hidden' : ''
  }
}
let playTimer = null

const TILE = 26

const frames = computed(() => props.replay?.frames || [])
const maxIdx = computed(() => Math.max(0, frames.value.length - 1))
const currentFrame = computed(() => frames.value[frameIdx.value] || frames.value[0] || null)
const tickerHistory = computed(() => {
  const start = Math.max(0, frameIdx.value - 5)
  return frames.value.slice(start, frameIdx.value + 1).reverse()
})

// Pre-resolve grid snapshot for any scrubbed frame index.
const resolvedGrids = computed(() => {
  const out = []
  let last = []
  for (const fr of frames.value) {
    if (Array.isArray(fr.grid) && fr.grid.length > 0) {
      last = fr.grid
    }
    out.push(last)
  }
  return out
})

function renderFrame() {
  const canvas = canvasRef.value
  const fr = currentFrame.value
  const grid = resolvedGrids.value[frameIdx.value]
  if (!canvas || !fr || !Array.isArray(grid) || grid.length === 0) return
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.imageSmoothingEnabled = false

  const w = fr.width * TILE
  const h = fr.height * TILE
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w
    canvas.height = h
  }

  const biomeColors = {
    sugarstone: ['#211629', '#291b33', '#3a2548'],
    caramel: ['#291b12', '#342217', '#4a2f1e'],
    sourdough: ['#242014', '#2e2919', '#423b24'],
    oven_core: ['#2d1215', '#3b171b', '#541e24'],
    astral_meringue: ['#131830', '#1a2142', '#283363'],
    burnt_batch: ['#2b0b0e', '#3a0f14', '#59151d'],
  }
  const pal = biomeColors[fr.biome] || biomeColors.sugarstone
  ctx.fillStyle = '#0c0814'
  ctx.fillRect(0, 0, w, h)

  for (let y = 0; y < grid.length; y++) {
    const row = grid[y]
    for (let x = 0; x < row.length; x++) {
      const ch = row[x]
      const px = x * TILE
      const py = y * TILE
      if (ch === '#') {
        ctx.fillStyle = fr.biome === 'burnt_batch' ? '#4c141c' : '#332445'
        ctx.fillRect(px, py, TILE, TILE)
        ctx.fillStyle = fr.biome === 'burnt_batch' ? '#2a090e' : '#1e142b'
        ctx.fillRect(px + 2, py + 2, TILE - 4, TILE - 4)
      } else {
        ctx.fillStyle = (x + y) % 2 === 0 ? pal[0] : pal[1]
        ctx.fillRect(px, py, TILE, TILE)
        if (ch === '>') {
          ctx.fillStyle = '#38bdf8'
          ctx.fillRect(px + 5, py + 6, TILE - 10, 3)
          ctx.fillRect(px + 8, py + 12, TILE - 13, 3)
          ctx.fillRect(px + 11, py + 18, TILE - 16, 3)
        } else if (ch === 'C') {
          ctx.fillStyle = '#b45309'
          ctx.fillRect(px + 4, py + 7, TILE - 8, TILE - 12)
          ctx.fillStyle = '#ffd24d'
          ctx.fillRect(px + 4, py + 12, TILE - 8, 3)
        } else if (ch === 'S') {
          ctx.fillStyle = '#22c55e'
          ctx.fillRect(px + 9, py + 6, 8, 14)
        } else if (ch === 'F') {
          ctx.fillStyle = '#f97316'
          ctx.fillRect(px + 6, py + 7, TILE - 12, TILE - 12)
        } else if (ch === 'V') {
          ctx.fillStyle = '#ef4444'
          ctx.fillRect(px + 5, py + 5, TILE - 10, TILE - 10)
        } else if (ch === '?') {
          ctx.fillStyle = '#38bdf8'
          ctx.font = 'bold 14px ui-monospace, monospace'
          ctx.textAlign = 'center'
          ctx.fillText('?', px + TILE / 2, py + 18)
        }
      }
    }
  }

  // Draw Enemies
  for (const e of fr.enemies || []) {
    const ex = e.x * TILE
    const ey = e.y * TILE
    ctx.fillStyle = e.is_boss ? '#f43f5e' : e.is_elite ? '#ffd24d' : '#ff6ba9'
    ctx.fillRect(ex + 4, ey + 4, TILE - 8, TILE - 8)
    ctx.fillStyle = '#111827'
    ctx.fillRect(ex + 7, ey + 8, 3, 3)
    ctx.fillRect(ex + TILE - 10, ey + 8, 3, 3)
    // Mini HP bar
    const ratio = Math.max(0, Math.min(1, e.hp / Math.max(1, e.max_hp)))
    ctx.fillStyle = '#1f2937'
    ctx.fillRect(ex + 3, ey + 1, TILE - 6, 3)
    ctx.fillStyle = '#ef4444'
    ctx.fillRect(ex + 3, ey + 1, Math.round((TILE - 6) * ratio), 3)
  }

  // Draw Bot Avatar Hero
  const hx = fr.player_x * TILE
  const hy = fr.player_y * TILE
  const av = props.replay?.avatar
  if (av && Array.isArray(av.grid) && av.grid.length > 0) {
    const rows = av.grid.length
    const cols = av.grid[0].length || 1
    const px = (TILE - 2) / Math.max(rows, cols)
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < av.grid[r].length; c++) {
        const ch = av.grid[r][c]
        if (ch === '.' || ch === ' ') continue
        ctx.fillStyle = av.palette?.[ch] || '#38bdf8'
        ctx.fillRect(Math.floor(hx + 1 + c * px), Math.floor(hy + 1 + r * px), Math.ceil(px), Math.ceil(px))
      }
    }
  } else {
    ctx.fillStyle = '#38bdf8'
    ctx.fillRect(hx + 3, hy + 3, TILE - 6, TILE - 6)
  }

  // Cake Burst Shockwave
  if (fr.burst_fx) {
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.92)'
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.arc(hx + TILE / 2, hy + TILE / 2, TILE * 2.1, 0, Math.PI * 2)
    ctx.stroke()
  }

  // Floating effects
  ctx.font = 'bold 11px ui-monospace, monospace'
  ctx.textAlign = 'center'
  for (const fx of fr.effects || []) {
    ctx.fillStyle = '#000000'
    ctx.fillText(fx.text, fx.x * TILE + TILE / 2 + 1, fx.y * TILE + 8)
    ctx.fillStyle = fx.color || '#ffd24d'
    ctx.fillText(fx.text, fx.x * TILE + TILE / 2, fx.y * TILE + 7)
  }
}

function startLoop() {
  stopLoop()
  if (!playing.value) return
  const intervalMs = Math.max(90, Math.round(480 / speed.value))
  playTimer = globalThis.setInterval(() => {
    if (frameIdx.value >= maxIdx.value) {
      playing.value = false
      stopLoop()
      return
    }
    frameIdx.value++
  }, intervalMs)
}

function stopLoop() {
  if (playTimer) {
    globalThis.clearInterval(playTimer)
    playTimer = null
  }
}

function togglePlay() {
  if (frameIdx.value >= maxIdx.value) frameIdx.value = 0
  playing.value = !playing.value
  if (playing.value) startLoop()
  else stopLoop()
}

function stepBy(delta) {
  playing.value = false
  stopLoop()
  frameIdx.value = Math.max(0, Math.min(maxIdx.value, frameIdx.value + delta))
}

function setSpeed(s) {
  speed.value = s
  if (playing.value) startLoop()
}

watch(() => props.replay, () => {
  frameIdx.value = 0
  playing.value = true
  renderFrame()
  startLoop()
})

watch(frameIdx, () => {
  renderFrame()
  if (currentFrame.value?.burst_fx) chiptune.playSFX('burst')
})

onMounted(() => {
  renderFrame()
  startLoop()
  globalThis.document?.addEventListener('visibilitychange', onVisibilityChange)
})

onUnmounted(() => {
  stopLoop()
  globalThis.document?.removeEventListener('visibilitychange', onVisibilityChange)
  if (isFullscreen.value) toggleFullscreen()
})
</script>

<template>
  <Teleport to="body" :disabled="!isFullscreen">
  <section
    :class="['spectator-tv', { 'is-fullscreen': isFullscreen }]"
    data-testid="auto-delve-spectator"
  >
    <div class="tv-topbar">
      <div>
        <p class="tv-eyebrow">
          📺 SPECTATOR TV · BOT AUTO-DELVE REPLAY · {{ replay.seed_code }}
          <span
            v-if="replay.daily_ranked"
            class="tv-badge badge-gold"
          >DAILY RANKED</span>
          <span
            v-else-if="replay.is_daily"
            class="tv-badge badge-cyan"
          >DAILY PRACTICE</span>
          <span
            v-if="replay.hardcore"
            class="tv-badge badge-crimson"
          >🔥 BURNT BATCH 2×</span>
        </p>
        <h3>{{ replay.player_name }} — Floor {{ currentFrame?.floor || 1 }} ({{ currentFrame?.biome || 'sugarstone' }})</h3>
      </div>
      <div class="tv-top-actions">
        <button
          :disabled="busy"
          class="tv-btn tv-btn-gold"
          data-testid="spectator-rerun-btn"
          type="button"
          @click="emit('run-again', { daily: false, hardcore: Boolean(replay.hardcore) })"
        >
          {{ busy ? 'Simulating…' : '🎲 New Practice Delve' }}
        </button>
        <button
          class="tv-btn"
          data-testid="spectator-fullscreen-btn"
          type="button"
          @click="toggleFullscreen"
        >
          {{ isFullscreen ? '✕ Exit Full' : '⛶ Fullscreen' }}
        </button>
        <button
          class="tv-btn tv-btn-cyan"
          type="button"
          @click="emit('close')"
        >
          ✕ Close TV
        </button>
      </div>
    </div>

    <div class="tv-layout">
      <div class="tv-screen-col">
        <div class="tv-hud-strip">
          <span>❤️ {{ currentFrame?.hp || 0 }}/{{ currentFrame?.max_hp || 0 }}</span>
          <span>⚔️ ATK {{ currentFrame?.atk || 0 }}</span>
          <span>🛡️ DEF {{ currentFrame?.def || 0 }}</span>
          <span>⭐ LVL {{ currentFrame?.level || 1 }}</span>
          <span>🏆 {{ currentFrame?.score || 0 }} pts</span>
          <span>💀 {{ currentFrame?.kills || 0 }} kills</span>
        </div>

        <div class="tv-canvas-bezel">
          <canvas
            ref="canvasRef"
            class="tv-canvas"
          />
        </div>

        <div class="tv-transport">
          <button
            class="tv-btn"
            data-testid="spectator-play-pause"
            type="button"
            @click="togglePlay"
          >
            {{ playing ? '⏸ Pause' : '▶ Play' }}
          </button>
          <button
            class="tv-btn"
            type="button"
            @click="stepBy(-1)"
          >
            ⏮ -1
          </button>
          <button
            class="tv-btn"
            data-testid="spectator-step-btn"
            type="button"
            @click="stepBy(1)"
          >
            ⏭ +1
          </button>
          <div class="tv-speeds">
            <button
              v-for="s in [1, 2, 4]"
              :key="s"
              :class="['tv-speed-btn', { active: speed === s }]"
              :data-testid="'spectator-speed-' + s"
              type="button"
              @click="setSpeed(s)"
            >
              {{ s }}×
            </button>
          </div>
          <input
            :max="maxIdx"
            :value="frameIdx"
            aria-label="Spectator replay scrubber"
            class="tv-scrubber"
            data-testid="spectator-scrubber"
            min="0"
            type="range"
            @input="frameIdx = Number($event.target.value)"
          >
          <span class="tv-frame-count">T{{ frameIdx }}/{{ maxIdx }}</span>
        </div>
      </div>

      <aside class="tv-sidebar">
        <div class="tv-box">
          <p class="tv-box-head">
            🎙️ LIVE 8-BIT COMMENTATOR
          </p>
          <p
            class="tv-live-call"
            data-testid="spectator-commentary"
          >
            {{ currentFrame?.commentary || 'Tuning into Sugar Crypt broadcast…' }}
          </p>
          <ul class="tv-ticker">
            <li
              v-for="fr in tickerHistory"
              :key="fr.turn"
            >
              <span class="tv-turn-tag">T{{ fr.turn }}</span> {{ fr.commentary }}
            </li>
          </ul>
        </div>

        <div class="tv-box">
          <p class="tv-box-head">
            🎒 BOT LOADOUT &amp; FINAL SUMMARY
          </p>
          <p class="tv-gear-line">
            🗡️ <strong>{{ currentFrame?.weapon_name }}</strong> <span :class="['rar', currentFrame?.weapon_rarity]">{{ (currentFrame?.weapon_rarity || 'common').toUpperCase() }}</span>
          </p>
          <p class="tv-gear-line">
            🛡️ <strong>{{ currentFrame?.armor_name }}</strong> <span :class="['rar', currentFrame?.armor_rarity]">{{ (currentFrame?.armor_rarity || 'common').toUpperCase() }}</span>
          </p>
          <div class="tv-summary">
            <strong>{{ replay.summary?.headline }}</strong>
            <p>
              Floors: {{ replay.summary?.floors_reached }} · Kills: {{ replay.summary?.kills }} · Chests: {{ replay.summary?.chests_opened }} · Bursts: {{ replay.summary?.bursts_used }} · Heals: {{ replay.summary?.heals_used }}
            </p>
          </div>
        </div>
      </aside>
    </div>
  </section>
  </Teleport>
</template>

<style scoped>
.spectator-tv { background: #100b1e; border: 0.125rem solid var(--ui-border); border-radius: 0.875rem; padding: 1rem; color: #f8fafc; font-family: var(--font-sans); }
.tv-topbar { display: flex; justify-content: space-between; align-items: center; gap: 0.75rem; flex-wrap: wrap; margin-bottom: 0.85rem; }
.tv-eyebrow { margin: 0 0 0.2rem; font-size: 0.72rem; color: #38bdf8; display: flex; align-items: center; gap: 0.45rem; flex-wrap: wrap; }
.tv-topbar h3 { margin: 0; font-size: 1.05rem; color: #ffd24d; }
.tv-badge { padding: 0.12rem 0.45rem; border-radius: 62.4375rem; font-size: 0.65rem; font-weight: 700; }
.badge-gold { background: rgba(255, 210, 77, 0.2); color: #ffd24d; border: 0.0625rem solid var(--ui-border); }
.badge-cyan { background: rgba(56, 189, 248, 0.18); color: #38bdf8; border: 0.0625rem solid var(--ui-border); }
.badge-crimson { background: rgba(244, 63, 94, 0.25); color: #fda4af; border: 0.0625rem solid var(--ui-border); }
.tv-top-actions { display: flex; gap: 0.45rem; }
.tv-layout { display: grid; grid-template-columns: minmax(0, 1.45fr) minmax(16.25rem, 0.85fr); gap: 1rem; align-items: start; }
@media (max-width: 900px) { .tv-layout { grid-template-columns: 1fr; } }
.tv-hud-strip { display: flex; flex-wrap: wrap; gap: 0.75rem; font-size: 0.78rem; padding: 0.45rem 0.7rem; background: #19112f; border: 0.0625rem solid var(--ui-border); border-radius: 0.5rem; margin-bottom: 0.55rem; color: #e2e8f0; }
.tv-canvas-bezel { background: #070510; border: 0.1875rem solid var(--ui-border); border-radius: 0.625rem; padding: 0.45rem; display: flex; justify-content: center; overflow: auto; }
.tv-canvas { image-rendering: pixelated; max-width: 100%; height: auto; }
.tv-transport { display: flex; align-items: center; gap: 0.45rem; flex-wrap: wrap; margin-top: 0.65rem; padding: 0.5rem 0.65rem; background: #19112f; border: 0.0625rem solid var(--ui-border); border-radius: 0.5rem; }
.tv-btn { background: #261b47; color: #f8fafc; border: 0.0625rem solid var(--ui-border); border-radius: 0.4375rem; padding: 0.35rem 0.65rem; cursor: pointer; font-family: inherit; font-size: 0.76rem; }
.tv-btn:hover { border-color: var(--ui-border); }
.tv-btn-gold { background: #422b12; border-color: var(--ui-border); color: #ffd24d; }
.tv-btn-cyan { background: #0e2e42; border-color: var(--ui-border); color: #bae6fd; }
.tv-speeds { display: inline-flex; gap: 0.25rem; }
.tv-speed-btn { background: #1b1334; color: #cbd5e1; border: 0.0625rem solid var(--ui-border); border-radius: 0.375rem; padding: 0.25rem 0.45rem; cursor: pointer; font-size: 0.72rem; }
.tv-speed-btn.active { background: #ff6ba9; color: #12091b; border-color: var(--ui-border); font-weight: 700; }
.tv-scrubber { flex: 1; min-width: 6.875rem; accent-color: #38bdf8; }
.tv-frame-count { font-size: 0.74rem; color: #94a3b8; }
.tv-sidebar { display: flex; flex-direction: column; gap: 0.75rem; }
.tv-box { background: #161029; border: 0.0625rem solid var(--ui-border); border-radius: 0.625rem; padding: 0.75rem; }
.tv-box-head { margin: 0 0 0.45rem; font-size: 0.7rem; letter-spacing: 0.08em; color: #38bdf8; }
.tv-live-call { margin: 0 0 0.6rem; padding: 0.5rem 0.6rem; background: #21163d; border-left: 0.1875rem solid var(--ui-border); border-radius: 0.375rem; font-size: 0.82rem; color: #fef08a; }
.tv-ticker { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 0.35rem; font-size: 0.72rem; color: #cbd5e1; max-height: 10.625rem; overflow-y: auto; }
.tv-turn-tag { color: #38bdf8; font-weight: 700; margin-right: 0.25rem; }
.tv-gear-line { margin: 0.25rem 0; font-size: 0.76rem; }
.rar { padding: 0.08rem 0.35rem; border-radius: 0.25rem; font-size: 0.64rem; margin-left: 0.3rem; }
.rar.common { background: #334155; color: #e2e8f0; }
.rar.magic { background: #1d4ed8; color: #dbeafe; }
.rar.legendary { background: #b45309; color: #fef08a; }
.tv-summary { margin-top: 0.6rem; padding-top: 0.55rem; border-top: 0.0625rem dashed var(--ui-border); font-size: 0.75rem; color: #e2e8f0; }
.tv-summary p { margin: 0.35rem 0 0; color: #94a3b8; }

.spectator-tv.is-fullscreen {
  position: fixed;
  inset: 0;
  z-index: 85;
  width: 100vw;
  height: 100vh;
  width: 100dvw;
  height: 100dvh;
  overflow-y: auto;
  padding: max(0.75rem, env(safe-area-inset-top)) max(0.75rem, env(safe-area-inset-right)) max(0.75rem, env(safe-area-inset-bottom)) max(0.75rem, env(safe-area-inset-left));
  box-sizing: border-box;
  border-radius: 0;
}
.tv-canvas {
  max-width: 100%;
  height: auto;
}
@media (max-width: 900px), (pointer: coarse) {
  .tv-btn {
    min-height: 44px;
    min-width: 44px;
  }
  .tv-transport {
    flex-wrap: wrap;
    gap: 0.45rem;
  }
}

</style>
