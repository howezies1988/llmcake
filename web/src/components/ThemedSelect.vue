<script setup>
import { computed, nextTick, onBeforeUnmount, ref, useId, watch } from 'vue'

const props = defineProps({
  modelValue: { type: [String, Number, Boolean], default: '' },
  options: { type: Array, default: () => [] },
  placeholder: { type: String, default: '' },
  id: { type: String, default: '' },
  ariaLabel: { type: String, default: '' },
  testId: { type: String, default: '' },
  disabled: { type: Boolean, default: false },
  size: { type: String, default: 'default' },
  variant: { type: String, default: '' },
  portalTarget: { type: Object, default: null },
  summaryTestIds: { type: Boolean, default: true },
})

const emit = defineEmits(['update:modelValue', 'change'])

const uid = useId()
const triggerId = computed(() => props.id || `themed-select-${uid}`)
const listId = computed(() => `${triggerId.value}-listbox`)

const normalized = computed(() =>
  props.options.map((opt, index) => {
    if (opt !== null && typeof opt === 'object') {
      const value = opt.value
      return {
        value,
        label: opt.label !== undefined && opt.label !== null ? String(opt.label) : String(value),
        disabled: Boolean(opt.disabled),
        locked: Boolean(opt.locked),
        badge: opt.badge !== undefined && opt.badge !== null ? String(opt.badge) : '',
        title: typeof opt.title === 'string' ? opt.title : '',
        details: typeof opt.details === 'string' ? opt.details : '',
        image: typeof opt.image === 'string' ? opt.image : '',
        index,
      }
    }
    return { value: opt, label: String(opt), disabled: false, locked: false, badge: '', index }
  }),
)

const selectedIndex = computed(() =>
  normalized.value.findIndex((opt) => String(opt.value) === String(props.modelValue)),
)
const selected = computed(() => (selectedIndex.value >= 0 ? normalized.value[selectedIndex.value] : null))

const open = ref(false)
const activeIndex = ref(-1)
const triggerEl = ref(null)
const listEl = ref(null)
const placement = ref('below')
const menuStyle = ref({})
let menuAvailableHeight = 320
let menuFittedHeight = 0

function optionId(index) {
  return `${listId.value}-opt-${index}`
}

const activeDescendant = computed(() =>
  open.value && activeIndex.value >= 0 ? optionId(activeIndex.value) : undefined,
)

function firstEnabled(from, step) {
  const list = normalized.value
  for (let i = from; i >= 0 && i < list.length; i += step) {
    if (!list[i].disabled) return i
  }
  return -1
}

function position() {
  const trigger = triggerEl.value
  if (!trigger) return
  const rect = trigger.getBoundingClientRect()
  const vw = globalThis.window.innerWidth
  const vh = globalThis.window.innerHeight
  const gap = 6
  const margin = 8
  const below = vh - rect.bottom - gap - margin
  const above = rect.top - gap - margin
  const list = listEl.value
  const natural = list ? Math.min(list.scrollHeight + 2, 320) : 240
  const flip = below < Math.min(natural, 180) && above > below
  placement.value = flip ? 'above' : 'below'
  const maxHeight = Math.max(96, Math.min(320, flip ? above : below))
  menuAvailableHeight = Math.round(maxHeight)
  const width = Math.min(Math.max(rect.width, 160), vw - margin * 2)
  let left = rect.left
  if (left + width > vw - margin) left = vw - margin - width
  if (left < margin) left = margin
  const style = {
    position: 'fixed',
    left: `${Math.round(left)}px`,
    minWidth: `${Math.round(width)}px`,
    maxWidth: `${Math.round(vw - margin * 2)}px`,
    maxHeight: `${menuFittedHeight > 0 ? Math.min(menuFittedHeight, menuAvailableHeight) : menuAvailableHeight}px`,
  }
  if (flip) style.bottom = `${Math.round(vh - rect.top + gap)}px`
  else style.top = `${Math.round(rect.bottom + gap)}px`
  menuStyle.value = style
}

// Only a real pointer move highlights an option; a menu opening under a resting
// cursor must not override the keyboard highlight.
function onOptionPointer(opt) {
  if (!opt.disabled) activeIndex.value = opt.index
}

function scrollActiveIntoView(initial = false) {
  const list = listEl.value
  if (!list) return
  const options = Array.from(list.querySelectorAll('.themed-select__option'))
  if (!options.length) return
  const cs = globalThis.getComputedStyle(list)
  const padTop = Number.parseFloat(cs.paddingTop) || 0
  const padBottom = Number.parseFloat(cs.paddingBottom) || 0
  const borders = (Number.parseFloat(cs.borderTopWidth) || 0) + (Number.parseFloat(cs.borderBottomWidth) || 0)

  // Layout offsets are unaffected by the menu's opening scale animation.
  const origin = options[0].offsetTop
  const rows = options.map((opt) => {
    const top = padTop + opt.offsetTop - origin
    return { top, bottom: top + opt.offsetHeight }
  })
  const eps = 0.5
  const available = menuAvailableHeight - borders - padTop - padBottom
  const last = rows.length - 1

  function setHeight(height) {
    const value = String(height) + 'px'
    list.style.maxHeight = value
    menuStyle.value = { ...menuStyle.value, maxHeight: value }
  }

  if (rows[last].bottom - rows[0].top <= available + eps) {
    menuFittedHeight = 0
    setHeight(menuAvailableHeight)
    list.scrollTop = 0
    return
  }

  const active = Math.max(0, Math.min(activeIndex.value, last))
  function endFrom(start) {
    let end = start
    while (end < last && rows[end + 1].bottom - rows[start].top <= available + eps) end += 1
    return end
  }

  let start = 0
  if (!initial) {
    let best = Infinity
    rows.forEach((row, index) => {
      const distance = Math.abs(row.top - padTop - list.scrollTop)
      if (distance < best) {
        best = distance
        start = index
      }
    })
  }

  if (initial && active > endFrom(0)) {
    // Center the selected option when opening further down a long list.
    start = active
    while (start > 0 && rows[active].bottom - rows[start - 1].top <= (available + rows[active].bottom - rows[active].top) / 2) {
      start -= 1
    }
  } else if (active < start) {
    start = active
  } else if (active > endFrom(start)) {
    start = active
    while (start > 0 && rows[active].bottom - rows[start - 1].top <= available + eps) start -= 1
  }

  // Fill the menu when the visible range reaches the end of the list.
  while (start > 0 && endFrom(start) === last && endFrom(start - 1) === last) {
    start -= 1
  }

  const end = endFrom(start)
  menuFittedHeight = Math.min(
    menuAvailableHeight,
    Math.ceil(rows[end].bottom - rows[start].top + padTop + padBottom + borders),
  )
  setHeight(menuFittedHeight)
  list.scrollTop = start === 0 ? 0 : rows[start].top - padTop
}

function onDocPointer(event) {
  const path = typeof event.composedPath === 'function' ? event.composedPath() : []
  if (triggerEl.value && path.includes(triggerEl.value)) return
  if (listEl.value && path.includes(listEl.value)) return
  const target = event.target
  if (triggerEl.value && triggerEl.value.contains(target)) return
  if (listEl.value && listEl.value.contains(target)) return
  close(false)
}

function onViewportChange(event) {
  if (event && event.type === 'scroll' && listEl.value && event.target instanceof globalThis.Node && listEl.value.contains(event.target)) return
  position()
  nextTick(() => {
    if (open.value) scrollActiveIntoView()
  })
}

function addListeners() {
  globalThis.document.addEventListener('pointerdown', onDocPointer, true)
  globalThis.window.addEventListener('resize', onViewportChange)
  globalThis.window.addEventListener('scroll', onViewportChange, true)
}

function removeListeners() {
  globalThis.document.removeEventListener('pointerdown', onDocPointer, true)
  globalThis.window.removeEventListener('resize', onViewportChange)
  globalThis.window.removeEventListener('scroll', onViewportChange, true)
}

async function openMenu(prefer) {
  if (props.disabled || open.value) return
  open.value = true
  const list = normalized.value
  if (prefer === 'first') activeIndex.value = firstEnabled(0, 1)
  else if (prefer === 'last') activeIndex.value = firstEnabled(list.length - 1, -1)
  else if (selectedIndex.value >= 0 && !list[selectedIndex.value].disabled) activeIndex.value = selectedIndex.value
  else activeIndex.value = firstEnabled(0, 1)
  addListeners()
  await nextTick()
  position()
  await nextTick()
  position()
  await nextTick()
  scrollActiveIntoView(true)
}

function close(focusTrigger = true) {
  if (!open.value) return
  open.value = false
  removeListeners()
  typeBuffer = ''
  if (focusTrigger && triggerEl.value) triggerEl.value.focus()
}

function toggle() {
  if (open.value) close()
  else openMenu()
}

function choose(index) {
  const opt = normalized.value[index]
  if (!opt || opt.disabled) return
  if (String(opt.value) !== String(props.modelValue)) {
    emit('update:modelValue', opt.value)
    emit('change', opt.value)
  }
  close()
}

function move(step) {
  const list = normalized.value
  if (!list.length) return
  let i = activeIndex.value
  for (let n = 0; n < list.length; n += 1) {
    i += step
    if (i < 0 || i >= list.length) return
    if (!list[i].disabled) {
      activeIndex.value = i
      scrollActiveIntoView()
      return
    }
  }
}

let typeBuffer = ''
let typeTimer = null
function typeahead(char) {
  const list = normalized.value
  if (!list.length) return
  if (typeTimer) globalThis.clearTimeout(typeTimer)
  typeTimer = globalThis.setTimeout(() => {
    typeBuffer = ''
  }, 600)
  const repeated = typeBuffer.length > 0 && [...typeBuffer].every((c) => c === char)
  typeBuffer = repeated ? char : typeBuffer + char
  const needle = typeBuffer.toLowerCase()
  const start = activeIndex.value >= 0 ? activeIndex.value : selectedIndex.value
  const offset = typeBuffer.length === 1 ? 1 : 0
  for (let n = 0; n < list.length; n += 1) {
    const i = (((start + offset + n) % list.length) + list.length) % list.length
    const opt = list[i]
    if (opt.disabled) continue
    const label = opt.label.replace(/^[^\p{L}\p{N}]+/u, '').toLowerCase()
    if (label.startsWith(needle) || opt.label.toLowerCase().startsWith(needle)) {
      activeIndex.value = i
      if (!open.value) choose(i)
      else scrollActiveIntoView()
      return
    }
  }
}

function onKeydown(event) {
  if (props.disabled) return
  const key = event.key
  if (!open.value) {
    if (key === 'ArrowDown') {
      event.preventDefault()
      openMenu()
    } else if (key === 'ArrowUp') {
      event.preventDefault()
      openMenu()
    } else if (key === 'Enter' || key === ' ') {
      event.preventDefault()
      openMenu()
    } else if (key === 'Home') {
      event.preventDefault()
      openMenu('first')
    } else if (key === 'End') {
      event.preventDefault()
      openMenu('last')
    } else if (key.length === 1 && !event.metaKey && !event.ctrlKey && !event.altKey) {
      event.preventDefault()
      typeahead(key)
    }
    return
  }
  switch (key) {
    case 'ArrowDown':
      event.preventDefault()
      move(1)
      break
    case 'ArrowUp':
      event.preventDefault()
      move(-1)
      break
    case 'Home':
      event.preventDefault()
      activeIndex.value = firstEnabled(0, 1)
      scrollActiveIntoView()
      break
    case 'End':
      event.preventDefault()
      activeIndex.value = firstEnabled(normalized.value.length - 1, -1)
      scrollActiveIntoView()
      break
    case 'Enter':
    case ' ':
      event.preventDefault()
      if (activeIndex.value >= 0) choose(activeIndex.value)
      else close()
      break
    case 'Escape':
      event.preventDefault()
      event.stopPropagation()
      close()
      break
    case 'Tab':
      if (activeIndex.value >= 0) choose(activeIndex.value)
      else close(false)
      close(false)
      break
    default:
      if (key.length === 1 && !event.metaKey && !event.ctrlKey && !event.altKey) {
        event.preventDefault()
        typeahead(key)
      }
  }
}

function onTriggerBlur(event) {
  const next = event.relatedTarget
  if (next && listEl.value && listEl.value.contains(next)) return
  // Pointer selection keeps focus on the trigger; blur means focus left.
  if (open.value && next) close(false)
}

watch(
  () => props.disabled,
  (value) => {
    if (value) close(false)
  },
)

onBeforeUnmount(() => {
  removeListeners()
  if (typeTimer) globalThis.clearTimeout(typeTimer)
})
</script>

<template>
  <div
    class="themed-select"
    :class="[`themed-select--${size}`, variant ? `themed-select--${variant}` : '', { 'is-open': open, 'is-disabled': disabled }]"
  >
    <button
      :id="triggerId"
      ref="triggerEl"
      type="button"
      class="themed-select__trigger"
      role="combobox"
      aria-haspopup="listbox"
      :aria-expanded="open ? 'true' : 'false'"
      :aria-controls="listId"
      :aria-activedescendant="activeDescendant"
      :aria-label="ariaLabel || undefined"
      :aria-disabled="disabled ? 'true' : undefined"
      :disabled="disabled"
      :data-testid="testId || undefined"
      :data-value="modelValue"
      @click="toggle"
      @keydown="onKeydown"
      @blur="onTriggerBlur"
    >
      <span
        class="themed-select__value"
        :class="{ 'is-placeholder': !selected }"
      >
        <img v-if="selected && selected.image" class="themed-select__image" :src="selected.image" alt="" width="28" height="28" :data-testid="variant === 'bot' && summaryTestIds ? 'active-bot-avatar' : undefined">
        <span v-if="variant === 'bot' && selected && selected.title" class="themed-select__bot">
          <span class="themed-select__bot-name" :data-testid="summaryTestIds ? 'active-bot-editing' : undefined">{{ selected.title }}</span>
          <span class="themed-select__bot-details" :data-testid="summaryTestIds ? 'active-bot-details' : undefined">{{ selected.details }}</span>
        </span>
        <span v-else class="themed-select__label">{{ selected ? selected.label : placeholder }}</span>
        <span
          v-if="selected && selected.badge"
          class="themed-select__badge"
        >{{ selected.badge }}</span>
      </span>
      <svg
        class="themed-select__chevron"
        aria-hidden="true"
        viewBox="0 0 16 16"
        width="16"
        height="16"
        focusable="false"
      >
        <path
          d="M3.5 6 8 10.5 12.5 6"
          fill="none"
          stroke="currentColor"
          stroke-width="2.4"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
      </svg>
    </button>
    <Teleport :to="portalTarget || 'body'">
      <ul
        v-if="open"
        :id="listId"
        ref="listEl"
        class="themed-select__menu"
        :class="[`themed-select__menu--${size}`, `is-${placement}`]"
        role="listbox"
        :aria-label="ariaLabel || undefined"
        :aria-labelledby="ariaLabel ? undefined : triggerId"
        :data-testid="testId ? `${testId}-listbox` : undefined"
        :style="menuStyle"
        tabindex="-1"
        @keydown="onKeydown"
        @mousedown.prevent
      >
        <li
          v-for="opt in normalized"
          :id="optionId(opt.index)"
          :key="`${opt.index}-${String(opt.value)}`"
          class="themed-select__option"
          :class="{
            'is-selected': opt.index === selectedIndex,
            'is-active': opt.index === activeIndex,
            'is-disabled': opt.disabled,
            'is-locked': opt.locked,
          }"
          role="option"
          :aria-selected="opt.index === selectedIndex ? 'true' : 'false'"
          :aria-disabled="opt.disabled ? 'true' : undefined"
          :data-value="opt.value"
          :data-testid="testId ? `${testId}-option` : undefined"
          @mousemove="onOptionPointer(opt)"
          @click="choose(opt.index)"
        >
          <span
            class="themed-select__check"
            aria-hidden="true"
          >
            <svg
              v-if="opt.index === selectedIndex"
              viewBox="0 0 12 12"
              width="12"
              height="12"
              focusable="false"
            >
              <path
                d="M2 6.2 4.7 9 10 3"
                fill="none"
                stroke="currentColor"
                stroke-width="2.2"
                stroke-linecap="round"
                stroke-linejoin="round"
              />
            </svg>
          </span>
          <img v-if="opt.image" class="themed-select__image" :src="opt.image" alt="" width="28" height="28">
          <span v-if="variant === 'bot' && opt.title" class="themed-select__bot">
            <span class="themed-select__bot-name">{{ opt.title }}</span>
            <span class="themed-select__bot-details">{{ opt.details }}</span>
          </span>
          <span v-else class="themed-select__label">{{ opt.label }}</span>
          <span
            v-if="opt.badge"
            class="themed-select__badge"
          >{{ opt.badge }}</span>
          <span
            v-if="opt.locked"
            class="themed-select__lock"
            aria-hidden="true"
          >🔒</span>
        </li>
        <li
          v-if="!normalized.length"
          class="themed-select__empty"
          role="presentation"
        >
          Nothing to pick yet
        </li>
      </ul>
    </Teleport>
  </div>
</template>

<style src="./themedSelect.css"></style>
