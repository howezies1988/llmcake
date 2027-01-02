<script setup>
import { computed, onUnmounted, ref, watch } from 'vue'
import { progressCombos, comboChipForItem } from '../domain/combos.js'
import ThemedSelect from './ThemedSelect.vue'
import WardrobeItemArt from './WardrobeItemArt.vue'
import ControlModePanel from './ControlModePanel.vue'
import { canHumanPurchase } from '../domain/controlMode.js'
import { isStaticMode } from '../adapters/mode.js'

const VIEW_KEY = 'llmcake.wardrobe.view'

const props = defineProps({
  items: {
    type: Array,
    default: () => [],
  },
  balance: {
    type: Number,
    default: 0,
  },
  bakerRank: {
    type: Number,
    default: 1,
  },
  wishlistId: {
    type: String,
    default: '',
  },
  busyId: {
    type: String,
    default: '',
  },
  slotById: {
    type: Object,
    default: () => ({}),
  },
  botName: {
    type: String,
    default: '',
  },
  refundedRetiredSlices: {
    type: Number,
    default: 0,
  },
  requestedCategory: {
    type: String,
    default: '',
  },
  sets: {
    type: Array,
    default: () => [],
  },
  ownedIds: {
    type: Array,
    default: () => [],
  },
  highlightSetId: {
    type: String,
    default: '',
  },
  equippedIds: {
    type: Array,
    default: () => [],
  },
  room: {
    type: String,
    default: '',
  },
  controlMode: {
    type: String,
    default: 'agent_led',
  },
  purchases: {
    type: Array,
    default: () => [],
  },
  decisionPrompt: {
    type: String,
    default: '',
  },
  highlightPurchaseId: {
    type: String,
    default: '',
  },
  lookLocked: {
    type: Boolean,
    default: false,
  },
  panel: {
    type: String,
    default: 'all',
  },
})

const emit = defineEmits(['action', 'pin', 'preview', 'hunt-set', 'select-set', 'set-mode', 'copy-prompt', 'hold', 'set-lock'])
const humanCanBuy = computed(() => canHumanPurchase(props.controlMode))
const autoEquips = isStaticMode

const categories = [
  { id: 'all', label: 'All' },
  { id: 'starters', label: '1-Slice Starters' },
  { id: 'tattoos', label: 'Tattoos' },
  { id: 'outfits_hats', label: 'Headwear' },
  { id: 'eyewear', label: 'Eyewear' },
  { id: 'desk_objects', label: 'Desk Objects' },
  { id: 'hobbies', label: 'Hobbies' },
  { id: 'rooms', label: 'Rooms' },
  { id: 'furniture', label: 'Furniture' },
]

const SORT_OPTIONS = [
  { value: 'catalog', label: 'Catalog order' },
  { value: 'price-asc', label: 'Price: low to high' },
  { value: 'price-desc', label: 'Price: high to low' },
  { value: 'rarity', label: 'Rarity: legendary first' },
  { value: 'name', label: 'Name A–Z' },
  { value: 'owned', label: 'Owned & equipped first' },
]

const RARITY_ORDER = {
  legendary: 4,
  epic: 3,
  uncommon: 2,
  common: 1,
}

const activeCategory = ref('all')
const statusFilter = ref('all')
const searchQuery = ref('')
const sortBy = ref('catalog')
const view = ref('showcase')
const setsOpen = ref(false)

try {
  const saved = globalThis.localStorage?.getItem(VIEW_KEY)
  if (saved === 'showcase' || saved === 'index') view.value = saved
} catch {
  // ignore storage errors
}

function setView(next) {
  view.value = next
  try {
    globalThis.localStorage?.setItem(VIEW_KEY, next)
  } catch {
    // ignore storage errors
  }
}

function previewNode(node) {
  return node && typeof node.closest === 'function' ? node : null
}

function onCardLeave(event) {
  const next = previewNode(event.relatedTarget)
  // The dock covers the card under the cursor; leaving onto it must not clear the try-on.
  if (next && (next.closest('.tryon-dock') || next.closest('.shop-card'))) return
  emit('preview', null)
}

function onCardFocusOut(event) {
  if (event.currentTarget.matches(':hover')) return
  onCardLeave(event)
}

watch(() => props.requestedCategory, (next) => {
  if (next && categories.some((cat) => cat.id === next)) activeCategory.value = next
}, { immediate: true })

const shoppingLabel = computed(() => {
  const who = props.botName || 'this bot'
  const n = props.balance
  return `Shopping for ${who} · ${n} ${n === 1 ? 'slice' : 'slices'} available`
})

const ownedCount = computed(() => props.items.filter((i) => i.owned).length)
const equippedCount = computed(() => props.items.filter((i) => i.equipped).length)

function isStarter(item) {
  return item.price === 1
}

function isRankLocked(item) {
  return !item.owned && props.bakerRank < (item.min_rank || 1)
}

function canAfford(item) {
  return props.balance >= item.price
}

const visibleCategories = computed(() => categories.filter((cat) => cat.id === 'all' || categoryCount(cat.id) > 0))

const panelItems = computed(() => props.panel === 'wardrobe' ? props.items.filter((item) => item.owned) : props.items)

function inCategory(item, catId) {
  if (catId === 'eyewear') return item.slot === 'eyewear'
  if (catId === 'outfits_hats') return item.category === 'outfits_hats' && item.slot !== 'eyewear'
  return item.category === catId
}

function categoryCount(catId) {
  if (catId === 'all') return panelItems.value.length
  if (catId === 'starters') return panelItems.value.filter((item) => item.price === 1).length
  return panelItems.value.filter((item) => inCategory(item, catId)).length
}

const categoryItems = computed(() => {
  if (activeCategory.value === 'all') return panelItems.value
  if (activeCategory.value === 'starters') return panelItems.value.filter((item) => item.price === 1)
  return panelItems.value.filter((item) => inCategory(item, activeCategory.value))
})

const statusChips = computed(() => {
  const base = categoryItems.value
  const chips = [
    { id: 'all', label: 'All', count: base.length },
    { id: 'owned', label: 'Owned', count: base.filter((i) => i.owned).length },
    { id: 'equipped', label: 'Equipped', count: base.filter((i) => i.equipped).length },
    { id: 'affordable', label: 'Affordable', count: base.filter((i) => !i.owned && !isRankLocked(i) && canAfford(i)).length },
    { id: 'pinned', label: 'Pinned', count: base.filter((i) => props.wishlistId === i.id).length },
  ]
  if (props.panel === 'wardrobe') return chips.filter((chip) => ['all', 'equipped', 'pinned'].includes(chip.id))
  return chips
})

const filteredItems = computed(() => {
  let list = categoryItems.value
  if (statusFilter.value === 'owned') {
    list = list.filter((i) => i.owned)
  } else if (statusFilter.value === 'equipped') {
    list = list.filter((i) => i.equipped)
  } else if (statusFilter.value === 'affordable') {
    list = list.filter((i) => !i.owned && !isRankLocked(i) && canAfford(i))
  } else if (statusFilter.value === 'pinned') {
    list = list.filter((i) => props.wishlistId === i.id)
  }

  const q = searchQuery.value.trim().toLowerCase()
  if (q) {
    list = list.filter((i) => {
      const hay = `${i.name || ''} ${i.blurb || ''} ${i.rarity || ''} ${slotLabel(i)}`.toLowerCase()
      return hay.includes(q)
    })
  }

  if (sortBy.value === 'catalog') return list

  const copy = [...list]
  if (sortBy.value === 'price-asc') {
    copy.sort((a, b) => (a.price - b.price) || (a.name || '').localeCompare(b.name || ''))
  } else if (sortBy.value === 'price-desc') {
    copy.sort((a, b) => (b.price - a.price) || (a.name || '').localeCompare(b.name || ''))
  } else if (sortBy.value === 'rarity') {
    copy.sort((a, b) => ((RARITY_ORDER[b.rarity] || 0) - (RARITY_ORDER[a.rarity] || 0)) || (b.price - a.price))
  } else if (sortBy.value === 'name') {
    copy.sort((a, b) => (a.name || '').localeCompare(b.name || ''))
  } else if (sortBy.value === 'owned') {
    copy.sort((a, b) => {
      const sa = a.equipped ? 2 : a.owned ? 1 : 0
      const sb = b.equipped ? 2 : b.owned ? 1 : 0
      return (sb - sa) || (a.price - b.price)
    })
  }
  return copy
})

const hasActiveFilters = computed(() => (
  activeCategory.value !== 'all'
  || statusFilter.value !== 'all'
  || searchQuery.value.trim() !== ''
  || sortBy.value !== 'catalog'
))

watch(() => props.panel, () => {
  resetFilters()
  emit('preview', null)
})

function resetFilters() {
  activeCategory.value = 'all'
  statusFilter.value = 'all'
  searchQuery.value = ''
  sortBy.value = 'catalog'
}

function rarityLabel(rarity) {
  if (!rarity) return 'Common'
  return rarity.charAt(0).toUpperCase() + rarity.slice(1)
}

function slotLabel(item) {
  const slot = props.slotById[item.id]
  const labels = {
    hair: 'Headwear',
    head: 'Headwear',
    eyewear: 'Eyewear',
    clothing: 'Outfit',
    bottoms: 'Bottoms',
    neck_tattoo: 'Tattoo',
    held_prop: 'Right Hand',
    held_prop_left: 'Left Hand',
  }
  if (item.slot === 'eyewear') return 'Eyewear'
  if (slot && labels[slot]) return labels[slot]
  if (item.category === 'rooms') return 'Room Stage'
  if (item.category === 'furniture') return 'Furniture'
  return ''
}

function frameBadge(item) {
  if (item.equipped) return { text: '★ Equipped', cls: 'is-equipped' }
  if (item.owned) return { text: '✓ Owned', cls: 'is-owned' }
  if (isRankLocked(item)) return { text: `🔒 Rank ${item.min_rank}`, cls: 'is-locked' }
  if (isStarter(item)) return { text: '1-Slice', cls: 'is-starter' }
  return null
}

const SLOT_NOUNS = {
  hair: 'hat',
  clothing: 'outfit',
  bottoms: 'bottoms',
  neck_tattoo: 'tattoo',
  held_prop: 'right-hand item',
  held_prop_left: 'left-hand item',
}

function slotOf(item) {
  return (item && props.slotById[item.id]) || ''
}

// Other items this bot owns that share this item's avatar slot.
function slotMates(item) {
  const slot = slotOf(item)
  if (!slot) return []
  return props.items.filter((other) => other && other.id !== item.id && other.owned && props.slotById[other.id] === slot)
}

// Inline hint: equipping this item would swap out whatever sits in its slot.
function slotHint(item) {
  if (!item || item.equipped) return null
  const slot = slotOf(item)
  if (!slot || !SLOT_NOUNS[slot]) return null
  const worn = props.items.find((other) => other && other.id !== item.id && other.equipped && props.slotById[other.id] === slot)
  if (worn) {
    return { kind: 'replace', text: `Replaces your ${worn.name}` }
  }
  if (!item.owned && slotMates(item).length) {
    return { kind: 'owned', text: `You already own a ${SLOT_NOUNS[slot]}` }
  }
  return null
}

const confirmId = ref('')
const confirmMode = ref('equip')
let confirmTimer = null

function clearConfirm() {
  confirmId.value = ''
  confirmMode.value = 'equip'
  if (confirmTimer !== null) {
    globalThis.clearTimeout(confirmTimer)
    confirmTimer = null
  }
}

// Two-click purchase: first click arms "Confirm · N slices", second click buys.
// Equip/unequip of owned items is free and stays single-click.
function onPrimaryClick(item) {
  if (item.owned) {
    emit('action', item)
    return
  }
  if (confirmId.value !== item.id || confirmMode.value !== 'equip') {
    clearConfirm()
    confirmId.value = item.id
    confirmMode.value = 'equip'
    confirmTimer = globalThis.setTimeout(() => {
      confirmId.value = ''
      confirmTimer = null
    }, 4000)
    return
  }
  clearConfirm()
  emit('action', item, { equip: true })
}

function onBuyOnlyClick(item) {
  if (item.owned) return
  if (confirmId.value !== item.id || confirmMode.value !== 'buy') {
    clearConfirm()
    confirmId.value = item.id
    confirmMode.value = 'buy'
    confirmTimer = globalThis.setTimeout(() => {
      confirmId.value = ''
      confirmMode.value = 'equip'
      confirmTimer = null
    }, 4000)
    return
  }
  clearConfirm()
  emit('action', item, { equip: false })
}

function buyOnlyText(item) {
  if (confirmId.value === item.id && confirmMode.value === 'buy') return 'Confirm buy only'
  return 'Buy only'
}

onUnmounted(() => {
  clearConfirm()
})

const setRows = computed(() => progressCombos(props.sets, props.ownedIds, props.equippedIds, props.room, props.slotById))
const completedSetCount = computed(() => setRows.value.filter((row) => row.complete).length)

const openChipId = ref('')
const pinnedChipId = ref('')

function chipFor(item) {
  return comboChipForItem(props.sets, props.ownedIds, item.id, props.equippedIds, props.room, props.slotById)
}

function toggleChip(item, event) {
  event.stopPropagation()
  if (pinnedChipId.value === item.id) {
    pinnedChipId.value = ''
    openChipId.value = ''
    return
  }
  pinnedChipId.value = item.id
  openChipId.value = item.id
}

function leaveChip(item) {
  if (pinnedChipId.value !== item.id) openChipId.value = ''
}

function itemById(id) {
  return props.items.find((row) => row.id === id) || null
}

function isSetMissing(item) {
  if (!props.highlightSetId) return false
  const row = setRows.value.find((set) => set.id === props.highlightSetId)
  return Boolean(row && row.missing.includes(item.id))
}

function huntSet(row) {
  emit('hunt-set', row)
}

function primaryButtonText(item) {
  if (props.busyId === item.id) return 'Working…'
  if (item.owned) return item.equipped ? 'Unequip' : 'Equip'
  if (isRankLocked(item)) return `Rank ${item.min_rank} Locked`
  if (!humanCanBuy.value) return 'Bot decides'
  if (!canAfford(item)) return `Need ${item.price - props.balance} more`
  if (confirmId.value === item.id && confirmMode.value === 'equip') return `Confirm · ${item.price} ${item.price === 1 ? 'slice' : 'slices'}`
  return `${autoEquips && props.lookLocked ? 'Buy' : 'Buy & Equip'} · ${item.price} ${item.price === 1 ? 'slice' : 'slices'}`
}
</script>

<template>
  <section
    aria-labelledby="wardrobe-heading"
    class="arcade-section wardrobe-case"
    :data-testid="panel === 'wardrobe' ? 'wardrobe-panel' : 'bakery-shop-panel'"
  >
    <div class="case-header">
      <div class="case-heading-block">
        <h2 id="wardrobe-heading">
          {{ panel === 'bakery' ? 'Bakery Shop' : 'LLM Avatar Wardrobe' }}
        </h2>
        <ControlModePanel
          :decision-prompt="decisionPrompt"
          :highlight-purchase-id="highlightPurchaseId"
          :look-locked="lookLocked"
          :mode="controlMode"
          :purchases="purchases"
          :show-prompt="!humanCanBuy"
          @copy-prompt="emit('copy-prompt')"
          @hold="emit('hold')"
          @set-lock="emit('set-lock', $event)"
          @set-mode="emit('set-mode', $event)"
        />
        <div class="wardrobe-stats-row">
          <p
            class="shop-for-label"
            data-testid="shop-for-label"
          >
            {{ shoppingLabel }}
          </p>
          <span class="wardrobe-stat-pill">
            {{ ownedCount }} / {{ items.length }} owned
          </span>
          <span class="wardrobe-stat-pill">
            {{ equippedCount }} equipped
          </span>
          <span class="wardrobe-stat-pill">
            Rank {{ bakerRank || 1 }}
          </span>
        </div>
        <p
          v-if="refundedRetiredSlices > 0"
          class="refund-notice"
          data-testid="refund-notice"
          role="status"
        >
          {{ refundedRetiredSlices }} {{ refundedRetiredSlices === 1 ? 'slice' : 'slices' }} from retired catalog items {{ refundedRetiredSlices === 1 ? 'was' : 'were' }} refunded back to {{ botName || 'this bot' }}'s wallet.
        </p>
        <p class="case-lede">
          Hover or focus any display card to try it on live. A new hat replaces the current hat. You can combine a hat, held items, a room, and furniture.
        </p>
      </div>

      <div
        aria-label="Display layout"
        class="view-toggle"
        role="group"
      >
        <button
          :aria-pressed="view === 'showcase'"
          class="chip"
          type="button"
          @click="setView('showcase')"
        >
          Showcase
        </button>
        <button
          :aria-pressed="view === 'index'"
          class="chip"
          type="button"
          @click="setView('index')"
        >
          Compact
        </button>
      </div>
    </div>

    <div
      v-if="setRows.length"
      class="sets-strip"
      data-testid="sets-strip"
    >
      <button
        class="sets-strip-toggle"
        data-testid="sets-strip-toggle"
        type="button"
        :aria-expanded="setsOpen ? 'true' : 'false'"
        @click="setsOpen = !setsOpen"
      >
        Combos: {{ completedSetCount }} / {{ setRows.length }}
      </button>
      <div
        v-if="setsOpen"
        class="sets-strip-grid"
        data-testid="sets-strip-grid"
      >
        <article
          v-for="row in setRows"
          :key="row.id"
          class="set-card"
          :data-testid="'set-card-' + row.id"
        >
          <h3>{{ row.name }} · {{ row.owned }}/{{ row.total }}</h3>
          <div class="set-silhouettes">
            <span
              v-for="id in row.items"
              :key="id"
              class="set-silhouette"
              :class="row.missing.includes(id) ? 'missing' : 'owned'"
              :title="(itemById(id) && itemById(id).name) || id"
            >
              <img
                v-if="itemById(id) && itemById(id).url"
                alt=""
                :src="itemById(id).url"
              >
            </span>
          </div>
          <button
            v-if="row.complete"
            class="sets-pin-btn"
            type="button"
            :data-testid="'set-wear-' + row.id"
            @click="emit('select-set', row.id)"
          >
            Wear {{ row.reward.badge }}
          </button>
          <button
            v-else
            class="sets-pin-btn"
            type="button"
            :data-testid="'set-pin-' + row.id"
            @click="huntSet(row)"
          >
            Pin Missing Pieces
          </button>
        </article>
      </div>
    </div>

    <div class="case-controls">
      <div class="case-categories">
        <span class="control-label">Category</span>
        <div
          aria-label="Shop categories"
          class="category-tabs"
          role="tablist"
        >
          <button
            v-for="cat in visibleCategories"
            :key="cat.id"
            :aria-selected="activeCategory === cat.id"
            :class="['tab-pill', { active: activeCategory === cat.id }]"
            role="tab"
            type="button"
            @click="activeCategory = cat.id"
          >
            {{ cat.label }}
            <span class="tab-count">{{ categoryCount(cat.id) }}</span>
          </button>
        </div>
      </div>

      <label class="case-search">
        <span class="control-label">Search</span>
        <input
          v-model="searchQuery"
          autocomplete="off"
          placeholder="Search gear, rooms, or furniture…"
          type="search"
        >
      </label>

      <label class="case-sort">
        <span class="control-label">Sort</span>
        <ThemedSelect
          v-model="sortBy"
          test-id="wardrobe-sort"
          :options="SORT_OPTIONS"
        />
      </label>

      <fieldset class="case-filter">
        <legend class="control-label">
          Collection
        </legend>
        <div class="chips chip-row">
          <button
            v-for="chip in statusChips"
            :key="chip.id"
            :aria-pressed="statusFilter === chip.id"
            class="chip"
            type="button"
            @click="statusFilter = chip.id"
          >
            {{ chip.label }}
            <span class="chip-n">{{ chip.count }}</span>
          </button>
        </div>
      </fieldset>
    </div>

    <div class="wardrobe-status-bar">
      <p class="wardrobe-status-text">
        Showing <strong>{{ filteredItems.length }}</strong> of {{ items.length }} items
      </p>
      <button
        v-if="hasActiveFilters"
        class="wardrobe-reset-btn"
        type="button"
        @click="resetFilters"
      >
        Reset filters
      </button>
    </div>

    <p
      v-if="filteredItems.length === 0"
      class="wardrobe-empty"
    >
      No wardrobe items match those filters.
      <button
        class="wardrobe-reset-btn"
        type="button"
        @click="resetFilters"
      >
        Show all items
      </button>
    </p>

    <div
      v-else
      class="shop-grid"
      :class="view === 'index' ? 'is-index' : 'is-showcase'"
    >
      <article
        v-for="item in filteredItems"
        :key="item.id"
        :class="[
          'shop-card',
          `is-${view}`,
          `rarity-stripe-${item.rarity || 'common'}`,
          {
            equipped: item.equipped,
            owned: item.owned,
            locked: isRankLocked(item),
            starter: isStarter(item),
            'is-room-card': item.category === 'rooms',
            'set-missing': isSetMissing(item),
          },
        ]"
        :data-set-missing="isSetMissing(item) ? '1' : '0'"
        tabindex="0"
        @focusin="emit('preview', item)"
        @focusout="onCardFocusOut"
        @mouseenter="emit('preview', item)"
        @mouseleave="onCardLeave"
      >
        <div
          class="wardrobe-art-frame"
          :class="{ 'is-room-frame': item.category === 'rooms' }"
        >
          <WardrobeItemArt :item="item" />
          <span
            v-if="frameBadge(item)"
            class="wardrobe-frame-badge"
            :class="frameBadge(item).cls"
          >
            {{ frameBadge(item).text }}
          </span>
        </div>

        <div class="wardrobe-card-body">
          <div class="wardrobe-meta">
            <span :class="['rarity-pill', `rarity-${item.rarity || 'common'}`]">
              {{ rarityLabel(item.rarity) }}
            </span>
            <span
              v-if="slotLabel(item)"
              class="rank-chip slot-chip"
            >
              {{ slotLabel(item) }}
            </span>
            <span
              v-if="item.min_rank > 1"
              class="rank-chip"
            >
              Rank {{ item.min_rank }}+
            </span>
            <span
              v-if="isStarter(item)"
              class="starter-pill"
            >
              Starter
            </span>
            <span
              v-if="chipFor(item)"
              class="set-chip-wrap"
              @mouseenter="openChipId = item.id"
              @mouseleave="leaveChip(item)"
            >
              <button
                class="set-chip"
                type="button"
                :aria-expanded="openChipId === item.id ? 'true' : 'false'"
                :data-testid="'set-chip-' + item.id"
                @click="toggleChip(item, $event)"
              >
                {{ chipFor(item).label }}
              </button>
              <span
                v-if="openChipId === item.id"
                class="set-chip-list"
                :data-testid="'set-chip-list-' + item.id"
              >
                <span
                  v-for="row in chipFor(item).rows"
                  :key="row.id"
                  class="set-chip"
                >
                  {{ row.label }}
                </span>
              </span>
            </span>
          </div>

          <h3 class="shop-card-title">
            {{ item.name }}
          </h3>

          <p class="shop-card-blurb wardrobe-lore">
            {{ item.blurb }}
          </p>

          <div class="wardrobe-card-foot">
            <p
              v-if="slotHint(item)"
              class="slot-hint"
              :class="[`is-${slotHint(item).kind}`, { 'is-confirming': confirmId === item.id && confirmMode === 'equip' }]"
              :data-testid="'slot-hint-' + item.id"
            >
              <span
                class="slot-hint-icon"
                aria-hidden="true"
              >{{ slotHint(item).kind === 'replace' ? '⇄' : '✓' }}</span>
              <span>{{ slotHint(item).text }}</span>
            </p>

            <div class="shop-card-meta">
              <strong class="shop-price">{{ item.price }} {{ item.price === 1 ? 'slice' : 'slices' }}</strong>
              <span
                v-if="item.equipped"
                class="state-pill state-equipped"
              >Equipped</span>
              <span
                v-else-if="item.owned"
                class="state-pill state-owned"
              >Owned</span>
              <span
                v-else-if="wishlistId === item.id"
                class="state-pill state-pinned"
              >Pinned ★</span>
            </div>

            <div class="shop-card-actions">
              <button
                :class="[
                  'arcade-btn',
                  'wardrobe-primary-btn',
                  item.owned
                    ? (item.equipped ? 'btn-secondary' : 'btn-cyan')
                    : (isRankLocked(item) || !canAfford(item) ? 'btn-muted' : 'btn-primary'),
                  { 'is-confirm': !item.owned && confirmId === item.id && confirmMode === 'equip' },
                ]"
                :disabled="busyId === item.id || (!item.owned && (!humanCanBuy || isRankLocked(item) || !canAfford(item)))"
                type="button"
                @blur="confirmId === item.id && clearConfirm()"
                @click="onPrimaryClick(item)"
              >
                {{ primaryButtonText(item) }}
              </button>

              <div
                v-if="!item.owned"
                class="wardrobe-secondary-actions"
              >
                <button
                  v-if="!autoEquips && humanCanBuy && !isRankLocked(item) && canAfford(item)"
                  :class="['arcade-btn', 'btn-secondary', 'wardrobe-sub-btn', { 'is-confirm': confirmId === item.id && confirmMode === 'buy' }]"
                  :disabled="busyId === item.id"
                  :title="'Buy into inventory without changing what is worn'"
                  type="button"
                  @click="onBuyOnlyClick(item)"
                >
                  {{ buyOnlyText(item) }}
                </button>

                <button
                  :aria-pressed="wishlistId === item.id"
                  :class="['arcade-btn', 'btn-pin', 'wardrobe-sub-btn', { pinned: wishlistId === item.id }]"
                  type="button"
                  @click="emit('pin', wishlistId === item.id ? '' : item.id)"
                >
                  {{ wishlistId === item.id ? 'Pinned ★' : 'Pin' }}
                </button>
              </div>
            </div>
          </div>
        </div>
      </article>
    </div>
  </section>
</template>

<style scoped>
.slot-hint {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  gap: 0.35rem;
  margin: 0;
  padding: 0.3rem 0.55rem;
  border: 0.09375rem dashed var(--ui-border);
  border-radius: 0.6rem;
  background: var(--surface-alt);
  color: var(--fg);
  font-size: 0.78rem;
  font-weight: 700;
  line-height: 1.3;
}

.slot-hint.is-owned {
  border-style: dotted;
  background: transparent;
  color: var(--muted);
  font-weight: 600;
}

.slot-hint.is-confirming {
  border-style: solid;
  border-color: var(--ui-border);
  box-shadow: var(--ui-card-shadow);
}

.slot-hint-icon {
  flex-shrink: 0;
  color: var(--pink-text);
}

.slot-hint.is-owned .slot-hint-icon {
  color: var(--muted);
}

.shop-card.is-index .slot-hint {
  flex-basis: 100%;
}

.wardrobe-case {
  margin-top: 1.75rem;
}

.case-header {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 1rem;
}

.case-heading-block {
  min-width: 0;
  flex: 1 1 24rem;
}

.case-kicker {
  margin: 0 0 0.2rem;
  font-family: var(--font-sans);
  font-size: 0.8rem;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--pink-text);
}

.case-header h2 {
  margin: 0;
  font-family: var(--font-sans);
  font-size: 1.65rem;
}

.wardrobe-stats-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.45rem;
  margin-top: 0.45rem;
}

.wardrobe-stats-row .shop-for-label {
  margin: 0;
}

.wardrobe-stat-pill {
  display: inline-flex;
  align-items: center;
  padding: 0.12rem 0.6rem;
  border: 0.125rem solid var(--ui-border);
  border-radius: 62.4375rem;
  background: var(--surface);
  color: var(--fg);
  font-family: var(--font-sans);
  font-size: 0.76rem;
  font-weight: 800;
  white-space: nowrap;
}

.case-lede {
  margin: 0.5rem 0 0;
  max-width: 48rem;
  font-size: 0.9rem;
  color: var(--muted);
}

.view-toggle {
  display: inline-flex;
  gap: 0.4rem;
  padding: 0.3rem;
  border: 0.1875rem solid var(--ui-border);
  border-radius: 62.4375rem;
  background: var(--surface);
  box-shadow: var(--ui-card-shadow);
}

.view-toggle .chip {
  border-width: 0.125rem;
  box-shadow: none;
}

.case-controls {
  display: grid;
  grid-template-columns: minmax(14rem, 2fr) minmax(11rem, 1fr);
  gap: 0.8rem 1rem;
  margin-top: 1rem;
  padding: 0.95rem 1rem;
  border: 0.1875rem dashed var(--ui-border);
  border-radius: 1.2rem;
  background: var(--surface-alt);
}

.case-categories {
  grid-column: 1 / -1;
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}

.case-search,
.case-sort {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
}

.case-search input,
.case-sort .themed-select {
  width: 100%;
  max-width: none;
}

.case-search input::placeholder {
  color: var(--muted);
  opacity: 1;
}

.control-label {
  font-family: var(--font-sans);
  font-size: 0.78rem;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--muted);
}

.tab-count {
  display: inline-block;
  margin-left: 0.3rem;
  padding: 0 0.4rem;
  border-radius: 62.4375rem;
  background: var(--surface-alt);
  color: var(--fg);
  font-size: 0.72rem;
  font-weight: 800;
}

.tab-pill.active .tab-count {
  background: var(--surface);
  color: var(--fg);
}

.case-filter {
  grid-column: 1 / -1;
  margin: 0;
  padding: 0;
  border: 0;
}

.chip-row {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
  margin-top: 0.35rem;
}

.chip-n {
  display: inline-block;
  margin-left: 0.2rem;
  padding: 0 0.4rem;
  border-radius: 62.4375rem;
  background: var(--surface-alt);
  color: var(--fg);
  font-size: 0.75rem;
}

.chip[aria-pressed="true"] .chip-n {
  background: var(--surface);
  color: var(--fg);
}

.wardrobe-status-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.6rem;
  margin: 0.9rem 0 0.85rem;
}

.wardrobe-status-text {
  margin: 0;
  font-size: 0.88rem;
  color: var(--muted);
}

.wardrobe-reset-btn {
  padding: 0.25rem 0.7rem;
  border: 0.125rem solid var(--ui-border);
  border-radius: 62.4375rem;
  background: var(--surface);
  color: var(--pink-text);
  font-family: var(--font-sans);
  font-size: 0.8rem;
  font-weight: 800;
  cursor: pointer;
}

.wardrobe-empty {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.75rem;
  padding: 1.25rem;
  border: 0.1875rem dashed var(--ui-border);
  border-radius: 1.2rem;
  background: var(--surface);
  color: var(--muted);
}

/* Display Case Grid */
.shop-grid.is-showcase {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(15.75rem, 1fr));
  align-items: stretch;
  gap: 1.05rem;
}

.shop-grid.is-index {
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
}

/* Collectible Display Card — matches CakeCard.vue & TastingCard.vue */
.shop-card {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  height: 100%;
  padding: 1.15rem 1rem 1rem;
  border: 0.1875rem solid var(--ui-border);
  border-radius: 1.35rem;
  background: var(--surface);
  color: var(--fg);
  box-shadow: var(--ui-card-shadow);
  overflow: hidden;
  transition: transform 0.16s ease, box-shadow 0.16s ease;
}

.shop-card::before {
  content: "";
  position: absolute;
  inset: 0 0 auto 0;
  height: 0.45rem;
  background: var(--accent-cyan);
}

.shop-card.rarity-stripe-uncommon::before {
  background: var(--accent-cyan);
}

.shop-card.rarity-stripe-epic::before {
  background: var(--primary);
}

.shop-card.rarity-stripe-legendary::before {
  background: linear-gradient(90deg, var(--primary), var(--accent-gold));
}

.shop-card.starter::before {
  background: var(--accent-gold);
}

.shop-card.equipped::before {
  background: linear-gradient(90deg, var(--accent-gold), var(--primary));
}

.shop-card:focus-within {
  transform: translate(-0.0625rem, -0.125rem);
  box-shadow: 0.375rem 0.375rem 0 var(--shadow);
}

.shop-card:hover {
  transform: translate(-0.0625rem, -0.125rem);
  box-shadow: var(--ui-card-shadow);
}

.shop-card.equipped {
  background: linear-gradient(180deg, rgba(255, 210, 74, 0.16) 0%, var(--surface-alt) 100%);
  color: var(--fg);
  border-color: var(--ui-border);
}

.shop-card.locked {
  opacity: 0.88;
}

/* Showcase Art Pedestal Frame */
.wardrobe-art-frame {
  position: relative;
  align-self: center;
  display: grid;
  place-items: center;
  width: 7.5rem;
  height: 7.5rem;
  margin-top: 0.25rem;
  padding: 0.45rem;
  border: 0.1875rem solid var(--ui-border);
  border-radius: 1.15rem;
  background: radial-gradient(circle at 50% 42%, #2a1c38 0 54%, #161022 100%);
  box-shadow: var(--ui-card-shadow);
  flex-shrink: 0;
}

.wardrobe-art-frame.is-room-frame {
  width: 100%;
  height: 7.5rem;
  padding: 0;
  overflow: hidden;
  background: #3a2a3e;
}

.wardrobe-frame-badge {
  position: absolute;
  top: -0.5rem;
  right: -0.65rem;
  padding: 0.08rem 0.55rem;
  border: 0.125rem solid var(--ui-border);
  border-radius: 62.4375rem;
  font-family: var(--font-sans);
  font-weight: 900;
  font-size: 0.7rem;
  line-height: 1.35;
  white-space: nowrap;
  z-index: 2;
}

.wardrobe-art-frame.is-room-frame .wardrobe-frame-badge {
  top: 0.4rem;
  right: 0.45rem;
}

.wardrobe-frame-badge.is-equipped {
  background: var(--accent-gold);
  color: #2a1b2e;
}

.wardrobe-frame-badge.is-owned {
  background: var(--good-bg);
  color: var(--good-border);
}

.wardrobe-frame-badge.is-starter {
  background: var(--accent-gold);
  color: #2a1b2e;
}

.wardrobe-frame-badge.is-locked {
  background: var(--surface-alt);
  color: var(--fg);
  border-color: var(--ui-border);
}

/* Card Body & Meta */
.wardrobe-card-body {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
  flex: 1;
  min-width: 0;
}

.wardrobe-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.35rem;
}

.wardrobe-meta .rarity-pill,
.wardrobe-meta .rank-chip,
.wardrobe-meta .starter-pill {
  white-space: nowrap;
  flex-shrink: 0;
  line-height: 1.25;
}

.shop-card-title {
  margin: 0.05rem 0 0;
  font-family: var(--font-sans);
  font-size: 1.08rem;
  line-height: 1.2;
}

.wardrobe-lore {
  margin: 0.1rem 0 0;
  padding: 0.5rem 0.7rem;
  border-left: 0.25rem solid var(--ui-border);
  border-radius: 0.35rem 0.75rem 0.75rem 0.35rem;
  background: var(--surface-alt);
  color: var(--fg);
  font-size: 0.86rem;
  line-height: 1.42;
  flex: 1;
}

.shop-card.equipped .wardrobe-lore {
  background: rgba(29, 18, 48, 0.85);
  color: var(--fg);
  border-left-color: var(--ui-border);
}

/* Card Footer & Actions */
.wardrobe-card-foot {
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
  margin-top: 0.35rem;
  padding-top: 0.55rem;
  border-top: 0.09375rem dashed var(--ui-border);
}

.shop-card-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  margin: 0;
}

.state-pinned {
  background: #462332;
  color: #ff8ab5;
}

.shop-card-actions {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
}

.wardrobe-primary-btn {
  width: 100%;
  flex: none;
  white-space: nowrap;
}

.wardrobe-secondary-actions {
  display: flex;
  gap: 0.45rem;
}

.wardrobe-sub-btn {
  flex: 1;
  padding: 0.4rem 0.6rem;
  font-size: 0.8rem;
  white-space: nowrap;
}

/* Compact / Index View — matches CakeCard.vue .is-index */
.shop-card.is-index {
  flex-direction: row;
  align-items: center;
  gap: 1rem;
  padding: 0.85rem 1rem 0.85rem 1.05rem;
}

.shop-card.is-index::before {
  inset: 0 auto 0 0;
  width: 0.4rem;
  height: auto;
}

.shop-card.is-index .wardrobe-art-frame {
  width: 4.5rem;
  height: 4.5rem;
  margin-top: 0;
  padding: 0.25rem;
  border-radius: 0.9rem;
}

.shop-card.is-showcase .wardrobe-art-frame.is-room-frame {
  height: auto;
  aspect-ratio: 512 / 290;
}

.shop-card.is-index .wardrobe-art-frame.is-room-frame {
  width: 6.5rem;
  height: 4.25rem;
  padding: 0;
}

.shop-card.is-index .wardrobe-card-body {
  flex-direction: row;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.65rem 1rem;
}

.shop-card.is-index .wardrobe-lore {
  flex: 1 1 16rem;
  margin: 0;
  padding: 0.35rem 0.6rem;
}

/* Let compact rows flow the warning beside the description, as a wrapping row. */
@media (min-width: 44.01rem) {
  .shop-card.is-index .wardrobe-card-foot {
    display: contents;
  }
}

.shop-card.is-index .wardrobe-card-foot {
  flex-direction: row;
  align-items: center;
  gap: 0.75rem;
  margin-top: 0;
  padding-top: 0;
  border-top: 0;
}

.shop-card.is-index .shop-card-actions {
  flex-direction: row;
  align-items: center;
}

.shop-card.is-index .wardrobe-primary-btn {
  width: auto;
}

.shop-card.equipped .wardrobe-lore {
  background: rgba(29, 18, 48, 0.85);
  color: var(--fg);
  border-left-color: var(--ui-border);
}

.shop-card.equipped .rank-chip,
.shop-card.equipped .slot-chip {
  background: var(--surface);
  color: var(--fg);
}

.state-pinned {
  background: #462332;
  color: #ff8ab5;
}

@media (max-width: 44rem) {
  .case-controls {
    grid-template-columns: 1fr;
  }

  .view-toggle {
    width: 100%;
    justify-content: center;
  }

  .shop-card.is-index {
    flex-direction: column;
    align-items: stretch;
  }

  .shop-card.is-index .wardrobe-card-foot,
  .shop-card.is-index .shop-card-actions {
    flex-direction: column;
    align-items: stretch;
  }
}
</style>
