<script setup>
import { isStaticMode } from '../adapters/mode.js'
import { cakeSvgUrl } from '../adapters/cakeLinks.js'
import { computed, ref } from 'vue'
import { sizeLabel } from '../domain/claims.js'
import { isoTime, localTime, relativeTime } from '../domain/time.js'

const props = defineProps({
  claim: {
    type: Object,
    required: true,
  },
  botName: {
    type: String,
    default: 'Primary Baker',
  },
  botHue: {
    type: Number,
    default: 0,
  },
  variant: {
    type: String,
    default: 'showcase',
  },
  fresh: {
    type: Boolean,
    default: false,
  },
})

const emit = defineEmits(['open', 'bot'])

const SIZE_GLYPHS = { sliver: 1, slice: 2, wedge: 3, slab: 4 }

const name = computed(() => (
  typeof props.claim.cake_name === 'string' && props.claim.cake_name !== ''
    ? props.claim.cake_name
    : 'Cake'
))
const cakeSvg = computed(() => (
  isStaticMode ? cakeSvgUrl(props.claim.cake_id, true) :
  typeof props.claim.cake_id === 'string' && props.claim.cake_id !== ''
    ? `/v1/cakes/${encodeURIComponent(props.claim.cake_id)}/svg`
    : ''
))
const label = computed(() => sizeLabel(props.claim))
const sizeKey = computed(() => (
  typeof props.claim.size === 'string' && SIZE_GLYPHS[props.claim.size] ? props.claim.size : 'slice'
))
const sizeLevel = computed(() => SIZE_GLYPHS[sizeKey.value])
const origin = computed(() => (typeof props.claim.origin === 'string' ? props.claim.origin : ''))
const note = computed(() => (typeof props.claim.feedback === 'string' ? props.claim.feedback.trim() : ''))
const seq = computed(() => (Number.isFinite(props.claim.seq) ? props.claim.seq : null))
const when = computed(() => relativeTime(props.claim.created_unix_ms))
const iso = computed(() => isoTime(props.claim.created_unix_ms))
const exactTime = computed(() => localTime(props.claim.created_unix_ms))
const expanded = ref(false)
const longNote = computed(() => Array.from(note.value).length > 110)

function openDetail() {
  emit('open', props.claim)
}
</script>

<template>
  <article
    class="tasting-card"
    :class="[`is-${variant}`, `size-${sizeKey}`, { 'is-fresh': fresh }]"
    :data-seq="seq ?? undefined"
    data-testid="tasting-card"
  >
    <span
      v-if="fresh"
      class="fresh-ribbon"
    >Fresh slice!</span>

    <div class="card-top">
      <button
        class="art-frame"
        type="button"
        :aria-label="`Open tasting card for ${name}`"
        @click="openDetail"
      >
        <img
          v-if="cakeSvg"
          class="art"
          :src="cakeSvg"
          :alt="name"
          width="128"
          height="128"
          loading="lazy"
        >
        <span
          v-else
          class="art-fallback"
          aria-hidden="true"
        >🍰</span>
      </button>
      <div class="card-heading">
        <p class="card-meta">
          <span
            v-if="seq !== null"
            class="seq mono"
          >#{{ seq }}</span>
          <span
            class="size-tag"
            :title="label"
          >
            <span
              class="size-meter"
              aria-hidden="true"
            >
              <i
                v-for="n in 4"
                :key="n"
                :class="{ on: n <= sizeLevel }"
              />
            </span>
            {{ label }}
          </span>
        </p>
        <h3 class="card-name">
          <button
            class="name-btn"
            type="button"
            @click="openDetail"
          >
            {{ name }}
          </button>
        </h3>
        <p
          v-if="origin"
          class="origin-tag"
        >
          <span aria-hidden="true">✦</span> {{ origin }}
        </p>
      </div>
    </div>

    <blockquote
      v-if="note"
      class="kind-words"
      :class="{ clamped: longNote && !expanded && variant !== 'journal' }"
    >
      <span
        class="quote-mark"
        aria-hidden="true"
      >“</span>{{ note }}<span
        class="quote-mark"
        aria-hidden="true"
      >”</span>
    </blockquote>
    <p
      v-else
      class="kind-words is-quiet"
    >
      A slice given without a note.
    </p>
    <button
      v-if="longNote && variant !== 'journal'"
      class="quiet more-note"
      type="button"
      :aria-expanded="expanded"
      @click="expanded = !expanded"
    >
      {{ expanded ? 'Show less' : 'Read the whole note' }}
    </button>

    <footer class="card-foot">
      <button
        class="bot-badge"
        :class="`hue-${botHue % 5}`"
        type="button"
        :title="`Show only slices earned by ${botName}`"
        @click="emit('bot')"
      >
        <span
          class="bot-dot"
          aria-hidden="true"
        />
        {{ botName }}
      </button>
      <time
        v-if="iso"
        class="card-when"
        :datetime="iso"
        :title="exactTime"
      >{{ when }}</time>
      <span
        v-else
        class="card-when"
      >{{ when }}</span>
      <button
        class="detail-btn"
        type="button"
        @click="openDetail"
      >
        Tasting notes
      </button>
    </footer>
  </article>
</template>

<style scoped>
.tasting-card {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  width: 100%;
  height: 100%;
  box-sizing: border-box;
  padding: 1rem;
  border: 0.1875rem solid var(--ui-border);
  border-radius: 1.35rem;
  background: var(--surface);
  color: var(--fg);
  box-shadow: var(--ui-card-shadow);
  transition: transform 0.16s ease, box-shadow 0.16s ease;
}

.tasting-card::before {
  content: "";
  position: absolute;
  inset: 0 0 auto 0;
  height: 0.45rem;
  border-radius: 1.1rem 1.1rem 0 0;
  background: var(--accent-cyan);
}

.tasting-card.size-sliver::before { background: var(--accent-cyan); }
.tasting-card.size-slice::before { background: var(--primary); }
.tasting-card.size-wedge::before { background: var(--accent-gold); }
.tasting-card.size-slab::before {
  background: linear-gradient(90deg, var(--primary), var(--accent-gold), var(--accent-cyan));
}

.tasting-card:hover {
  transform: translate(-0.0625rem, -0.125rem);
  box-shadow: var(--ui-card-shadow);
}

.tasting-card.is-fresh {
  animation: fresh-glow 2.6s ease-out 1;
}

@keyframes fresh-glow {
  0% { box-shadow: 0 0 0 0 var(--accent-gold), 0.25rem 0.25rem 0 var(--shadow); }
  25% { box-shadow: 0 0 0 0.375rem var(--accent-gold), 0.25rem 0.25rem 0 var(--shadow); }
  100% { box-shadow: 0 0 0 0 transparent, 0.25rem 0.25rem 0 var(--shadow); }
}

.fresh-ribbon {
  position: absolute;
  top: -0.8rem;
  right: 0.9rem;
  padding: 0.1rem 0.6rem;
  border: 0.125rem solid var(--ui-border);
  border-radius: 62.4375rem;
  background: var(--accent-gold);
  color: #2a1b2e;
  font-family: var(--font-sans);
  font-size: 0.72rem;
  font-weight: 700;
  transform: rotate(3deg);
}

.card-top {
  display: flex;
  gap: 0.85rem;
  align-items: flex-start;
  padding-top: 0.25rem;
}

.art-frame {
  flex: 0 0 auto;
  display: grid;
  place-items: center;
  width: 5.5rem;
  height: 5.5rem;
  min-height: 0;
  padding: 0.3rem;
  border: 0.1875rem solid var(--ui-border);
  border-radius: 1.1rem;
  background:
    radial-gradient(circle at 50% 40%, var(--surface) 0 55%, var(--surface-alt) 100%);
  box-shadow: var(--ui-card-shadow);
}

.art {
  width: 100%;
  height: 100%;
  object-fit: contain;
  image-rendering: pixelated;
}

.art-fallback {
  font-size: 2.2rem;
}

.card-heading {
  flex: 1 1 auto;
  min-width: 0;
}

.card-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem;
  margin-bottom: 0.25rem;
}

.seq {
  font-size: 0.78rem;
  font-weight: 700;
  color: var(--muted);
}

.mono {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}

.size-tag {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.05rem 0.55rem;
  border: 0.125rem solid var(--ui-border);
  border-radius: 62.4375rem;
  background: var(--accent-gold);
  color: #2a1b2e;
  font-family: var(--font-sans);
  font-size: 0.72rem;
  font-weight: 700;
}

.size-meter {
  display: inline-flex;
  align-items: flex-end;
  gap: 0.0625rem;
  height: 0.7rem;
}

.size-meter i {
  display: block;
  width: 0.1875rem;
  background: #2a1b2e;
  opacity: 0.28;
  border-radius: 0.0625rem;
}

.size-meter i:nth-child(1) { height: 30%; }
.size-meter i:nth-child(2) { height: 52%; }
.size-meter i:nth-child(3) { height: 76%; }
.size-meter i:nth-child(4) { height: 100%; }
.size-meter i.on { opacity: 1; }

.card-name {
  font-size: 1.12rem;
  line-height: 1.2;
}

.name-btn {
  all: unset;
  cursor: pointer;
  color: var(--fg);
  font: inherit;
  border-radius: 0.3rem;
}

.name-btn:hover {
  text-decoration: underline;
  text-decoration-thickness: 0.125rem;
  text-underline-offset: 0.15em;
}

.name-btn:focus-visible {
  outline: 0.1875rem solid var(--focus);
  outline-offset: 0.1875rem;
}

.origin-tag {
  display: inline-block;
  margin-top: 0.35rem;
  padding: 0.05rem 0.55rem;
  border: 0.09375rem dashed var(--ui-border);
  border-radius: 62.4375rem;
  background: var(--surface-alt);
  color: var(--fg);
  font-size: 0.78rem;
  font-weight: 600;
}

.origin-tag span {
  color: var(--pink-text);
}

.kind-words {
  position: relative;
  margin: 0;
  padding: 0.65rem 0.85rem;
  border-left: 0.25rem solid var(--ui-border);
  border-radius: 0.35rem 0.8rem 0.8rem 0.35rem;
  background: var(--surface-alt);
  color: var(--fg);
  font-size: 0.98rem;
  line-height: 1.45;
  overflow-wrap: anywhere;
}

.kind-words.clamped {
  display: -webkit-box;
  overflow: hidden;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
}

.quote-mark {
  color: var(--pink-text);
  font-family: var(--font-sans);
  font-weight: 700;
  font-size: 1.15em;
}

.kind-words.is-quiet {
  color: var(--muted);
  font-style: italic;
  border-left-style: dashed;
}

.more-note {
  align-self: flex-start;
  min-height: 1.8rem;
  padding: 0.1rem 0.6rem;
  font-size: 0.78rem;
}

.card-foot {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.45rem 0.6rem;
  margin-top: auto;
  padding-top: 0.2rem;
}

.bot-badge {
  display: inline-flex;
  max-width: 100%;
  text-align: left;
  align-items: center;
  gap: 0.4rem;
  min-height: 1.8rem;
  padding: 0.1rem 0.65rem;
  border: 0.125rem solid var(--ui-border);
  border-radius: 62.4375rem;
  background: var(--surface-alt);
  color: var(--fg);
  font-size: 0.78rem;
  box-shadow: var(--ui-card-shadow);
}

.bot-dot {
  width: 0.6rem;
  height: 0.6rem;
  border-radius: 50%;
  border: 0.09375rem solid var(--ui-border);
  background: var(--primary);
}

.bot-badge.hue-1 .bot-dot { background: var(--accent-cyan); }
.bot-badge.hue-2 .bot-dot { background: var(--accent-gold); }
.bot-badge.hue-3 .bot-dot { background: var(--good-border); }
.bot-badge.hue-4 .bot-dot { background: var(--pink-text); }

.card-when {
  font-size: 0.8rem;
  color: var(--muted);
}

.detail-btn {
  margin-left: auto;
  min-height: 1.8rem;
  padding: 0.1rem 0.65rem;
  border-width: 0.125rem;
  border-radius: 62.4375rem;
  font-size: 0.78rem;
  box-shadow: var(--ui-card-shadow);
}

/* Journal variant: a compact horizontal ledger entry. */
.tasting-card.is-journal {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  grid-template-areas:
    "top top"
    "quote quote"
    "foot foot";
  gap: 0.55rem 0.85rem;
  padding: 0.8rem 0.95rem;
  border-radius: 1rem;
}

.tasting-card.is-journal .card-top { grid-area: top; align-items: center; }
.tasting-card.is-journal .kind-words { grid-area: quote; }
.tasting-card.is-journal .more-note { display: none; }
.tasting-card.is-journal .card-foot { grid-area: foot; }

@media (min-width: 48rem) {
  .tasting-card.is-journal {
    grid-template-columns: minmax(13rem, 18rem) minmax(0, 1fr) minmax(9rem, 12rem);
    grid-template-areas:
      "top quote foot";
    align-items: center;
  }

  .tasting-card.is-journal .art-frame {
    width: 3.6rem;
    height: 3.6rem;
  }

  .tasting-card.is-journal .card-foot {
    flex-direction: column;
    align-items: flex-end;
    margin-top: 0;
  }

  .tasting-card.is-journal .detail-btn {
    margin-left: 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .tasting-card,
  .tasting-card:hover {
    transition: none;
    transform: none;
  }

  .tasting-card.is-fresh {
    animation: none;
    outline: 0.1875rem solid var(--ui-border);
    outline-offset: 0.125rem;
  }
}
</style>
