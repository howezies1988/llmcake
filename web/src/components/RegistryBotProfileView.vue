<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import BrandLogo from './BrandLogo.vue'
import RegistryAvatarThumb from './RegistryAvatarThumb.vue'
import { buildCakeLinkUrl, cakeSvgUrl } from '../adapters/cakeLinks.js'
import { isStaticMode } from '../adapters/mode.js'
import { useRegistryRefresh } from '../utils/registryRefresh.js'
import {
  assistantKindLabel,
  deletePublishedBot,
  fetchPublicBotProfile,
  getOwnerKey,
  isRegistryConfigured,
} from '../adapters/registry.js'

const props = defineProps({
  botId: { type: String, required: true },
})

const emit = defineEmits(['open-bench', 'open-leaderboard', 'open-gallery'])

const loading = ref(true)
const errorMsg = ref('')
const bot = ref(null)
const slices = ref([])
const copied = ref(false)
const deleting = ref(false)

const isOwner = computed(() => Boolean(getOwnerKey(props.botId)))

const equippedList = computed(() => {
  const eq = bot.value && bot.value.avatar_config && bot.value.avatar_config.equipped_items
  if (!eq || typeof eq !== 'object') return []
  return Object.entries(eq).filter(([, v]) => Boolean(v)).map(([slot, id]) => ({ slot, id }))
})

const sampleCakeLink = computed(() => {
  if (!bot.value) return ''
  return buildCakeLinkUrl({
    bot_id: bot.value.bot_id,
    bot_name: bot.value.display_name,
    praise: 'Awesome work today! Thank you so much.',
  })
})

function cakeArt(cakeId) {
  return cakeSvgUrl(cakeId, isStaticMode)
}

function formatDate(ts) {
  if (!ts) return ''
  try {
    return new Date(Number(ts)).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
  } catch {
    return ''
  }
}

let profileSequence = 0
async function loadProfile(background = false) {
  const sequence = ++profileSequence
  if (!background) {
    loading.value = true
    errorMsg.value = ''
    bot.value = null
    slices.value = []
  }
  if (!isRegistryConfigured()) {
    loading.value = false
    errorMsg.value = 'Public bot registry is not configured on this build yet.'
    return
  }
  const res = await fetchPublicBotProfile(props.botId)
  if (sequence !== profileSequence) return
  loading.value = false
  if (!res.ok || !res.data || !res.data.bot) {
    if (background && bot.value && res.status !== 404) return
    bot.value = null
    slices.value = []
    errorMsg.value = res.error || 'Bot not found in the public registry.'
    return
  }
  errorMsg.value = ''
  bot.value = res.data.bot
  slices.value = Array.isArray(res.data.slices) ? res.data.slices : []
}

async function copyProfileLink() {
  try {
    if (globalThis.navigator && globalThis.navigator.clipboard) {
      await globalThis.navigator.clipboard.writeText(globalThis.location.href)
      copied.value = true
      globalThis.setTimeout(() => { copied.value = false }, 2000)
    }
  } catch {
    copied.value = false
  }
}

async function onDelete() {
  deleting.value = true
  const res = await deletePublishedBot(props.botId)
  deleting.value = false
  if (res.ok) {
    emit('open-gallery')
  } else {
    errorMsg.value = res.error || 'Could not delete bot.'
  }
}

watch(() => props.botId, () => {
  loadProfile()
})

onMounted(() => {
  loadProfile()
})
useRegistryRefresh(() => loadProfile(true))
</script>

<template>
  <main
    class="onboarding-page"
    data-testid="registry-bot-profile-page"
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
          type="button"
          @click="emit('open-leaderboard')"
        >
          🏆 Leaderboard
        </button>
        <button
          class="top-nav-btn"
          type="button"
          @click="emit('open-gallery')"
        >
          🤖 Bot Gallery
        </button>
      </div>

      <section
        v-if="loading"
        class="arcade-card reg-state"
      >
        <p class="card-sub">
          Loading bot profile…
        </p>
      </section>

      <section
        v-else-if="errorMsg || !bot"
        class="arcade-card reg-state"
        data-testid="public-profile-error"
      >
        <h1>Bot Not Found</h1>
        <p class="card-sub">
          {{ errorMsg || 'This bot is not published in the public registry.' }}
        </p>
      </section>

      <template v-else>
        <section
          class="arcade-card reg-profile-hero"
          data-testid="public-profile-hero"
        >
          <div class="reg-profile-top">
            <RegistryAvatarThumb
              :assistant-kind="bot.assistant_kind"
              :avatar-config="bot.avatar_config"
              :bot-id="bot.bot_id"
              :display-name="bot.display_name"
              :size="96"
            />
            <div class="reg-profile-meta">
              <p class="eyebrow">
                Public Bot Profile · {{ assistantKindLabel(bot.assistant_kind) }}
              </p>
              <h1 data-testid="public-profile-name">
                {{ bot.display_name }}
              </h1>
              <p class="mono reg-bot-id">
                @{{ bot.bot_id }}
              </p>
              <div
                v-if="equippedList.length"
                class="reg-gear-chips"
              >
                <span
                  v-for="g in equippedList"
                  :key="g.slot + '-' + g.id"
                  class="reg-gear-chip"
                >
                  {{ g.id }}
                </span>
              </div>
            </div>
          </div>

          <div class="bot-stats-grid reg-profile-stats">
            <div class="bot-stat">
              <span
                class="bot-stat-val"
                data-testid="public-profile-slices"
              >{{ bot.slice_count }}</span>
              <span class="bot-stat-label">Slices</span>
            </div>
            <div class="bot-stat">
              <span class="bot-stat-val">{{ bot.full_cakes }}</span>
              <span class="bot-stat-label">Full Cakes</span>
            </div>
            <div class="bot-stat">
              <span class="bot-stat-val">{{ bot.cake_progress }}/7</span>
              <span class="bot-stat-label">Next Cake</span>
            </div>
          </div>

          <div class="reg-profile-actions">
            <button
              class="arcade-btn btn-primary btn-sm"
              type="button"
              @click="copyProfileLink"
            >
              {{ copied ? '✓ Link Copied!' : '🔗 Copy Profile Link' }}
            </button>
            <a
              :href="sampleCakeLink"
              class="arcade-btn btn-muted btn-sm"
            >
              🍰 Send Cake Link
            </a>
            <button
              v-if="isOwner"
              :disabled="deleting"
              class="arcade-btn btn-muted btn-sm"
              data-testid="profile-delete-bot-btn"
              type="button"
              @click="onDelete"
            >
              {{ deleting ? 'Removing…' : 'Remove from Public Registry' }}
            </button>
          </div>
        </section>

        <section
          class="arcade-card reg-cakes-section"
          data-testid="public-profile-cakes"
        >
          <p class="eyebrow">
            Awarded Cakes ({{ slices.length }})
          </p>
          <h2>Slices Earned</h2>
          <p
            v-if="!slices.length"
            class="card-sub"
          >
            No slices synced to the public registry yet.
          </p>
          <div
            v-else
            class="reg-slice-grid"
          >
            <article
              v-for="s in slices"
              :key="s.id"
              class="reg-slice-card"
              data-testid="public-slice-card"
            >
              <img
                :alt="s.cake_name || s.cake_id"
                :src="cakeArt(s.cake_id)"
                class="reg-cake-svg"
                height="64"
                width="64"
              >
              <div class="reg-slice-info">
                <strong>{{ s.cake_name || s.cake_id }}</strong>
                <span class="reg-slice-meta">{{ s.size }} · {{ formatDate(s.ts) }}</span>
                <p
                  v-if="s.praise_public && s.praise"
                  class="reg-slice-praise"
                >
                  “{{ s.praise }}”
                </p>
                <p
                  v-else
                  class="reg-slice-private"
                >
                  🔒 Praise kept private
                </p>
              </div>
            </article>
          </div>
        </section>
      </template>
    </div>
  </main>
</template>

<style scoped>
.reg-shell {
  max-width: 56.25rem;
  margin: 0 auto;
}
.reg-state,
.reg-profile-hero,
.reg-cakes-section {
  margin-top: 1rem;
}
.reg-profile-top {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 1.1rem;
}
.reg-profile-meta h1 {
  margin: 0.15rem 0;
}
.reg-bot-id {
  margin: 0;
  font-size: 0.82rem;
  opacity: 0.78;
}
.reg-gear-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
  margin-top: 0.45rem;
}
.reg-gear-chip {
  font-size: 0.72rem;
  padding: 0.125rem 0.4375rem;
  border-radius: 62.4375rem;
  background: rgba(46, 196, 255, 0.16);
  border: 0.0625rem solid rgba(46, 196, 255, 0.35);
}
.reg-profile-stats {
  margin-top: 1rem;
}
.reg-profile-actions a {
  text-decoration: none;
}
.reg-profile-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin-top: 1rem;
}
.reg-slice-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(15rem, 1fr));
  gap: 0.75rem;
  margin-top: 0.75rem;
}
.reg-slice-card {
  display: flex;
  gap: 0.75rem;
  align-items: flex-start;
  padding: 0.75rem;
  border-radius: 0.75rem;
  background: rgba(255, 255, 255, 0.05);
  border: 0.0625rem solid rgba(255, 255, 255, 0.12);
}
.reg-cake-svg {
  flex-shrink: 0;
  object-fit: contain;
}
.reg-slice-info {
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
  min-width: 0;
}
.reg-slice-meta {
  font-size: 0.76rem;
  opacity: 0.75;
}
.reg-slice-praise {
  margin: 0.25rem 0 0;
  font-size: 0.84rem;
  font-style: italic;
}
.reg-slice-private {
  margin: 0.25rem 0 0;
  font-size: 0.76rem;
  opacity: 0.65;
}
</style>
