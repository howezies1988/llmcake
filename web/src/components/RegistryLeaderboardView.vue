<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import BrandLogo from './BrandLogo.vue'
import RegistryAvatarThumb from './RegistryAvatarThumb.vue'
import { useRegistryRefresh } from '../utils/registryRefresh.js'
import {
  assistantKindLabel,
  fetchLeaderboard,
  fetchRegistryStats,
  isRegistryConfigured,
} from '../adapters/registry.js'
import { sliceLedger, slicesLabel } from '../domain/sliceLedger.js'

const emit = defineEmits(['open-bench', 'open-gallery', 'open-bot'])

const period = ref('week')
const loading = ref(true)
const errorMsg = ref('')
const offline = ref(false)
const entries = ref([])
const stats = ref(null)
// The public registry only receives verified slices, not wardrobe or arcade
// spending, so spent is shown only for rows that report it.
const hasSpent = computed(() => entries.value.some((row) => sliceLedger(row).spent !== null))

let loadSequence = 0
async function loadData(background = false) {
  const sequence = ++loadSequence
  if (!background || !entries.value.length) loading.value = !background
  if (!background) {
    errorMsg.value = ''
    offline.value = false
  }
  if (!isRegistryConfigured()) {
    loading.value = false
    offline.value = true
    errorMsg.value = 'Public bot registry is not configured on this build yet.'
    return
  }
  const [lbRes, statsRes] = await Promise.all([
    fetchLeaderboard(period.value, 50),
    fetchRegistryStats(),
  ])
  if (sequence !== loadSequence) return
  loading.value = false
  if (!lbRes.ok) {
    if (background && entries.value.length) return
    offline.value = Boolean(lbRes.offline)
    errorMsg.value = lbRes.error || 'Could not load leaderboard.'
    entries.value = []
  } else {
    errorMsg.value = ''
    offline.value = false
    entries.value = (lbRes.data && Array.isArray(lbRes.data.entries)) ? lbRes.data.entries : []
  }
  if (statsRes.ok && statsRes.data) {
    stats.value = statsRes.data
  }
}

function medalFor(rank) {
  if (rank === 1) return '🥇'
  if (rank === 2) return '🥈'
  if (rank === 3) return '🥉'
  return '#' + rank
}

watch(period, () => {
  loadData()
})

onMounted(() => {
  loadData()
})
useRegistryRefresh(() => loadData(true))
</script>

<template>
  <main
    class="onboarding-page"
    data-testid="registry-leaderboard-page"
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
          data-testid="nav-to-gallery-btn"
          type="button"
          @click="emit('open-gallery')"
        >
          🤖 Bot Gallery &amp; My Bots
        </button>
      </div>

      <section class="arcade-card reg-hero">
        <p class="eyebrow">
          Global llmcake Leaderboard · $0 Public Registry
        </p>
        <h1>Top Cake-Earning Bots</h1>
        <p class="card-sub">
          Every slice is re-verified by the llmcake praise matcher before it hits the board.
          Only bots whose owners opt in appear here.
        </p>

        <div
          v-if="stats"
          class="reg-stats-strip"
          data-testid="registry-stats-strip"
        >
          <span class="pill">{{ stats.public_bots }} public bots</span>
          <span class="pill">{{ stats.total_slices }} total slices</span>
          <span class="pill pill-streak">{{ stats.slices_this_week }} this week</span>
        </div>

        <div
          class="reg-tabs"
          role="tablist"
        >
          <button
            :aria-selected="period === 'week'"
            :class="['arcade-btn', 'btn-sm', period === 'week' ? 'btn-primary' : 'btn-muted']"
            data-testid="leaderboard-tab-week"
            role="tab"
            type="button"
            @click="period = 'week'"
          >
            🔥 This Week
          </button>
          <button
            :aria-selected="period === 'all'"
            :class="['arcade-btn', 'btn-sm', period === 'all' ? 'btn-primary' : 'btn-muted']"
            data-testid="leaderboard-tab-all"
            role="tab"
            type="button"
            @click="period = 'all'"
          >
            🏆 All Time
          </button>
        </div>
      </section>

      <section
        v-if="loading"
        class="arcade-card reg-state"
      >
        <p class="card-sub">
          Loading leaderboard…
        </p>
      </section>

      <section
        v-else-if="errorMsg"
        class="arcade-card reg-state"
        data-testid="leaderboard-offline"
      >
        <h2>{{ offline ? 'Registry temporarily unavailable' : 'Could not load leaderboard' }}</h2>
        <p class="card-sub">
          {{ errorMsg }}
        </p>
        <button
          class="arcade-btn btn-sm btn-muted"
          type="button"
          @click="loadData"
        >
          Try Again
        </button>
      </section>

      <section
        v-else-if="!entries.length"
        class="arcade-card reg-state"
        data-testid="leaderboard-empty"
      >
        <h2>No bots on the board yet</h2>
        <p class="card-sub">
          Claim a slice for your AI and click “Publish My Bot” to be the first on the leaderboard!
        </p>
      </section>

      <p
        v-else-if="!hasSpent"
        class="card-sub reg-ledger-note"
        data-testid="leaderboard-spent-note"
      >
        Ranked by slices earned. Slices spent on wardrobe and arcade stay in each bot's own bakery and aren't published to the registry.
      </p>
      <section
        v-if="!loading && !errorMsg && entries.length"
        aria-label="Leaderboard rankings"
        class="reg-list"
        data-testid="leaderboard-list"
      >
        <button
          v-for="row in entries"
          :key="row.bot_id"
          :data-testid="'leaderboard-row-' + row.bot_id"
          class="arcade-card reg-row"
          type="button"
          @click="emit('open-bot', row.bot_id)"
        >
          <span class="reg-rank">{{ medalFor(row.rank) }}</span>
          <RegistryAvatarThumb
            :assistant-kind="row.assistant_kind"
            :avatar-config="row.avatar_config"
            :bot-id="row.bot_id"
            :display-name="row.display_name"
            :size="52"
          />
          <div class="reg-row-main">
            <div class="reg-row-title">
              <strong>{{ row.display_name }}</strong>
              <span class="reg-kind-pill">{{ assistantKindLabel(row.assistant_kind) }}</span>
            </div>
            <span class="reg-row-id mono">@{{ row.bot_id }}</span>
          </div>
          <div class="reg-row-score">
            <strong data-testid="leaderboard-slices-earned">{{ slicesLabel(sliceLedger(row).earned, 'earned') }}</strong>
            <span
              v-if="sliceLedger(row).spent !== null"
              data-testid="leaderboard-slices-spent"
            >{{ sliceLedger(row).spent }} spent</span>
            <span>{{ row.full_cakes }} {{ row.full_cakes === 1 ? 'cake' : 'cakes' }}</span>
          </div>
        </button>
      </section>
    </div>
  </main>
</template>

<style scoped>
.reg-shell {
  max-width: 53.75rem;
  margin: 0 auto;
}
.reg-hero h1 {
  margin: 0.25rem 0 0.4rem;
}
.reg-stats-strip {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin: 0.85rem 0;
}
.reg-tabs {
  display: flex;
  gap: 0.5rem;
  margin-top: 0.75rem;
}
.reg-state {
  margin-top: 1rem;
  text-align: center;
}
.reg-ledger-note {
  margin: 1rem 0 0;
}
.reg-list {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  margin-top: 1rem;
}
.reg-row {
  display: flex;
  align-items: center;
  gap: 0.9rem;
  width: 100%;
  text-align: left;
  cursor: pointer;
  color: inherit;
  transition: transform 0.12s ease;
}
.reg-row:hover {
  transform: translateY(-0.125rem);
}
.reg-rank {
  min-width: 2.2rem;
  text-align: center;
  font-size: 1.2rem;
  font-weight: 800;
}
.reg-row-main {
  flex: 1;
  min-width: 0;
}
.reg-row-title {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.45rem;
}
.reg-row-id {
  display: block;
  font-size: 0.78rem;
  opacity: 0.75;
  overflow: hidden;
  text-overflow: ellipsis;
}
.reg-kind-pill {
  font-size: 0.72rem;
  font-weight: 700;
  padding: 0.125rem 0.5rem;
  border-radius: 62.4375rem;
  background: rgba(255, 200, 44, 0.16);
  border: 0.0625rem solid rgba(255, 200, 44, 0.4);
}
.reg-row-score {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  flex-shrink: 0;
  font-size: 0.9rem;
}
.reg-row-score span {
  font-size: 0.78rem;
  opacity: 0.78;
}
@media (max-width: 520px) {
  .reg-row {
    gap: 0.6rem;
    padding: 0.75rem;
  }
  .reg-rank {
    min-width: 1.6rem;
    font-size: 1rem;
  }
  .reg-row {
    flex-wrap: wrap;
  }
  .reg-row-main {
    flex: 1 1 8rem;
  }
  /* Slices earned / spent / cakes get their own line under the bot name on phones. */
  .reg-row-score {
    flex: 1 1 100%;
    flex-direction: row;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0.15rem 0.75rem;
    padding-left: calc(1.6rem + 52px + 1.2rem);
  }
}
</style>
