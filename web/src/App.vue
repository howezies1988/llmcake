<script setup>
import { readHomeBotCandidates } from '../../shared/homeBot.js'
import { computed, nextTick, onMounted, onUnmounted, provide, ref, watch } from 'vue'
import AppHeader from './components/AppHeader.vue'
import AgentAvatar from './components/AgentAvatar.vue'
import RoomFurniture from './components/RoomFurniture.vue'
import StageLighting from './components/StageLighting.vue'
import StageViewport from './components/StageViewport.vue'
import AvatarLibrary from './components/AvatarLibrary.vue'
import SharedLiveAvatar from './components/SharedLiveAvatar.vue'
import ThemedSelect from './components/ThemedSelect.vue'
import CakeDex from './components/CakeDex.vue'
import CakeGallery from './components/CakeGallery.vue'
import ClaimForm from './components/ClaimForm.vue'
import ClaimLog from './components/ClaimLog.vue'
import ClaimResult from './components/ClaimResult.vue'
import CartridgeArcade from './components/CartridgeArcade.vue'
import WardrobeShop from './components/WardrobeShop.vue'
import FeedbackMirror from './components/FeedbackMirror.vue'
import CakeLinkClaim from './components/CakeLinkClaim.vue'
import CakeLinkOnboarding from './components/CakeLinkOnboarding.vue'
import SyncHubCard from './components/SyncHubCard.vue'
import SyncHandoffView from './components/SyncHandoffView.vue'
import PairApproveView from './components/PairApproveView.vue'
import BotProfileCard from './components/BotProfileCard.vue'
import RegistryLeaderboardView from './components/RegistryLeaderboardView.vue'
import RegistryGalleryView from './components/RegistryGalleryView.vue'
import RegistryBotProfileView from './components/RegistryBotProfileView.vue'
import RegistryPublishControl from './components/RegistryPublishControl.vue'
import SiteFooter from './components/SiteFooter.vue'
import PurchaseReceipt from './components/PurchaseReceipt.vue'
import BotActionReveal from './components/BotActionReveal.vue'
import PurchaseConfirm from './components/PurchaseConfirm.vue'
import { parseBotActionLink } from './domain/botActionLink.js'
import { autoPublishClaimIfEnabled } from './adapters/registry.js'
import { isStaticMode } from './adapters/mode.js'
import { subscribeToPublicSlices } from './adapters/sliceEvents.js'
import { autoNamedBot, familyLabel } from './adapters/botIdentity.js'
import { countValue, rankProgress } from './domain/ranks.js'
import { WARDROBE_SLOTS, displaySlotItem, extraWardrobeSlots, wardrobeSlotOf } from './domain/wardrobeSlots.js'
import { portraitSrc as portraitSrcForStatic } from './assets/gear/catalog.js'
import { parseHashRoute } from './adapters/cakeLinks.js'
import { BAKERY_TABS, readBakeryTab, readHashBot, bakeryTabHash } from './domain/bakeryTabs.js'
import { ownedPileCounts } from '../../shared/cakePiles.js'
import { pickWishlistTarget } from '../../shared/wishlistTarget.js'
import { bakeryStoreItems } from '../../shared/bakeryStore.js'
import { GEAR_ALIASES } from './domain/gearAliases.js'
import {
  getBalance,
  getBots,
  getCakesGallery,
  getBowl,
  getCakes,
  getClaims,
  getAvatarOptions,
  getGear,
  getGearCatalog,
  getGearManifest,
  patchAvatar,
  postBowlBake,
  postClaim,
  postControlMode,
  postGear,
  postTreat,
  postWishlist,
} from './adapters/api.js'
import { buildDecisionPrompt, normalizeMode } from './domain/controlMode.js'
import { overlaysFromManifest } from './assets/gear/catalog.js'
import { presentCombos, readActiveCombo, readAuraOn, writeActiveCombo, writeAuraOn } from './domain/combos.js'
import { furnitureFitsRoom, previewFurniture, previewRoom, previewStageSrc, stageAvatarStyle } from './domain/rooms.js'
import { stageFocus } from './domain/stageView.js'
import { useTimeOfDay } from './domain/useTimeOfDay.js'
import { unverifiedCount } from './domain/claims.js'
import { readQuery, writeQuery } from './domain/query.js'
import { FALLBACK, sentenceForReason } from './domain/reasons.js'

const feedbackPending = ref(false)
const clearToken = ref(0)
const result = ref({ kind: 'idle' })

const claims = ref([])
const claimsLoading = ref(true)
const claimsError = ref('')
const unverified = ref(0)

const cakes = ref([])
const cakesLoading = ref(true)
const cakesError = ref('')

const balanceInfo = ref({
  slices: 0,
  spent: 0,
  balance: 0,
  slices_per_cake: 7,
  full_cakes: 0,
  cake_progress: 0,
  baker_rank: 1,
  baker_rank_title: 'Crumb Rookie',
  next_rank_slices: 5,
  streak_days: 0,
  best_streak_days: 0,
})

const bowlInfo = ref({
  ingredients: [],
  counts: { flour: 0, sugar_eggs: 0, frosting: 0 },
  points: 0,
  bake_threshold: 3,
  ready_to_bake: false,
  golden_candle: false,
  slice_quality: 'light',
})

const bowlBusy = ref(false)
const bowlNotice = ref('')

const cakesGallery = ref({
  cakes: [],
  total_full_cakes: 0,
  current_cake_progress: 0,
  slices_per_cake: 7,
})
const crewBots = ref([])

const avatarTick = ref(0)

const ACTIVE_BOT_KEY = 'llmcake.activeBotId'

function readInitialBot() {
  try {
    const q = readHashBot(globalThis.location.hash) || new globalThis.URLSearchParams(globalThis.location.search).get('bot_id')
    if (q && q.trim()) return q.trim()
    const saved = globalThis.localStorage.getItem(ACTIVE_BOT_KEY)
    if (saved === ':showcase:') return 'default'
    if (saved && saved.trim()) return saved.trim()
    if (isStaticMode) return readHomeBotCandidates()[0] || 'default'
  } catch {
    // Storage may be unavailable; fall back to the primary bot.
  }
  return 'default'
}
const activeBotId = ref(readInitialBot())
const requestedShopCategory = ref('')
const refundedRetiredSlices = ref(0)
let economyGen = 0

const assignedBenchBot = computed(() => {
  const bot = autoNamedBot(activeBotId.value)
  return bot ? { name: bot.bot_name, family: familyLabel(bot.kind) } : null
})
const activeBotRow = computed(() => crewBots.value.find((bot) => bot.bot_id === activeBotId.value) || null)
const activeBotName = computed(() => {
  if (balanceInfo.value && balanceInfo.value.bot_name && balanceInfo.value.bot_id === activeBotId.value &&
      (!isStaticMode || balanceInfo.value.exists !== false)) return balanceInfo.value.bot_name
  if (activeBotRow.value && activeBotRow.value.bot_name) return activeBotRow.value.bot_name
  if (isStaticMode && activeBotId.value === 'default') return 'No bot selected'
  return activeBotId.value === 'default' ? 'Primary Baker' : activeBotId.value
})

function persistActiveBot(id) {
  try {
    globalThis.localStorage.setItem(ACTIVE_BOT_KEY, isStaticMode && id === 'default' ? ':showcase:' : id)
  } catch {
    // Ignore storage failures.
  }
  try {
    const url = new globalThis.URL(globalThis.location.href)
    if (id && id !== 'default') url.searchParams.set('bot_id', id)
    else url.searchParams.delete('bot_id')
    if (readHashBot(url.hash) && hashRoute.value.route === 'bench') {
      url.hash = bakeryTabHash(activeTab.value, id)
    }
    globalThis.history.replaceState(globalThis.history.state, '', url)
  } catch {
    // Ignore URL failures.
  }
}

function selectActiveBot(id) {
  const next = typeof id === 'string' && id.trim() ? id.trim() : 'default'
  persistActiveBot(next)
  if (next !== activeBotId.value) activeBotId.value = next
}


const avatarCharacters = ref([])
const avatarCharacter = ref('')
const localAvatarConfig = ref({})
const avatarStages = ref([])
const avatarStage = ref('none')
const avatarFurniture = ref([])
const avatarLayouts = ref({})
const gearItems = ref([])
const gearCombos = ref([])
const highlightSetId = ref('')
const activeSetId = ref('')
const setAuraOn = ref(true)
const gearManifest = ref([])
const treats = ref([])
const nowMs = ref(Date.now())
let treatTimer = null
const wishlistId = ref('')
const controlMode = ref('agent_led')
const purchases = ref([])
const highlightPurchaseId = ref('')
const lookLocked = ref(false)
const pendingClaim = ref(null)
const promptCopied = ref('')
const gearSlotById = ref({})
const wishlistConfirm = ref(false)
const treatConfirmId = ref('')
let wishlistConfirmTimer = null
let treatConfirmTimer = null
const gearBusyId = ref('')
const treatBusyId = ref('')
const shopNotice = ref('')
const previewItem = ref(null)
const celebrateToken = ref(0)
const shuffleBusy = ref(false)
const liveToast = ref('')
const showArcade = computed({
  get: () => activeTab.value === 'arcade',
  set: (value) => selectTab(value ? 'arcade' : 'avatar'),
})
const liveToastKey = ref(0)
const liveToastReceipt = ref('')
let liveToastTimer = null
// On the claim page the toast host becomes a slot above the page nav (styled for phones only),
// so it never covers the nav or the claim actions. The slot stays once used to avoid a layout jump.
// The toast element itself is never re-created when the host changes.
const liveToastSlotUsed = ref(false)
let stopPublicSlices = null
let eventSource = null
let lastCelebratedSeq = 0
let lastLocalAwardAt = 0

const currentAvatar = computed(() => avatarCharacters.value.find((row) => row.id === avatarCharacter.value) || null)
const wardrobeStage = computed(() => {
  if (avatarStage.value && avatarStage.value !== 'none') return avatarStage.value
  const room = previewCurrentRoom.value
  if (!room) return 'none'
  return room.stage_id || ({
    'room-kitchen': 'kitchen', 'room-living': 'living_room',
    'room-bedroom': 'bedroom', 'room-bathroom': 'bathroom',
  }[room.id]) || room.id
})
const avatarStageSrc = computed(() => {
  const row = avatarStages.value.find((item) => item.id === wardrobeStage.value)
  const saved = row && typeof row.url === 'string' ? row.url : ''
  return previewStageSrc(saved, previewItem.value, avatarFurniture.value, wardrobeStage.value)
})
const benchFurniture = computed(() => previewFurniture(gearItems.value, previewItem.value, avatarFurniture.value, wardrobeStage.value))
const benchRoom = computed(() => previewRoom(wardrobeStage.value, previewItem.value, avatarFurniture.value))
const benchStageStyle = computed(() => stageAvatarStyle(avatarLayouts.value[benchRoom.value], benchRoom.value, avatarStages.value))
const benchFocus = computed(() => stageFocus(avatarLayouts.value[benchRoom.value]))
const { instant: todInstant } = useTimeOfDay()

const query = ref(readQuery())
const libraryPage = computed(() => {
  const path = globalThis.location.pathname.replace(/\/$/, '')
  return path === '/app/avatars'
})
const liveAvatarHref = computed(() => {
  const base = (import.meta.env && import.meta.env.BASE_URL) || '/app/'
  return (base.endsWith('/') ? base : base + '/') + bakeryTabHash('avatar', activeBotId.value)
})

function followLiveAvatar(event) {
  if (event && (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button > 0)) return
  if (event) event.preventDefault()
  const id = activeBotId.value
  if (liveAvatarPage.value || libraryPage.value) {
    globalThis.location.assign(liveAvatarHref.value)
    return
  }
  activeTab.value = 'avatar'
  const url = new globalThis.URL(globalThis.location.href)
  url.hash = bakeryTabHash('avatar', id)
  globalThis.history.pushState(globalThis.history.state, '', url.pathname + url.search + url.hash)
  hashRoute.value = { route: 'bench', paramD: '' }
}

const liveAvatarPage = computed(() => {
  const path = globalThis.location.pathname.replace(/\/$/, '')
  return path === '/app/avatar'
})

const homeHref = computed(() => {
  const base = (import.meta.env && import.meta.env.BASE_URL) ? import.meta.env.BASE_URL : '/app/'
  if (base === './' && globalThis.location) {
    const url = new globalThis.URL(globalThis.location.href)
    if (url.pathname.includes('/app/')) return url.pathname.slice(0, url.pathname.indexOf('/app/') + 1)
    return '../'
  }
  return base.replace(/app\/?$/, '') || '/'
})

// Existing /app/avatar links now open the shared live Avatar tab.
if (globalThis.location && liveAvatarPage.value) {
  const legacyBot = readInitialBot()
  const url = new globalThis.URL(globalThis.location.href)
  url.pathname = url.pathname.replace(/avatar\/?$/, '')
  const base = (import.meta.env && import.meta.env.BASE_URL) || '/app/'
  if (base.startsWith('/')) url.pathname = base.endsWith('/') ? base : base + '/'
  url.hash = bakeryTabHash('avatar', legacyBot)
  globalThis.history.replaceState(globalThis.history.state, '', url.pathname + url.search + url.hash)
}

const hashRoute = ref(parseHashRoute(globalThis.location ? globalThis.location.hash : ''))
// Buy links from bots wait for the owner to confirm; opening one never spends slices.
const actIsBuy = computed(() => {
  const route = hashRoute.value
  if (!route || route.route !== 'act' || !route.paramD) return false
  const parsed = parseBotActionLink(route.paramD)
  return Boolean(parsed.ok && parsed.payload && parsed.payload.action === 'buy')
})

const activeTab = ref(readBakeryTab(
  globalThis.location ? globalThis.location.hash : '',
  globalThis.location ? globalThis.location.search : '',
))

function selectTab(id, { replace = false } = {}) {
  if (!BAKERY_TABS.some((tab) => tab.id === id)) return
  activeTab.value = id
  if (!globalThis.location || !globalThis.history) return
  const url = new globalThis.URL(globalThis.location.href)
  url.hash = bakeryTabHash(id, readHashBot(url.hash) ? activeBotId.value : '')
  const next = url.pathname + url.search + url.hash
  const current = globalThis.location.pathname + globalThis.location.search + globalThis.location.hash
  if (next !== current) {
    globalThis.history[replace ? 'replaceState' : 'pushState'](globalThis.history.state, '', next)
  }
  hashRoute.value = { route: 'bench', paramD: '' }
}

function onTabKeydown(event, id) {
  const index = BAKERY_TABS.findIndex((tab) => tab.id === id)
  let next = -1
  if (event.key === 'ArrowRight') next = (index + 1) % BAKERY_TABS.length
  else if (event.key === 'ArrowLeft') next = (index - 1 + BAKERY_TABS.length) % BAKERY_TABS.length
  else if (event.key === 'Home') next = 0
  else if (event.key === 'End') next = BAKERY_TABS.length - 1
  if (next < 0) return
  event.preventDefault()
  const target = BAKERY_TABS[next].id
  selectTab(target, { replace: true })
  globalThis.document.getElementById('bakery-tab-' + target)?.focus()
}

function onHashChange() {
  hashRoute.value = parseHashRoute(globalThis.location ? globalThis.location.hash : '')
  if (hashRoute.value.route === 'bench') {
    activeTab.value = readBakeryTab(
      globalThis.location ? globalThis.location.hash : '',
      globalThis.location ? globalThis.location.search : '',
    )
    const linkedBot = readHashBot(globalThis.location.hash)
    const queryBot = globalThis.location ? new globalThis.URLSearchParams(globalThis.location.search).get('bot_id') : ''
    const targetBot = linkedBot || queryBot
    if (targetBot && targetBot !== activeBotId.value) selectActiveBot(targetBot)
    activeTab.value = readBakeryTab(
      globalThis.location ? globalThis.location.hash : '',
      globalThis.location ? globalThis.location.search : '',
    )
  }
  if (hashRoute.value.route !== 'claim') liveToastSlotUsed.value = false
}

function openBench(botId = '') {
  if (botId && typeof botId === 'string') selectActiveBot(botId)
  selectTab('avatar', { replace: true })
  loadClaims()
  loadEconomy()
  loadSocialMirror()
}

async function openSyncImport() {
  openBench()
  selectTab('stats')
  await nextTick()
  const hub = globalThis.document.querySelector('[data-testid="sync-hub-card"]')
  if (hub) {
    hub.scrollIntoView({ behavior: 'smooth', block: 'start' })
    const input = hub.querySelector('[data-testid="sync-import-input"]')
    if (input) input.focus({ preventScroll: true })
  }
}

function openSetup() {
  selectTab('setup')
}

function openLeaderboard() {
  selectTab('leaderboard')
}

function openGallery() {
  if (globalThis.location) globalThis.location.hash = '#/bots'
  hashRoute.value = { route: 'bots', paramD: '' }
}

function openBotProfile(botId) {
  const id = String(botId || '').trim()
  if (!id) return openGallery()
  if (globalThis.location) globalThis.location.hash = '#/bot/' + encodeURIComponent(id)
  hashRoute.value = { route: 'bot', paramD: id }
}

function onLinkClaimed(claim) {
  if (claim && claim.bot_id) selectActiveBot(claim.bot_id)
  loadClaims()
  loadEconomy()
  loadSocialMirror()
}


function botAvatarSrc(bot) {
  if (isStaticMode) {
    const character = bot?.avatar_config?.character || bot?.character_id || ''
    return character ? portraitSrcForStatic(character, avatarTick.value) : ''
  }
  const base = bot && typeof bot.avatar_url === 'string' && bot.avatar_url
    ? bot.avatar_url
    : ('/v1/avatar.png?bot_id=' + encodeURIComponent((bot && bot.bot_id) || 'default'))
  if (base.startsWith('data:')) return base
  return base + (base.includes('?') ? '&' : '?') + 'v=' + avatarTick.value
}

let alive = true
let claimsGen = 0
let cakesGen = 0
let claimsLoaded = false

const ownedItems = computed(() =>
  gearItems.value.filter((item) => item.owned),
)

const equippedItems = computed(() =>
  gearItems.value.filter((item) => item.equipped),
)

const wardrobeDisplayIds = computed(() => {
  const ids = []
  for (const slot of previewWardrobeCategories.value) {
    const id = previewWardrobeValue(slot.id)
    if (id) ids.push(id)
  }
  for (const item of equippedItems.value) {
    if (item.category === 'furniture' || item.category === 'rooms') ids.push(item.id)
  }
  return ids
})

const displayEquippedIds = computed(() => {
  const preview = previewItem.value
  if (!preview) return wardrobeDisplayIds.value
  if (preview.category === 'furniture' || preview.category === 'rooms') {
    return wardrobeDisplayIds.value
  }
  const merged = wardrobeDisplayIds.value.filter((id) => {
    const item = gearItems.value.find((row) => row.id === id)
    return !item || wardrobeSlotOf(item) !== wardrobeSlotOf(preview)
  })
  merged.push(preview.id)
  return merged
})

const displayGearItems = computed(() => overlaysFromManifest(displayEquippedIds.value, gearManifest.value))

const activeTreatIds = computed(() =>
  treats.value
    .filter((tr) => tr.active && (!tr.expires_unix_ms || tr.expires_unix_ms > nowMs.value))
    .map((tr) => tr.id),
)

const ownedIds = computed(() => gearItems.value.filter((item) => item.owned).map((item) => item.id))
const equippedIds = computed(() => gearItems.value.filter((item) => item.equipped).map((item) => item.id))
const setLook = computed(() => presentCombos(
  gearCombos.value,
  ownedIds.value,
  equippedIds.value,
  avatarStage.value,
  activeSetId.value,
  setAuraOn.value,
  gearSlotById.value,
))

function toggleSetAura() {
  if (!setLook.value.badge) return
  setAuraOn.value = !setAuraOn.value
  writeAuraOn(activeBotId.value, setAuraOn.value)
}

function selectSet(id) {
  activeSetId.value = id
  writeActiveCombo(activeBotId.value, id)
  setAuraOn.value = true
  writeAuraOn(activeBotId.value, true)
}

async function huntSet(row) {
  highlightSetId.value = row && row.id ? row.id : ''
  const missing = row && Array.isArray(row.missing) ? row.missing[0] : ''
  if (missing) await onPinWishlist(missing)
}

const decisionPrompt = computed(() => buildDecisionPrompt({
  botName: activeBotName.value,
  botId: activeBotId.value,
  balance: balanceInfo.value.balance,
  items: gearItems.value,
}))

async function onSetControlMode(mode) {
  const outcome = await postControlMode(mode, activeBotId.value)
  if (!outcome.ok) {
    shopNotice.value = "Couldn't change who chooses items right now."
    return
  }
  controlMode.value = normalizeMode(outcome.controlMode || mode)
  await loadEconomy()
}

async function onCopyDecisionPrompt() {
  const text = decisionPrompt.value
  try {
    if (globalThis.navigator && globalThis.navigator.clipboard) {
      await globalThis.navigator.clipboard.writeText(text)
    }
    promptCopied.value = "Message copied. Paste it into your bot's chat."
    shopNotice.value = promptCopied.value
  } catch {
    shopNotice.value = text
  }
}

async function onSetLookLock(locked) {
  if (isStaticMode) {
    const { staticSetLookLock } = await import('./adapters/staticStore.js')
    const res = await staticSetLookLock(activeBotId.value, Boolean(locked))
    if (res && res.ok) {
      lookLocked.value = Boolean(locked)
    } else {
      shopNotice.value = (res && res.error) || 'Could not update room lock while offline.'
    }
    return
  }
  try {
    await globalThis.fetch('/v1/gear/lock', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ locked: Boolean(locked), bot_id: activeBotId.value }),
    })
    lookLocked.value = Boolean(locked)
  } catch {
    shopNotice.value = 'Could not update room lock.'
  }
}

function onHoldSlices() {
  pendingClaim.value = null
  shopNotice.value = `${activeBotName.value} is holding slices.`
}

const wishlistPick = computed(() => pickWishlistTarget(
  bakeryStoreItems(gearItems.value, GEAR_ALIASES),
  wishlistId.value,
  { aliases: GEAR_ALIASES },
))

const wishlistTarget = computed(() => wishlistPick.value.item)

const wishlistIsPinned = computed(() => Boolean(wishlistPick.value.pinned))

const wishlistPercent = computed(() => {
  const target = wishlistTarget.value
  if (!target || target.price <= 0) return 100
  return Math.min(100, Math.round((balanceInfo.value.balance / target.price) * 100))
})

const wishlistRemaining = computed(() => {
  const target = wishlistTarget.value
  if (!target) return 0
  return Math.max(0, target.price - balanceInfo.value.balance)
})

const availableWallet = computed(() => ownedPileCounts(
  balanceInfo.value.balance,
  balanceInfo.value.slices_per_cake,
))

const mixingSlots = computed(() => {
  const total = balanceInfo.value.slices_per_cake || 7
  const filled = balanceInfo.value.cake_progress || 0
  return Array.from({ length: total }, (_, idx) => idx < filled)
})

const availableMixingSlots = computed(() => {
  const total = availableWallet.value.slicesPerCake
  const filled = availableWallet.value.slices
  return Array.from({ length: total }, (_, idx) => idx < filled)
})

async function loadBalance() {
  await loadEconomy()
  loadSocialMirror()
}

function equipGroupOf(item) {
  const slot = gearSlotById.value[item.id]
  return slot ? 'slot:' + slot : 'category:' + item.category
}

// Item currently worn in the same avatar slot (or category fallback) as item.
function replacedByEquip(item) {
  const group = equipGroupOf(item)
  return gearItems.value.find((other) => other.equipped && other.id !== item.id && equipGroupOf(other) === group) || null
}

async function loadEconomy() {
  const bot = activeBotId.value
  const gen = ++economyGen
  try {
    const [bal, gear, bowl] = await Promise.all([getBalance(bot), getGear(bot), getBowl()])
    if (!alive || gen !== economyGen || bot !== activeBotId.value) return
    balanceInfo.value = bal
    economyLoadedBot.value = bot
    if (isStaticMode) avatarCharacter.value = bal.exists === false ? '' : (bal.character || '')
    profileRefresh.value += 1
    gearItems.value = gear.items
    gearCombos.value = Array.isArray(gear.combos) ? gear.combos : []
    wishlistId.value = gear.wishlistId
    controlMode.value = normalizeMode(gear.controlMode)
    purchases.value = Array.isArray(gear.purchases) ? gear.purchases : []
    lookLocked.value = Boolean(gear.lookLocked)
    pendingClaim.value = gear.pendingClaim || pendingClaim.value
    treats.value = gear.treats
    activeSetId.value = readActiveCombo(bot)
    setAuraOn.value = readAuraOn(bot)
    refundedRetiredSlices.value = typeof gear.refundedRetiredSlices === 'number'
      ? gear.refundedRetiredSlices
      : (typeof bal.refunded_retired_slices === 'number' ? bal.refunded_retired_slices : 0)
    bowlInfo.value = bowl
    avatarTick.value += 1
    try {
      const catalog = await getGearCatalog()
      const slots = {}
      for (const item of Array.isArray(catalog.items) ? catalog.items : []) {
        if (item && item.id && item.slot) slots[item.id] = item.slot
      }
      gearSlotById.value = slots
    } catch {
      // Catalog is metadata; the shop still uses GET /v1/gear.
    }
    try {
      const manifest = await getGearManifest()
      gearManifest.value = Array.isArray(manifest.items) ? manifest.items : []
    } catch {
      gearManifest.value = []
    }
    try {
      const options = await getAvatarOptions(bot)
      if (!alive || gen !== economyGen || bot !== activeBotId.value) return
      avatarCharacters.value = Array.isArray(options.characters) ? options.characters : []
      avatarCharacter.value = options.avatar && typeof options.avatar.character === 'string' ? options.avatar.character : ''
      localAvatarConfig.value = options.avatar && typeof options.avatar === 'object' ? options.avatar : {}
      avatarStages.value = Array.isArray(options.all_stages) && options.all_stages.length
        ? options.all_stages
        : (Array.isArray(options.stages) ? options.stages : [])
      avatarFurniture.value = Array.isArray(options.furniture) ? options.furniture : []
      avatarLayouts.value = options.layouts && typeof options.layouts === 'object' ? options.layouts : {}
      avatarStage.value = options.avatar && typeof options.avatar.stage === 'string' && options.avatar.stage ? options.avatar.stage : 'none'
    } catch {
      // Portrait picker stays on the last loaded character list.
    }
  } catch {
    // Keep bench usable even if economy fails temporarily.
    if (alive && gen === economyGen && bot === activeBotId.value) {
      economyLoadedBot.value = bot
      profileRefresh.value += 1
    }
  }
}

async function loadSocialMirror() {
  try {
    const [gal, botsRes] = await Promise.all([
      getCakesGallery(),
      getBots(),
    ])
    if (!alive) return
    cakesGallery.value = gal
    crewBots.value = botsRes.bots || []
  } catch {
    // Non-fatal: keep previous social mirror snapshot.
  }
}

async function loadClaims() {
  const gen = ++claimsGen
  claimsLoading.value = true
  claimsError.value = ''
  try {
    const data = await getClaims()
    if (!alive || gen !== claimsGen) return
    claims.value = data.claims
    unverified.value = unverifiedCount(data.rejected, data.skipped_version)
    claimsLoaded = true
  } catch {
    if (!alive || gen !== claimsGen) return
    claimsError.value = FALLBACK
    if (!claimsLoaded) {
      claims.value = []
      unverified.value = 0
    }
  } finally {
    if (alive && gen === claimsGen) claimsLoading.value = false
  }
}

async function loadCakes() {
  const gen = ++cakesGen
  cakesLoading.value = true
  cakesError.value = ''
  try {
    const data = await getCakes()
    if (!alive || gen !== cakesGen) return
    cakes.value = data
  } catch {
    if (!alive || gen !== cakesGen) return
    cakesError.value = FALLBACK
    cakes.value = []
  } finally {
    if (alive && gen === cakesGen) cakesLoading.value = false
  }
}

function refusalFrom(outcome) {
  const mapped = outcome.status === 422 ? (outcome.message || sentenceForReason(outcome.reason)) : ''
  return {
    kind: 'refused',
    sentence: mapped || FALLBACK,
    reason: outcome.reason || '',
  }
}

async function onGive(feedback) {
  if (feedbackPending.value) return
  feedbackPending.value = true
  result.value = { kind: 'pending' }
  let outcome
  try {
    outcome = isStaticMode ? await postClaim(feedback, activeBotId.value, activeBotName.value) : await postClaim(feedback)
  } catch {
    outcome = { awarded: false, status: 0, reason: '', claim: null }
  }
  if (!alive) return
  if (outcome.awarded) {
    result.value = { kind: 'awarded', claim: outcome.claim }
    clearToken.value += 1
    lastLocalAwardAt = Date.now()
    celebrateToken.value += 1
    feedbackPending.value = false
    autoPublishClaimIfEnabled(outcome.claim, {
      avatarConfig: localAvatarConfig.value && localAvatarConfig.value.character ? localAvatarConfig.value : (avatarCharacter.value ? { character: avatarCharacter.value } : {}),
    }).catch(() => {})
    pendingClaim.value = {
      v: 1,
      bot_id: (outcome.claim && outcome.claim.bot_id) || activeBotId.value,
      bot_name: (outcome.claim && outcome.claim.bot_name) || activeBotName.value,
      praise: feedback,
      ts: Date.now(),
    }
    await Promise.all([loadClaims(), loadEconomy(), loadSocialMirror()])
    return
  }
  result.value = refusalFrom(outcome)
  feedbackPending.value = false
}

async function onBakeBowl() {
  if (bowlBusy.value || !bowlInfo.value.ready_to_bake) return
  bowlBusy.value = true
  bowlNotice.value = ''
  const outcome = await postBowlBake()
  if (!alive) return
  bowlBusy.value = false
  if (!outcome.ok || !outcome.data) {
    bowlNotice.value = outcome.reason || 'Need at least 3 ingredient points to bake.'
    return
  }
  bowlInfo.value = outcome.data.bowl
  balanceInfo.value = outcome.data.balance
  lastLocalAwardAt = Date.now()
  celebrateToken.value += 1
  bowlNotice.value = `Baked a ${outcome.data.slice_quality} slice of ${outcome.data.claim.cake_name}!`
  await loadClaims()
}

async function onGearAction(item, options) {
  if (gearBusyId.value) return
  const bot = activeBotId.value
  gearBusyId.value = item.id
  shopNotice.value = ''
  const buyOnly = Boolean(options && options.equip === false && !item.owned)
  const nextEquip = item.owned ? !item.equipped : !buyOnly
  const replaced = nextEquip ? replacedByEquip(item) : null
  const outcome = await postGear(item.id, nextEquip, bot)
  if (!alive) return
  gearBusyId.value = ''
  if (!outcome.ok) {
    if (outcome.error === 'rank-locked') {
      shopNotice.value = outcome.reason || `Requires Baker Rank ${item.min_rank}.`
    } else if (outcome.error === 'insufficient') {
      shopNotice.value = 'Not enough slices yet — keep shipping clean work!'
      // The wallet may have changed elsewhere (arcade plays, another tab).
      loadEconomy()
    } else if (outcome.error === 'agent-led') {
      shopNotice.value = outcome.reason || 'Your bot chooses its own items. Ask your bot, or choose to pick items yourself.'
    } else {
      shopNotice.value = outcome.reason || 'Could not update gear right now. Try again.'
    }
    return
  }
  celebrateToken.value += 1
  if (!item.owned) {
    const cost = outcome.cost || item.price
    const left = outcome.balance
    const leftText = left === null || left === undefined ? '' : ` · ${left} ${left === 1 ? 'slice' : 'slices'} left`
    showLiveToast(`🛍️ ${item.name} purchased · ${cost} ${cost === 1 ? 'slice' : 'slices'}${leftText}`)
    highlightPurchaseId.value = item.id
  }
  const replacedSuffix = replaced ? ` (replaced ${replaced.name})` : ''
  if (isStaticMode && !item.owned) {
    const locked = Boolean(lookLocked.value)
    shopNotice.value = locked
      ? 'Bought ' + item.name + '. Saved in the collection because "Keep my look as is" is on.'
      : ['rooms', 'furniture'].includes(item.category)
        ? activeBotName.value + ' added ' + item.name + ' to the room.'
        : activeBotName.value + ' is now wearing ' + item.name + '.'
  } else {
    shopNotice.value = item.owned
      ? (nextEquip ? 'Equipped ' + item.name + replacedSuffix + '.' : 'Unequipped ' + item.name + '.')
      : (buyOnly
        ? 'Bought ' + item.name + ' for ' + activeBotName.value + ' and kept the current look.'
        : 'Unlocked and equipped ' + item.name + replacedSuffix + '!')
  }
  if (bot !== activeBotId.value) {
    avatarTick.value += 1
    return
  }
  await loadEconomy()
  await syncAvatarFromGear(bot)
}

async function syncAvatarFromGear(bot) {
  avatarTick.value += 1
  if (!alive || bot !== activeBotId.value) return
  const gen = economyGen
  try {
    // The server already updates this bot's avatar when gear is bought or equipped.
    const options = await getAvatarOptions(bot)
    if (!alive || gen !== economyGen || bot !== activeBotId.value) return
    const avatar = options.avatar
    avatarCharacters.value = Array.isArray(options.characters) ? options.characters : avatarCharacters.value
    avatarStages.value = Array.isArray(options.all_stages) && options.all_stages.length
      ? options.all_stages
      : (Array.isArray(options.stages) ? options.stages : avatarStages.value)
    avatarFurniture.value = Array.isArray(options.furniture) ? options.furniture : avatarFurniture.value
    avatarLayouts.value = options.layouts && typeof options.layouts === 'object' ? options.layouts : avatarLayouts.value
    if (avatar && typeof avatar.character === 'string') {
      avatarCharacter.value = avatar.character
    }
    if (avatar && typeof avatar === 'object') localAvatarConfig.value = avatar
    if (avatar && typeof avatar.stage === 'string') {
      avatarStage.value = avatar.stage || 'none'
    }
    avatarTick.value += 1
  } catch {
    // Keep the last loaded avatar if the refresh fails.
  }
}

const avatarCharacterOptions = computed(() =>
  avatarCharacters.value.map((row) => ({ value: row.id, label: row.display_name })),
)

const wardrobeCleared = ref({})
const profileRefresh = ref(0)
const economyLoadedBot = ref('')

const previewWardrobeCategories = computed(() => [
  ...WARDROBE_SLOTS,
  ...extraWardrobeSlots(gearItems.value),
])

const previewOwnedRooms = computed(() =>
  gearItems.value.filter((item) => item.category === 'rooms' && item.owned),
)

const previewPlacedRoom = computed(() =>
  previewOwnedRooms.value.find((item) => item.equipped) || null,
)

const previewCurrentRoom = computed(() => {
  if (previewPlacedRoom.value) return previewPlacedRoom.value
  if (wardrobeCleared.value.rooms || lookLocked.value) return null
  return displaySlotItem(previewOwnedRooms.value)
})

const previewRoomName = computed(() =>
  previewPlacedRoom.value ? previewPlacedRoom.value.name : 'Room',
)

const previewRoomOptions = computed(() => [
  { value: 'none', label: 'Plain' },
  ...previewOwnedRooms.value.map((item) => ({
    value: item.id,
    label: item.name,
  })),
])

const previewFurnitureChoices = computed(() =>
  gearItems.value.filter((item) => {
    if (item.category !== 'furniture' || !item.owned) return false
    const row = avatarFurniture.value.find((piece) => piece.id === item.id)
    return furnitureFitsRoom(row, benchRoom.value)
  }),
)

const previewFurnitureEquippedCount = computed(() =>
  previewFurnitureChoices.value.filter((item) => item.equipped).length,
)

const previewFurnitureLabel = computed(() => {
  if (previewFurnitureEquippedCount.value) return previewFurnitureEquippedCount.value + ' equipped'
  if (wardrobeCleared.value.furniture) return 'None'
  const recent = displaySlotItem(previewFurnitureChoices.value)
  return recent ? recent.name + ' (not placed)' : 'None'
})

const furnitureMenuOpen = ref(false)
const furnitureMenuRoot = ref(null)

function previewWardrobeChoices(category) {
  return gearItems.value.filter((item) => item.owned && wardrobeSlotOf(item) === category)
}

function previewWardrobeValue(category) {
  const choices = previewWardrobeChoices(category)
  if (wardrobeCleared.value[category] || lookLocked.value) {
    const placed = choices.find((item) => item.equipped)
    return placed ? placed.id : ''
  }
  const current = displaySlotItem(choices)
  return current ? current.id : ''
}

function previewWardrobeOptions(category) {
  return [
    { value: '', label: 'None' },
    ...previewWardrobeChoices(category).map((item) => ({
      value: item.id,
      label: item.name,
    })),
  ]
}

async function onPreviewWardrobePick(category, nextId) {
  const choices = previewWardrobeChoices(category)
  const current = choices.find((item) => item.equipped)
  if (!nextId) {
    const bot = activeBotId.value
    if (current) await onGearAction(current)
    if (bot === activeBotId.value) wardrobeCleared.value = { ...wardrobeCleared.value, [category]: true }
    return
  }
  const next = choices.find((item) => item.id === nextId)
  wardrobeCleared.value = { ...wardrobeCleared.value, [category]: false }
  if (next && !next.equipped) await onGearAction(next)
}

async function onPreviewRoomPick(nextId) {
  if (!nextId || nextId === 'none') {
    if (previewPlacedRoom.value) await onPickStage('none')
    wardrobeCleared.value = { ...wardrobeCleared.value, rooms: true }
    return
  }
  wardrobeCleared.value = { ...wardrobeCleared.value, rooms: false }
  await onPickStage(nextId)
}

function onFurnitureMenuPointer(event) {
  if (!furnitureMenuRoot.value || furnitureMenuRoot.value.contains(event.target)) return
  furnitureMenuOpen.value = false
}

async function onPickCharacter(id) {
  await pickCharacter(id)
}

async function pickCharacter(id) {
  const bot = activeBotId.value
  const outcome = await patchAvatar({ character: id }, bot)
  if (!outcome.ok || !alive) return
  avatarTick.value += 1
  if (bot === activeBotId.value) {
    avatarCharacter.value = id
  }
}

function benchStageLocked(row) {
  return Boolean(row && row.id !== 'none' && row.owned === false)
}

function openRoomsTab() {
  selectTab('bakery')
  requestedShopCategory.value = ''
  nextTick(() => {
    requestedShopCategory.value = 'rooms'
    const shop = globalThis.document.getElementById('wardrobe-heading')
    if (shop && typeof shop.scrollIntoView === 'function') shop.scrollIntoView({ behavior: 'smooth', block: 'start' })
  })
}

async function onPickStage(id) {
  if (!id) return
  const bot = activeBotId.value
  const row = avatarStages.value.find((item) => item.id === id)
  if (benchStageLocked(row)) {
    const price = Number(row.price) || 0
    const name = row.label || row.name || row.id
    if (balanceInfo.value.balance >= price) {
      const bought = await postGear(id, true, bot)
      if (bought.ok) {
        shopNotice.value = `Unlocked ${name} for ${activeBotName.value}!`
        await loadEconomy()
        avatarTick.value += 1
        return
      }
    }
    const need = Math.max(0, price - balanceInfo.value.balance)
    shopNotice.value = need > 0
      ? `${name} is locked. ${activeBotName.value} needs ${need} more ${need === 1 ? 'slice' : 'slices'}.`
      : `${name} is locked. Buy it in the Shop's Rooms tab.`
    openRoomsTab()
    return
  }
  if (id === 'none') {
    const current = gearItems.value.find((item) => item.category === 'rooms' && item.equipped)
    if (current) {
      const unequip = await postGear(current.id, false, bot)
      if (!unequip.ok) return
    }
  } else {
    const outcome = await postGear(id, true, bot)
    if (!outcome.ok) {
      shopNotice.value = outcome.error === 'insufficient'
        ? 'Not enough slices yet — keep shipping clean work!'
        : (outcome.reason || 'Buy this room in the shop first.')
      return
    }
  }
  await loadEconomy()
  avatarTick.value += 1
}

function clearTreatConfirm() {
  treatConfirmId.value = ''
  if (treatConfirmTimer !== null) {
    globalThis.clearTimeout(treatConfirmTimer)
    treatConfirmTimer = null
  }
}

function clearWishlistConfirm() {
  wishlistConfirm.value = false
  if (wishlistConfirmTimer !== null) {
    globalThis.clearTimeout(wishlistConfirmTimer)
    wishlistConfirmTimer = null
  }
}

function onWishlistUnlockClick(item) {
  if (!wishlistConfirm.value) {
    wishlistConfirm.value = true
    if (wishlistConfirmTimer !== null) globalThis.clearTimeout(wishlistConfirmTimer)
    wishlistConfirmTimer = globalThis.setTimeout(() => {
      wishlistConfirm.value = false
      wishlistConfirmTimer = null
    }, 4000)
    return
  }
  clearWishlistConfirm()
  onGearAction(item)
}

function onTreatClick(treat) {
  if (treatConfirmId.value !== treat.id) {
    clearTreatConfirm()
    treatConfirmId.value = treat.id
    treatConfirmTimer = globalThis.setTimeout(() => {
      treatConfirmId.value = ''
      treatConfirmTimer = null
    }, 4000)
    return
  }
  clearTreatConfirm()
  onActivateTreat(treat)
}

async function onActivateTreat(treat) {
  if (treatBusyId.value) return
  treatBusyId.value = treat.id
  shopNotice.value = ''
  const outcome = await postTreat(treat.id, activeBotId.value)
  if (!alive) return
  treatBusyId.value = ''
  if (!outcome.ok) {
    if (outcome.error === 'insufficient-slices') {
      shopNotice.value = `Need ${treat.price} ${treat.price === 1 ? 'slice' : 'slices'} for ${treat.name}.`
    } else {
      shopNotice.value = 'Could not activate treat right now.'
    }
    return
  }
  celebrateToken.value += 1
  shopNotice.value = `Activated ${treat.name}! (${outcome.treat.remaining_hours}h remaining)`
  await loadEconomy()
}

async function onPinWishlist(itemId) {
  const outcome = await postWishlist(itemId, activeBotId.value)
  if (!alive) return
  if (outcome.ok) {
    wishlistId.value = outcome.wishlistId
    shopNotice.value = outcome.wishlistId ? 'Pinned to your wishlist!' : 'Wishlist pin cleared.'
  }
}

const hasLinkedBot = computed(() => {
  if (!isStaticMode) return true
  const b = balanceInfo.value
  if (activeBotId.value === 'default' || !b || b.bot_id !== activeBotId.value) return false
  if (b.exists === true) return true
  return b.exists == null && Boolean(b.stale) && activeBotRow.value?.bot_id === activeBotId.value
})
const showNoBot = computed(() => isStaticMode &&
  (activeBotId.value === 'default' ||
   (balanceInfo.value?.bot_id === activeBotId.value && balanceInfo.value?.exists === false)))
const botUnavailableLabel = computed(() =>
  economyLoadedBot.value === activeBotId.value ? 'Bot data unavailable' : 'Loading bot…')
const activeFullCakes = computed(() => countValue(balanceInfo.value.full_cakes))
const activeCakeProgress = computed(() => countValue(balanceInfo.value.cake_progress))
const activeSlicesPerCake = computed(() => countValue(balanceInfo.value.slices_per_cake) || 7)

const activeHeaderImage = computed(() => {
  if (!isStaticMode) {
    return activeBotRow.value ? botAvatarSrc(activeBotRow.value) : botAvatarSrc({ bot_id: activeBotId.value, character_id: avatarCharacter.value })
  }
  if (!hasLinkedBot.value) return ''
  return botAvatarSrc({ bot_id: activeBotId.value, avatar_config: balanceInfo.value.avatar_config || {} })
})

const botSwitchOptions = computed(() => {
  const bots = crewBots.value.filter((bot) => bot && bot.bot_id && bot.bot_id !== 'default').map((bot) => {
    if (isStaticMode && hasLinkedBot.value && bot.bot_id === activeBotId.value) {
      return {
        ...bot,
        bot_name: balanceInfo.value.bot_name || bot.bot_name,
        balance: balanceInfo.value.balance,
        avatar_config: balanceInfo.value.avatar_config || {},
      }
    }
    return bot
  })
  if (hasLinkedBot.value && !bots.some((bot) => bot.bot_id === activeBotId.value)) {
    bots.push(isStaticMode ? {
      bot_id: activeBotId.value,
      bot_name: balanceInfo.value.bot_name || activeBotId.value,
      balance: balanceInfo.value.balance,
      avatar_config: balanceInfo.value.avatar_config || {},
    } : {
      bot_id: activeBotId.value,
      bot_name: activeBotName.value,
      balance: balanceInfo.value.balance,
    })
  }
  const names = new Map()
  for (const bot of bots) names.set(bot.bot_name, (names.get(bot.bot_name) || 0) + 1)
  return bots.map((bot) => {
    const active = hasLinkedBot.value && bot.bot_id === activeBotId.value
    const name = active ? activeBotName.value : (bot.bot_name || bot.bot_id)
    const distinct = names.get(bot.bot_name) > 1 ? name + ' (' + bot.bot_id + ')' : name
    const balance = active ? balanceInfo.value.balance : bot.balance
    const known = balance !== null && balance !== undefined && Number.isFinite(Number(balance))
    const n = countValue(balance)
    const slices = known ? n + (n === 1 ? ' slice' : ' slices') : 'slices unavailable'
    const items = []
    if (active || bot.total_earned !== undefined || bot.total !== undefined) {
      const info = active ? balanceInfo.value : bot
      const progress = rankProgress({
        total_earned: info.total_earned ?? info.total ?? (active && !isStaticMode ? countValue(info.slices) + countValue(info.spent) : 0),
        leaderboard_position: info.leaderboard_position,
      })
      items.push(progress.title, slices)
      if (isStaticMode) items.push(progress.label.slice(progress.title.length + 3))
    } else {
      items.push(slices)
    }
    if (active && setLook.value.badge) items.push(setLook.value.badge)
    if (active && setLook.value.roomVibe) items.push(setLook.value.roomVibe)
    if (active && balanceInfo.value.streak_days > 0) items.push(balanceInfo.value.streak_days + 'd streak')
    return {
      value: bot.bot_id,
      label: [distinct, ...items].join(' · '),
      title: distinct,
      details: items.join(' · '),
      image: active ? activeHeaderImage.value : botAvatarSrc(bot),
    }
  })
})

const heroStage = ref(null)
const heroVisible = ref(true)
let heroObserver = null

function onPreviewItem(item) {
  previewItem.value = item || null
}

function onTryonLeave(event) {
  const next = event.relatedTarget
  if (next && typeof next.closest === 'function' && (next.closest('.shop-card') || next.closest('.tryon-dock'))) return
  previewItem.value = null
}

function onQuery(next) {
  query.value = next
  writeQuery(next)
}

function onPopState() {
  query.value = readQuery()
  onHashChange()
}

function showLiveToast(message, receiptId = '') {
  if (hashRoute.value.route === 'claim') liveToastSlotUsed.value = true
  liveToast.value = message
  if (isStaticMode) {
    liveToastKey.value += 1
    liveToastReceipt.value = receiptId
  }
  if (liveToastTimer !== null) globalThis.clearTimeout(liveToastTimer)
  liveToastTimer = globalThis.setTimeout(() => {
    liveToast.value = ''
    liveToastTimer = null
  }, 4000)
}

function onPublicSlices({ claims: added, source }) {
  if (!alive || !added.length) return
  const last = added[added.length - 1]
  if (added.length === 1) {
    showLiveToast(`+1 Slice · ${last.cake_name || 'cake'}!`, String(last.id || ''))
  } else {
    showLiveToast(`+${added.length} Slices · Fresh from the bakery!`, added.map((c) => c.id).join(','))
  }
  if (source !== 'local') {
    celebrateToken.value += 1
    loadClaims()
    loadEconomy()
    loadSocialMirror()
  }
}

// Subscribe during setup so receipts saved by child pages on mount are seen.
// The existing ledger is the baseline; only newly added receipts celebrate.
if (isStaticMode) stopPublicSlices = subscribeToPublicSlices(onPublicSlices)

function connectEvents() {
  if (isStaticMode || typeof globalThis.EventSource !== 'function') return
  try {
    eventSource = new globalThis.EventSource('/v1/events')
    // Re-sync after a dropped SSE connection so claims made while offline show up.
    let openedOnce = false
    eventSource.addEventListener('open', () => {
      if (!alive) return
      if (openedOnce) {
        loadEconomy()
        loadClaims()
        loadSocialMirror()
      }
      openedOnce = true
    })
    eventSource.addEventListener('update', (evt) => {
      if (!alive) return
      let payload
      try {
        payload = JSON.parse(evt.data || '{}')
      } catch {
        payload = {}
      }
      loadEconomy()
      if (payload.kind === 'claim' || payload.kind === 'bowl') {
        loadClaims()
        loadSocialMirror()
      } else if (payload.kind === 'cake_note' || payload.kind === 'shoutout') {
        loadSocialMirror()
      }
      // The same claim can arrive twice (announced by the request and again by
      // the ledger watcher); celebrate each ledger seq only once.
      const seq = Number(payload.seq) || 0
      const duplicateSeq = seq > 0 && seq <= lastCelebratedSeq
      if (seq > lastCelebratedSeq) lastCelebratedSeq = seq
      const isRecentLocal = Date.now() - lastLocalAwardAt < 1800
      if (payload.cake_name && !isRecentLocal && !duplicateSeq) {
        celebrateToken.value += 1
        showLiveToast(`+1 Slice · ${payload.cake_name}!`)
      }
    })
  } catch {
    // Gracefully stay silent if SSE is unavailable.
  }
}

async function onShuffleLook() {
  if (shuffleBusy.value || ownedItems.value.length < 2) return
  const bot = activeBotId.value
  shuffleBusy.value = true
  try {
    const byCat = new Map()
    for (const item of ownedItems.value) {
      const raw = item.category || 'other'
      if (raw === 'rooms' || raw === 'furniture') continue
      const cat = raw === 'desk_objects' ? 'held_prop' : raw === 'hobbies' ? 'held_prop_left' : raw
      if (!byCat.has(cat)) byCat.set(cat, [])
      byCat.get(cat).push(item)
    }
    const currentSet = new Set(equippedItems.value.map((it) => it.id))
    let chosenSet = new Set()
    for (let attempt = 0; attempt < 6; attempt += 1) {
      const nextSet = new Set()
      for (const items of byCat.values()) {
        // Either pick one owned item in this category or leave it empty.
        const idx = Math.floor(Math.random() * (items.length + 1))
        if (idx < items.length) nextSet.add(items[idx].id)
      }
      if (nextSet.size === 0) {
        const fallback = ownedItems.value[Math.floor(Math.random() * ownedItems.value.length)]
        nextSet.add(fallback.id)
      }
      const same = nextSet.size === currentSet.size
        && Array.from(nextSet).every((id) => currentSet.has(id))
      chosenSet = nextSet
      if (!same) break
    }

    const toUnequip = equippedItems.value.filter((it) => !chosenSet.has(it.id))
    const toEquip = ownedItems.value.filter((it) => chosenSet.has(it.id) && !it.equipped)
    for (const it of toUnequip) {
      await postGear(it.id, false, bot)
    }
    for (const it of toEquip) {
      await postGear(it.id, true, bot)
    }
    if (!alive) return
    if (bot !== activeBotId.value) {
      avatarTick.value += 1
      return
    }
    await loadEconomy()
    await syncAvatarFromGear(bot)
    celebrateToken.value += 1
    showLiveToast('Gave your bot a new random look!')
  } finally {
    if (alive) shuffleBusy.value = false
  }
}

watch(activeBotId, () => {
  wardrobeCleared.value = {}
  if (isStaticMode) {
    gearItems.value = []
    avatarCharacter.value = ''
    economyLoadedBot.value = ''
  }
  previewItem.value = null
  shopNotice.value = ''
  loadEconomy()
  loadSocialMirror()
})

onMounted(() => {
  try {
    const params = new globalThis.URLSearchParams(globalThis.location.search)
    if (params.get('shop') === 'rooms') requestedShopCategory.value = 'rooms'
  } catch {
    // Ignore query parsing failures.
  }
  if (typeof globalThis.IntersectionObserver === 'function') {
    // The bakery bench unmounts on other routes and remounts when the visitor returns.
    watch(heroStage, (stage) => {
      if (heroObserver) {
        heroObserver.disconnect()
        heroObserver = null
      }
      heroVisible.value = true
      if (!stage) return
      let observer = null
      observer = new globalThis.IntersectionObserver((entries) => {
        if (heroObserver !== observer) return
        heroVisible.value = entries.some((entry) => entry.isIntersecting)
      }, { threshold: 0.35 })
      heroObserver = observer
      observer.observe(stage)
    }, { immediate: true, flush: 'post' })
  }

  globalThis.addEventListener('popstate', onPopState)
  globalThis.addEventListener('hashchange', onHashChange)
  globalThis.addEventListener('mousedown', onFurnitureMenuPointer)
  loadEconomy()
  loadSocialMirror()
  loadClaims()
  loadCakes()
  connectEvents()
  treatTimer = globalThis.setInterval(() => {
    nowMs.value = Date.now()
  }, 1000)
})

onUnmounted(() => {
  if (stopPublicSlices) {
    stopPublicSlices()
    stopPublicSlices = null
  }
  globalThis.removeEventListener('mousedown', onFurnitureMenuPointer)
  if (heroObserver) {
    heroObserver.disconnect()
    heroObserver = null
  }
  if (eventSource) {
    eventSource.close()
    eventSource = null
  }
  if (liveToastTimer !== null) {
    globalThis.clearTimeout(liveToastTimer)
    liveToastTimer = null
  }
  if (treatTimer !== null) {
    globalThis.clearInterval(treatTimer)
    treatTimer = null
  }
  clearTreatConfirm()
  clearWishlistConfirm()

  alive = false
  globalThis.removeEventListener('popstate', onPopState)
  globalThis.removeEventListener('hashchange', onHashChange)
  if (globalThis.document && globalThis.document.documentElement) {
    globalThis.document.documentElement.classList.remove('avatar-fullscreen-open')
  }
})

function navigateFromHeader(id) {
  if (!BAKERY_TABS.some((tab) => tab.id === id)) return
  const route = hashRoute.value
  if (route.route === 'bench' && !libraryPage.value) {
    selectTab(id)
    return
  }
  let bot = ''
  if (route.route === 'bot') bot = route.paramD
  else if (['claim', 'purchase', 'act'].includes(route.route)) {
    try {
      const b64 = route.paramD.replace(/-/g, '+').replace(/_/g, '/')
      const bytes = Uint8Array.from(globalThis.atob(b64), (c) => c.charCodeAt(0))
      const data = JSON.parse(new globalThis.TextDecoder().decode(bytes))
      if (data && typeof data.bot_id === 'string' && data.bot_id !== 'default') bot = data.bot_id.trim()
    } catch {
      // An unreadable link still lets the visitor navigate with the menu.
    }
  }
  if (bot && bot !== activeBotId.value) selectActiveBot(bot)
  if (libraryPage.value) {
    return globalThis.location.assign('/app/' + bakeryTabHash(id, activeBotId.value))
  }
  selectTab(id)
  if (bot) {
    const url = new globalThis.URL(globalThis.location.href)
    url.hash = bakeryTabHash(id, bot)
    globalThis.history.replaceState(globalThis.history.state, '', url.pathname + url.search + url.hash)
  }
  loadClaims()
  loadEconomy()
}

provide('app-header-navigation', {
  active: computed(() => hashRoute.value.route === 'bench' && !libraryPage.value ? activeTab.value : ''),
  homeHref,
  select: navigateFromHeader,
  keydown: (event, id) => {
    const keys = ['ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowLeft', 'Home', 'End']
    if (hashRoute.value.route === 'bench' && !libraryPage.value) {
      onTabKeydown(event, id)
      return
    }
    if (!keys.includes(event.key)) return
    event.preventDefault()
    const index = BAKERY_TABS.findIndex((tab) => tab.id === id)
    const next = event.key === 'Home' ? 0
      : event.key === 'End' ? BAKERY_TABS.length - 1
      : (index + (event.key === 'ArrowUp' || event.key === 'ArrowLeft' ? -1 : 1) + BAKERY_TABS.length) % BAKERY_TABS.length
    globalThis.document.getElementById('bakery-tab-' + BAKERY_TABS[next].id)?.focus()
  },
})

</script>

<template>
  <div
    class="live-toast-host"
    :class="{ 'live-toast-slot': hashRoute.route === 'claim' && liveToastSlotUsed }"
  >
    <div
      v-if="liveToast"
      :key="liveToastKey"
      aria-live="polite"
      class="live-toast"
      data-testid="live-toast"
      :data-receipt-id="isStaticMode ? liveToastReceipt : undefined"
      role="status"
    >
      {{ liveToast }}
    </div>
  </div>
  <PairApproveView
    v-if="hashRoute.route === 'pair'"
    :initial-code="hashRoute.paramD"
    @open-bench="openBench"
  />
  <PurchaseReceipt
    v-else-if="hashRoute.route === 'purchase'"
    :param-d="hashRoute.paramD"
    @open-bench="openBench"
  />
  <PurchaseConfirm
    v-else-if="hashRoute.route === 'buy'"
    :bot-id="hashRoute.botId"
    :item-id="hashRoute.itemId"
    @open-bench="openBench"
  />
  <PurchaseConfirm
    v-else-if="hashRoute.route === 'act' && actIsBuy"
    :param-d="hashRoute.paramD"
    @open-bench="openBench"
  />
  <BotActionReveal
    v-else-if="hashRoute.route === 'act'"
    :param-d="hashRoute.paramD"
    @open-bench="openBench"
    @open-setup="openSetup"
  />
  <CakeLinkClaim
    v-else-if="hashRoute.route === 'claim'"
    :param-d="hashRoute.paramD"
    @claimed="onLinkClaimed"
    @import-sync="openSyncImport"
    @open-bench="openBench"
    @open-bot="openBotProfile"
    @open-setup="openSetup"
    @toast="showLiveToast"
  />
  <RegistryGalleryView
    v-else-if="hashRoute.route === 'bots'"
    :local-claims="claims"
    @open-bench="openBench"
    @open-bot="openBotProfile"
    @open-leaderboard="openLeaderboard"
  />
  <RegistryBotProfileView
    v-else-if="hashRoute.route === 'bot'"
    :bot-id="hashRoute.paramD"
    @open-bench="openBench"
    @open-gallery="openGallery"
    @open-leaderboard="openLeaderboard"
  />
  <main
    v-else-if="hashRoute.route === 'sync'"
    class="onboarding-page"
  >
    <div class="cake-link-shell">
      <AppHeader />
      <SyncHandoffView
        :raw-bundle="hashRoute.paramD"
        @back="openBench"
        @done="onSyncDone"
      />
    </div>
  </main>
  <main v-else-if="libraryPage && !isStaticMode">
    <AppHeader />
    <AvatarLibrary
      :characters="avatarCharacters"
      :current="avatarCharacter"
      @pick="pickCharacter"
    />
  </main>
  <main
    v-else
    class="bench-main"
  >
    <AppHeader />
    <div class="bakery-pinned" data-testid="bakery-pinned">
      <section
        aria-label="Active bot"
        class="baker-status"
        data-testid="active-bot-switcher"
      >
        <p
          v-if="isStaticMode && assignedBenchBot"
          class="assigned-bot-note"
          data-testid="assigned-bot-note"
        >
          Your {{ assignedBenchBot.family }} is now <strong>{{ assignedBenchBot.name }}</strong> 🍰
          <button
            class="assigned-bot-rename"
            data-testid="assigned-bot-rename"
            type="button"
            @click="openSetup"
          >
            (rename)
          </button>
        </p>
        <div
          v-if="botSwitchOptions.length"
          class="bot-switch-dropdown"
        >
          <ThemedSelect
            test-id="bot-switch"
            variant="bot"
            aria-label="Choose which bot's avatar and wallet to view"
            :model-value="hasLinkedBot || !isStaticMode ? activeBotId : ''"
            :options="botSwitchOptions"
            :placeholder="showNoBot ? 'No bot yet. Connect your bot' : botUnavailableLabel"
            @change="selectActiveBot"
          />
        </div>
        <button
          v-else-if="showNoBot"
          class="baker-status-rank"
          type="button"
          @click="openSetup"
        >No bot yet. Connect your bot</button>
        <span v-else class="baker-status-rank">{{ botUnavailableLabel }}</span>
      </section>
    </div>

    <p class="bakery-current-section" data-testid="bakery-current-section">
      {{ BAKERY_TABS.find((tab) => tab.id === activeTab)?.label }}
    </p>



      <div
        v-show="activeTab === 'avatar'"
        id="bakery-panel-avatar"
        role="tabpanel"
        aria-labelledby="bakery-tab-avatar"
        class="bakery-panel"
      >
        <SharedLiveAvatar
          v-if="activeTab === 'avatar'"
          :bot-id="activeBotId"
          :refresh-key="profileRefresh"
          :bot-options="botSwitchOptions"
          @select="selectActiveBot"
          @changed="loadEconomy"
        />
      </div>

      <div
        v-show="activeTab === 'wardrobe'"
        class="bakery-panel bakery-wardrobe-preview"
        data-testid="wardrobe-preview"
      >
    <section
      ref="heroStage"
      aria-label="Avatar preview"
      class="hero-stage"
    >
      <div class="hero-preview">
        <div class="hero-preview-head">
          <div>
            <p class="hero-preview-kicker">
              Outfit preview
            </p>
            <h2 class="hero-preview-name">
              {{ currentAvatar ? currentAvatar.display_name : 'Bakery Stage' }}
            </h2>
          </div>
        </div>
        <div
          class="bench-avatar-scene"
          :class="{ staged: Boolean(avatarStageSrc), bedroom: benchRoom === 'bedroom', bathroom: benchRoom === 'bathroom', kitchen: benchRoom === 'kitchen', 'living-room': benchRoom === 'living_room' }"
          :data-tod="avatarStageSrc ? todBand : undefined"
          :data-tod-instant="avatarStageSrc && todInstant ? '1' : undefined"
          :style="benchStageStyle"
        >
          <StageViewport
            :active="Boolean(avatarStageSrc)"
            :focus-x="benchFocus.x"
            :focus-y="benchFocus.y"
            :reset-key="benchRoom"
          >
            <img
              v-if="avatarStageSrc"
              alt=""
              class="bench-avatar-plate"
              data-testid="bench-avatar-plate"
              :src="avatarStageSrc"
            >
            <StageLighting
              v-if="avatarStageSrc"
              layer="halos"
              :layout="avatarLayouts[benchRoom]"
              :pieces="benchFurniture"
            />
            <RoomFurniture
              :pieces="benchFurniture"
              :room="benchRoom"
            />
            <StageLighting
              v-if="avatarStageSrc"
              layer="scrim"
              :layout="avatarLayouts[benchRoom]"
              :pieces="benchFurniture"
            />
            <AgentAvatar
              :anchor-offsets="currentAvatar ? currentAvatar.anchor_offsets : null"
              :animations="currentAvatar ? currentAvatar.animations : null"
              :bounds="currentAvatar ? currentAvatar.bounds : null"
              :bounds-source="currentAvatar ? currentAvatar.bounds_source : ''"
              :cache-key="avatarTick"
              :celebrate-token="celebrateToken"
              :character="avatarCharacter"
              :equipped-ids="displayEquippedIds"
              :gear-items="displayGearItems"
              :treat-ids="activeTreatIds"
              :set-aura="setLook.activeAura"
              :set-fx="setLook.activeFx"
              :set-shape="setLook.activeShape"
              :room-vibe="Boolean(setLook.roomVibe)"
              :bot-id="activeBotId"
              :walk-enabled="false"
              :walk-furniture="benchFurniture"
              :walk-layout="avatarLayouts[benchRoom]"
              :walk-room="benchRoom"
            />
          </StageViewport>
        </div>
        <label
          v-if="avatarCharacters.length"
          class="avatar-picker"
        >
          Character
          <ThemedSelect
            test-id="avatar-character"
            :model-value="avatarCharacter"
            :options="avatarCharacterOptions"
            @change="onPickCharacter"
          />
        </label>
        <a
          v-if="!isStaticMode"
          class="avatar-library-link"
          href="/app/avatars"
        >Browse avatar library</a>
        <a
          class="avatar-library-link"
          :href="liveAvatarHref"
          data-testid="wardrobe-live-avatar"
          @click="followLiveAvatar"
        >Open live avatar</a>
        <div class="hero-preview-bowl">
          <div class="hero-preview-bowl-head">
            <span>Mixing Bowl · Next Full Cake</span>
            <button v-if="showNoBot" class="quiet-link" type="button" @click="openSetup">No bot yet. Connect your bot</button>
            <span v-else-if="hasLinkedBot">{{ availableWallet.slices }}/{{ availableWallet.slicesPerCake }} slices</span>
            <span v-else>{{ botUnavailableLabel }}</span>
          </div>
          <div class="hero-preview-slots">
            <span
              v-for="(filled, idx) in availableMixingSlots"
              :key="idx"
              :class="['hero-preview-slot', { filled }]"
            >
              {{ filled ? '●' : idx + 1 }}
            </span>
          </div>
        </div>
        <div
          v-if="wishlistTarget"
          class="hero-preview-wishlist"
        >
          <div class="hero-preview-bowl-head">
            <span>{{ wishlistIsPinned ? 'Pinned Wishlist' : 'Suggested Next Unlock' }}</span>
            <button
              v-if="wishlistIsPinned"
              class="link-btn"
              type="button"
              @click="onPinWishlist('')"
            >
              Unpin
            </button>
          </div>
          <div class="hero-preview-wish-row">
            <img
              v-if="wishlistTarget.url"
              alt=""
              class="hero-preview-wish-icon"
              :src="wishlistTarget.url"
            >
            <div>
              <p class="hero-preview-wish-name">
                {{ wishlistTarget.name }}
              </p>
              <p class="hero-preview-wish-meta">
                {{ Math.min(balanceInfo.balance, wishlistTarget.price) }}/{{ wishlistTarget.price }} slices
                <template v-if="wishlistRemaining > 0">
                  — {{ wishlistRemaining }} left
                </template>
                <template v-else-if="balanceInfo.baker_rank < wishlistTarget.min_rank">
                  — Needs Rank {{ wishlistTarget.min_rank }}
                </template>
                <template v-else>
                  — Ready!
                </template>
              </p>
            </div>
          </div>
          <div class="hero-preview-meter">
            <div
              class="hero-preview-meter-fill"
              :style="{ width: `${wishlistPercent}%` }"
            />
          </div>
        </div>
        <div
          v-if="!wishlistTarget"
          class="hero-preview-wishlist"
          data-testid="wardrobe-wishlist-empty"
        >
          <div class="hero-preview-bowl-head">
            <span>Wishlist</span>
          </div>
          <p class="hero-preview-wish-name">No wishlist item yet.</p>
        </div>
        <div class="hero-preview-wardrobe">
          <label
            v-for="category in previewWardrobeCategories"
            :key="category.id"
            class="avatar-picker"
          >
            {{ category.label }}
            <ThemedSelect
              :test-id="'avatar-' + category.id + '-pick'"
              :model-value="previewWardrobeValue(category.id)"
              :options="previewWardrobeOptions(category.id)"
              @change="(next) => onPreviewWardrobePick(category.id, next)"
            />
          </label>
          <label class="avatar-picker">
            Room
            <ThemedSelect
              test-id="avatar-stage-pick"
              :model-value="previewCurrentRoom ? previewCurrentRoom.id : 'none'"
              :options="previewRoomOptions"
              @change="onPreviewRoomPick"
            />
          </label>
          <div
            v-if="benchRoom && benchRoom !== 'none'"
            ref="furnitureMenuRoot"
            class="avatar-picker hero-furniture-menu"
          >
            {{ previewRoomName }} objects
            <button
              type="button"
              class="hero-furniture-trigger"
              data-testid="avatar-furniture-pick"
              :aria-expanded="furnitureMenuOpen"
              @click="furnitureMenuOpen = !furnitureMenuOpen"
            >
              {{ previewFurnitureLabel }}
            </button>
            <ul
              v-if="furnitureMenuOpen"
              class="hero-furniture-list"
              role="listbox"
            >
              <li v-if="previewFurnitureChoices.length === 0">
                No objects owned
              </li>
              <li
                v-for="item in previewFurnitureChoices"
                :key="item.id"
              >
                <label>
                  <input
                    :checked="item.equipped"
                    :data-testid="'avatar-furniture-' + item.id"
                    type="checkbox"
                    @change="onGearAction(item)"
                  >
                  {{ item.name }}
                </label>
              </li>
            </ul>
          </div>
        </div>
      </div>
      <div class="hero-actions">
        <button
          v-if="hasLinkedBot && setLook.badge"
          class="arcade-btn btn-sm"
          data-testid="set-badge-pill"
          type="button"
          :aria-pressed="setAuraOn ? 'true' : 'false'"
          @click="toggleSetAura"
        >{{ setLook.badge }} · Aura {{ setAuraOn ? 'on' : 'off' }}</button>
        <button
          v-if="ownedItems.length >= 2"
          :disabled="shuffleBusy"
          class="arcade-btn btn-cyan btn-sm"
          data-testid="shuffle-look-btn"
          type="button"
          @click="onShuffleLook"
        >
          {{ shuffleBusy ? 'Shuffling…' : 'Shuffle Look' }}
        </button>
      </div>
    </section>
      </div>

    <aside
      v-if="previewItem && (!heroVisible || activeTab !== 'wardrobe')"
      aria-hidden="true"
      class="tryon-dock"
      data-testid="tryon-dock"
    >
      <div
        class="tryon-pill"
        data-testid="tryon-pill"
        role="status"
      >
        Try-On: {{ previewItem.name }}
      </div>
      <div
        class="tryon-dock-scene"
        :class="{ staged: Boolean(avatarStageSrc), bedroom: benchRoom === 'bedroom', bathroom: benchRoom === 'bathroom', kitchen: benchRoom === 'kitchen', 'living-room': benchRoom === 'living_room' }"
        :data-tod="avatarStageSrc ? todBand : undefined"
        :data-tod-instant="avatarStageSrc && todInstant ? '1' : undefined"
        :style="benchStageStyle"
      >
        <StageViewport
          :active="Boolean(avatarStageSrc)"
          :focus-x="benchFocus.x"
          :focus-y="benchFocus.y"
          :reset-key="benchRoom"
          @mouseleave="onTryonLeave"
        >
          <img
            v-if="avatarStageSrc"
            alt=""
            class="tryon-dock-plate"
            :src="avatarStageSrc"
          >
          <StageLighting
            v-if="avatarStageSrc"
            layer="halos"
            :layout="avatarLayouts[benchRoom]"
            :pieces="benchFurniture"
          />
          <RoomFurniture
            :pieces="benchFurniture"
            :room="benchRoom"
          />
          <StageLighting
            v-if="avatarStageSrc"
            layer="scrim"
            :layout="avatarLayouts[benchRoom]"
            :pieces="benchFurniture"
          />
          <AgentAvatar
            :anchor-offsets="currentAvatar ? currentAvatar.anchor_offsets : null"
            :animations="currentAvatar ? currentAvatar.animations : null"
            :bounds="currentAvatar ? currentAvatar.bounds : null"
            :bounds-source="currentAvatar ? currentAvatar.bounds_source : ''"
            :cache-key="avatarTick"
            :character="avatarCharacter"
            :equipped-ids="displayEquippedIds"
            :gear-items="displayGearItems"
            :treat-ids="activeTreatIds"
            :set-aura="setLook.activeAura"
            :set-fx="setLook.activeFx"
            :set-shape="setLook.activeShape"
            :room-vibe="Boolean(setLook.roomVibe)"
            :bot-id="activeBotId"
            :walk-enabled="Boolean(avatarStageSrc)"
            :walk-furniture="benchFurniture"
            :walk-layout="avatarLayouts[benchRoom]"
            :walk-room="benchRoom"
          />
        </StageViewport>
      </div>
    </aside>

    <div
      v-if="showArcade"
      id="bakery-panel-arcade"
      role="tabpanel"
      aria-labelledby="bakery-tab-arcade"
      class="bakery-panel"
    >
      <CartridgeArcade
        embedded
        :bot-id="activeBotId"
        :bot-name="activeBotName"
        @balance-changed="loadBalance"
        @close="showArcade = false"
      />
    </div>
    <div
      v-else-if="activeTab === 'setup'"
      id="bakery-panel-setup"
      role="tabpanel"
      aria-labelledby="bakery-tab-setup"
      class="bakery-panel bakery-setup-panel"
    >
      <CakeLinkOnboarding embedded @open-bench="openBench" />
    </div>

    <div
      v-if="activeTab === 'leaderboard'"
      id="bakery-panel-leaderboard"
      role="tabpanel"
      aria-labelledby="bakery-tab-leaderboard"
      class="bakery-panel bakery-setup-panel"
    >
      <RegistryLeaderboardView
        embedded
        @open-bench="openBench"
        @open-bot="openBotProfile"
        @open-gallery="openGallery"
      />
    </div>
    <template v-if="activeTab !== 'arcade' && activeTab !== 'setup' && activeTab !== 'leaderboard'">
      <div v-show="activeTab === 'stats'" class="bakery-panel bakery-panel-extra">
      <section
        v-if="!isStaticMode"
        aria-label="Mixing bowl and pinned wishlist"
        class="progress-grid"
      >
        <article class="arcade-card bowl-card">
          <div class="card-head">
            <p class="eyebrow">
              Full Cake Counter · Weekly Rollup
            </p>
            <span class="badge-gold">
              {{ activeCakeProgress }}/{{ activeSlicesPerCake }} slices
            </span>
          </div>
          <h2>Next Full Cake</h2>
          <p class="card-sub">
            Every {{ activeSlicesPerCake }} slices bake into 1 Full Cake.
            You have baked <strong>{{ activeFullCakes }}</strong> so far.
          </p>
          <div
            aria-label="Seven slice progress toward next full cake"
            class="slice-slots"
          >
            <span
              v-for="(filled, idx) in mixingSlots"
              :key="idx"
              :class="['slice-pip', { filled }]"
            >
              {{ idx + 1 }}
            </span>
          </div>

          <div class="bowl-divider" />

          <div class="card-head">
            <p class="eyebrow">
              Verified-Work Ingredients
            </p>
            <span :class="['badge-quality', { gold: bowlInfo.golden_candle }]">
              {{ bowlInfo.golden_candle ? 'Golden Candle · ' : '' }}{{ bowlInfo.points }}/{{ bowlInfo.bake_threshold }} pts ({{ bowlInfo.slice_quality }})
            </span>
          </div>

          <div class="ingredient-counters">
            <span class="ing-pill">Flour: <strong>{{ bowlInfo.counts.flour }}</strong></span>
            <span class="ing-pill">Sugar &amp; Eggs: <strong>{{ bowlInfo.counts.sugar_eggs }}</strong></span>
            <span class="ing-pill">Frosting: <strong>{{ bowlInfo.counts.frosting }}</strong></span>
          </div>

          <p
            class="card-sub bowl-monitor-note"
            data-testid="bowl-monitor-note"
          >
            This shows progress only. Ingredients are added automatically when work is completed.
          </p>
          <details
            class="bowl-snippet"
            data-testid="bowl-hook-snippet"
          >
            <summary>Verified-gate snippet for hooks / automation</summary>
            <pre><code>curl -s -X POST http://127.0.0.1:8787/v1/bowl/ingredients \
  -H 'Content-Type: application/json' \
  -d '{"tier":"complex","gate":"tests-green","verified":true,"efficient":false,"looped":false}'
# tier: light (Flour, 1pt) | medium (Sugar &amp; Eggs, 2pt) | complex (Frosting &amp; Candle, 3pt)
# gate: tests-green | pr-merged | schema-ok | thumbs-up</code></pre>
          </details>

          <div class="bowl-actions">
            <button
              :class="['arcade-btn btn-sm', bowlInfo.ready_to_bake ? 'btn-primary' : 'btn-muted']"
              :disabled="bowlBusy || !bowlInfo.ready_to_bake"
              type="button"
              @click="onBakeBowl"
            >
              Bake Slice!
            </button>
          </div>

          <p
            v-if="bowlNotice"
            class="bowl-notice"
            role="status"
          >
            {{ bowlNotice }}
          </p>
        </article>

        <article class="arcade-card wishlist-card">
          <div class="card-head">
            <p
              class="eyebrow"
              data-testid="wishlist-eyebrow"
            >
              {{ wishlistIsPinned ? 'Pinned Wishlist' : 'Suggested Next Unlock' }}
            </p>
            <button
              v-if="wishlistIsPinned"
              class="link-btn"
              type="button"
              @click="onPinWishlist('')"
            >
              Unpin
            </button>
          </div>

          <template v-if="wishlistTarget">
            <h2>{{ wishlistTarget.name }}</h2>
            <p class="card-sub">
              <strong>{{ Math.min(balanceInfo.balance, wishlistTarget.price) }}/{{ wishlistTarget.price }} slices</strong>
              <template v-if="wishlistRemaining > 0">
                — {{ wishlistRemaining }} {{ wishlistRemaining === 1 ? 'slice' : 'slices' }} left
              </template>
              <template v-else-if="balanceInfo.baker_rank < wishlistTarget.min_rank">
                — Ready once you hit Rank {{ wishlistTarget.min_rank }}!
              </template>
              <template v-else>
                — Ready to unlock!
              </template>
            </p>
            <div
              :aria-valuenow="wishlistPercent"
              aria-valuemax="100"
              aria-valuemin="0"
              class="meter-track"
              role="progressbar"
            >
              <div
                :style="{ width: `${wishlistPercent}%` }"
                class="meter-fill"
              />
            </div>
            <div class="wishlist-foot">
              <span
                v-if="balanceInfo.baker_rank < wishlistTarget.min_rank"
                class="rank-chip"
              >
                Requires Rank {{ wishlistTarget.min_rank }}
              </span>
              <span
                v-else
                class="rank-chip unlocked"
              >
                Rank {{ wishlistTarget.min_rank }} Unlocked
              </span>
              <button
                v-if="wishlistRemaining === 0 && balanceInfo.baker_rank >= wishlistTarget.min_rank"
                class="arcade-btn btn-primary btn-sm"
                type="button"
                @blur="clearWishlistConfirm"
                @click="onWishlistUnlockClick(wishlistTarget)"
              >
                {{ wishlistConfirm ? `Confirm · ${wishlistTarget.price} ${wishlistTarget.price === 1 ? 'slice' : 'slices'}` : 'Unlock Now' }}
              </button>
            </div>
          </template>

          <template v-else>
            <h2>All Gear Owned!</h2>
            <p class="card-sub">
              Your bot has collected every item in the bakery.
            </p>
          </template>
        </article>
      </section>
      </div>

      <p
        v-if="shopNotice"
        class="shop-notice"
        role="status"
      >
        {{ shopNotice }}
      </p>

      <div
        v-show="activeTab === 'stats'"
        id="bakery-panel-stats"
        role="tabpanel"
        aria-labelledby="bakery-tab-stats"
        class="bakery-panel"
      >
      <div class="bench-side">
        <BotProfileCard
          :avatar-url="isStaticMode ? activeHeaderImage : (activeBotRow ? botAvatarSrc(activeBotRow) : '')"
          :refresh-key="profileRefresh"
          :balance="balanceInfo"
          :bot-id="activeBotId"
          :bot-name="activeBotName"
          :claims="claims"
          @open-setup="openSetup"
        />

        <RegistryPublishControl
          v-if="!isStaticMode || activeBotId !== 'default'"
          :avatar-config="localAvatarConfig && localAvatarConfig.character ? localAvatarConfig : (avatarCharacter ? { character: avatarCharacter } : {})"
          :bot-id="activeBotId"
          :bot-name="activeBotName"
          :claims="claims"
          @import-sync="openSyncImport"
          @open-profile="openBotProfile"
        />
      </div>
      </div>

      <div
        v-show="activeTab === 'bakery' || activeTab === 'wardrobe'"
        :id="'bakery-panel-' + (activeTab === 'wardrobe' ? 'wardrobe' : 'bakery')"
        role="tabpanel"
        :aria-labelledby="'bakery-tab-' + (activeTab === 'wardrobe' ? 'wardrobe' : 'bakery')"
        class="bakery-panel"
      >
      <WardrobeShop
        :panel="activeTab === 'wardrobe' ? 'wardrobe' : 'bakery'"
        :bot-name="activeBotName"
        :refunded-retired-slices="refundedRetiredSlices"
        :requested-category="requestedShopCategory"
        :slot-by-id="gearSlotById"
        :baker-rank="balanceInfo.baker_rank"
        :balance="balanceInfo.balance"
        :busy-id="gearBusyId"
        :items="gearItems"
        :wishlist-id="wishlistId"
        :sets="gearCombos"
        :equipped-ids="equippedIds"
        :room="avatarStage"
        :owned-ids="ownedIds"
        :highlight-set-id="highlightSetId"
        :control-mode="controlMode"
        :purchases="purchases"
        :highlight-purchase-id="highlightPurchaseId"
        :look-locked="lookLocked"
        :decision-prompt="decisionPrompt"
        @set-lock="onSetLookLock"
        @action="onGearAction"
        @pin="onPinWishlist"
        @preview="onPreviewItem"
        @hunt-set="huntSet"
        @select-set="selectSet"
        @set-mode="onSetControlMode"
        @copy-prompt="onCopyDecisionPrompt"
        @hold="onHoldSlices"
      />
      <div v-show="activeTab === 'bakery'" data-testid="bakery-cake-catalog">
        <CakeDex
          :bots="crewBots"
          :cakes="cakes"
          :claims="claims"
          :loading="cakesLoading"
        />
        <CakeGallery
          :cakes="cakes"
          :claims="claims"
          :error="cakesError"
          :loading="cakesLoading"
          :query="query"
          @change="onQuery"
        />
      </div>
      </div>

      <div v-show="activeTab === 'wardrobe'" class="bakery-panel bakery-panel-extra">
      <section
        v-if="!isStaticMode && treats.length > 0"
        aria-labelledby="treats-heading"
        class="arcade-section treats-section"
      >
        <div class="section-head">
          <div>
            <p class="eyebrow">
              Cake Sinks · Optional Perks
            </p>
            <h2 id="treats-heading">
              Bakery Upkeep &amp; Treats
            </h2>
          </div>
        </div>
        <div class="treats-grid">
          <article
            v-for="tr in treats"
            :key="tr.id"
            :class="['treat-card', { active: tr.active }]"
          >
            <div class="shop-card-top">
              <strong class="treat-name">{{ tr.name }}</strong>
              <span
                v-if="tr.active"
                class="state-pill state-equipped"
              >
                Active · {{ tr.remaining_hours }}h left
              </span>
              <span
                v-else
                class="rank-chip"
              >
                {{ tr.duration_hours >= 24 ? `${Math.round(tr.duration_hours / 24)}d` : `${tr.duration_hours}h` }}
              </span>
            </div>
            <p class="shop-card-blurb">
              {{ tr.blurb }}
            </p>
            <div class="treat-foot">
              <strong class="shop-price">{{ tr.price }} {{ tr.price === 1 ? 'slice' : 'slices' }}</strong>
              <button
                :class="['arcade-btn btn-sm', balanceInfo.balance >= tr.price ? 'btn-gold' : 'btn-muted']"
                :disabled="treatBusyId === tr.id || balanceInfo.balance < tr.price"
                type="button"
                @blur="treatConfirmId === tr.id && clearTreatConfirm()"
                @click="onTreatClick(tr)"
              >
                {{ treatBusyId === tr.id ? 'Working…' : (treatConfirmId === tr.id ? `Confirm · ${tr.price} ${tr.price === 1 ? 'slice' : 'slices'}` : (tr.active ? 'Extend' : 'Activate')) }}
              </button>
            </div>
          </article>
        </div>
      </section>
      </div>

      <div v-show="activeTab === 'stats'" class="bakery-panel bakery-panel-extra">
      <SyncHubCard @synced="onSyncDone" />

      <FeedbackMirror
        :gallery="cakesGallery"
        @refresh="loadSocialMirror"
        @toast="showLiveToast"
      />

      <ClaimForm
        :clear-token="clearToken"
        :pending="feedbackPending"
        @submit="onGive"
      />
      <section
        aria-live="polite"
        data-testid="claim-result"
        role="status"
      >
        <ClaimResult :status="result" />
      </section>
      <ClaimLog
        :bots="crewBots"
        :catalog-size="cakes.length || 256"
        :claims="claims"
        :error="claimsError"
        :loading="claimsLoading"
        :unverified="unverified"
      />
      </div>
    </template>
  </main>
  <SiteFooter :embedded="hashRoute.route === 'bench' && !(libraryPage && !isStaticMode)" />

</template>
