<script setup>
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import {
  getBots,
  getCartridgeAwards,
  getCartridgeLeaderboard,
  getCartridges,
  getCartridgeSession,
  getDailyChallenge,
  getMilestones,
  isStaticMode,
  postCartridgeExpand,
  postCartridgeSession,
  postCartridgeUnlock,
  postDungeonAutoDelve,
} from '../adapters/api.js'
import { chiptune } from '../audio/chiptune.js'
import { sliceLedger, slicesLabel } from '../domain/sliceLedger.js'
import AutoDelveSpectator from './AutoDelveSpectator.vue'
import BakeryMudTerminal from './BakeryMudTerminal.vue'
import ChiptuneJukebox from './ChiptuneJukebox.vue'
import LoreCodexModal from './LoreCodexModal.vue'
import SugarCryptGame from './SugarCryptGame.vue'

const props = defineProps({
  embedded: { type: Boolean, default: false },
  botId: { type: String, default: 'default' },
  botName: { type: String, default: '' },
})

const emit = defineEmits(['close', 'balance-changed'])

const loading = ref(true)
const error = ref('')
const slicesEarned = ref(0)
const walletBalance = ref(0)
const cartridges = ref([])
const avatarPresets = ref([])
const expansionTracks = ref([])
const mudExpansionTracks = ref([])
const loreChapters = ref([])
const selectedAvatarId = ref('baker-knight')
const playerName = ref('Bimble')
const hiddenDiscovered = ref(false)
const secretToast = ref('')
const showLoreModal = ref(false)
const maxFloorSeen = ref(1)

const activeSession = ref(null)
const leaderboard = ref([])
const awards = ref([])
const awardsUnlocked = ref(0)
const awardsTotal = ref(0)
const awardsStats = ref({})
const storageError = ref('')
const savedSessions = ref({})
const dungeonBestScore = ref(0)
const mudBestScore = ref(0)
let unsubscribeStorageErr = null
const leaderboardCartridgeId = ref('dungeon-crawler')
const busyId = ref('')
const botsList = ref([])
const milestonesData = ref({ milestones: [], release_cakes: 0, bug_squash_tarts: 0 })
const dailyData = ref(null)
const seedCodeInput = ref('')
const expandBusyId = ref('')

const previewCanvasRef = ref(null)
const hardcoreUnlocked = ref(false)
const hardcoreEnabled = ref(false)
const cryptDifficulty = ref('standard')
const cryptDifficulties = [
  { id: 'casual', label: 'Casual', mult: '0.75x' },
  { id: 'standard', label: 'Standard', mult: '1x' },
  { id: 'nightmare', label: 'Nightmare', mult: '1.5x' },
  { id: 'burnt_batch', label: 'Burnt Batch', mult: '2x' },
]
function cryptDifficultyPayload() {
  return hardcoreEnabled.value ? 'burnt_batch' : cryptDifficulty.value
}
function cryptDifficultyActive(id) {
  if (hardcoreEnabled.value || cryptDifficulty.value === 'burnt_batch') return id === 'burnt_batch'
  return cryptDifficulty.value === id
}
function pickCryptDifficulty(id) {
  cryptDifficulty.value = id
  if (id !== 'burnt_batch') hardcoreEnabled.value = false
}

const expansionToast = ref('')
let expansionToastTimer = null
const expandConfirmKey = ref('')
let expandConfirmTimer = null

function clearExpandConfirm() {
  expandConfirmKey.value = ''
  if (expandConfirmTimer !== null) {
    globalThis.clearTimeout(expandConfirmTimer)
    expandConfirmTimer = null
  }
}

// Two-click confirmation for spending slices on an expansion tier.
function confirmExpand(key, run) {
  if (expandConfirmKey.value !== key) {
    clearExpandConfirm()
    expandConfirmKey.value = key
    expandConfirmTimer = globalThis.setTimeout(() => {
      expandConfirmKey.value = ''
      expandConfirmTimer = null
    }, 4000)
    return
  }
  clearExpandConfirm()
  run()
}

function showExpansionToast(game, track) {
  const tier = track && typeof track.tier === 'number' ? track.tier : ''
  expansionToast.value = `🎉 ${game} expansion unlocked: ${track ? track.name : 'track'}${tier !== '' ? ' · Tier ' + tier : ''}! It applies starting on your next run.`
  if (expansionToastTimer !== null) globalThis.clearTimeout(expansionToastTimer)
  expansionToastTimer = globalThis.setTimeout(() => {
    expansionToast.value = ''
    expansionToastTimer = null
  }, 6000)
}

const activeReplay = ref(null)
const autoDelveBusy = ref(false)

let typedBuffer = ''
const KONAMI = ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'b', 'a']
let konamiIdx = 0

const totalExpansionTiers = computed(() =>
  expansionTracks.value.reduce((sum, t) => sum + (t.tier || 0), 0),
)

const mudVisible = computed(() =>
  cartridges.value.some((c) => c.id === 'hidden-mud'),
)

const selectedAvatar = computed(() => {
  return avatarPresets.value.find((a) => a.id === selectedAvatarId.value) || avatarPresets.value[0] || null
})

const previewASCII = computed(() => {
  const av = selectedAvatar.value
  if (!av || !Array.isArray(av.grid)) return ''
  const ramp = '@#%*+=-:.'
  return av.grid.map((row) => {
    let out = ''
    for (const ch of row) {
      if (ch === '.' || ch === ' ') {
        out += '  '
      } else {
        const hex = av.palette?.[ch] || '#ffffff'
        const r = Number.parseInt(hex.slice(1, 3), 16) || 128
        const g = Number.parseInt(hex.slice(3, 5), 16) || 128
        const b = Number.parseInt(hex.slice(5, 7), 16) || 128
        const lum = Math.round((299 * r + 587 * g + 114 * b) / 1000)
        const idx = Math.max(0, Math.min(ramp.length - 1, Math.floor((lum * (ramp.length - 1)) / 255)))
        out += ramp[idx] + ramp[idx]
      }
    }
    return out
  }).join('\n')
})

function drawAvatarPreview() {
  const canvas = previewCanvasRef.value
  const av = selectedAvatar.value
  if (!canvas || !av || !Array.isArray(av.grid)) return
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.imageSmoothingEnabled = false
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  ctx.fillStyle = '#18111c'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  const rows = av.grid.length
  const cols = av.grid[0].length || 12
  const px = Math.floor(Math.min(canvas.width / cols, canvas.height / rows))
  const ox = Math.floor((canvas.width - cols * px) / 2)
  const oy = Math.floor((canvas.height - rows * px) / 2)
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < av.grid[r].length; c++) {
      const ch = av.grid[r][c]
      if (ch === '.' || ch === ' ') continue
      ctx.fillStyle = av.palette?.[ch] || '#ffffff'
      ctx.fillRect(ox + c * px, oy + r * px, px, px)
    }
  }
}

async function refreshSavedSessions() {
  if (!isStaticMode) return
  try {
    const mod = await import('../adapters/arcadeWasm.js')
    savedSessions.value = mod.getSavedArcadeSessions()
    storageError.value = mod.getArcadeStorageError() || ''
  } catch {
    // ignore
  }
}

async function loadPersonalBests() {
  try {
    const [dEntries, mEntries] = await Promise.all([
      getCartridgeLeaderboard('dungeon-crawler'),
      getCartridgeLeaderboard('hidden-mud'),
    ])
    dungeonBestScore.value = dEntries.reduce((m, e) => Math.max(m, Number(e.score) || 0), 0)
    mudBestScore.value = mEntries.reduce((m, e) => Math.max(m, Number(e.score) || 0), 0)
  } catch {
    // ignore
  }
}

async function loadCatalog() {
  loading.value = true
  error.value = ''
  try {
    if (props.botName && (!playerName.value || playerName.value === 'Bimble')) {
      playerName.value = props.botName
    }
    const data = await getCartridges(hiddenDiscovered.value, props.botId)
    slicesEarned.value = data.slices_earned
    walletBalance.value = typeof data.wallet_balance === 'number' ? data.wallet_balance : data.slices_earned
    cartridges.value = data.cartridges
    avatarPresets.value = data.avatar_presets || []
    expansionTracks.value = data.expansion_tracks || []
    mudExpansionTracks.value = data.mud_expansion_tracks || []
    loreChapters.value = data.lore_chapters || []
    if (!selectedAvatarId.value && avatarPresets.value.length > 0) {
      selectedAvatarId.value = avatarPresets.value[0].id
    }
    await Promise.all([loadLeaderboard(leaderboardCartridgeId.value), loadAwards(), loadPersonalBests(), refreshSavedSessions()])
  } catch {
    error.value = 'Could not load Cartridge Arcade catalog.'
  } finally {
    loading.value = false
  }
}

async function loadV6Panels() {
  try {
    const [b, m, d] = await Promise.all([getBots(), getMilestones(), getDailyChallenge()])
    botsList.value = Array.isArray(b?.bots) ? b.bots : []
    milestonesData.value = m || { milestones: [], release_cakes: 0, bug_squash_tarts: 0 }
    dailyData.value = d || null
  } catch {
    // non-fatal
  }
}

async function onLaunchDaily(cartId) {
  busyId.value = cartId + '-daily'
  error.value = ''
  try {
    const res = await postCartridgeSession(cartId, {
      player_name: playerName.value.trim() || 'Bimble',
      avatar_id: selectedAvatarId.value,
      daily: true,
      ...(cartId === 'dungeon-crawler' ? { difficulty: cryptDifficultyPayload(), hardcore: hardcoreEnabled.value } : {}),
    })
    if (!res.ok) {
      error.value = res.reason || 'Could not start daily challenge.'
      return
    }
    chiptune.playSFX('cartridge_insert')
    activeSession.value = res.session
    loadV6Panels()
  } finally {
    busyId.value = ''
  }
}

async function onLaunchSeedCode() {
  const code = seedCodeInput.value.trim().toUpperCase()
  if (!code) return
  const cartId = code.startsWith('CRUMB-') ? 'hidden-mud' : 'dungeon-crawler'
  busyId.value = 'seed'
  error.value = ''
  try {
    const res = await postCartridgeSession(cartId, {
      player_name: playerName.value.trim() || 'Bimble',
      avatar_id: selectedAvatarId.value,
      seed_code: code,
    })
    if (!res.ok) {
      error.value = res.reason || 'Invalid seed code. Use CRYPT-XXXX-XXXX or CRUMB-XXXX-XXXX.'
      return
    }
    chiptune.playSFX('cartridge_insert')
    activeSession.value = res.session
  } finally {
    busyId.value = ''
  }
}

async function loadAwards() {
  const data = await getCartridgeAwards()
  awards.value = data.awards || []
  awardsStats.value = data.stats || {}
  awardsUnlocked.value = data.unlocked_count || 0
  awardsTotal.value = data.total_count || awards.value.length
}

async function loadLeaderboard(id) {
  leaderboardCartridgeId.value = id
  leaderboard.value = await getCartridgeLeaderboard(id)
}

async function onUnlock(cart) {
  busyId.value = cart.id
  error.value = ''
  try {
    const res = await postCartridgeUnlock(cart.id, props.botId)
    if (!res.ok) {
      error.value = res.reason || 'Need more cake slices to unlock this cartridge.'
      return
    }
    chiptune.playSFX('level_up')
    await loadCatalog()
  } finally {
    busyId.value = ''
  }
}

async function onExpandMud(track) {
  if (!track || expandBusyId.value) return
  expandBusyId.value = track.id
  error.value = ''
  try {
    const res = await postCartridgeExpand('hidden-mud', track.id, props.botId)
    if (!res.ok) {
      error.value = res.reason || 'Could not expand Crumb Zero yet.'
      return
    }
    chiptune.playSFX('level_up')
    walletBalance.value = res.data.wallet_balance ?? walletBalance.value
    mudExpansionTracks.value = res.data.mud_expansion_tracks || []
    showExpansionToast('Crumb Zero', mudExpansionTracks.value.find((t) => t.id === track.id))
    emit('balance-changed')
    loadAwards()
  loadV6Panels()
  } finally {
    expandBusyId.value = ''
  }
}

async function onExpandDungeon(track) {
  expandBusyId.value = track.id
  error.value = ''
  try {
    const res = await postCartridgeExpand('dungeon-crawler', track.id, props.botId)
    if (!res.ok) {
      error.value = res.reason || 'Could not expand dungeon.'
      return
    }
    chiptune.playSFX('level_up')
    walletBalance.value = res.data.wallet_balance
    expansionTracks.value = res.data.expansion_tracks || []
    showExpansionToast('Sugar Crypt', expansionTracks.value.find((t) => t.id === track.id))
    loadAwards()
    emit('balance-changed')
  } finally {
    expandBusyId.value = ''
  }
}

async function onInsertCartridge(cartId, { practice = false } = {}) {
  busyId.value = practice ? cartId + '-practice' : cartId
  error.value = ''
  try {
    const payload = {
      player_name: playerName.value.trim() || props.botName || 'Bimble',
      bot_id: props.botId || undefined,
      avatar_id: selectedAvatarId.value,
      practice: Boolean(practice),
    }
    if (cartId === 'dungeon-crawler' && hardcoreEnabled.value && !practice) {
      payload.hardcore = true
    }
    if (cartId === 'dungeon-crawler') {
      payload.difficulty = practice ? 'standard' : cryptDifficultyPayload()
    }
    const res = await postCartridgeSession(cartId, payload, props.botId)
    if (!res.ok) {
      error.value = res.reason || 'Could not start cartridge session.'
      return
    }
    chiptune.playSFX('cartridge_insert')
    activeSession.value = res.session
    refreshSavedSessions()
  } finally {
    busyId.value = ''
  }
}

async function onResumeCartridge(cartId) {
  const sid = savedSessions.value && savedSessions.value[cartId]
  if (!sid) return
  busyId.value = cartId + '-resume'
  error.value = ''
  try {
    const res = await getCartridgeSession(cartId, sid)
    if (!res.ok || !res.session) {
      error.value = res.reason || 'Saved run is no longer available.'
      return
    }
    chiptune.playSFX('cartridge_insert')
    activeSession.value = res.session
  } finally {
    busyId.value = ''
  }
}

function onSessionUpdate(sess) {
  activeSession.value = sess
  const fl = sess?.state?.floor || 1
  if (fl > maxFloorSeen.value) maxFloorSeen.value = fl
}

async function revealHiddenMud(triggerLabel) {
  if (isStaticMode && slicesEarned.value < 10) return
  if (hiddenDiscovered.value) return
  hiddenDiscovered.value = true
  chiptune.playSFX('shrine')
  secretToast.value = 'SECRET CARTRIDGE DISCOVERED (' + triggerLabel + '): THE BAKERY BELOW unlocked in slot!'
  await loadCatalog()
}

function unlockHardcoreMode(codeLabel) {
  hardcoreUnlocked.value = true
  hardcoreEnabled.value = true
  chiptune.playSFX('award')
  chiptune.selectTrack('burnt_batch')
  secretToast.value = '🔥 90s CHEAT DETECTED (' + codeLabel + '): BURNT BATCH HARDCORE MODE UNLOCKED — Permadeath, Cursed Sweets (+35% HP/+25% ATK), 2× Score & 2 Mythic Awards!'
}

async function onLaunchAutoDelve(opts = {}) {
  autoDelveBusy.value = true
  error.value = ''
  try {
    const res = await postDungeonAutoDelve({
      player_name: playerName.value.trim() || 'Bimble',
      bot_id: (playerName.value.trim() || 'bimble').toLowerCase().replace(/\s+/g, '-'),
      avatar_id: selectedAvatarId.value,
      daily: Boolean(opts.daily),
      hardcore: typeof opts.hardcore === 'boolean' ? opts.hardcore : hardcoreEnabled.value,
      difficulty: (typeof opts.hardcore === 'boolean' ? opts.hardcore : hardcoreEnabled.value) ? 'burnt_batch' : cryptDifficulty.value,
      max_turns: 96,
    })
    if (!res.ok) {
      error.value = res.reason || 'Could not run Bot Auto-Delve.'
      return
    }
    activeSession.value = null
    activeReplay.value = res.replay
    chiptune.playSFX('cartridge_insert')
    chiptune.selectTrack(res.replay.hardcore ? 'burnt_batch' : 'sugar_crypt')
    loadAwards()
  } finally {
    autoDelveBusy.value = false
  }
}

function onExitGame() {
  const prevId = activeSession.value?.cartridge_id || 'dungeon-crawler'
  activeSession.value = null
  chiptune.startTrack('lobby')
  loadLeaderboard(prevId)
  loadAwards()
  loadPersonalBests()
  refreshSavedSessions()
}

function onGlobalKeyDown(e) {
  if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return
  if (activeSession.value) return

  if (e.key.toLowerCase() === 'l') {
    e.preventDefault()
    showLoreModal.value = !showLoreModal.value
    return
  }

  const expected = KONAMI[konamiIdx]
  if (e.key === expected || e.key.toLowerCase() === expected) {
    konamiIdx++
    if (konamiIdx === KONAMI.length) {
      konamiIdx = 0
      revealHiddenMud('KONAMI CODE')
    }
  } else {
    konamiIdx = 0
  }

  if (e.key.length === 1) {
    typedBuffer = (typedBuffer + e.key.toLowerCase()).slice(-8)
    if (typedBuffer.endsWith('xyzzy')) {
      typedBuffer = ''
      revealHiddenMud('XYZZY')
    } else if (typedBuffer.endsWith('mud')) {
      typedBuffer = ''
      revealHiddenMud('MUD')
    } else if (typedBuffer.endsWith('iddqd')) {
      typedBuffer = ''
      unlockHardcoreMode('IDDQD')
    } else if (typedBuffer.endsWith('idkfa')) {
      typedBuffer = ''
      unlockHardcoreMode('IDKFA')
    }
  }
}

watch(selectedAvatar, () => drawAvatarPreview(), { flush: 'post' })

const resetClock = ref(Date.now())
let resetClockTimer = null
let lastResetRefresh = ''

const nextResetLabel = computed(() => {
  const at = Date.parse(dailyData.value?.next_reset_at || '')
  if (!Number.isFinite(at)) return ''
  const totalMinutes = Math.max(0, Math.ceil((at - resetClock.value) / 60000))
  return 'Next reset in ' + Math.floor(totalMinutes / 60) + 'h ' + (totalMinutes % 60) + 'm'
})

onMounted(() => {
  resetClockTimer = globalThis.setInterval(() => {
    resetClock.value = Date.now()
    const reset = dailyData.value?.next_reset_at
    if (reset && Date.parse(reset) <= resetClock.value && lastResetRefresh !== reset) {
      lastResetRefresh = reset
      loadV6Panels()
    }
  }, 15000)
})

watch(() => props.botId, () => {
  if (!activeSession.value) loadCatalog()
})

onMounted(async () => {
  if (isStaticMode) {
    import('../adapters/arcadeWasm.js').then((mod) => {
      storageError.value = mod.getArcadeStorageError() || ''
      unsubscribeStorageErr = mod.onArcadeStorageError((msg) => {
        storageError.value = msg || ''
      })
    }).catch(() => {})
  }
  await Promise.all([loadCatalog(), loadV6Panels()])
  drawAvatarPreview()
  globalThis.window.addEventListener('keydown', onGlobalKeyDown)
})

onUnmounted(() => {
  if (resetClockTimer !== null) globalThis.clearInterval(resetClockTimer)
  globalThis.window.removeEventListener('keydown', onGlobalKeyDown)
  chiptune.stopTrack()
  clearExpandConfirm()
  if (expansionToastTimer !== null) globalThis.clearTimeout(expansionToastTimer)
  if (unsubscribeStorageErr) unsubscribeStorageErr()
})
</script>

<template>
  <section
    :class="['arcade-cabinet', { 'is-playing': Boolean(activeSession || activeReplay) }]"
    data-testid="cartridge-arcade"
  >
    <header class="cabinet-bezel">
      <div class="bezel-title">
        <p class="eyebrow">
          LLMCAKE · 8-BIT CARTRIDGE ARCADE
        </p>
        <h2>Insert Cartridge &amp; Play Your Cake</h2>
      </div>

      <div class="bezel-controls">
        <button
          v-if="!isStaticMode || slicesEarned >= 10"
          :title="hiddenDiscovered ? 'Secret MUD discovered!' : 'Blinking 1989 terminal LED...'"
          class="secret-led"
          data-testid="secret-mud-led"
          type="button"
          @click="revealHiddenMud('CRT BEZEL LED')"
        >
          &gt;_
        </button>

        <button
          class="arcade-btn btn-secondary btn-sm"
          data-testid="lobby-lore-btn"
          type="button"
          @click="showLoreModal = true"
        >
          📜 Lore [L]
        </button>

        <div
          class="crypt-difficulty"
          role="radiogroup"
          aria-label="Sugar Crypt difficulty"
          data-testid="crypt-difficulty-selector"
        >
          <span class="crypt-difficulty-label">CRYPT DIFFICULTY</span>
          <button
            v-for="d in cryptDifficulties"
            :key="d.id"
            type="button"
            role="radio"
            :aria-checked="cryptDifficultyActive(d.id)"
            :class="['crypt-diff-btn', 'diff-' + d.id, { active: cryptDifficultyActive(d.id) }]"
            :data-testid="'crypt-difficulty-' + d.id"
            @click="pickCryptDifficulty(d.id)"
          >
            {{ d.label }} <small>{{ d.mult }}</small>
          </button>
        </div>

        <button
          v-if="hardcoreUnlocked"
          :class="['arcade-btn btn-sm', hardcoreEnabled ? 'btn-crimson' : 'btn-secondary']"
          data-testid="hardcore-toggle-pill"
          type="button"
          @click="hardcoreEnabled = !hardcoreEnabled"
        >
          🔥 Burnt Batch: {{ hardcoreEnabled ? 'ON (2×)' : 'OFF' }}
        </button>

        <ChiptuneJukebox />

        <button
          v-if="!embedded"
          class="arcade-btn btn-cyan btn-sm"
          type="button"
          @click="emit('close')"
        >
          ← Back to Bakery
        </button>
      </div>
    </header>

    <p
      v-if="secretToast"
      class="secret-banner"
      data-testid="secret-mud-banner"
    >
      {{ secretToast }}
    </p>
    <p
      v-if="expansionToast"
      aria-live="polite"
      class="expansion-toast"
      data-testid="expansion-toast"
      role="status"
    >
      {{ expansionToast }}
    </p>
    <div
      v-if="isStaticMode"
      class="public-arcade-bar"
      data-testid="public-arcade-notice"
    >
      <span>
        🌐 <strong>Browser Arcade</strong> · Progress saves in this browser. Puzzle wins award trophies &amp; score only (no public cake slices; nothing is published).
      </span>
      <a
        class="arcade-btn btn-secondary btn-sm local-arcade-link"
        data-testid="open-local-arcade-link"
        href="http://localhost:8787/app/"
        rel="noopener noreferrer"
        target="_blank"
      >
        Open your local arcade ↗
      </a>
    </div>
    <p
      v-if="storageError"
      class="arcade-error"
      data-testid="arcade-storage-error"
      role="alert"
    >
      ⚠️ {{ storageError }}
    </p>
    <p
      v-if="activeSession && activeSession.practice"
      class="practice-banner"
      data-testid="practice-run-banner"
    >
      🧪 <strong>PRACTICE RUN (Free · Unscored)</strong> — Try Sugar Crypt freely! Earn 5 cake slices to unlock ranked runs, daily challenges &amp; expansions.
    </p>
    <p
      v-if="error"
      class="arcade-error"
    >
      {{ error }}
    </p>

    <SugarCryptGame
      v-if="activeSession && activeSession.cartridge_id === 'dungeon-crawler'"
      :lore-chapters="loreChapters"
      :session="activeSession"
      :total-tiers="totalExpansionTiers"
      @exit="onExitGame"
      @open-lore="showLoreModal = true"
      @restart="onInsertCartridge('dungeon-crawler', { practice: Boolean(activeSession?.practice) })"
      @unlock-hardcore="unlockHardcoreMode($event)"
      @watch-auto-delve="onLaunchAutoDelve({ daily: false })"
      @update:session="onSessionUpdate"
    />

    <AutoDelveSpectator
      v-else-if="activeReplay"
      :busy="autoDelveBusy"
      :replay="activeReplay"
      @close="activeReplay = null; chiptune.selectTrack('bakery_chill')"
      @run-again="onLaunchAutoDelve($event)"
    />

    <BakeryMudTerminal
      v-else-if="activeSession && activeSession.cartridge_id === 'hidden-mud'"
      :session="activeSession"
      @exit="onExitGame"
      @restart="onInsertCartridge('hidden-mud')"
      @update:session="activeSession = $event"
    />

    <div
      v-else
      class="lobby-grid"
    >
      <div class="lobby-main">
        <div class="arcade-card">
          <div class="card-head">
            <p class="eyebrow">
              Cartridge Slots · {{ slicesEarned }} Lifetime Slices · {{ walletBalance }} Wallet Balance
            </p>
            <span class="badge-gold">Non-destructive Milestone Unlocks</span>
          </div>

          <p
            v-if="loading"
            class="card-sub"
          >
            Blowing dust out of cartridge pins…
          </p>

          <div
            v-else
            class="cartridge-list"
          >
            <article
              v-for="cart in cartridges"
              :key="cart.id"
              :class="['cart-slot', { hidden: cart.hidden, unlocked: cart.unlocked }]"
              :data-testid="'cartridge-' + cart.id"
            >
              <div class="cart-head">
                <div>
                  <span class="cart-genre">{{ cart.genre.toUpperCase() }}</span>
                  <h3>{{ cart.title }}</h3>
                </div>
                <span :class="['cart-pill', { unlocked: cart.unlocked }]">
                  {{ cart.unlocked ? 'UNLOCKED' : cart.unlock_slices + ' SLICES' }}
                </span>
              </div>
              <p class="cart-sub">
                {{ cart.subtitle }}
              </p>
              <div class="cart-progress">
                <div
                  :style="{ width: Math.min(100, Math.round((slicesEarned / Math.max(1, cart.unlock_slices)) * 100)) + '%' }"
                  class="cart-progress-fill"
                />
              </div>
              <div class="cart-actions">
                <button
                  v-if="cart.unlocked"
                  :disabled="busyId === cart.id"
                  :data-testid="'play-' + cart.id"
                  class="arcade-btn btn-sm"
                  type="button"
                  @click="onInsertCartridge(cart.id)"
                >
                  {{ busyId === cart.id ? 'Booting…' : 'Insert Cartridge' }}
                </button>
                <button
                  v-else
                  :disabled="busyId === cart.id || cart.slices_needed > 0"
                  :data-testid="'unlock-' + cart.id"
                  class="arcade-btn btn-secondary btn-sm"
                  type="button"
                  @click="onUnlock(cart)"
                >
                  {{ cart.slices_needed > 0 ? 'Need ' + cart.slices_needed + ' more slices' : 'Unlock Cartridge (' + cart.unlock_slices + ' slices)' }}
                </button>
                <button
                  v-if="cart.id === 'dungeon-crawler' && !cart.unlocked"
                  :disabled="busyId === 'dungeon-crawler-practice'"
                  class="arcade-btn btn-gold btn-sm"
                  data-testid="practice-dungeon-crawler"
                  type="button"
                  @click="onInsertCartridge('dungeon-crawler', { practice: true })"
                >
                  {{ busyId === 'dungeon-crawler-practice' ? 'Booting…' : '🧪 Practice Run (Free · Unscored)' }}
                </button>
                <button
                  v-if="isStaticMode && cart.unlocked && savedSessions[cart.id]"
                  :disabled="busyId === cart.id + '-resume'"
                  :data-testid="'resume-' + cart.id"
                  class="arcade-btn btn-gold btn-sm"
                  type="button"
                  @click="onResumeCartridge(cart.id)"
                >
                  {{ busyId === cart.id + '-resume' ? 'Resuming…' : '▶ Resume Saved Run' }}
                </button>
                <button
                  v-if="cart.id === 'dungeon-crawler' && cart.unlocked"
                  :disabled="autoDelveBusy"
                  class="arcade-btn btn-gold btn-sm"
                  data-testid="watch-auto-delve-btn"
                  type="button"
                  @click="onLaunchAutoDelve({ daily: true })"
                >
                  {{ autoDelveBusy ? 'Simulating…' : '📺 Watch Bot Auto-Delve' }}
                </button>
                <button
                  class="arcade-btn btn-cyan btn-sm"
                  type="button"
                  @click="loadLeaderboard(cart.id)"
                >
                  High Scores
                </button>
              </div>
            </article>
          </div>
        </div>

        <div
          class="arcade-card personal-bests-card"
          data-testid="arcade-personal-bests"
        >
          <div class="card-head">
            <p class="eyebrow">
              Personal Bests · Browser Trophies
            </p>
            <span class="badge-gold">🏆 {{ awardsUnlocked }} / {{ awardsTotal }} Trophies</span>
          </div>
          <div class="bests-grid">
            <div class="best-tile">
              <span class="best-label">Sugar Crypt Best</span>
              <strong>{{ dungeonBestScore }} pts</strong>
            </div>
            <div class="best-tile">
              <span class="best-label">Deepest Floor</span>
              <strong>F{{ awardsStats.max_dungeon_floor || maxFloorSeen || 1 }}</strong>
            </div>
            <div
              v-if="!isStaticMode || mudVisible"
              class="best-tile"
            >
              <span class="best-label">Crumb Zero Best</span>
              <strong>{{ mudBestScore }} pts</strong>
            </div>
            <div class="best-tile">
              <span class="best-label">Puzzles Solved</span>
              <strong>{{ awardsStats.puzzles_solved || 0 }}</strong>
            </div>
          </div>
        </div>

        <div
          class="arcade-card"
          data-testid="dungeon-expansions-panel"
        >
          <div class="card-head">
            <p class="eyebrow">
              Expand Sugar Crypt · Spend Wallet Slices
            </p>
            <span class="badge-gold">{{ walletBalance }} slices available</span>
          </div>
          <p class="card-sub">
            Permanently grow Sugar Crypt with bigger procedural chambers, deadlier Sisyphean baddies, and richer awards. Spending wallet slices never reduces lifetime unlocks or cake attribution. New tiers apply starting on your next run.
          </p>
          <div class="expansion-grid">
            <article
              v-for="tr in expansionTracks"
              :key="tr.id"
              :data-testid="'expand-track-' + tr.id"
              class="expand-card"
            >
              <div class="expand-head">
                <strong>{{ tr.name }}</strong>
                <span class="tier-pips">
                  <span
                    v-for="n in tr.max_tier"
                    :key="n"
                    :class="['tier-pip', { filled: n <= tr.tier }]"
                  />
                </span>
              </div>
              <p class="expand-desc">
                {{ tr.description }}
              </p>
              <p class="expand-effect">
                Current: <strong>{{ tr.effect }}</strong>
              </p>
              <button
                :disabled="tr.tier >= tr.max_tier || walletBalance < tr.next_cost || expandBusyId === tr.id"
                :class="['arcade-btn', 'btn-sm', expandConfirmKey === 'dungeon:' + tr.id ? 'btn-gold is-confirm' : 'btn-secondary']"
                :data-testid="'expand-btn-' + tr.id"
                type="button"
                @blur="expandConfirmKey === 'dungeon:' + tr.id && clearExpandConfirm()"
                @click="confirmExpand('dungeon:' + tr.id, () => onExpandDungeon(tr))"
              >
                <template v-if="tr.tier >= tr.max_tier">
                  MAX TIER ({{ tr.max_tier }}/{{ tr.max_tier }})
                </template>
                <template v-else-if="expandBusyId === tr.id">
                  Expanding…
                </template>
                <template v-else-if="expandConfirmKey === 'dungeon:' + tr.id">
                  Confirm · {{ tr.next_cost }} {{ tr.next_cost === 1 ? 'slice' : 'slices' }}
                </template>
                <template v-else-if="expandConfirmKey === 'mud:' + tr.id">
                  Confirm · {{ tr.next_cost }} {{ tr.next_cost === 1 ? 'slice' : 'slices' }}
                </template>
                <template v-else>
                  Expand → Tier {{ tr.tier + 1 }} ({{ tr.next_cost }} slices)
                </template>
              </button>
            </article>
          </div>
        </div>

        <div
          v-if="!isStaticMode || mudVisible"
          class="arcade-card"
          data-testid="mud-expansions-panel"
        >
          <div class="card-head">
            <p class="eyebrow">
              Expand Crumb Zero MUD · Spend Wallet Slices
            </p>
            <span class="badge-gold">{{ walletBalance }} slices available</span>
          </div>
          <p class="card-sub">
            Permanently expand The Bakery Below: Crumb Zero with new Outer Districts on the live ASCII map, advanced Fortress Blueprints, and a Survivor Network. New tiers apply starting on your next run.
          </p>
          <div class="expansion-grid">
            <article
              v-for="tr in mudExpansionTracks"
              :key="tr.id"
              :data-testid="'mud-expand-track-' + tr.id"
              class="expand-card"
            >
              <div class="expand-head">
                <strong>{{ tr.name }}</strong>
                <span class="tier-pips">
                  <span
                    v-for="n in tr.max_tier"
                    :key="n"
                    :class="['tier-pip', { filled: n <= tr.tier }]"
                  />
                </span>
              </div>
              <p class="expand-desc">
                {{ tr.description }}
              </p>
              <p class="expand-effect">
                Current: <strong>{{ tr.effect }}</strong>
              </p>
              <button
                :disabled="tr.tier >= tr.max_tier || walletBalance < tr.next_cost || expandBusyId === tr.id"
                :class="['arcade-btn', 'btn-sm', expandConfirmKey === 'mud:' + tr.id ? 'btn-gold is-confirm' : 'btn-secondary']"
                :data-testid="'mud-expand-btn-' + tr.id"
                type="button"
                @blur="expandConfirmKey === 'mud:' + tr.id && clearExpandConfirm()"
                @click="confirmExpand('mud:' + tr.id, () => onExpandMud(tr))"
              >
                <template v-if="tr.tier >= tr.max_tier">
                  MAX TIER ({{ tr.max_tier }}/{{ tr.max_tier }})
                </template>
                <template v-else-if="expandBusyId === tr.id">
                  Expanding…
                </template>
                <template v-else-if="expandConfirmKey === 'dungeon:' + tr.id">
                  Confirm · {{ tr.next_cost }} {{ tr.next_cost === 1 ? 'slice' : 'slices' }}
                </template>
                <template v-else-if="expandConfirmKey === 'mud:' + tr.id">
                  Confirm · {{ tr.next_cost }} {{ tr.next_cost === 1 ? 'slice' : 'slices' }}
                </template>
                <template v-else>
                  Expand → Tier {{ tr.tier + 1 }} ({{ tr.next_cost }} slices)
                </template>
              </button>
            </article>
          </div>
        </div>

        <div
          class="arcade-card v6-daily-card"
          data-testid="arcade-daily-panel"
        >
          <div class="card-head">
            <div>
              <p class="eyebrow">
                Daily Seeded Challenge · {{ dailyData?.date_utc || 'TODAY' }}
              </p>
              <p class="card-sub">
                Everyone plays the exact same procedural dungeon &amp; outbreak today. 1st run is Official Ranked; retries are Practice.
              </p>
              <p
                v-if="nextResetLabel"
                class="daily-reset"
              >
                <span
                  class="badge-cyan daily-reset-badge"
                  data-testid="daily-reset"
                  :title="'Resets at midnight (' + (dailyData.reset_tz || 'UTC') + ')'"
                >{{ nextResetLabel }}</span>
              </p>
            </div>
            <span class="badge-gold">👑 DAILY CROWN</span>
          </div>
          <div class="v6-daily-actions">
            <button
              class="arcade-btn btn-gold btn-sm"
              data-testid="launch-daily-dungeon"
              :disabled="busyId !== ''"
              type="button"
              @click="onLaunchDaily('dungeon-crawler')"
            >
              ▶ Daily Sugar Crypt ({{ dailyData?.dungeon_seed_code || 'CRYPT-DAILY' }})
            </button>
            <button
              v-if="!isStaticMode || mudVisible"
              class="arcade-btn btn-cyan btn-sm"
              data-testid="launch-daily-mud"
              :disabled="busyId !== ''"
              type="button"
              @click="onLaunchDaily('hidden-mud')"
            >
              ▶ Daily Crumb Zero ({{ dailyData?.mud_seed_code || 'CRUMB-DAILY' }})
            </button>
          </div>
          <div class="v6-seed-row">
            <input
              v-model="seedCodeInput"
              class="arcade-input v6-seed-input"
              data-testid="seed-code-input"
              placeholder="Paste Seed Code (CRYPT-XXXX-XXXX or CRUMB-XXXX-XXXX)"
              type="text"
              @keydown.enter="onLaunchSeedCode"
            >
            <button
              class="arcade-btn btn-secondary btn-sm"
              data-testid="launch-seed-code-btn"
              :disabled="!seedCodeInput.trim() || busyId !== ''"
              type="button"
              @click="onLaunchSeedCode"
            >
              Play Seed Code
            </button>
          </div>
          <div
            v-if="dailyData?.dungeon_leaderboard?.length"
            class="v6-mini-list"
          >
            <p class="eyebrow">
              Today's Ranked Sugar Crypt Leaders
            </p>
            <div
              v-for="(e, idx) in dailyData.dungeon_leaderboard.slice(0, 5)"
              :key="idx"
              class="v6-mini-row"
            >
              <span>#{{ idx + 1 }} {{ e.player_name }}</span>
              <span>{{ e.score }} pts · F{{ e.floor }}</span>
            </div>
          </div>
        </div>

        <div
          class="arcade-card"
          data-testid="arcade-bots-panel"
        >
          <div class="card-head">
            <div>
              <p class="eyebrow">
                Bakery Leaderboard
              </p>
              <p class="card-sub">
                Tracks slices earned and spent (wardrobe and arcade), trophies, milestones, and best cartridge runs across every bot.
              </p>
            </div>
            <span class="badge-cyan">🤖 {{ botsList.length }} BOT{{ botsList.length === 1 ? '' : 'S' }}</span>
          </div>
          <div
            v-if="botsList.length"
            class="v6-mini-list"
          >
            <div
              v-for="b in botsList"
              :key="b.bot_id"
              class="v6-mini-row bot-ledger-row"
              :data-testid="'arcade-bot-row-' + b.bot_id"
            >
              <span class="bot-ledger-name"><strong>{{ b.bot_name }}</strong> ({{ b.bot_id }})</span>
              <span class="bot-ledger-stats">
                <span data-testid="bot-slices-earned">🍰 {{ slicesLabel(sliceLedger(b).earned, 'earned') }}</span>
                <span
                  v-if="sliceLedger(b).spent !== null"
                  data-testid="bot-slices-spent"
                >🛒 {{ sliceLedger(b).spent }} spent</span>
                <span>🏆 {{ b.awards_unlocked ?? 0 }}</span>
              </span>
              <span>Crypt {{ b.best_crypt_score ?? 0 }} · Crumb {{ b.best_mud_score ?? 0 }}</span>
            </div>
          </div>
          <p
            v-else
            class="card-sub"
          >
            No slices yet. Give your bot a compliment to add one.
          </p>
        </div>

        <div
          class="arcade-card"
          data-testid="arcade-milestones-panel"
        >
          <div class="card-head">
            <div>
              <p class="eyebrow">
                Shipped Work Trophy Wall · Verified Dev Milestones
              </p>
              <p class="card-sub">
                Release Cakes grant +1 ATK/+1 DEF Release Relic in Sugar Crypt; Bug-Squash Tarts grant +35% dmg vs Succubus of Scope Creep.
              </p>
            </div>
            <span class="badge-gold">🚀 {{ (milestonesData.milestones || []).filter((x) => x.kind === 'release_cake').length }} · 🥧 {{ (milestonesData.milestones || []).filter((x) => x.kind === 'bug_squash_tart').length }}</span>
          </div>
          <div
            v-if="milestonesData.milestones?.length"
            class="v6-mini-list"
          >
            <div
              v-for="m in milestonesData.milestones.slice(-6).reverse()"
              :key="m.id"
              class="v6-mini-row"
            >
              <span>{{ m.kind === 'release_cake' ? '🚀 Release Cake' : '🥧 Bug-Squash Tart' }} · <strong>{{ m.repo }}</strong> {{ m.commit_sha?.slice(0, 7) }} {{ m.pr_ref }}</span>
              <span>{{ m.bot_id || 'default' }}</span>
            </div>
          </div>
          <p
            v-else
            class="card-sub"
          >
            Ship code with <code>llmcake milestone</code> or <code>llmcake hooks install</code> to earn Release Cakes &amp; Bug-Squash Tarts!
          </p>
        </div>

        <div
          class="arcade-card"
          data-testid="arcade-awards-panel"
        >
          <div class="card-head">
            <div>
              <p class="eyebrow">
                Arcade Trophy Case · Persistent Awards
              </p>
              <p class="card-sub">
                Unlocked {{ awardsUnlocked }} / {{ awardsTotal }} achievements across Sugar Crypt &amp; Crumb Zero MUD.
              </p>
            </div>
            <span class="badge-gold">🏆 {{ awardsUnlocked }}/{{ awardsTotal }}</span>
          </div>
          <div class="awards-progress-track">
            <div
              :style="{ width: (awardsTotal ? Math.round((awardsUnlocked / awardsTotal) * 100) : 0) + '%' }"
              class="awards-progress-fill"
            />
          </div>
          <div class="awards-grid">
            <article
              v-for="aw in awards"
              :key="aw.id"
              :class="['award-tile', aw.rarity, { unlocked: aw.unlocked }]"
            >
              <div class="award-top">
                <span class="award-icon">{{ aw.icon }}</span>
                <span :class="['rarity-pill', aw.rarity]">{{ aw.rarity }}</span>
              </div>
              <h4>{{ aw.title }}</h4>
              <p class="award-desc">
                {{ aw.description }}
              </p>
              <div class="award-foot">
                <span
                  v-if="aw.unlocked"
                  class="award-done"
                >✓ UNLOCKED{{ aw.attributed_cake ? ' · ' + aw.attributed_cake : '' }}</span>
                <span
                  v-else
                  class="award-prog"
                >{{ aw.current }} / {{ aw.target }}</span>
              </div>
            </article>
          </div>
        </div>

        <div class="arcade-card">
          <div class="card-head">
            <p class="eyebrow">
              High Scores · {{ leaderboardCartridgeId }}
            </p>
          </div>
          <p
            v-if="leaderboard.length === 0"
            class="card-sub"
          >
            No high scores recorded yet — insert a cartridge and claim the #1 spot!
          </p>
          <ol
            v-else
            class="lb-list"
          >
            <li
              v-for="row in leaderboard.slice(0, 8)"
              :key="row.id"
              class="lb-row"
            >
              <strong>{{ row.player_name }}</strong> ({{ row.avatar_name }})
              <span class="lb-cake">{{ row.signature_cake }}</span>
              <span class="badge-gold">{{ row.score }} pts</span>
            </li>
          </ol>
        </div>
      </div>

      <aside class="lobby-side">
        <div class="arcade-card avatar-card">
          <p class="eyebrow">
            8-Bit Avatar Rig
          </p>
          <label class="field-label">
            Pilot Name
            <input
              v-model="playerName"
              class="pilot-input"
              maxlength="32"
              type="text"
            >
          </label>

          <div class="avatar-preview-row">
            <canvas
              ref="previewCanvasRef"
              class="avatar-canvas"
              height="96"
              width="96"
            />
            <div v-if="selectedAvatar">
              <h3>{{ selectedAvatar.name }}</h3>
              <p class="card-sub">
                {{ selectedAvatar.title }}
              </p>
              <small>Helm: {{ selectedAvatar.headgear }}</small>
            </div>
          </div>

          <div class="preset-chips">
            <button
              v-for="av in avatarPresets"
              :key="av.id"
              :class="['preset-btn', { active: av.id === selectedAvatarId }]"
              type="button"
              @click="selectedAvatarId = av.id"
            >
              {{ av.name }}
            </button>
          </div>

          <p class="eyebrow">
            Live MUD ASCII Preview
          </p>
          <pre class="mini-ascii">{{ previewASCII }}</pre>
        </div>
      </aside>
    </div>

    <LoreCodexModal
      v-if="showLoreModal"
      :chapters="loreChapters"
      :max-floor="maxFloorSeen"
      :total-tiers="totalExpansionTiers"
      @close="showLoreModal = false"
    />
  </section>
</template>

<style scoped>
.arcade-cabinet {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 1.25rem;
}
.arcade-cabinet > * {
  min-width: 0;
}
.cabinet-bezel {
  background: var(--surface);
  border: 0.1875rem solid var(--ui-border);
  border-radius: 1rem;
  padding: 1rem 1.2rem;
  box-shadow: var(--ui-card-shadow);
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 0.75rem;
}
.bezel-controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.55rem;
}
.secret-led {
  background: #07130a;
  color: #5cff7e;
  border: 0.125rem solid var(--ui-border);
  border-radius: 0.375rem;
  padding: 0.25rem 0.5rem;
  font-family: ui-monospace, monospace;
  font-weight: 800;
  cursor: pointer;
  animation: blinkLed 1.6s steps(2, end) infinite;
}
@keyframes blinkLed {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.35; }
}
.vol-slider {
  width: 5.5rem;
  accent-color: var(--primary);
}
.secret-banner {
  background: #07130a;
  color: #5cff7e;
  border: 0.125rem solid var(--ui-border);
  border-radius: 0.625rem;
  padding: 0.65rem 0.9rem;
  font-family: var(--font-sans);
  font-size: 0.85rem;
  font-weight: 700;
}
.arcade-error {
  background: var(--bad-bg);
  border: 0.125rem solid var(--ui-border);
  border-radius: 0.625rem;
  padding: 0.65rem 0.9rem;
  font-weight: 700;
}
.lobby-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.35fr) minmax(18rem, 0.85fr);
  gap: 1.25rem;
  align-items: start;
}
@media (max-width: 900px) {
  .lobby-grid {
    grid-template-columns: 1fr;
  }
}
.lobby-main,
.lobby-side {
  display: grid;
  gap: 1rem;
  min-width: 0;
}
.cartridge-list {
  display: grid;
  gap: 0.9rem;
  margin-top: 0.75rem;
}
.cart-slot {
  background: var(--surface-alt);
  border: 0.15625rem solid var(--ui-border);
  border-radius: 0.75rem;
  padding: 0.9rem;
  display: grid;
  gap: 0.5rem;
}
.cart-slot.hidden {
  border-color: var(--ui-border);
  box-shadow: var(--ui-card-shadow);
}
.cart-head {
  display: flex;
  justify-content: space-between;
  align-items: start;
  gap: 0.5rem;
}
.cart-genre {
  font-size: 0.7rem;
  letter-spacing: 0.08em;
  color: var(--pink-text);
  font-weight: 800;
}
.cart-pill {
  font-size: 0.72rem;
  font-weight: 800;
  padding: 0.2rem 0.55rem;
  border-radius: 6.1875rem;
  border: 0.125rem solid var(--ui-border);
  background: var(--surface);
}
.cart-pill.unlocked {
  background: var(--good-bg);
  border-color: var(--ui-border);
}
.cart-sub {
  font-size: 0.88rem;
  color: var(--muted);
}
.cart-progress {
  height: 0.5rem;
  background: var(--surface);
  border: 0.09375rem solid var(--ui-border);
  border-radius: 6.1875rem;
  overflow: hidden;
}
.cart-progress-fill {
  height: 100%;
  background: linear-gradient(90deg, var(--primary), var(--accent-gold));
}
.cart-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin-top: 0.2rem;
}
.expansion-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(13.5rem, 1fr));
  gap: 0.75rem;
  margin-top: 0.75rem;
}
.expand-card {
  background: var(--surface-alt);
  border: 0.125rem solid var(--ui-border);
  border-radius: 0.75rem;
  padding: 0.75rem;
  display: grid;
  gap: 0.45rem;
  align-content: space-between;
}
.expand-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 0.4rem;
}
.tier-pips {
  display: flex;
  gap: 0.25rem;
}
.tier-pip {
  width: 0.625rem;
  height: 0.625rem;
  border-radius: 0.1875rem;
  border: 0.09375rem solid var(--ui-border);
  background: var(--surface);
}
.tier-pip.filled {
  background: var(--accent-gold);
}
.expand-desc {
  font-size: 0.8rem;
  color: var(--muted);
}
.expand-effect {
  font-size: 0.78rem;
}
.avatar-card {
  display: grid;
  gap: 0.7rem;
}
.field-label {
  display: grid;
  gap: 0.25rem;
  font-size: 0.8rem;
  font-weight: 700;
}
.pilot-input {
  padding: 0.45rem 0.6rem;
  border: 0.125rem solid var(--ui-border);
  border-radius: 0.5rem;
  background: var(--surface-alt);
  color: var(--fg);
  font: inherit;
}
.avatar-preview-row {
  display: flex;
  align-items: center;
  gap: 0.85rem;
}
.avatar-canvas {
  width: 5.25rem;
  height: 5.25rem;
  image-rendering: pixelated;
  border: 0.15625rem solid var(--ui-border);
  border-radius: 0.625rem;
  background: #18111c;
}
.preset-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}
.preset-btn {
  border: 0.125rem solid var(--ui-border);
  background: var(--surface-alt);
  color: var(--fg);
  border-radius: 0.5rem;
  padding: 0.3rem 0.55rem;
  font-size: 0.78rem;
  font-weight: 700;
  cursor: pointer;
}
.preset-btn.active {
  background: var(--primary);
  color: var(--primary-fg);
}
.mini-ascii {
  margin: 0;
  background: #07130a;
  color: #5cff7e;
  border: 0.125rem solid var(--ui-border);
  border-radius: 0.5rem;
  padding: 0.5rem;
  font-size: 0.58rem;
  line-height: 1.05;
  overflow-x: auto;
}
.lb-list {
  margin: 0.6rem 0 0;
  padding-left: 1.2rem;
  display: grid;
  gap: 0.45rem;
  font-size: 0.85rem;
}
.lb-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.45rem;
}
.lb-cake {
  color: var(--muted);
  font-size: 0.8rem;
}

.awards-progress-track {
  height: 0.5rem;
  border-radius: 62.4375rem;
  background: rgba(15, 23, 42, 0.9);
  border: 0.0625rem solid var(--ui-border);
  overflow: hidden;
  margin-bottom: 0.75rem;
}
.awards-progress-fill {
  height: 100%;
  background: linear-gradient(90deg, #ffd24d, #ff4d8d, #38bdf8);
  transition: width 0.3s ease;
}
.awards-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(10.9375rem, 1fr));
  gap: 0.55rem;
}
.award-tile {
  background: #141926;
  border: 0.125rem solid var(--ui-border);
  border-radius: 0.625rem;
  padding: 0.6rem 0.7rem;
  transition: transform 0.15s ease, border-color 0.15s ease;
}
.award-tile.unlocked {
  border-color: var(--ui-border);
  background: linear-gradient(155deg, #272112 0%, #141926 70%);
  box-shadow: var(--ui-card-shadow);
}
.award-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 0.25rem;
}
.award-icon {
  font-size: 1.15rem;
}
.rarity-pill {
  font-size: 0.62rem;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  padding: 0.12rem 0.42rem;
  border-radius: 62.4375rem;
  font-weight: 800;
}
.rarity-pill.bronze { background: rgba(217, 119, 6, 0.28); color: #fdba74; border: 0.0625rem solid var(--ui-border); }
.rarity-pill.silver { background: rgba(148, 163, 184, 0.25); color: #e2e8f0; border: 0.0625rem solid var(--ui-border); }
.rarity-pill.gold { background: rgba(250, 204, 21, 0.24); color: #fde047; border: 0.0625rem solid var(--ui-border); }
.rarity-pill.mythic { background: rgba(192, 132, 252, 0.26); color: #e9d5ff; border: 0.0625rem solid var(--ui-border); }
.award-tile h4 {
  margin: 0 0 0.22rem;
  font-size: 0.82rem;
  color: #f8fafc;
}
.award-desc {
  margin: 0 0 0.4rem;
  font-size: 0.72rem;
  color: #cbd5e1;
  line-height: 1.35;
}
.award-foot {
  font-size: 0.68rem;
  font-family: var(--font-sans);
}
.award-done { color: #fde047; font-weight: 700; }
.award-prog { color: #94a3b8; font-weight: 600; }
.v6-daily-actions { display: flex; flex-wrap: wrap; gap: 0.5rem; margin-top: 0.625rem; }
.v6-seed-row { display: flex; gap: 0.5rem; margin-top: 0.625rem; }
.v6-seed-input { flex: 1; min-width: 0; font-family: monospace; text-transform: uppercase; }
.v6-mini-list { display: flex; flex-direction: column; gap: 0.375rem; margin-top: 0.625rem; }
.v6-mini-row { display: flex; justify-content: space-between; align-items: center; gap: 0.625rem; padding: 0.375rem 0.625rem; border-radius: 0.375rem; background: rgba(255,255,255,0.04); font-size: 0.84rem; font-family: var(--font-sans); }
.daily-reset { margin: 0.5rem 0 0; }
.bot-ledger-row { flex-wrap: wrap; justify-content: flex-start; row-gap: 0.25rem; }
.bot-ledger-row > :first-child { flex: 1 1 100%; min-width: 0; overflow-wrap: anywhere; }
.bot-ledger-stats { display: inline-flex; flex-wrap: wrap; gap: 0.25rem 0.75rem; margin-right: auto; }
.daily-reset-badge {
  display: inline-block;
  padding: 0.1875rem 0.5rem;
  border: 0.0625rem solid var(--ui-border);
  border-radius: 62.4375rem;
  background: var(--surface);
  color: var(--fg);
  font-family: var(--font-sans);
  font-size: 0.78rem;
  font-weight: 700;
  white-space: nowrap;
}
.badge-cyan { padding: 0.1875rem 0.5rem; border-radius: 62.4375rem; background: rgba(56,189,248,0.16); color: #7dd3fc; font-size: 0.78rem; font-weight: 700; }
.btn-crimson { background: linear-gradient(135deg, #9f1239, #e11d48); color: #fff1f2; border-color: var(--ui-border); box-shadow: var(--ui-card-shadow); }
.crypt-difficulty { display: inline-flex; align-items: center; gap: 0.25rem; padding: 0.1875rem 0.375rem; border: 0.125rem solid var(--ui-border); border-radius: 0.375rem; background: #15111f; }
.crypt-difficulty-label { font-family: var(--font-sans); font-size: 0.625rem; letter-spacing: 0.08em; color: #94a3b8; margin-right: 0.25rem; }
.crypt-diff-btn { font-family: var(--font-sans); font-size: 0.6875rem; font-weight: 700; color: #cbd5e1; background: #221c31; border: 0.0625rem solid var(--ui-border); border-radius: 0.25rem; padding: 0.25rem 0.5rem; cursor: pointer; }
.crypt-diff-btn small { opacity: 0.75; margin-left: 0.125rem; }
.crypt-diff-btn:disabled { opacity: 0.45; cursor: not-allowed; }
.crypt-diff-btn.active.diff-casual { background: #14532d; border-color: var(--ui-border); color: #dcfce7; }
.crypt-diff-btn.active.diff-standard { background: #1e3a5f; border-color: var(--ui-border); color: #dbeafe; }
.crypt-diff-btn.active.diff-nightmare { background: #581c3f; border-color: var(--ui-border); color: #fce7f3; }
.crypt-diff-burnt { font-family: var(--font-sans); font-size: 0.6875rem; font-weight: 700; color: #fecaca; }
@media (max-width: 40rem) {
  .crypt-difficulty {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    width: 100%;
  }
  .crypt-difficulty-label { grid-column: 1 / -1; }
  .crypt-diff-btn {
    padding: 0.25rem 0.125rem;
    overflow-wrap: normal;
    word-break: normal;
    hyphens: none;
  }
}

.public-arcade-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.65rem 0.9rem;
  border-radius: 0.625rem;
  border: 0.0625rem solid var(--ui-border);
  background: rgba(20, 32, 42, 0.78);
  color: #e6f7f0;
  font-size: 0.85rem;
  line-height: 1.4;
}

.local-arcade-link {
  text-decoration: none;
  white-space: nowrap;
}

.practice-banner {
  margin: 0;
  padding: 0.6rem 0.85rem;
  border-radius: 0.5rem;
  border: 0.0625rem solid var(--ui-border);
  background: rgba(66, 48, 16, 0.55);
  color: #ffe8a3;
  font-size: 0.85rem;
}

.bests-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(7.5rem, 1fr));
  gap: 0.6rem;
  margin-top: 0.6rem;
}

.best-tile {
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
  padding: 0.55rem 0.7rem;
  border-radius: 0.5rem;
  border: 0.0625rem solid var(--ui-border);
  background: rgba(16, 12, 24, 0.55);
}

.best-label {
  font-size: 0.72rem;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: #b7a8c9;
}

.best-tile strong {
  font-size: 1.05rem;
  color: #ffd166;
}

/* === Mobile-first arcade lobby tap targets & iOS input zoom prevention === */
@media (max-width: 900px), (pointer: coarse) {
  .cartridge-arcade .arcade-btn,
  .cartridge-arcade .crypt-diff-btn,
  .cartridge-arcade .secret-term-btn,
  .cartridge-arcade .avatar-chip,
  .cartridge-arcade .lb-tab {
    min-height: 44px;
    min-width: 44px;
  }
  .cartridge-arcade input[type="text"],
  .cartridge-arcade input[type="search"],
  .cartridge-arcade select {
    font-size: 16px;
    min-height: 44px;
  }
  .cartridge-arcade {
    overflow-x: clip;
  }
}


/* Phones: once a cartridge is inserted, drop the lobby bezel so the game starts on screen */
@media (max-width: 760px) {
  .arcade-cabinet.is-playing > .cabinet-bezel,
  .arcade-cabinet.is-playing > .secret-banner {
    display: none;
  }
}
</style>
