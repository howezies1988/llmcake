<script setup>
import { computed } from 'vue'
import { buildCakeLinkUrl } from '../adapters/cakeLinks.js'

const props = defineProps({
  botId: { type: String, default: 'default' },
  botName: { type: String, default: 'Primary Baker' },
  balance: { type: Object, required: true },
  claims: { type: Array, default: () => [] },
  avatarUrl: { type: String, default: '' },
})

const emit = defineEmits(['open-setup'])

const botClaims = computed(() => {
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

const rankProgressPct = computed(() => {
  const cur = Number(props.balance.slices) || 0
  const next = Number(props.balance.next_rank_slices) || 0
  if (!next || cur >= next) return 100
  return Math.min(100, Math.round((cur / next) * 100))
})

const sampleCakeLink = computed(() => buildCakeLinkUrl({
  bot_id: props.botId,
  bot_name: props.botName,
  praise: 'Awesome work today! Thank you so much.',
}))
</script>

<template>
  <section
    aria-labelledby="bot-profile-heading"
    class="arcade-card bot-profile-card"
    data-testid="bot-profile-card"
  >
    <div class="bot-profile-top">
      <img
        v-if="avatarUrl"
        :alt="botName"
        :src="avatarUrl"
        class="bot-profile-avatar"
        height="56"
        width="56"
      >
      <div class="bot-profile-meta">
        <p class="eyebrow">
          Bot Profile · {{ balance.baker_rank_title || 'Crumb Rookie' }}
        </p>
        <h2 id="bot-profile-heading">
          {{ botName }}
        </h2>
      </div>
      <div class="bot-profile-actions">
        <button
          class="arcade-btn btn-sm btn-muted"
          type="button"
          @click="emit('open-setup')"
        >
          Set up Cake Links
        </button>
      </div>
    </div>

    <div class="bot-stats-grid">
      <div class="bot-stat">
        <span class="bot-stat-val">{{ balance.slices || 0 }}</span>
        <span class="bot-stat-label">Slices</span>
      </div>
      <div class="bot-stat">
        <span class="bot-stat-val">{{ balance.full_cakes || 0 }}</span>
        <span class="bot-stat-label">Full Cakes</span>
      </div>
      <div class="bot-stat">
        <span class="bot-stat-val">{{ balance.streak_days || 0 }}d</span>
        <span class="bot-stat-label">Streak</span>
        <span class="bot-stat-note">Best {{ balance.best_streak_days || 0 }}d</span>
      </div>
      <div class="bot-stat">
        <span class="bot-stat-val bot-stat-cake">{{ favoriteCake }}</span>
        <span class="bot-stat-label">Favorite Cake</span>
      </div>
    </div>

    <div class="rank-bar-wrap">
      <div class="rank-bar-labels">
        <span>Rank {{ balance.baker_rank || 1 }}: {{ balance.baker_rank_title || 'Crumb Rookie' }}</span>
        <span v-if="balance.next_rank_slices > balance.slices">
          {{ balance.slices }} / {{ balance.next_rank_slices }} slices to next rank
        </span>
        <span v-else>Max Rank Achieved!</span>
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
      Quick test link for {{ botName }}:
      <a
        :href="sampleCakeLink"
        class="quiet-link"
      >Open sample cake link →</a>
    </p>
  </section>
</template>
