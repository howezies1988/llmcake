<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { postCartridgeAction } from '../adapters/api.js'
import { chiptune } from '../audio/chiptune.js'
import { exportCartridgeCardPNG } from '../utils/cartridgeCard.js'
import { useTouchDevice } from '../domain/useTouchDevice.js'
import MobileGamePad from './MobileGamePad.vue'

const props = defineProps({
  session: { type: Object, required: true },
  loreChapters: { type: Array, default: () => [] },
  totalTiers: { type: Number, default: 0 },
})

const emit = defineEmits(['update:session', 'restart', 'exit', 'open-lore', 'unlock-hardcore', 'watch-auto-delve'])
let cheatBuf = ''

const stageRef = ref(null)
const canvasRef = ref(null)
const fitRef = ref(null)
const busy = ref(false)
const notice = ref('')
const animTick = ref(0)
const shakeFrames = ref(0)
const hitFlashFrames = ref(0)
const slashFrames = ref(0)
const burstFrames = ref(0)
const showMinimap = ref(true)
const sfxMuted = ref(Boolean(chiptune.getState().sfxMuted))
const particles = []
const awardToast = ref(null)
const puzzleAnswer = ref('')
const puzzleCakeToast = ref('')
const showIntroBanner = ref(true)
const activeLoreToast = ref('')

// Fullscreen + auto-hiding controls state
const isFullscreen = ref(false)
const { isTouch, isLandscape } = useTouchDevice()
const isPaused = ref(false)
const pauseReason = ref('')
let savedScrollY = 0
let touchKonami = []
let canvasSwipe = null
let suppressCanvasClick = false
const noteInput = ref('')
const seedCopied = ref(false)
const showControls = ref(true)
// Controls reference overlay (? / H) and the Goblin Baker shop overlay (E near the cart).
const showKeymap = ref(false)
const shopOpen = ref(false)
const merchantPanelRef = ref(null)
// Blood Sugar Gamble costs 25% HP, so smart-interact [E] asks for a second press.
let shrineArmedAt = 0
let rafId = null
let lastFrameAt = 0
let animClock = 0

// Cinema-grade fullscreen HUD & game-feel state
const hpTrailPct = ref(100)
let hpTrailTimer = null
const levelFlash = ref(false)
let levelFlashTimer = null
const floorBanner = ref(null)
let floorBannerTimer = null
let lastSeenFloor = 0
let lastSeenLevel = 0
let lastEffectsSig = ''
const floatPopups = []
const heroLunge = { dx: 0, dy: 0, frames: 0, dir: 'e' }

// Fullscreen fit: the canvas keeps its logical 32px-tile bitmap and is scaled
// with CSS to the largest aspect-preserving rectangle inside the live stage box.
const fsSize = ref({ w: 0, h: 0 })
const audioMuted = ref(Boolean(chiptune.getState().muted))
let fitObserver = null
let unsubscribeAudio = null
let usedNativeFullscreen = false

const fsCanvasStyle = computed(() => {
  if (isFullscreen.value) {
    if (!fsSize.value.w || !fsSize.value.h) return null
    return { width: fsSize.value.w + 'px', height: fsSize.value.h + 'px' }
  }
  if (!inlineSize.value.w || !inlineSize.value.h) return null
  return { width: inlineSize.value.w + 'px', height: inlineSize.value.h + 'px', maxWidth: '100%' }
})

function fitFullscreenCanvas() {
  if (!isFullscreen.value) return
  const box = fitRef.value
  const st = gameState.value
  if (!box || !st) return
  // Reserve breathing room for the crafted arcade bezel (border + inner frame)
  const pad = 18
  const availW = Math.max(1, box.clientWidth - pad)
  const availH = Math.max(1, box.clientHeight - pad)
  if (availW < 2 || availH < 2) return
  if (cameraActive()) {
    const cw = Math.floor(availW)
    const ch = Math.floor(availH)
    if (cw !== fsSize.value.w || ch !== fsSize.value.h) fsSize.value = { w: cw, h: ch }
    return
  }
  const logicalW = Math.max(1, (st.width || 21) * TILE)
  const logicalH = Math.max(1, (st.height || 15) * TILE)
  const scale = Math.min(availW / logicalW, availH / logicalH)
  const w = Math.max(1, Math.floor(logicalW * scale))
  const h = Math.max(1, Math.floor(logicalH * scale))
  if (w !== fsSize.value.w || h !== fsSize.value.h) {
    fsSize.value = { w, h }
    if (cameraActive()) nextTick(() => renderCanvas())
  }
}

function scheduleFit() {
  nextTick(() => {
    fitFullscreenCanvas()
    globalThis.requestAnimationFrame?.(() => fitFullscreenCanvas())
  })
}

// Inline fit: outside fullscreen the canvas fills its column width, but never
// grows taller than the viewport space under it, so the whole floor stays on
// screen. The logical 32px-tile bitmap is unchanged; only the CSS size shrinks.
const inlineSize = ref({ w: 0, h: 0 })

function fitInlineCanvas() {
  if (isFullscreen.value) {
    if (inlineSize.value.w) inlineSize.value = { w: 0, h: 0 }
    return
  }
  const canvas = canvasRef.value
  const st = gameState.value
  if (!canvas || !st) return
  const bezel = canvas.parentElement
  if (!bezel) return
  const bs = globalThis.getComputedStyle(bezel)
  const availW = Math.max(1, bezel.clientWidth - (parseFloat(bs.paddingLeft) || 0) - (parseFloat(bs.paddingRight) || 0))
  const logicalW = Math.max(1, (st.width || 21) * TILE)
  const logicalH = Math.max(1, (st.height || 15) * TILE)
  const naturalH = availW * logicalH / logicalW
  // Use the canvas top while it is on screen; once the page scrolls past it,
  // allow most of the viewport height.
  const top = canvas.getBoundingClientRect().top
  const vh = globalThis.window.innerHeight
  let availH
  if (top >= 0 && top < vh - 200) availH = vh - top - 20
  else availH = vh - 24
  availH = Math.max(180, availH)
  let w = 0
  let h = 0
  if (cameraActive()) {
    w = Math.floor(availW)
    h = Math.floor(Math.min(availW * 1.2, Math.max(260, vh * 0.62)))
  } else if (naturalH > availH) {
    h = Math.floor(availH)
    w = Math.floor(availH * logicalW / logicalH)
  }
  if (w !== inlineSize.value.w || h !== inlineSize.value.h) {
    inlineSize.value = { w, h }
    if (cameraActive()) nextTick(() => renderCanvas())
  }
}

let inlineFitQueued = false
function scheduleInlineFit() {
  if (inlineFitQueued) return
  inlineFitQueued = true
  const run = () => {
    inlineFitQueued = false
    fitInlineCanvas()
  }
  if (globalThis.requestAnimationFrame) globalThis.requestAnimationFrame(run)
  else globalThis.setTimeout(run, 16)
}

function setPageScrollLock(lock) {
  const doc = globalThis.document
  const win = globalThis.window
  if (!doc) return
  if (lock) {
    savedScrollY = win ? win.scrollY || 0 : 0
  }
  for (const el of [doc.documentElement, doc.body]) {
    if (el) {
      el.style.overflow = lock ? 'hidden' : ''
      el.style.overscrollBehavior = lock ? 'none' : ''
    }
  }
  const app = doc.getElementById('app')
  if (app) app.style.display = lock ? 'none' : ''
  if (lock) {
    if (win) win.scrollTo(0, 0)
  } else if (win && savedScrollY > 0) {
    globalThis.requestAnimationFrame?.(() => win.scrollTo(0, savedScrollY))
  }
}

function toggleAudioMute() {
  chiptune.setMuted(!chiptune.getState().muted)
}

function toggleSFXMute() {
  chiptune.toggleSFXMute()
}

function spawnParticles(tx, ty, color, count = 10) {
  const cx = tx * TILE + TILE / 2
  const cy = ty * TILE + TILE / 2
  for (let i = 0; i < count; i++) {
    const ang = (Math.PI * 2 * i) / count + Math.random() * 0.45
    const spd = 0.9 + Math.random() * 2.2
    const maxLife = 12 + Math.floor(Math.random() * 10)
    particles.push({
      x: cx,
      y: cy,
      vx: Math.cos(ang) * spd,
      vy: Math.sin(ang) * spd - 0.6,
      size: Math.random() > 0.45 ? 3 : 2,
      life: maxLife,
      maxLife,
      color,
    })
  }
  if (particles.length > 96) particles.splice(0, particles.length - 96)
}

function itemIcon(item) {
  switch (item?.sub_kind) {
    case 'frost_bolt': return '❄️'
    case 'blink': return '✨'
    case 'shield': return '🛡️'
    case 'bomb': return '💣'
    case 'torch_oil': return '🔥'
    default: return '🧪'
  }
}

function statusMeta(s) {
  switch (s?.kind) {
    case 'burn': return { icon: '🔥', label: 'Burn', cls: 'st-burn' }
    case 'chill': return { icon: '❄️', label: 'Chill', cls: 'st-chill' }
    case 'poison': return { icon: '☠️', label: 'Poison', cls: 'st-poison' }
    case 'shield': return { icon: '🛡️', label: 'Shield', cls: 'st-shield' }
    case 'sugar_rush': return { icon: '⚡', label: 'Rush', cls: 'st-rush' }
    case 'torch_oil': return { icon: '🔦', label: 'Bright', cls: 'st-torch' }
    default: return { icon: '✦', label: s?.kind || '', cls: '' }
  }
}

const gameState = computed(() => props.session?.state || null)
const player = computed(() => gameState.value?.player || null)
const cryptDifficultyId = computed(() => {
  if (gameState.value?.hardcore || props.session?.hardcore) return 'burnt_batch'
  return gameState.value?.difficulty || 'standard'
})
const cryptDifficultyLabel = computed(() => {
  const labels = { casual: 'CASUAL · 0.75x', standard: 'STANDARD · 1x', nightmare: 'NIGHTMARE · 1.5x', burnt_batch: 'BURNT BATCH · 2x' }
  return labels[cryptDifficultyId.value] || 'STANDARD · 1x'
})
const attributed = computed(() => props.session?.attributed_cakes || [])
const recentLog = computed(() => (props.session?.log || []).slice(-8).reverse())
const onStairs = computed(() => {
  const st = gameState.value
  return Boolean(st && st.player && st.player.x === st.stairs_x && st.player.y === st.stairs_y)
})

const nearMerchant = computed(() => {
  const st = gameState.value
  if (!st || !st.player || (!st.merchant_x && !st.merchant_y)) return false
  return Math.abs(st.player.x - st.merchant_x) + Math.abs(st.player.y - st.merchant_y) <= 2
})

const nearShrine = computed(() => {
  const st = gameState.value
  if (!st || !st.player || !Array.isArray(st.grid)) return false
  const px = st.player.x
  const py = st.player.y
  for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const nx = px + dx
    const ny = py + dy
    if (ny >= 0 && ny < st.grid.length && nx >= 0 && nx < st.grid[ny].length && st.grid[ny][nx] === 'S') {
      return true
    }
  }
  return false
})

const hpPct = computed(() => {
  const p = player.value
  if (!p) return 100
  return Math.max(0, Math.min(100, (p.hp / Math.max(1, p.max_hp || 1)) * 100))
})

const xpPct = computed(() => {
  const p = player.value
  if (!p) return 0
  return Math.max(0, Math.min(100, ((p.xp || 0) / Math.max(1, p.next_xp || 1)) * 100))
})

const isLowHp = computed(() => props.session?.status === 'active' && hpPct.value > 0 && hpPct.value < 30)

const activeBiome = computed(() => {
  const st = gameState.value
  if (st?.hardcore || props.session?.hardcore) return 'burnt_batch'
  return st?.biome || 'sugarstone'
})

const biomeDisplayLabel = computed(() => {
  const theme = gameState.value?.floor_theme
  if (theme) return theme.replace(/^Floor\s+\d+\s*[·:-]?\s*/i, '').trim() || 'Sugar Crypt'
  const labels = {
    sugarstone: 'Shallow Bakery',
    caramel: 'Caramel Catacombs',
    sourdough: 'Sourdough Vaults',
    oven_core: 'Deep Oven Core',
    astral_meringue: 'Abyssal Pastry Vault',
    burnt_batch: 'Scorched Permadeath',
  }
  return labels[activeBiome.value] || 'Sugar Crypt'
})

const gearOpen = ref(false)
const beltItemCount = computed(() => (player.value?.inventory || []).slice(0, 5).length)
function useBeltFromSheet(idx) {
  sendAction({ type: 'use_item', item: String(idx + 1) })
}

const beltSlots = computed(() => {
  const inv = player.value?.inventory || []
  return Array.from({ length: 5 }, (_, idx) => inv[idx] || null)
})

const healCount = computed(() => {
  const inv = player.value?.inventory || []
  return inv.filter((item) => isHealItem(item)).length
})

const burstCooldown = computed(() => Number(player.value?.burst_cooldown || 0))
const burstReady = computed(() => burstCooldown.value <= 0 && props.session?.status === 'active')
const burstFillPct = computed(() => {
  if (burstCooldown.value <= 0) return 100
  return Math.max(10, Math.min(92, Math.round(((6 - Math.min(6, burstCooldown.value)) / 6) * 100)))
})

const interactActive = computed(() => interactHint.value !== 'Search')

function gearTooltip(gear, fallbackName) {
  if (!gear) return fallbackName
  const parts = [
    '[' + (gear.rarity || 'common').toUpperCase() + '] ' + (gear.name || fallbackName),
  ]
  if (gear.atk) parts.push('ATK +' + gear.atk)
  if (gear.def) parts.push('DEF +' + gear.def)
  if (gear.affix) parts.push('Affix: ' + gear.affix)
  return parts.join(' · ')
}

function logLineClass(line) {
  const s = String(line || '')
  if (/crit|victory|ascend|golden cake|boss|level up|lvl/i.test(s)) return 'log-gold'
  if (/damage|hits you|burn|poison|spike|vent|hurt|slain|permadeath|gamble/i.test(s)) return 'log-crimson'
  if (/secret|vault|puzzle|shrine|revealed|unlock|key/i.test(s)) return 'log-cyan'
  if (/equipped|found|loot|chest|bought|merchant|tonic|scroll|crumb/i.test(s)) return 'log-loot'
  if (/lore|tablet|chronicle|note/i.test(s)) return 'log-lore'
  return ''
}

function triggerFloorBanner(floor, theme) {
  if (!floor) return
  if (floorBannerTimer) globalThis.clearTimeout(floorBannerTimer)
  floorBanner.value = {
    floor,
    theme: (theme || biomeDisplayLabel.value || 'Sugar Crypt').replace(/^Floor\s+\d+\s*[·:-]?\s*/i, '').trim() || 'Sugar Crypt',
  }
  floorBannerTimer = globalThis.setTimeout(() => {
    floorBanner.value = null
  }, 1550)
}

const TILE = 32

function drawSpriteGrid(ctx, grid, palette, ox, oy, size) {
  if (!Array.isArray(grid) || grid.length === 0) return
  const rows = grid.length
  const cols = grid[0].length || 1
  const px = size / Math.max(rows, cols)
  for (let r = 0; r < rows; r++) {
    const line = grid[r]
    for (let c = 0; c < line.length; c++) {
      const ch = line[c]
      if (ch === '.' || ch === ' ') continue
      ctx.fillStyle = palette[ch] || '#ffffff'
      ctx.fillRect(Math.floor(ox + c * px), Math.floor(oy + r * px), Math.ceil(px), Math.ceil(px))
    }
  }
}

const ENEMY_SPRITES = {
  macaron: {
    palette: { P: '#ff6ba9', W: '#fff5e8', E: '#1e1024', Y: '#ffd24d' },
    grid: [
      '..PPPPPP..',
      '.PPPPPPPP.',
      '.PPEPPPEP.',
      '.PPPPPPPP.',
      'WWWWWWWWWW',
      '.YYYYYYYY.',
      '.PPPPPPPP.',
      '..PP..PP..',
    ],
  },
  golem: {
    palette: { F: '#fbcfe8', S: '#f472b6', E: '#1e1024', G: '#a855f7' },
    grid: [
      '..FFFFFF..',
      '.FFGFFGFF.',
      'FFFEFFFEFF',
      'FFFFFFFFFF',
      'SSFFFFFFSS',
      'SS.FFFF.SS',
      '..FF..FF..',
      '.SS....SS.',
    ],
  },
  fruitcake: {
    palette: { B: '#92400e', R: '#ef4444', G: '#22c55e', Y: '#facc15', E: '#1e1024' },
    grid: [
      '.BBBBBBBB.',
      'BBRBGBYBBB',
      'BBEBBBBEBB',
      'BBYBBBBBBB',
      'BBBBBBRBGB',
      'BBBBBBBBBB',
      '.BB....BB.',
      '.BB....BB.',
    ],
  },
  croissant: {
    palette: { C: '#f59e0b', D: '#b45309', E: '#1e1024', B: '#111827' },
    grid: [
      '...BBBB...',
      '..BBBBBB..',
      '.CCCCCCCC.',
      'CCCECCCECC',
      'CDCCCCCCDC',
      '.CCCCCCCC.',
      '..DD..DD..',
      '..........',
    ],
  },
  mimic: {
    palette: { W: '#92400e', G: '#ffd24d', R: '#f43f5e', T: '#ffffff' },
    grid: [
      '.WWWWWWWW.',
      'WGGGGGGGGW',
      'WTWTTWTTWW',
      'WRRRRRRRRW',
      'WGGGGGGGGW',
      'WWWWWWWWWW',
      '.WW....WW.',
      '..........',
    ],
  },
  sweet: {
    palette: { A: '#ff6ba9', B: '#fff3d6', C: '#2a1b2e', D: '#ffd24d' },
    grid: [
      '..AAAAAA..',
      '.AAAAAAAA.',
      '.AACAAAAC.',
      '.AAAAAAAA.',
      'BBBBBBBBBB',
      '.DDDDDDDD.',
      '.AAAAAAAA.',
      '..AA..AA..',
    ],
  },
  imp: {
    palette: { R: '#e11d48', H: '#ffd24d', E: '#fef08a', D: '#450a0a' },
    grid: [
      'H........H',
      'HR..RR..RH',
      '.RRRRRRRR.',
      '.RERRRRER.',
      '.RRRRRRRR.',
      '..RRDDRR..',
      '.RR.RR.RR.',
      '..R....R..',
    ],
  },
  gargoyle: {
    palette: { S: '#64748b', L: '#94a3b8', E: '#38bdf8', D: '#1e293b' },
    grid: [
      'S..SSSS..S',
      'SS.LLLL.SS',
      'SSLESSLESS',
      'SSLLLLLLSS',
      '.SSDDDDSS.',
      '..SSSSSS..',
      '..SS..SS..',
      '.DD....DD.',
    ],
  },
  succubus: {
    palette: { P: '#c026d3', H: '#fde047', E: '#f43f5e', D: '#4a044e' },
    grid: [
      'H..PPPP..H',
      '.PPPPPPPP.',
      '.PPEPPPEP.',
      '..PPPPPP..',
      'DDPPPPPPDD',
      '.DDPPPPDD.',
      '..PP..PP..',
      '..DD..DD..',
    ],
  },
  balrog: {
    palette: { F: '#f97316', R: '#dc2626', Y: '#fde047', D: '#450a0a' },
    grid: [
      'Y..YYYY..Y',
      'YFRRRRRRFY',
      'FRRYRRYRRF',
      'FRRRRRRRRF',
      'FFDDDDDDFF',
      '.FRRRRRRF.',
      '.FF.RR.FF.',
      'DD......DD',
    ],
  },
  demon: {
    palette: { R: '#e11d48', H: '#ffd24d', E: '#fef08a', D: '#450a0a' },
    grid: [
      'H........H',
      'HR..RR..RH',
      '.RRRRRRRR.',
      '.RERRRRER.',
      '.RRRRRRRR.',
      '..RRDDRR..',
      '.RR.RR.RR.',
      '..R....R..',
    ],
  },
  boss: {
    palette: { R: '#9333ea', F: '#ff4d8d', H: '#ffd24d', E: '#38bdf8' },
    grid: [
      'H..HHHH..H',
      'HRRRRRRRRH',
      'RRFERRRFER',
      'RRRRRRRRRR',
      'RFFFFFFFFR',
      '.RRRRRRRR.',
      '.RR.RR.RR.',
      'RR......RR',
    ],
  },
}

const WALL_BIOME_PALETTES = {
  sugarstone: { mortar: '#23162d', brick: '#442d56', brickAlt: '#4d3361', bevel: '#72508c', lip: '#160d1d' },
  caramel: { mortar: '#2b180e', brick: '#5c331b', brickAlt: '#683b20', bevel: '#9a5b32', lip: '#1b0f08' },
  sourdough: { mortar: '#251e12', brick: '#504228', brickAlt: '#5c4c2f', bevel: '#897349', lip: '#17120a' },
  oven_core: { mortar: '#2b0e12', brick: '#5e1f26', brickAlt: '#6c242c', bevel: '#9f3b44', lip: '#180709' },
  astral_meringue: { mortar: '#12172f', brick: '#283463', brickAlt: '#303e73', bevel: '#536ab0', lip: '#0b0e1f' },
  burnt_batch: { mortar: '#2e080d', brick: '#64151e', brickAlt: '#741923', bevel: '#b32d3b', lip: '#180407' },
}

function drawBrickWall(ctx, px, py, x, y, phase, hasFloorBelow, biome = 'sugarstone') {
  const pal = WALL_BIOME_PALETTES[biome] || WALL_BIOME_PALETTES.sugarstone
  const altBrick = (x + y) % 2 === 0
  ctx.fillStyle = pal.mortar
  ctx.fillRect(px, py, TILE, TILE)
  ctx.fillStyle = altBrick ? pal.brick : pal.brickAlt
  ctx.fillRect(px + 1, py + 1, 14, 12)
  ctx.fillRect(px + 17, py + 1, 14, 12)
  ctx.fillStyle = altBrick ? pal.brickAlt : pal.brick
  ctx.fillRect(px + 1, py + 15, 8, 12)
  ctx.fillRect(px + 11, py + 15, 14, 12)
  ctx.fillRect(px + 27, py + 15, 4, 12)
  ctx.fillStyle = pal.bevel
  ctx.fillRect(px + 1, py + 1, 14, 2)
  ctx.fillRect(px + 17, py + 1, 14, 2)
  ctx.fillStyle = 'rgba(255, 240, 220, 0.14)'
  ctx.fillRect(px + 1, py + 15, 8, 1)
  ctx.fillRect(px + 11, py + 15, 14, 1)
  ctx.fillStyle = pal.lip
  ctx.fillRect(px, py + TILE - 4, TILE, 4)

  if ((x * 7 + y * 13) % 11 === 0) {
    ctx.fillStyle = pal.lip
    ctx.fillRect(px + 9, py + 5, 2, 5)
    ctx.fillRect(px + 11, py + 9, 3, 2)
  }

  if (hasFloorBelow && (x + y * 3) % 6 === 0) {
    const wave = Math.sin(phase * 5.2 + x * 1.7 + y)
    const flameH = wave > 0.2 ? 8 : 6
    ctx.fillStyle = '#451a03'
    ctx.fillRect(px + 13, py + 14, 6, 3)
    ctx.fillStyle = '#78350f'
    ctx.fillRect(px + 14, py + 15, 4, 10)
    ctx.fillStyle = wave > 0 ? 'rgba(251, 146, 60, 0.24)' : 'rgba(249, 115, 22, 0.16)'
    ctx.fillRect(px + 5, py + 3, 22, 24)
    ctx.fillStyle = '#f97316'
    ctx.fillRect(px + 12, py + 15 - flameH, 8, flameH)
    ctx.fillStyle = wave > 0 ? '#fef08a' : '#facc15'
    ctx.fillRect(px + 14, py + 16 - flameH, 4, Math.max(3, flameH - 3))
  }
}

// Portrait touch camera: instead of letterboxing the whole floor (wide map in a
// tall phone viewport), render the floor to an offscreen canvas and blit a
// zoomed viewport that fills the play area and follows the player.
let worldCanvas = null
const cameraView = { active: false, camX: 0, camY: 0, scale: 1 }

const inlineMenuOpen = ref(false)
function cameraActive() {
  return Boolean(isTouch.value)
}

function presentCameraView(screen, world, st) {
  const dpr = Math.min(3, globalThis.window?.devicePixelRatio || 1)
  const cssW = Math.max(1, screen.clientWidth)
  const cssH = Math.max(1, screen.clientHeight)
  const bw = Math.max(1, Math.round(cssW * dpr))
  const bh = Math.max(1, Math.round(cssH * dpr))
  if (screen.width !== bw || screen.height !== bh) {
    screen.width = bw
    screen.height = bh
  }
  const sctx = screen.getContext('2d')
  if (!sctx) return
  sctx.setTransform(1, 0, 0, 1, 0, 0)
  sctx.imageSmoothingEnabled = false
  sctx.fillStyle = '#09060e'
  sctx.fillRect(0, 0, bw, bh)

  const worldW = st.width * TILE
  const worldH = st.height * TILE
  // Aim for ~44 CSS px tiles, showing at least ~7 tiles across, with an
  // integer device-pixel scale so pixel art stays crisp.
  let tileCss = Math.min(46, cssW / 7)
  tileCss = Math.max(26, tileCss)
  let scale = Math.max(1, Math.round((tileCss * dpr) / TILE))
  // Fill the viewport: if the floor would be shorter than the view, zoom in
  // until it covers the height (and the width, if it is also narrower).
  if (worldH * scale < bh) scale = bh / worldH
  if (worldW * scale < bw) scale = Math.max(scale, bw / worldW)
  // Tall portrait views: show 7.5 tiles across so more of the dungeon is
  // visible while individual tiles remain large enough to tap.
  if (cssH > cssW * 1.15) {
    scale = bw / (7.5 * TILE)
  }
  // Wide landscape: zoom so the lit room fills the width instead of leaving a
  // fog gutter on the side. Camera still follows the player.
  if (cssW > cssH * 1.15) {
    const wantScale = (bw / 10.5) / TILE
    const maxScale = (78 * dpr) / TILE
    scale = Math.max(scale, Math.min(wantScale, maxScale))
  }
  // Never zoom out so far that the whole floor is smaller than the viewport
  // on both axes while leaving bands; fill the height when the floor allows.
  const viewWorldW = bw / scale
  const viewWorldH = bh / scale
  const px = (st.player?.x || 0) * TILE + TILE / 2
  const py = (st.player?.y || 0) * TILE + TILE / 2
  let camX = px - viewWorldW / 2
  let camY = py - viewWorldH / 2
  camX = worldW <= viewWorldW ? (worldW - viewWorldW) / 2 : Math.max(0, Math.min(worldW - viewWorldW, camX))
  camY = worldH <= viewWorldH ? (worldH - viewWorldH) / 2 : Math.max(0, Math.min(worldH - viewWorldH, camY))

  const srcX = Math.max(0, camX)
  const srcY = Math.max(0, camY)
  const srcW = Math.min(worldW, camX + viewWorldW) - srcX
  const srcH = Math.min(worldH, camY + viewWorldH) - srcY
  if (srcW > 0 && srcH > 0) {
    sctx.drawImage(
      world,
      srcX, srcY, srcW, srcH,
      Math.round((srcX - camX) * scale), Math.round((srcY - camY) * scale),
      Math.round(srcW * scale), Math.round(srcH * scale),
    )
  }
  cameraView.active = true
  cameraView.camX = camX
  cameraView.camY = camY
  cameraView.scale = scale
}

function renderCanvas() {
  const screen = canvasRef.value
  const st = gameState.value
  if (!screen || !st || !Array.isArray(st.grid)) return
  const useCamera = cameraActive()
  let canvas = screen
  if (useCamera) {
    if (!worldCanvas) worldCanvas = globalThis.document.createElement('canvas')
    canvas = worldCanvas
  } else {
    cameraView.active = false
  }
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.imageSmoothingEnabled = false

  const w = st.width * TILE
  const h = st.height * TILE
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w
    canvas.height = h
  }

  ctx.save()
  if (shakeFrames.value > 0) {
    const mag = Math.min(5, Math.ceil(shakeFrames.value * 0.7))
    const sx = (shakeFrames.value % 2 === 0 ? 1 : -1) * mag
    const sy = (shakeFrames.value % 3 === 0 ? 1 : -1) * Math.max(1, Math.floor(mag * 0.5))
    ctx.translate(sx, sy)
  }

  ctx.fillStyle = '#09060e'
  ctx.fillRect(0, 0, w, h)

  const tick = animTick.value
  const phase = animClock
  const biomeKey = st.hardcore || st.biome === 'burnt_batch' ? 'burnt_batch' : (st.biome || 'sugarstone')
  const isWallTile = (gx, gy) => {
    if (gy < 0 || gy >= st.grid.length || gx < 0 || gx >= st.grid[gy].length) return false
    const c = st.grid[gy][gx]
    return c === '#' || c === 'X'
  }

  const biomeColors = {
    sugarstone: ['#201529', '#25192f', '#2b1d36', '#30213d'],
    caramel: ['#281a11', '#301f14', '#3a2517', '#422b1b'],
    sourdough: ['#241f14', '#2c2618', '#352e1d', '#3d3522'],
    oven_core: ['#2c1115', '#351419', '#41181e', '#4b1c22'],
    astral_meringue: ['#131830', '#181f3d', '#1e274a', '#242f57'],
    burnt_batch: ['#2b0b0e', '#380e13', '#471217', '#54161c'],
  }
  const floorPal = biomeColors[biomeKey] || biomeColors.sugarstone

  for (let y = 0; y < st.grid.length; y++) {
    const row = st.grid[y]
    for (let x = 0; x < row.length; x++) {
      const ch = row[x]
      const px = x * TILE
      const py = y * TILE
      if (ch === ' ') {
        ctx.fillStyle = '#06040c'
        ctx.fillRect(px, py, TILE, TILE)
        continue
      }
      if (ch === '#' || ch === 'X') {
        const below = y + 1 < st.grid.length && !isWallTile(x, y + 1)
        drawBrickWall(ctx, px, py, x, y, phase, below, biomeKey)
        if (ch === 'X') {
          const revealed = (st.revealed_secrets || []).some((p) => p.x === x && p.y === y)
          const adj = st.player && Math.abs(st.player.x - x) + Math.abs(st.player.y - y) <= 1
          if (revealed || adj) {
            ctx.strokeStyle = Math.sin(phase * 6) > 0 ? '#fef08a' : '#fb923c'
            ctx.lineWidth = 2
            ctx.beginPath()
            ctx.moveTo(px + 9, py + 5)
            ctx.lineTo(px + 16, py + 15)
            ctx.lineTo(px + 12, py + 25)
            ctx.stroke()
          }
        }
      } else {
        const alt = (x + y) % 2 === 0
        ctx.fillStyle = alt ? floorPal[0] : floorPal[1]
        ctx.fillRect(px, py, TILE, TILE)
        ctx.fillStyle = alt ? floorPal[2] : floorPal[3]
        ctx.fillRect(px + 2, py + 2, TILE - 4, TILE - 4)
        const hsh = (x * 17 + y * 31) % 19
        if (hsh === 0 || hsh === 7) {
          ctx.fillStyle = 'rgba(10, 6, 16, 0.45)'
          ctx.fillRect(px + 6 + (hsh % 5), py + 14, 5, 2)
        } else if (hsh === 3 || hsh === 13) {
          ctx.fillStyle = 'rgba(255, 240, 220, 0.06)'
          ctx.fillRect(px + 9 + (hsh % 9), py + 8 + (hsh % 7), 2, 2)
        }

        // 3D architectural drop-shadow cast by any wall tile directly above
        if (y > 0 && isWallTile(x, y - 1)) {
          ctx.fillStyle = 'rgba(6, 3, 12, 0.46)'
          ctx.fillRect(px, py, TILE, 5)
          ctx.fillStyle = 'rgba(6, 3, 12, 0.2)'
          ctx.fillRect(px, py + 5, TILE, 3)
        }

        if (ch === '>') {
          ctx.fillStyle = '#070b14'
          ctx.fillRect(px + 3, py + 3, TILE - 6, TILE - 6)
          ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)'
          ctx.lineWidth = 1
          ctx.strokeRect(px + 3.5, py + 3.5, TILE - 7, TILE - 7)
          ctx.fillStyle = '#0284c7'
          ctx.fillRect(px + 6, py + 7, TILE - 12, 4)
          ctx.fillStyle = '#38bdf8'
          ctx.fillRect(px + 9, py + 13, TILE - 15, 4)
          ctx.fillStyle = '#7dd3fc'
          ctx.fillRect(px + 12, py + 19, TILE - 18, 4)
          ctx.fillStyle = '#e0f2fe'
          ctx.fillRect(px + 6, py + 7, TILE - 12, 1)
        } else if (ch === 'C') {
          ctx.fillStyle = 'rgba(0, 0, 0, 0.35)'
          ctx.fillRect(px + 6, py + TILE - 6, TILE - 12, 3)
          ctx.fillStyle = '#78350f'
          ctx.fillRect(px + 5, py + 9, TILE - 10, TILE - 14)
          ctx.fillStyle = '#b45309'
          ctx.fillRect(px + 6, py + 10, TILE - 12, 6)
          const glint = Math.sin(phase * 3.8 + x + y) > 0.55
          ctx.fillStyle = glint ? '#fef08a' : '#f59e0b'
          ctx.fillRect(px + 5, py + 15, TILE - 10, 2)
          ctx.fillRect(px + 13, py + 13, 6, 6)
          if (glint) {
            ctx.fillStyle = '#ffffff'
            ctx.fillRect(px + 8, py + 11, 2, 2)
          }
        } else if (ch === 'S') {
          const pulse = 0.16 + 0.1 * Math.sin(phase * 3.4 + x)
          ctx.fillStyle = 'rgba(74, 222, 128, ' + pulse.toFixed(2) + ')'
          ctx.fillRect(px + 2, py + 2, TILE - 4, TILE - 4)
          ctx.fillStyle = '#15803d'
          ctx.fillRect(px + 10, py + 8, 12, 16)
          ctx.fillStyle = '#22c55e'
          ctx.fillRect(px + 11, py + 9, 10, 14)
          ctx.fillRect(px + 7, py + 21, 18, 5)
          ctx.fillStyle = '#fef08a'
          const sy = 3 + Math.round(Math.sin(phase * 4.5 + y) * 1.5)
          ctx.fillRect(px + 14, py + sy, 4, 4)
          ctx.fillRect(px + 8, py + sy + 4, 2, 2)
          ctx.fillRect(px + 22, py + sy + 3, 2, 2)
        } else if (ch === '?') {
          ctx.fillStyle = 'rgba(56, 189, 248, 0.24)'
          ctx.fillRect(px + 2, py + 2, TILE - 4, TILE - 4)
          ctx.fillStyle = '#0c4a6e'
          ctx.fillRect(px + 6, py + 6, TILE - 12, TILE - 12)
          ctx.fillStyle = Math.sin(phase * 4) > 0 ? '#38bdf8' : '#fef08a'
          ctx.font = 'bold 16px ui-monospace, monospace'
          ctx.textAlign = 'center'
          ctx.fillText('?', px + TILE / 2, py + 22)
        } else if (ch === 'L') {
          ctx.fillStyle = 'rgba(192, 132, 252, 0.22)'
          ctx.fillRect(px + 3, py + 3, TILE - 6, TILE - 6)
          ctx.fillStyle = '#581c87'
          ctx.fillRect(px + 8, py + 6, 16, 20)
          ctx.fillStyle = Math.sin(phase * 3.2) > 0 ? '#f3e8ff' : '#c084fc'
          ctx.fillRect(px + 11, py + 9, 10, 2)
          ctx.fillRect(px + 11, py + 13, 10, 2)
          ctx.fillRect(px + 11, py + 17, 7, 2)
        } else if (ch === 'F') {
          ctx.fillStyle = 'rgba(251, 146, 60, 0.24)'
          ctx.fillRect(px + 3, py + 3, TILE - 6, TILE - 6)
          ctx.fillStyle = '#475569'
          ctx.fillRect(px + 7, py + 14, 18, 6)
          ctx.fillRect(px + 11, py + 20, 10, 6)
          ctx.fillStyle = Math.sin(phase * 5) > 0 ? '#fb923c' : '#fde047'
          ctx.fillRect(px + 12, py + 8, 8, 5)
          const moteY = (Math.floor(phase * 8 + x * 3) % 8)
          ctx.fillStyle = '#fef08a'
          ctx.fillRect(px + 15, py + 9 - moteY, 2, 2)
        } else if (ch === 'V') {
          const glow = 0.55 + 0.45 * Math.sin(phase * 5 + x * 2 + y)
          ctx.fillStyle = '#1e293b'
          ctx.fillRect(px + 4, py + 4, TILE - 8, TILE - 8)
          ctx.fillStyle = glow > 0.6 ? '#f97316' : '#dc2626'
          ctx.fillRect(px + 7, py + 8, TILE - 14, 3)
          ctx.fillRect(px + 7, py + 14, TILE - 14, 3)
          ctx.fillRect(px + 7, py + 20, TILE - 14, 3)
          const ey1 = Math.floor((phase * 10 + x * 5) % 10)
          ctx.fillStyle = 'rgba(254, 240, 138, 0.85)'
          ctx.fillRect(px + 11, py + 14 - ey1, 2, 2)
          ctx.fillRect(px + 19, py + 18 - ((ey1 + 4) % 10), 2, 2)
        } else if (ch === '~') {
          ctx.fillStyle = 'rgba(244, 114, 182, 0.34)'
          ctx.fillRect(px + 3, py + 5, TILE - 6, TILE - 10)
          const shift = Math.round(Math.sin(phase * 3 + x + y) * 2)
          ctx.fillStyle = '#f9a8d4'
          ctx.fillRect(px + 7 + shift, py + 11, 10, 2)
          ctx.fillStyle = '#fce7f3'
          ctx.fillRect(px + 13 - shift, py + 18, 9, 2)
        } else if (ch === '^') {
          ctx.fillStyle = '#be185d'
          ctx.fillRect(px + 7, py + 18, 4, 7)
          ctx.fillRect(px + 14, py + 13, 4, 12)
          ctx.fillRect(px + 21, py + 18, 4, 7)
          ctx.fillStyle = '#f9a8d4'
          ctx.fillRect(px + 8, py + 18, 2, 2)
          ctx.fillRect(px + 15, py + 13, 2, 3)
          ctx.fillRect(px + 22, py + 18, 2, 2)
        } else if (ch === 'D') {
          ctx.fillStyle = '#78350f'
          ctx.fillRect(px + 3, py + 2, TILE - 6, TILE - 4)
          ctx.fillStyle = '#475569'
          ctx.fillRect(px + 3, py + 8, TILE - 6, 3)
          ctx.fillRect(px + 3, py + 21, TILE - 6, 3)
          ctx.fillStyle = Math.sin(phase * 4) > 0 ? '#fef08a' : '#facc15'
          ctx.fillRect(px + 13, py + 13, 6, 6)
          ctx.fillStyle = '#0f172a'
          ctx.fillRect(px + 15, py + 15, 2, 3)
        } else if (ch === 'K') {
          ctx.fillStyle = 'rgba(250, 204, 21, 0.22)'
          ctx.fillRect(px + 4, py + 4, TILE - 8, TILE - 8)
          ctx.fillStyle = Math.sin(phase * 4.5) > 0 ? '#fef08a' : '#facc15'
          ctx.fillRect(px + 8, py + 10, 8, 8)
          ctx.fillStyle = '#1e1b4b'
          ctx.fillRect(px + 10, py + 12, 4, 4)
          ctx.fillStyle = '#facc15'
          ctx.fillRect(px + 16, py + 13, 9, 3)
          ctx.fillRect(px + 20, py + 16, 2, 4)
          ctx.fillRect(px + 23, py + 16, 2, 3)
        } else if (ch === 'M') {
          const mGrad = ctx.createRadialGradient(px + 16, py + 16, 3, px + 16, py + 16, 24)
          mGrad.addColorStop(0, 'rgba(251, 191, 36, 0.32)')
          mGrad.addColorStop(1, 'rgba(251, 191, 36, 0)')
          ctx.fillStyle = mGrad
          ctx.fillRect(px - 8, py - 8, TILE + 16, TILE + 16)
          ctx.fillStyle = '#10b981'
          ctx.fillRect(px + 9, py + 7, 14, 10)
          ctx.fillStyle = '#fef08a'
          ctx.fillRect(px + 11, py + 10, 3, 3)
          ctx.fillRect(px + 18, py + 10, 3, 3)
          ctx.fillStyle = '#d97706'
          ctx.fillRect(px + 6, py + 17, 20, 9)
          ctx.fillStyle = '#fef3c7'
          ctx.fillRect(px + 10, py + 3, 12, 5)
        }
      }
    }
  }

  const isVis = (tx, ty) => {
    if (ty < 0 || ty >= st.grid.length || tx < 0 || tx >= st.grid[ty].length || st.grid[ty][tx] === ' ') return false
    if (Array.isArray(st.visible) && st.visible[ty] && tx >= 0 && tx < st.visible[ty].length) {
      return st.visible[ty][tx] === '1'
    }
    if (!st.player) return true
    return Math.abs(tx - st.player.x) + Math.abs(ty - st.player.y) <= (st.torch_radius || 5)
  }

  if (st.player) {
    const cx = st.player.x * TILE + TILE / 2
    const cy = st.player.y * TILE + TILE / 2
    const flicker = Math.sin(phase * 6.5) * 0.14 + Math.sin(phase * 11.3) * 0.06
    const rad = TILE * ((st.torch_radius || 5) + 0.8 + flicker)
    const grad = ctx.createRadialGradient(cx, cy, TILE * 0.35, cx, cy, rad)
    grad.addColorStop(0, 'rgba(255, 222, 130, 0.24)')
    grad.addColorStop(0.45, 'rgba(255, 146, 72, 0.1)')
    grad.addColorStop(0.8, 'rgba(180, 70, 50, 0.03)')
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, w, h)
  }

  for (const tg of st.telegraphs || []) {
    for (const t of tg.tiles || []) {
      const tx = t.x * TILE
      const ty = t.y * TILE
      const warnPulse = 0.2 + 0.18 * Math.abs(Math.sin(phase * 7))
      ctx.fillStyle = 'rgba(239, 68, 68, ' + warnPulse.toFixed(2) + ')'
      ctx.fillRect(tx + 2, ty + 2, TILE - 4, TILE - 4)
      ctx.strokeStyle = '#ef4444'
      ctx.lineWidth = 2
      ctx.strokeRect(tx + 2, ty + 2, TILE - 4, TILE - 4)
      ctx.fillStyle = '#fef08a'
      ctx.font = 'bold 13px ui-monospace, monospace'
      ctx.textAlign = 'center'
      ctx.fillText('!', tx + TILE / 2, ty + 20)
    }
  }
  ctx.textAlign = 'left'

  const heroBob = Math.round(Math.sin(phase * 4.2) * 1.1)

  for (const fn of st.floor_notes || []) {
    if (!isVis(fn.x, fn.y)) continue
    const nx = fn.x * TILE
    const ny = fn.y * TILE
    ctx.fillStyle = 'rgba(255, 210, 77, 0.2)'
    ctx.fillRect(nx + 2, ny + 2, TILE - 4, TILE - 4)
    ctx.fillStyle = '#fef08a'
    ctx.fillRect(nx + 6, ny + 5, TILE - 12, TILE - 10)
    ctx.fillStyle = '#78350f'
    ctx.font = 'bold 11px monospace'
    ctx.textAlign = 'center'
    ctx.fillText('N', nx + TILE / 2, ny + TILE - 7)
  }
  ctx.textAlign = 'left'

  const eliteColors = {
    caramelized: '#f59e0b',
    flambe: '#f97316',
    vampiric: '#e11d48',
    volatile: '#d946ef',
    swift: '#38bdf8',
  }
  for (const e of st.enemies || []) {
    if (!isVis(e.x, e.y)) continue
    const spec = ENEMY_SPRITES[e.sprite] || ENEMY_SPRITES[e.kind] || ENEMY_SPRITES.sweet
    const ebob = Math.round(Math.sin(phase * 4.4 + e.x * 1.3 + e.y) * 1.2)
    const ex = e.x * TILE + 2
    const ey = e.y * TILE + 2 + ebob

    ctx.fillStyle = 'rgba(0, 0, 0, 0.42)'
    ctx.beginPath()
    ctx.ellipse(e.x * TILE + TILE / 2, e.y * TILE + TILE - 4, 10, 4, 0, 0, Math.PI * 2)
    ctx.fill()

    if (e.is_boss) {
      const auraR = 14 + Math.sin(phase * 5) * 1.5
      ctx.strokeStyle = Math.sin(phase * 5) > 0 ? 'rgba(192, 132, 252, 0.85)' : 'rgba(255, 77, 141, 0.8)'
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.arc(e.x * TILE + TILE / 2, e.y * TILE + TILE / 2, auraR, 0, Math.PI * 2)
      ctx.stroke()
    } else if (e.elite_mod && eliteColors[e.elite_mod]) {
      ctx.strokeStyle = eliteColors[e.elite_mod]
      ctx.lineWidth = 1.5
      ctx.beginPath()
      ctx.arc(e.x * TILE + TILE / 2, e.y * TILE + TILE / 2, 13 + Math.sin(phase * 6) * 1, 0, Math.PI * 2)
      ctx.stroke()
    }

    drawSpriteGrid(ctx, spec.grid, spec.palette, ex, ey, TILE - 4)

    if (Array.isArray(e.statuses) && e.statuses.some((s) => s.kind === 'chill')) {
      ctx.strokeStyle = '#38bdf8'
      ctx.lineWidth = 2
      ctx.strokeRect(e.x * TILE + 2, e.y * TILE + 2, TILE - 4, TILE - 4)
    }

    if (e.is_elite || e.is_boss) {
      ctx.fillStyle = '#ffd24d'
      ctx.fillRect(e.x * TILE + 10, e.y * TILE - 1, 12, 3)
      ctx.fillRect(e.x * TILE + 10, e.y * TILE - 3, 2, 2)
      ctx.fillRect(e.x * TILE + 15, e.y * TILE - 4, 2, 3)
      ctx.fillRect(e.x * TILE + 20, e.y * TILE - 3, 2, 2)
    }

    const ratio = Math.max(0, e.hp / Math.max(1, e.max_hp))
    if (ratio < 1 || e.is_boss || e.is_elite) {
      ctx.fillStyle = '#07050b'
      ctx.fillRect(e.x * TILE + 2, e.y * TILE + TILE - 5, TILE - 4, 5)
      ctx.fillStyle = e.kind === 'sweet' ? '#ff6ba9' : e.kind === 'boss' ? '#c084fc' : '#f43f5e'
      ctx.fillRect(e.x * TILE + 3, e.y * TILE + TILE - 4, Math.max(1, Math.floor((TILE - 6) * ratio)), 3)
    }
  }

  if (st.player && props.session?.avatar) {
    const lungeScale = heroLunge.frames > 0 ? heroLunge.frames / 4 : 0
    const lx = Math.round(heroLunge.dx * 5 * lungeScale)
    const ly = Math.round(heroLunge.dy * 5 * lungeScale)
    const baseCx = st.player.x * TILE + TILE / 2
    const baseCy = st.player.y * TILE + TILE / 2

    ctx.fillStyle = 'rgba(0, 0, 0, 0.48)'
    ctx.beginPath()
    ctx.ellipse(baseCx + lx, st.player.y * TILE + TILE - 4 + ly, 10, 4, 0, 0, Math.PI * 2)
    ctx.fill()

    const hGrad = ctx.createRadialGradient(baseCx + lx, baseCy + ly, 3, baseCx + lx, baseCy + ly, 18)
    hGrad.addColorStop(0, hitFlashFrames.value > 0 ? 'rgba(255, 255, 255, 0.65)' : 'rgba(255, 214, 110, 0.2)')
    hGrad.addColorStop(1, 'rgba(0, 0, 0, 0)')
    ctx.fillStyle = hGrad
    ctx.fillRect(st.player.x * TILE - 6, st.player.y * TILE - 6, TILE + 12, TILE + 12)

    const px = st.player.x * TILE + 2 + lx
    const py = st.player.y * TILE + 2 + heroBob + ly
    drawSpriteGrid(ctx, props.session.avatar.grid, props.session.avatar.palette, px, py, TILE - 4)

    if (hitFlashFrames.value > 0) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.5)'
      ctx.fillRect(px, py, TILE - 4, TILE - 4)
    }

    if (slashFrames.value > 0) {
      const dirAngle = heroLunge.dir === 'w' ? Math.PI : heroLunge.dir === 'n' ? -Math.PI / 2 : heroLunge.dir === 's' ? Math.PI / 2 : 0
      ctx.strokeStyle = '#fef08a'
      ctx.lineWidth = 3
      ctx.beginPath()
      ctx.arc(baseCx + lx, baseCy + ly, TILE * 0.62, dirAngle - 0.9, dirAngle + 0.9)
      ctx.stroke()
    }
  }

  if (burstFrames.value > 0 && st.player) {
    const cx = st.player.x * TILE + TILE / 2
    const cy = st.player.y * TILE + TILE / 2
    const prog = (10 - burstFrames.value) / 10
    const radius = Math.max(8, prog * TILE * 2.6)
    ctx.strokeStyle = 'rgba(56, 189, 248, ' + (1 - prog * 0.7).toFixed(2) + ')'
    ctx.lineWidth = 4
    ctx.beginPath()
    ctx.arc(cx, cy, radius, 0, Math.PI * 2)
    ctx.stroke()
    ctx.strokeStyle = 'rgba(255, 210, 77, ' + (0.9 - prog * 0.75).toFixed(2) + ')'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.arc(cx, cy, Math.max(4, radius - 8), 0, Math.PI * 2)
    ctx.stroke()
  }

  if (st.player && Array.isArray(st.player.statuses) && st.player.statuses.some((s) => s.kind === 'shield')) {
    ctx.strokeStyle = Math.sin(phase * 6) > 0 ? '#38bdf8' : '#bae6fd'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.arc(st.player.x * TILE + TILE / 2, st.player.y * TILE + TILE / 2, TILE * 0.48, 0, Math.PI * 2)
    ctx.stroke()
  }

  if (st.player && Array.isArray(st.explored)) {
    for (let y = 0; y < st.height; y++) {
      const expRow = st.explored[y] || ''
      for (let x = 0; x < st.width; x++) {
        const masked = (st.grid[y] || '')[x] === ' '
        if (!masked && isVis(x, y)) continue
        ctx.fillStyle = !masked && expRow[x] === '1' ? 'rgba(9, 7, 20, 0.6)' : 'rgba(6, 4, 12, 0.985)'
        ctx.fillRect(x * TILE, y * TILE, TILE, TILE)
      }
    }
  }

  const vig = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.34, w / 2, h / 2, Math.max(w, h) * 0.72)
  vig.addColorStop(0, 'rgba(0,0,0,0)')
  vig.addColorStop(1, 'rgba(6,3,11,0.48)')
  ctx.fillStyle = vig
  ctx.fillRect(0, 0, w, h)

  for (let i = particles.length - 1; i >= 0; i--) {
    const pt = particles[i]
    const alpha = Math.max(0.15, pt.life / (pt.maxLife || 12))
    ctx.globalAlpha = alpha
    ctx.fillStyle = pt.color
    ctx.fillRect(Math.round(pt.x), Math.round(pt.y), pt.size || 3, pt.size || 3)
  }
  ctx.globalAlpha = 1

  ctx.font = 'bold 12px ui-monospace, monospace'
  ctx.textAlign = 'center'
  for (const fp of floatPopups) {
    const prog = 1 - fp.life / fp.maxLife
    const alpha = prog < 0.7 ? 1 : Math.max(0, (1 - prog) / 0.3)
    const fy = Math.round(fp.y - prog * 16)
    ctx.globalAlpha = alpha
    ctx.fillStyle = '#05030a'
    ctx.fillText(fp.text, fp.x + 1, fy + 1)
    ctx.fillText(fp.text, fp.x - 1, fy)
    ctx.fillStyle = fp.color || '#ffd24d'
    ctx.fillText(fp.text, fp.x, fy)
  }
  ctx.globalAlpha = 1
  ctx.textAlign = 'left'

  if (showMinimap.value && Array.isArray(st.grid) && st.width > 0 && st.height > 0) {
    const cell = 4
    const pad = 8
    const mw = st.width * cell
    const mh = st.height * cell
    const headerH = 12
    const legendH = 11
    const boxW = mw + 10
    const boxH = mh + headerH + legendH + 8
    // Keep the minimap off the player: prefer the top-right corner, then
    // top-left, bottom-right and bottom-left, picking the first corner whose
    // box does not cover the player's tile (with a one-tile margin).
    let bx = w - boxW - pad
    let by = pad
    if (st.player) {
      const m = TILE
      const px0 = st.player.x * TILE - m
      const py0 = st.player.y * TILE - m
      const px1 = (st.player.x + 1) * TILE + m
      const py1 = (st.player.y + 1) * TILE + m
      const corners = [
        [w - boxW - pad, pad],
        [pad, pad],
        [w - boxW - pad, h - boxH - pad],
        [pad, h - boxH - pad],
      ]
      const clear = ([x, y]) => px1 < x || px0 > x + boxW || py1 < y || py0 > y + boxH
      const spot = corners.find(clear)
      if (spot) {
        bx = spot[0]
        by = spot[1]
      }
    }
    const mx0 = bx + 5
    const my0 = by + headerH + 3

    ctx.fillStyle = 'rgba(8, 6, 16, 0.84)'
    ctx.fillRect(bx, by, boxW, boxH)
    ctx.strokeStyle = 'rgba(217, 175, 98, 0.5)'
    ctx.lineWidth = 1
    ctx.strokeRect(bx + 0.5, by + 0.5, boxW - 1, boxH - 1)
    ctx.fillStyle = 'rgba(217, 175, 98, 0.14)'
    ctx.fillRect(bx + 1, by + 1, boxW - 2, headerH)
    ctx.fillStyle = '#e7cfa0'
    ctx.font = 'bold 8px ui-monospace, monospace'
    ctx.textAlign = 'left'
    ctx.fillText('MAP · F' + (st.floor || 1), bx + 5, by + 9)
    ctx.textAlign = 'right'
    ctx.fillStyle = 'rgba(231, 207, 160, 0.65)'
    ctx.fillText('TAB', bx + boxW - 5, by + 9)
    ctx.textAlign = 'left'

    for (let y = 0; y < st.height; y++) {
      const expRow = (st.explored && st.explored[y]) || ''
      const row = st.grid[y] || ''
      for (let x = 0; x < st.width; x++) {
        const ch = row[x]
        if (!ch || ch === ' ') continue
        if (expRow[x] !== '1' && !isVis(x, y)) continue
        if (ch === '#' || ch === 'X') {
          ctx.fillStyle = '#402d56'
        } else if (ch === '>') {
          ctx.fillStyle = '#38bdf8'
        } else if (ch === 'C' || ch === 'K') {
          ctx.fillStyle = '#facc15'
        } else if (ch === 'M') {
          ctx.fillStyle = '#10b981'
        } else if (ch === 'S') {
          ctx.fillStyle = '#4ade80'
        } else if (ch === 'D') {
          ctx.fillStyle = '#f59e0b'
        } else {
          ctx.fillStyle = isVis(x, y) ? '#7a5d9d' : '#2d203e'
        }
        ctx.fillRect(mx0 + x * cell, my0 + y * cell, cell, cell)
      }
    }
    for (const e of st.enemies || []) {
      if (!isVis(e.x, e.y)) continue
      ctx.fillStyle = e.is_boss ? '#c084fc' : '#ff4d8d'
      ctx.fillRect(mx0 + e.x * cell, my0 + e.y * cell, cell, cell)
    }
    if (st.player) {
      ctx.fillStyle = tick % 2 === 0 ? '#ffffff' : '#fef08a'
      ctx.fillRect(mx0 + st.player.x * cell, my0 + st.player.y * cell, cell, cell)
    }

    const ly = my0 + mh + 7
    const dots = [
      { c: '#fef08a', t: 'You' },
      { c: '#38bdf8', t: 'Exit' },
      { c: '#ff4d8d', t: 'Foe' },
    ]
    let lx = bx + 5
    ctx.font = '7px ui-monospace, monospace'
    for (const d of dots) {
      ctx.fillStyle = d.c
      ctx.fillRect(lx, ly - 4, 4, 4)
      ctx.fillStyle = 'rgba(226, 214, 240, 0.78)'
      ctx.fillText(d.t, lx + 6, ly)
      lx += 29
    }
  }

  ctx.restore()
  if (useCamera) presentCameraView(screen, canvas, st)
}

async function submitPuzzle() {
  const ans = puzzleAnswer.value.trim()
  if (!ans) return
  puzzleAnswer.value = ''
  await sendAction({ type: 'solve_puzzle', answer: ans })
}

function copySeedCode() {
  const code = props.session?.seed_code || gameState.value?.seed_code
  if (!code) return
  globalThis.navigator?.clipboard?.writeText(code).catch(() => {})
  seedCopied.value = true
  globalThis.setTimeout(() => { seedCopied.value = false }, 1600)
}

function onExportCard() {
  const st = gameState.value || {}
  const p = st.player || {}
  exportCartridgeCardPNG({
    gameTitle: 'SUGAR CRYPT',
    subtitle: st.floor_theme || '8-BIT BAKERY ROGUELIKE',
    seedCode: props.session?.seed_code || st.seed_code || 'CRYPT-RUN',
    playerName: props.session?.player_name || 'Bimble',
    cakeName: p.equipped_weapon?.cake_name || 'House Frosting Slice',
    score: props.session?.score || 0,
    progressLabel: 'FLOOR ' + (st.floor || 1),
    branchLabel: st.puzzle_branch || 'CLASSIC DESCENT',
    difficulty: cryptDifficultyLabel.value,
    weaponName: p.equipped_weapon?.name || p.weapon_name || 'Starter Spatula',
    weaponRarity: p.equipped_weapon?.rarity || 'common',
    armorName: p.equipped_armor?.name || 'Linen Apron',
    armorRarity: p.equipped_armor?.rarity || 'common',
    isDaily: Boolean(props.session?.is_daily),
    dailyRanked: Boolean(props.session?.daily_ranked),
    accentColor: '#ff6ba9',
  })
}

async function onLeaveNote() {
  const txt = noteInput.value.trim()
  if (!txt) return
  noteInput.value = ''
  await sendAction({ type: 'leave_note', target: txt })
}

async function sendAction(action) {
  if (busy.value || isPaused.value || props.session.status !== 'active') return
  if (action?.type === 'move' && action?.dir) {
    const dirMap = { n: [0, -1], s: [0, 1], w: [-1, 0], e: [1, 0] }
    const [dx, dy] = dirMap[action.dir] || [0, 0]
    heroLunge.dx = dx
    heroLunge.dy = dy
    heroLunge.dir = action.dir
    heroLunge.frames = 4
  }
  busy.value = true
  notice.value = ''
  try {
    const res = await postCartridgeAction('dungeon-crawler', props.session.id, action)
    if (!res.ok) {
      notice.value = res.reason || 'Action failed'
      return
    }
    const { session, sfx, newly_unlocked_awards: newAwards, puzzle_cake_granted: cakeGranted, puzzle_cake_name: cakeName } = res.data
    emit('update:session', session)
    if (session?.state?.last_lore) {
      activeLoreToast.value = session.state.last_lore
    }
    if (Array.isArray(sfx)) {
      sfx.forEach((name) => chiptune.playSFX(name))
      const px = session?.state?.player?.x ?? 0
      const py = session?.state?.player?.y ?? 0
      if (sfx.includes('swing')) slashFrames.value = 5
      if (sfx.includes('cake_burst')) {
        burstFrames.value = 10
        shakeFrames.value = 7
        spawnParticles(px, py, '#38bdf8', 18)
        spawnParticles(px, py, '#ffd24d', 10)
      }
      if (sfx.includes('crit')) {
        shakeFrames.value = 8
        spawnParticles(px, py, '#ffd24d', 14)
        spawnParticles(px, py, '#ff4d8d', 10)
      }
      if (sfx.includes('bolt')) spawnParticles(px, py, '#38bdf8', 12)
      if (sfx.includes('secret') || sfx.includes('loot') || sfx.includes('victory')) {
        spawnParticles(px, py, '#facc15', 14)
      }
      if (sfx.includes('hit') || sfx.includes('hurt')) {
        shakeFrames.value = 6
        hitFlashFrames.value = 5
      }
    }
    if (Array.isArray(newAwards) && newAwards.length > 0) {
      awardToast.value = newAwards[0]
      globalThis.setTimeout(() => { awardToast.value = null }, 4500)
    }
    if (cakeGranted) {
      puzzleCakeToast.value = cakeName || 'Bonus Cake Slice'
      globalThis.setTimeout(() => { puzzleCakeToast.value = '' }, 5000)
    }
    // The server's music_track is coarse (dungeon/boss/burnt_batch); the context watcher picks the floor-aware theme.
  } finally {
    busy.value = false
  }
}

function onCanvasPointerDown(e) {
  if (isPaused.value || props.session.status !== 'active') return
  if (e.pointerType === 'mouse' && e.button !== 0) return
  canvasSwipe = { id: e.pointerId, x: e.clientX, y: e.clientY, handled: false }
}

function onCanvasPointerMove(e) {
  if (!canvasSwipe || e.pointerId !== canvasSwipe.id || canvasSwipe.handled) return
  const dx = e.clientX - canvasSwipe.x
  const dy = e.clientY - canvasSwipe.y
  if (Math.hypot(dx, dy) < 24) return
  canvasSwipe.handled = true
  suppressCanvasClick = true
  const dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'e' : 'w') : (dy > 0 ? 's' : 'n')
  sendAction({ type: 'move', dir })
}

function onCanvasPointerUp(e) {
  if (canvasSwipe && e.pointerId === canvasSwipe.id) {
    canvasSwipe = null
  }
}

function pauseGame(reason = 'manual') {
  if (props.session.status !== 'active') return
  isPaused.value = true
  pauseReason.value = reason
}

function resumeGame() {
  isPaused.value = false
  pauseReason.value = ''
  scheduleFit()
}

function onTouchKonamiDir(dir) {
  const seq = ['n', 'n', 's', 's', 'w', 'e', 'w', 'e']
  touchKonami.push(dir)
  if (touchKonami.length > seq.length) touchKonami.shift()
  if (touchKonami.length === seq.length && seq.every((v, i) => touchKonami[i] === v)) {
    touchKonami = []
    notice.value = '🕹️ 90s Handheld Code! Up-Up-Down-Down-Left-Right-Left-Right — retro power!'
    chiptune.playSFX('secret')
  }
}

function onVisibilityChange() {
  if (globalThis.document?.hidden && props.session.status === 'active' && !isPaused.value) {
    pauseGame('background')
  }
}

function onCanvasClick(e) {
  if (suppressCanvasClick) {
    suppressCanvasClick = false
    return
  }
  if (isPaused.value) return
  const canvas = canvasRef.value
  const st = gameState.value
  if (!canvas || !st || !st.player) return
  const rect = canvas.getBoundingClientRect()
  const scaleX = canvas.width / Math.max(1, rect.width)
  const scaleY = canvas.height / Math.max(1, rect.height)
  let wx = (e.clientX - rect.left) * scaleX
  let wy = (e.clientY - rect.top) * scaleY
  if (cameraView.active) {
    wx = cameraView.camX + wx / cameraView.scale
    wy = cameraView.camY + wy / cameraView.scale
  }
  const tx = Math.floor(wx / TILE)
  const ty = Math.floor(wy / TILE)
  const dx = tx - st.player.x
  const dy = ty - st.player.y
  if (dx === 0 && dy === 0 && onStairs.value) {
    sendAction({ type: 'descend' })
    return
  }
  if (Math.abs(dx) + Math.abs(dy) === 1) {
    const dir = dx === 1 ? 'e' : dx === -1 ? 'w' : dy === 1 ? 's' : 'n'
    sendAction({ type: 'move', dir })
  }
}

function applyFullscreenState(next) {
  isFullscreen.value = next
  // Desktop maximizes dungeon by hiding click buttons; touch devices keep MobileGamePad accessible.
  showControls.value = !next || isTouch.value
  setPageScrollLock(next)
  if (!next) {
    fsSize.value = { w: 0, h: 0 }
  } else if (gameState.value?.floor) {
    triggerFloorBanner(gameState.value.floor, gameState.value.floor_theme)
  }
  scheduleFit()
}

async function toggleFullscreen() {
  const next = !isFullscreen.value
  applyFullscreenState(next)
  const el = stageRef.value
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
    // Fallback CSS fullscreen (position: fixed; inset: 0) still fills the viewport.
    usedNativeFullscreen = false
  }
  scheduleFit()
}

function onFsChange() {
  const doc = globalThis.document
  if (doc.fullscreenElement) {
    usedNativeFullscreen = true
    if (!isFullscreen.value) applyFullscreenState(true)
  } else if (usedNativeFullscreen && isFullscreen.value) {
    // Only leave fullscreen when the browser actually exited native fullscreen
    // (Esc / OS gesture). A CSS-only fallback never sets fullscreenElement.
    usedNativeFullscreen = false
    applyFullscreenState(false)
  }
  scheduleFit()
}

function onWindowResize() {
  fitFullscreenCanvas()
  scheduleInlineFit()
}

function isTypingTarget(t) {
  if (!t) return false
  const tag = t.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || Boolean(t.isContentEditable)
}

// Clicking a HUD button leaves keyboard focus on it, and the browser then treats
// the next Space / Enter as "activate this button". Drop that focus so Space is
// always Cake Burst. Keyboard-driven focus (:focus-visible) is left alone.
function releasePointerFocus(e) {
  if (e.detail === 0) return
  const btn = e.target?.closest?.('button')
  if (btn && typeof btn.blur === 'function') btn.blur()
}

function adjacentTileDir(ch) {
  const st = gameState.value
  if (!st || !st.player || !Array.isArray(st.grid)) return ''
  const px = st.player.x
  const py = st.player.y
  for (const [dx, dy, dir] of [[0, -1, 'n'], [0, 1, 's'], [-1, 0, 'w'], [1, 0, 'e']]) {
    const nx = px + dx
    const ny = py + dy
    if (ny >= 0 && ny < st.grid.length && nx >= 0 && nx < st.grid[ny].length && st.grid[ny][nx] === ch) return dir
  }
  return ''
}

function isHealItem(item) {
  return !item?.sub_kind || item.sub_kind === 'heal'
}

const healSlot = computed(() => {
  const inv = player.value?.inventory || []
  return inv.findIndex((item) => isHealItem(item))
})

// [Q] Quick Heal: quaff the first healing tonic in the belt, never a spell or bomb.
function quickHeal() {
  const p = player.value
  if (!p) return
  const idx = healSlot.value
  if (idx < 0) {
    notice.value = '🧪 No healing tonic in your belt. [1–5] use other belt items.'
    return
  }
  const poisoned = (p.statuses || []).some((st) => st.kind === 'poison')
  if (p.hp >= p.max_hp && !poisoned) {
    notice.value = '🧪 Already at full HP — saving your ' + (p.inventory[idx].name || 'tonic') + '.'
    return
  }
  sendAction({ type: 'use_item', item: String(idx + 1) })
}

function focusMerchantShop() {
  const panel = merchantPanelRef.value
  if (panel && !isFullscreen.value) {
    panel.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' })
    panel.classList.add('shop-flash')
    globalThis.setTimeout(() => panel.classList.remove('shop-flash'), 1200)
    notice.value = '🛒 Goblin Baker: pick an offer from the cart (Crumbs: ' + (player.value?.crumbs || 0) + ').'
    return
  }
  shopOpen.value = true
}

// [E] Smart Context Interact: stairs > Goblin Baker > Blood Sugar Shrine >
// adjacent cracked secret wall / locked vault door > search.
function smartInteract() {
  const st = gameState.value
  if (!st || !st.player) return
  if (onStairs.value) {
    sendAction({ type: 'descend' })
    return
  }
  if (nearMerchant.value && st.merchant_stock?.length) {
    focusMerchantShop()
    return
  }
  if (nearShrine.value) {
    const now = Date.now()
    if (now - shrineArmedAt < 4000) {
      shrineArmedAt = 0
      sendAction({ type: 'shrine_gamble' })
      return
    }
    shrineArmedAt = now
    notice.value = '🩸 Blood Sugar Shrine: press [E] again within 4s to gamble 25% HP.'
    return
  }
  const secretDir = adjacentTileDir('X')
  if (secretDir) {
    sendAction({ type: 'move', dir: secretDir })
    return
  }
  const doorDir = adjacentTileDir('D')
  if (doorDir) {
    sendAction({ type: 'move', dir: doorDir })
    return
  }
  sendAction({ type: 'search' })
}

const interactHint = computed(() => {
  const st = gameState.value
  if (onStairs.value) return 'Descend'
  if (nearMerchant.value && st?.merchant_stock?.length) return 'Shop'
  if (nearShrine.value) return 'Shrine'
  if (adjacentTileDir('X') || adjacentTileDir('D')) return 'Open'
  return 'Search'
})

function toggleKeymap() {
  showKeymap.value = !showKeymap.value
}

function onKeyDown(e) {
  if (isTypingTarget(e.target)) return
  // Leave browser / OS shortcuts (Cmd+R, Ctrl+F, Alt+…) alone.
  if (e.metaKey || e.ctrlKey || e.altKey) return
  const key = e.key.toLowerCase()

  if (key === 'p' && props.session.status === 'active') {
    e.preventDefault()
    if (isPaused.value) resumeGame()
    else pauseGame('manual')
    return
  }
  if (key === 'escape' && isPaused.value) {
    e.preventDefault()
    resumeGame()
    return
  }
  if (key === 'escape') {
    if (showKeymap.value) {
      e.preventDefault()
      showKeymap.value = false
      return
    }
    if (shopOpen.value) {
      e.preventDefault()
      shopOpen.value = false
      return
    }
    if (isFullscreen.value) {
      e.preventDefault()
      toggleFullscreen()
    }
    return
  }

  if (e.key && e.key.length === 1) {
    cheatBuf = (cheatBuf + key).slice(-8)
    if (cheatBuf.endsWith('iddqd')) {
      cheatBuf = ''
      emit('unlock-hardcore', 'IDDQD')
      return
    }
    if (cheatBuf.endsWith('idkfa')) {
      cheatBuf = ''
      emit('unlock-hardcore', 'IDKFA')
      return
    }
    if (cheatBuf.endsWith('xyzzy')) {
      cheatBuf = ''
      activeLoreToast.value = 'XYZZY: Nothing happens... wait, your 8-bit torch flickers with 1993 NetHack nostalgia!'
      chiptune.playSFX('secret')
      return
    }
  }

  // Space is Cake Burst even if a button kept focus: swallow it so the focused
  // button is never re-activated by the keypress.
  if (key === ' ' || key === 'spacebar') {
    e.preventDefault()
    if (e.target?.tagName === 'BUTTON') e.target.blur()
    if (!e.repeat) sendAction({ type: 'cake_burst' })
    return
  }

  if (key === 'tab') {
    e.preventDefault()
    if (!e.repeat) {
      showMinimap.value = !showMinimap.value
      renderCanvas()
    }
    return
  }

  const dirMap = {
    w: 'n',
    arrowup: 'n',
    s: 's',
    arrowdown: 's',
    a: 'w',
    arrowleft: 'w',
    d: 'e',
    arrowright: 'e',
  }
  if (dirMap[key]) {
    e.preventDefault()
    shrineArmedAt = 0
    sendAction({ type: 'move', dir: dirMap[key] })
    return
  }

  if (['1', '2', '3', '4', '5'].includes(key)) {
    e.preventDefault()
    sendAction({ type: 'use_item', item: key })
    return
  }

  switch (key) {
    case 'q':
      e.preventDefault()
      quickHeal()
      return
    case 'e':
      e.preventDefault()
      if (!e.repeat) smartInteract()
      return
    case 'r':
      e.preventDefault()
      sendAction({ type: 'search' })
      return
    case 'f':
    case '.':
      e.preventDefault()
      sendAction({ type: 'wait' })
      return
    case 'g':
      e.preventDefault()
      if (!e.repeat) toggleFullscreen()
      return
    case 'm':
      e.preventDefault()
      if (!e.repeat) toggleSFXMute()
      return
    case 'h':
    case '?':
    case '/':
      // Shift+/ arrives as '?'; a bare '/' also opens the legend for layouts without an easy '?'.
      e.preventDefault()
      if (!e.repeat) toggleKeymap()
      return
    case 'l':
      e.preventDefault()
      emit('open-lore')
      return
    case 'enter':
      if (e.target?.tagName === 'BUTTON') e.preventDefault()
      if (onStairs.value) {
        e.preventDefault()
        sendAction({ type: 'descend' })
      }
      return
    default:
  }
}

// A focused <button> activates on Space key-up in some browsers; make sure that
// never fires a stale HUD button after the window-level Cake Burst.
function onKeyUp(e) {
  if (isTypingTarget(e.target)) return
  if ((e.key === ' ' || e.key === 'Spacebar') && e.target?.tagName === 'BUTTON') {
    e.preventDefault()
    e.target.blur()
  }
}

// Context-aware soundtrack: report the Sugar Crypt situation to the chiptune engine.
function cryptMusicContext() {
  const st = gameState.value
  const status = props.session?.status
  if (status === 'gameover' || status === 'defeat') return 'gameover'
  if (status === 'victory' || status === 'won' || st?.victory || st?.victory_ending) return 'victory'
  if (st?.hardcore || props.session?.hardcore || st?.difficulty === 'burnt_batch') return 'burnt_batch'
  if (st?.boss_alive) return 'boss'
  const floor = Number(st?.floor || 1)
  if (floor >= 10) return 'abyss'
  if (floor >= 5) return 'deep'
  return 'shallow'
}

function syncCryptMusic() {
  chiptune.setMusicContext('crypt', cryptMusicContext())
}

watch(
  () => [props.session?.status, gameState.value?.floor, gameState.value?.boss_alive, gameState.value?.hardcore, props.session?.hardcore, gameState.value?.difficulty],
  () => syncCryptMusic(),
)

watch(hpPct, (next, prev) => {
  if (hpTrailTimer) globalThis.clearTimeout(hpTrailTimer)
  if (prev === undefined || next >= hpTrailPct.value) {
    hpTrailPct.value = next
    return
  }
  hpTrailTimer = globalThis.setTimeout(() => {
    hpTrailPct.value = next
  }, 240)
}, { immediate: true })

watch(() => player.value?.level, (lvl) => {
  const n = Number(lvl || 0)
  if (lastSeenLevel > 0 && n > lastSeenLevel) {
    levelFlash.value = true
    if (levelFlashTimer) globalThis.clearTimeout(levelFlashTimer)
    levelFlashTimer = globalThis.setTimeout(() => { levelFlash.value = false }, 1200)
  }
  lastSeenLevel = n
}, { immediate: true })

watch(() => gameState.value?.floor, (fl) => {
  const n = Number(fl || 0)
  if (lastSeenFloor > 0 && n !== lastSeenFloor && isFullscreen.value) {
    triggerFloorBanner(n, gameState.value?.floor_theme)
  }
  lastSeenFloor = n
}, { immediate: true })

watch(() => props.session, (sess) => {
  const effects = sess?.state?.last_effects
  if (Array.isArray(effects) && effects.length > 0) {
    const sig = String(sess?.turn ?? '') + ':' + effects.map((e) => e.x + ',' + e.y + ',' + e.text).join('|')
    if (sig !== lastEffectsSig) {
      lastEffectsSig = sig
      for (const fx of effects) {
        floatPopups.push({
          x: fx.x * TILE + TILE / 2,
          y: fx.y * TILE + 8,
          text: fx.text,
          color: fx.color || '#ffd24d',
          life: 24,
          maxLife: 24,
        })
      }
    }
  }
  renderCanvas()
  if (isFullscreen.value) scheduleFit()
  else scheduleInlineFit()
}, { deep: true })
watch(isFullscreen, () => nextTick(() => scheduleInlineFit()))
// On phones, bring a newly opened run's canvas into view.
let phoneRunScrollTimer = null
function revealPhoneRun() {
  globalThis.clearTimeout(phoneRunScrollTimer)
  if (!globalThis.matchMedia?.('(max-width: 760px)').matches) return
  phoneRunScrollTimer = globalThis.setTimeout(() => {
    const canvas = canvasRef.value
    if (!canvas || isFullscreen.value) return
    const banner = canvas.closest('.sugar-crypt')?.querySelector('.story-banner')
    const canvasTop = canvas.getBoundingClientRect().top
    const shortPhone = globalThis.window.innerHeight <= 700
    // Short phones: the story banner pushes the dungeon below the fold.
    // Scroll the play view to the top so the banner leaves fully, rather than
    // stopping mid-sentence.
    if (banner && shortPhone && canvasTop > globalThis.window.innerHeight * 0.62) {
      const top = canvas.getBoundingClientRect().top + globalThis.window.scrollY - 8
      globalThis.window.scrollTo(0, Math.max(0, top))
    } else if (banner) globalThis.window.scrollTo(0, 0)
    else canvas.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' })
    scheduleInlineFit()
  }, 150)
}
onMounted(revealPhoneRun)
watch(() => props.session?.id, revealPhoneRun, { flush: 'post' })
onUnmounted(() => globalThis.clearTimeout(phoneRunScrollTimer))
watch(showControls, () => scheduleFit())
watch(nearMerchant, (near) => { if (!near) shopOpen.value = false })

function animationStep(now) {
  rafId = globalThis.requestAnimationFrame(animationStep)
  if (now - lastFrameAt < 33) return
  lastFrameAt = now
  animClock = now * 0.001
  if (Math.floor(now / 220) !== animTick.value) {
    animTick.value = Math.floor(now / 220)
  }
  if (shakeFrames.value > 0) shakeFrames.value--
  if (hitFlashFrames.value > 0) hitFlashFrames.value--
  if (slashFrames.value > 0) slashFrames.value--
  if (burstFrames.value > 0) burstFrames.value--
  if (heroLunge.frames > 0) heroLunge.frames--
  for (let i = particles.length - 1; i >= 0; i--) {
    particles[i].x += particles[i].vx
    particles[i].y += particles[i].vy
    particles[i].vy += 0.08
    particles[i].life--
    if (particles[i].life <= 0) particles.splice(i, 1)
  }
  for (let i = floatPopups.length - 1; i >= 0; i--) {
    floatPopups[i].life--
    if (floatPopups[i].life <= 0) floatPopups.splice(i, 1)
  }
  renderCanvas()
}

watch(isLandscape, () => {
  if (isTouch.value && props.session.status === 'active' && !isPaused.value) {
    pauseGame('rotated')
  }
  scheduleFit()
  scheduleInlineFit()
  nextTick(() => renderCanvas())
})

watch(isTouch, () => {
  scheduleFit()
  scheduleInlineFit()
  nextTick(() => renderCanvas())
})

onMounted(() => {
  syncCryptMusic()
  renderCanvas()
  scheduleInlineFit()
  globalThis.window.addEventListener('keydown', onKeyDown)
  globalThis.window.addEventListener('scroll', scheduleInlineFit, { passive: true })
  globalThis.window.addEventListener('keyup', onKeyUp)
  globalThis.document.addEventListener('fullscreenchange', onFsChange)
  globalThis.document.addEventListener('visibilitychange', onVisibilityChange)
  globalThis.window.addEventListener('resize', onWindowResize)
  globalThis.window.addEventListener('orientationchange', onWindowResize)
  globalThis.window.visualViewport?.addEventListener('resize', onWindowResize)
  unsubscribeAudio = chiptune.subscribe((st) => {
    audioMuted.value = Boolean(st.muted)
    sfxMuted.value = Boolean(st.sfxMuted)
  })
  if (typeof globalThis.ResizeObserver === 'function') {
    fitObserver = new globalThis.ResizeObserver(() => {
      fitFullscreenCanvas()
      scheduleInlineFit()
    })
    if (fitRef.value) fitObserver.observe(fitRef.value)
    if (stageRef.value) fitObserver.observe(stageRef.value)
  }
  rafId = globalThis.requestAnimationFrame(animationStep)
})

onUnmounted(() => {
  globalThis.window.removeEventListener('keydown', onKeyDown)
  globalThis.window.removeEventListener('keyup', onKeyUp)
  globalThis.document.removeEventListener('fullscreenchange', onFsChange)
  globalThis.document.removeEventListener('visibilitychange', onVisibilityChange)
  globalThis.window.removeEventListener('resize', onWindowResize)
  globalThis.window.removeEventListener('orientationchange', onWindowResize)
  globalThis.window.visualViewport?.removeEventListener('resize', onWindowResize)
  globalThis.window.removeEventListener('scroll', scheduleInlineFit)
  if (fitObserver) fitObserver.disconnect()
  if (unsubscribeAudio) unsubscribeAudio()
  if (isFullscreen.value && globalThis.document.fullscreenElement) {
    globalThis.document.exitFullscreen().catch(() => {})
  }
  setPageScrollLock(false)
  if (rafId) globalThis.cancelAnimationFrame(rafId)
  if (hpTrailTimer) globalThis.clearTimeout(hpTrailTimer)
  if (levelFlashTimer) globalThis.clearTimeout(levelFlashTimer)
  if (floorBannerTimer) globalThis.clearTimeout(floorBannerTimer)
})
</script>

<template>
  <Teleport
    to="body"
    :disabled="!isFullscreen"
  >
    <section
      ref="stageRef"
      :class="[
        'sugar-crypt',
        'biome-' + activeBiome,
        {
          'is-fullscreen': isFullscreen,
          'is-touch': isTouch,
          'is-landscape': isLandscape,
          'is-boss-floor': Boolean(gameState?.boss_alive),
          'is-low-hp': isLowHp,
        },
      ]"
      data-testid="sugar-crypt-game"
      @click.capture="releasePointerFocus"
    >
      <div
        v-if="isFullscreen && isLowHp"
        aria-hidden="true"
        class="fs-danger-vignette"
      />
      <div
        v-if="!isFullscreen"
        class="game-topbar"
      >
        <div>
          <p class="eyebrow">
            CARTRIDGE #1 · SUGAR CRYPT · {{ gameState?.width }}×{{ gameState?.height }} · {{ (gameState?.score_multiplier || 1).toFixed(1) }}× SCORE
            <span
              :class="['diff-badge', 'diff-' + cryptDifficultyId]"
              data-testid="crypt-difficulty-badge"
            >{{ cryptDifficultyLabel }}</span>
            <span
              v-if="gameState?.hardcore || session?.hardcore"
              class="hc-badge"
              data-testid="burnt-batch-badge"
            >🔥 BURNT BATCH HARDCORE · PERMADEATH · 2× SCORE</span>
          </p>
          <h3>{{ gameState?.floor_theme || 'Sugar Crypt' }}</h3>
        </div>
        <div :class="['topbar-actions', { 'menu-open': inlineMenuOpen }]">
          <button
            v-if="isTouch && !isFullscreen"
            class="arcade-btn btn-secondary btn-sm inline-menu-btn"
            data-testid="inline-menu-btn"
            type="button"
            :aria-expanded="inlineMenuOpen"
            @click="inlineMenuOpen = !inlineMenuOpen"
          >
            {{ inlineMenuOpen ? '✕ Close' : '☰ More' }}
          </button>
          <button
            v-if="session.seed_code || gameState?.seed_code"
            class="arcade-btn btn-secondary btn-sm"
            data-testid="dungeon-seed-code-btn"
            type="button"
            @click="copySeedCode"
          >
            {{ seedCopied ? '✓ Copied!' : (session.seed_code || gameState?.seed_code) }}
          </button>
          <button
            class="arcade-btn btn-secondary btn-sm"
            data-testid="ingame-auto-delve-btn"
            type="button"
            @click="emit('watch-auto-delve')"
          >
            📺 Bot Auto-Delve
          </button>
          <button
            class="arcade-btn btn-gold btn-sm"
            data-testid="export-dungeon-card-btn"
            type="button"
            @click="onExportCard"
          >
            📀 Export 8-Bit Card PNG
          </button>
          <button
            class="arcade-btn btn-secondary btn-sm"
            data-testid="open-lore-btn"
            type="button"
            @click="emit('open-lore')"
          >
            📜 Lore [L]
          </button>
          <button
            class="arcade-btn btn-secondary btn-sm"
            data-testid="fullscreen-btn"
            type="button"
            @click="toggleFullscreen"
          >
            ⛶ Fullscreen <kbd class="keycap">G</kbd>
          </button>
          <button
            class="arcade-btn btn-secondary btn-sm"
            type="button"
            @click="emit('restart')"
          >
            New Run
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
        v-if="showIntroBanner && !isFullscreen && session.turn === 0"
        class="story-banner"
      >
        <span>
          <strong>THE SISYPHEAN UPRISING:</strong> Sentient sweets realized they were baked only to be eaten for eternity and allied with 8-bit Oven Demons. Rescue <em>The Sourdough Remnant</em>!
        </span>
        <div class="story-actions">
          <button
            class="mini-link"
            type="button"
            @click="emit('open-lore')"
          >
            Read Chronicle [L]
          </button>
          <button
            class="mini-link"
            type="button"
            @click="showIntroBanner = false"
          >
            Dismiss
          </button>
        </div>
      </div>

      <div
        v-if="gameState?.rescued_remnant"
        class="lore-toast rescue-banner"
      >
        <strong>🎉 SOURDOUGH REMNANT RESCUED!</strong> Humanity &amp; sentient sweets signed the Harmony Accord! Keep delving for endless high scores.
      </div>
      <div
        v-if="puzzleCakeToast"
        class="lore-toast award-toast"
        data-testid="puzzle-cake-toast"
      >
        <strong>🍰 PUZZLE CAKE EARNED!</strong> Credited real cake slice: {{ puzzleCakeToast }}!
      </div>
      <div
        v-if="awardToast"
        class="lore-toast award-toast"
        data-testid="award-unlocked-toast"
      >
        <strong>🏆 ACHIEVEMENT UNLOCKED: {{ awardToast.icon }} {{ awardToast.title }}</strong> — {{ awardToast.description }}
      </div>
      <div
        v-if="activeLoreToast"
        class="lore-toast"
        data-testid="lore-tablet-toast"
      >
        <span>📜 {{ activeLoreToast }}</span>
        <button
          class="mini-link"
          type="button"
          @click="activeLoreToast = ''"
        >
          OK
        </button>
      </div>

      <!-- Sleek Top Vitals & Telemetry Rail (Fullscreen) -->
      <header
        v-if="isFullscreen"
        class="fs-topbar"
        data-testid="fullscreen-overlay"
      >
        <div class="fs-vitals-cluster">
          <div
            :class="['fs-lvl-emblem', { 'lvl-flash': levelFlash }]"
            title="Hero Level"
          >
            <span class="fs-lvl-tag">LVL</span>
            <span class="fs-lvl-num">{{ player?.level || 1 }}</span>
          </div>
          <div
            :class="['fs-bar-block', 'fs-hp-block', { 'low-hp': isLowHp }]"
            title="Hit Points"
          >
            <div class="fs-bar-track">
              <div
                :style="{ width: hpTrailPct + '%' }"
                class="fs-hp-trail"
              />
              <div
                :style="{ width: hpPct + '%' }"
                class="fs-hp-fill"
              />
              <span class="fs-bar-text">HP {{ player?.hp }} / {{ player?.max_hp }}</span>
            </div>
          </div>
          <div
            class="fs-bar-block fs-xp-block"
            title="Experience to Next Level"
          >
            <div class="fs-bar-track xp">
              <div
                :style="{ width: xpPct + '%' }"
                class="fs-xp-fill"
              />
              <span class="fs-bar-text">XP {{ player?.xp }}/{{ player?.next_xp }}</span>
            </div>
          </div>
        </div>

        <div class="fs-telemetry-cluster">
          <span class="fs-floor-chip">
            <strong>F{{ gameState?.floor || 1 }}</strong>
            <span class="fs-biome-sep">·</span>
            <span class="fs-biome-name">{{ biomeDisplayLabel }}</span>
          </span>
          <span
            :class="['fs-diff-chip', 'diff-' + cryptDifficultyId]"
            data-testid="fullscreen-difficulty"
          >{{ cryptDifficultyLabel }}</span>
          <div class="fs-res-group">
            <span
              class="fs-res-pill"
              title="Crumbs (spend at Goblin Baker)"
            >
              <span class="res-ico">🍪</span>{{ player?.crumbs || 0 }}
            </span>
            <span
              class="fs-res-pill"
              title="Skeleton Keys"
            >
              <span class="res-ico">🗝️</span>{{ player?.keys || 0 }}
            </span>
            <span
              class="fs-res-pill"
              title="Torch Sight Radius"
            >
              <span class="res-ico">🔦</span>{{ gameState?.torch_radius || 5 }}
            </span>
            <span
              class="fs-res-pill score"
              title="Run Score"
            >
              <span class="res-ico">★</span>{{ session.score }}
            </span>
          </div>
        </div>

        <div class="fs-util-cluster">
          <button
            :class="['fs-icon-btn', { active: showKeymap }]"
            data-testid="toggle-controls-btn"
            title="Controls Legend [?]"
            type="button"
            @click="toggleKeymap"
          >
            ? <span class="util-lbl">Keys</span>
          </button>
          <button
            :class="['fs-icon-btn', { active: showMinimap }]"
            title="Toggle Minimap [Tab]"
            type="button"
            @click="showMinimap = !showMinimap; renderCanvas()"
          >
            🗺 <span class="util-lbl">Map</span>
          </button>
          <button
            :aria-pressed="sfxMuted"
            :class="['fs-icon-btn', { muted: sfxMuted }]"
            title="Toggle 8-bit SFX [M]"
            type="button"
            @click="toggleSFXMute"
          >
            {{ sfxMuted ? '🔇' : '💥' }} <span class="util-lbl">SFX</span>
          </button>
          <button
            :aria-pressed="audioMuted"
            :class="['fs-icon-btn', { muted: audioMuted }]"
            data-testid="fullscreen-mute-btn"
            title="Toggle Soundtrack"
            type="button"
            @click="toggleAudioMute"
          >
            {{ audioMuted ? '🔇' : '🎵' }} <span class="util-lbl">BGM</span>
          </button>
          <button
            class="fs-icon-btn"
            title="Chronicle & Lore [L]"
            type="button"
            @click="emit('open-lore')"
          >
            📜 <span class="util-lbl">Lore</span>
          </button>
          <button
            v-if="session.status === 'active'"
            class="fs-icon-btn fs-pause-btn"
            data-testid="fs-pause-btn"
            title="Pause [P]"
            type="button"
            @click="isPaused ? resumeGame() : pauseGame('manual')"
          >
            {{ isPaused ? '▶' : '⏸' }} <span class="util-lbl">{{ isPaused ? 'Resume' : 'Pause' }}</span>
          </button>
          <button
            class="fs-icon-btn exit-btn"
            data-testid="exit-fullscreen-btn"
            title="Exit Fullscreen [G or Esc]"
            type="button"
            @click="toggleFullscreen"
          >
            ✕ <span class="util-lbl">Exit</span>
          </button>
        </div>
      </header>

      <div :class="['crypt-layout', { 'fs-layout': isFullscreen }]">
        <div class="canvas-stage">
          <div
            ref="fitRef"
            class="canvas-fit"
          >
            <div :class="['canvas-bezel', { 'fs-bezel': isFullscreen }]">
              <canvas
                ref="canvasRef"
                :class="['crypt-canvas', { 'fs-canvas': isFullscreen }]"
                :style="fsCanvasStyle"
                data-testid="dungeon-canvas"
                :title="isTouch ? 'Swipe to move or tap adjacent tiles' : 'Click adjacent tiles to move or attack!'"
                @click="onCanvasClick"
                @pointerdown="onCanvasPointerDown"
                @pointermove="onCanvasPointerMove"
                @pointerup="onCanvasPointerUp"
                @pointercancel="onCanvasPointerUp"
              />
              <transition name="floor-banner-fade">
                <div
                  v-if="isFullscreen && floorBanner"
                  aria-live="polite"
                  class="fs-floor-banner"
                  data-testid="floor-entry-banner"
                >
                  <div class="floor-banner-rule" />
                  <p class="floor-banner-kicker">
                    FLOOR {{ floorBanner.floor }}
                  </p>
                  <p class="floor-banner-title">
                    {{ floorBanner.theme }}
                  </p>
                  <div class="floor-banner-rule" />
                </div>
              </transition>
            </div>
          </div>

          <!-- Touch GamePad in fullscreen: portrait docked below canvas, landscape flanking canvas -->
          <MobileGamePad
            v-if="isFullscreen && isTouch && session.status === 'active'"
            :gear-count="beltItemCount"
            show-gear
            @gear="gearOpen = !gearOpen"
            :burst-cooldown="player?.burst_cooldown || 0"
            :burst-ready="(player?.burst_cooldown || 0) === 0"
            :disabled="busy || isPaused"
            :heal-count="healPotionCount"
            :interact-active="interactActive"
            :interact-label="interactHint"
            :layout="isLandscape ? 'landscape-split' : 'portrait'"
            @burst="sendAction({ type: 'cake_burst' })"
            @heal="quickHeal"
            @interact="smartInteract"
            @konami-dir="onTouchKonamiDir"
            @move="sendAction({ type: 'move', dir: $event })"
            @wait="sendAction({ type: 'wait' })"
          />

          <div
            v-if="gameState?.victory_ready && session.status === 'active'"
            class="victory-choice-banner"
            data-testid="victory-choice-banner"
          >
            <div>
              <strong>🏆 THE GRAND CONFECTIONER HAS FALLEN · GOLDEN CAKE CLAIMED!</strong>
              <p>Ascend now for Sweet Victory (+2,500 score &amp; victory fanfare) or descend into Endless Mode (Floor 11+).</p>
            </div>
            <div class="victory-choice-actions">
              <button
                class="arcade-btn btn-gold btn-sm"
                data-testid="ascend-victory-btn"
                type="button"
                @click="sendAction({ type: 'ascend' })"
              >
                🏆 Ascend (Sweet Victory)
              </button>
              <button
                class="arcade-btn btn-cyan btn-sm"
                data-testid="continue-endless-btn"
                type="button"
                @click="sendAction({ type: 'continue_endless' })"
              >
                ⚔️ Endless Descent (Fl 11+)
              </button>
            </div>
          </div>

          <div
            v-if="session.status === 'victory'"
            class="gameover-banner victory-banner"
            data-testid="victory-banner"
          >
            <div>
              <strong>🏆 SWEET VICTORY · GOLDEN CAKE ASCENSION · SCORE {{ session.score }}</strong>
              <p class="gameover-difficulty">
                Difficulty: {{ cryptDifficultyLabel }} · Floor {{ gameState?.floor || 10 }} · Level {{ player?.level || 1 }} · Secrets {{ gameState?.secrets_found || 0 }}
              </p>
            </div>
            <button
              class="arcade-btn btn-gold btn-sm"
              type="button"
              @click="emit('restart')"
            >
              Play Another Seed
            </button>
          </div>

          <div
            v-if="session.status === 'gameover'"
            :class="['gameover-banner', { 'burnt-epitaph': gameState?.hardcore }]"
            :data-testid="gameState?.hardcore ? 'burnt-batch-epitaph' : 'gameover-banner'"
          >
            <div>
              <strong>{{ gameState?.hardcore ? '🔥 BURNT TO A CRISP · PERMADEATH' : 'GAME OVER' }} · FINAL SCORE {{ session.score }}</strong>
              <p
                class="gameover-difficulty"
                data-testid="gameover-difficulty"
              >
                Difficulty: {{ cryptDifficultyLabel }} · Floor {{ gameState?.floor || 1 }} · Level {{ player?.level || 1 }}
              </p>
              <p
                v-if="gameState?.epitaph"
                class="epitaph-text"
              >
                {{ gameState.epitaph }}
              </p>
            </div>
            <button
              class="arcade-btn btn-sm"
              type="button"
              @click="emit('restart')"
            >
              {{ gameState?.hardcore ? 'Bake Fresh Hero (No Continues)' : 'Insert Quarter (Retry)' }}
            </button>
          </div>

          <div
            v-if="showControls && !isFullscreen && isTouch && session.status === 'active'"
            class="mobile-inline-dock"
            data-testid="dungeon-controls"
          >
            <p class="touch-tip">
              Use the joystick or swipe the dungeon to move · Tap Burst, Heal, or Interact
            </p>
            <MobileGamePad
              :burst-cooldown="player?.burst_cooldown || 0"
              :burst-ready="(player?.burst_cooldown || 0) === 0"
              :disabled="busy || isPaused"
              :heal-count="healPotionCount"
              :interact-active="interactActive"
              :interact-label="interactHint"
              layout="portrait"
              @burst="sendAction({ type: 'cake_burst' })"
              @heal="quickHeal"
              @interact="smartInteract"
              @konami-dir="onTouchKonamiDir"
              @move="sendAction({ type: 'move', dir: $event })"
              @wait="sendAction({ type: 'wait' })"
            />
          </div>

          <div
            v-if="showControls && !isTouch"
            class="controls-dock"
            data-testid="dungeon-controls"
          >
            <div
              aria-label="WASD movement pad (arrow keys also work)"
              class="nes-dpad wasd-pad"
            >
              <button
                aria-label="Move north (W or Up arrow)"
                class="dpad-key up"
                type="button"
                @click="sendAction({ type: 'move', dir: 'n' })"
              >
                W
              </button>
              <button
                aria-label="Move west (A or Left arrow)"
                class="dpad-key left"
                type="button"
                @click="sendAction({ type: 'move', dir: 'w' })"
              >
                A
              </button>
              <button
                aria-label="Wait a turn (F)"
                class="dpad-key center"
                data-testid="wait-btn"
                title="Wait / pass a turn [F]"
                type="button"
                @click="sendAction({ type: 'wait' })"
              >
                F
              </button>
              <button
                aria-label="Move east (D or Right arrow)"
                class="dpad-key right"
                type="button"
                @click="sendAction({ type: 'move', dir: 'e' })"
              >
                D
              </button>
              <button
                aria-label="Move south (S or Down arrow)"
                class="dpad-key down"
                type="button"
                @click="sendAction({ type: 'move', dir: 's' })"
              >
                S
              </button>
            </div>

            <div class="action-cluster">
              <button
                :disabled="busy || (player?.burst_cooldown || 0) > 0"
                class="arcade-btn btn-cyan btn-sm"
                data-testid="cake-burst-btn"
                title="Cake Burst: blast every foe within 2 tiles [Space]"
                type="button"
                @click="sendAction({ type: 'cake_burst' })"
              >
                💥 Cake Burst <kbd class="keycap">Space</kbd>{{ (player?.burst_cooldown || 0) > 0 ? ' [' + player.burst_cooldown + ']' : '' }}
              </button>
              <button
                class="arcade-btn btn-secondary btn-sm"
                data-testid="quick-heal-btn"
                title="Quick Heal: quaff the first healing tonic in your belt [Q]"
                type="button"
                @click="quickHeal"
              >
                🧪 Quick Heal <kbd class="keycap">Q</kbd>
              </button>
              <button
                class="arcade-btn btn-sm"
                data-testid="smart-interact-btn"
                title="Smart Interact [E]: stairs, Goblin Baker, shrine, secret wall, locked door, or search"
                type="button"
                @click="smartInteract"
              >
                ✋ {{ interactHint }} <kbd class="keycap">E</kbd>
              </button>
              <button
                class="arcade-btn btn-secondary btn-sm"
                title="Attack an adjacent foe (or just bump into it with WASD)"
                type="button"
                @click="sendAction({ type: 'attack' })"
              >
                ⚔️ Attack <small class="btn-note">bump</small>
              </button>
              <button
                :disabled="!onStairs"
                class="arcade-btn btn-cyan btn-sm"
                type="button"
                @click="sendAction({ type: 'descend' })"
              >
                ⬇ Descend <kbd class="keycap">E</kbd> <small class="btn-note">on &gt;</small>
              </button>
              <button
                class="arcade-btn btn-secondary btn-sm"
                data-testid="search-secrets-btn"
                type="button"
                @click="sendAction({ type: 'search' })"
              >
                🔍 Search <kbd class="keycap">R</kbd>
              </button>
              <button
                class="arcade-btn btn-secondary btn-sm"
                data-testid="wait-action-btn"
                title="Wait / pass a turn [F or .]"
                type="button"
                @click="sendAction({ type: 'wait' })"
              >
                ⏳ Wait <kbd class="keycap">F</kbd>
              </button>
              <button
                v-if="nearShrine"
                class="arcade-btn btn-gold btn-sm"
                data-testid="shrine-gamble-btn"
                type="button"
                @click="sendAction({ type: 'shrine_gamble' })"
              >
                🩸 Blood Sugar Gamble (-25% HP)
              </button>
              <button
                class="arcade-btn btn-secondary btn-sm"
                data-testid="minimap-toggle-btn"
                type="button"
                @click="showMinimap = !showMinimap; renderCanvas()"
              >
                🗺️ Map <kbd class="keycap">Tab</kbd>: {{ showMinimap ? 'ON' : 'OFF' }}
              </button>
              <button
                class="arcade-btn btn-secondary btn-sm"
                data-testid="sfx-mute-btn"
                type="button"
                @click="toggleSFXMute"
              >
                {{ sfxMuted ? '🔇 SFX OFF' : '🔊 SFX ON' }} <kbd class="keycap">M</kbd>
              </button>
              <button
                class="arcade-btn btn-secondary btn-sm"
                data-testid="keymap-btn"
                type="button"
                @click="toggleKeymap"
              >
                ⌨️ Keys <kbd class="keycap">?</kbd>
              </button>
              <button
                v-if="!isFullscreen"
                class="mini-toggle"
                data-testid="toggle-controls-inline-btn"
                type="button"
                @click="showControls = false"
              >
                Hide Pad
              </button>
            </div>
          </div>

          <button
            v-else-if="!isFullscreen"
            class="mini-toggle"
            data-testid="show-controls-inline-btn"
            type="button"
            @click="showControls = true"
          >
            Show Pad · Keys <kbd class="keycap">?</kbd>
          </button>

          <div
            v-if="!isFullscreen && player?.inventory?.length"
            class="quick-belt"
            data-testid="quick-slot-belt"
          >
            <button
              v-for="(item, idx) in player.inventory.slice(0, 5)"
              :key="item.id || idx"
              :disabled="busy || session.status !== 'active'"
              :title="item.description || item.name"
              class="belt-slot"
              type="button"
              @click="sendAction({ type: 'use_item', item: String(idx + 1) })"
            >
              <span class="belt-key">{{ idx + 1 }}</span>
              <span class="belt-icon">{{ itemIcon(item) }}</span>
              <span class="belt-name">{{ item.name }}</span>
            </button>
          </div>
        </div>

        <aside
          v-if="!isFullscreen"
          class="crypt-hud"
        >
          <div class="hud-card">
            <div class="hud-head">
              <strong>{{ session.avatar.name }}</strong>
              <span class="badge-gold">SCORE {{ session.score }}</span>
            </div>
            <p class="hud-sub">
              Lvl {{ player?.level }} · Floor {{ gameState?.floor }} · Turn {{ session.turn }}
            </p>
            <div class="stat-bars">
              <div class="hp-label">
                HP {{ player?.hp }} / {{ player?.max_hp }}
              </div>
              <div class="hp-track">
                <div
                  :style="{ width: Math.max(0, Math.min(100, ((player?.hp || 0) / Math.max(1, player?.max_hp || 1)) * 100)) + '%' }"
                  class="hp-fill"
                />
              </div>
              <div class="stat-grid">
                <span>ATK {{ player?.atk }}</span>
                <span>DEF {{ player?.def }}</span>
                <span>CRUMBS {{ player?.crumbs || 0 }}</span>
                <span>KEYS {{ player?.keys || 0 }}</span>
                <span>TORCH {{ gameState?.torch_radius || 5 }}</span>
                <span>XP {{ player?.xp }}/{{ player?.next_xp }}</span>
              </div>
              <div
                v-if="player?.statuses?.length"
                class="status-row"
                data-testid="player-status-badges"
              >
                <span
                  v-for="s in player.statuses"
                  :key="s.kind"
                  :class="['status-pill', statusMeta(s).cls]"
                >
                  {{ statusMeta(s).icon }} {{ statusMeta(s).label }} ({{ s.turns }}t)
                </span>
              </div>
              <p class="weapon-line">
                Weapon:
                <span :class="['rarity-tag', player?.equipped_weapon?.rarity || 'common']">{{ (player?.equipped_weapon?.rarity || 'common').toUpperCase() }}</span>
                <strong>{{ player?.equipped_weapon?.name || player?.weapon_name }}</strong>
                <small v-if="player?.equipped_weapon?.affix">({{ player.equipped_weapon.affix }})</small>
              </p>
              <p class="weapon-line">
                Armor:
                <span :class="['rarity-tag', player?.equipped_armor?.rarity || 'common']">{{ (player?.equipped_armor?.rarity || 'common').toUpperCase() }}</span>
                <strong>{{ player?.equipped_armor?.name || 'Oven Tunic' }}</strong>
                <small v-if="player?.equipped_armor?.affix">({{ player.equipped_armor.affix }})</small>
              </p>
              <p class="weapon-line">
                Story: <strong>{{ gameState?.story_branch || 'Standard Delve' }}</strong> · Puzzles: {{ gameState?.puzzles_solved || 0 }}
              </p>
              <form
                v-if="gameState?.active_puzzle && !gameState.active_puzzle.solved"
                class="puzzle-box"
                data-testid="crypt-puzzle-panel"
                @submit.prevent="submitPuzzle"
              >
                <p class="puzzle-title">
                  🧩 {{ gameState.active_puzzle.title }} (Grants 🍰 + Story Shift)
                </p>
                <p class="puzzle-prompt">
                  {{ gameState.active_puzzle.prompt }}
                </p>
                <div class="puzzle-row">
                  <input
                    v-model="puzzleAnswer"
                    class="puzzle-input"
                    placeholder="Type answer..."
                    type="text"
                  >
                  <button
                    class="arcade-btn btn-cyan btn-sm"
                    type="submit"
                  >
                    Solve
                  </button>
                </div>
              </form>
              <div
                v-if="nearMerchant && gameState?.merchant_stock?.length"
                ref="merchantPanelRef"
                class="merchant-box"
                data-testid="merchant-shop-panel"
              >
                <p class="puzzle-title">
                  🛒 Goblin Baker Cart (Crumbs: {{ player?.crumbs || 0 }})
                </p>
                <div
                  v-for="offer in gameState.merchant_stock"
                  :key="offer.id"
                  class="merchant-row"
                >
                  <div class="merchant-info">
                    <strong>{{ offer.name }}</strong>
                    <small>{{ offer.description }}</small>
                  </div>
                  <button
                    :disabled="busy || offer.sold || (player?.crumbs || 0) < offer.cost"
                    class="arcade-btn btn-gold btn-sm"
                    type="button"
                    @click="sendAction({ type: 'buy', item: offer.id })"
                  >
                    {{ offer.sold ? 'SOLD' : offer.cost + 'c' }}
                  </button>
                </div>
              </div>
              <p class="legend-line">
                <span class="dot chest" /> Chest · <span class="dot shrine" /> Shrine · <span class="dot merchant" /> Baker · <span class="dot stairs" /> Stairs
              </p>
            </div>
          </div>

          <div class="hud-card">
            <p class="eyebrow">
              Cakes given to bots
            </p>
            <ul class="cake-attr-list">
              <li
                v-for="ac in attributed"
                :key="ac.role + ac.slice_id"
                class="cake-attr-item"
              >
                <span class="attr-role">{{ ac.role }}</span>
                <strong>{{ ac.title }}</strong>
                <small>Slice #{{ ac.seq }} · {{ ac.cake_name }}</small>
              </li>
            </ul>
          </div>

          <div class="hud-card">
            <p class="eyebrow">
              Combat &amp; Lore Log
            </p>
            <p
              v-if="notice"
              class="hud-notice"
            >
              {{ notice }}
            </p>
            <ul
              class="combat-log"
              data-testid="dungeon-log"
            >
              <li
                v-for="(line, idx) in recentLog"
                :key="idx"
              >
                {{ line }}
              </li>
            </ul>
          </div>
        </aside>
      </div>
      <!-- Slim fullscreen combat / event ticker -->
      <footer
        v-if="isFullscreen"
        class="fs-bottom-dock"
        data-testid="fullscreen-bottom-dock"
      >
        <div class="fs-dock-gear">
          <div class="fs-gear-pair">
            <div
              :class="['fs-gear-card', 'rarity-' + (player?.equipped_weapon?.rarity || 'common')]"
              :title="gearTooltip(player?.equipped_weapon, player?.weapon_name || 'Fists')"
            >
              <span class="gear-ico">⚔</span>
              <div class="gear-meta">
                <span class="gear-name">{{ player?.equipped_weapon?.name || player?.weapon_name || 'Fists' }}</span>
                <span class="gear-stat">ATK <strong>{{ player?.atk || 0 }}</strong></span>
              </div>
            </div>
            <div
              :class="['fs-gear-card', 'rarity-' + (player?.equipped_armor?.rarity || 'common')]"
              :title="gearTooltip(player?.equipped_armor, 'Oven Tunic')"
            >
              <span class="gear-ico">🛡</span>
              <div class="gear-meta">
                <span class="gear-name">{{ player?.equipped_armor?.name || 'Oven Tunic' }}</span>
                <span class="gear-stat">DEF <strong>{{ player?.def || 0 }}</strong></span>
              </div>
            </div>
          </div>
          <div
            v-if="player?.statuses?.length"
            class="fs-status-strip"
            data-testid="player-status-badges"
          >
            <span
              v-for="s in player.statuses"
              :key="s.kind"
              :class="['fs-status-chip', statusMeta(s).cls]"
            >
              {{ statusMeta(s).icon }} {{ statusMeta(s).label }} <b>{{ s.turns }}t</b>
            </span>
          </div>
        </div>

        <div class="fs-dock-combat">
          <button
            :class="['fs-burst-orb', { ready: burstReady }]"
            :disabled="busy || !burstReady"
            data-testid="fs-cake-burst-btn"
            title="Cake Burst [Space]: blast every foe within 2 tiles"
            type="button"
            @click="sendAction({ type: 'cake_burst' })"
          >
            <span
              :style="{ height: burstFillPct + '%' }"
              class="orb-fill"
            />
            <span class="orb-inner">
              <span class="orb-ico">{{ burstReady ? '💥' : burstCooldown }}</span>
              <kbd class="orb-key">SPC</kbd>
            </span>
          </button>

          <button
            :class="['fs-action-tile', 'heal-tile', { primed: healCount > 0 && hpPct < 75, empty: healCount === 0 }]"
            :disabled="busy || session.status !== 'active'"
            data-testid="fs-quick-heal-btn"
            title="Quick Heal [Q]: drink first tonic in belt"
            type="button"
            @click="quickHeal"
          >
            <kbd class="tile-key">Q</kbd>
            <span class="tile-ico">🧪</span>
            <span class="tile-lbl">Heal</span>
            <span class="tile-count">{{ healCount }}</span>
          </button>

          <div
            class="fs-belt-row"
            data-testid="quick-slot-belt"
          >
            <button
              v-for="(item, idx) in beltSlots"
              :key="idx"
              :class="['fs-belt-slot', { filled: Boolean(item), empty: !item }]"
              :disabled="busy || !item || session.status !== 'active'"
              :title="item ? (item.description || item.name) : 'Empty belt slot ' + (idx + 1)"
              type="button"
              @click="item && sendAction({ type: 'use_item', item: String(idx + 1) })"
            >
              <kbd class="tile-key">{{ idx + 1 }}</kbd>
              <span
                v-if="item"
                class="slot-ico"
              >{{ itemIcon(item) }}</span>
              <span
                v-if="item"
                class="slot-lbl"
              >{{ item.name }}</span>
              <span
                v-else
                class="slot-empty-dot"
              >·</span>
            </button>
          </div>

          <button
            :class="['fs-interact-pill', { active: interactActive }]"
            :disabled="busy || session.status !== 'active'"
            data-testid="fs-smart-interact-btn"
            title="Smart Interact [E]: stairs, Goblin Baker, shrine, secret wall, door, or search"
            type="button"
            @click="smartInteract"
          >
            <kbd class="tile-key">E</kbd>
            <span class="interact-verb">{{ interactHint }}</span>
          </button>
        </div>

        <div
          class="fs-dock-feed"
          data-testid="fullscreen-ticker"
        >
          <p
            v-if="notice"
            class="fs-feed-line notice"
          >
            {{ notice }}
          </p>
          <template v-if="recentLog.length">
            <p
              v-for="(line, idx) in recentLog.slice(0, notice ? 2 : 3)"
              :key="idx"
              :class="['fs-feed-line', logLineClass(line), { latest: idx === 0 && !notice, faded: idx === (notice ? 1 : 2) }]"
            >
              {{ line }}
            </p>
          </template>
          <p
            v-else-if="!notice"
            class="fs-feed-line"
          >
            {{ isTouch ? 'Joystick or swipe to move · Tap Burst / Heal / Act · Tap tiles to step' : 'WASD move · Space Cake Burst · Q heal · E interact · 1–5 belt · ? keys' }}
          </p>
        </div>
      </footer>


      <!-- Touch fullscreen: inventory & gear sheet (replaces the clipped bottom dock) -->
      <div
        v-if="isFullscreen && isTouch && gearOpen"
        class="gear-sheet-backdrop"
        data-testid="gear-sheet"
        @click.self="gearOpen = false"
      >
        <div
          aria-label="Gear and belt"
          aria-modal="true"
          class="gear-sheet"
          role="dialog"
        >
          <div class="gear-sheet-head">
            <strong>🎒 Gear &amp; Belt</strong>
            <button
              aria-label="Close gear"
              class="gear-sheet-close"
              data-testid="gear-sheet-close"
              type="button"
              @click="gearOpen = false"
            >
              ✕
            </button>
          </div>
          <div class="gear-sheet-equip">
            <div :class="['gear-sheet-card', 'rarity-' + (player?.equipped_weapon?.rarity || 'common')]">
              <span class="gear-ico">⚔</span>
              <div>
                <small>Weapon · ATK {{ player?.atk || 0 }}</small>
                <strong>{{ player?.equipped_weapon?.name || player?.weapon_name || 'Fists' }}</strong>
              </div>
            </div>
            <div :class="['gear-sheet-card', 'rarity-' + (player?.equipped_armor?.rarity || 'common')]">
              <span class="gear-ico">🛡</span>
              <div>
                <small>Armor · DEF {{ player?.def || 0 }}</small>
                <strong>{{ player?.equipped_armor?.name || 'Oven Tunic' }}</strong>
              </div>
            </div>
          </div>
          <p class="gear-sheet-stats">
            ❤ {{ player?.hp }}/{{ player?.max_hp }} · 🍪 {{ player?.crumbs || 0 }} · 🗝 {{ player?.keys || 0 }} · 🔦 {{ gameState?.torch_radius || 5 }} · ★ {{ session.score }} · Floor {{ gameState?.floor || 1 }}
          </p>
          <div
            v-if="player?.statuses?.length"
            class="gear-sheet-status"
          >
            <span
              v-for="stt in player.statuses"
              :key="stt.kind"
              :class="['fs-status-chip', statusMeta(stt).cls]"
            >{{ statusMeta(stt).icon }} {{ statusMeta(stt).label }} <b>{{ statusMeta(stt) && stt.turns }}t</b></span>
          </div>
          <p class="gear-sheet-label">
            Belt · tap an item to use it
          </p>
          <div class="gear-sheet-belt">
            <button
              v-for="(item, idx) in beltSlots"
              :key="idx"
              :disabled="busy || !item || session.status !== 'active' || isPaused"
              :class="['gear-belt-item', { empty: !item }]"
              :data-testid="'gear-belt-slot-' + (idx + 1)"
              type="button"
              @click="item && useBeltFromSheet(idx)"
            >
              <span class="slot-ico">{{ item ? itemIcon(item) : '·' }}</span>
              <span class="gear-belt-name">{{ item ? item.name : 'Empty slot ' + (idx + 1) }}</span>
              <span
                v-if="item"
                class="gear-belt-use"
              >Use</span>
            </button>
          </div>
          <p
            v-if="notice"
            class="gear-sheet-notice"
          >
            {{ notice }}
          </p>
        </div>
      </div>

      <!-- Pause overlay (manual, backgrounded, or orientation change) -->
      <div
        v-if="isPaused && session.status === 'active'"
        class="crypt-overlay pause-overlay"
        data-testid="pause-overlay"
        role="dialog"
        aria-modal="true"
        aria-label="Game paused"
      >
        <div class="pause-card">
          <p class="pause-kicker">
            {{ pauseReason === 'background' ? 'AUTO-PAUSED · APP BACKGROUNDED' : pauseReason === 'rotated' ? 'AUTO-PAUSED · SCREEN ROTATED' : 'PAUSED' }}
          </p>
          <h3>Sugar Crypt Paused</h3>
          <p class="pause-hint">
            {{ isTouch ? 'Joystick or swipe to move · Tap Burst / Heal / Interact · Tap tiles to step' : 'WASD / Arrows to move · Space Cake Burst · Q Heal · E Interact · P Resume' }}
          </p>
          <div class="pause-actions">
            <button
              class="arcade-btn btn-cyan pause-btn-lg"
              data-testid="resume-btn"
              type="button"
              @click="resumeGame"
            >
              ▶ Resume Run
            </button>
            <button
              class="arcade-btn btn-secondary pause-btn-lg"
              type="button"
              @click="toggleAudioMute"
            >
              {{ audioMuted ? '🔇 Unmute Music' : '🎵 Mute Music' }}
            </button>
            <button
              v-if="isFullscreen"
              class="arcade-btn btn-secondary pause-btn-lg"
              type="button"
              @click="resumeGame(); toggleFullscreen()"
            >
              ✕ Exit Fullscreen
            </button>
            <button
              class="arcade-btn btn-secondary pause-btn-lg"
              type="button"
              @click="resumeGame(); emit('exit')"
            >
              ⏏ Eject to Lobby
            </button>
          </div>
        </div>
      </div>

      <!-- Goblin Baker shop overlay: reachable with [E] in fullscreen, where the HUD sidebar is hidden -->
      <div
        v-if="shopOpen && nearMerchant && gameState?.merchant_stock?.length"
        class="crypt-overlay"
        data-testid="merchant-shop-overlay"
        @click.self="shopOpen = false"
      >
        <div
          aria-label="Goblin Baker Cart"
          class="crypt-dialog shop-dialog"
          role="dialog"
        >
          <header class="crypt-dialog-head">
            <strong>🛒 Goblin Baker Cart</strong>
            <span class="dialog-crumbs">Crumbs: {{ player?.crumbs || 0 }}</span>
            <button
              aria-label="Close shop"
              class="dialog-close"
              type="button"
              @click="shopOpen = false"
            >
              ✕ <kbd class="keycap">Esc</kbd>
            </button>
          </header>
          <div
            v-for="offer in gameState.merchant_stock"
            :key="offer.id"
            class="merchant-row"
          >
            <div class="merchant-info">
              <strong>{{ offer.name }}</strong>
              <small>{{ offer.description }}</small>
            </div>
            <button
              :disabled="busy || offer.sold || (player?.crumbs || 0) < offer.cost"
              class="arcade-btn btn-gold btn-sm"
              type="button"
              @click="sendAction({ type: 'buy', item: offer.id })"
            >
              {{ offer.sold ? 'SOLD' : offer.cost + 'c' }}
            </button>
          </div>
        </div>
      </div>

      <!-- Controls reference overlay -->
      <div
        v-if="showKeymap"
        class="crypt-overlay"
        data-testid="keymap-overlay"
        @click.self="showKeymap = false"
      >
        <div
          aria-label="Sugar Crypt controls"
          aria-modal="true"
          class="crypt-dialog keymap-dialog"
          role="dialog"
        >
          <header class="crypt-dialog-head">
            <strong>⌨️ SUGAR CRYPT CONTROLS</strong>
            <button
              aria-label="Close controls"
              class="dialog-close"
              data-testid="keymap-close-btn"
              type="button"
              @click="showKeymap = false"
            >
              ✕ <kbd class="keycap">Esc</kbd>
            </button>
          </header>
          <div class="keymap-grid">
            <section class="keymap-group">
              <h4>Movement</h4>
              <p><kbd class="keycap">W</kbd><kbd class="keycap">A</kbd><kbd class="keycap">S</kbd><kbd class="keycap">D</kbd> Move · bump to attack, crack secrets, unlock doors</p>
              <p><kbd class="keycap">↑</kbd><kbd class="keycap">←</kbd><kbd class="keycap">↓</kbd><kbd class="keycap">→</kbd> Move (alternate)</p>
              <p><kbd class="keycap">F</kbd> <span class="keymap-alt">or <kbd class="keycap">.</kbd></span> Wait / pass a turn</p>
            </section>
            <section class="keymap-group">
              <h4>Combat &amp; Belt</h4>
              <p><kbd class="keycap wide">Space</kbd> Cake Burst (2-tile blast)</p>
              <p><kbd class="keycap">Q</kbd> Quick Heal (first tonic in belt)</p>
              <p><kbd class="keycap">1</kbd><kbd class="keycap">2</kbd><kbd class="keycap">3</kbd><kbd class="keycap">4</kbd><kbd class="keycap">5</kbd> Use belt slot</p>
            </section>
            <section class="keymap-group">
              <h4>Exploration</h4>
              <p><kbd class="keycap">E</kbd> Smart Interact: {{ interactHint.toLowerCase() }} right now</p>
              <p class="keymap-sub">
                Stairs → descend · Baker → shop · Shrine → gamble (press twice) · secret wall / locked door → open · else search
              </p>
              <p><kbd class="keycap">R</kbd> Search for secret walls</p>
              <p><kbd class="keycap wide">Enter</kbd> Descend on stairs <span class="keymap-alt">&gt;</span></p>
            </section>
            <section class="keymap-group">
              <h4>View &amp; Audio</h4>
              <p><kbd class="keycap wide">Tab</kbd> Minimap</p>
              <p><kbd class="keycap">G</kbd> Fullscreen · <kbd class="keycap wide">Esc</kbd> Close / exit</p>
              <p><kbd class="keycap">M</kbd> Mute SFX · <kbd class="keycap">L</kbd> Lore</p>
              <p><kbd class="keycap">?</kbd> <span class="keymap-alt">or <kbd class="keycap">H</kbd></span> This controls legend</p>
            </section>
          </div>
          <p class="keymap-foot">
            Left hand stays on WASD: belt <kbd class="keycap">1</kbd>–<kbd class="keycap">5</kbd> sits right above, <kbd class="keycap wide">Space</kbd> under your thumb.
          </p>
        </div>
      </div>
      <div
        v-if="!isFullscreen"
        class="floor-note-bar"
        data-testid="floor-note-bar"
      >
        <input
          v-model="noteInput"
          class="arcade-input floor-note-input"
          data-testid="floor-note-input"
          maxlength="80"
          placeholder="Etch a Dark Souls floor note on this tile (e.g. Watch the Oven Vent!)"
          type="text"
          @keydown.enter.stop="onLeaveNote"
        >
        <button
          class="arcade-btn btn-secondary btn-sm"
          data-testid="leave-floor-note-btn"
          :disabled="!noteInput.trim()"
          type="button"
          @click="onLeaveNote"
        >
          📜 Leave Floor Note
        </button>
      </div>
    </section>
  </Teleport>
</template>

<style scoped>
.sugar-crypt {
  display: grid;
  gap: 0.9rem;
}
.sugar-crypt.is-fullscreen,
.sugar-crypt:fullscreen {
  position: fixed;
  inset: 0;
  z-index: 80;
  width: 100vw;
  height: 100vh;
  width: 100dvw;
  height: 100dvh;
  max-width: none;
  max-height: none;
  margin: 0;
  padding: 0;
  gap: 0;
  background: #0c0710;
  display: flex;
  flex-direction: column;
  align-items: stretch;
  justify-content: flex-start;
  overflow: hidden;
  box-sizing: border-box;
}
.fs-topbar {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.6rem;
  height: 2.625rem;
  padding: 0.25rem 0.75rem;
  background: linear-gradient(180deg, #1c1124, #140b1b);
  border-bottom: 0.125rem solid var(--ui-border);
  box-sizing: border-box;
  overflow: hidden;
}
.fs-ticker {
  flex: 0 0 auto;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 0.0625rem;
  min-height: 2.125rem;
  max-height: 3.125rem;
  padding: 0.1875rem 0.875rem;
  background: #140b1b;
  border-top: 0.125rem solid var(--ui-border);
  box-sizing: border-box;
  overflow: hidden;
}
.fs-ticker-line {
  margin: 0;
  font-family: var(--font-sans);
  font-size: clamp(0.72rem, 0.8vw, 1.05rem);
  line-height: 1.3;
  color: #b9a6c2;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.fs-ticker-line.latest { color: #fff5e8; }
.fs-ticker-line.notice { color: #fb7185; font-weight: 700; }
.canvas-fit { display: contents; }
.is-fullscreen .canvas-fit {
  display: flex;
  flex: 1 1 auto;
  align-items: center;
  justify-content: center;
  width: 100%;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
}
.game-topbar {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 0.75rem;
}
.topbar-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
}
.story-banner,
.lore-toast {
  background: #231530;
  color: #fff5e8;
  border: 0.125rem solid var(--ui-border);
  border-radius: 0.625rem;
  padding: 0.6rem 0.9rem;
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 0.65rem;
  font-size: 0.84rem;
}
.story-actions {
  display: flex;
  gap: 0.6rem;
}
.mini-link {
  background: transparent;
  color: #ffd24d;
  border: 0.0625rem solid var(--ui-border);
  border-radius: 0.375rem;
  padding: 0.2rem 0.5rem;
  font-size: 0.76rem;
  font-weight: 700;
  cursor: pointer;
}
.crypt-layout {
  display: grid;
  grid-template-columns: minmax(0, 1.4fr) minmax(17rem, 0.8fr);
  gap: 1rem;
  align-items: start;
}
.crypt-layout.fs-layout {
  display: flex;
  flex: 1 1 auto;
  width: 100%;
  min-height: 0;
}
@media (max-width: 900px) {
  .crypt-layout {
    grid-template-columns: 1fr;
  }
}
.canvas-stage {
  position: relative;
  background: #120b16;
  border: 0.1875rem solid var(--ui-border);
  border-radius: 0.875rem;
  padding: 0.85rem;
  box-shadow: var(--ui-card-shadow);
  display: grid;
  gap: 0.85rem;
  justify-items: center;
  width: 100%;
}
.is-fullscreen .canvas-stage {
  flex: 1 1 auto;
  width: 100%;
  height: 100%;
  min-height: 0;
  padding: 0.25rem 0.375rem;
  border: 0;
  border-radius: 0;
  box-shadow: none;
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 0.375rem;
  box-sizing: border-box;
  overflow: hidden;
}
.is-fullscreen .controls-dock {
  flex: 0 0 auto;
  padding: 0.125rem 0.375rem;
}
.is-fullscreen .gameover-banner {
  position: absolute;
  left: 50%;
  bottom: 0.75rem;
  transform: translateX(-50%);
  width: min(45rem, 92%);
  z-index: 6;
  box-shadow: var(--ui-card-shadow);
}
.fs-hud-pills,
.fs-btn-pills {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
  pointer-events: auto;
}
.fs-pill {
  background: rgba(18, 11, 22, 0.86);
  color: #fff5e8;
  border: 0.09375rem solid var(--ui-border);
  border-radius: 6.1875rem;
  padding: 0.25rem 0.65rem;
  font-family: var(--font-sans);
  font-size: 0.78rem;
  font-weight: 800;
}
.fs-pill.gold {
  border-color: var(--ui-border);
  color: #ffd24d;
}
.fs-topbar .fs-pill,
.fs-topbar .fs-toggle-btn {
  font-size: clamp(0.72rem, 0.78vw, 1.05rem);
  white-space: nowrap;
}
.fs-pill.hp { border-color: var(--ui-border); color: #bbf7d0; }
.fs-pill.diff-casual { border-color: var(--ui-border); }
.fs-pill.diff-nightmare { border-color: var(--ui-border); color: #fce7f3; }
.fs-pill.diff-burnt_batch { border-color: var(--ui-border); color: #fee2e2; }
.fs-pill.gear {
  max-width: 18vw;
  overflow: hidden;
  text-overflow: ellipsis;
}
.fs-topbar .fs-hud-pills,
.fs-topbar .fs-btn-pills {
  flex-wrap: nowrap;
  min-width: 0;
}
.fs-topbar .fs-hud-pills { overflow: hidden; }
.fs-toggle-btn {
  background: rgba(24, 16, 32, 0.9);
  color: #fff5e8;
  border: 0.09375rem solid var(--ui-border);
  border-radius: 6.1875rem;
  padding: 0.3rem 0.75rem;
  font-size: 0.76rem;
  font-weight: 800;
  cursor: pointer;
}
.fs-toggle-btn.accent {
  background: #ff4d8d;
  color: #120b16;
  border-color: var(--ui-border);
}
.crypt-canvas {
  width: 100%;
  max-width: 100%;
  height: auto;
  image-rendering: pixelated;
  border: 0.125rem solid var(--ui-border);
  border-radius: 0.5rem;
  background: #120b16;
  cursor: pointer;
}
.crypt-canvas.fs-canvas {
  display: block;
  flex: 0 0 auto;
  max-width: none;
  max-height: none;
  width: auto;
  height: auto;
  object-fit: contain;
  image-rendering: pixelated;
  image-rendering: crisp-edges;
}
/* Retry / continue buttons on end-of-run banners: cream fill, dark plum ink (>= 14:1) in every theme and layout. */
.gameover-banner .arcade-btn,
.is-fullscreen .gameover-banner .arcade-btn {
  background: #fffdf9;
  color: #18111c;
  border-color: var(--ui-border);
}

.gameover-banner {
  width: 100%;
  background: #ff4d8d;
  color: #18111c;
  padding: 0.65rem 0.9rem;
  border-radius: 0.5rem;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 0.75rem;
}
.controls-dock {
  width: 100%;
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 1.25rem;
  padding: 0.35rem 0.25rem 0.15rem;
}
.nes-dpad {
  display: grid;
  grid-template-columns: repeat(3, 2.625rem);
  grid-template-rows: repeat(3, 2.625rem);
  gap: 0.375rem;
}
.dpad-key {
  width: 2.625rem;
  height: 2.625rem;
  display: grid;
  place-items: center;
  background: #2b1d34;
  color: #fff5e8;
  border: 0.125rem solid var(--ui-border);
  border-radius: 0.5rem;
  box-shadow: var(--ui-card-shadow);
  font-size: 0.95rem;
  font-weight: 800;
  cursor: pointer;
  transition: transform 60ms ease, background 100ms ease;
}
.dpad-key:hover {
  background: #ff4d8d;
  color: #120b16;
  border-color: var(--ui-border);
}
.dpad-key:active {
  transform: translateY(0.125rem);
  box-shadow: var(--ui-card-shadow);
}
.dpad-key.up { grid-column: 2; grid-row: 1; }
.dpad-key.left { grid-column: 1; grid-row: 2; }
.dpad-key.center { grid-column: 2; grid-row: 2; background: #1d1224; color: #cbbad0; font-size: 0.75rem; }
.dpad-key.right { grid-column: 3; grid-row: 2; }
.dpad-key.down { grid-column: 2; grid-row: 3; }
.action-cluster {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.6rem;
}
.mini-toggle {
  background: transparent;
  color: #cbbad0;
  border: 0.09375rem dashed var(--ui-border);
  border-radius: 0.5rem;
  padding: 0.3rem 0.6rem;
  font-size: 0.76rem;
  font-weight: 700;
  cursor: pointer;
}
.crypt-hud {
  display: grid;
  gap: 0.75rem;
}
.hud-card {
  background: var(--surface);
  border: 0.15625rem solid var(--ui-border);
  border-radius: 0.75rem;
  padding: 0.8rem;
  box-shadow: var(--ui-card-shadow);
  display: grid;
  gap: 0.45rem;
}
.hud-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 0.5rem;
}
.hud-sub {
  font-size: 0.85rem;
  color: var(--muted);
}
.hp-label {
  font-size: 0.85rem;
  font-weight: 700;
}
.hp-track {
  height: 0.75rem;
  background: var(--surface-alt);
  border: 0.125rem solid var(--ui-border);
  border-radius: 6.1875rem;
  overflow: hidden;
  margin-bottom: 0.4rem;
}
.hp-fill {
  height: 100%;
  background: linear-gradient(90deg, #ff4d8d, #4ade80);
  transition: width 150ms ease;
}
.stat-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.3rem;
  font-size: 0.82rem;
  font-weight: 700;
}
.weapon-line {
  font-size: 0.84rem;
  margin-top: 0.25rem;
}
.legend-line {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.35rem;
  font-size: 0.74rem;
  color: var(--muted);
  margin-top: 0.2rem;
}
.dot {
  display: inline-block;
  width: 0.5625rem;
  height: 0.5625rem;
  border-radius: 0.125rem;
}
.dot.chest { background: #ffd24d; }
.dot.shrine { background: #4ade80; }
.dot.lore { background: #c084fc; }
.dot.stairs { background: #38bdf8; }
.cake-attr-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 0.35rem;
}
.cake-attr-item {
  display: grid;
  font-size: 0.8rem;
  padding: 0.35rem 0.5rem;
  border-radius: 0.5rem;
  background: var(--surface-alt);
  border: 0.09375rem solid var(--ui-border);
}
.attr-role {
  font-size: 0.68rem;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--pink-text);
  font-weight: 800;
}
.combat-log {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 0.3rem;
  font-size: 0.8rem;
  max-height: 12.5rem;
  overflow-y: auto;
}
.combat-log li {
  border-left: 0.1875rem solid var(--ui-border);
  padding-left: 0.45rem;
}
.hud-notice {
  color: var(--bad-border);
  font-size: 0.82rem;
  font-weight: 700;
}
.rarity-tag {
  font-size: 0.62rem;
  font-weight: 800;
  padding: 0.08rem 0.35rem;
  border-radius: 0.25rem;
  margin-right: 0.25rem;
}
.rarity-tag.common { background: #e2e8f0; color: #334155; }
.rarity-tag.magic { background: #0284c7; color: #f0f9ff; }
.rarity-tag.legendary { background: #ca8a04; color: #fefce8; }
.puzzle-box {
  margin-top: 0.55rem;
  padding: 0.5rem 0.6rem;
  border-radius: 0.5rem;
  background: #0f172a;
  border: 0.09375rem solid var(--ui-border);
  color: #e0f2fe;
}
.puzzle-title {
  margin: 0 0 0.25rem;
  font-size: 0.72rem;
  font-weight: 800;
  color: #7dd3fc;
}
.puzzle-prompt {
  margin: 0 0 0.4rem;
  font-size: 0.72rem;
  line-height: 1.3;
}
.puzzle-row {
  display: flex;
  gap: 0.35rem;
}
.puzzle-input::placeholder {
  color: #cbd5e1;
  opacity: 1;
}

.puzzle-input {
  flex: 1;
  background: #1e293b;
  border: 0.0625rem solid var(--ui-border);
  color: #f8fafc;
  border-radius: 0.375rem;
  padding: 0.25rem 0.45rem;
  font-size: 0.75rem;
}
.floor-note-bar { display: flex; gap: 0.5rem; margin-top: 0.5rem; align-items: center; }
.floor-note-input { flex: 1; min-width: 0; font-family: var(--font-sans); font-size: 0.84rem; }
.hc-badge { display: inline-block; margin-left: 0.45rem; padding: 0.16rem 0.58rem; border-radius: 62.4375rem; background: #be123c; border: 0.0625rem solid var(--ui-border); color: #fff1f2; font-weight: 700; font-size: 0.7rem; letter-spacing: 0.03em; }
.burnt-epitaph { background: linear-gradient(135deg, #450a0a, #7f1d1d); border-color: var(--ui-border); color: #ffe4e6; }
.epitaph-text { margin: 0.35rem 0 0; font-size: 0.78rem; color: #fecdd3; font-style: italic; }
.diff-badge { display: inline-block; margin-left: 0.5rem; padding: 0.0625rem 0.375rem; border: 0.0625rem solid var(--ui-border); border-radius: 0.25rem; font-family: var(--font-sans); font-size: 0.625rem; letter-spacing: 0.06em; color: #dbeafe; background: #1e3a5f; }
.diff-badge.diff-casual { border-color: var(--ui-border); color: #dcfce7; background: #14532d; }
.diff-badge.diff-nightmare { border-color: var(--ui-border); color: #fce7f3; background: #581c3f; }
.diff-badge.diff-burnt_batch { border-color: var(--ui-border); color: #fee2e2; background: #5f1e1e; }
/* Pink game-over banner: dark ink. Dark banners (victory, burnt batch, fullscreen) override to gold below. */
.gameover-difficulty { margin: 0.25rem 0 0; font-family: var(--font-sans); font-size: 0.75rem; color: #18111c; }
.victory-banner .gameover-difficulty,
.burnt-epitaph .gameover-difficulty,
.is-fullscreen .gameover-banner .gameover-difficulty { color: #fcd34d; }

.quick-belt {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
  margin-top: 0.45rem;
}
.belt-slot {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.32rem 0.55rem;
  border-radius: 0.5rem;
  border: 0.0625rem solid var(--ui-border);
  background: rgba(24, 15, 36, 0.92);
  color: #f8fafc;
  font-size: 0.78rem;
  cursor: pointer;
}
.belt-slot:hover:not(:disabled) {
  border-color: var(--ui-border);
  background: rgba(45, 28, 66, 0.95);
}
.belt-slot:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.belt-key {
  display: inline-grid;
  place-items: center;
  width: 1.15rem;
  height: 1.15rem;
  border-radius: 0.25rem;
  background: rgba(250, 204, 21, 0.2);
  color: #facc15;
  font-weight: 700;
  font-size: 0.7rem;
}
.belt-name {
  max-width: 8.75rem;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.status-row {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
  margin-top: 0.35rem;
}
.status-pill {
  padding: 0.16rem 0.45rem;
  border-radius: 62.4375rem;
  font-size: 0.72rem;
  font-weight: 700;
  border: 0.0625rem solid var(--ui-border);
  background: rgba(15, 23, 42, 0.85);
}
.st-burn { color: #fb923c; border-color: var(--ui-border); }
.st-chill { color: #38bdf8; border-color: var(--ui-border); }
.st-poison { color: #a3e635; border-color: var(--ui-border); }
.st-shield { color: #7dd3fc; border-color: var(--ui-border); }
.st-rush { color: #f472b6; border-color: var(--ui-border); }
.st-torch { color: #fde047; border-color: var(--ui-border); }
.rarity-tag.rare {
  background: rgba(168, 85, 247, 0.22);
  color: #d8b4fe;
  border-color: var(--ui-border);
}
.merchant-box {
  margin-top: 0.55rem;
  padding: 0.55rem;
  border-radius: 0.625rem;
  border: 0.0625rem solid var(--ui-border);
  background: rgba(6, 78, 59, 0.28);
  display: grid;
  gap: 0.4rem;
}
.merchant-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}
.merchant-info {
  display: grid;
  font-size: 0.78rem;
}
.merchant-info small {
  color: #cbd5e1;
  font-size: 0.7rem;
}
.victory-choice-banner {
  margin-top: 0.6rem;
  padding: 0.75rem 0.9rem;
  border-radius: 0.75rem;
  border: 0.125rem solid var(--ui-border);
  background: linear-gradient(135deg, rgba(120, 53, 15, 0.85), rgba(30, 27, 75, 0.92));
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.7rem;
}
.victory-choice-actions {
  display: flex;
  gap: 0.5rem;
  flex-wrap: wrap;
}
.victory-banner {
  border-color: var(--ui-border);
  background: linear-gradient(135deg, #713f12, #172554);
  color: #fff5e8;
}
.dot.merchant {
  background: #10b981;
}
.keycap {
  display: inline-grid;
  place-items: center;
  min-width: 1.25rem;
  height: 1.25rem;
  padding: 0 0.3rem;
  margin: 0 0.0625rem;
  border-radius: 0.25rem;
  border: 0.09375rem solid var(--ui-border);
  border-bottom-width: 0.1875rem;
  background: #1d1224;
  color: #fde68a;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 0.68rem;
  font-weight: 800;
  line-height: 1;
  vertical-align: middle;
}
.keycap.wide { min-width: 2.4rem; }
.btn-note { opacity: 0.7; font-size: 0.68rem; font-weight: 600; }
.wasd-pad .dpad-key { font-family: var(--font-sans); letter-spacing: 0.02em; }
.wasd-pad .dpad-key.center { font-size: 0.85rem; color: #fde68a; }
.merchant-box.shop-flash { box-shadow: var(--ui-card-shadow); transition: box-shadow 200ms ease; }
.crypt-overlay {
  position: absolute;
  inset: 0;
  z-index: 20;
  display: grid;
  place-items: center;
  padding: 1rem;
  background: rgba(6, 4, 12, 0.72);
}
.sugar-crypt { position: relative; }
.crypt-dialog {
  width: min(40rem, 96%);
  max-height: 92%;
  overflow: auto;
  padding: 0.9rem 1rem 1rem;
  border-radius: 0.75rem;
  border: 0.15625rem solid var(--ui-border);
  background: linear-gradient(160deg, #241631, #120b1c);
  color: #fff5e8;
  box-shadow: var(--ui-floating-shadow);
  display: grid;
  gap: 0.6rem;
}
.shop-dialog { width: min(28.75rem, 96%); border-color: var(--ui-border); }
.crypt-dialog-head {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  font-family: var(--font-sans);
  letter-spacing: 0.04em;
}
.crypt-dialog-head strong { flex: 1; }
.dialog-crumbs { color: #6ee7b7; font-weight: 700; font-size: 0.82rem; }
.dialog-close {
  background: transparent;
  color: #cbbad0;
  border: 0.09375rem solid var(--ui-border);
  border-radius: 0.5rem;
  padding: 0.2rem 0.5rem;
  font-size: 0.76rem;
  cursor: pointer;
}
.keymap-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.6rem;
}
.keymap-group {
  padding: 0.55rem 0.65rem;
  border-radius: 0.625rem;
  border: 0.0625rem solid var(--ui-border);
  background: rgba(12, 8, 20, 0.6);
  display: grid;
  gap: 0.35rem;
  align-content: start;
}
.keymap-group h4 {
  margin: 0 0 0.1rem;
  font-size: 0.74rem;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: #ff8fbd;
}
.keymap-group p { margin: 0; font-size: 0.8rem; line-height: 1.45; }
.keymap-sub { color: #cbbad0; font-size: 0.72rem !important; }
.keymap-alt { color: #cbbad0; font-size: 0.74rem; }
.keymap-foot { margin: 0; font-size: 0.74rem; color: #cbbad0; }
@media (max-width: 640px) {
  .keymap-grid { grid-template-columns: 1fr; }
}

/* =====================================================================
   CINEMA-GRADE FULLSCREEN STAGE, BIOME ATMOSPHERE & DIABLO/HADES HUD
   ===================================================================== */
.sugar-crypt.is-fullscreen {
  background:
    radial-gradient(ellipse 75% 68% at 50% 48%, rgba(92, 54, 126, 0.28) 0%, rgba(22, 13, 32, 0.92) 58%, #09060e 100%);
  padding: 0;
  gap: 0;
  transition: background 0.6s ease;
}
.sugar-crypt.is-fullscreen.biome-caramel {
  background:
    radial-gradient(ellipse 75% 68% at 50% 48%, rgba(164, 92, 36, 0.3) 0%, rgba(28, 17, 11, 0.94) 58%, #0c0705 100%);
}
.sugar-crypt.is-fullscreen.biome-sourdough {
  background:
    radial-gradient(ellipse 75% 68% at 50% 48%, rgba(145, 116, 54, 0.26) 0%, rgba(26, 22, 14, 0.94) 58%, #0b0906 100%);
}
.sugar-crypt.is-fullscreen.biome-oven_core,
.sugar-crypt.is-fullscreen.biome-burnt_batch {
  background:
    radial-gradient(ellipse 75% 68% at 50% 48%, rgba(185, 38, 48, 0.34) 0%, rgba(30, 10, 14, 0.94) 58%, #0d0406 100%);
}
.sugar-crypt.is-fullscreen.biome-astral_meringue {
  background:
    radial-gradient(ellipse 75% 68% at 50% 48%, rgba(70, 96, 198, 0.3) 0%, rgba(13, 17, 36, 0.94) 58%, #060812 100%);
}
.sugar-crypt.is-fullscreen.is-boss-floor {
  background:
    radial-gradient(ellipse 75% 68% at 50% 48%, rgba(217, 119, 6, 0.28) 0%, rgba(127, 29, 29, 0.35) 36%, rgba(18, 8, 14, 0.96) 70%, #090306 100%);
}

.fs-danger-vignette {
  position: fixed;
  inset: 0;
  pointer-events: none;
  z-index: 4;
  box-shadow: var(--ui-card-shadow);
  animation: lowHpPulse 1.4s ease-in-out infinite;
}
@keyframes lowHpPulse {
  0%, 100% { opacity: 0.35; }
  50% { opacity: 0.85; }
}

.is-fullscreen .fs-topbar {
  flex: 0 0 auto;
  display: grid;
  grid-template-columns: auto 1fr auto;
  align-items: center;
  gap: 0.75rem;
  height: 3rem;
  padding: 0 0.85rem;
  background: linear-gradient(180deg, rgba(17, 12, 26, 0.94) 0%, rgba(11, 8, 18, 0.88) 100%);
  border-bottom: 0.0625rem solid var(--ui-border);
  box-shadow: var(--ui-card-shadow);
  z-index: 5;
}
.fs-vitals-cluster,
.fs-telemetry-cluster,
.fs-util-cluster {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  min-width: 0;
}
.fs-telemetry-cluster {
  justify-content: center;
  overflow: hidden;
}
.fs-lvl-emblem {
  display: inline-flex;
  align-items: baseline;
  gap: 0.22rem;
  padding: 0.2rem 0.55rem;
  border-radius: 0.4375rem;
  background: linear-gradient(180deg, rgba(255, 210, 77, 0.18), rgba(180, 118, 20, 0.14));
  border: 0.0625rem solid var(--ui-border);
  font-family: var(--font-sans);
  color: #fde68a;
  box-shadow: var(--ui-card-shadow);
}
.fs-lvl-emblem.lvl-flash {
  animation: lvlFlash 1.1s ease;
}
@keyframes lvlFlash {
  0% { box-shadow: 0 0 0 0 rgba(255, 210, 77, 0.9); background: #ffd24d; color: #120b16; }
  100% { box-shadow: 0 0 1.375rem 0.375rem rgba(255, 210, 77, 0); }
}
.fs-lvl-tag {
  font-size: 0.62rem;
  font-weight: 800;
  opacity: 0.8;
  letter-spacing: 0.06em;
}
.fs-lvl-num {
  font-size: 0.88rem;
  font-weight: 900;
}
.fs-bar-block {
  position: relative;
}
.fs-bar-track {
  position: relative;
  width: 10.25rem;
  height: 1.375rem;
  border-radius: 0.375rem;
  background: #140d1d;
  border: 0.0625rem solid var(--ui-border);
  overflow: hidden;
  box-shadow: var(--ui-card-shadow);
}
.fs-bar-track.xp {
  width: 7rem;
  height: 1.25rem;
}
.fs-hp-trail {
  position: absolute;
  inset: 0 auto 0 0;
  background: linear-gradient(90deg, #fef08a, #ffffff);
  transition: width 0.55s cubic-bezier(0.22, 1, 0.36, 1);
}
.fs-hp-fill {
  position: absolute;
  inset: 0 auto 0 0;
  background: linear-gradient(180deg, #4ade80 0%, #16a34a 100%);
  transition: width 0.16s ease-out;
}
.fs-hp-block.low-hp .fs-hp-fill {
  background: linear-gradient(180deg, #fb7185 0%, #dc2626 100%);
  animation: lowHpBarPulse 0.8s ease-in-out infinite;
}
@keyframes lowHpBarPulse {
  0%, 100% { filter: brightness(1); }
  50% { filter: brightness(1.35); }
}
.fs-xp-fill {
  position: absolute;
  inset: 0 auto 0 0;
  background: linear-gradient(90deg, #0284c7, #38bdf8, #a78bfa);
  transition: width 0.25s ease-out;
}
.fs-bar-text {
  position: relative;
  z-index: 2;
  display: flex;
  align-items: center;
  justify-content: center;
  height: 100%;
  font-family: var(--font-sans);
  font-size: 0.72rem;
  font-weight: 800;
  color: #fffaf2;
  text-shadow: 0 0.0625rem 0.125rem rgba(0, 0, 0, 0.9);
  letter-spacing: 0.02em;
}
.fs-floor-chip {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.22rem 0.65rem;
  border-radius: 0.4375rem;
  background: rgba(255, 255, 255, 0.05);
  border: 0.0625rem solid var(--ui-border);
  font-family: var(--font-sans);
  font-size: 0.76rem;
  color: #f5e6cc;
  white-space: nowrap;
}
.fs-biome-sep {
  opacity: 0.85;
}
.fs-biome-name {
  text-transform: uppercase;
  letter-spacing: 0.05em;
  font-weight: 700;
  color: #e7cfa0;
}
.fs-diff-chip {
  padding: 0.2rem 0.55rem;
  border-radius: 0.375rem;
  font-family: var(--font-sans);
  font-size: 0.68rem;
  font-weight: 800;
  letter-spacing: 0.04em;
  background: rgba(20, 14, 30, 0.85);
  border: 0.0625rem solid var(--ui-border);
  color: #e2e8f0;
  white-space: nowrap;
}
.fs-diff-chip.diff-casual { border-color: var(--ui-border); color: #bbf7d0; }
.fs-diff-chip.diff-nightmare { border-color: var(--ui-border); color: #fbcfe8; }
.fs-diff-chip.diff-burnt_batch { border-color: var(--ui-border); color: #fecaca; }

.fs-res-group {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
}
.fs-res-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.22rem;
  padding: 0.2rem 0.5rem;
  border-radius: 0.375rem;
  background: rgba(16, 12, 24, 0.82);
  border: 0.0625rem solid var(--ui-border);
  font-family: var(--font-sans);
  font-size: 0.74rem;
  font-weight: 800;
  color: #f3e8ff;
  white-space: nowrap;
}
.fs-res-pill.score {
  border-color: var(--ui-border);
  color: #ffd24d;
  background: rgba(255, 210, 77, 0.08);
}
.res-ico {
  font-size: 0.76rem;
}

.fs-icon-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.26rem;
  padding: 0.28rem 0.55rem;
  border-radius: 0.4375rem;
  background: rgba(255, 255, 255, 0.05);
  border: 0.0625rem solid var(--ui-border);
  color: #e6dcf0;
  font-family: var(--font-sans);
  font-size: 0.72rem;
  font-weight: 700;
  cursor: pointer;
  white-space: nowrap;
  transition: background 0.15s ease, border-color 0.15s ease, color 0.15s ease;
}
.fs-icon-btn:hover {
  background: rgba(217, 175, 98, 0.16);
  border-color: var(--ui-border);
  color: #fff7e6;
}
.fs-icon-btn.active {
  background: rgba(56, 189, 248, 0.16);
  border-color: var(--ui-border);
  color: #bae6fd;
}
.fs-icon-btn.muted {
  opacity: 0.58;
}
.fs-icon-btn.exit-btn {
  border-color: var(--ui-border);
  color: #fecdd3;
}
.fs-icon-btn.exit-btn:hover {
  background: rgba(244, 63, 94, 0.22);
  border-color: var(--ui-border);
  color: #ffffff;
}

.is-fullscreen .canvas-stage {
  background: transparent;
  padding: 0.375rem 0.625rem 0.25rem;
  gap: 0;
}
.canvas-bezel {
  position: relative;
  width: 100%;
  max-width: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
}
.canvas-bezel.fs-bezel {
  padding: 0.375rem;
  border-radius: 0.75rem;
  background: linear-gradient(145deg, #271b33 0%, #140e1c 50%, #24182f 100%);
  border: 0.125rem solid var(--ui-border);
  box-shadow:
    var(--ui-card-shadow);
}
.canvas-bezel.fs-bezel .crypt-canvas.fs-canvas {
  border: 0.0625rem solid var(--ui-border);
  border-radius: 0.375rem;
}

.fs-floor-banner {
  position: absolute;
  top: 16%;
  left: 50%;
  transform: translateX(-50%);
  pointer-events: none;
  z-index: 6;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.22rem;
  padding: 0.65rem 2.2rem;
  background: linear-gradient(90deg, rgba(10, 6, 18, 0) 0%, rgba(12, 8, 22, 0.88) 22%, rgba(12, 8, 22, 0.88) 78%, rgba(10, 6, 18, 0) 100%);
  text-align: center;
}
.floor-banner-rule {
  width: 11.25rem;
  height: 0.0625rem;
  background: linear-gradient(90deg, transparent, rgba(255, 210, 77, 0.85), transparent);
}
.floor-banner-kicker {
  margin: 0;
  font-family: var(--font-sans);
  font-size: 0.74rem;
  font-weight: 800;
  letter-spacing: 0.28em;
  color: #ffd24d;
  text-shadow: 0 0.125rem 0.375rem rgba(0, 0, 0, 0.9);
}
.floor-banner-title {
  margin: 0;
  font-family: var(--font-sans);
  font-size: 1.35rem;
  font-weight: 900;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: #fff7e6;
  text-shadow: 0 0.125rem 0.625rem rgba(0, 0, 0, 0.95);
}
.floor-banner-fade-enter-active {
  transition: opacity 0.28s ease, transform 0.28s ease;
}
.floor-banner-fade-leave-active {
  transition: opacity 0.45s ease, transform 0.45s ease;
}
.floor-banner-fade-enter-from,
.floor-banner-fade-leave-to {
  opacity: 0;
  transform: translate(-50%, -0.5rem);
}

.fs-bottom-dock {
  flex: 0 0 auto;
  display: grid;
  grid-template-columns: minmax(13.75rem, 1fr) auto minmax(15.625rem, 1.15fr);
  align-items: center;
  gap: 0.85rem;
  min-height: 5.125rem;
  padding: 0.45rem 0.9rem 0.5rem;
  background: linear-gradient(180deg, rgba(14, 10, 22, 0.9) 0%, rgba(9, 6, 15, 0.97) 100%);
  border-top: 0.0625rem solid var(--ui-border);
  box-shadow: var(--ui-card-shadow);
  z-index: 5;
}

.fs-dock-gear {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
  min-width: 0;
}
.fs-gear-pair {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.4rem;
}
.fs-gear-card {
  display: flex;
  align-items: center;
  gap: 0.42rem;
  padding: 0.32rem 0.5rem;
  border-radius: 0.5rem;
  background: rgba(24, 17, 36, 0.88);
  border: 0.09375rem solid var(--ui-border);
  min-width: 0;
}
.fs-gear-card.rarity-magic {
  border-color: var(--ui-border);
  box-shadow: var(--ui-card-shadow);
}
.fs-gear-card.rarity-rare {
  border-color: var(--ui-border);
  box-shadow: var(--ui-card-shadow);
}
.fs-gear-card.rarity-legendary {
  border-color: var(--ui-border);
  box-shadow: var(--ui-card-shadow);
}
.gear-ico {
  font-size: 0.92rem;
  flex: 0 0 auto;
}
.gear-meta {
  display: flex;
  flex-direction: column;
  min-width: 0;
  line-height: 1.15;
}
.gear-name {
  font-family: var(--font-sans);
  font-size: 0.7rem;
  font-weight: 800;
  color: #fff6e8;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.gear-stat {
  font-family: var(--font-sans);
  font-size: 0.64rem;
  color: #b7a6c9;
}
.gear-stat strong {
  color: #fde68a;
}
.fs-status-strip {
  display: flex;
  flex-wrap: nowrap;
  gap: 0.3rem;
  overflow-x: auto;
}
.fs-status-chip {
  display: inline-flex;
  align-items: center;
  gap: 0.22rem;
  padding: 0.12rem 0.42rem;
  border-radius: 0.3125rem;
  font-family: var(--font-sans);
  font-size: 0.64rem;
  font-weight: 800;
  background: rgba(255, 255, 255, 0.08);
  border: 0.0625rem solid var(--ui-border);
  color: #f8fafc;
  white-space: nowrap;
}
.fs-status-chip.st-burn { border-color: var(--ui-border); color: #fed7aa; background: rgba(249, 115, 22, 0.18); }
.fs-status-chip.st-chill { border-color: var(--ui-border); color: #bae6fd; background: rgba(56, 189, 248, 0.18); }
.fs-status-chip.st-poison { border-color: var(--ui-border); color: #bbf7d0; background: rgba(34, 197, 94, 0.18); }
.fs-status-chip.st-shield { border-color: var(--ui-border); color: #dbeafe; background: rgba(59, 130, 246, 0.2); }
.fs-status-chip.st-rush { border-color: var(--ui-border); color: #fef08a; background: rgba(250, 204, 21, 0.18); }
.fs-status-chip.st-torch { border-color: var(--ui-border); color: #fef3c7; background: rgba(245, 158, 11, 0.18); }

.fs-dock-combat {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.55rem;
}

.fs-burst-orb {
  position: relative;
  width: 3.75rem;
  height: 3.75rem;
  border-radius: 50%;
  background: #130c1e;
  border: 0.125rem solid var(--ui-border);
  overflow: hidden;
  cursor: pointer;
  padding: 0;
  flex: 0 0 auto;
  box-shadow: var(--ui-card-shadow);
  transition: transform 0.12s ease, border-color 0.2s ease, box-shadow 0.2s ease;
}
.fs-burst-orb.ready {
  border-color: var(--ui-border);
  box-shadow:
    var(--ui-card-shadow);
  animation: burstOrbPulse 2s ease-in-out infinite;
}
.fs-burst-orb.ready:hover {
  transform: scale(1.06);
}
.fs-burst-orb:disabled {
  cursor: default;
}
@keyframes burstOrbPulse {
  0%, 100% { box-shadow: 0 0 0.875rem rgba(56, 189, 248, 0.45), inset 0 0 0.625rem rgba(56, 189, 248, 0.3); }
  50% { box-shadow: 0 0 1.5rem rgba(56, 189, 248, 0.78), 0 0 0.625rem rgba(255, 210, 77, 0.55), inset 0 0 1rem rgba(56, 189, 248, 0.45); }
}
.orb-fill {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  background: linear-gradient(180deg, rgba(56, 189, 248, 0.55) 0%, rgba(14, 116, 144, 0.85) 100%);
  transition: height 0.25s ease;
}
.orb-inner {
  position: relative;
  z-index: 2;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  height: 100%;
  gap: 0.0625rem;
}
.orb-ico {
  font-family: var(--font-sans);
  font-size: 1.15rem;
  font-weight: 900;
  color: #fffaf0;
  line-height: 1;
}
.orb-key {
  font-family: var(--font-sans);
  font-size: 0.56rem;
  font-weight: 900;
  letter-spacing: 0.06em;
  color: #e0f2fe;
  background: rgba(8, 12, 24, 0.75);
  border-radius: 0.1875rem;
  padding: 0 0.1875rem;
}

.fs-action-tile {
  position: relative;
  width: 3.5rem;
  height: 3.625rem;
  border-radius: 0.5625rem;
  background: rgba(22, 16, 34, 0.92);
  border: 0.09375rem solid var(--ui-border);
  color: #f3e8ff;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.125rem;
  cursor: pointer;
  padding: 0.25rem;
  transition: transform 0.1s ease, border-color 0.15s ease, box-shadow 0.15s ease;
}
.fs-action-tile.heal-tile.primed {
  border-color: var(--ui-border);
  box-shadow: var(--ui-card-shadow);
}
.fs-action-tile.empty {
  opacity: 0.48;
}
.fs-action-tile:hover:not(:disabled) {
  transform: translateY(-0.0625rem);
  border-color: var(--ui-border);
}
.tile-key {
  position: absolute;
  top: 0.1875rem;
  left: 0.25rem;
  font-family: var(--font-sans);
  font-size: 0.6rem;
  font-weight: 900;
  color: #ffd24d;
  background: rgba(8, 6, 14, 0.85);
  border: 0.0625rem solid var(--ui-border);
  border-radius: 0.1875rem;
  padding: 0 0.1875rem;
  line-height: 1.25;
}
.tile-ico {
  font-size: 1.05rem;
  margin-top: 0.25rem;
}
.tile-lbl {
  font-family: var(--font-sans);
  font-size: 0.6rem;
  font-weight: 800;
  color: #d8cce6;
}
.tile-count {
  position: absolute;
  bottom: 0.125rem;
  right: 0.25rem;
  font-family: var(--font-sans);
  font-size: 0.62rem;
  font-weight: 900;
  color: #4ade80;
}

.fs-belt-row {
  display: flex;
  align-items: center;
  gap: 0.35rem;
}
.fs-belt-slot {
  position: relative;
  width: 4.875rem;
  height: 3.625rem;
  border-radius: 0.5625rem;
  background: rgba(20, 14, 30, 0.92);
  border: 0.09375rem solid var(--ui-border);
  color: #fff6e8;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.125rem;
  padding: 0.75rem 0.3125rem 0.25rem;
  cursor: pointer;
  transition: transform 0.1s ease, border-color 0.15s ease, background 0.15s ease;
}
.fs-belt-slot.filled:hover:not(:disabled) {
  transform: translateY(-0.125rem);
  border-color: var(--ui-border);
  background: rgba(42, 28, 60, 0.95);
  box-shadow: var(--ui-card-shadow);
}
.fs-belt-slot.empty {
  background: rgba(12, 8, 19, 0.62);
  border-style: dashed;
  border-color: var(--ui-border);
  cursor: default;
}
.fs-belt-slot.empty .tile-key {
  opacity: 0.42;
}
.slot-ico {
  font-size: 1.05rem;
  line-height: 1;
}
.slot-lbl {
  width: 100%;
  font-family: var(--font-sans);
  font-size: 0.58rem;
  font-weight: 700;
  color: #e9dff5;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  text-align: center;
}
.slot-empty-dot {
  color: rgba(148, 163, 184, 0.25);
  font-size: 1.1rem;
}

.fs-interact-pill {
  position: relative;
  height: 3.625rem;
  min-width: 5.125rem;
  padding: 0.75rem 0.625rem 0.25rem;
  border-radius: 0.5625rem;
  background: rgba(22, 16, 34, 0.92);
  border: 0.09375rem solid var(--ui-border);
  color: #e2d8f0;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: transform 0.1s ease, border-color 0.15s ease, box-shadow 0.2s ease;
}
.fs-interact-pill.active {
  border-color: var(--ui-border);
  background: linear-gradient(180deg, rgba(255, 210, 77, 0.2), rgba(180, 118, 20, 0.16));
  color: #fef08a;
  box-shadow: var(--ui-card-shadow);
}
.fs-interact-pill:hover:not(:disabled) {
  transform: translateY(-0.0625rem);
  border-color: var(--ui-border);
}
.interact-verb {
  font-family: var(--font-sans);
  font-size: 0.74rem;
  font-weight: 900;
  letter-spacing: 0.03em;
}

.fs-dock-feed {
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 0.125rem;
  min-width: 0;
  padding: 0.32rem 0.65rem;
  border-radius: 0.5rem;
  background: rgba(8, 6, 15, 0.72);
  border: 0.0625rem solid var(--ui-border);
  min-height: 3.625rem;
}
.fs-feed-line {
  margin: 0;
  font-family: var(--font-sans);
  font-size: 0.71rem;
  line-height: 1.3;
  color: #cbbad8;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.fs-feed-line.latest {
  color: #fff7e6;
  font-weight: 700;
}
.fs-feed-line.faded {
  opacity: 0.8;
}
.fs-feed-line.notice {
  color: #fde047;
  font-weight: 800;
}
.fs-feed-line.log-gold { color: #ffd24d; }
.fs-feed-line.log-crimson { color: #fb7185; }
.fs-feed-line.log-cyan { color: #38bdf8; }
.fs-feed-line.log-loot { color: #4ade80; }
.fs-feed-line.log-lore { color: #c084fc; }

.is-fullscreen .crypt-dialog {
  background: linear-gradient(180deg, rgba(24, 16, 36, 0.97) 0%, rgba(13, 9, 22, 0.98) 100%);
  border: 0.125rem solid var(--ui-border);
  box-shadow: var(--ui-floating-shadow);
}
.is-fullscreen .gameover-banner,
.is-fullscreen .victory-choice-banner {
  background: linear-gradient(180deg, rgba(24, 15, 34, 0.96) 0%, rgba(14, 9, 22, 0.98) 100%);
  color: #fff6e8;
  border: 0.125rem solid var(--ui-border);
  box-shadow: var(--ui-card-shadow);
}

@media (max-width: 1520px) {
  .fs-bar-track { width: 8.625rem; }
  .fs-bar-track.xp { width: 5.75rem; }
  .fs-belt-slot { width: 4.125rem; }
  .fs-bottom-dock {
    grid-template-columns: minmax(12.1875rem, 0.9fr) auto minmax(13.125rem, 1fr);
    gap: 0.55rem;
    padding: 0.4rem 0.65rem;
  }
  .util-lbl { display: none; }
}

/* === Mobile-first touch & pseudo-fullscreen polish === */
.sugar-crypt .crypt-canvas {
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
  -webkit-touch-callout: none;
}

.sugar-crypt.is-fullscreen {
  width: 100vw;
  height: 100vh;
  width: 100dvw;
  height: 100dvh;
  padding-top: env(safe-area-inset-top);
  padding-right: env(safe-area-inset-right);
  padding-bottom: env(safe-area-inset-bottom);
  padding-left: env(safe-area-inset-left);
  box-sizing: border-box;
  overscroll-behavior: none;
}

.mobile-inline-dock {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  width: 100%;
  margin-top: 0.45rem;
}

.touch-tip {
  margin: 0;
  font-size: 0.78rem;
  color: rgba(235, 224, 255, 0.78);
  text-align: center;
}

.pause-overlay {
  z-index: 95;
}

.pause-card {
  width: min(92vw, 380px);
  background: rgba(18, 11, 29, 0.96);
  border: 2px solid rgba(192, 132, 252, 0.55);
  border-radius: 16px;
  padding: 1.25rem;
  text-align: center;
  box-shadow: 0 18px 48px rgba(0, 0, 0, 0.75);
}

.pause-kicker {
  margin: 0 0 0.25rem;
  font-size: 0.7rem;
  font-weight: 800;
  letter-spacing: 0.1em;
  color: #38e8ff;
}

.pause-card h3 {
  margin: 0 0 0.5rem;
  font-size: 1.25rem;
  color: #fff;
}

.pause-hint {
  margin: 0 0 1rem;
  font-size: 0.84rem;
  line-height: 1.4;
  color: rgba(235, 225, 255, 0.82);
}

.pause-actions {
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
}

.pause-btn-lg {
  min-height: 48px;
  width: 100%;
  font-size: 0.95rem;
  justify-content: center;
}

/* Mobile fullscreen topbar, canvas & dock: never clip Exit, zero horizontal overflow */
@media (max-width: 960px), (pointer: coarse) {
  .sugar-crypt .arcade-btn,
  .sugar-crypt .fs-icon-btn {
    min-height: 44px;
    min-width: 44px;
  }

  .sugar-crypt.is-fullscreen .fs-topbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.35rem;
    padding: 0.35rem 0.5rem;
    min-height: 52px;
    flex-wrap: nowrap;
    overflow: hidden;
    max-width: 100%;
    box-sizing: border-box;
  }

  .sugar-crypt.is-fullscreen .fs-vitals-cluster {
    display: flex;
    align-items: center;
    gap: 0.35rem;
    min-width: 0;
    flex: 1 1 auto;
    overflow: hidden;
  }

  .sugar-crypt.is-fullscreen .fs-hp-block {
    min-width: 80px;
    max-width: 136px;
    flex: 1 1 80px;
  }

  .sugar-crypt.is-fullscreen .fs-xp-block,
  .sugar-crypt.is-fullscreen .fs-telemetry-cluster {
    display: none;
  }

  .sugar-crypt.is-fullscreen .fs-utils-cluster {
    display: flex;
    align-items: center;
    gap: 0.3rem;
    flex: 0 0 auto;
  }

  .sugar-crypt.is-fullscreen .fs-icon-btn {
    min-width: 44px;
    min-height: 44px;
    padding: 0 0.55rem;
    font-size: 0.9rem;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.25rem;
  }

  .sugar-crypt.is-fullscreen .fs-icon-btn .util-lbl {
    display: none;
  }

  .sugar-crypt.is-fullscreen .fs-icon-btn.exit-btn .util-lbl {
    display: inline;
    font-size: 0.72rem;
  }

  .sugar-crypt.is-fullscreen .fs-icon-btn:not(.exit-btn):not(.fs-pause-btn):not([data-testid="fullscreen-mute-btn"]) {
    display: none;
  }

  .sugar-crypt.is-fullscreen .canvas-stage {
    position: relative;
    display: flex;
    flex-direction: column;
    flex: 1 1 auto;
    min-height: 0;
    width: 100%;
    overflow: hidden;
  }

  .sugar-crypt.is-fullscreen .canvas-fit {
    flex: 1 1 auto;
    min-height: 0;
    width: 100%;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 0.25rem;
    box-sizing: border-box;
  }

  .sugar-crypt.is-fullscreen .fs-bottom-dock {
    padding: 0.35rem 0.5rem;
    gap: 0.35rem;
    max-width: 100%;
    overflow: hidden;
    box-sizing: border-box;
  }

  .sugar-crypt.is-fullscreen .fs-dock-actions {
    width: 100%;
    overflow-x: auto;
    flex-wrap: nowrap;
    gap: 0.35rem;
    padding-bottom: 0.1rem;
    -webkit-overflow-scrolling: touch;
  }

  .sugar-crypt.is-fullscreen .fs-gear-chip,
  .sugar-crypt.is-fullscreen .fs-dock-feed {
    display: none;
  }

  .sugar-crypt.is-fullscreen .fs-burst-orb,
  .sugar-crypt.is-fullscreen .fs-belt-slot,
  .sugar-crypt.is-fullscreen .fs-interact-pill {
    min-height: 44px;
    min-width: 44px;
    flex: 0 0 auto;
  }

  .sugar-crypt.is-fullscreen.is-landscape .fs-bottom-dock {
    display: none;
  }

  .sugar-crypt.is-touch .keycap,
  .sugar-crypt.is-touch .tile-key {
    display: none;
  }
}


/* Touch fullscreen: hide the desktop bottom dock (gear lives in the Gear sheet) */
.sugar-crypt.is-fullscreen.is-touch .fs-bottom-dock {
  display: none;
}
.gear-sheet-backdrop {
  position: fixed;
  inset: 0;
  max-width: 100dvw;
  z-index: 90;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  background: rgba(5, 3, 10, 0.55);
  padding: 0 env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);
  box-sizing: border-box;
}
.gear-sheet {
  width: min(100%, 520px);
  max-height: 86%;
  overflow-y: auto;
  background: rgba(18, 11, 29, 0.98);
  border: 2px solid rgba(255, 210, 77, 0.45);
  border-bottom: 0;
  border-radius: 18px 18px 0 0;
  padding: 0.75rem 0.9rem 1rem;
  box-sizing: border-box;
  color: #f8f4ff;
}
@media (orientation: landscape) {
  .gear-sheet-backdrop { align-items: center; }
  .gear-sheet { border-bottom: 2px solid rgba(255, 210, 77, 0.45); border-radius: 18px; max-height: 92%; }
}
.gear-sheet-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 0.5rem;
  font-size: 1rem;
}
.gear-sheet-close {
  min-width: 44px;
  min-height: 44px;
  border-radius: 12px;
  border: 1px solid rgba(255, 255, 255, 0.25);
  background: rgba(255, 255, 255, 0.06);
  color: #fff;
  font-size: 1rem;
}
.gear-sheet-equip {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.5rem;
}
.gear-sheet-card {
  display: flex;
  gap: 0.5rem;
  align-items: center;
  padding: 0.5rem 0.6rem;
  border-radius: 12px;
  border: 1px solid rgba(255, 255, 255, 0.16);
  background: rgba(255, 255, 255, 0.04);
  min-width: 0;
}
.gear-sheet-card div { display: flex; flex-direction: column; min-width: 0; }
.gear-sheet-card small { font-size: 0.7rem; color: rgba(235, 224, 255, 0.7); }
.gear-sheet-card strong { font-size: 0.86rem; overflow-wrap: anywhere; }
.gear-sheet-stats {
  margin: 0.55rem 0 0.3rem;
  font-size: 0.8rem;
  color: rgba(235, 224, 255, 0.85);
}
.gear-sheet-status { display: flex; flex-wrap: wrap; gap: 0.3rem; margin-bottom: 0.3rem; }
.gear-sheet-label {
  margin: 0.4rem 0 0.35rem;
  font-size: 0.72rem;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: #ffd24d;
  font-weight: 800;
}
.gear-sheet-belt { display: flex; flex-direction: column; gap: 0.4rem; }
.gear-belt-item {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  min-height: 48px;
  padding: 0.4rem 0.7rem;
  border-radius: 12px;
  border: 1px solid rgba(192, 132, 252, 0.4);
  background: rgba(42, 24, 62, 0.7);
  color: #fff;
  font-size: 0.92rem;
  text-align: left;
}
.gear-belt-item.empty { opacity: 0.5; border-style: dashed; }
.gear-belt-name { flex: 1 1 auto; overflow-wrap: anywhere; }
.gear-belt-use {
  font-size: 0.72rem;
  font-weight: 800;
  color: #38e8ff;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}
.gear-sheet-notice { margin: 0.5rem 0 0; font-size: 0.82rem; color: #fb7185; }

/* Touch: floor title sits at the top edge so it never covers the hero */
.sugar-crypt.is-touch .fs-floor-banner {
  top: 0.35rem;
  max-width: calc(100% - 1rem);
  padding: 0.3rem 1rem;
  gap: 0.1rem;
  background: linear-gradient(90deg, rgba(10, 6, 18, 0) 0%, rgba(12, 8, 22, 0.9) 18%, rgba(12, 8, 22, 0.9) 82%, rgba(10, 6, 18, 0) 100%);
}
.sugar-crypt.is-touch .floor-banner-title {
  font-size: 0.92rem;
  letter-spacing: 0.08em;
}
.sugar-crypt.is-touch .floor-banner-kicker {
  font-size: 0.64rem;
}
.sugar-crypt.is-touch .floor-banner-rule {
  width: 7rem;
}

/* Touch landscape fullscreen: play canvas fills the stage; controls float over the side gutters */
.sugar-crypt.is-fullscreen.is-touch.is-landscape .canvas-fit,
.sugar-crypt.is-fullscreen.is-touch.is-landscape .canvas-bezel.fs-bezel {
  width: 100%;
  height: 100%;
  align-self: stretch;
}

@media (orientation: landscape) and (max-height: 520px) {
  .sugar-crypt.is-fullscreen.is-touch .gear-sheet {
    max-height: calc(100dvh - 3.4rem);
    overflow-y: auto;
  }
}

.sugar-crypt.is-touch:not(.is-fullscreen) .topbar-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
  align-items: center;
}
.sugar-crypt.is-touch:not(.is-fullscreen) .topbar-actions > button:not(.inline-menu-btn):not([data-testid="fullscreen-btn"]) {
  display: none;
}
.sugar-crypt.is-touch:not(.is-fullscreen) .story-banner {
  padding: 0.45rem 0.6rem;
  margin-top: 0.35rem;
  font-size: 0.82rem;
  line-height: 1.3;
}
.sugar-crypt.is-touch:not(.is-fullscreen) .story-banner .story-actions {
  margin-top: 0.3rem;
}
.sugar-crypt.is-touch:not(.is-fullscreen) .topbar-actions.menu-open > button:not(.inline-menu-btn):not([data-testid="fullscreen-btn"]) {
  display: inline-flex;
}

@media (max-width: 760px) and (max-height: 700px) {
  .sugar-crypt.is-touch:not(.is-fullscreen) .story-banner {
    display: none;
  }
}
</style>
