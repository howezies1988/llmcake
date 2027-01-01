<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import AppHeader from './AppHeader.vue'
import SiteFooter from './SiteFooter.vue'
import { createBedroomScene } from '../room3d/buildBedroom.js'
import { lightingPresetFromSearch } from '../room3d/lightingPresets.js'
import { avatarPortraitUrl, loadRoomBot } from '../room3d/loadBot.js'
import { modelForItem } from '../room3d/catalogMap.js'
import { listAccessories, listCharacters } from '../characters/definitions.js'
import { canEquip, compatibilityMessage, equipAccessory, unequipAccessory } from '../characters/compatibility.js'
import { readLook, saveLook } from '../characters/persistence.js'

const props = defineProps({
  botId: { type: String, default: '' },
  fixture: { type: Boolean, default: false },
  view: { type: String, default: '' },
})

const canvas = ref(null)
const loading = ref(true)
const errorMsg = ref('')
const bot = ref(null)
const source = ref('default')
const cameraView = ref(props.view || '')
const look = ref(readLook(props.botId))
const customizeOpen = ref(false)
const lookNotice = ref('')
const savedNote = ref('')
let room = null
let resizeObs = null

function lightingPresetFromLocation() {
  const location = globalThis.location
  if (!location) return ''
  return lightingPresetFromSearch(location.search || '', location.hash || '')
}

const characters = listCharacters()
const accessories = listAccessories()
const lookKey = computed(() => props.botId || (bot.value && bot.value.bot_id) || 'guest')

const title = computed(() => {
  if (!bot.value) return '3D bedroom'
  if (!bot.value.bot_id) return 'Starter bedroom'
  return bot.value.bot_name + "'s bedroom"
})

const owned = computed(() => (bot.value && bot.value.owned_items) || [])

const roomHref = computed(() => {
  const base = (import.meta.env && import.meta.env.BASE_URL) ? import.meta.env.BASE_URL : '/app/'
  return base
})

function hashFor(next = {}) {
  const params = new globalThis.URLSearchParams()
  const id = next.botId !== undefined ? next.botId : props.botId
  const fixture = next.fixture !== undefined ? next.fixture : props.fixture
  const view = next.view !== undefined ? next.view : cameraView.value
  if (id) params.set('bot', id)
  if (fixture) params.set('fixture', '1')
  if (view) params.set('view', view)
  const q = params.toString()
  return '#/room' + (q ? '?' + q : '')
}

async function boot() {
  loading.value = true
  errorMsg.value = ''
  try {
    const loaded = await loadRoomBot({ botId: props.botId, fixture: props.fixture })
    bot.value = loaded.bot
    source.value = loaded.source
  } catch (err) {
    bot.value = null
    errorMsg.value = err && err.message ? err.message : 'The bot room did not load. Try again.'
  }
  look.value = readLook(lookKey.value)
  loading.value = false
  await nextTick()
  await mountScene()
}

async function mountScene() {
  disposeScene()
  if (!canvas.value || errorMsg.value) return
  const freeze = Boolean(globalThis.location && /(?:\?|&)freeze=1(?:&|$)/.test(globalThis.location.hash.split('?')[1] || ''))
  const lighting = lightingPresetFromLocation()
  const nextRoom = createBedroomScene({
    canvas: canvas.value,
    view: cameraView.value,
    look: look.value,
    botId: lookKey.value,
    freeze,
    lighting,
  })
  room = nextRoom
  if (nextRoom.ready) await nextRoom.ready
  if (room !== nextRoom || !canvas.value) return
  if (bot.value) nextRoom.placeOwnedItems(bot.value.owned_items)
  if (freeze && nextRoom.renderOnce) nextRoom.renderOnce({ time: 0.8, paused: true, view: cameraView.value })
  canvas.value.dataset.ready = '1'
  globalThis.__llmcakeRoom = room
  if (typeof globalThis.ResizeObserver === 'function') {
    resizeObs = new globalThis.ResizeObserver(() => room && room.resize())
    resizeObs.observe(canvas.value)
  }
}

function disposeScene() {
  if (canvas.value) canvas.value.dataset.ready = '0'
  if (resizeObs) {
    resizeObs.disconnect()
    resizeObs = null
  }
  if (room) {
    room.dispose()
    room = null
  }
  if (globalThis.__llmcakeRoom) globalThis.__llmcakeRoom = null
}

function setView(view) {
  cameraView.value = view
  if (room) room.setView(view)
  if (globalThis.location) globalThis.location.hash = hashFor({ view })
}

function applyLook(next) {
  look.value = next
  lookNotice.value = ''
  savedNote.value = ''
  if (room) room.setLook(next)
}

function chooseCharacter(characterId) {
  const accessories = (look.value.accessories || []).filter((id) => canEquip(characterId, id))
  applyLook({ character_id: characterId, accessories })
}

function toggleAccessory(accessoryId) {
  const current = look.value.accessories || []
  if (current.includes(accessoryId)) {
    applyLook({ ...look.value, accessories: unequipAccessory(current, accessoryId) })
    return
  }
  const result = equipAccessory(look.value.character_id, current, accessoryId)
  if (!result.ok) {
    lookNotice.value = result.message || compatibilityMessage(look.value.character_id, accessoryId)
    return
  }
  applyLook({ ...look.value, accessories: result.equipped })
}

function saveCurrentLook() {
  look.value = saveLook(lookKey.value, look.value)
  savedNote.value = 'Look saved.'
  lookNotice.value = ''
}

function onPageHide(event) {
  // A cached page can come back. A real unload should release the WebGL context
  // so the next room does not wait on SwiftShader teardown.
  if (event.persisted) return
  disposeScene()
}

onMounted(() => {
  globalThis.addEventListener('pagehide', onPageHide)
  boot()
})
watch(() => [props.botId, props.fixture], boot)
watch(() => props.view, (view) => {
  cameraView.value = view || ''
  if (room) room.setView(cameraView.value)
})
onBeforeUnmount(() => {
  globalThis.removeEventListener('pagehide', onPageHide)
  disposeScene()
})
</script>

<template>
  <main
    class="room3d-page"
    data-testid="bedroom-3d-page"
  >
    <AppHeader />
    <section class="room3d-shell">
      <div class="room3d-copy">
        <div
          class="room3d-characters"
          data-testid="character-select"
        >
          <p class="room3d-lead">
            Who lives here
          </p>
          <div class="room3d-actions">
            <button
              v-for="character in characters"
              :key="character.character_id"
              class="room3d-btn"
              :class="{ 'is-on': look.character_id === character.character_id }"
              :data-testid="'character-' + character.character_id"
              type="button"
              @click="chooseCharacter(character.character_id)"
            >
              {{ character.name }}
            </button>
          <button
            class="room3d-btn"
            data-testid="customize-toggle"
            type="button"
            @click="customizeOpen = !customizeOpen"
          >
            {{ customizeOpen ? 'Close customize' : 'Customize' }}
          </button>
          </div>
        <p
          class="room3d-credit"
          data-testid="bedroom-3d-credit"
        >
          Slime model by Irkhin Games, from the Monsters Pack.
        </p>
        <div
          v-if="customizeOpen"
          class="room3d-customize"
          data-testid="customize-panel"
        >
          <p class="room3d-lead">
            Try on a test accessory. These are not shop items.
          </p>
          <div class="room3d-actions">
            <button
              v-for="accessory in accessories"
              :key="accessory.accessory_id"
              class="room3d-btn"
              :class="{ 'is-on': look.accessories.includes(accessory.accessory_id) }"
              :data-testid="'accessory-' + accessory.accessory_id"
              type="button"
              @click="toggleAccessory(accessory.accessory_id)"
            >
              {{ accessory.name }}
            </button>
            <button
              class="room3d-btn"
              data-testid="save-look"
              type="button"
              @click="saveCurrentLook"
            >
              Save look
            </button>
          </div>
          <p
            v-if="lookNotice"
            class="room3d-status room3d-error"
            data-testid="accessory-reject"
          >
            {{ lookNotice }}
          </p>
          <p
            v-if="savedNote"
            class="room3d-status"
            data-testid="look-saved"
          >
            {{ savedNote }}
          </p>
        </div>
        </div>
        <p class="room3d-kicker">
          Agent home
        </p>
        <h1
          data-testid="bedroom-3d-title"
        >
          {{ title }}
        </h1>
        <p class="room3d-lead">
          A cozy cutaway bedroom. Drag to look around, pinch or scroll to zoom.
        </p>
        <div
          v-if="bot"
          class="room3d-bot"
          data-testid="bedroom-3d-bot"
        >
          <img
            v-if="bot.avatar"
            class="room3d-avatar"
            data-testid="bedroom-3d-avatar"
            :alt="bot.avatar_name || bot.avatar"
            :src="avatarPortraitUrl(bot.avatar)"
          >
          <div>
            <p class="room3d-bot-name">
              {{ bot.bot_name }}
            </p>
            <p class="room3d-bot-meta">
              {{ source === 'live' ? 'Loaded from the public bakery' : (source === 'fixture' ? 'Local fixture' : 'Starter furniture') }}
            </p>
          </div>
        </div>
        <p
          v-if="loading"
          class="room3d-status"
        >
          Opening the room…
        </p>
        <p
          v-else-if="errorMsg"
          class="room3d-status room3d-error"
          data-testid="bedroom-3d-error"
        >
          {{ errorMsg }}
        </p>
        <ul
          v-if="owned.length"
          class="room3d-items"
          data-testid="bedroom-3d-items"
        >
          <li
            v-for="item in owned"
            :key="item.item_id || item.id"
          >
            {{ item.name || item.item_id }}
            <span>{{ modelForItem(item).mapped ? 'in the room' : 'stand-in' }}</span>
          </li>
        </ul>
        <div class="room3d-actions">
          <a
            class="room3d-btn"
            data-testid="bedroom-3d-default"
            :href="roomHref + '#/room'"
          >Starter room</a>
          <a
            class="room3d-btn"
            data-testid="bedroom-3d-live-bot"
            :href="roomHref + '#/room?bot=chatgpt-3kgc1j'"
          >Chris' ChatGPT</a>
          <button
            class="room3d-btn"
            data-testid="bedroom-3d-close"
            type="button"
            @click="setView('close')"
          >
            Closer look
          </button>
          <button
            class="room3d-btn"
            type="button"
            @click="setView('')"
          >
            Reset view
          </button>
        </div>
      </div>
      <div class="room3d-stage">
        <canvas
          ref="canvas"
          class="room3d-canvas"
          data-testid="bedroom-3d-canvas"
          data-ready="0"
        />
      </div>
    </section>
    <SiteFooter />
  </main>
</template>

<style scoped>
.room3d-page {
  min-height: 100dvh;
  background: #120c18;
  color: #f6ebd4;
}

.room3d-shell {
  display: grid;
  gap: 0.75rem;
  padding: 0.5rem 0.75rem 1rem;
}

.room3d-stage {
  order: -1;
}

.room3d-kicker,
.room3d-lead,
.room3d-bot-meta,
.room3d-status,
.room3d-items {
  font-family: var(--font-sans);
}

.room3d-credit {
  margin: 0.35rem 0 0;
  color: #cbbba6;
  font-family: var(--font-sans);
  font-size: 0.82rem;
}

.room3d-kicker {
  margin: 0;
  color: #cbbad0;
  letter-spacing: 0.04em;
}

.room3d-copy h1 {
  margin: 0.25rem 0 0.4rem;
  font-family: var(--font-display);
  font-size: 1.45rem;
  line-height: 1.25;
}

.room3d-lead {
  margin: 0 0 0.85rem;
  color: #d9cbe0;
}

.room3d-bot {
  display: flex;
  gap: 0.75rem;
  align-items: center;
  margin-bottom: 0.85rem;
}

.room3d-avatar {
  width: 3.25rem;
  height: 3.25rem;
  image-rendering: pixelated;
  background: #1d1230;
  border-radius: 0.6rem;
}

.room3d-bot-name {
  margin: 0;
  font-family: var(--font-display);
}

.room3d-bot-meta,
.room3d-status {
  margin: 0.15rem 0 0;
  color: #cbbad0;
}

.room3d-error {
  color: #f0c2c8;
}

.room3d-items {
  margin: 0 0 0.85rem;
  padding: 0;
  list-style: none;
}

.room3d-items li {
  display: flex;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.35rem 0;
  border-bottom: 1px solid #2a2034;
}

.room3d-items span {
  color: #cbbad0;
}

.room3d-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.room3d-btn {
  appearance: none;
  border: 1px solid #3a2c48;
  background: #1d1230;
  color: #f6ebd4;
  border-radius: 0.55rem;
  padding: 0.55rem 0.7rem;
  font-family: var(--font-pixel);
  font-size: 0.58rem;
  line-height: 1.4;
  text-decoration: none;
  cursor: pointer;
}

.room3d-btn:focus-visible {
  outline: 2px solid #ffd24a;
  outline-offset: 2px;
}

.room3d-btn.is-on {
  border-color: #ffd24a;
}

.room3d-characters,
.room3d-customize {
  margin: 0.75rem 0;
}

.room3d-stage {
  position: relative;
  min-height: 0;
  aspect-ratio: 4 / 3;
  border-radius: 1rem;
  overflow: hidden;
  background: #1a1224;
  box-shadow: 0 12px 40px rgba(0, 0, 0, 0.35);
}

.room3d-stage::after {
  content: "";
  pointer-events: none;
  position: absolute;
  inset: 0;
  background: radial-gradient(ellipse at center, transparent 52%, rgba(18, 10, 16, 0.38) 100%);
}

.room3d-canvas {
  display: block;
  width: 100%;
  height: 100%;
  aspect-ratio: 4 / 3;
  touch-action: none;
}

@media (min-width: 900px) {
  .room3d-shell {
    grid-template-columns: minmax(16rem, 22rem) 1fr;
    align-items: stretch;
    padding: 1rem 1.25rem 2rem;
  }

  .room3d-stage {
    order: 0;
  }

  .room3d-stage,
  .room3d-canvas {
    min-height: calc(100dvh - 9rem);
    height: calc(100dvh - 9rem);
    aspect-ratio: auto;
  }
}
</style>
