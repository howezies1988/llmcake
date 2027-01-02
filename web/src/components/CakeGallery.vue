<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import CakeCard from './CakeCard.vue'
import ThemedSelect from './ThemedSelect.vue'
import {
  BASES,
  REGIONS,
  cakeHref,
  filterCakes,
} from '../domain/gallery.js'

const PAGE = 24
const VIEW_KEY = 'llmcake.cakeCatalog.view'

const props = defineProps({
  cakes: {
    type: Array,
    default: () => [],
  },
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
  query: {
    type: Object,
    required: true,
  },
})

const emit = defineEmits(['change'])

const view = ref('showcase')
const sort = ref('catalog')
const CATALOG_SORT_OPTIONS = [
  { value: 'catalog', label: 'Catalog order' },
  { value: 'name', label: 'Cake name (A–Z)' },
  { value: 'origin', label: 'Origin (A–Z)' },
  { value: 'tasted', label: 'Most tasted' },
]
const status = ref('all')
const visibleCount = ref(PAGE)

onMounted(() => {
  try {
    const saved = globalThis.localStorage && globalThis.localStorage.getItem(VIEW_KEY)
    if (saved === 'index' || saved === 'showcase') view.value = saved
  } catch {
    // Storage unavailable; keep the showcase grid.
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

const tastedCounts = computed(() => {
  const map = new Map()
  for (const cl of props.claims) {
    if (!cl || typeof cl.cake_id !== 'string' || cl.cake_id === '') continue
    map.set(cl.cake_id, (map.get(cl.cake_id) || 0) + 1)
  }
  return map
})

const dexNumbers = computed(() => {
  const map = new Map()
  props.cakes.forEach((cake, i) => {
    if (cake && typeof cake.id === 'string') map.set(cake.id, i + 1)
  })
  return map
})

const filtered = computed(() => filterCakes(props.cakes, props.query))
const filterBroken = computed(() => Boolean(filtered.value.baseError || filtered.value.regionError))

const matched = computed(() => (filterBroken.value ? [] : filtered.value.cakes))

const tastedInMatch = computed(() => matched.value.filter((c) => tastedCounts.value.has(c.id)).length)

const shown = computed(() => {
  const list = matched.value.filter((cake) => {
    if (status.value === 'tasted' && !tastedCounts.value.has(cake.id)) return false
    if (status.value === 'untasted' && tastedCounts.value.has(cake.id)) return false
    return true
  })
  const byName = (a, b) => String(a.name || '').localeCompare(String(b.name || ''))
  const sorted = [...list]
  if (sort.value === 'name') sorted.sort(byName)
  else if (sort.value === 'origin') {
    sorted.sort((a, b) => String(a.origin || '').localeCompare(String(b.origin || '')) || byName(a, b))
  } else if (sort.value === 'tasted') {
    sorted.sort((a, b) => (tastedCounts.value.get(b.id) || 0) - (tastedCounts.value.get(a.id) || 0) || byName(a, b))
  }
  return sorted
})

// Keep a deep-linked cake (?cake=id) rendered even when it sits past the page limit.
const effectiveLimit = computed(() => {
  const id = props.query.cake
  if (!id) return visibleCount.value
  const idx = shown.value.findIndex((cake) => cake.id === id)
  return idx >= visibleCount.value ? idx + 1 : visibleCount.value
})

const visible = computed(() => shown.value.slice(0, effectiveLimit.value))
const remaining = computed(() => Math.max(0, shown.value.length - visible.value.length))

watch([() => props.query.q, () => props.query.base, () => props.query.region, sort, status], () => {
  visibleCount.value = PAGE
})

const showGrid = computed(() => (
  !props.loading
  && !props.error
  && !filterBroken.value
  && visible.value.length > 0
))
const showEmpty = computed(() => (
  !props.loading
  && !props.error
  && !filterBroken.value
  && matched.value.length === 0
))
const emptyText = computed(() => {
  const query = props.query
  if (query.q || query.base || query.region) return 'No cakes match.'
  return 'No cakes to show.'
})
const hiddenSelection = computed(() => {
  const id = props.query.cake
  if (!id || props.loading || props.error) return ''
  if (filterBroken.value) return ''
  const exists = props.cakes.some((cake) => cake && cake.id === id)
  if (!exists) return 'No cake matches that link.'
  const visibleByQuery = matched.value.some((cake) => cake.id === id)
  if (!visibleByQuery) return 'That cake is hidden by the current filter.'
  if (!shown.value.some((cake) => cake.id === id)) return 'That cake is hidden by the current filter.'
  return ''
})

const resultLine = computed(() => {
  const n = visible.value.length
  const total = shown.value.length
  return `Showing ${n} of ${total} ${total === 1 ? 'cake' : 'cakes'}`
})

function onSearch(event) {
  emit('change', { ...props.query, q: event.target.value })
}

function toggle(key, value) {
  const next = props.query[key] === value ? '' : value
  emit('change', { ...props.query, [key]: next })
}

function onSelect(id) {
  emit('change', { ...props.query, cake: id })
}

function showMore() {
  visibleCount.value = effectiveLimit.value + PAGE
}

function showAll() {
  visibleCount.value = shown.value.length
}

function cssEscape(value) {
  const css = globalThis.CSS
  if (css && typeof css.escape === 'function') return css.escape(value)
  return String(value).replace(/[^a-zA-Z0-9_-]/g, '')
}

function scrollToSelected() {
  const id = props.query.cake
  if (!id) return
  const root = globalThis.document
  if (!root) return
  const el = root.querySelector(
    `[data-testid="cake-card"][data-cake-id="${cssEscape(id)}"]`,
  )
  if (el && typeof el.scrollIntoView === 'function') {
    el.scrollIntoView({ block: 'nearest' })
  }
}

watch(() => props.query.cake, () => {
  scrollToSelected()
}, { flush: 'post' })

watch(() => props.loading, (loading) => {
  if (!loading) scrollToSelected()
}, { flush: 'post' })
</script>

<template>
  <section
    aria-labelledby="cake-catalog-heading"
    class="block display-case cake-catalog"
    data-testid="cake-catalog"
  >
    <header class="case-header">
      <div>
        <p class="case-kicker">
          World cake almanac
        </p>
        <h2 id="cake-catalog-heading">
          Cakes
        </h2>
        <p class="case-lede">
          Browse every cake by name, base, and region. Select a cake to link straight to it.
        </p>
      </div>
      <div
        aria-label="Cakes catalog view"
        class="view-toggle"
        role="group"
      >
        <button
          :aria-pressed="view === 'showcase'"
          class="chip"
          data-testid="catalog-view-showcase"
          type="button"
          @click="setView('showcase')"
        >
          ▦ Showcase grid
        </button>
        <button
          :aria-pressed="view === 'index'"
          class="chip"
          data-testid="catalog-view-index"
          type="button"
          @click="setView('index')"
        >
          ☰ Compact index
        </button>
      </div>
    </header>

    <div class="case-controls catalog-controls">
      <div class="field search-field case-search">
        <label
          class="control-label"
          for="cake-search"
        >Search cakes</label>
        <input
          id="cake-search"
          autocomplete="off"
          data-testid="search"
          type="text"
          placeholder="Cake, origin, or description"
          :value="query.q"
          @input="onSearch"
        >
      </div>
      <label class="case-sort">
        <span class="control-label">Sort</span>
        <ThemedSelect
          v-model="sort"
          test-id="catalog-sort"
          :options="CATALOG_SORT_OPTIONS"
        />
      </label>
      <fieldset class="case-filter">
        <legend class="control-label">
          Base
        </legend>
        <div class="chips chip-row">
          <button
            v-for="item in BASES"
            :key="item.id"
            :aria-pressed="query.base === item.id"
            class="chip"
            type="button"
            @click="toggle('base', item.id)"
          >
            {{ query.base === item.id ? '✓ ' : '' }}{{ item.label }}
          </button>
        </div>
      </fieldset>
      <fieldset class="case-filter">
        <legend class="control-label">
          Region
        </legend>
        <div class="chips chip-row">
          <button
            v-for="item in REGIONS"
            :key="item.id"
            :aria-pressed="query.region === item.id"
            class="chip"
            type="button"
            @click="toggle('region', item.id)"
          >
            {{ query.region === item.id ? '✓ ' : '' }}{{ item.label }}
          </button>
        </div>
      </fieldset>
      <fieldset class="case-filter">
        <legend class="control-label">
          Status
        </legend>
        <div class="chip-row">
          <button
            :aria-pressed="status === 'all'"
            class="chip"
            type="button"
            @click="status = 'all'"
          >
            All <span class="chip-n">{{ matched.length }}</span>
          </button>
          <button
            :aria-pressed="status === 'tasted'"
            class="chip"
            type="button"
            @click="status = 'tasted'"
          >
            Tasted <span class="chip-n">{{ tastedInMatch }}</span>
          </button>
          <button
            :aria-pressed="status === 'untasted'"
            class="chip"
            type="button"
            @click="status = 'untasted'"
          >
            Not yet tasted <span class="chip-n">{{ Math.max(0, matched.length - tastedInMatch) }}</span>
          </button>
        </div>
      </fieldset>
    </div>

    <div class="measure catalog-status">
      <p
        v-if="loading"
        class="status-line"
      >
        Loading cakes.
      </p>
      <p
        v-else-if="error"
        class="notice notice-bad"
        role="alert"
      >
        {{ error }}
      </p>
      <template v-else>
        <p
          v-if="filtered.baseError"
          class="notice notice-bad"
          role="alert"
        >
          That base filter is not recognized.
        </p>
        <p
          v-if="filtered.regionError"
          class="notice notice-bad"
          role="alert"
        >
          That region filter is not recognized.
        </p>
        <p
          v-if="hiddenSelection"
          class="status-line"
        >
          {{ hiddenSelection }}
        </p>
        <p
          v-if="showEmpty"
          class="status-line"
        >
          {{ emptyText }}
        </p>
        <p
          v-else-if="!filterBroken && matched.length > 0 && shown.length === 0"
          class="status-line"
        >
          No cakes match.
        </p>
        <p
          v-else-if="showGrid"
          aria-live="polite"
          class="status-line"
        >
          {{ resultLine }}
        </p>
      </template>
    </div>
    <ul
      v-if="showGrid"
      class="gallery-grid catalog-grid"
      :class="view === 'index' ? 'is-index' : 'is-showcase'"
    >
      <li
        v-for="cake in visible"
        :key="cake.id"
      >
        <CakeCard
          :cake="cake"
          :dex-no="dexNumbers.get(cake.id) || 0"
          :href="cakeHref(query, cake.id)"
          :selected="query.cake === cake.id"
          :tasted="tastedCounts.get(cake.id) || 0"
          :variant="view"
          @select="onSelect"
        />
      </li>
    </ul>
    <div
      v-if="showGrid && remaining > 0"
      class="case-more"
    >
      <button
        class="primary"
        data-testid="catalog-show-more"
        type="button"
        @click="showMore"
      >
        Show {{ Math.min(PAGE, remaining) }} more
      </button>
      <button
        type="button"
        @click="showAll"
      >
        Show all {{ shown.length }}
      </button>
      <span class="status-line">{{ remaining }} more in the almanac</span>
    </div>
  </section>
</template>

<style scoped>
.cake-catalog {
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
  font-family: var(--font-sans);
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

.catalog-status {
  margin-top: 0.9rem;
  max-width: none;
}

.catalog-grid {
  list-style: none;
  padding: 0;
  margin-top: 0.9rem;
}

.catalog-grid.is-showcase {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(15.5rem, 1fr));
  align-items: stretch;
  gap: 1rem;
}

.catalog-grid.is-index {
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
}

.catalog-grid > li {
  min-width: 0;
  display: flex;
}

.catalog-grid > li > * {
  width: 100%;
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

  .view-toggle {
    width: 100%;
    justify-content: center;
  }
}
</style>
