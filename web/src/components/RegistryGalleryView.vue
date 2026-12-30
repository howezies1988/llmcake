<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import BrandLogo from './BrandLogo.vue'
import RegistryAvatarThumb from './RegistryAvatarThumb.vue'
import { isStaticMode } from '../adapters/mode.js'
import { loadLedger } from '../adapters/staticStore.js'
import { useRegistryRefresh } from '../utils/registryRefresh.js'
import {
  assistantKindLabel,
  fetchBotGallery,
  fetchMyBotsEverywhere,
  isRegistryConfigured,
} from '../adapters/registry.js'

const props = defineProps({
  localClaims: { type: Array, default: () => [] },
})

const emit = defineEmits(['open-bench', 'open-leaderboard', 'open-bot'])

const sort = ref('recent')
const search = ref('')
const loading = ref(true)
const errorMsg = ref('')
const galleryBots = ref([])

const myBotsLoading = ref(true)
const myBots = ref([])
const myBotsOffline = ref(false)

const filteredGallery = computed(() => {
  const q = search.value.trim().toLowerCase()
  if (!q) return galleryBots.value
  return galleryBots.value.filter((b) =>
    String(b.display_name || '').toLowerCase().includes(q) ||
    String(b.bot_id || '').toLowerCase().includes(q) ||
    String(b.assistant_kind || '').toLowerCase().includes(q),
  )
})

const myTotalSlices = computed(() => myBots.value.reduce((acc, b) => acc + (b.total_slices || 0), 0))

let gallerySequence = 0
async function loadGallery(background = false) {
  const sequence = ++gallerySequence
  if (!background) {
    loading.value = true
    errorMsg.value = ''
  }
  if (!isRegistryConfigured()) {
    loading.value = false
    errorMsg.value = 'Public bot registry is not configured on this build yet.'
    return
  }
  const res = await fetchBotGallery(sort.value, 60)
  if (sequence !== gallerySequence) return
  loading.value = false
  if (!res.ok) {
    if (background && galleryBots.value.length) return
    errorMsg.value = res.error || 'Could not load bot gallery.'
    galleryBots.value = []
    return
  }
  errorMsg.value = ''
  galleryBots.value = (res.data && Array.isArray(res.data.bots)) ? res.data.bots : []
}

async function loadMyBots(background = false) {
  if (!background) myBotsLoading.value = true
  const local = isStaticMode ? (loadLedger().claims || []) : props.localClaims
  const res = await fetchMyBotsEverywhere(local)
  myBotsLoading.value = false
  if (background && res.offline && myBots.value.length) return
  myBots.value = res.bots || []
  myBotsOffline.value = Boolean(res.offline)
}

watch(sort, () => {
  loadGallery()
})

watch(() => props.localClaims.length, () => {
  loadMyBots()
})

onMounted(() => {
  loadMyBots()
  loadGallery()
})
useRegistryRefresh(() => Promise.all([loadMyBots(true), loadGallery(true)]))
</script>

<template>
  <main
    class="onboarding-page"
    data-testid="registry-gallery-page"
  >
    <div class="cake-link-shell reg-shell">
      <div class="intro-top">
        <BrandLogo />
        <button
          class="top-nav-btn"
          type="button"
          @click="emit('open-bench')"
        >
          ← Bakery Bench
        </button>
        <button
          class="top-nav-btn"
          data-testid="nav-to-leaderboard-btn"
          type="button"
          @click="emit('open-leaderboard')"
        >
          🏆 Leaderboard
        </button>
      </div>

      <section
        class="arcade-card reg-my-bots"
        data-testid="my-bots-everywhere"
      >
        <div class="reg-section-head">
          <div>
            <p class="eyebrow">
              Cross-Device View · No Account Required
            </p>
            <h1>My Bots Everywhere</h1>
            <p class="card-sub">
              Combines this browser’s local receipts with cloud slices for every bot whose owner key you hold
              (including keys imported via Sync QR or Export Code).
            </p>
          </div>
          <button
            class="arcade-btn btn-sm btn-muted"
            data-testid="refresh-everywhere-btn"
            type="button"
            @click="loadMyBots"
          >
            ↻ Refresh
          </button>
        </div>

        <p
          v-if="myBotsLoading"
          class="card-sub"
        >
          Checking your bots across devices…
        </p>
        <div
          v-else-if="!myBots.length"
          class="reg-empty-inline"
        >
          <p class="card-sub">
            No published bots owned in this browser yet. Publish a bot from the Bakery Bench or import a Sync Code from another device to see your cross-device totals here.
          </p>
        </div>
        <div v-else>
          <p
            class="reg-everywhere-summary"
            data-testid="my-bots-everywhere-total"
          >
            {{ myBots.length }} owned {{ myBots.length === 1 ? 'bot' : 'bots' }} ·
            <strong>{{ myTotalSlices }} {{ myTotalSlices === 1 ? 'slice' : 'slices' }}</strong> merged across devices
            <span v-if="myBotsOffline"> (cloud offline — showing local receipts)</span>
          </p>
          <div class="reg-grid">
            <button
              v-for="b in myBots"
              :key="b.bot_id"
              :data-testid="'my-bot-card-' + b.bot_id"
              class="arcade-card reg-bot-card"
              type="button"
              @click="emit('open-bot', b.bot_id)"
            >
              <div class="reg-bot-card-top">
                <RegistryAvatarThumb
                  :assistant-kind="b.assistant_kind"
                  :avatar-config="b.avatar_config"
                  :bot-id="b.bot_id"
                  :display-name="b.display_name"
                  :size="56"
                />
                <div class="reg-bot-card-meta">
                  <strong>{{ b.display_name }}</strong>
                  <span class="mono reg-bot-id">@{{ b.bot_id }}</span>
                  <span class="reg-kind-pill">{{ assistantKindLabel(b.assistant_kind) }}</span>
                </div>
              </div>
              <div class="reg-bot-card-stats">
                <span :data-testid="'my-bot-total-' + b.bot_id">
                  <strong>{{ b.total_slices }}</strong> {{ b.total_slices === 1 ? 'slice' : 'slices' }}
                </span>
                <span>{{ b.full_cakes }} {{ b.full_cakes === 1 ? 'cake' : 'cakes' }}</span>
                <span class="reg-source-tag">local {{ b.local_count }} · cloud {{ b.cloud_count }}</span>
              </div>
            </button>
          </div>
        </div>
      </section>

      <section class="arcade-card reg-gallery-head">
        <div class="reg-section-head">
          <div>
            <p class="eyebrow">
              Public Bot Gallery
            </p>
            <h2>Browse Cake-Earning Bots</h2>
          </div>
          <div class="reg-gallery-controls">
            <input
              v-model="search"
              aria-label="Filter bots"
              class="reg-search-input"
              data-testid="gallery-search-input"
              placeholder="Search bots…"
              type="search"
            >
            <button
              :class="['arcade-btn', 'btn-sm', sort === 'recent' ? 'btn-primary' : 'btn-muted']"
              type="button"
              @click="sort = 'recent'"
            >
              Recent
            </button>
            <button
              :class="['arcade-btn', 'btn-sm', sort === 'top' ? 'btn-primary' : 'btn-muted']"
              type="button"
              @click="sort = 'top'"
            >
              Top
            </button>
          </div>
        </div>

        <p
          v-if="loading"
          class="card-sub"
        >
          Loading public bots…
        </p>
        <p
          v-else-if="errorMsg"
          class="card-sub"
        >
          {{ errorMsg }}
        </p>
        <p
          v-else-if="!filteredGallery.length"
          class="card-sub"
        >
          No matching public bots yet.
        </p>
        <div
          v-else
          class="reg-grid"
          data-testid="public-gallery-grid"
        >
          <button
            v-for="b in filteredGallery"
            :key="b.bot_id"
            :data-testid="'gallery-card-' + b.bot_id"
            class="arcade-card reg-bot-card"
            type="button"
            @click="emit('open-bot', b.bot_id)"
          >
            <div class="reg-bot-card-top">
              <RegistryAvatarThumb
                :assistant-kind="b.assistant_kind"
                :avatar-config="b.avatar_config"
                :bot-id="b.bot_id"
                :display-name="b.display_name"
                :size="56"
              />
              <div class="reg-bot-card-meta">
                <strong>{{ b.display_name }}</strong>
                <span class="mono reg-bot-id">@{{ b.bot_id }}</span>
                <span class="reg-kind-pill">{{ assistantKindLabel(b.assistant_kind) }}</span>
              </div>
            </div>
            <div class="reg-bot-card-stats">
              <span><strong>{{ b.slice_count }}</strong> {{ b.slice_count === 1 ? 'slice' : 'slices' }}</span>
              <span>{{ b.full_cakes }} {{ b.full_cakes === 1 ? 'cake' : 'cakes' }}</span>
            </div>
          </button>
        </div>
      </section>
    </div>
  </main>
</template>

<style scoped>
.reg-shell {
  max-width: 60rem;
  margin: 0 auto;
}
.reg-my-bots,
.reg-gallery-head {
  margin-top: 1rem;
}
.reg-section-head {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: flex-start;
  gap: 0.75rem;
  margin-bottom: 0.75rem;
}
.reg-section-head h1,
.reg-section-head h2 {
  margin: 0.2rem 0;
}
.reg-gallery-controls {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
  align-items: center;
}
.reg-search-input {
  padding: 0.45rem 0.75rem;
  border-radius: 0.625rem;
  border: 0.125rem solid var(--border);
  background: var(--surface-alt);
  color: var(--fg);
  font-size: 0.88rem;
  min-width: 10.625rem;
}
.reg-everywhere-summary {
  margin: 0 0 0.75rem;
  font-size: 0.92rem;
}
.reg-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(15.625rem, 1fr));
  gap: 0.85rem;
}
.reg-bot-card {
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
  text-align: left;
  cursor: pointer;
  color: inherit;
  transition: transform 0.12s ease;
}
.reg-bot-card:hover {
  transform: translateY(-0.125rem);
}
.reg-bot-card-top {
  display: flex;
  align-items: center;
  gap: 0.75rem;
}
.reg-bot-card-meta {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.18rem;
  min-width: 0;
}
.reg-bot-id {
  font-size: 0.76rem;
  opacity: 0.75;
  word-break: break-all;
}
.reg-kind-pill {
  font-size: 0.7rem;
  font-weight: 700;
  padding: 0.125rem 0.4375rem;
  border-radius: 62.4375rem;
  background: rgba(255, 200, 44, 0.16);
  border: 0.0625rem solid rgba(255, 200, 44, 0.4);
}
.reg-bot-card-stats {
  display: flex;
  flex-wrap: wrap;
  gap: 0.6rem;
  font-size: 0.84rem;
  opacity: 0.92;
  padding-top: 0.4rem;
  border-top: 0.0625rem solid rgba(255, 255, 255, 0.12);
}
.reg-source-tag {
  margin-left: auto;
  font-size: 0.74rem;
  opacity: 0.75;
}
</style>
