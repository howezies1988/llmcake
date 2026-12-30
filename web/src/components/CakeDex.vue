<script setup>
import { isStaticMode } from '../adapters/mode.js'
import { cakeSvgUrl } from '../adapters/cakeLinks.js'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { REGIONS, labelFor } from '../domain/gallery.js'
import { sizeLabel } from '../domain/claims.js'
import ThemedSelect from './ThemedSelect.vue'
import { isoTime, localTime, relativeTime } from '../domain/time.js'

const PAGE_SIZE = 24
const VIEW_KEY = 'llmcake.cakeDex.view'
const SIZE_RANK = { sliver: 1, slice: 2, wedge: 3, slab: 4 }

const props = defineProps({
  cakes: {
    type: Array,
    default: () => [],
  },
  claims: {
    type: Array,
    default: () => [],
  },
  bots: {
    type: Array,
    default: () => [],
  },
  loading: {
    type: Boolean,
    default: false,
  },
})

const activeFilter = ref('all')
const searchText = ref('')
const regionFilter = ref('')
const originFilter = ref('')
const sortBy = ref('discovered')
const DEX_SORT_OPTIONS = [
  { value: 'discovered', label: 'Discovered first' },
  { value: 'slices', label: 'Most slices' },
  { value: 'alpha', label: 'Alphabetical (A–Z)' },
  { value: 'origin', label: 'By origin' },
  { value: 'recent', label: 'Most recently tasted' },
]
const view = ref('showcase')
const visibleLimit = ref(PAGE_SIZE)
const selectedId = ref('')
const dialogEl = ref(null)
let lastFocus = null

onMounted(() => {
  try {
    const saved = globalThis.localStorage && globalThis.localStorage.getItem(VIEW_KEY)
    if (saved === 'index' || saved === 'showcase') view.value = saved
  } catch {
    // Storage unavailable; keep the showcase grid.
  }
  if (globalThis.document) globalThis.document.addEventListener('keydown', onKeydown)
})

onBeforeUnmount(() => {
  if (globalThis.document) globalThis.document.removeEventListener('keydown', onKeydown)
})

function setView(next) {
  view.value = next
  try {
    if (globalThis.localStorage) globalThis.localStorage.setItem(VIEW_KEY, next)
  } catch {
    // Ignore storage failures.
  }
}

watch([activeFilter, searchText, regionFilter, originFilter, sortBy], () => {
  visibleLimit.value = PAGE_SIZE
})

function botIdOf(claim) {
  return claim && typeof claim.bot_id === 'string' && claim.bot_id !== '' ? claim.bot_id : 'default'
}

const botNames = computed(() => {
  const names = new Map()
  for (const bot of props.bots) {
    if (bot && typeof bot.bot_id === 'string' && typeof bot.bot_name === 'string' && bot.bot_name !== '') {
      names.set(bot.bot_id, bot.bot_name)
    }
  }
  for (const claim of props.claims) {
    const id = botIdOf(claim)
    if (!names.has(id) && claim && typeof claim.bot_name === 'string' && claim.bot_name !== '') {
      names.set(id, claim.bot_name)
    }
  }
  if (!names.has('default')) names.set('default', 'Primary Baker')
  return names
})

function botNameOf(claim) {
  if (claim && typeof claim.bot_name === 'string' && claim.bot_name !== '') return claim.bot_name
  const id = botIdOf(claim)
  return botNames.value.get(id) || id
}

function hueOf(id) {
  let h = 0
  for (const ch of String(id)) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return h % 5
}

function artFor(id) {
  if (isStaticMode) return cakeSvgUrl(id, true)
  return typeof id === 'string' && /^[a-z0-9-]{2,64}$/.test(id) ? `/v1/cakes/${encodeURIComponent(id)}/svg` : ''
}

const historyById = computed(() => {
  const map = new Map()
  for (const cl of props.claims) {
    if (!cl || typeof cl.cake_id !== 'string' || cl.cake_id === '') continue
    let list = map.get(cl.cake_id)
    if (!list) {
      list = []
      map.set(cl.cake_id, list)
    }
    list.push(cl)
  }
  for (const list of map.values()) {
    list.sort((a, b) => (b.seq || 0) - (a.seq || 0))
  }
  return map
})

const enrichedCakes = computed(() =>
  props.cakes.map((ck, index) => {
    const history = historyById.value.get(ck.id) || []
    const count = history.length
    let best = null
    let bestRank = 0
    const bots = new Map()
    let lastMs = 0
    for (const cl of history) {
      const rank = SIZE_RANK[cl.size] || 0
      if (rank > bestRank) {
        bestRank = rank
        best = cl
      }
      const id = botIdOf(cl)
      const entry = bots.get(id) || { id, name: botNameOf(cl), count: 0, hue: hueOf(id) }
      entry.count += 1
      bots.set(id, entry)
      if (typeof cl.created_unix_ms === 'number' && cl.created_unix_ms > lastMs) lastMs = cl.created_unix_ms
    }
    const latest = history[0] || null
    return {
      ...ck,
      dexNo: index + 1,
      count,
      discovered: count > 0,
      history,
      bestSize: best ? best.size : '',
      bestLabel: best ? sizeLabel(best) : '',
      bots: [...bots.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)),
      lastMs: latest && typeof latest.created_unix_ms === 'number' ? latest.created_unix_ms : lastMs,
      lastSeq: latest ? latest.seq || 0 : 0,
    }
  }),
)

const totalCakes = computed(() => enrichedCakes.value.length)

const discoveredCount = computed(() =>
  enrichedCakes.value.filter((ck) => ck.discovered).length,
)

const undiscoveredCount = computed(() =>
  Math.max(0, totalCakes.value - discoveredCount.value),
)

const uniqueOriginsCollected = computed(() => {
  const set = new Set()
  for (const ck of enrichedCakes.value) {
    if (ck.discovered && ck.origin) set.add(ck.origin)
  }
  return set.size
})

const totalOrigins = computed(() => {
  const set = new Set()
  for (const ck of enrichedCakes.value) {
    if (ck.origin) set.add(ck.origin)
  }
  return set.size
})

const totalSlices = computed(() => props.claims.length)

const houseFavorite = computed(() => {
  let best = null
  for (const ck of enrichedCakes.value) {
    if (!ck.discovered) continue
    if (!best || ck.count > best.count || (ck.count === best.count && (ck.name || '').localeCompare(best.name || '') < 0)) {
      best = ck
    }
  }
  return best
})

const progressPercent = computed(() => {
  const total = totalCakes.value
  if (total === 0) return 0
  return Math.min(100, Math.round((discoveredCount.value / total) * 1000) / 10)
})

const progressWidth = computed(() => {
  if (totalCakes.value === 0) return 0
  return Math.min(100, (discoveredCount.value / totalCakes.value) * 100)
})

const regionOptions = computed(() => {
  const counts = new Map()
  for (const ck of enrichedCakes.value) {
    if (typeof ck.region === 'string' && ck.region) counts.set(ck.region, (counts.get(ck.region) || 0) + 1)
  }
  return REGIONS.filter((r) => counts.has(r.id)).map((r) => ({ ...r, count: counts.get(r.id) }))
})

const originOptions = computed(() => {
  const counts = new Map()
  for (const ck of enrichedCakes.value) {
    if (regionFilter.value && ck.region !== regionFilter.value) continue
    if (typeof ck.origin === 'string' && ck.origin) counts.set(ck.origin, (counts.get(ck.origin) || 0) + 1)
  }
  return [...counts.entries()]
    .map(([origin, count]) => ({ origin, count }))
    .sort((a, b) => a.origin.localeCompare(b.origin))
})

const originSelectOptions = computed(() => [
  { value: '', label: `All origins (${originOptions.value.length})` },
  ...originOptions.value.map((o) => ({ value: o.origin, label: `${o.origin} (${o.count})` })),
])

watch(regionFilter, () => {
  if (originFilter.value && !originOptions.value.some((o) => o.origin === originFilter.value)) {
    originFilter.value = ''
  }
})

function matchesSearch(ck, terms) {
  if (terms.length === 0) return true
  // Mystery cakes only reveal their origin, so search never leaks an untasted name or lore.
  const parts = ck.discovered
    ? [ck.name, ck.origin, ck.description, labelFor(REGIONS, ck.region)]
    : [ck.origin, labelFor(REGIONS, ck.region)]
  const hay = parts.filter((v) => typeof v === 'string').join(' \n ').toLowerCase()
  return terms.every((term) => hay.includes(term))
}

const filteredCakes = computed(() => {
  const terms = searchText.value.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const list = enrichedCakes.value.filter((ck) => {
    if (activeFilter.value === 'discovered' && !ck.discovered) return false
    if (activeFilter.value === 'undiscovered' && ck.discovered) return false
    if (regionFilter.value && ck.region !== regionFilter.value) return false
    if (originFilter.value && ck.origin !== originFilter.value) return false
    return matchesSearch(ck, terms)
  })
  const byName = (a, b) => String(a.name || '').localeCompare(String(b.name || ''))
  const sorted = list.slice()
  if (sortBy.value === 'slices') {
    sorted.sort((a, b) => b.count - a.count || byName(a, b))
  } else if (sortBy.value === 'alpha') {
    sorted.sort(byName)
  } else if (sortBy.value === 'origin') {
    sorted.sort((a, b) => String(a.origin || '').localeCompare(String(b.origin || '')) || byName(a, b))
  } else if (sortBy.value === 'recent') {
    sorted.sort((a, b) => {
      if (a.discovered !== b.discovered) return a.discovered ? -1 : 1
      return b.lastSeq - a.lastSeq || byName(a, b)
    })
  } else {
    sorted.sort((a, b) => {
      if (a.discovered !== b.discovered) return a.discovered ? -1 : 1
      if (a.count !== b.count) return b.count - a.count
      return byName(a, b)
    })
  }
  return sorted
})

const visibleCakes = computed(() =>
  filteredCakes.value.slice(0, visibleLimit.value),
)

const remainingCount = computed(() =>
  Math.max(0, filteredCakes.value.length - visibleCakes.value.length),
)

const filtersActive = computed(() => Boolean(
  searchText.value.trim() || activeFilter.value !== 'all' || regionFilter.value || originFilter.value,
))

const resultLine = computed(() => {
  const shown = visibleCakes.value.length
  const total = filteredCakes.value.length
  const noun = total === 1 ? 'cake' : 'cakes'
  if (filtersActive.value) return `Showing ${shown} of ${total} matching ${noun} (${totalCakes.value} in the catalog)`
  return `Showing ${shown} of ${total} ${noun}`
})

function showMore() {
  visibleLimit.value += PAGE_SIZE
}

function showAll() {
  visibleLimit.value = filteredCakes.value.length
}

function clearFilters() {
  searchText.value = ''
  activeFilter.value = 'all'
  regionFilter.value = ''
  originFilter.value = ''
}

function dexNumber(n) {
  return `#${String(n).padStart(3, '0')}`
}

function sliceWord(n) {
  return n === 1 ? 'slice' : 'slices'
}

async function openDetail(ck, event) {
  lastFocus = event && event.currentTarget ? event.currentTarget : (globalThis.document ? globalThis.document.activeElement : null)
  selectedId.value = ck.id
  await nextTick()
  if (dialogEl.value) {
    const btn = dialogEl.value.querySelector('[data-close]')
    if (btn) btn.focus()
  }
}

async function closeDetail() {
  selectedId.value = ''
  await nextTick()
  if (lastFocus && typeof lastFocus.focus === 'function' && lastFocus.isConnected !== false) lastFocus.focus()
  lastFocus = null
}

function onKeydown(event) {
  if (!selectedId.value) return
  if (event.key === 'Escape') {
    event.preventDefault()
    closeDetail()
  } else if (event.key === 'ArrowLeft') {
    stepDetail(-1)
  } else if (event.key === 'ArrowRight') {
    stepDetail(1)
  } else if (event.key === 'Tab' && dialogEl.value) {
    // Keep keyboard focus inside the open dialog.
    const focusable = [...dialogEl.value.querySelectorAll('button:not(:disabled), a[href], [tabindex]:not([tabindex="-1"])')]
    if (focusable.length === 0) return
    const first = focusable[0]
    const last = focusable[focusable.length - 1]
    const active = globalThis.document.activeElement
    if (event.shiftKey && (active === first || !dialogEl.value.contains(active))) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && (active === last || !dialogEl.value.contains(active))) {
      event.preventDefault()
      first.focus()
    }
  }
}

const selected = computed(() => (
  selectedId.value ? enrichedCakes.value.find((ck) => ck.id === selectedId.value) || null : null
))

const selectedIndex = computed(() => (
  selectedId.value ? filteredCakes.value.findIndex((ck) => ck.id === selectedId.value) : -1
))

function stepDetail(delta) {
  const i = selectedIndex.value
  if (i < 0) return
  const next = filteredCakes.value[i + delta]
  if (next) selectedId.value = next.id
}

const detailHistory = computed(() => {
  const ck = selected.value
  if (!ck) return []
  return ck.history.map((cl, i) => ({
    key: typeof cl.id === 'string' && cl.id ? cl.id : `${cl.seq}-${i}`,
    seq: Number.isFinite(cl.seq) ? cl.seq : null,
    note: typeof cl.feedback === 'string' ? cl.feedback.trim() : '',
    size: sizeLabel(cl),
    sizeKey: SIZE_RANK[cl.size] ? cl.size : 'slice',
    bot: botNameOf(cl),
    hue: hueOf(botIdOf(cl)),
    iso: isoTime(cl.created_unix_ms),
    exact: localTime(cl.created_unix_ms),
    rel: relativeTime(cl.created_unix_ms),
  }))
})

const portionBreakdown = computed(() => {
  const ck = selected.value
  if (!ck) return []
  const counts = { sliver: 0, slice: 0, wedge: 0, slab: 0 }
  for (const cl of ck.history) if (cl.size in counts) counts[cl.size] += 1
  return [
    { key: 'sliver', label: 'Sliver' },
    { key: 'slice', label: 'Slice' },
    { key: 'wedge', label: 'Wedge' },
    { key: 'slab', label: 'Slab' },
  ].map((p) => ({ ...p, count: counts[p.key] }))
})
</script>

<template>
  <section
    aria-labelledby="cakedex-heading"
    class="block display-case cake-dex"
    data-testid="cake-dex"
  >
    <header class="case-header">
      <div>
        <p class="case-kicker">
          Cake-Dex · World cakes
        </p>
        <h2 id="cakedex-heading">
          Discovered {{ discoveredCount }} / {{ cakes.length }} World Cakes
        </h2>
        <p class="case-lede">
          Every cake in the world almanac, waiting to be tasted. Kind words unlock new cakes; pick any card for its story and tasting history.
        </p>
      </div>
      <div
        aria-label="Cake-Dex view"
        class="view-toggle"
        role="group"
      >
        <button
          :aria-pressed="view === 'showcase'"
          class="chip"
          data-testid="dex-view-showcase"
          type="button"
          @click="setView('showcase')"
        >
          ▦ Showcase grid
        </button>
        <button
          :aria-pressed="view === 'index'"
          class="chip"
          data-testid="dex-view-index"
          type="button"
          @click="setView('index')"
        >
          ☰ Compact index
        </button>
      </div>
    </header>

    <dl
      class="tasting-stats dex-stats"
      data-testid="dex-stats"
    >
      <div class="stat">
        <dt>Discovered</dt>
        <dd>{{ discoveredCount }}<span class="stat-of"> / {{ cakes.length }}</span></dd>
        <div
          :aria-valuemax="cakes.length || 256"
          :aria-valuenow="discoveredCount"
          aria-label="Cake-Dex discovery progress"
          aria-valuemin="0"
          class="dex-bar"
          role="progressbar"
        >
          <span :style="{ width: `${progressWidth}%` }" />
        </div>
        <p class="stat-sub">
          {{ progressPercent }}% of the catalog
        </p>
      </div>
      <div class="stat">
        <dt>Still a mystery</dt>
        <dd>{{ undiscoveredCount }}</dd>
        <p class="stat-sub">
          cakes left to discover
        </p>
      </div>
      <div class="stat">
        <dt>Origins tasted</dt>
        <dd>{{ uniqueOriginsCollected }}<span class="stat-of"> / {{ totalOrigins }}</span></dd>
        <p class="stat-sub">
          world origins collected
        </p>
      </div>
      <div class="stat stat-favorite">
        <dt>House favorite</dt>
        <dd class="favorite-name">
          <template v-if="houseFavorite">
            <img
              :src="artFor(houseFavorite.id)"
              alt=""
              height="40"
              width="40"
            >
            <span>{{ houseFavorite.name }}</span>
          </template>
          <template v-else>
            —
          </template>
        </dd>
        <p class="stat-sub">
          <template v-if="houseFavorite">
            most earned · {{ houseFavorite.count }} {{ sliceWord(houseFavorite.count) }}
          </template>
          <template v-else>
            no slices yet
          </template>
        </p>
      </div>
      <div class="stat">
        <dt>Slices earned</dt>
        <dd>{{ totalSlices }}</dd>
        <p class="stat-sub">
          across {{ discoveredCount }} {{ discoveredCount === 1 ? 'cake' : 'cakes' }}
        </p>
      </div>
    </dl>

    <div
      class="case-controls dex-controls-panel"
      data-testid="dex-controls"
    >
      <label class="case-search">
        <span class="control-label">Search</span>
        <input
          v-model="searchText"
          aria-label="Search Cake-Dex"
          data-testid="dex-search"
          placeholder="Cake, origin, or lore…"
          type="search"
        >
      </label>
      <label class="case-sort">
        <span class="control-label">Sort</span>
        <ThemedSelect
          v-model="sortBy"
          test-id="dex-sort"
          :options="DEX_SORT_OPTIONS"
        />
      </label>
      <fieldset class="case-filter">
        <legend class="control-label">
          Status
        </legend>
        <div
          aria-label="Filter Cake-Dex"
          class="chip-row dex-filters"
          role="group"
        >
          <button
            :aria-pressed="activeFilter === 'all'"
            :class="['chip', 'gate-pill', { active: activeFilter === 'all' }]"
            type="button"
            @click="activeFilter = 'all'"
          >
            All <span class="chip-n">{{ cakes.length }}</span>
          </button>
          <button
            :aria-pressed="activeFilter === 'discovered'"
            :class="['chip', 'gate-pill', { active: activeFilter === 'discovered' }]"
            type="button"
            @click="activeFilter = 'discovered'"
          >
            Tasted <span class="chip-n">{{ discoveredCount }}</span>
          </button>
          <button
            :aria-pressed="activeFilter === 'undiscovered'"
            :class="['chip', 'gate-pill', { active: activeFilter === 'undiscovered' }]"
            type="button"
            @click="activeFilter = 'undiscovered'"
          >
            Mystery <span class="chip-n">{{ undiscoveredCount }}</span>
          </button>
        </div>
      </fieldset>
      <fieldset class="case-filter">
        <legend class="control-label">
          Region
        </legend>
        <div class="chip-row dex-regions">
          <button
            :aria-pressed="regionFilter === ''"
            class="chip"
            type="button"
            @click="regionFilter = ''"
          >
            Everywhere
          </button>
          <button
            v-for="r in regionOptions"
            :key="r.id"
            :aria-pressed="regionFilter === r.id"
            class="chip"
            type="button"
            @click="regionFilter = regionFilter === r.id ? '' : r.id"
          >
            {{ r.label }} <span class="chip-n">{{ r.count }}</span>
          </button>
          <label class="origin-select">
            <span class="control-label">Origin</span>
            <ThemedSelect
              v-model="originFilter"
              test-id="dex-origin"
              size="compact"
              :options="originSelectOptions"
            />
          </label>
        </div>
      </fieldset>
    </div>

    <div class="case-status">
      <p
        aria-live="polite"
        class="status-line"
      >
        {{ resultLine }}
      </p>
      <button
        v-if="filtersActive"
        class="quiet clear-btn"
        type="button"
        @click="clearFilters"
      >
        Clear filters
      </button>
    </div>

    <p
      v-if="loading && cakes.length === 0"
      class="status-line"
    >
      Loading World Cakes…
    </p>

    <p
      v-else-if="visibleCakes.length === 0"
      class="empty-case dex-empty"
    >
      <template v-if="activeFilter === 'discovered' && discoveredCount === 0">
        No slices collected yet — compliment your bot or bake from the Mixing Bowl to unlock your first cake!
      </template>
      <template v-else>
        No cakes match that filter.
      </template>
    </p>

    <ol
      v-else
      class="dex-grid"
      :class="view === 'index' ? 'is-index' : 'is-showcase'"
    >
      <li
        v-for="ck in visibleCakes"
        :key="ck.id"
      >
        <article
          :class="['dex-card', ck.discovered ? 'is-discovered' : 'is-mystery', view === 'index' ? 'is-compact' : '']"
          :data-cake-id="ck.id"
        >
          <button
            class="dex-open"
            type="button"
            :aria-label="ck.discovered ? `Open ${ck.name} in the Cake-Dex` : `Open mystery cake ${dexNumber(ck.dexNo)} from ${ck.origin || 'the world bakery'}`"
            @click="openDetail(ck, $event)"
          >
            <span class="dex-no mono">{{ dexNumber(ck.dexNo) }}</span>
            <span
              class="dex-art"
              :class="{ 'dex-mystery-art': !ck.discovered }"
            >
              <img
                v-if="artFor(ck.id)"
                :alt="ck.discovered ? ck.name : ''"
                :aria-hidden="ck.discovered ? undefined : 'true'"
                :src="artFor(ck.id)"
                height="96"
                loading="lazy"
                width="96"
              >
              <span
                v-if="!ck.discovered"
                aria-hidden="true"
                class="dex-qmark"
              >?</span>
              <span
                v-if="ck.discovered && ck.count > 1"
                class="dex-count"
              >×{{ ck.count }}</span>
            </span>
            <span class="dex-text">
              <strong class="dex-name">{{ ck.discovered ? ck.name : '???' }}</strong>
              <span class="dex-origin"><span aria-hidden="true">✦</span> {{ ck.origin || 'World Bakery' }}</span>
              <span
                v-if="ck.discovered"
                class="dex-badges"
              >
                <span class="dex-slices">×{{ ck.count }} {{ sliceWord(ck.count) }}</span>
                <span
                  v-if="ck.bestLabel"
                  class="dex-best"
                  :class="`size-${ck.bestSize}`"
                >Best: {{ ck.bestLabel.toLowerCase() }}</span>
              </span>
              <span
                v-else
                class="dex-badges"
              >
                <span class="dex-locked">Not yet tasted</span>
              </span>
              <span
                v-if="ck.discovered && ck.description"
                class="dex-lore"
              >{{ ck.description }}</span>
              <span
                v-else-if="!ck.discovered"
                class="dex-lore is-hint"
              >A mystery from {{ ck.origin || 'somewhere delicious' }}. Keep spreading kind words to reveal it.</span>
            </span>
          </button>
          <footer
            v-if="ck.discovered"
            class="dex-foot"
          >
            <span
              v-for="bot in ck.bots.slice(0, 2)"
              :key="bot.id"
              class="dex-bot"
              :class="`hue-${bot.hue}`"
              :title="`${bot.name} earned ${bot.count} ${sliceWord(bot.count)}`"
            >
              <span
                aria-hidden="true"
                class="bot-dot"
              />
              {{ bot.name }}<template v-if="ck.bots.length > 1"> · {{ bot.count }}</template>
            </span>
            <span
              v-if="ck.bots.length > 2"
              class="dex-bot-more"
            >+{{ ck.bots.length - 2 }}</span>
            <time
              v-if="ck.lastMs"
              class="dex-when"
              :datetime="isoTime(ck.lastMs)"
              :title="localTime(ck.lastMs)"
            >{{ relativeTime(ck.lastMs) }}</time>
          </footer>
        </article>
      </li>
    </ol>

    <div
      v-if="remainingCount > 0"
      class="case-more dex-more"
    >
      <button
        class="primary"
        data-testid="dex-show-more"
        type="button"
        @click="showMore"
      >
        Show {{ Math.min(PAGE_SIZE, remainingCount) }} more
      </button>
      <button
        type="button"
        @click="showAll"
      >
        Show all {{ filteredCakes.length }}
      </button>
      <span class="status-line">{{ remainingCount }} more in the almanac</span>
    </div>

    <Teleport to="body">
      <div
        v-if="selected"
        class="tasting-overlay"
        @click.self="closeDetail"
      >
        <div
          ref="dialogEl"
          aria-labelledby="dex-dialog-title"
          aria-modal="true"
          class="tasting-dialog dex-dialog"
          data-testid="dex-dialog"
          role="dialog"
        >
          <button
            aria-label="Close cake details"
            class="dialog-close"
            data-close
            type="button"
            @click="closeDetail"
          >
            ✕
          </button>
          <div class="dialog-hero">
            <div
              class="dialog-art"
              :class="{ 'is-mystery': !selected.discovered }"
            >
              <img
                v-if="artFor(selected.id)"
                :alt="selected.discovered ? selected.name : ''"
                :src="artFor(selected.id)"
                height="192"
                width="192"
              >
              <span
                v-if="!selected.discovered"
                aria-hidden="true"
                class="dialog-qmark"
              >?</span>
            </div>
            <div>
              <p class="case-kicker">
                Cake-Dex · {{ dexNumber(selected.dexNo) }}
              </p>
              <h3 id="dex-dialog-title">
                {{ selected.discovered ? selected.name : 'Mystery cake' }}
              </h3>
              <p class="dialog-tags">
                <span
                  class="dex-status-pill"
                  :class="selected.discovered ? 'is-tasted' : 'is-mystery'"
                >{{ selected.discovered ? '✓ Tasted' : '? Not yet tasted' }}</span>
                <span
                  v-if="selected.origin"
                  class="origin-pill"
                >✦ {{ selected.origin }}</span>
                <span
                  v-if="labelFor(REGIONS, selected.region)"
                  class="origin-pill"
                >{{ labelFor(REGIONS, selected.region) }}</span>
              </p>
            </div>
          </div>

          <section class="dialog-lore">
            <h4>From the cake almanac</h4>
            <p v-if="selected.discovered && selected.description">
              {{ selected.description }}
            </p>
            <p
              v-else-if="selected.discovered"
              class="muted"
            >
              No almanac notes for this cake yet.
            </p>
            <p
              v-else
              class="muted"
            >
              This page is still blank. Its story is revealed the first time a kind word earns this cake.
            </p>
          </section>

          <dl
            v-if="selected.discovered"
            class="dialog-facts"
          >
            <div v-if="selected.base">
              <dt>Base</dt>
              <dd>{{ selected.base }}</dd>
            </div>
            <div v-if="selected.shape">
              <dt>Shape</dt>
              <dd>{{ selected.shape }}</dd>
            </div>
            <div v-if="selected.layers">
              <dt>Layers</dt>
              <dd>{{ selected.layers }}</dd>
            </div>
            <div v-if="selected.filling && selected.filling !== 'none'">
              <dt>Filling</dt>
              <dd>{{ selected.filling }}</dd>
            </div>
          </dl>

          <template v-if="selected.discovered">
            <dl class="dialog-meta">
              <div>
                <dt>Times earned</dt>
                <dd>{{ selected.count }} {{ sliceWord(selected.count) }}</dd>
              </div>
              <div v-if="selected.bestLabel">
                <dt>Largest portion</dt>
                <dd>{{ selected.bestLabel }}</dd>
              </div>
              <div v-if="selected.lastMs">
                <dt>Last tasted</dt>
                <dd>
                  <time :datetime="isoTime(selected.lastMs)">{{ localTime(selected.lastMs) }}</time>
                  <span class="muted"> · {{ relativeTime(selected.lastMs) }}</span>
                </dd>
              </div>
              <div>
                <dt>Earned by</dt>
                <dd class="dialog-bots">
                  <span
                    v-for="bot in selected.bots"
                    :key="bot.id"
                    class="dex-bot"
                    :class="`hue-${bot.hue}`"
                  >
                    <span
                      aria-hidden="true"
                      class="bot-dot"
                    />
                    {{ bot.name }} · {{ bot.count }}
                  </span>
                </dd>
              </div>
            </dl>

            <div
              class="portion-row"
              aria-label="Portions received"
            >
              <span
                v-for="p in portionBreakdown"
                :key="p.key"
                class="portion-chip"
                :class="[`size-${p.key}`, { 'is-zero': p.count === 0 }]"
              >
                <strong>{{ p.count }}</strong> {{ p.label }}
              </span>
            </div>

            <section class="dialog-history">
              <h4>Tasting history · kind words that unlocked it</h4>
              <ol class="history-list">
                <li
                  v-for="h in detailHistory"
                  :key="h.key"
                  class="history-item"
                  :class="`size-${h.sizeKey}`"
                >
                  <p class="history-head">
                    <span
                      v-if="h.seq !== null"
                      class="mono"
                    >#{{ h.seq }}</span>
                    <span
                      v-if="h.size"
                      class="size-pill"
                    >{{ h.size }}</span>
                    <span
                      class="dex-bot"
                      :class="`hue-${h.hue}`"
                    >
                      <span
                        aria-hidden="true"
                        class="bot-dot"
                      />
                      {{ h.bot }}
                    </span>
                    <time
                      v-if="h.iso"
                      class="muted"
                      :datetime="h.iso"
                      :title="h.exact"
                    >{{ h.rel }}</time>
                  </p>
                  <blockquote
                    v-if="h.note"
                    class="history-quote"
                  >
                    “{{ h.note }}”
                  </blockquote>
                  <p
                    v-else
                    class="history-quote muted"
                  >
                    A slice given without a note.
                  </p>
                </li>
              </ol>
            </section>
          </template>

          <p
            v-else
            class="mystery-callout"
          >
            Not yet tasted — keep spreading kind words! Somewhere in the bakery, this cake from {{ selected.origin || 'the world' }} is waiting for its first slice.
          </p>

          <div class="dialog-nav">
            <button
              :disabled="selectedIndex <= 0"
              type="button"
              @click="stepDetail(-1)"
            >
              ← Previous
            </button>
            <span class="status-line">{{ selectedIndex >= 0 ? selectedIndex + 1 : '–' }} of {{ filteredCakes.length }}</span>
            <button
              :disabled="selectedIndex < 0 || selectedIndex >= filteredCakes.length - 1"
              type="button"
              @click="stepDetail(1)"
            >
              Next →
            </button>
          </div>
        </div>
      </div>
    </Teleport>
  </section>
</template>

<style scoped>
.cake-dex {
  --case-gap: 1rem;
  margin-top: 1.75rem;
}

.case-header {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 1rem;
}

.case-kicker {
  margin: 0 0 0.2rem;
  font-family: var(--font-display);
  font-size: 0.8rem;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--pink-text);
}

.case-lede {
  margin-top: 0.35rem;
  max-width: 42rem;
  color: var(--muted);
}

.view-toggle {
  display: inline-flex;
  gap: 0.4rem;
  padding: 0.3rem;
  border: 0.1875rem solid var(--border);
  border-radius: 62.4375rem;
  background: var(--surface);
  box-shadow: 0.1875rem 0.1875rem 0 var(--shadow);
}

.view-toggle .chip {
  border-width: 0.125rem;
  box-shadow: none;
}

@media (max-width: 40rem) {
  .view-toggle .chip {
    flex: 1 1 0;
    padding-left: 0.5rem;
    padding-right: 0.5rem;
    white-space: nowrap;
    overflow-wrap: normal;
  }
}

.tasting-stats {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(9.5rem, 1fr));
  gap: 0.75rem;
  margin: 1.25rem 0 0;
  padding: 0.9rem;
  border: 0.1875rem solid var(--border);
  border-radius: 1.35rem;
  background: linear-gradient(180deg, var(--surface) 0%, var(--surface-alt) 100%);
  box-shadow: 0.25rem 0.25rem 0 var(--shadow);
}

.stat {
  min-width: 0;
  padding: 0.55rem 0.7rem;
  border: 0.125rem solid var(--border);
  border-radius: 0.9rem;
  background: var(--surface);
}

.stat dt {
  font-family: var(--font-display);
  font-size: 0.75rem;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--muted);
}

.stat dd {
  margin: 0.1rem 0 0;
  font-family: var(--font-display);
  font-size: 1.8rem;
  font-weight: 700;
  line-height: 1.1;
  color: var(--fg);
}

.stat-of {
  font-size: 1rem;
  color: var(--muted);
}

.stat-sub {
  margin-top: 0.15rem;
  font-size: 0.78rem;
  color: var(--muted);
}

.stat-favorite {
  grid-column: span 2;
}

.favorite-name {
  display: flex !important;
  align-items: center;
  gap: 0.5rem;
  font-size: 1.15rem !important;
  line-height: 1.2 !important;
}

.favorite-name img {
  width: 2.5rem;
  height: 2.5rem;
  object-fit: contain;
  flex: 0 0 auto;
  image-rendering: pixelated;
}

.favorite-name span {
  overflow-wrap: anywhere;
}

.dex-bar {
  margin-top: 0.4rem;
  height: 0.55rem;
  border: 0.125rem solid var(--border);
  border-radius: 62.4375rem;
  background: var(--surface-alt);
  overflow: hidden;
}

.dex-bar span {
  display: block;
  height: 100%;
  min-width: 0.3rem;
  background: linear-gradient(90deg, var(--primary), var(--accent-gold));
}

.case-controls {
  display: grid;
  grid-template-columns: minmax(14rem, 2fr) minmax(10rem, 1fr);
  gap: 0.75rem 1rem;
  margin-top: 1rem;
  padding: 0.9rem 1rem;
  border: 0.1875rem dashed var(--border);
  border-radius: 1.2rem;
  background: var(--surface-alt);
}

.case-search,
.case-sort {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
}

.case-search input,
.case-sort .themed-select,
.origin-select .themed-select  {
  width: 100%;
  max-width: none;
  min-width: 0;
}

.case-search input::placeholder {
  color: var(--muted);
  opacity: 1;
}

.control-label {
  font-family: var(--font-display);
  font-size: 0.78rem;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--muted);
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
  align-items: center;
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

.origin-select {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  margin-left: auto;
  min-width: 0;
  max-width: 100%;
}

.origin-select .themed-select  {
  width: auto;
  max-width: 18rem;
}

.case-status {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  margin-top: 0.9rem;
}

.clear-btn {
  min-height: 2rem;
  padding: 0.15rem 0.7rem;
  font-size: 0.82rem;
}

.empty-case {
  margin-top: 1rem;
  padding: 1.25rem;
  border: 0.1875rem dashed var(--border);
  border-radius: 1.2rem;
  background: var(--surface);
  color: var(--muted);
  text-align: center;
}

.dex-grid {
  list-style: none;
  margin: 1.1rem 0 0;
  padding: 0;
}

.dex-grid.is-showcase {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(15.5rem, 1fr));
  gap: var(--case-gap);
  align-items: stretch;
}

.dex-grid.is-index {
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
}

.dex-grid > li {
  min-width: 0;
  display: flex;
}

.dex-card {
  position: relative;
  display: flex;
  flex-direction: column;
  width: 100%;
  min-width: 0;
  padding: 0;
  border: 0.1875rem solid var(--border);
  border-radius: 1.35rem;
  background: var(--surface);
  color: var(--fg);
  box-shadow: 0.25rem 0.25rem 0 var(--shadow);
  overflow: hidden;
  text-align: left;
  align-items: stretch;
  gap: 0;
  opacity: 1;
  transition: transform 0.16s ease, box-shadow 0.16s ease;
}

.dex-card::before {
  content: "";
  position: absolute;
  inset: 0 0 auto 0;
  height: 0.45rem;
  background: linear-gradient(90deg, var(--primary), var(--accent-gold));
  z-index: 1;
}

.dex-card.is-mystery {
  background: var(--surface-alt);
  border-style: dashed;
  box-shadow: 0.1875rem 0.1875rem 0 var(--shadow);
}

.dex-card.is-mystery::before {
  background: repeating-linear-gradient(90deg, var(--border) 0 0.5rem, transparent 0.5rem 1rem);
  opacity: 0.55;
}

.dex-card.is-discovered,
.dex-card.is-mystery {
  color: var(--fg);
}

.dex-card.is-discovered .dex-origin {
  color: var(--fg);
}

.dex-card:hover {
  transform: translate(-0.0625rem, -0.125rem);
  box-shadow: 0.375rem 0.375rem 0 var(--shadow);
}

.dex-open {
  all: unset;
  box-sizing: border-box;
  cursor: pointer;
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  grid-template-areas:
    "art art"
    "text text";
  justify-items: center;
  gap: 0.6rem;
  padding: 1.15rem 1rem 0.8rem;
  color: var(--fg);
  flex: 1 1 auto;
}

.dex-open:focus-visible {
  outline: 0.1875rem solid var(--focus);
  outline-offset: -0.3125rem;
  border-radius: 1.2rem;
}

.dex-no {
  position: absolute;
  top: 0.75rem;
  left: 0.8rem;
  font-size: 0.74rem;
  font-weight: 700;
  color: var(--muted);
}

.mono {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}

.dex-art {
  grid-area: art;
  position: relative;
  display: grid;
  place-items: center;
  width: 6.5rem;
  height: 6.5rem;
  padding: 0.35rem;
  border: 0.1875rem solid var(--border);
  border-radius: 1.2rem;
  background: radial-gradient(circle at 50% 40%, var(--surface) 0 55%, var(--surface-alt) 100%);
  box-shadow: 0.1875rem 0.1875rem 0 var(--shadow);
}

.dex-art img {
  width: 100%;
  height: 100%;
  object-fit: contain;
  image-rendering: pixelated;
}

.dex-mystery-art {
  border-style: dashed;
  background:
    radial-gradient(circle at 50% 45%, var(--surface-alt) 0 60%, var(--grid) 100%);
}

.dex-mystery-art img {
  filter: brightness(0) invert(1);
  opacity: 0.28;
}

.dex-qmark {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  font-family: var(--font-display);
  font-weight: 900;
  font-size: 2.2rem;
  color: var(--fg);
  text-shadow: 0 0 0.375rem var(--surface-alt), 0 0 0.625rem var(--surface-alt);
}

.dex-count {
  position: absolute;
  top: -0.45rem;
  right: -0.6rem;
  padding: 0.05rem 0.5rem;
  border-radius: 62.4375rem;
  border: 0.125rem solid #2a1b2e;
  background: var(--accent-gold);
  color: #2a1b2e;
  font-family: var(--font-display);
  font-weight: 900;
  font-size: 0.74rem;
}

.dex-text {
  grid-area: text;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.35rem;
  min-width: 0;
  width: 100%;
  text-align: center;
}

.dex-name {
  font-family: var(--font-display);
  font-size: 1.08rem;
  line-height: 1.2;
  color: var(--fg);
  overflow-wrap: anywhere;
}

.is-mystery .dex-name {
  letter-spacing: 0.2em;
  color: var(--muted);
}

.dex-origin {
  display: inline-block;
  padding: 0.05rem 0.55rem;
  border: 0.09375rem dashed var(--border);
  border-radius: 62.4375rem;
  background: var(--surface-alt);
  color: var(--fg);
  font-size: 0.78rem;
  font-weight: 600;
}

.is-mystery .dex-origin {
  background: var(--surface);
}

.dex-origin span {
  color: var(--pink-text);
}

.dex-badges {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.35rem;
}

.dex-slices,
.dex-best,
.dex-locked {
  display: inline-block;
  padding: 0.05rem 0.55rem;
  border: 0.125rem solid var(--border);
  border-radius: 62.4375rem;
  font-family: var(--font-display);
  font-size: 0.72rem;
  font-weight: 700;
}

.dex-slices {
  background: var(--accent-gold);
  color: #2a1b2e;
}

.dex-best {
  background: var(--surface);
  color: var(--fg);
  border-left-width: 0.375rem;
  border-left-color: var(--primary);
}

.dex-best.size-sliver { border-left-color: var(--accent-cyan); }
.dex-best.size-slice { border-left-color: var(--primary); }
.dex-best.size-wedge { border-left-color: var(--accent-gold); }
.dex-best.size-slab { border-left-color: var(--pink-text); }

.dex-locked {
  border-style: dashed;
  background: var(--surface);
  color: var(--muted);
}

.dex-lore {
  display: -webkit-box;
  overflow: hidden;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  font-size: 0.84rem;
  line-height: 1.4;
  color: var(--muted);
}

.dex-lore.is-hint {
  font-style: italic;
  -webkit-line-clamp: 3;
}

.dex-foot {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.35rem 0.5rem;
  padding: 0.55rem 0.9rem 0.75rem;
  border-top: 0.125rem dotted var(--border);
  margin: 0 0.2rem;
}

.dex-bot {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  max-width: 100%;
  padding: 0.02rem 0.5rem;
  border: 0.125rem solid var(--border);
  border-radius: 62.4375rem;
  background: var(--surface-alt);
  color: var(--fg);
  font-size: 0.74rem;
  font-weight: 600;
}

.bot-dot {
  width: 0.55rem;
  height: 0.55rem;
  flex: 0 0 auto;
  border-radius: 50%;
  border: 0.09375rem solid var(--border);
  background: var(--primary);
}

.hue-1 .bot-dot { background: var(--accent-cyan); }
.hue-2 .bot-dot { background: var(--accent-gold); }
.hue-3 .bot-dot { background: var(--good-border); }
.hue-4 .bot-dot { background: var(--pink-text); }

.dex-bot-more {
  font-size: 0.74rem;
  color: var(--muted);
  font-weight: 700;
}

.dex-when {
  margin-left: auto;
  font-size: 0.76rem;
  color: var(--muted);
}

/* Compact index: one ledger row per cake. */
.dex-card.is-compact {
  border-radius: 1rem;
}

.dex-card.is-compact .dex-open {
  grid-template-columns: auto minmax(0, 1fr);
  grid-template-areas: "art text";
  align-items: center;
  justify-items: start;
  gap: 0.85rem;
  padding: 0.75rem 0.9rem 0.6rem 3.6rem;
}

.dex-card.is-compact .dex-no {
  top: 50%;
  left: 0.7rem;
  transform: translateY(-50%);
}

.dex-card.is-compact .dex-art {
  width: 3.6rem;
  height: 3.6rem;
  border-width: 0.125rem;
  border-radius: 0.8rem;
  box-shadow: 0.125rem 0.125rem 0 var(--shadow);
}

.dex-card.is-compact .dex-qmark {
  font-size: 1.4rem;
}

.dex-card.is-compact .dex-text {
  align-items: flex-start;
  text-align: left;
  gap: 0.25rem;
}

.dex-card.is-compact .dex-badges {
  justify-content: flex-start;
}

.dex-card.is-compact .dex-lore {
  -webkit-line-clamp: 1;
}

.dex-card.is-compact .dex-foot {
  padding: 0.4rem 0.9rem 0.5rem 3.6rem;
}

@media (min-width: 56rem) {
  .dex-card.is-compact {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
  }

  .dex-card.is-compact .dex-foot {
    border-top: 0;
    border-left: 0.125rem dotted var(--border);
    margin: 0.4rem 0;
    padding: 0.2rem 0.9rem;
    max-width: 20rem;
    justify-content: flex-end;
  }
}

.case-more {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 0.6rem;
  margin-top: 1.25rem;
}

@media (max-width: 40rem) {
  .case-controls {
    grid-template-columns: 1fr;
  }

  .stat-favorite {
    grid-column: 1 / -1;
  }

  .origin-select {
    margin-left: 0;
    width: 100%;
  }

  .origin-select .themed-select  {
    flex: 1 1 auto;
    max-width: none;
  }

  .view-toggle {
    width: 100%;
    justify-content: center;
  }

  .dex-grid.is-showcase {
    grid-template-columns: repeat(auto-fill, minmax(10.5rem, 1fr));
  }
}

@media (max-width: 26rem) {
  .dex-grid.is-showcase {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 22.5rem) {
  .origin-select {
    flex-direction: column;
    align-items: stretch;
    gap: 0.25rem;
  }

  .origin-select .control-label {
    white-space: nowrap;
  }
}

@media (prefers-reduced-motion: reduce) {
  .dex-card,
  .dex-card:hover {
    transition: none;
    transform: none;
  }
}
</style>

<style>
/* Cake-Dex dialog extras. The shared .tasting-overlay/.tasting-dialog look comes
   from ClaimLog.vue; everything here uses theme tokens for light and dark. */
.dex-dialog .dialog-art.is-mystery {
  position: relative;
  border-style: dashed;
}

.dex-dialog .dialog-art.is-mystery img {
  filter: brightness(0) invert(1);
  opacity: 0.28;
}

.dex-dialog .dialog-qmark {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  font-family: var(--font-display);
  font-weight: 900;
  font-size: 3rem;
  color: var(--fg);
}

.dex-dialog .dex-status-pill {
  display: inline-block;
  padding: 0.1rem 0.6rem;
  border: 0.125rem solid var(--border);
  border-radius: 62.4375rem;
  font-family: var(--font-display);
  font-size: 0.78rem;
  font-weight: 700;
}

.dex-dialog .dex-status-pill.is-tasted {
  background: var(--good-bg);
  color: var(--fg);
  border-color: var(--good-border);
}

.dex-dialog .dex-status-pill.is-mystery {
  background: var(--surface-alt);
  color: var(--fg);
  border-style: dashed;
}

.dex-dialog .dialog-facts {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
  margin: 0.8rem 0 0;
}

.dex-dialog .dialog-facts > div {
  display: inline-flex;
  gap: 0.35rem;
  padding: 0.1rem 0.6rem;
  border: 0.09375rem solid var(--border);
  border-radius: 62.4375rem;
  background: var(--surface-alt);
  font-size: 0.8rem;
}

.dex-dialog .dialog-facts dt {
  color: var(--muted);
  font-weight: 700;
}

.dex-dialog .dialog-facts dd {
  margin: 0;
  color: var(--fg);
  text-transform: capitalize;
}

.dex-dialog .dialog-bots {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
}

.dex-dialog .dex-bot,
.dex-dialog .bot-dot {
  display: inline-flex;
  align-items: center;
}

.dex-dialog .dex-bot {
  gap: 0.35rem;
  padding: 0.02rem 0.5rem;
  border: 0.125rem solid var(--border);
  border-radius: 62.4375rem;
  background: var(--surface);
  color: var(--fg);
  font-size: 0.78rem;
  font-weight: 600;
}

.dex-dialog .bot-dot {
  width: 0.55rem;
  height: 0.55rem;
  border-radius: 50%;
  border: 0.09375rem solid var(--border);
  background: var(--primary);
}

.dex-dialog .hue-1 .bot-dot { background: var(--accent-cyan); }
.dex-dialog .hue-2 .bot-dot { background: var(--accent-gold); }
.dex-dialog .hue-3 .bot-dot { background: var(--good-border); }
.dex-dialog .hue-4 .bot-dot { background: var(--pink-text); }

.dex-dialog .portion-row {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 0.4rem;
  margin-top: 0.8rem;
}

.dex-dialog .portion-chip {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 0.3rem 0.2rem;
  border: 0.125rem solid var(--border);
  border-radius: 0.7rem;
  background: var(--surface-alt);
  color: var(--fg);
  font-size: 0.76rem;
}

.dex-dialog .portion-chip strong {
  font-family: var(--font-display);
  font-size: 1.1rem;
}

.dex-dialog .portion-chip.size-sliver { border-top: 0.3125rem solid var(--accent-cyan); }
.dex-dialog .portion-chip.size-slice { border-top: 0.3125rem solid var(--primary); }
.dex-dialog .portion-chip.size-wedge { border-top: 0.3125rem solid var(--accent-gold); }
.dex-dialog .portion-chip.size-slab { border-top: 0.3125rem solid var(--pink-text); }

.dex-dialog .portion-chip.is-zero {
  opacity: 0.7;
  border-style: dashed;
  border-top-style: solid;
}

.dex-dialog .dialog-history {
  margin-top: 1.1rem;
}

.dex-dialog .dialog-history h4 {
  margin: 0 0 0.5rem;
  font-family: var(--font-display);
  font-size: 0.8rem;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--pink-text);
}

.dex-dialog .history-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
}

.dex-dialog .history-item {
  padding: 0.6rem 0.8rem;
  border: 0.125rem solid var(--border);
  border-left: 0.375rem solid var(--primary);
  border-radius: 0.8rem;
  background: var(--surface-alt);
}

.dex-dialog .history-item.size-sliver { border-left-color: var(--accent-cyan); }
.dex-dialog .history-item.size-wedge { border-left-color: var(--accent-gold); }
.dex-dialog .history-item.size-slab { border-left-color: var(--pink-text); }

.dex-dialog .history-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem;
  margin: 0;
  font-size: 0.8rem;
}

.dex-dialog .history-head .mono {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-weight: 700;
  color: var(--muted);
}

.dex-dialog .history-quote {
  margin: 0.35rem 0 0;
  color: var(--fg);
  font-size: 1rem;
  line-height: 1.45;
  overflow-wrap: anywhere;
}

.dex-dialog .mystery-callout {
  margin: 1rem 0 0;
  padding: 0.9rem 1rem;
  border: 0.1875rem dashed var(--border);
  border-radius: 1rem;
  background: var(--surface-alt);
  color: var(--fg);
  text-align: center;
}

@media (max-width: 26rem) {
  .dex-dialog .portion-row {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>

