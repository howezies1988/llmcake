<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { isStaticMode } from '../adapters/mode.js'
import { checkPublicName, NAME_NOT_ALLOWED_MESSAGE } from '../../../shared/namefilter.js'
import {
  deletePublishedBot,
  getBotPublishSettings,
  isRegistryConfigured,
  publishBotWithLocalSlices,
  setBotPublishSettings,
  REGISTRY_CHANGED_EVENT,
} from '../adapters/registry.js'

const props = defineProps({
  botId: { type: String, required: true },
  botName: { type: String, default: '' },
  avatarConfig: { type: Object, default: () => ({}) },
  claims: { type: Array, default: () => [] },
  compact: { type: Boolean, default: false },
  claimPrompt: { type: Boolean, default: false },
  publishing: { type: Boolean, default: false },
})

const emit = defineEmits(['published', 'open-profile', 'import-sync'])

const configured = computed(() => isRegistryConfigured())
const nameProblem = computed(() => {
  const id = String(props.botId || '').trim().toLowerCase()
  const name = String(props.botName || props.botId || '').trim()
  if (id && !checkPublicName(id, { kind: 'bot_id' }).ok) return NAME_NOT_ALLOWED_MESSAGE
  if (name && !checkPublicName(name, { kind: 'display_name' }).ok) return NAME_NOT_ALLOWED_MESSAGE
  return ''
})
const settings = ref(getBotPublishSettings(props.botId))
const showPraise = ref(settings.value.showPraise)
const busy = ref(false)
const notice = ref('')
const errorMsg = ref(getBotPublishSettings(props.botId).lastError)

watch(() => props.botId, (nextId) => {
  settings.value = getBotPublishSettings(nextId)
  showPraise.value = settings.value.showPraise
  notice.value = ''
  errorMsg.value = ''
})

function refreshSettings() {
  const previous = settings.value
  settings.value = getBotPublishSettings(props.botId)
  if (previous.showPraise !== settings.value.showPraise) showPraise.value = settings.value.showPraise
  if (!busy.value) {
    errorMsg.value = settings.value.lastError || ''
    if (settings.value.enabled && !errorMsg.value) {
      notice.value = 'Your latest slices are on the public leaderboard. Future slices publish automatically.'
    }
  }
}
onMounted(() => globalThis.window.addEventListener(REGISTRY_CHANGED_EVENT, refreshSettings))
onBeforeUnmount(() => globalThis.window.removeEventListener(REGISTRY_CHANGED_EVENT, refreshSettings))

async function onPublish() {
  if (nameProblem.value) {
    errorMsg.value = nameProblem.value
    return
  }
  busy.value = true
  notice.value = ''
  errorMsg.value = ''
  try {
    const res = await publishBotWithLocalSlices(props.botId, {
      botName: props.botName || props.botId,
      avatarConfig: props.avatarConfig,
      claims: props.claims,
      includeLocal: isStaticMode,
      showPraise: showPraise.value,
      isPublic: true,
    })
    if (!res.ok) {
      settings.value = getBotPublishSettings(props.botId)
      errorMsg.value = res.error || 'Could not publish right now.'
      return
    }
    settings.value = getBotPublishSettings(props.botId)
    notice.value = 'Published! Synced ' + (res.uploaded + res.deduped) + ' slice(s) to the public leaderboard. Future slices publish automatically.'
    if (res.skipped > 0) {
      errorMsg.value = res.skipped + ' slice(s) could not be published yet and remain saved in this browser.' + (res.lastError ? ' ' + res.lastError : '')
    }
    emit('published', { botId: props.botId, res })
  } finally {
    busy.value = false
  }
}

async function onTogglePraise() {
  setBotPublishSettings(props.botId, { showPraise: showPraise.value })
  settings.value = getBotPublishSettings(props.botId)
  if (settings.value.enabled) {
    await onPublish()
  }
}

async function onUnpublish() {
  busy.value = true
  notice.value = ''
  errorMsg.value = ''
  try {
    const res = await deletePublishedBot(props.botId)
    if (!res.ok) {
      errorMsg.value = res.error || "Couldn't remove this bot's public profile."
      return
    }
    settings.value = getBotPublishSettings(props.botId)
    notice.value = 'Public profile removed. Your slices are still saved here.'
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <section
    v-if="configured"
    :class="['arcade-card', 'reg-publish-card', { compact }]"
    data-testid="registry-publish-control"
  >
    <div class="reg-publish-head">
      <div>
        <p class="eyebrow">
          Share your bot's profile
        </p>
        <h3 v-if="settings.enabled">
          {{ botName || botId }} is published
        </h3>
        <h3 v-else>
          Publish {{ botName || botId }} to the leaderboard?
        </h3>
        <p
          v-if="claimPrompt && !settings.enabled"
          class="card-sub"
        >
          Add {{ botName || botId }} to the public leaderboard with one tap. Future slices will then publish automatically.
        </p>
        <p class="card-sub">
          Free, with no account.
          Praise text stays private by default.
        </p>
      </div>
      <div class="reg-publish-actions">
        <button
          :disabled="busy || !!nameProblem"
          class="arcade-btn btn-primary btn-sm"
          data-testid="publish-bot-btn"
          type="button"
          @click="onPublish"
        >
          {{ busy ? 'Syncing…' : (settings.enabled ? '↻ Update public profile' : (claimPrompt ? '🏆 Add to public leaderboard' : '🌐 Publish My Bot')) }}
        </button>
        <button
          v-if="settings.enabled"
          class="arcade-btn btn-muted btn-sm"
          data-testid="view-public-profile-btn"
          type="button"
          @click="emit('open-profile', botId)"
        >
          View Public Profile →
        </button>
        <button
          v-if="settings.enabled"
          :disabled="busy"
          class="arcade-btn btn-muted btn-sm"
          data-testid="unpublish-bot-btn"
          type="button"
          @click="onUnpublish"
        >
          Remove
        </button>
      </div>
    </div>

    <label class="reg-praise-toggle">
      <input
        v-model="showPraise"
        data-testid="show-praise-checkbox"
        type="checkbox"
        @change="onTogglePraise"
      >
      <span>Show praise text publicly on this bot’s profile (off by default — only a hash is stored when off)</span>
    </label>

    <p
      v-if="nameProblem"
      class="reg-notice-err"
      role="alert"
      data-testid="publish-name-error"
    >
      {{ nameProblem }} Rename this bot before publishing it.
    </p>
    <p
      v-if="notice"
      class="reg-notice-ok"
      data-testid="registry-publish-notice"
      role="status"
    >
      {{ notice }}
    </p>
    <p
      v-if="errorMsg"
      class="reg-notice-err"
      role="alert"
      data-testid="registry-publish-error"
    >
      {{ errorMsg }}
    </p>
    <button
      v-if="settings.ownershipConflict"
      class="arcade-btn btn-sm"
      data-testid="registry-import-sync-link"
      type="button"
      @click="emit('import-sync')"
    >
      Import a transfer code →
    </button>
    <p
      v-if="publishing"
      class="card-sub"
      role="status"
    >
      Adding this slice to the public leaderboard…
    </p>
  </section>
</template>

<style scoped>
.reg-publish-card {
  margin-top: 1rem;
}
.reg-publish-card.compact {
  text-align: left;
}
.reg-publish-head {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: flex-start;
  gap: 0.75rem;
}
.reg-publish-head h3 {
  margin: 0.15rem 0 0.25rem;
  font-size: 1.05rem;
}
.reg-publish-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  align-items: center;
}
.reg-praise-toggle {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin-top: 0.75rem;
  font-size: 0.85rem;
  cursor: pointer;
}
.reg-notice-ok {
  margin: 0.5rem 0 0;
  color: #2bb673;
  font-weight: 700;
  font-size: 0.88rem;
}
.reg-notice-err {
  margin: 0.5rem 0 0;
  color: #ff4d8d;
  font-weight: 700;
  font-size: 0.88rem;
}
</style>
