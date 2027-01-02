<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { postCartridgeAction } from '../adapters/api.js'
import { chiptune } from '../audio/chiptune.js'
import { exportCartridgeCardPNG } from '../utils/cartridgeCard.js'

const props = defineProps({
  session: { type: Object, required: true },
})

const emit = defineEmits(['update:session', 'restart', 'exit'])

const command = ref('')
const busy = ref(false)
const phosphor = ref('green')
const seedCopied = ref(false)
const history = ref([])
const histIdx = ref(-1)
const tabHint = ref('')
const outputRef = ref(null)
const awardToast = ref(null)
const mudRootRef = ref(null)
const isFullscreen = ref(false)
let usedNativeFullscreen = false
let tickTimer = null
let tickInFlight = false

const mudState = computed(() => props.session?.state || {})
const asciiLines = computed(() => props.session?.avatar_ascii || [])
const attributed = computed(() => props.session?.attributed_cakes || [])
const logLines = computed(() => props.session?.log || [])
const currentRoom = computed(() => mudState.value?.rooms?.[mudState.value?.room_id] || null)

const activeQuestCount = computed(() => {
  const qs = mudState.value?.quests || {}
  return Object.values(qs).filter((q) => q && q.status === 'active').length
})

const equipmentSummary = computed(() => {
  const eq = mudState.value?.equipment || {}
  return [
    ['WEP', eq.weapon?.name || mudState.value?.equipped_weapon || 'Rolling Pin'],
    ['ARM', eq.armor?.name || mudState.value?.equipped_armor || 'Apron'],
    ['HEAD', eq.head?.name || '—'],
    ['HANDS', eq.hands?.name || '—'],
    ['CHARM', eq.trinket?.name || '—'],
  ]
})

const inlinePromptText = computed(() => {
  const st = mudState.value || {}
  const hp = (st.hp ?? 0) + '/' + (st.max_hp ?? 42)
  const inf = (st.infection ?? 0) + '%'
  const noise = (st.noise ?? 0) + '%'
  const clock = 'Day ' + (st.day || 1) + ' ' + (st.time_of_day || 'Dusk')
  const room = currentRoom.value?.name || 'Patient Zero Bakery'
  const flags = []
  if (st.active_siege?.active) flags.push('SIEGE W' + st.active_siege.wave + '/' + st.active_siege.total_waves)
  if (st.guarding) flags.push('GUARD')
  const tail = flags.length ? ' · ' + flags.join(' · ') : ''
  return '[HP ' + hp + ' · INF ' + inf + ' · NOISE ' + noise + ' · ' + clock + ' · ' + room + tail + '] >'
})

const musicContext = computed(() => {
  const st = mudState.value || {}
  const rm = currentRoom.value
  const roomId = st.room_id || 'bakery'
  if (st.victory_ending) return 'victory'
  if (props.session?.status !== 'active' || (st.hp ?? 1) <= 0 || (st.infection ?? 0) >= 100) return 'gameover'
  if (st.active_siege?.active) return 'siege'
  if ((rm?.zombies || []).length > 0) return 'combat'
  if (st.safehouses && st.safehouses[roomId]) return 'safehouse'
  if (st.time_of_day === 'Night' || st.time_of_day === 'Dusk' || st.hazard_mod === 'Rolling Blackout' || st.hazard_mod === 'Siren Loop') {
    return 'night'
  }
  return 'explore'
})

function emitMusicContext() {
  if (typeof globalThis.window !== 'undefined' && typeof globalThis.CustomEvent === 'function') {
    globalThis.window.dispatchEvent(new globalThis.CustomEvent('llmcake:music-context', {
      detail: { game: 'mud', context: musicContext.value },
    }))
  }
}

watch(musicContext, () => {
  emitMusicContext()
}, { immediate: true })

const contextQuickCommands = computed(() => {
  const st = mudState.value || {}
  const rm = currentRoom.value || {}
  const roomId = st.room_id || 'bakery'
  const isSafe = Boolean(st.safehouses && st.safehouses[roomId])
  const cmds = []
  const add = (c) => {
    if (!cmds.includes(c)) cmds.push(c)
  }

  if (st.active_siege?.active) {
    add('defend')
    add('attack')
    add('barricade')
    add('guard')
    add('flee')
  } else if ((rm.zombies || []).length > 0) {
    add('consider')
    add('attack')
    add('guard')
    add('flee')
  }

  if ((rm.corpses || []).length > 0) add('loot')
  if ((rm.items || []).length > 0) add('take')
  if (rm.survivor) {
    add('talk')
    if (!rm.survivor.resolved) {
      add('rescue')
      add('trade')
    }
  }
  if (rm.puzzle && !rm.puzzle.solved) add('puzzle')
  const locks = rm.locked_exits || {}
  for (const [dir, lk] of Object.entries(locks)) {
    if (lk && !lk.unlocked) add('unlock ' + dir)
  }
  if (rm.secret_hint && !rm.secret_found) add('search')
  if ((st.perk_points || 0) > 0) add('perks')
  if (!isSafe && (rm.zombies || []).length === 0) add('claim')
  if (isSafe && !st.active_siege?.active) {
    add('barricade')
    add('defend')
  }
  if (st.tutorial_step > 0 && !st.tutorial_done) add('skip tutorial')

  for (const base of ['look', 'examine', 'scan', 'scavenge', 'eq', 'quests', 'recipes', 'help']) {
    add(base)
  }
  return cmds
})

const miniMap = computed(() => {
  const cur = mudState.value?.room_id || 'bakery'
  const safes = mudState.value?.safehouses || {}
  const rooms = mudState.value?.rooms || {}
  const cell = (id, label) => {
    if (cur === id) return '[YOU]'
    if (safes[id]) return '[SAF]'
    if ((rooms[id]?.zombies || []).length > 0) return '[!' + label.slice(0, 2) + ']'
    return '[' + label + ']'
  }
  const hasMill = Boolean(rooms.mill)
  const hasFire = Boolean(rooms.firehouse)
  const hasArc = Boolean(rooms.arcade)
  const hasBlr = Boolean(rooms.boiler)
  const hasBio = Boolean(rooms.biovault)
  const hasPnt = Boolean(rooms.penthouse)
  const hasVlt = Boolean(rooms.secret_vault)
  const hasLab = Boolean(rooms.secret_lab)
  const lines = []
  if (hasPnt) lines.push('          ' + cell('penthouse', 'PNT') + ' (up)')
  if (hasArc) {
    lines.push('          ' + cell('arcade', 'ARC'))
    lines.push('            |')
  }
  lines.push(cell('gate', 'GAT') + '---' + cell('tower', 'TWR') + '---' + cell('clocktower', 'CLK'))
  lines.push('  |       |       |')
  lines.push('  |     ' + cell('clinic', 'CLN') + '---+')
  lines.push('  |       |       |')
  const midLeft = hasFire ? cell('firehouse', 'FIR') + '-' : ''
  const midRight = hasMill ? '-' + cell('mill', 'MIL') : ''
  lines.push(midLeft + cell('diner', 'DNR') + '---' + cell('bakery', 'BKR') + '---' + cell('hardware', 'HDW') + midRight)
  if (hasVlt) {
    lines.push('          |   \\-' + cell('secret_vault', 'VLT') + ' (secret)')
  } else {
    lines.push('          |')
  }
  lines.push('        ' + cell('subway', 'SUB') + (hasBlr ? '-' + cell('boiler', 'BLR') : ' (down)'))
  if (hasLab) lines.push('          | ' + cell('secret_lab', 'LAB') + ' (secret)')
  if (hasBio) lines.push('                | ' + cell('biovault', 'BIO') + ' (down)')
  lines.push('LEGEND: [YOU] [SAF]=Safehouse [!xx]=Horde')
  return lines.join('\n')
})

function lineClass(line) {
  if (line.startsWith('=== ') || line.startsWith('======')) return 'ansi-title'
  if (line.startsWith('> ')) return 'ansi-cmd'
  if (line.includes('[SIEGE]') || line.includes('🚨')) return 'ansi-siege'
  if (line.includes('CRITICAL!') || line.includes('OBLITERATES') || line.includes('CRUSHES') || line.includes('DECIMATES') || line.includes('DISMEMBERS') || line.includes('ANNIHILATES') || line.includes('💥')) return 'ansi-combat'
  if (line.includes('[!]') || line.includes('Bites you') || line.includes('WARNING') || line.includes('☣️') || line.includes('YOU FELL')) return 'ansi-danger'
  if (line.includes('[HAZARD]') || line.includes('🔒')) return 'ansi-hazard'
  if (line.includes('[QUEST]') || line.includes('[GUIDE') || line.includes('🔍 SECRET')) return 'ansi-quest'
  if (line.includes('[AMBIENT]') || line.includes('[CLOCK]')) return 'ansi-ambient'
  if (line.includes('[CORPSE]') || line.startsWith('On the floor:') || line.includes('🎒 LOOT') || line.includes('🔧 CRAFTED') || line.includes('✨')) return 'ansi-loot'
  if (line.includes('VICTORY') || line.includes('SAFEHOUSE') || line.includes('BUILT') || line.includes('[Cake Attribution') || line.includes('⭐ LEVEL UP') || line.includes('🏆') || line.includes('🔓 UNLOCKED') || line.includes('👑')) return 'ansi-gold'
  if (line.startsWith('Exits:') || line.includes('[SURVIVOR]') || line.includes('[PRESENT]') || line.includes('[CONSIDER]') || line.includes('[EXAMINE]')) return 'ansi-cyan'
  if (line.includes('[FILE ')) return 'ansi-lore'
  if (line.trim().startsWith('~ "') || line.includes('say,') || line.includes('says,')) return 'ansi-chat'
  return 'ansi-base'
}

const VERB_COMPLETIONS = [
  'look', 'scan', 'examine', 'consider', 'attack', 'guard', 'defend', 'flee',
  'sneak', 'loot', 'take', 'equip', 'eq', 'use', 'cure', 'recipes', 'craft',
  'unlock', 'search', 'scavenge', 'claim', 'barricade', 'build', 'talk',
  'quests', 'perks', 'perk', 'rescue', 'trade', 'raid', 'supply', 'puzzle',
  'solve', 'broadcast', 'inventory', 'status', 'avatar', 'cakes', 'lore',
  'awards', 'who', 'say', 'graffiti', 'skip tutorial', 'help',
  'north', 'south', 'east', 'west', 'up', 'down',
]

const RECIPE_IDS = [
  'antidote', 'medkit', 'flashbang', 'headlamp', 'sugar-cleaver',
  'insulated-gloves', 'kevlar-vest', 'lucky-whisk', 'barricade-kit',
  'keycard', 'great-antidote',
]

const BUILD_TYPES = [
  'watchtower', 'medbay', 'turret', 'bakery-lab', 'solar-gen', 'triage-ward', 'rail-mortar',
]

const PERK_IDS = ['iron-stomach', 'night-owl', 'heavy-hitter', 'field-engineer']

function getArgCompletions(verb) {
  const st = mudState.value || {}
  const rm = currentRoom.value || {}
  const v = verb.toLowerCase()
  const roomTargets = () => {
    const out = []
    for (const z of rm.zombies || []) out.push(z.name)
    for (const cp of rm.corpses || []) out.push(cp.name)
    for (const it of rm.items || []) out.push(it.Name || it.name)
    if (rm.survivor) out.push(rm.survivor.name)
    for (const dir of Object.keys(rm.locked_exits || {})) out.push(dir)
    for (const it of st.inventory || []) out.push(it.name)
    return out.filter(Boolean)
  }

  if (v === 'craft') return RECIPE_IDS
  if (v === 'build') return BUILD_TYPES
  if (v === 'perk' || v === 'perks') return PERK_IDS
  if (v === 'unlock' || v === 'open') {
    return Object.entries(rm.locked_exits || {})
      .filter(([, lk]) => lk && !lk.unlocked)
      .map(([d]) => d)
  }
  if (v === 'attack' || v === 'k' || v === 'kill' || v === 'consider' || v === 'con') {
    return (rm.zombies || []).map((z) => z.name)
  }
  if (v === 'equip' || v === 'wield' || v === 'wear') {
    return (st.inventory || [])
      .filter((it) => ['weapon', 'armor', 'head', 'hands', 'trinket'].includes(it.kind))
      .map((it) => it.name)
  }
  if (v === 'use' || v === 'drink' || v === 'eat' || v === 'cure') {
    return (st.inventory || [])
      .filter((it) => it.kind === 'cure' || it.kind === 'consumable')
      .map((it) => it.name)
  }
  if (v === 'take' || v === 'get') {
    return (rm.items || []).map((it) => it.name)
  }
  if (v === 'loot') {
    return (rm.corpses || []).map((cp) => cp.name)
  }
  if (v === 'talk' || v === 'chat') {
    return rm.survivor ? [rm.survivor.name] : []
  }
  if (v === 'examine' || v === 'ex' || v === 'exam' || v === 'inspect') {
    return roomTargets()
  }
  return Object.keys(rm.exits || {})
}

function handleTabComplete() {
  const raw = command.value
  const trimmed = raw.trimStart()
  const spaceIdx = trimmed.indexOf(' ')
  if (spaceIdx < 0) {
    const prefix = trimmed.toLowerCase()
    const matches = VERB_COMPLETIONS.filter((v) => v.startsWith(prefix))
    if (matches.length === 1) {
      command.value = matches[0]
      tabHint.value = ''
    } else if (matches.length > 1) {
      tabHint.value = 'Tab matches: ' + matches.slice(0, 8).join(', ')
    }
    return
  }
  const verb = trimmed.slice(0, spaceIdx)
  const argPrefix = trimmed.slice(spaceIdx + 1).toLowerCase()
  const cands = [...new Set(getArgCompletions(verb))]
  const matches = cands.filter((c) => c.toLowerCase().startsWith(argPrefix) || c.toLowerCase().includes(argPrefix))
  if (matches.length === 1) {
    command.value = verb + ' ' + matches[0]
    tabHint.value = ''
  } else if (matches.length > 1) {
    tabHint.value = 'Tab targets: ' + matches.slice(0, 6).join(', ')
  }
}

function copySeedCode() {
  const code = props.session?.seed_code || mudState.value?.seed_code
  if (!code) return
  globalThis.navigator?.clipboard?.writeText(code).catch(() => {})
  seedCopied.value = true
  globalThis.setTimeout(() => { seedCopied.value = false }, 1600)
}

function onExportMudCard() {
  const st = mudState.value || {}
  exportCartridgeCardPNG({
    gameTitle: 'CRUMB ZERO MUD',
    subtitle: 'SWEETS ZOMBIE TEXT ADVENTURE',
    seedCode: props.session?.seed_code || st.seed_code || 'CRUMB-RUN',
    playerName: props.session?.player_name || 'Bimble',
    cakeName: st.equipment?.weapon?.source_cake || 'Emergency Ration Cake',
    score: props.session?.score || 0,
    progressLabel: 'DAY ' + (st.day || 1) + ' · TURN ' + (props.session?.turn || 0),
    branchLabel: st.story_arc || st.victory_ending || 'SURVIVAL',
    weaponName: st.equipped_weapon || 'Rolling Pin',
    weaponRarity: st.equipped_weapon_rarity || 'common',
    armorName: st.equipped_armor || 'Canvas Apron',
    armorRarity: st.equipped_armor_rarity || 'common',
    isDaily: Boolean(props.session?.is_daily),
    dailyRanked: Boolean(props.session?.daily_ranked),
    accentColor: '#34d399',
  })
}

async function scrollBottom() {
  await nextTick()
  if (outputRef.value) {
    outputRef.value.scrollTop = outputRef.value.scrollHeight
  }
}

async function runCommand(raw) {
  const cmd = String(raw ?? command.value).trim()
  if (!cmd || busy.value || props.session.status !== 'active') return
  busy.value = true
  tabHint.value = ''
  history.value.unshift(cmd)
  if (history.value.length > 40) history.value.pop()
  histIdx.value = -1
  command.value = ''
  try {
    const res = await postCartridgeAction('hidden-mud', props.session.id, { command: cmd })
    if (res.ok) {
      const { session, sfx, newly_unlocked_awards: newAwards } = res.data
      emit('update:session', session)
      if (Array.isArray(sfx)) {
        sfx.forEach((name) => chiptune.playSFX(name))
      }
      if (Array.isArray(newAwards) && newAwards.length > 0) {
        awardToast.value = newAwards[0]
        globalThis.setTimeout(() => { awardToast.value = null }, 4500)
      }
      await scrollBottom()
    }
  } finally {
    busy.value = false
  }
}

async function runAmbientTick() {
  if (busy.value || tickInFlight || props.session?.status !== 'active' || !props.session?.id) return
  tickInFlight = true
  try {
    const res = await postCartridgeAction('hidden-mud', props.session.id, { command: 'tick' })
    if (res.ok && res.data?.session) {
      emit('update:session', res.data.session)
      if (Array.isArray(res.data.sfx)) {
        res.data.sfx.forEach((name) => chiptune.playSFX(name))
      }
      await scrollBottom()
    }
  } catch {
    // Silent background tick; ignore transient network hiccups
  } finally {
    tickInFlight = false
  }
}

function onInputKeyDown(e) {
  if (e.key === 'Tab') {
    e.preventDefault()
    handleTabComplete()
    return
  }
  tabHint.value = ''
  if (e.key === 'ArrowUp') {
    e.preventDefault()
    if (history.value.length > 0 && histIdx.value + 1 < history.value.length) {
      histIdx.value++
      command.value = history.value[histIdx.value]
    }
  } else if (e.key === 'ArrowDown') {
    e.preventDefault()
    if (histIdx.value > 0) {
      histIdx.value--
      command.value = history.value[histIdx.value]
    } else {
      histIdx.value = -1
      command.value = ''
    }
  }
}

watch(() => props.session?.log?.length, () => {
  scrollBottom()
})

function setPageScrollLock(lock) {
  const doc = globalThis.document
  if (!doc) return
  for (const el of [doc.documentElement, doc.body]) {
    if (el) el.style.overflow = lock ? 'hidden' : ''
  }
  const app = doc.getElementById('app')
  if (app) app.style.display = lock ? 'none' : ''
  if (lock) globalThis.window.scrollTo(0, 0)
}

function applyFullscreenState(next) {
  isFullscreen.value = next
  setPageScrollLock(next)
  scrollBottom()
}

async function toggleFullscreen() {
  const next = !isFullscreen.value
  applyFullscreenState(next)
  const el = mudRootRef.value
  const doc = globalThis.document
  if (!el) return
  try {
    if (next && el.requestFullscreen && !doc.fullscreenElement) {
      await el.requestFullscreen()
      usedNativeFullscreen = Boolean(doc.fullscreenElement)
    } else if (!next && doc.fullscreenElement) {
      await doc.exitFullscreen()
    }
  } catch {
    usedNativeFullscreen = false
  }
}

function onFsChange() {
  const doc = globalThis.document
  if (doc.fullscreenElement) {
    usedNativeFullscreen = true
  } else if (usedNativeFullscreen && isFullscreen.value) {
    usedNativeFullscreen = false
    applyFullscreenState(false)
  }
}

function onWindowKeyDown(e) {
  if (e.key === 'Escape' && isFullscreen.value) {
    e.preventDefault()
    toggleFullscreen()
  }
}

onMounted(() => {
  // Report the real room context (e.g. safehouse) instead of the legacy 'mud' -> explore track.
  emitMusicContext()
  scrollBottom()
  globalThis.document.addEventListener('fullscreenchange', onFsChange)
  globalThis.window.addEventListener('keydown', onWindowKeyDown)
  tickTimer = globalThis.setInterval(runAmbientTick, 25000)
})

onUnmounted(() => {
  if (tickTimer) {
    globalThis.clearInterval(tickTimer)
    tickTimer = null
  }
  globalThis.document.removeEventListener('fullscreenchange', onFsChange)
  globalThis.window.removeEventListener('keydown', onWindowKeyDown)
  if (isFullscreen.value && globalThis.document.fullscreenElement) {
    globalThis.document.exitFullscreen().catch(() => {})
  }
  setPageScrollLock(false)
})
</script>

<template>
  <Teleport
    to="body"
    :disabled="!isFullscreen"
  >
    <section
      ref="mudRootRef"
      :class="['mud-terminal', 'phosphor-' + phosphor, { 'is-fullscreen': isFullscreen }]"
      data-testid="bakery-mud-terminal"
    >
      <div class="mud-topbar">
        <div>
          <p class="eyebrow">
            SECRET CARTRIDGE · THE BAKERY BELOW: CRUMB ZERO (1989 CLASSIC MUD v6.0)
          </p>
          <h3>
            {{ currentRoom?.name || 'Patient Zero Bakery' }}
            <span
              v-if="mudState.active_siege?.active"
              class="siege-badge"
            >🚨 SIEGE W{{ mudState.active_siege.wave }}/{{ mudState.active_siege.total_waves }}</span>
            <span
              v-if="mudState.victory_ending"
              class="victory-badge"
            >🏆 {{ mudState.victory_ending }}</span>
          </h3>
        </div>
        <div class="mud-controls">
          <button
            v-if="session.seed_code || mudState.seed_code"
            class="arcade-btn btn-secondary btn-sm"
            data-testid="mud-seed-code-btn"
            type="button"
            @click="copySeedCode"
          >
            {{ seedCopied ? '✓ Copied!' : (session.seed_code || mudState.seed_code) }}
          </button>
          <button
            class="arcade-btn btn-gold btn-sm"
            data-testid="export-mud-card-btn"
            type="button"
            @click="onExportMudCard"
          >
            📀 Export 8-Bit Card PNG
          </button>
          <button
            class="arcade-btn btn-secondary btn-sm"
            type="button"
            @click="phosphor = phosphor === 'green' ? 'amber' : 'green'"
          >
            Phosphor: {{ phosphor === 'green' ? 'P31 Green' : 'P3 Amber' }}
          </button>
          <button
            class="arcade-btn btn-secondary btn-sm"
            data-testid="mud-fullscreen-btn"
            type="button"
            @click="toggleFullscreen"
          >
            {{ isFullscreen ? 'Exit Fullscreen [Esc]' : '⛶ Fullscreen' }}
          </button>
          <button
            class="arcade-btn btn-secondary btn-sm"
            type="button"
            @click="emit('restart')"
          >
            Reconnect
          </button>
          <button
            class="arcade-btn btn-cyan btn-sm"
            type="button"
            @click="emit('exit')"
          >
            Eject Cartridge
          </button>
        </div>
      </div>

      <div
        v-if="awardToast"
        class="mud-award-toast"
        data-testid="mud-award-toast"
      >
        🏆 ACHIEVEMENT UNLOCKED: {{ awardToast.icon }} {{ awardToast.title }} — {{ awardToast.description }}
      </div>

      <div class="mud-grid">
        <div class="crt-bezel">
          <div
            aria-hidden="true"
            class="crt-scanlines"
          />
          <div class="crt-status">
            <span>HP {{ mudState.hp ?? 0 }}/{{ mudState.max_hp ?? 42 }}</span>
            <span :class="{ 'inf-warn': (mudState.infection ?? 0) >= 50 }">INF {{ mudState.infection ?? 0 }}%</span>
            <span>NOISE {{ mudState.noise ?? 0 }}%</span>
            <span>ATK {{ mudState.atk ?? 7 }} / DEF {{ mudState.def ?? 2 }}</span>
            <span>MATS {{ mudState.materials ?? 0 }} · HERBS {{ mudState.herbs ?? 0 }}</span>
            <span>DAY {{ mudState.day || 1 }} {{ (mudState.time_of_day || 'Dusk').toUpperCase() }}</span>
            <span>PATH {{ mudState.path || 'Survivor' }}</span>
            <span>SCORE {{ session.score }}</span>
          </div>

          <div
            ref="outputRef"
            class="crt-output"
            data-testid="mud-output"
          >
            <div
              v-for="(line, idx) in logLines"
              :key="idx"
              :class="['crt-line', lineClass(line)]"
            >
              {{ line || '\u00a0' }}
            </div>
          </div>

          <div class="inline-mud-prompt">
            {{ inlinePromptText }}
          </div>
          <div
            v-if="tabHint"
            class="tab-hint"
          >
            {{ tabHint }}
          </div>

          <form
            class="crt-prompt"
            @submit.prevent="runCommand()"
          >
            <span class="prompt-glyph">&gt;</span>
            <input
              v-model="command"
              :disabled="busy || session.status !== 'active'"
              aria-label="MUD command input"
              autocomplete="off"
              class="crt-input"
              data-testid="mud-input"
              placeholder="Tab to autocomplete · examine, consider, attack, guard, loot, talk, recipes, search..."
              type="text"
              @keydown="onInputKeyDown"
            >
            <button
              :disabled="busy || session.status !== 'active'"
              class="crt-send"
              type="submit"
            >
              SEND
            </button>
          </form>

          <div class="quick-cmds">
            <button
              v-for="q in contextQuickCommands"
              :key="q"
              :class="['cmd-chip', { 'cmd-chip-hot': q === 'attack' || q === 'defend' || q === 'loot' || q === 'talk' || q.startsWith('unlock') || q === 'search' }]"
              type="button"
              @click="runCommand(q)"
            >
              {{ q }}
            </button>
          </div>
        </div>

        <aside class="mud-sidebar">
          <div class="crt-card">
            <p class="crt-label">
              LIVE CRUMB ZERO TOWN MAP
            </p>
            <pre class="mini-map">{{ miniMap }}</pre>
            <p class="crt-exp">
              Clock: Day {{ mudState.day || 1 }} {{ mudState.time_of_day || 'Dusk' }} · Hazard: {{ mudState.hazard_mod || 'Clear Night' }}
            </p>
            <p class="crt-exp">
              Story: {{ mudState.story_arc || 'The Outbreak Night' }} · Quests: {{ activeQuestCount }} active · Perks: {{ (mudState.perks || []).length }}
            </p>
            <p class="crt-exp">
              Expansions: Dist T{{ mudState.expansions?.outer_districts || 0 }} · Blue T{{ mudState.expansions?.fortress_blueprints || 0 }} · Net T{{ mudState.expansions?.survivor_network || 0 }} · Sub T{{ mudState.expansions?.underground_tunnels || 0 }}
            </p>
          </div>

          <div class="crt-card">
            <p class="crt-label">
              5-SLOT SURVIVAL GEAR ('eq')
            </p>
            <ul class="attr-list">
              <li
                v-for="[slot, name] in equipmentSummary"
                :key="slot"
              >
                <strong>{{ slot }}:</strong> {{ name }}
              </li>
            </ul>
          </div>

          <div class="crt-card">
            <p class="crt-label">
              YOUR 1989 ASCII AVATAR
            </p>
            <pre class="ascii-art">{{ asciiLines.join('\n') }}</pre>
          </div>

          <div class="crt-card">
            <p class="crt-label">
              OUTBREAK CAKE ATTRIBUTION
            </p>
            <ul class="attr-list">
              <li
                v-for="ac in attributed"
                :key="ac.role + ac.seq"
              >
                <strong>{{ ac.role }}:</strong> {{ ac.cake_name }}
              </li>
            </ul>
          </div>
        </aside>
      </div>
    </section>
  </Teleport>
</template>

<style scoped>
.mud-terminal.is-fullscreen,
.mud-terminal:fullscreen {
  position: fixed;
  inset: 0;
  z-index: 80;
  width: 100vw;
  height: 100vh;
  width: 100dvw;
  height: 100dvh;
  max-width: none;
  margin: 0;
  padding: clamp(0.625rem, 1.2vw, 1.75rem) clamp(0.75rem, 1.6vw, 2.25rem);
  box-sizing: border-box;
  background: #020805;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.mud-terminal.is-fullscreen .mud-topbar h3 {
  color: var(--crt-fg);
  font-size: clamp(1.1rem, 1.5vw, 1.9rem);
}
.mud-terminal.is-fullscreen .mud-topbar .eyebrow {
  font-size: clamp(0.7rem, 0.8vw, 1rem);
}
.mud-terminal.is-fullscreen .mud-grid {
  flex: 1 1 auto;
  min-height: 0;
  grid-template-columns: minmax(0, 2.3fr) minmax(17.5rem, 0.85fr);
  gap: clamp(0.75rem, 1vw, 1.5rem);
}
.mud-terminal.is-fullscreen .crt-bezel {
  display: flex;
  flex-direction: column;
  min-height: 0;
  height: 100%;
}
.mud-terminal.is-fullscreen .crt-output {
  flex: 1 1 auto;
  height: auto;
  min-height: 0;
  font-size: clamp(0.95rem, 1.05vw, 1.5rem);
  line-height: 1.5;
}
.mud-terminal.is-fullscreen .crt-status {
  font-size: clamp(0.8rem, 0.9vw, 1.2rem);
}
.mud-terminal.is-fullscreen .inline-mud-prompt {
  font-size: clamp(0.78rem, 0.88vw, 1.15rem);
}
.mud-terminal.is-fullscreen .crt-input {
  font-size: clamp(0.95rem, 1.05vw, 1.45rem);
}
.mud-terminal.is-fullscreen .cmd-chip,
.mud-terminal.is-fullscreen .crt-send {
  font-size: clamp(0.75rem, 0.85vw, 1.1rem);
  padding: 0.3rem 0.65rem;
}
.mud-terminal.is-fullscreen .mud-sidebar {
  min-height: 0;
  overflow-y: auto;
}
.mud-terminal.is-fullscreen .mini-map,
.mud-terminal.is-fullscreen .ascii-art {
  font-size: clamp(0.8rem, 0.95vw, 1.35rem);
  line-height: 1.35;
}
.mud-terminal.is-fullscreen .crt-label,
.mud-terminal.is-fullscreen .attr-list,
.mud-terminal.is-fullscreen .crt-exp {
  font-size: clamp(0.75rem, 0.85vw, 1.15rem);
}
.mud-terminal:not(.is-fullscreen) {
  container-type: inline-size;
}
.mud-terminal:not(.is-fullscreen) .crt-output,
.mud-terminal:not(.is-fullscreen) .crt-input {
  font-size: clamp(0.9375rem, 0.55rem + 1.1cqi, 1.6rem);
}
.mud-terminal:not(.is-fullscreen) .inline-mud-prompt,
.mud-terminal:not(.is-fullscreen) .crt-send {
  font-size: clamp(0.82rem, 0.5rem + 0.9cqi, 1.4rem);
}

@media (max-width: 900px) {
  .mud-terminal.is-fullscreen .mud-grid {
    grid-template-columns: 1fr;
    overflow-y: auto;
  }
}
.mud-terminal {
  --crt-fg: #4ade80;
  --crt-dim: #22c55e;
  --crt-bg: #041109;
  --crt-border: rgba(74, 222, 128, 0.35);
  --crt-ambient: #6ee7b7;
  color: var(--crt-fg);
}
.mud-terminal.phosphor-amber {
  --crt-fg: #fbbf24;
  --crt-dim: #d97706;
  --crt-bg: #120c03;
  --crt-border: rgba(251, 191, 36, 0.35);
  --crt-ambient: #fcd34d;
}
.mud-topbar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.75rem;
  margin-bottom: 0.75rem;
}
.mud-topbar h3 {
  margin: 0.15rem 0 0;
  color: var(--fg);
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.5rem;
}
.victory-badge {
  font-size: 0.72rem;
  background: rgba(255, 210, 77, 0.2);
  color: #fde047;
  border: 0.0625rem solid var(--ui-border);
  border-radius: 62.4375rem;
  padding: 0.15rem 0.55rem;
}
.siege-badge {
  font-size: 0.72rem;
  background: rgba(244, 63, 94, 0.25);
  color: #fda4af;
  border: 0.0625rem solid var(--ui-border);
  border-radius: 62.4375rem;
  padding: 0.15rem 0.55rem;
}
.mud-award-toast {
  margin-bottom: 0.65rem;
  padding: 0.55rem 0.85rem;
  border-radius: 0.625rem;
  background: linear-gradient(90deg, #2e1065, #1e1b4b);
  border: 0.125rem solid var(--ui-border);
  color: #fef08a;
  font-family: var(--font-sans);
  font-size: 0.8rem;
  font-weight: 700;
}
.mud-controls {
  display: flex;
  gap: 0.45rem;
  flex-wrap: wrap;
}
.mud-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.85fr) minmax(15.625rem, 1fr);
  gap: 0.85rem;
}
.crt-bezel {
  position: relative;
  background: var(--crt-bg);
  border: 0.125rem solid var(--ui-border);
  border-radius: 0.75rem;
  padding: 0.75rem;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  overflow: hidden;
  box-shadow: var(--ui-card-shadow);
}
.crt-scanlines {
  position: absolute;
  inset: 0;
  pointer-events: none;
  background: repeating-linear-gradient(
    to bottom,
    rgba(255, 255, 255, 0.03) 0rem,
    rgba(255, 255, 255, 0.03) 0.0625rem,
    transparent 0.125rem,
    transparent 0.25rem
  );
}
.crt-status {
  display: flex;
  flex-wrap: wrap;
  gap: 0.6rem;
  font-size: 0.74rem;
  font-weight: 700;
  padding-bottom: 0.5rem;
  margin-bottom: 0.5rem;
  border-bottom: 0.0625rem dashed var(--ui-border);
}
.inf-warn {
  color: #fb7185;
}
.crt-output {
  height: 21.875rem;
  overflow-y: auto;
  font-size: 0.82rem;
  line-height: 1.42;
  padding-right: 0.35rem;
  white-space: pre-wrap;
  word-break: break-word;
}
.crt-line.ansi-title { color: #fde047; font-weight: 700; }
.crt-line.ansi-cmd { color: #38bdf8; }
.crt-line.ansi-danger { color: #fb7185; font-weight: 600; }
.crt-line.ansi-siege { color: #f43f5e; font-weight: 800; }
.crt-line.ansi-combat { color: #fb923c; font-weight: 700; }
.crt-line.ansi-hazard { color: #f59e0b; font-weight: 600; }
.crt-line.ansi-quest { color: #a78bfa; font-weight: 600; }
.crt-line.ansi-loot { color: #34d399; font-weight: 600; }
.crt-line.ansi-ambient { color: var(--crt-ambient); opacity: 0.78; font-style: italic; }
.crt-line.ansi-gold { color: #fbbf24; font-weight: 600; }
.crt-line.ansi-cyan { color: #67e8f9; }
.crt-line.ansi-lore { color: #d8b4fe; }
.crt-line.ansi-chat { color: #86efac; font-style: italic; }
.inline-mud-prompt {
  margin-top: 0.5rem;
  padding-top: 0.45rem;
  border-top: 0.0625rem dashed var(--ui-border);
  font-size: 0.72rem;
  font-weight: 700;
  color: #fde047;
  opacity: 0.92;
}
.tab-hint {
  font-size: 0.7rem;
  color: #67e8f9;
  margin-top: 0.2rem;
}
.crt-prompt {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  margin-top: 0.25rem;
}
.prompt-glyph { font-weight: 800; }
.crt-input::placeholder {
  color: var(--crt-dim);
  opacity: 1;
}

.crt-input {
  flex: 1;
  background: transparent;
  border: none;
  color: var(--crt-fg);
  font-family: inherit;
  font-size: 0.86rem;
  outline: none;
}
.crt-send {
  background: transparent;
  border: 0.0625rem solid var(--ui-border);
  color: var(--crt-fg);
  font-family: inherit;
  font-size: 0.72rem;
  font-weight: 700;
  padding: 0.25rem 0.6rem;
  border-radius: 0.375rem;
  cursor: pointer;
}
.quick-cmds {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
  margin-top: 0.55rem;
}
.cmd-chip {
  background: rgba(255, 255, 255, 0.04);
  border: 0.0625rem solid var(--ui-border);
  color: var(--crt-fg);
  font-family: inherit;
  font-size: 0.7rem;
  padding: 0.18rem 0.48rem;
  border-radius: 0.375rem;
  cursor: pointer;
}
.cmd-chip:hover { background: rgba(255, 255, 255, 0.11); }
.cmd-chip-hot {
  border-color: var(--ui-border);
  color: #fde047;
  background: rgba(253, 224, 71, 0.1);
}
.mud-sidebar {
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
}
.crt-card {
  background: var(--crt-bg);
  border: 0.0625rem solid var(--ui-border);
  border-radius: 0.625rem;
  padding: 0.65rem;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
}
.crt-label {
  margin: 0 0 0.35rem;
  font-size: 0.68rem;
  letter-spacing: 0.08em;
  color: #fde047;
  font-weight: 700;
}
.mini-map,
.ascii-art {
  margin: 0;
  font-size: 0.68rem;
  line-height: 1.3;
  overflow-x: auto;
}
.attr-list {
  list-style: none;
  padding: 0;
  margin: 0;
  font-size: 0.72rem;
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}
@media (max-width: 900px) {
  .mud-grid { grid-template-columns: 1fr; }
}
.crt-exp {
  margin: 0.4rem 0 0;
  font-size: 0.65rem;
  color: #67e8f9;
}
</style>
