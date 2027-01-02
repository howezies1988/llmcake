<script setup>
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { chiptune, TRACK_GROUPS } from '../audio/chiptune.js'

const expanded = ref(false)
const state = ref(chiptune.getState())
let unsub = null

const GROUP_LABELS = { Crypt: 'Sugar Crypt', MUD: 'Crumb Zero', Arcade: 'Arcade' }

const modeLabel = computed(() => (state.value.manualLock ? 'LOCKED' : 'AUTO CONTEXT'))
const contextBadge = computed(() => {
  const game = state.value.contextGame
  const ctx = state.value.contextName
  if (!ctx) return ''
  const names = { crypt: 'Crypt', mud: 'MUD', lobby: 'Arcade' }
  return (names[game] || game) + ' · ' + ctx.replace(/_/g, ' ')
})

onMounted(() => {
  unsub = chiptune.subscribe((st) => {
    state.value = st
  })
})

onUnmounted(() => {
  if (unsub) unsub()
})

function onTogglePlay() {
  chiptune.togglePlay()
}

function onToggleMute() {
  chiptune.setMuted(!state.value.muted)
}

function onVolumeChange(e) {
  chiptune.setVolume(Number(e.target.value))
}

function onToggleAuto() {
  chiptune.toggleAutoContext()
}
</script>

<template>
  <div
    class="jukebox-wrap"
    data-testid="chiptune-jukebox"
  >
    <div class="jukebox-pill">
      <div
        aria-hidden="true"
        class="mini-eq"
      >
        <span
          v-for="(lvl, idx) in state.eqLevels.slice(0, 5)"
          :key="idx"
          :style="{ height: Math.max(18, state.playing && !state.muted ? lvl : 16) + '%', background: state.track?.accent || '#38bdf8' }"
          class="eq-bar"
        />
      </div>
      <button
        aria-label="Previous chiptune track"
        class="jb-icon-btn"
        data-testid="jukebox-prev-btn"
        type="button"
        @click="chiptune.prevTrack()"
      >
        ⏮
      </button>
      <button
        :aria-label="state.playing ? 'Pause chiptune jukebox' : 'Play chiptune jukebox'"
        class="jb-icon-btn jb-play"
        data-testid="jukebox-play-btn"
        type="button"
        @click="onTogglePlay"
      >
        {{ state.playing ? '⏸' : '▶' }}
      </button>
      <button
        aria-label="Next chiptune track"
        class="jb-icon-btn"
        data-testid="jukebox-next-btn"
        type="button"
        @click="chiptune.nextTrack()"
      >
        ⏭
      </button>
      <button
        class="jb-meta-btn"
        data-testid="jukebox-expand-btn"
        type="button"
        @click="expanded = !expanded"
      >
        <span class="jb-title">{{ state.track?.short || state.track?.title || 'Arcade Lobby' }}</span>
        <span class="jb-bpm">{{ state.track?.bpm || 104 }} BPM · {{ state.manualLock ? '🔒 Locked' : '⟳ Auto' }} {{ expanded ? '▲' : '▼' }}</span>
      </button>
      <button
        :aria-label="state.muted ? 'Unmute audio' : 'Mute audio'"
        class="jb-icon-btn"
        data-testid="audio-mute-btn"
        type="button"
        @click="onToggleMute"
      >
        {{ state.muted ? '🔇' : '🔊' }}
      </button>
    </div>

    <div
      v-if="expanded"
      class="jukebox-deck"
      data-testid="jukebox-deck"
    >
      <div class="jb-deck-head">
        <div class="jb-now-wrap">
          <p class="jb-eyebrow">
            NOW PLAYING · 8-BIT CHIPTUNE · PURE WEB AUDIO SYNTH
          </p>
          <strong class="jb-now">{{ state.track?.title }}</strong>
          <div class="jb-badges">
            <span
              :style="{ borderColor: state.track?.accent || '#38bdf8', color: state.track?.accent || '#38bdf8' }"
              class="jb-badge"
            >{{ state.track?.game }}</span>
            <span class="jb-badge jb-badge-mood">{{ state.track?.mood }} · {{ state.track?.bpm }} BPM</span>
            <span
              v-if="contextBadge"
              class="jb-badge jb-badge-ctx"
              data-testid="jukebox-context-badge"
            >Context: {{ contextBadge }}</span>
          </div>
        </div>
        <label class="jb-vol-label">
          VOL
          <input
            :value="state.volume"
            aria-label="8-bit synthesizer volume"
            class="jb-vol-slider"
            max="1"
            min="0"
            step="0.05"
            type="range"
            @input="onVolumeChange"
          >
        </label>
      </div>

      <div class="jb-controls">
        <button
          aria-label="Previous chiptune track"
          class="jb-icon-btn"
          type="button"
          @click="chiptune.prevTrack()"
        >
          ⏮ Prev
        </button>
        <button
          :aria-label="state.playing ? 'Pause chiptune jukebox' : 'Play chiptune jukebox'"
          class="jb-icon-btn jb-play"
          type="button"
          @click="onTogglePlay"
        >
          {{ state.playing ? '⏸ Pause' : '▶ Play' }}
        </button>
        <button
          aria-label="Next chiptune track"
          class="jb-icon-btn"
          type="button"
          @click="chiptune.nextTrack()"
        >
          Next ⏭
        </button>
        <button
          aria-label="Shuffle to a random chiptune track"
          class="jb-icon-btn"
          data-testid="jukebox-shuffle-btn"
          type="button"
          @click="chiptune.shuffleTrack()"
        >
          🔀 Shuffle
        </button>
        <button
          :aria-pressed="!state.manualLock"
          :class="['jb-mode-pill', state.manualLock ? 'is-locked' : 'is-auto']"
          :title="state.manualLock ? 'Manual Lock: your song choice stays until you switch back to Auto Context' : 'Auto Context: music follows the game (floors, bosses, night, siege…)'"
          data-testid="jukebox-auto-toggle"
          type="button"
          @click="onToggleAuto"
        >
          {{ state.manualLock ? '🔒' : '⟳' }} {{ modeLabel }}
        </button>
      </div>
      <p
        v-if="state.manualLock"
        class="jb-mode-hint"
      >
        Manual Lock is on — game context changes won't switch songs. Tap <strong>Locked</strong> to return to Auto Context<span v-if="state.contextTrackTitle"> ({{ state.contextTrackTitle }})</span>.
      </p>

      <div
        aria-hidden="true"
        class="jb-visualizer"
      >
        <span
          v-for="(lvl, idx) in state.eqLevels"
          :key="idx"
          :style="{ height: Math.max(12, state.playing && !state.muted ? lvl : 12) + '%', background: state.track?.accent || '#38bdf8' }"
          class="jb-vis-bar"
        />
      </div>

      <div
        v-for="group in TRACK_GROUPS"
        :key="group.game"
        class="jb-group"
      >
        <p class="jb-group-label">
          <span :class="['jb-group-badge', 'jb-group-' + group.game.toLowerCase()]">{{ group.game }}</span>
          {{ GROUP_LABELS[group.game] }}
        </p>
        <div class="jb-track-grid">
          <button
            v-for="tr in group.tracks"
            :key="tr.id"
            :class="['jb-track-chip', { active: state.trackId === tr.id }]"
            :data-testid="'jukebox-track-' + tr.id"
            :title="tr.title + ' — ' + tr.subtitle"
            type="button"
            @click="chiptune.pickTrack(tr.id)"
          >
            <span
              :style="{ background: tr.accent }"
              class="jb-dot"
            />
            <span class="jb-chip-text">
              <span class="jb-chip-title">{{ tr.short }}</span>
              <small>{{ tr.mood }}</small>
            </span>
            <small class="jb-chip-bpm">{{ tr.bpm }}</small>
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.jukebox-wrap { position: relative; display: flex; flex-direction: column; align-items: flex-end; }
.jukebox-pill { display: inline-flex; align-items: center; gap: 0.35rem; padding: 0.25rem 0.55rem; border-radius: 0.625rem; background: #140f24; border: 0.0625rem solid var(--ui-border); color: #f8fafc; font-family: var(--font-sans); }
.mini-eq { display: inline-flex; align-items: flex-end; gap: 0.125rem; height: 1.125rem; width: 1.375rem; padding: 0 0.125rem; }
.eq-bar { width: 0.1875rem; border-radius: 0.0625rem; transition: height 90ms linear; }
.jb-icon-btn { background: #23193f; color: #e2e8f0; border: 0.0625rem solid var(--ui-border); border-radius: 0.375rem; padding: 0.2rem 0.42rem; cursor: pointer; font-size: 0.78rem; line-height: 1; white-space: nowrap; }
.jb-icon-btn:hover { background: #312358; border-color: var(--ui-border); }
.jb-play { background: #2e1d52; color: #ffd24d; }
.jb-meta-btn { display: flex; flex-direction: column; align-items: flex-start; background: transparent; border: none; color: #f8fafc; cursor: pointer; padding: 0 0.3rem; text-align: left; }
.jb-title { font-size: 0.76rem; font-weight: 700; color: #ffd24d; line-height: 1.1; }
.jb-bpm { font-size: 0.64rem; color: #94a3b8; line-height: 1.1; }
.jukebox-deck { position: absolute; top: calc(100% + 0.45rem); right: 0; z-index: 60; width: 28.75rem; max-width: 92vw; max-height: 78vh; overflow-y: auto; background: #120c22; border: 0.125rem solid var(--ui-border); border-radius: 0.75rem; padding: 0.85rem; box-shadow: var(--ui-card-shadow); font-family: var(--font-sans); color: #f1f5f9; }
.jb-deck-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 0.6rem; margin-bottom: 0.55rem; }
.jb-now-wrap { min-width: 0; }
.jb-eyebrow { margin: 0 0 0.15rem; font-size: 0.6rem; letter-spacing: 0.08em; color: #38bdf8; }
.jb-now { display: block; font-size: 0.86rem; color: #ffd24d; }
.jb-badges { display: flex; flex-wrap: wrap; gap: 0.3rem; margin-top: 0.3rem; }
.jb-badge { font-size: 0.6rem; letter-spacing: 0.04em; padding: 0.08rem 0.38rem; border: 0.0625rem solid var(--ui-border); border-radius: 62.4375rem; text-transform: uppercase; }
.jb-badge-mood { color: #cbd5e1; border-color: var(--ui-border); text-transform: none; }
.jb-badge-ctx { color: #a5f3fc; border-color: var(--ui-border); text-transform: none; }
.jb-vol-label { display: flex; align-items: center; gap: 0.35rem; font-size: 0.68rem; color: #cbd5e1; white-space: nowrap; flex-shrink: 0; }
.jb-vol-slider { width: 4.875rem; accent-color: #ff6ba9; }
.jb-controls { display: flex; flex-wrap: wrap; align-items: center; gap: 0.35rem; margin-bottom: 0.5rem; }
.jb-mode-pill { margin-left: auto; font-family: inherit; font-size: 0.64rem; letter-spacing: 0.06em; padding: 0.22rem 0.55rem; border-radius: 62.4375rem; cursor: pointer; border: 0.0625rem solid; }
.jb-mode-pill.is-auto { color: #86efac; border-color: var(--ui-border); background: #0b2417; }
.jb-mode-pill.is-locked { color: #fcd34d; border-color: var(--ui-border); background: #2a1d07; }
.jb-mode-hint { margin: 0 0 0.5rem; font-size: 0.64rem; color: #94a3b8; line-height: 1.35; }
.jb-mode-hint strong { color: #fcd34d; }
.jb-visualizer { display: grid; grid-template-columns: repeat(12, 1fr); align-items: end; gap: 0.25rem; height: 2.625rem; padding: 0.35rem 0.45rem; background: #090613; border: 0.0625rem solid var(--ui-border); border-radius: 0.5rem; margin-bottom: 0.65rem; }
.jb-vis-bar { width: 100%; border-radius: 0.125rem 0.125rem 0 0; transition: height 85ms linear; }
.jb-group { margin-bottom: 0.55rem; }
.jb-group-label { display: flex; align-items: center; gap: 0.4rem; margin: 0 0 0.3rem; font-size: 0.66rem; color: #cbd5e1; letter-spacing: 0.04em; }
.jb-group-badge { font-size: 0.58rem; padding: 0.05rem 0.35rem; border-radius: 0.25rem; font-weight: 700; }
.jb-group-crypt { background: #4a1533; color: #ff9ac7; }
.jb-group-mud { background: #0f3320; color: #86efac; }
.jb-group-arcade { background: #0c2a3d; color: #7dd3fc; }
.jb-track-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.4rem; }
.jb-track-chip { display: flex; align-items: center; gap: 0.4rem; padding: 0.36rem 0.55rem; border-radius: 0.5rem; background: #1c1433; border: 0.0625rem solid var(--ui-border); color: #e2e8f0; cursor: pointer; font-size: 0.74rem; text-align: left; min-width: 0; }
.jb-track-chip:hover { border-color: var(--ui-border); }
.jb-chip-text { display: flex; flex-direction: column; min-width: 0; line-height: 1.15; }
.jb-chip-title { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.jb-chip-text small { color: #94a3b8; font-size: 0.6rem; }
.jb-chip-bpm { margin-left: auto; color: #94a3b8; font-size: 0.64rem; }
.jb-track-chip.active { border-color: var(--ui-border); background: #2b1d4d; color: #ffffff; }
.jb-dot { width: 0.5rem; height: 0.5rem; border-radius: 62.4375rem; flex-shrink: 0; }

@media (max-width: 900px), (pointer: coarse) {
  .jukebox-wrap button {
    min-height: 44px;
    min-width: 44px;
  }
}


/* Phones: keep the track name on one line instead of breaking it letter by letter */
@media (max-width: 640px), (pointer: coarse) {
  .jukebox-pill { flex-wrap: wrap; max-width: 100%; row-gap: 0.35rem; }
  .jb-meta-btn { flex: 1 1 auto; min-width: max-content; }
  .jb-title, .jb-bpm { white-space: nowrap; }
}
</style>
