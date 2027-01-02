<script setup>
import { computed, ref, watch } from 'vue'
import { isStaticMode } from '../adapters/mode.js'
import { apiGetBot } from '../adapters/cakeApi.js'
import { getOwnerKey } from '../adapters/registry.js'
import { countValue, rankProgress } from '../domain/ranks.js'
import { canonicalAvatarId } from '../domain/avatarAliases.js'
import { avatarLabel } from '../../../registry/src/avatars.js'
import { portraitSrc } from '../assets/gear/catalog.js'
import { buildCakeLinkUrl } from '../adapters/cakeLinks.js'

const props = defineProps({
  botId: { type: String, default: 'default' },
  botName: { type: String, default: 'Primary Baker' },
  balance: { type: Object, required: true },
  claims: { type: Array, default: () => [] },
  avatarUrl: { type: String, default: '' },
  refreshKey: { type: Number, default: 0 },
})

const emit = defineEmits(['open-setup'])

const live = ref(null)
const status = ref(isStaticMode ? 'loading' : 'local')
let seq = 0

async function loadLive() {
  if (!isStaticMode) return
  const id = String(props.botId || '').trim().toLowerCase()
  const current = ++seq
  if (!id || id === 'default') {
    live.value = null
    status.value = 'missing'
    return
  }
  const res = await apiGetBot(id, { ownerKey: getOwnerKey(id) })
  if (current !== seq) return
  if (res.ok && res.data && res.data.bot_id === id) {
    live.value = res.data
    status.value = 'ready'
  } else {
    live.value = null
    status.value = res.status === 404 ? 'missing' : 'error'
  }
}

watch(() => [props.botId, props.refreshKey], () => {
  if (isStaticMode && (!live.value || live.value.bot_id !== props.botId)) {
    live.value = null
    status.value = 'loading'
  }
  loadLive()
}, { immediate: true })

const data = computed(() => {
  if (!isStaticMode) return props.balance || {}
  const b = live.value
  if (!b) return {}
  const total = countValue(b.total_earned)
  return {
    ...b,
    slices: countValue(b.balance),
    total_earned: total,
    full_cakes: Math.floor(total / 7),
  }
})

const character = computed(() => {
  const value = live.value?.avatar_config?.character
  return typeof value === 'string' && value ? canonicalAvatarId(value) : ''
})
const image = computed(() => isStaticMode ? (character.value ? portraitSrc(character.value, props.refreshKey) : '') : props.avatarUrl)
const name = computed(() => isStaticMode && live.value ? (live.value.bot_name || live.value.display_name || props.botId) : props.botName)

const botClaims = computed(() => {
  if (isStaticMode) {
    return (live.value?.recent_ledger || [])
      .filter((e) => e.event_type === 'claim')
      .map((e) => {
        const cake = e.metadata?.cake_name || e.metadata?.cake_id || 'celebration-cake'
        const known = { 'celebration-cake': 'Celebration cake', 'birthday-cake': 'Birthday cake' }
        return { cake_name: known[cake] || cake }
      })
  }
  const id = String(props.botId || 'default').toLowerCase()
  return (props.claims || []).filter((c) => {
    const cid = String((c && c.bot_id) || 'default').toLowerCase()
    return cid === id
  })
})

const favoriteCake = computed(() => {
  const counts = new Map()
  for (const c of botClaims.value) {
    if (!c.cake_name) continue
    counts.set(c.cake_name, (counts.get(c.cake_name) || 0) + 1)
  }
  let best = ''
  let bestN = 0
  for (const [name, n] of counts.entries()) {
    if (n > bestN) {
      best = name
      bestN = n
    }
  }
  return best || 'None yet'
})

const rank = computed(() => rankProgress(data.value))
const rankProgressPct = computed(() => rank.value.progress)

const sampleCakeLink = computed(() => buildCakeLinkUrl({
  bot_id: props.botId,
  bot_name: name.value,
  praise: 'Awesome work today! Thank you so much.',
}))
</script>

<template>
  <section
    aria-labelledby="bot-profile-heading"
    class="arcade-card bot-profile-card"
    data-testid="bot-profile-card"
    :data-state="status"
  >
    <div v-if="status === 'missing'" data-testid="bot-profile-empty">
      <h2 id="bot-profile-heading">No bot yet. Connect your bot</h2>
      <p class="card-sub">Create your bot to start collecting cake slices.</p>
      <button class="arcade-btn btn-primary" type="button" data-testid="no-bot-setup" @click="emit('open-setup')">
        Connect your bot
      </button>
    </div>
    <h2 v-else-if="status === 'loading'" id="bot-profile-heading">Loading bot profile…</h2>
    <div v-else-if="status === 'error'">
      <h2 id="bot-profile-heading">Bot profile unavailable</h2>
      <p class="card-sub">The LLM Cake server could not be reached.</p>
      <button class="arcade-btn btn-sm" type="button" @click="loadLive">Try again</button>
    </div>
    <template v-else>
    <div class="bot-profile-top">
      <img
        v-if="image"
        :alt="character ? name + ' — ' + avatarLabel(character) : name"
        :src="image"
        data-testid="bot-profile-avatar"
        :data-character="character || undefined"
        class="bot-profile-avatar"
        height="56"
        width="56"
      >
      <div class="bot-profile-meta">
        <p class="eyebrow">
          Bot Profile · {{ rank.title }}
        </p>
        <h2 id="bot-profile-heading">
          {{ name }}
        </h2>
      <p v-if="isStaticMode" class="card-sub" data-testid="bot-profile-character">
        Avatar: {{ character ? avatarLabel(character) : 'not chosen yet' }}
      </p>
      </div>
      <div class="bot-profile-actions">
        <button
          class="arcade-btn btn-sm btn-muted"
          type="button"
          @click="emit('open-setup')"
        >
          Connect your bot
        </button>
      </div>
    </div>

    <div class="bot-stats-grid">
      <div class="bot-stat">
        <span class="bot-stat-val">{{ countValue(data.slices ?? data.balance) }}</span>
        <span class="bot-stat-label">Slices</span>
      </div>
      <div class="bot-stat">
        <span class="bot-stat-val">{{ countValue(data.full_cakes) }}</span>
        <span class="bot-stat-label">Full Cakes</span>
      </div>
      <div class="bot-stat">
        <span class="bot-stat-val">{{ countValue(data.streak_days) }}d</span>
        <span class="bot-stat-label">Streak</span>
        <span class="bot-stat-note">Best {{ countValue(data.best_streak_days) }}d</span>
      </div>
      <div class="bot-stat">
        <span class="bot-stat-val bot-stat-cake">{{ favoriteCake }}</span>
        <span class="bot-stat-label">Favorite Cake</span>
      </div>
    </div>

    <div class="rank-bar-wrap">
      <div class="rank-bar-labels">
        <span data-testid="bot-profile-rank">{{ isStaticMode ? rank.label : 'Title: ' + rank.title }}</span>
        <span v-if="!rank.max" data-testid="bot-profile-rank-progress">
          {{ rank.earned }} / {{ rank.next }} slices to next title
        </span>
        <span v-else data-testid="bot-profile-rank-progress">Max title achieved!</span>
      </div>
      <div
        :aria-valuenow="rankProgressPct"
        aria-valuemax="100"
        aria-valuemin="0"
        class="rank-bar-track"
        role="progressbar"
      >
        <div
          :style="{ width: rankProgressPct + '%' }"
          class="rank-bar-fill"
        />
      </div>
    </div>

    <p class="bot-profile-hint">
      Quick test link for {{ name }}:
      <a
        :href="sampleCakeLink"
        class="quiet-link"
      >Open sample cake link →</a>
    </p>
    </template>
  </section>
</template>
