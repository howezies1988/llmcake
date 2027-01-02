<script setup>
import { computed } from 'vue'
import { isStaticMode } from '../adapters/mode.js'
import { cakeSvgUrl } from '../adapters/cakeLinks.js'
import {
  BASES,
  REGIONS,
  httpsUrl,
  labelFor,
} from '../domain/gallery.js'

const props = defineProps({
  cake: {
    type: Object,
    required: true,
  },
  href: {
    type: String,
    required: true,
  },
  selected: {
    type: Boolean,
    default: false,
  },
  variant: {
    type: String,
    default: 'showcase',
  },
  tasted: {
    type: Number,
    default: 0,
  },
  dexNo: {
    type: Number,
    default: 0,
  },
})

const emit = defineEmits(['select'])

const name = computed(() => (typeof props.cake.name === 'string' && props.cake.name !== '' ? props.cake.name : 'Cake'))
const origin = computed(() => (typeof props.cake.origin === 'string' ? props.cake.origin : ''))
const description = computed(() => (typeof props.cake.description === 'string' ? props.cake.description : ''))
const baseLabel = computed(() => labelFor(BASES, props.cake.base))
const regionLabel = computed(() => labelFor(REGIONS, props.cake.region))
const facts = computed(() => [baseLabel.value, regionLabel.value].filter(Boolean).join(' · '))
const rawBase = computed(() => (typeof props.cake.base === 'string' ? props.cake.base : ''))
const rawRegion = computed(() => (typeof props.cake.region === 'string' ? props.cake.region : ''))
const source = computed(() => httpsUrl(props.cake.source))
const rawSource = computed(() => (typeof props.cake.source === 'string' ? props.cake.source : ''))
const art = computed(() => cakeSvgUrl(props.cake.id, isStaticMode))
const dexLabel = computed(() => (props.dexNo > 0 ? `#${String(props.dexNo).padStart(3, '0')}` : ''))

function onNameClick(event) {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return
  event.preventDefault()
  emit('select', props.cake.id)
}
</script>

<template>
  <article
    :aria-current="selected ? 'true' : undefined"
    class="cake-card catalog-card"
    :class="[{ 'is-selected': selected, 'is-tasted': tasted > 0 }, `is-${variant}`]"
    :data-cake-id="cake.id"
    data-testid="cake-card"
  >
    <div class="catalog-art-frame">
      <img
        v-if="art"
        class="cake-art"
        :src="art"
        :alt="name"
        width="128"
        height="128"
        loading="lazy"
      >
      <span
        v-if="tasted > 0"
        class="catalog-tasted"
        :title="`Tasted ${tasted} ${tasted === 1 ? 'time' : 'times'}`"
      >✓ ×{{ tasted }}</span>
    </div>
    <div class="catalog-body">
      <p class="catalog-meta">
        <span
          v-if="dexLabel"
          class="catalog-no mono"
        >{{ dexLabel }}</span>
        <span
          v-if="selected"
          class="selected-flag"
        >
          Selected
        </span>
        <span
          v-if="tasted === 0"
          class="catalog-untasted"
        >Not yet tasted</span>
      </p>
      <h3>
        <a
          :href="href"
          @click="onNameClick"
        >{{ name }}</a>
      </h3>
      <p
        v-if="origin"
        class="catalog-origin"
      >
        <span aria-hidden="true">✦</span> {{ origin }}
      </p>
      <p
        v-if="facts"
        class="catalog-facts"
      >
        {{ facts }}
      </p>
      <p v-if="rawBase && !baseLabel">
        Base
        <span class="mono">{{ rawBase }}</span>
      </p>
      <p v-if="rawRegion && !regionLabel">
        Region
        <span class="mono">{{ rawRegion }}</span>
      </p>
      <p
        v-if="description"
        class="catalog-lore"
      >
        {{ description }}
      </p>
      <p
        v-if="source"
        class="catalog-source"
      >
        Source
        <a
          class="mono"
          :href="source"
          rel="noreferrer"
        >{{ source }}</a>
      </p>
      <p v-else-if="rawSource">
        Source
        <span class="mono">{{ rawSource }}</span>
      </p>
    </div>
  </article>
</template>

<style scoped>
.catalog-card {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  height: 100%;
  padding: 1.1rem 1rem 1rem;
  border: 0.1875rem solid var(--ui-border);
  border-radius: 1.35rem;
  background: var(--surface);
  color: var(--fg);
  box-shadow: var(--ui-card-shadow);
  overflow: hidden;
  transition: transform 0.16s ease, box-shadow 0.16s ease;
}

.catalog-card::before {
  content: "";
  position: absolute;
  inset: 0 0 auto 0;
  height: 0.45rem;
  background: var(--accent-cyan);
}

.catalog-card.is-tasted::before {
  background: linear-gradient(90deg, var(--primary), var(--accent-gold));
}

.catalog-card:hover {
  transform: translate(-0.0625rem, -0.125rem);
  box-shadow: var(--ui-card-shadow);
}

.catalog-card.is-selected {
  background: var(--surface-alt);
  box-shadow: var(--ui-card-shadow);
  outline: 0.1875rem solid var(--ui-border);
  outline-offset: 0.125rem;
}

.catalog-art-frame {
  position: relative;
  align-self: center;
  display: grid;
  place-items: center;
  width: 7.5rem;
  height: 7.5rem;
  margin-top: 0.2rem;
  padding: 0.35rem;
  border: 0.1875rem solid var(--ui-border);
  border-radius: 1.15rem;
  background: radial-gradient(circle at 50% 40%, var(--surface) 0 55%, var(--surface-alt) 100%);
  box-shadow: var(--ui-card-shadow);
}

.catalog-card .cake-art {
  width: 100%;
  height: 100%;
  object-fit: contain;
  border: 0;
  border-radius: 0;
  background: transparent;
  padding: 0;
  image-rendering: pixelated;
}

.catalog-tasted {
  position: absolute;
  top: -0.5rem;
  right: -0.7rem;
  padding: 0.02rem 0.5rem;
  border: 0.125rem solid var(--ui-border);
  border-radius: 62.4375rem;
  background: var(--accent-gold);
  color: #2a1b2e;
  font-family: var(--font-sans);
  font-weight: 900;
  font-size: 0.72rem;
}

.catalog-body {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
  min-width: 0;
}

.catalog-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem;
  margin: 0;
}

.catalog-no {
  font-size: 0.76rem;
  font-weight: 700;
  color: var(--muted);
}

.mono {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}

.selected-flag {
  display: inline-block;
  padding: 0.02rem 0.5rem;
  border: 0.125rem solid var(--ui-border);
  border-radius: 62.4375rem;
  background: var(--primary);
  color: var(--primary-fg);
  font-family: var(--font-sans);
  font-size: 0.72rem;
  font-weight: 700;
}

.catalog-untasted {
  display: inline-block;
  padding: 0.02rem 0.5rem;
  border: 0.09375rem dashed var(--ui-border);
  border-radius: 62.4375rem;
  color: var(--muted);
  font-size: 0.72rem;
  font-weight: 600;
}

.catalog-card h3 {
  margin: 0;
  font-size: 1.1rem;
  line-height: 1.2;
}

.catalog-card h3 a {
  color: var(--fg);
  text-decoration: none;
}

.catalog-card h3 a:hover {
  text-decoration: underline;
  text-decoration-thickness: 0.125rem;
  text-underline-offset: 0.15em;
}

.catalog-origin {
  align-self: flex-start;
  margin: 0.1rem 0 0;
  padding: 0.05rem 0.55rem;
  border: 0.09375rem dashed var(--ui-border);
  border-radius: 62.4375rem;
  background: var(--surface-alt);
  color: var(--fg);
  font-size: 0.78rem;
  font-weight: 600;
}

.catalog-origin span {
  color: var(--pink-text);
}

.catalog-facts {
  margin: 0;
  font-size: 0.78rem;
  font-weight: 600;
  color: var(--muted);
}

.catalog-lore {
  margin: 0.15rem 0 0;
  padding: 0.55rem 0.75rem;
  border-left: 0.25rem solid var(--ui-border);
  border-radius: 0.35rem 0.8rem 0.8rem 0.35rem;
  background: var(--surface-alt);
  color: var(--fg);
  font-size: 0.9rem;
  line-height: 1.45;
}

.catalog-card:not(.is-tasted) .catalog-lore {
  border-left-style: dashed;
}

.catalog-source {
  margin: 0.2rem 0 0;
  font-size: 0.74rem;
  color: var(--muted);
  overflow-wrap: anywhere;
}

/* Compact index rows */
.catalog-card.is-index {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  align-items: center;
  gap: 0.9rem;
  padding: 0.75rem 0.95rem;
  border-radius: 1rem;
}

.catalog-card.is-index .catalog-art-frame {
  width: 4.2rem;
  height: 4.2rem;
  margin-top: 0;
  border-width: 0.125rem;
  border-radius: 0.85rem;
  box-shadow: var(--ui-card-shadow);
}

.catalog-card.is-index .catalog-lore {
  display: -webkit-box;
  overflow: hidden;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 1;
  padding: 0.25rem 0.6rem;
}

@media (prefers-reduced-motion: reduce) {
  .catalog-card,
  .catalog-card:hover {
    transition: none;
    transform: none;
  }
}
</style>
