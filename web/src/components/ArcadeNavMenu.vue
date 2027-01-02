<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { mountArcadeNavItems, watchNavEscape } from '../../../shared/arcadeNavMenu.js'
import '../../../shared/arcadeNavMenu.css'

const props = defineProps({
  tabs: { type: Array, required: true },
  active: { type: String, required: true },
  homeHref: { type: String, required: true },
})
const emit = defineEmits(['select', 'keydown'])

const root = ref(null)
const toggle = ref(null)
const homeHost = ref(null)
const tabsHost = ref(null)
const open = ref(false)
const current = computed(() => props.tabs.find((tab) => tab.id === props.active) || props.tabs[0])
let homeMenu = null
let tabMenu = null
let stopEscape = null

function homeOptions() {
  return {
    items: [{
      key: 'home',
      label: '< Home',
      href: props.homeHref,
      className: 'bakery-tab bakery-tab-home',
      attrs: { 'data-testid': 'bakery-tab-home' },
    }],
    onSelect: () => { open.value = false },
  }
}

function tabOptions() {
  return {
    items: props.tabs.map((tab) => ({
      key: tab.id,
      label: tab.label,
      className: 'bakery-tab',
      attrs: {
        id: 'bakery-tab-' + tab.id,
        role: 'tab',
        'data-testid': 'bakery-tab-' + tab.id,
        'aria-selected': props.active === tab.id ? 'true' : 'false',
        'aria-controls': 'bakery-panel-' + tab.id,
        tabindex: props.active === tab.id || (!props.active && tab.id === props.tabs[0]?.id) ? 0 : -1,
      },
    })),
    onSelect(item) {
      const wasOpen = open.value
      open.value = false
      emit('select', item.key)
      if (wasOpen) toggle.value?.focus()
    },
    onKeyDown(item, event) {
      emit('keydown', event, item.key)
    },
  }
}

function outside(event) {
  if (open.value && root.value && !root.value.contains(event.target)) open.value = false
}
function onFocusOut(event) {
  if (open.value && event.relatedTarget && root.value && !root.value.contains(event.relatedTarget)) open.value = false
}

watch(open, (value) => {
  if (stopEscape) stopEscape()
  stopEscape = value ? watchNavEscape(() => {
    open.value = false
    toggle.value?.focus()
  }) : null
})
watch(() => props.active, (value, old) => {
  if (value !== old && !root.value?.contains(globalThis.document.activeElement)) open.value = false
})
watch(() => [props.active, props.tabs, props.homeHref], () => {
  homeMenu?.update(homeOptions())
  tabMenu?.update(tabOptions())
}, { deep: true })

onMounted(() => {
  homeMenu = mountArcadeNavItems(homeHost.value, homeOptions())
  tabMenu = mountArcadeNavItems(tabsHost.value, tabOptions())
  globalThis.document.addEventListener('pointerdown', outside)
})
onBeforeUnmount(() => {
  homeMenu?.destroy()
  tabMenu?.destroy()
  if (stopEscape) stopEscape()
  globalThis.document.removeEventListener('pointerdown', outside)
})
</script>

<template>
  <nav
    ref="root"
    class="bakery-tabs"
    aria-label="Bakery sections"
    data-testid="bakery-tabs"
    @focusout="onFocusOut"
  >
    <button
      ref="toggle"
      type="button"
      class="arcade-menu-btn bakery-menu-toggle"
      data-testid="bakery-menu-toggle"
      :aria-expanded="open ? 'true' : 'false'"
      aria-controls="bakery-menu-list"
      :aria-label="open ? 'Close section menu' : active ? 'Open section menu, current section ' + current.label : 'Open section menu'"
      @click="open = !open"
    >
      <svg
        aria-hidden="true"
        width="24"
        height="24"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
      >
        <path v-if="open" d="M18 6 6 18M6 6l12 12" />
        <path v-else d="M4 6h16M4 12h16M4 18h16" />
      </svg>
    </button>
    <div
      id="bakery-menu-list"
      class="bakery-menu-list"
      :class="{ 'is-open': open }"
    >
      <div
        ref="homeHost"
        class="bakery-menu-home"
      />
      <div
        ref="tabsHost"
        class="bakery-menu-tabs"
        role="tablist"
        aria-orientation="vertical"
        aria-label="Bakery sections"
      />
    </div>
  </nav>
</template>
