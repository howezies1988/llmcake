<script setup>
import { isStaticMode, staticAssetUrl } from '../adapters/mode.js'
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'

const props = defineProps({
  item: {
    type: Object,
    required: true,
  },
})

const isRoom = computed(() => props.item.category === 'rooms')

// Furnished room vignettes: signature furniture for each room stage, placed with
// the authored slot positions from /v1/stages/manifest (same data the live stage uses).
const ROOM_SIGNATURE = {
  living_room: ['window-double', 'painting-landscape', 'fireplace', 'stove-pipe', 'tall-cabinet-left', 'bookshelf', 'console-table', 'couch-side', 'couch-front', 'rug-lounge-large', 'rug-dining', 'dining-table', 'chair-top', 'chairs-left', 'chairs-right', 'chair-bottom', 'plant-corner-bl', 'floor-lamp'],
  kitchen: ['window-double-left', 'window-double-right', 'painting-city', 'refrigerator', 'sink-cabinet', 'stove-oven', 'counter-drawers', 'rug-kitchen', 'dining-table-kitchen', 'chair-left', 'chair-right', 'plant-grey-pot'],
  bedroom: ['string-lights', 'wardrobe', 'nightstand-left', 'lamp-left', 'bed', 'nightstand-right', 'lamp-right', 'dresser', 'rug-center'],
  bathroom: ['linen-cabinet', 'toilet', 'vanity-sink', 'bathtub', 'towel-bar-right', 'shower-curtain', 'curtain-rod', 'bathmat-toilet', 'bathmat-sink', 'bathmat-tub'],
}

let manifestPromise = null
function loadStageManifest() {
  if (!manifestPromise) {
    manifestPromise = globalThis.fetch(isStaticMode ? staticAssetUrl('stages/manifest.json') : '/v1/stages/manifest')
      .then((res) => (res.ok ? res.json() : null))
      .catch(() => null)
  }
  return manifestPromise
}

const stageManifest = ref(null)
const vignetteEl = ref(null)
const vignetteBox = ref({ w: 0, h: 0 })
let vignetteObserver = null

function measureVignette() {
  const el = vignetteEl.value
  if (!el) return
  const w = el.clientWidth
  const h = el.clientHeight
  if (w > 0 && h > 0) vignetteBox.value = { w, h }
}

onMounted(async () => {
  if (!isRoom.value) return
  stageManifest.value = await loadStageManifest()
})

watch(vignetteEl, (el) => {
  if (vignetteObserver) {
    vignetteObserver.disconnect()
    vignetteObserver = null
  }
  if (!el) return
  measureVignette()
  if (typeof globalThis.ResizeObserver === 'function') {
    vignetteObserver = new globalThis.ResizeObserver(measureVignette)
    vignetteObserver.observe(el)
  }
})

onUnmounted(() => {
  if (vignetteObserver) vignetteObserver.disconnect()
})

const roomPieces = computed(() => {
  const manifest = stageManifest.value
  const room = isStaticMode && props.item.stage_id ? props.item.stage_id : props.item.id
  const want = ROOM_SIGNATURE[room]
  if (!isRoom.value || !manifest || !want) return []
  const byId = new Map((manifest.furniture || []).map((row) => [row.id, row]))
  const stage = (manifest.stages || []).find((row) => row && row.id === room)
  const stageAspect = stage && Number(stage.width) > 0 && Number(stage.height) > 0
    ? Number(stage.width) / Number(stage.height)
    : 512 / 290
  const pieces = []
  want.forEach((id, order) => {
    const row = byId.get(id)
    const slot = row && row.slots ? row.slots[room] : null
    if (!slot || !(Number(slot.width) > 0) || !(Number(slot.height) > 0) || !row.url) return
    const top = slot.anchor === 'bottom' && Number.isFinite(Number(slot.bottom_y))
      ? Number(slot.bottom_y) - Number(slot.height)
      : Number(slot.top)
    // Keep the sprite's own aspect ratio inside the slot (mirrors RoomFurniture).
    const spriteAspect = Number(row.width) > 0 && Number(row.height) > 0 ? Number(row.width) / Number(row.height) : 0
    const width = spriteAspect > 0 ? Number(slot.height) * spriteAspect / stageAspect : Number(slot.width)
    const z = Number.isFinite(Number(slot.z)) ? Number(slot.z) : 0
    pieces.push({
      id,
      url: row.url,
      z,
      order,
      style: {
        left: `${Number(slot.left) + (Number(slot.width) - width) / 2}%`,
        top: `${top}%`,
        height: `${slot.height}%`,
        width: `${width}%`,
        zIndex: z + 2,
      },
    })
  })
  return pieces.sort((a, b) => a.z - b.z || a.order - b.order)
})

// Fit the whole room into the preview so furniture at every edge stays visible.
const vignetteStyle = computed(() => {
  const { w, h } = vignetteBox.value
  if (!(w > 0 && h > 0)) return undefined
  const aspect = 512 / 290
  const width = Math.min(w, h * aspect)
  const height = width / aspect
  return {
    width: `${width}px`,
    height: `${height}px`,
    left: `${(w - width) * 0.5}px`,
    top: `${(h - height) * 0.5}px`,
  }
})
const isCurtainRod = computed(() => props.item.id === 'curtain-rod')
const croppedSrc = ref('')
let cropToken = 0

function cropTransparentPadding(url) {
  return new Promise((resolve) => {
    const img = new globalThis.Image()
    img.decoding = 'async'
    img.onload = () => {
      try {
        const width = img.naturalWidth
        const height = img.naturalHeight
        if (!width || !height) {
          resolve('')
          return
        }
        const source = globalThis.document.createElement('canvas')
        source.width = width
        source.height = height
        const ctx = source.getContext('2d', { willReadFrequently: true })
        ctx.drawImage(img, 0, 0)
        const pixels = ctx.getImageData(0, 0, width, height).data
        let minX = width
        let minY = height
        let maxX = -1
        let maxY = -1
        for (let y = 0; y < height; y += 1) {
          for (let x = 0; x < width; x += 1) {
            if (pixels[(y * width + x) * 4 + 3] > 8) {
              if (x < minX) minX = x
              if (y < minY) minY = y
              if (x > maxX) maxX = x
              if (y > maxY) maxY = y
            }
          }
        }
        if (maxX < 0) {
          resolve('')
          return
        }
        const pad = 1
        minX = Math.max(0, minX - pad)
        minY = Math.max(0, minY - pad)
        maxX = Math.min(width - 1, maxX + pad)
        maxY = Math.min(height - 1, maxY + pad)
        const cropW = maxX - minX + 1
        const cropH = maxY - minY + 1
        const scale = Math.max(1, Math.ceil(256 / Math.max(cropW, cropH)))
        const out = globalThis.document.createElement('canvas')
        out.width = cropW * scale
        out.height = cropH * scale
        const outCtx = out.getContext('2d')
        outCtx.imageSmoothingEnabled = false
        outCtx.drawImage(source, minX, minY, cropW, cropH, 0, 0, out.width, out.height)
        resolve(out.toDataURL('image/png'))
      } catch {
        resolve('')
      }
    }
    img.onerror = () => resolve('')
    img.src = url
  })
}

watch(
  () => [props.item.url, props.item.category, props.item.id],
  async () => {
    const token = ++cropToken
    croppedSrc.value = ''
    if (!props.item.url || isRoom.value || isCurtainRod.value) return
    const next = await cropTransparentPadding(props.item.url)
    if (token === cropToken) croppedSrc.value = next
  },
  { immediate: true },
)
</script>

<template>
  <div
    class="wardrobe-art-stage"
    :class="{
      'is-room': isRoom,
      'is-furniture': item.category === 'furniture',
      'is-curtain-rod': isCurtainRod,
    }"
  >
    <template v-if="isRoom && item.url">
      <div
        ref="vignetteEl"
        class="room-vignette"
        :style="vignetteStyle"
      >
        <img
          alt=""
          class="wardrobe-art-room"
          loading="lazy"
          :src="item.url"
        >
        <img
          v-for="piece in roomPieces"
          :key="piece.id"
          alt=""
          class="room-vignette-piece"
          :data-piece="piece.id"
          draggable="false"
          loading="lazy"
          :src="piece.url"
          :style="piece.style"
        >
      </div>
      <span
        class="room-window-glint"
        aria-hidden="true"
      />
    </template>
    <template v-else-if="isCurtainRod && item.url">
      <div
        class="curtain-rod-mount"
        aria-hidden="true"
      >
        <span class="rod-bracket rod-bracket-l" />
        <img
          alt=""
          class="wardrobe-art-pixel is-rod"
          loading="lazy"
          :src="item.url"
        >
        <span class="rod-bracket rod-bracket-r" />
      </div>
    </template>
    <img
      v-else-if="croppedSrc || item.url"
      alt=""
      class="wardrobe-art-pixel"
      loading="lazy"
      :src="croppedSrc || item.url"
    >
    <span
      v-else
      class="wardrobe-art-fallback"
      aria-hidden="true"
    >✨</span>
  </div>
</template>

<style scoped>
.wardrobe-art-stage {
  position: relative;
  display: grid;
  place-items: center;
  width: 100%;
  height: 100%;
  overflow: hidden;
}

.wardrobe-art-stage.is-room {
  container-type: size;
}

.room-vignette {
  position: absolute;
  inset: 0;
  overflow: hidden;
}

.wardrobe-art-room {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: fill;
  image-rendering: pixelated;
  display: block;
}

.room-vignette-piece {
  position: absolute;
  display: block;
  object-fit: fill;
  image-rendering: pixelated;
  pointer-events: none;
}

.room-window-glint {
  position: absolute;
  inset: 0;
  pointer-events: none;
  box-shadow: var(--ui-card-shadow);
}

.wardrobe-art-pixel {
  max-width: 92%;
  max-height: 92%;
  width: auto;
  height: auto;
  object-fit: contain;
  image-rendering: pixelated;
  filter: drop-shadow(0 0.1875rem 0 rgba(42, 27, 46, 0.22));
}

.curtain-rod-mount {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 88%;
  padding: 0.9rem 0.45rem;
  border-radius: 0.7rem;
  background: repeating-linear-gradient(
    90deg,
    rgba(77, 226, 255, 0.12) 0 0.875rem,
    rgba(255, 250, 243, 0.16) 0.875rem 1.75rem
  );
  border: 0.09375rem dashed var(--ui-border);
}

.wardrobe-art-pixel.is-rod {
  width: 82%;
  height: 0.625rem;
  max-width: none;
  max-height: none;
  object-fit: fill;
  filter: drop-shadow(0 0.125rem 0 rgba(42, 27, 46, 0.35));
}

.rod-bracket {
  width: 0.4375rem;
  height: 1rem;
  border-radius: 0.1875rem;
  background: #5c3b2e;
  border: 0.125rem solid var(--ui-border);
  flex-shrink: 0;
}

.wardrobe-art-svg {
  width: 72%;
  height: 72%;
  display: block;
  filter: drop-shadow(0 0.1875rem 0 rgba(42, 27, 46, 0.22));
}

.wardrobe-art-fallback {
  font-size: 2rem;
}
</style>
