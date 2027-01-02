<script setup>
import { isStaticMode } from '../adapters/mode.js'
import { cakeSvgUrl } from '../adapters/cakeLinks.js'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import TastingCard from './TastingCard.vue'
import ThemedSelect from './ThemedSelect.vue'
import { sizeLabel, unverifiedSentence } from '../domain/claims.js'
import { isoTime, localTime, relativeTime } from '../domain/time.js'

const props = defineProps({
  claims: {
    type: Array,
    default: () => [],
  },
  loading: {
    type: Boolean,
    default: false,
  },
  error: {
    type: String,
    default: '',
  },
  unverified: {
    type: Number,
    default: 0,
  },
  bots: {
    type: Array,
    default: () => [],
  },
  catalogSize: {
    type: Number,
    default: 256,
  },
})

const PAGE = 12
const SIZES = [
  { key: 'sliver', label: 'Sliver' },
  { key: 'slice', label: 'Slice' },
  { key: 'wedge', label: 'Wedge' },
  { key: 'slab', label: 'Slab' },
]
const SIZE_RANK = { sliver: 1, slice: 2, wedge: 3, slab: 4 }
const DAY = 24 * 60 * 60 * 1000
const VIEW_KEY = 'llmcake.cakesGiven.view'

const unverifiedText = computed(() => unverifiedSentence(props.unverified))

const view = ref('showcase')
const search = ref('')
const botFilter = ref('')
const sizeFilter = ref('')
const sort = ref('newest')
const CASE_SORT_OPTIONS = [
  { value: 'newest', label: 'Newest first' },
  { value: 'oldest', label: 'Oldest first' },
  { value: 'biggest', label: 'Biggest portion' },
  { value: 'cake', label: 'Cake name (A–Z)' },
  { value: 'origin', label: 'Origin (A–Z)' },
]
const visibleCount = ref(PAGE)
const selected = ref(null)
const copied = ref(false)
const freshIds = ref(new Set())
const dialogEl = ref(null)
let lastFocus = null
let freshTimer = null
let seenIds = null

onMounted(() => {
  try {
    const saved = globalThis.localStorage && globalThis.localStorage.getItem(VIEW_KEY)
    if (saved === 'journal' || saved === 'showcase') view.value = saved
  } catch {
    // Storage unavailable; keep the default display case.
  }
})

function setView(next) {
  view.value = next
  try {
    if (globalThis.localStorage) globalThis.localStorage.setItem(VIEW_KEY, next)
  } catch {
    // Ignore storage failures.
  }
}

function claimKey(claim, index = 0) {
  if (claim && typeof claim.id === 'string' && claim.id !== '') return claim.id
  if (claim && Number.isFinite(claim.seq)) return `seq-${claim.seq}`
  return `row-${index}`
}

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
    if (!names.has(id) && typeof claim.bot_name === 'string' && claim.bot_name !== '') {
      names.set(id, claim.bot_name)
    }
  }
  if (!names.has('default')) names.set('default', 'Primary Baker')
  return names
})

function botNameOf(claim) {
  const id = botIdOf(claim)
  if (claim && typeof claim.bot_name === 'string' && claim.bot_name !== '') return claim.bot_name
  return botNames.value.get(id) || id
}

function hueOf(id) {
  let h = 0
  for (const ch of String(id)) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return h % 5
}

const botOptions = computed(() => {
  const counts = new Map()
  for (const claim of props.claims) {
    const id = botIdOf(claim)
    counts.set(id, (counts.get(id) || 0) + 1)
  }
  for (const bot of props.bots) {
    if (bot && typeof bot.bot_id === 'string' && !counts.has(bot.bot_id)) counts.set(bot.bot_id, 0)
  }
  return [...counts.entries()]
    .map(([id, count]) => ({ id, name: botNames.value.get(id) || id, count, hue: hueOf(id) }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
})

const stats = computed(() => {
  const list = props.claims
  const cakes = new Set()
  const origins = new Set()
  const bots = new Set()
  const sizes = { sliver: 0, slice: 0, wedge: 0, slab: 0 }
  const now = Date.now()
  let week = 0
  let today = 0
  const startOfToday = new Date(now)
  startOfToday.setHours(0, 0, 0, 0)
  for (const claim of list) {
    if (claim.cake_id) cakes.add(claim.cake_id)
    if (typeof claim.origin === 'string' && claim.origin.trim() !== '') origins.add(claim.origin.trim())
    bots.add(botIdOf(claim))
    if (claim.size in sizes) sizes[claim.size] += 1
    const t = claim.created_unix_ms
    if (typeof t === 'number') {
      if (now - t <= 7 * DAY) week += 1
      if (t >= startOfToday.getTime()) today += 1
    }
  }
  const total = list.length
  return {
    total,
    fullCakes: Math.floor(total / 7),
    towardNext: total % 7,
    uniqueCakes: cakes.size,
    origins: origins.size,
    bots: bots.size,
    sizes,
    week,
    today,
  }
})

const catalogTotal = computed(() => (props.catalogSize > 0 ? props.catalogSize : 256))
const dexPercent = computed(() => Math.min(100, Math.round((stats.value.uniqueCakes / catalogTotal.value) * 100)))

function matchesSearch(claim, q) {
  if (!q) return true
  const hay = [claim.cake_name, claim.origin, claim.feedback, claim.description, botNameOf(claim), claim.size_label]
    .filter((v) => typeof v === 'string')
    .join(' \n ')
    .toLowerCase()
  return q.split(/\s+/).every((term) => hay.includes(term))
}

const filtered = computed(() => {
  const q = search.value.trim().toLowerCase()
  const list = props.claims.filter((claim) => {
    if (botFilter.value && botIdOf(claim) !== botFilter.value) return false
    if (sizeFilter.value && claim.size !== sizeFilter.value) return false
    return matchesSearch(claim, q)
  })
  const bySeqDesc = (a, b) => (b.seq || 0) - (a.seq || 0)
  const sorted = [...list]
  if (sort.value === 'oldest') sorted.sort((a, b) => (a.seq || 0) - (b.seq || 0))
  else if (sort.value === 'biggest') {
    sorted.sort((a, b) => (SIZE_RANK[b.size] || 0) - (SIZE_RANK[a.size] || 0) || bySeqDesc(a, b))
  } else if (sort.value === 'cake') {
    sorted.sort((a, b) => String(a.cake_name || '').localeCompare(String(b.cake_name || '')) || bySeqDesc(a, b))
  } else if (sort.value === 'origin') {
    sorted.sort((a, b) => String(a.origin || '').localeCompare(String(b.origin || '')) || bySeqDesc(a, b))
  } else sorted.sort(bySeqDesc)
  return sorted
})

const filtersActive = computed(() => Boolean(search.value.trim() || botFilter.value || sizeFilter.value))

const visible = computed(() => filtered.value.slice(0, visibleCount.value))
const remaining = computed(() => Math.max(0, filtered.value.length - visible.value.length))

function dayKey(ms) {
  const d = new Date(ms)
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`
}

function dayLabel(ms) {
  const d = new Date(ms)
  const today = new Date()
  const yesterday = new Date()
  yesterday.setDate(today.getDate() - 1)
  if (dayKey(ms) === dayKey(today.getTime())) return 'Today'
  if (dayKey(ms) === dayKey(yesterday.getTime())) return 'Yesterday'
  return new Intl.DateTimeFormat(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: d.getFullYear() === today.getFullYear() ? undefined : 'numeric',
  }).format(d)
}

const grouped = computed(() => sort.value === 'newest' || sort.value === 'oldest')

const groups = computed(() => {
  if (!grouped.value) {
    return [{ key: 'all', label: '', items: visible.value }]
  }
  const out = []
  for (const claim of visible.value) {
    const ms = claim.created_unix_ms
    const key = typeof ms === 'number' ? dayKey(ms) : 'unknown'
    let group = out[out.length - 1]
    if (!group || group.key !== key) {
      group = { key, label: typeof ms === 'number' ? dayLabel(ms) : 'Unknown day', items: [] }
      out.push(group)
    }
    group.items.push(claim)
  }
  return out
})

watch([search, botFilter, sizeFilter, sort], () => {
  visibleCount.value = PAGE
})

// Live SSE delight: claims that appear after the first load glow and wear a "Fresh slice!" ribbon.
watch(
  () => props.claims,
  (list) => {
    const ids = new Set(list.map((claim, i) => claimKey(claim, i)))
    if (seenIds === null) {
      if (!props.loading || list.length > 0) seenIds = ids
      return
    }
    const added = [...ids].filter((id) => !seenIds.has(id))
    seenIds = ids
    if (added.length === 0) return
    const next = new Set(freshIds.value)
    for (const id of added) next.add(id)
    freshIds.value = next
    if (freshTimer) globalThis.clearTimeout(freshTimer)
    freshTimer = globalThis.setTimeout(() => {
      freshIds.value = new Set()
      freshTimer = null
    }, 6000)
  },
  { immediate: true },
)

function isFresh(claim, index) {
  return freshIds.value.has(claimKey(claim, index))
}

function clearFilters() {
  search.value = ''
  botFilter.value = ''
  sizeFilter.value = ''
}

function showMore() {
  visibleCount.value += PAGE
}

function showAll() {
  visibleCount.value = filtered.value.length
}

function filterByBot(claim) {
  const id = botIdOf(claim)
  botFilter.value = botFilter.value === id ? '' : id
}

async function openDetail(claim) {
  lastFocus = globalThis.document ? globalThis.document.activeElement : null
  selected.value = claim
  copied.value = false
  await nextTick()
  if (dialogEl.value) {
    const btn = dialogEl.value.querySelector('[data-close]')
    if (btn) btn.focus()
  }
}

async function closeDetail() {
  selected.value = null
  await nextTick()
  if (lastFocus && typeof lastFocus.focus === 'function') lastFocus.focus()
  lastFocus = null
}

function onKeydown(event) {
  if (event.key === 'Escape' && selected.value) {
    event.preventDefault()
    closeDetail()
  }
}

onMounted(() => {
  if (globalThis.document) globalThis.document.addEventListener('keydown', onKeydown)
})

onBeforeUnmount(() => {
  if (globalThis.document) globalThis.document.removeEventListener('keydown', onKeydown)
  if (freshTimer) globalThis.clearTimeout(freshTimer)
})

const selectedIndex = computed(() => (
  selected.value ? filtered.value.findIndex((c) => claimKey(c) === claimKey(selected.value)) : -1
))

function stepDetail(delta) {
  const i = selectedIndex.value
  if (i < 0) return
  const next = filtered.value[i + delta]
  if (next) {
    selected.value = next
    copied.value = false
  }
}

const detail = computed(() => {
  const c = selected.value
  if (!c) return null
  return {
    name: c.cake_name || 'Cake',
    art: isStaticMode ? cakeSvgUrl(c.cake_id, true) : (c.cake_id ? `/v1/cakes/${encodeURIComponent(c.cake_id)}/svg` : ''),
    origin: c.origin || '',
    description: c.description || '',
    note: typeof c.feedback === 'string' ? c.feedback.trim() : '',
    size: sizeLabel(c),
    seq: Number.isFinite(c.seq) ? c.seq : null,
    id: typeof c.id === 'string' ? c.id : '',
    bot: botNameOf(c),
    botHue: hueOf(botIdOf(c)),
    iso: isoTime(c.created_unix_ms),
    exact: localTime(c.created_unix_ms),
    rel: relativeTime(c.created_unix_ms),
  }
})

async function copyId() {
  if (!detail.value || !detail.value.id) return
  try {
    if (globalThis.navigator && globalThis.navigator.clipboard) {
      await globalThis.navigator.clipboard.writeText(detail.value.id)
      copied.value = true
      globalThis.setTimeout(() => {
        copied.value = false
      }, 1500)
    }
  } catch {
    // Clipboard unavailable; the full ID is still visible.
  }
}

const resultLine = computed(() => {
  const shown = visible.value.length
  const total = filtered.value.length
  const all = props.claims.length
  if (filtersActive.value) return `Showing ${shown} of ${total} matching ${total === 1 ? 'slice' : 'slices'} (${all} given in all)`
  return `Showing ${shown} of ${total} ${total === 1 ? 'slice' : 'slices'}`
})
</script>

<template>
  <section
    class="block display-case"
    data-testid="claim-log"
    aria-labelledby="cakes-given-heading"
  >
    <header class="case-header">
      <div>
        <p class="case-kicker">
          Bakery display case
        </p>
        <h2 id="cakes-given-heading">
          Cakes given
        </h2>
        <p class="case-lede">
          Every slice here is a thank-you someone actually said. Pick a card to read its tasting notes.
        </p>
      </div>
      <div
        class="view-toggle"
        role="group"
        aria-label="Cakes given view"
      >
        <button
          type="button"
          class="chip"
          :aria-pressed="view === 'showcase'"
          data-testid="view-showcase"
          @click="setView('showcase')"
        >
          ▦ Display case
        </button>
        <button
          type="button"
          class="chip"
          :aria-pressed="view === 'journal'"
          data-testid="view-journal"
          @click="setView('journal')"
        >
          ☰ Journal
        </button>
      </div>
    </header>

    <p
      v-if="loading && claims.length === 0"
      class="status-line"
    >
      Loading cakes given.
    </p>
    <p
      v-if="error"
      class="notice notice-bad"
      role="alert"
    >
      {{ error }}
    </p>
    <p
      v-if="unverifiedText"
      class="status-line"
    >
      {{ unverifiedText }}
    </p>
    <p
      v-if="!loading && !error && claims.length === 0"
      class="status-line"
    >
      No cakes yet.
    </p>

    <template v-if="claims.length">
      <dl
        class="tasting-stats"
        data-testid="tasting-stats"
      >
        <div class="stat">
          <dt>Slices given</dt>
          <dd>{{ stats.total }}</dd>
          <p class="stat-sub">
            {{ stats.towardNext }}/7 toward the next full cake
          </p>
        </div>
        <div class="stat">
          <dt>Full cakes baked</dt>
          <dd>{{ stats.fullCakes }}</dd>
          <p class="stat-sub">
            7 slices make a cake
          </p>
        </div>
        <div class="stat">
          <dt>Cakes discovered</dt>
          <dd>{{ stats.uniqueCakes }}<span class="stat-of"> / {{ catalogTotal }}</span></dd>
          <div
            class="dex-bar"
            role="progressbar"
            aria-label="Cake Dex discovered"
            :aria-valuenow="stats.uniqueCakes"
            aria-valuemin="0"
            :aria-valuemax="catalogTotal"
          >
            <span :style="{ width: `${dexPercent}%` }" />
          </div>
        </div>
        <div class="stat">
          <dt>Origins tasted</dt>
          <dd>{{ stats.origins }}</dd>
          <p class="stat-sub">
            {{ stats.bots }} {{ stats.bots === 1 ? 'bot' : 'bots' }} on the bench
          </p>
        </div>
        <div class="stat">
          <dt>This week</dt>
          <dd>+{{ stats.week }}</dd>
          <p class="stat-sub">
            {{ stats.today }} {{ stats.today === 1 ? 'slice' : 'slices' }} today
          </p>
        </div>
        <div class="stat stat-sizes">
          <dt>By portion</dt>
          <dd class="size-bars">
            <span
              v-for="s in SIZES"
              :key="s.key"
              class="size-bar"
              :class="`size-${s.key}`"
            >
              <span class="size-bar-n">{{ stats.sizes[s.key] }}</span>
              <span class="size-bar-l">{{ s.label }}</span>
            </span>
          </dd>
        </div>
      </dl>

      <div
        class="case-controls"
        data-testid="case-controls"
      >
        <label class="case-search">
          <span class="control-label">Search</span>
          <input
            v-model="search"
            type="search"
            placeholder="Cake, origin, bot, or kind words"
            data-testid="case-search"
          >
        </label>
        <label class="case-sort">
          <span class="control-label">Sort</span>
          <ThemedSelect
            v-model="sort"
            test-id="case-sort"
            :options="CASE_SORT_OPTIONS"
          />
        </label>
        <fieldset class="case-filter">
          <legend class="control-label">
            Portion
          </legend>
          <div class="chip-row">
            <button
              type="button"
              class="chip"
              :aria-pressed="sizeFilter === ''"
              @click="sizeFilter = ''"
            >
              All
            </button>
            <button
              v-for="s in SIZES"
              :key="s.key"
              type="button"
              class="chip"
              :aria-pressed="sizeFilter === s.key"
              @click="sizeFilter = sizeFilter === s.key ? '' : s.key"
            >
              {{ s.label }} <span class="chip-n">{{ stats.sizes[s.key] }}</span>
            </button>
          </div>
        </fieldset>
        <fieldset
          v-if="botOptions.length"
          class="case-filter"
        >
          <legend class="control-label">
            Earned by
          </legend>
          <div class="chip-row">
            <button
              type="button"
              class="chip"
              :aria-pressed="botFilter === ''"
              @click="botFilter = ''"
            >
              Every bot
            </button>
            <button
              v-for="bot in botOptions"
              :key="bot.id"
              type="button"
              class="chip bot-chip"
              :aria-pressed="botFilter === bot.id"
              :data-bot-id="bot.id"
              @click="botFilter = botFilter === bot.id ? '' : bot.id"
            >
              <span
                class="bot-dot"
                :class="`hue-${bot.hue}`"
                aria-hidden="true"
              />
              {{ bot.name }} <span class="chip-n">{{ bot.count }}</span>
            </button>
          </div>
        </fieldset>
      </div>

      <div class="case-status">
        <p
          class="status-line"
          aria-live="polite"
        >
          {{ resultLine }}
        </p>
        <button
          v-if="filtersActive"
          type="button"
          class="quiet clear-btn"
          @click="clearFilters"
        >
          Clear filters
        </button>
      </div>

      <p
        v-if="filtered.length === 0"
        class="empty-case"
      >
        Nothing in the case matches that yet. Try another word, portion, or bot.
      </p>

      <div
        v-for="group in groups"
        :key="group.key"
        class="case-group"
      >
        <h3
          v-if="group.label"
          class="day-heading"
        >
          <span>{{ group.label }}</span>
          <span class="day-count">{{ group.items.length }} {{ group.items.length === 1 ? 'slice' : 'slices' }}</span>
        </h3>
        <TransitionGroup
          tag="ol"
          name="case"
          class="case-list"
          :class="view === 'journal' ? 'is-journal' : 'is-showcase'"
        >
          <li
            v-for="(claim, index) in group.items"
            :key="claimKey(claim, index)"
          >
            <TastingCard
              :claim="claim"
              :bot-name="botNameOf(claim)"
              :bot-hue="hueOf(botIdOf(claim))"
              :variant="view"
              :fresh="isFresh(claim, index)"
              @open="openDetail"
              @bot="filterByBot(claim)"
            />
          </li>
        </TransitionGroup>
      </div>

      <div
        v-if="remaining > 0"
        class="case-more"
      >
        <button
          type="button"
          class="primary"
          data-testid="case-show-more"
          @click="showMore"
        >
          Show {{ Math.min(PAGE, remaining) }} more
        </button>
        <button
          type="button"
          @click="showAll"
        >
          Show all {{ filtered.length }}
        </button>
        <span class="status-line">{{ remaining }} still behind the glass</span>
      </div>
    </template>

    <Teleport to="body">
      <div
        v-if="detail"
        class="tasting-overlay"
        @click.self="closeDetail"
      >
        <div
          ref="dialogEl"
          class="tasting-dialog"
          role="dialog"
          aria-modal="true"
          aria-labelledby="tasting-dialog-title"
          data-testid="tasting-dialog"
        >
          <button
            class="dialog-close"
            type="button"
            data-close
            aria-label="Close tasting card"
            @click="closeDetail"
          >
            ✕
          </button>
          <div class="dialog-hero">
            <div class="dialog-art">
              <img
                v-if="detail.art"
                :src="detail.art"
                :alt="detail.name"
                width="192"
                height="192"
              >
            </div>
            <div>
              <p class="case-kicker">
                Tasting card<span v-if="detail.seq !== null"> · slice #{{ detail.seq }}</span>
              </p>
              <h3 id="tasting-dialog-title">
                {{ detail.name }}
              </h3>
              <p class="dialog-tags">
                <span
                  v-if="detail.size"
                  class="size-pill"
                >{{ detail.size }}</span>
                <span
                  v-if="detail.origin"
                  class="origin-pill"
                >✦ {{ detail.origin }}</span>
              </p>
            </div>
          </div>

          <figure
            v-if="detail.note"
            class="dialog-quote"
          >
            <blockquote>“{{ detail.note }}”</blockquote>
            <figcaption>
              Kind words that earned this slice for
              <strong>{{ detail.bot }}</strong>
            </figcaption>
          </figure>

          <section
            v-if="detail.description"
            class="dialog-lore"
          >
            <h4>From the cake almanac</h4>
            <p>{{ detail.description }}</p>
          </section>

          <dl class="dialog-meta">
            <div>
              <dt>Earned by</dt>
              <dd>{{ detail.bot }}</dd>
            </div>
            <div>
              <dt>Given</dt>
              <dd>
                <time
                  v-if="detail.iso"
                  :datetime="detail.iso"
                >{{ detail.exact }}</time>
                <span v-else>{{ detail.rel }}</span>
                <span class="muted"> · {{ detail.rel }}</span>
              </dd>
            </div>
            <div v-if="detail.seq !== null">
              <dt>History #</dt>
              <dd>{{ detail.seq }}</dd>
            </div>
            <div
              v-if="detail.id"
              class="meta-id"
            >
              <dt>Receipt ID</dt>
              <dd>
                <span class="mono">{{ detail.id }}</span>
                <button
                  class="copy-btn"
                  type="button"
                  :aria-label="`Copy full receipt ID ${detail.id}`"
                  @click="copyId"
                >
                  {{ copied ? 'Copied!' : 'Copy ID' }}
                </button>
              </dd>
            </div>
          </dl>

          <div class="dialog-nav">
            <button
              type="button"
              :disabled="selectedIndex <= 0"
              @click="stepDetail(-1)"
            >
              ← Previous
            </button>
            <span class="status-line">{{ selectedIndex + 1 }} of {{ filtered.length }}</span>
            <button
              type="button"
              :disabled="selectedIndex < 0 || selectedIndex >= filtered.length - 1"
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
.display-case {
  --case-gap: 1rem;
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
  font-family: var(--font-sans);
  font-size: 0.8rem;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--pink-text);
}

.case-lede {
  margin-top: 0.35rem;
  max-width: 40rem;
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

.tasting-stats {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(9.5rem, 1fr));
  gap: 0.75rem;
  margin: 1.25rem 0 0;
  padding: 0.9rem;
  border: 0.1875rem solid var(--ui-border);
  border-radius: 1.35rem;
  background:
    linear-gradient(180deg, var(--surface) 0%, var(--surface-alt) 100%);
  box-shadow: var(--ui-card-shadow);
}

.stat {
  min-width: 0;
  padding: 0.55rem 0.7rem;
  border: 0.125rem solid var(--ui-border);
  border-radius: 0.9rem;
  background: var(--surface);
}

.stat dt {
  font-family: var(--font-sans);
  font-size: 0.75rem;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--muted);
}

.stat dd {
  margin: 0.1rem 0 0;
  font-family: var(--font-sans);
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

.dex-bar {
  margin-top: 0.4rem;
  height: 0.55rem;
  border: 0.125rem solid var(--ui-border);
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

.stat-sizes {
  grid-column: span 2;
}

.size-bars {
  display: grid !important;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 0.35rem;
  font-size: 1rem !important;
}

.size-bar {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 0.2rem 0.1rem;
  border: 0.125rem solid var(--ui-border);
  border-radius: 0.6rem;
  background: var(--surface-alt);
  color: var(--fg);
}

.size-bar.size-sliver { border-top: 0.3125rem solid var(--ui-border); }
.size-bar.size-slice { border-top: 0.3125rem solid var(--ui-border); }
.size-bar.size-wedge { border-top: 0.3125rem solid var(--ui-border); }
.size-bar.size-slab { border-top: 0.3125rem solid var(--ui-border); }

.size-bar-n {
  font-family: var(--font-sans);
  font-weight: 700;
  font-size: 1.15rem;
}

.size-bar-l {
  font-size: 0.7rem;
  color: var(--muted);
}

.case-controls {
  display: grid;
  grid-template-columns: minmax(14rem, 2fr) minmax(10rem, 1fr);
  gap: 0.75rem 1rem;
  margin-top: 1rem;
  padding: 0.9rem 1rem;
  border: 0.1875rem dashed var(--ui-border);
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
.case-sort .themed-select  {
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

.bot-chip {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
}

.bot-dot {
  width: 0.6rem;
  height: 0.6rem;
  border-radius: 50%;
  border: 0.09375rem solid var(--ui-border);
  background: var(--primary);
}

.bot-dot.hue-1 { background: var(--accent-cyan); }
.bot-dot.hue-2 { background: var(--accent-gold); }
.bot-dot.hue-3 { background: var(--good-border); }
.bot-dot.hue-4 { background: var(--pink-text); }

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
  border: 0.1875rem dashed var(--ui-border);
  border-radius: 1.2rem;
  background: var(--surface);
  color: var(--muted);
  text-align: center;
}

.case-group {
  margin-top: 1.1rem;
}

.day-heading {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  margin: 0 0 0.7rem;
  font-size: 1rem;
  color: var(--fg);
}

.day-heading::after {
  content: "";
  flex: 1 1 auto;
  border-top: 0.1875rem dotted var(--ui-border);
  opacity: 0.6;
}

.day-count {
  order: 3;
  font-family: var(--font-sans);
  font-size: 0.78rem;
  font-weight: 600;
  color: var(--muted);
}

.case-list {
  list-style: none;
  margin: 0;
  padding: 0;
}

.case-list.is-showcase {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(16.5rem, 1fr));
  gap: var(--case-gap);
  align-items: stretch;
}

.case-list.is-journal {
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
}

.case-list > li {
  min-width: 0;
  display: flex;
}

.case-move,
.case-enter-active,
.case-leave-active {
  transition: opacity 0.45s ease, transform 0.45s cubic-bezier(0.2, 0.9, 0.3, 1.2);
}

.case-enter-from {
  opacity: 0;
  transform: translateY(-1.25rem) scale(0.94);
}

.case-leave-to {
  opacity: 0;
  transform: scale(0.96);
}

.case-leave-active {
  position: absolute;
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

  .stat-sizes {
    grid-column: 1 / -1;
  }
}

@media (prefers-reduced-motion: reduce) {
  .case-move,
  .case-enter-active,
  .case-leave-active {
    transition: none;
  }
}
</style>

<style>
/* Dialog is teleported to <body>, so its styles live outside the scoped block.
   Every color comes from the theme tokens so light and dark both stay legible. */
.tasting-overlay {
  position: fixed;
  inset: 0;
  z-index: 80;
  display: grid;
  place-items: center;
  padding: 1rem;
  background: color-mix(in srgb, var(--bg) 35%, rgba(10, 6, 12, 0.62));
  overflow-y: auto;
}

.tasting-dialog {
  position: relative;
  width: min(40rem, 100%);
  max-height: calc(100vh - 2rem);
  overflow-y: auto;
  padding: 1.4rem;
  border: 0.1875rem solid var(--ui-border);
  border-radius: 1.5rem;
  background: var(--surface);
  color: var(--fg);
  box-shadow: var(--ui-floating-shadow);
  animation: tasting-pop 0.22s ease-out;
}

@keyframes tasting-pop {
  from { opacity: 0; transform: translateY(0.6rem) scale(0.97); }
  to { opacity: 1; transform: none; }
}

.tasting-dialog .dialog-close {
  position: absolute;
  top: 0.8rem;
  right: 0.8rem;
  min-height: 2.2rem;
  width: 2.2rem;
  padding: 0;
  border-width: 0.125rem;
  border-radius: 50%;
}

.tasting-dialog .dialog-hero {
  display: flex;
  gap: 1rem;
  align-items: center;
  padding-right: 2.4rem;
}

.tasting-dialog .dialog-art {
  flex: 0 0 auto;
  display: grid;
  place-items: center;
  width: 8rem;
  height: 8rem;
  padding: 0.4rem;
  border: 0.1875rem solid var(--ui-border);
  border-radius: 1.2rem;
  background: radial-gradient(circle at 50% 40%, var(--surface) 0 55%, var(--surface-alt) 100%);
  box-shadow: var(--ui-floating-shadow);
}

.tasting-dialog .dialog-art img {
  width: 100%;
  height: 100%;
  object-fit: contain;
  image-rendering: pixelated;
}

.tasting-dialog h3 {
  font-size: 1.6rem;
}

.tasting-dialog .dialog-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
  margin-top: 0.5rem;
}

.tasting-dialog .origin-pill {
  display: inline-block;
  padding: 0.1rem 0.6rem;
  border: 0.125rem dashed var(--ui-border);
  border-radius: 62.4375rem;
  background: var(--surface-alt);
  color: var(--fg);
  font-size: 0.8rem;
  font-weight: 600;
}

.tasting-dialog .dialog-quote {
  margin: 1.1rem 0 0;
  padding: 0.9rem 1rem;
  border-left: 0.3125rem solid var(--ui-border);
  border-radius: 0.4rem 1rem 1rem 0.4rem;
  background: var(--surface-alt);
}

.tasting-dialog .dialog-quote blockquote {
  margin: 0;
  font-size: 1.15rem;
  line-height: 1.45;
  color: var(--fg);
}

.tasting-dialog .dialog-quote figcaption {
  margin-top: 0.4rem;
  font-size: 0.82rem;
  color: var(--muted);
}

.tasting-dialog .dialog-lore {
  margin-top: 1rem;
}

.tasting-dialog .dialog-lore h4 {
  margin: 0 0 0.25rem;
  font-family: var(--font-sans);
  font-size: 0.8rem;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--pink-text);
}

.tasting-dialog .dialog-meta {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(11rem, 1fr));
  gap: 0.6rem;
  margin: 1rem 0 0;
}

.tasting-dialog .dialog-meta > div {
  padding: 0.5rem 0.7rem;
  border: 0.125rem solid var(--ui-border);
  border-radius: 0.8rem;
  background: var(--surface-alt);
}

.tasting-dialog .dialog-meta dt {
  font-family: var(--font-sans);
  font-size: 0.72rem;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--muted);
}

.tasting-dialog .dialog-meta dd {
  margin: 0.1rem 0 0;
  color: var(--fg);
}

.tasting-dialog .meta-id {
  grid-column: 1 / -1;
}

.tasting-dialog .meta-id dd {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
}

.tasting-dialog .meta-id .mono {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 0.75rem;
  overflow-wrap: anywhere;
}

.tasting-dialog .muted {
  color: var(--muted);
}

.tasting-dialog .dialog-nav {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.6rem;
  margin-top: 1.1rem;
}

@media (max-width: 32rem) {
  .tasting-dialog .dialog-hero {
    flex-direction: column;
    align-items: flex-start;
  }
}

@media (prefers-reduced-motion: reduce) {
  .tasting-dialog {
    animation: none;
  }
}
</style>
