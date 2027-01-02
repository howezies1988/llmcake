<script setup>
import { computed, ref } from 'vue'
import AppHeader from './AppHeader.vue'
import { buildSetupPrompt } from '../adapters/setupPrompt.js'
import { apiMintSpendKey, apiRevokeSpendKey } from '../adapters/cakeApi.js'
import { getOwnerKey } from '../adapters/registry.js'
import { isStaticMode } from '../adapters/api.js'
import {
  buildCakeLinkUrl,
  buildBookmarkletCode,
  canonicalAppOriginUrl,
} from '../adapters/cakeLinks.js'
import {
  AI_KINDS,
  displayNameFor,
  generateBotId,
  kindLabel,
  loadActiveBotId,
  loadMyBots,
  saveActiveBotId,
  saveMyBots,
} from '../adapters/myBots.js'
import { checkPublicName, NAME_NOT_ALLOWED_MESSAGE } from '../../../shared/namefilter.js'

defineProps({
  embedded: { type: Boolean, default: false },
})
defineEmits(['open-bench'])

const appUrl = computed(() => canonicalAppOriginUrl())

// ---- Name your AI: unique, stable bot identities -------------------------
const myBots = ref(loadMyBots())
const activeBotId = ref(loadActiveBotId())
const pickedKind = ref('chatgpt')
const nickname = ref('')
const renamingId = ref('')
const renameValue = ref('')
const createNameError = ref('')
const renameError = ref('')

function nameProblem(botName, botId = '') {
  const name = String(botName || '').trim()
  if (name && !checkPublicName(name, { kind: 'display_name' }).ok) return NAME_NOT_ALLOWED_MESSAGE
  if (botId && !checkPublicName(botId, { kind: 'bot_id' }).ok) return NAME_NOT_ALLOWED_MESSAGE
  return ''
}

const nicknameProblem = computed(() => {
  const nick = String(nickname.value || '').trim()
  if (!nick) return ''
  return nameProblem(previewName.value)
})
const renameProblem = computed(() => {
  if (!renamingId.value) return ''
  const bot = myBots.value.find((b) => b.bot_id === renamingId.value)
  if (!bot) return ''
  const nick = String(renameValue.value || '').trim()
  if (!nick) return ''
  return nameProblem(displayNameFor(bot.kind, nick))
})

const activeBot = computed(() => myBots.value.find((b) => b.bot_id === activeBotId.value) || null)
const previewName = computed(() => displayNameFor(pickedKind.value, nickname.value))

function persistBots() {
  saveMyBots(myBots.value)
  saveActiveBotId(activeBot.value ? activeBot.value.bot_id : '')
}

function applyBotEverywhere(bot) {
  if (!bot) return
  bookmarkletBotId.value = bot.bot_id
  bookmarkletBotName.value = bot.bot_name
  sampleBotId.value = bot.bot_id
  sampleBotName.value = bot.bot_name
}

function selectMyBot(bot) {
  activeBotId.value = bot.bot_id
  persistBots()
  applyBotEverywhere(bot)
}

function addMyBot() {
  if (nicknameProblem.value) {
    createNameError.value = nicknameProblem.value
    return
  }
  createNameError.value = ''
  const bot = {
    bot_id: generateBotId(pickedKind.value, myBots.value),
    bot_name: displayNameFor(pickedKind.value, nickname.value),
    kind: pickedKind.value,
    nickname: String(nickname.value || '').trim(),
    created: Date.now(),
  }
  myBots.value = [...myBots.value, bot]
  selectMyBot(bot)
  nickname.value = ''
}

function startRename(bot) {
  renameError.value = ''
  renamingId.value = bot.bot_id
  renameValue.value = bot.nickname || bot.bot_name
}

function saveRename(bot) {
  const nick = String(renameValue.value || '').trim()
  if (renameProblem.value) {
    renameError.value = renameProblem.value
    return
  }
  renameError.value = ''
  myBots.value = myBots.value.map((b) => (
    b.bot_id === bot.bot_id ? { ...b, nickname: nick, bot_name: displayNameFor(b.kind, nick), auto_named: false } : b
  ))
  renamingId.value = ''
  persistBots()
  if (activeBot.value) applyBotEverywhere(activeBot.value)
}

function regenerateMyBot(bot) {
  const nextId = generateBotId(bot.kind, myBots.value)
  const wasActive = activeBotId.value === bot.bot_id
  myBots.value = myBots.value.map((b) => (b.bot_id === bot.bot_id ? { ...b, bot_id: nextId } : b))
  if (wasActive) activeBotId.value = nextId
  persistBots()
  if (wasActive && activeBot.value) applyBotEverywhere(activeBot.value)
}

function removeMyBot(bot) {
  myBots.value = myBots.value.filter((b) => b.bot_id !== bot.bot_id)
  if (activeBotId.value === bot.bot_id) {
    activeBotId.value = myBots.value.length ? myBots.value[0].bot_id : ''
  }
  persistBots()
  if (activeBot.value) applyBotEverywhere(activeBot.value)
}

const spendUrlByBot = ref({})
const spendKeyBusy = ref(false)
const spendKeyMessage = ref('')

const activeHasOwnerKey = computed(() => {
  if (!isStaticMode || !activeBot.value) return false
  return Boolean(getOwnerKey(activeBot.value.bot_id))
})

const activeSpendUrl = computed(() => {
  if (!activeBot.value) return ''
  return spendUrlByBot.value[activeBot.value.bot_id] || ''
})

async function enableInstantBuying() {
  if (!activeBot.value) return
  const botId = activeBot.value.bot_id
  const ownerKey = getOwnerKey(botId)
  if (!ownerKey) return
  spendKeyBusy.value = true
  spendKeyMessage.value = ''
  try {
    const res = await apiMintSpendKey(botId, { ownerKey })
    if (res.ok && res.data && res.data.spend_url_template) {
      spendUrlByBot.value = { ...spendUrlByBot.value, [botId]: res.data.spend_url_template }
      spendKeyMessage.value = 'Instant-buy URL added to the setup prompt below. Copy it into your chat once (keep it private).'
    } else {
      spendKeyMessage.value = res.error || 'Could not enable instant chat buying.'
    }
  } finally {
    spendKeyBusy.value = false
  }
}

async function revokeInstantBuying() {
  if (!activeBot.value) return
  const botId = activeBot.value.bot_id
  const ownerKey = getOwnerKey(botId)
  if (!ownerKey) return
  spendKeyBusy.value = true
  spendKeyMessage.value = ''
  try {
    const res = await apiRevokeSpendKey(botId, { ownerKey })
    if (res.ok) {
      const next = { ...spendUrlByBot.value }
      delete next[botId]
      spendUrlByBot.value = next
      spendKeyMessage.value = 'Instant-buy key revoked.'
    } else {
      spendKeyMessage.value = res.error || 'Could not revoke instant-buy key.'
    }
  } finally {
    spendKeyBusy.value = false
  }
}

function instructionsFor(bot) {
  const tpl = bot ? (spendUrlByBot.value[bot.bot_id] || '') : ''
  return buildSetupPrompt(bot, { spendUrlTemplate: tpl })
}

const customInstructions = computed(() => instructionsFor(activeBot.value))

const copiedSnippet = ref(false)
const copiedExample = ref(false)
const copiedBookmarklet = ref(false)

const sampleBotId = ref('llmcake')
const sampleBotName = ref('llmcake')
const samplePraise = ref('I love your avatar!')

const presetBots = [
  { id: 'chatgpt', name: 'ChatGPT' },
  { id: 'claude', name: 'Claude' },
  { id: 'gemini', name: 'Gemini' },
  { id: 'grok', name: 'Grok' },
  { id: 'copilot', name: 'Copilot' },
  { id: 'llmcake', name: 'llmcake' },
]

const bookmarkletBotId = ref('chatgpt')
const bookmarkletBotName = ref('ChatGPT')

function selectPresetBot(preset) {
  bookmarkletBotId.value = preset.id
  bookmarkletBotName.value = preset.name
}

const bookmarkletHref = computed(() => buildBookmarkletCode({
  botId: bookmarkletBotId.value || 'my-ai',
  botName: bookmarkletBotName.value || bookmarkletBotId.value || 'My AI',
  baseUrl: appUrl.value,
}))

const generatedLink = computed(() =>
  buildCakeLinkUrl(
    {
      bot_id: sampleBotId.value || 'my-bot',
      bot_name: sampleBotName.value || sampleBotId.value || 'My Bot',
      praise: samplePraise.value || 'Thanks so much for your help!',
      ts: Date.now(),
    },
    appUrl.value,
  ),
)

async function copyText(text, flagRef) {
  try {
    if (globalThis.navigator && globalThis.navigator.clipboard) {
      await globalThis.navigator.clipboard.writeText(text)
    }
    flagRef.value = true
    globalThis.setTimeout(() => {
      flagRef.value = false
    }, 2000)
  } catch {
    flagRef.value = false
  }
}

if (activeBot.value) applyBotEverywhere(activeBot.value)
</script>

<template>
  <main
    class="onboarding-page"
    data-testid="cake-link-onboarding"
  >
    <div class="cake-link-shell setup-shell">
      <AppHeader
        v-if="!embedded"
      />

      <section class="arcade-card setup-step">
        <p class="eyebrow">
          Connect your bot
        </p>
        <h1>Set up in three steps</h1>
        <p class="card-sub" data-testid="setup-storage-note">
          Free, with no account.
        </p>
      </section>

      <section
        class="arcade-card name-ai-card setup-step"
        data-testid="name-ai-section"
      >
        <p class="eyebrow">
          Step 1
        </p>
        <h2>Name your bot</h2>

        <div
          class="preset-bot-row"
          role="group"
          aria-label="Which AI do you use?"
        >
          <button
            v-for="k in AI_KINDS"
            :key="k.kind"
            :class="['preset-bot-chip', { active: pickedKind === k.kind }]"
            :aria-pressed="pickedKind === k.kind"
            :data-testid="'ai-kind-' + k.kind"
            type="button"
            @click="pickedKind = k.kind"
          >
            {{ k.label }}
          </button>
        </div>

        <div class="builder-grid name-ai-row">
          <label>
            <span>Name</span>
            <input
              v-model="nickname"
              class="builder-input"
              data-testid="ai-nickname"
              maxlength="40"
              placeholder="Optional nickname"
              type="text"
              @keydown.enter.prevent="addMyBot"
            >
            <span
              v-if="nicknameProblem || createNameError"
              class="name-filter-error"
              data-testid="ai-nickname-error"
              role="alert"
            >{{ nicknameProblem || createNameError }}</span>
          </label>
          <div class="name-ai-preview">
            <span>Will be called</span>
            <strong data-testid="ai-name-preview">{{ previewName }}</strong>
          </div>
        </div>
        <button
          class="arcade-btn btn-primary"
          data-testid="create-bot-btn"
          type="button"
          :disabled="!!nicknameProblem"
          @click="addMyBot"
        >
          Create {{ kindLabel(pickedKind) }} bot
        </button>

        <div
          v-if="myBots.length"
          class="my-bots"
          data-testid="my-bots"
        >
          <ul class="my-bots-list">
            <li
              v-for="bot in myBots"
              :key="bot.bot_id"
              :class="['my-bot-row', { active: activeBot && activeBot.bot_id === bot.bot_id }]"
              data-testid="my-bot-row"
            >
              <button
                class="my-bot-pick"
                type="button"
                :aria-pressed="!!(activeBot && activeBot.bot_id === bot.bot_id)"
                @click="selectMyBot(bot)"
              >
                <span class="my-bot-name">{{ bot.bot_name }}</span>
                <code
                  class="my-bot-id"
                  data-testid="my-bot-id"
                >{{ bot.bot_id }}</code>
                <span
                  v-if="activeBot && activeBot.bot_id === bot.bot_id"
                  class="my-bot-active"
                  data-testid="active-bot-label"
                  title="In use"
                >●</span>
              </button>
              <div
                v-if="renamingId === bot.bot_id"
                class="my-bot-rename"
              >
                <input
                  v-model="renameValue"
                  class="builder-input"
                  data-testid="rename-input"
                  maxlength="40"
                  type="text"
                  @keydown.enter.prevent="saveRename(bot)"
                >
                <span
                  v-if="renameProblem || renameError"
                  class="name-filter-error"
                  data-testid="rename-error"
                  role="alert"
                >{{ renameProblem || renameError }}</span>
                <button
                  class="arcade-btn btn-sm btn-primary"
                  data-testid="rename-save-btn"
                  type="button"
                  :disabled="!!renameProblem"
                  @click="saveRename(bot)"
                >
                  Save
                </button>
              </div>
              <div class="my-bot-actions">
                <button
                  class="arcade-btn btn-sm btn-muted"
                  data-testid="rename-bot-btn"
                  type="button"
                  @click="startRename(bot)"
                >
                  Rename
                </button>
                <button
                  class="arcade-btn btn-sm btn-muted"
                  data-testid="regenerate-bot-btn"
                  type="button"
                  title="Give this bot a new unique ID"
                  @click="regenerateMyBot(bot)"
                >
                  New ID
                </button>
                <button
                  class="arcade-btn btn-sm btn-muted"
                  data-testid="remove-bot-btn"
                  type="button"
                  @click="removeMyBot(bot)"
                >
                  Remove
                </button>
              </div>
            </li>
          </ul>
        </div>
      </section>

      <section class="arcade-card setup-step">
        <div class="card-head">
          <div>
            <p class="eyebrow">
              Step 2
            </p>
            <h2>Copy instructions</h2>
          </div>
          <button
            class="arcade-btn btn-primary btn-sm"
            data-testid="copy-instructions-btn"
            type="button"
            @click="copyText(customInstructions, copiedSnippet)"
          >
            {{ copiedSnippet ? 'Copied!' : 'Copy' }}
          </button>
        </div>
        <div
          v-if="activeHasOwnerKey"
          class="instant-buy-row"
          data-testid="instant-buy-controls"
        >
          <p class="card-sub">
            Using a fetch-only chat (no MCP)? Enable a scoped instant-buy URL for {{ activeBot.bot_name }} so it can buy affordable store items with zero human taps.
          </p>
          <div class="my-bot-actions">
            <button
              class="arcade-btn btn-secondary btn-sm"
              data-testid="enable-instant-buy-btn"
              type="button"
              :disabled="spendKeyBusy"
              @click="enableInstantBuying"
            >
              {{ activeSpendUrl ? 'Rotate instant-buy key' : 'Enable instant chat buying' }}
            </button>
            <button
              v-if="activeSpendUrl"
              class="arcade-btn btn-muted btn-sm"
              data-testid="revoke-instant-buy-btn"
              type="button"
              :disabled="spendKeyBusy"
              @click="revokeInstantBuying"
            >
              Revoke key
            </button>
          </div>
          <p
            v-if="spendKeyMessage"
            class="card-sub"
            data-testid="instant-buy-status"
          >
            {{ spendKeyMessage }}
          </p>
        </div>
        <details class="setup-optional">
          <summary>See instructions</summary>
          <pre
            class="snippet-box mono"
            data-testid="instructions-snippet"
          >{{ customInstructions }}</pre>
        </details>
      </section>

      <section class="arcade-card setup-step">
        <p class="eyebrow">
          Step 3
        </p>
        <h2>Paste into your AI’s custom instructions</h2>
        <button
          class="arcade-btn btn-sm btn-muted"
          data-testid="copy-bookmarklet-btn"
          type="button"
          @click="copyText(bookmarkletHref, copiedBookmarklet)"
        >
          {{ copiedBookmarklet ? 'Copied JS!' : 'Copy Bookmarklet URL' }}
        </button>

        <details
          class="setup-optional bookmarklet-card"
          data-testid="bookmarklet-section"
        >
          <summary>Optional: browser button for giving cake</summary>
          <div class="preset-bot-row">
            <button
              v-for="preset in presetBots"
              :key="preset.id"
              :class="['preset-bot-chip', { active: bookmarkletBotId === preset.id }]"
              type="button"
              @click="selectPresetBot(preset)"
            >
              {{ preset.name }}
            </button>
          </div>
          <div class="builder-grid">
            <label>
              <span>Bot identifier</span>
              <input
                v-model="bookmarkletBotId"
                class="builder-input mono"
                data-testid="bookmarklet-bot-id"
                placeholder="chatgpt"
                type="text"
              >
            </label>
            <label>
              <span>Bot name</span>
              <input
                v-model="bookmarkletBotName"
                class="builder-input"
                data-testid="bookmarklet-bot-name"
                placeholder="ChatGPT"
                type="text"
              >
            </label>
          </div>
          <div class="bookmarklet-drag-row">
            <a
              :href="bookmarkletHref"
              class="arcade-btn btn-primary bookmarklet-pill"
              data-testid="bookmarklet-drag-link"
              title="Drag this button to your bookmarks bar"
              @click.prevent
            >
              🍰 Give Cake to {{ bookmarkletBotName || bookmarkletBotId || 'AI' }}
            </a>
          </div>
        </details>

        <details class="setup-optional">
          <summary>Optional: sample cake link</summary>
          <div class="card-head">
            <div class="builder-actions">
              <button
                class="arcade-btn btn-sm btn-primary"
                data-testid="copy-cake-link-btn"
                type="button"
                @click="copyText(generatedLink, copiedExample)"
              >
                {{ copiedExample ? 'Copied Link!' : 'Copy Cake Link' }}
              </button>
              <a
                :href="generatedLink"
                class="arcade-btn btn-sm btn-muted"
                data-testid="open-sample-link"
              >
                Try a sample link →
              </a>
            </div>
          </div>
          <div class="builder-grid">
            <label>
              <span>Bot identifier</span>
              <input
                v-model="sampleBotId"
                class="builder-input mono"
                type="text"
              >
            </label>
            <label>
              <span>Bot name</span>
              <input
                v-model="sampleBotName"
                class="builder-input"
                type="text"
              >
            </label>
          </div>
          <label class="builder-full">
            <span>Praise</span>
            <input
              v-model="samplePraise"
              class="builder-input"
              type="text"
            >
          </label>
          <input
            :value="generatedLink"
            class="backup-input mono"
            data-testid="generated-cake-link"
            readonly
            type="text"
          >
        </details>
      </section>
    </div>
  </main>
</template>
