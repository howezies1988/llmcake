<script setup>
import { isStaticMode } from '../adapters/mode.js'
import { staticGetBots } from '../adapters/staticStore.js'
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import AppHeader from './AppHeader.vue'
import AgentAvatar from './AgentAvatar.vue'
import RoomFurniture from './RoomFurniture.vue'
import StageLighting from './StageLighting.vue'
import StageViewport from './StageViewport.vue'
import TodSwitcher from './TodSwitcher.vue'
import ThemedSelect from './ThemedSelect.vue'
import { equippedIdsFromState, overlaysFromState } from '../assets/gear/catalog.js'
import { furnitureForRoom, stageAvatarStyle } from '../domain/rooms.js'
import { stageFocus } from '../domain/stageView.js'
import { lightsFromLayout, todLabel, visibleStageLights } from '../domain/timeOfDay.js'
import { useTimeOfDay } from '../domain/useTimeOfDay.js'
import { getAvatarOptions, getAvatarState, patchAvatar, postGear } from '../adapters/api.js'
import { presentCombos, readActiveCombo, readAuraOn, writeAuraOn } from '../domain/combos.js'
import { ownedPileCounts } from '../../../shared/cakePiles.js'

const state = ref(null)
const characters = ref([])
const stages = ref([])
const connection = ref('reconnecting')
const celebrateToken = ref(0)
const clipRequest = ref('')
const clipToken = ref(0)
const cacheKey = ref(0)
const toast = ref('')
const rankFlash = ref(false)
const drawerOpen = ref(false)
const minimal = ref(false)
const pickBusy = ref(false)
const roomNotice = ref('')
const roomNoticeShop = ref(false)
const BOT_KEY = 'llmcake.activeBotId'
const localBotId = ref(storedBotSafe())
const botChoices = ref([])

const props = defineProps({
  botId: { type: String, default: '' },
  botName: { type: String, default: '' },
  walletBalance: { type: Number, default: null },
})

const emit = defineEmits(['select-bot'])

function storedBotSafe() {
  try {
    return storedBot()
  } catch {
    return 'default'
  }
}

function storedBot() {
  try {
    const q = new globalThis.URLSearchParams(globalThis.location.search).get('bot_id')
    if (q) return q
    const saved = globalThis.localStorage.getItem(BOT_KEY)
    return saved && saved !== ':showcase:' ? saved : 'default'
  } catch {
    return 'default'
  }
}

const activeBot = computed(() => props.botId || localBotId.value || 'default')

const activeBotLabel = computed(() => {
  if (props.botName) return props.botName
  const row = botChoices.value.find((bot) => bot.bot_id === activeBot.value)
  if (row && row.bot_name) return row.bot_name
  if (state.value && state.value.bot_name) return state.value.bot_name
  return activeBot.value === 'default' ? 'Primary Baker' : activeBot.value
})

const walletSlices = computed(() => {
  if (typeof props.walletBalance === 'number') return props.walletBalance
  return state.value && state.value.ledger ? state.value.ledger.balance_slices : 0
})

const walletCakes = computed(() => ownedPileCounts(walletSlices.value).cakes)

function shopRoomsHref() {
  const bot = activeBot.value && activeBot.value !== 'default' ? `?bot_id=${encodeURIComponent(activeBot.value)}&` : '?'
  return `/app/${bot}shop=rooms#wardrobe-heading`
}

let alive = true
let source = null
let pollTimer = null
let toastTimer = null
let rankTimer = null
let lastHash = ''
let lastSeq = 0
let lastRank = 0
let lastGear = ''
let seenState = false
let treatTimer = null
const nowMs = ref(Date.now())

const chips = computed(() => {
  const items = state.value && state.value.equipped_items ? state.value.equipped_items : {}
  return Object.keys(items)
    .map((slot) => ({ slot, ...items[slot] }))
    .filter((row) => row.id)
})

const treats = computed(() => {
  const rows = state.value && Array.isArray(state.value.active_treats) ? state.value.active_treats : []
  return rows.filter((row) => !row.expires_unix_ms || row.expires_unix_ms > nowMs.value)
})

const stageSrc = computed(() => {
  const url = state.value && typeof state.value.stage_url === 'string' ? state.value.stage_url : ''
  return url
})
const furniture = computed(() => {
  const pieces = state.value && Array.isArray(state.value.furniture) ? state.value.furniture : []
  const room = state.value && typeof state.value.stage === 'string' ? state.value.stage : 'none'
  return furnitureForRoom(pieces, room)
})
const stageStyle = computed(() => stageAvatarStyle(state.value && state.value.stage_layout, state.value && state.value.stage, stages.value))
const focus = computed(() => stageFocus(state.value && state.value.stage_layout))
const { band: todBand, override: todOverride, instant: todInstant, pick: pickTod } = useTimeOfDay()
const stageLights = computed(() => visibleStageLights(lightsFromLayout(state.value && state.value.stage_layout), furniture.value))
const todCaption = computed(() => todLabel(todBand.value, state.value && state.value.stage, stageLights.value))
const equippedIds = computed(() => equippedIdsFromState(state.value && state.value.equipped_items))
const gearItems = computed(() => overlaysFromState(state.value && state.value.equipped_items))
const treatIds = computed(() => treats.value.map((row) => row.id))
const setAuraOn = ref(true)
const ownedIds = computed(() => (state.value && Array.isArray(state.value.owned_ids) ? state.value.owned_ids : []))
const setCatalog = computed(() => (state.value && Array.isArray(state.value.combos) ? state.value.combos : []))
const slotById = computed(() => {
  const items = state.value && state.value.equipped_items ? state.value.equipped_items : {}
  const out = {}
  for (const slot of Object.keys(items)) {
    const row = items[slot]
    if (row && (row.sku || row.id)) out[row.sku || row.id] = slot
  }
  return out
})
const setLook = computed(() => presentCombos(
  setCatalog.value,
  ownedIds.value,
  equippedIds.value,
  state.value && state.value.stage ? state.value.stage : '',
  readActiveCombo(activeBot.value),
  setAuraOn.value,
  slotById.value,
))

const aura = computed(() => treats.value.length > 0 || Boolean(setLook.value.activeAura))

function toggleSetAura() {
  if (!setLook.value.badge) return
  setAuraOn.value = !setAuraOn.value
  writeAuraOn(activeBot.value, setAuraOn.value)
}

function showToast(text) {
  toast.value = text
  if (toastTimer !== null) globalThis.clearTimeout(toastTimer)
  toastTimer = globalThis.setTimeout(() => {
    toast.value = ''
    toastTimer = null
  }, 2200)
}

function flashRank() {
  rankFlash.value = true
  if (rankTimer !== null) globalThis.clearTimeout(rankTimer)
  rankTimer = globalThis.setTimeout(() => {
    rankFlash.value = false
    rankTimer = null
  }, 1200)
}

function applyState(next) {
  if (!next || typeof next !== 'object') return
  if (next.state_hash && next.state_hash === lastHash) return
  const seq = next.ledger && typeof next.ledger.last_seq === 'number' ? next.ledger.last_seq : 0
  const rank = next.ledger && typeof next.ledger.baker_rank === 'number' ? next.ledger.baker_rank : 0
  if (seenState && seq < lastSeq) return
  const earned = seenState && seq > lastSeq
  const gearKey = JSON.stringify(next.equipped_items || {})
  const geared = seenState && lastGear && gearKey !== lastGear
  if (earned) {
    celebrateToken.value += 1
    showToast('Slice earned')
  } else if (geared) {
    celebrateToken.value += 1
  }
  if (seenState && rank > lastRank) flashRank()
  lastHash = next.state_hash || ''
  lastSeq = seq
  lastRank = rank
  lastGear = gearKey
  seenState = true
  state.value = next
  cacheKey.value += 1
}

async function refresh() {
  const bot = activeBot.value
  try {
    const next = await getAvatarState(bot)
    if (!alive || bot !== activeBot.value) return
    applyState(next)
  } catch {
    if (alive) connection.value = 'reconnecting'
  }
}

function startPoll() {
  if (pollTimer !== null) return
  pollTimer = globalThis.setInterval(() => {
    refresh()
  }, 4000)
}

function stopPoll() {
  if (pollTimer === null) return
  globalThis.clearInterval(pollTimer)
  pollTimer = null
}

function connectEvents() {
  if (isStaticMode) return
  if (typeof globalThis.EventSource !== 'function') {
    startPoll()
    return
  }
  source = new globalThis.EventSource('/v1/avatar/events')
  source.addEventListener('update', () => {
    connection.value = 'live'
    refresh()
  })
  source.onopen = () => {
    connection.value = 'live'
    stopPoll()
  }
  source.onerror = () => {
    connection.value = 'reconnecting'
    startPoll()
  }
}

async function loadCharacters() {
  const bot = activeBot.value
  try {
    const options = await getAvatarOptions(bot)
    if (!alive || bot !== activeBot.value) return
    characters.value = Array.isArray(options.characters) ? options.characters : []
    // all_stages lists locked rooms with prices; stages only lists owned rooms.
    if (Array.isArray(options.all_stages) && options.all_stages.length) {
      stages.value = options.all_stages
    } else {
      stages.value = Array.isArray(options.stages) ? options.stages : []
    }
  } catch {
    // Picker stays empty until the next successful options fetch.
  }
}

async function onPick(id) {
  if (!id || pickBusy.value) return
  pickBusy.value = true
  try {
    const saved = await patchAvatar({ character: id }, activeBot.value)
    if (saved.ok) await refresh()
  } finally {
    pickBusy.value = false
  }
}

function stageLocked(row) {
  return Boolean(row && row.id !== 'none' && row.owned === false)
}

function stageOptionLabel(row) {
  const name = row.label || row.name || row.id
  if (!stageLocked(row)) return name
  const price = Number(row.price) || 0
  // ThemedSelect draws the lock icon for locked options; don't repeat it in the label.
  return `${name} · ${price} ${price === 1 ? 'slice' : 'slices'}`
}

const characterSelectOptions = computed(() =>
  characters.value.map((row) => ({ value: row.id, label: row.display_name })),
)

const stageSelectOptions = computed(() =>
  stages.value.map((row) => ({ value: row.id, label: stageOptionLabel(row), locked: stageLocked(row) })),
)

const botSelectOptions = computed(() => {
  const rows = botChoices.value.map((bot) => ({
    value: bot.bot_id,
    label: bot.bot_name,
    badge: typeof bot.balance === 'number' ? bot.balance + ' ' + (bot.balance === 1 ? 'slice' : 'slices') : '',
  }))
  if (!botChoices.value.some((bot) => bot.bot_id === activeBot.value)) {
    rows.unshift({ value: activeBot.value, label: activeBotLabel.value, badge: '' })
  }
  return rows
})

async function onPickStage(id) {
  if (!id || pickBusy.value) return
  const row = stages.value.find((item) => item.id === id)
  roomNotice.value = ''
  roomNoticeShop.value = false
  if (stageLocked(row)) {
    const price = Number(row.price) || 0
    const name = row.label || row.name || row.id
    if (walletSlices.value < price) {
      const need = price - walletSlices.value
      roomNotice.value = `${name} is locked. ${activeBotLabel.value} needs ${need} more ${need === 1 ? 'slice' : 'slices'} (${price} total).`
      roomNoticeShop.value = true
      return
    }
    // Affordable locked room: unlock and step into it for this bot.
    pickBusy.value = true
    try {
      const bought = await postGear(id, true, activeBot.value)
      if (!bought.ok) {
        roomNotice.value = bought.error === 'insufficient'
          ? `${name} is locked. Not enough slices yet.`
          : (bought.reason || `Could not unlock ${name} right now.`)
        roomNoticeShop.value = true
        return
      }
      showToast(`Unlocked ${name}!`)
      await refresh()
      await loadCharacters()
    } finally {
      pickBusy.value = false
    }
    return
  }
  pickBusy.value = true
  try {
    if (id === 'none') {
      const current = state.value && state.value.stage && state.value.stage !== 'none' ? state.value.stage : ''
      if (current) await postGear(current, false, activeBot.value)
    } else {
      await postGear(id, true, activeBot.value)
    }
    await refresh()
    await loadCharacters()
  } finally {
    pickBusy.value = false
  }
}

async function loadBotChoices() {
  try {
    if (isStaticMode) {
      const body = await staticGetBots()
      if (alive && body && Array.isArray(body.bots)) botChoices.value = body.bots
      return
    }
    const response = await globalThis.fetch('/v1/bots', { headers: { Accept: 'application/json' } })
    if (!response.ok) return
    const body = await response.json()
    if (alive && body && Array.isArray(body.bots)) botChoices.value = body.bots
  } catch {
    // Switcher falls back to the current bot only.
  }
}

function onSwitchBot(value) {
  const id = value || 'default'
  localBotId.value = id
  try {
    globalThis.localStorage.setItem(BOT_KEY, id)
  } catch {
    // Selection still applies for this page view.
  }
  emit('select-bot', id)
}

function resetForBot() {
  lastHash = ''
  lastSeq = 0
  lastRank = 0
  lastGear = ''
  seenState = false
  state.value = null
  roomNotice.value = ''
  roomNoticeShop.value = false
  cacheKey.value += 1
}

watch(activeBot, async () => {
  resetForBot()
  await Promise.all([refresh(), loadCharacters()])
})

function playEmote(clip) {
  clipRequest.value = clip
  clipToken.value += 1
}

onMounted(async () => {
  const params = new globalThis.URLSearchParams(globalThis.location.search)
  minimal.value = params.get('minimal') === '1'
  if (!props.botId) localBotId.value = storedBot()
  setAuraOn.value = readAuraOn(activeBot.value)
  await Promise.all([refresh(), loadCharacters(), loadBotChoices()])
  connectEvents()
  treatTimer = globalThis.setInterval(() => {
    nowMs.value = Date.now()
  }, 1000)
})

onUnmounted(() => {
  alive = false
  stopPoll()
  if (source) source.close()
  if (toastTimer !== null) globalThis.clearTimeout(toastTimer)
  if (rankTimer !== null) globalThis.clearTimeout(rankTimer)
  if (treatTimer !== null) globalThis.clearInterval(treatTimer)
})
</script>

<template>
  <main
    class="live-avatar-stage"
    :class="{ minimal, aura }"
    data-testid="live-avatar-stage"
  >
    <AppHeader />
    <div
      v-if="!minimal"
      class="bot-switcher live-bot-switcher"
      data-testid="live-bot-switcher"
    >
      <label class="bot-switcher-label">
        <span class="bot-switcher-label-text">Editing</span>
        <ThemedSelect
          test-id="live-bot-select"
          size="compact"
          :model-value="activeBot"
          :options="botSelectOptions"
          @change="onSwitchBot"
        />
      </label>
      <span
        class="pill pill-wallet"
        data-testid="live-bot-editing"
      >{{ walletSlices }} {{ walletSlices === 1 ? 'slice' : 'slices' }} available</span>
    </div>
    <p
      class="live-avatar-status"
      data-testid="live-avatar-connection"
    >
      {{ connection }}
    </p>
    <p
      v-if="toast"
      class="live-avatar-toast"
      data-testid="live-avatar-toast"
      role="status"
    >
      {{ toast }}
    </p>
    <div
      v-if="state"
      class="status-pills live-avatar-pills"
    >
      <button
        class="pill pill-rank live-avatar-rank"
        :class="{ flash: rankFlash }"
        :data-testid="setLook.badge ? 'live-set-badge' : 'live-avatar-rank'"
        type="button"
        @click="toggleSetAura"
      >
        Rank {{ state.ledger.baker_rank }} · {{ state.ledger.baker_rank_title }}
        <template v-if="setLook.badge">
          · {{ setLook.badge }}
        </template>
      </button>
      <span
        v-if="setLook.roomVibe"
        class="set-vibe-pill"
        data-testid="live-set-vibe"
      >
        {{ setLook.roomVibe }}
      </span>
      <span
        class="pill pill-wallet"
        data-testid="live-avatar-ledger"
      >
        {{ state.ledger.balance_slices }} {{ state.ledger.balance_slices === 1 ? 'slice' : 'slices' }} available
        · {{ walletCakes }} {{ walletCakes === 1 ? 'cake' : 'cakes' }}
      </span>
    </div>
    <div
      v-if="state"
      class="live-avatar-frame"
      :class="{ staged: Boolean(stageSrc), bedroom: state.stage === 'bedroom', bathroom: state.stage === 'bathroom', kitchen: state.stage === 'kitchen', 'living-room': state.stage === 'living_room' }"
    >
      <div
        class="live-avatar-scene"
        :class="{ bedroom: state.stage === 'bedroom', bathroom: state.stage === 'bathroom', kitchen: state.stage === 'kitchen', 'living-room': state.stage === 'living_room' }"
        :data-tod="stageSrc ? todBand : undefined"
        :data-tod-instant="stageSrc && todInstant ? '1' : undefined"
        :style="stageStyle"
      >
        <StageViewport
          :active="Boolean(stageSrc)"
          :focus-x="focus.x"
          :focus-y="focus.y"
          :reset-key="state.stage || 'none'"
        >
          <img
            v-if="stageSrc"
            alt=""
            class="live-avatar-plate"
            data-testid="live-avatar-plate"
            :src="stageSrc"
          >
          <StageLighting
            v-if="stageSrc"
            layer="halos"
            :layout="state.stage_layout"
            :pieces="furniture"
          />
          <RoomFurniture
            :pieces="furniture"
            :room="state.stage"
          />
          <StageLighting
            v-if="stageSrc"
            layer="scrim"
            :layout="state.stage_layout"
            :pieces="furniture"
          />
          <AgentAvatar
            :anchor-offsets="state.anchor_offsets"
            :animations="state.animations"
            :bounds="state.bounds"
            :bounds-source="state.bounds_source"
            :cache-key="cacheKey"
            :celebrate-token="celebrateToken"
            :character="state.character.id"
            :clip-request="clipRequest"
            :clip-token="clipToken"
            current-sprite
            :bot-id="activeBot"
            :equipped-ids="equippedIds"
            :gear-items="gearItems"
            :treat-ids="treatIds"
            :set-aura="setLook.activeAura"
            :set-fx="setLook.activeFx"
            :set-shape="setLook.activeShape"
            :room-vibe="Boolean(setLook.roomVibe)"
            :walk-enabled="Boolean(stageSrc)"
            :walk-furniture="furniture"
            :walk-layout="state.stage_layout"
            :walk-room="state.stage || ''"
          />
        </StageViewport>
      </div>
      <TodSwitcher
        v-if="stageSrc"
        :band="todBand"
        :override="todOverride"
        :label="todCaption"
        @pick="pickTod"
      />
      <p class="live-avatar-name">
        {{ state.character.display_name }}
      </p>
      <label
        v-if="!minimal && stages.length"
        class="live-avatar-room"
      >
        Room
        <ThemedSelect
          test-id="live-avatar-stage-pick"
          size="stage"
          :disabled="pickBusy"
          :model-value="state && state.stage ? state.stage : 'none'"
          :options="stageSelectOptions"
          @change="onPickStage"
        />
      </label>
      <p
        v-if="!minimal && roomNotice"
        class="room-lock-notice"
        data-testid="live-room-lock-notice"
        role="status"
      >
        {{ roomNotice }}
        <a
          v-if="roomNoticeShop"
          :href="shopRoomsHref()"
        >Open the Shop's Rooms tab</a>
      </p>
      <div
        v-if="!minimal"
        class="live-avatar-emotes"
        data-testid="live-avatar-emotes"
      >
        <button
          type="button"
          data-testid="emote-floss"
          @click="playEmote('floss')"
        >
          Floss
        </button>
        <button
          type="button"
          data-testid="emote-shuffle"
          @click="playEmote('shuffle')"
        >
          Shuffle
        </button>
        <button
          type="button"
          data-testid="emote-victory"
          @click="playEmote('victory')"
        >
          Victory
        </button>
      </div>
    </div>
    <ul
      v-if="!minimal && chips.length"
      class="live-avatar-chips"
      data-testid="live-avatar-chips"
    >
      <li
        v-for="chip in chips"
        :key="chip.slot"
      >
        {{ chip.label || chip.name || chip.sku || chip.id }}
      </li>
    </ul>
    <details
      v-if="!minimal"
      class="live-avatar-drawer"
      :open="drawerOpen"
      @toggle="drawerOpen = $event.target.open"
    >
      <summary>Controls</summary>
      <label v-if="characters.length">
        Character
        <ThemedSelect
          test-id="live-avatar-character"
          size="stage"
          :disabled="pickBusy"
          :model-value="state ? state.character.id : ''"
          :options="characterSelectOptions"
          @change="onPick"
        />
      </label>
      <label class="live-avatar-minimal">
        <input
          v-model="minimal"
          data-testid="live-avatar-minimal"
          type="checkbox"
        >
        Simple view
      </label>
      <a
        class="top-nav"
        href="/app/"
      >Avatar page</a>
    </details>
  </main>
</template>
