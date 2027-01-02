<script setup>
import { computed, ref } from 'vue'
import AppHeader from './AppHeader.vue'
import { buildSetupPrompt } from '../adapters/setupPrompt.js'
import { apiMintMcpConnector, apiRevokeMcpConnector } from '../adapters/cakeApi.js'
import { getOwnerKey, getOwnerKeysMap } from '../adapters/registry.js'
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

const mcpConnectorByBot = ref({})
const mcpConnectorBusy = ref(false)
const mcpConnectorMessage = ref('')
const copiedMcpUrl = ref(false)
const copiedBotToken = ref(false)

const connectorBotId = computed(() => {
  if (!isStaticMode) return ''
  if (activeBot.value && getOwnerKey(activeBot.value.bot_id)) return activeBot.value.bot_id
  const owned = Object.keys(getOwnerKeysMap())
  return owned.length ? owned[0] : ''
})

const connectorBotLabel = computed(() => {
  const id = connectorBotId.value
  if (!id) return ''
  const found = myBots.value.find((b) => b.bot_id === id)
  return found ? found.bot_name : id
})

const activeHasOwnerKey = computed(() => Boolean(connectorBotId.value))

const activeMcpConnector = computed(() => {
  const id = connectorBotId.value
  return id ? (mcpConnectorByBot.value[id] || null) : null
})

async function generateMcpConnector() {
  const botId = connectorBotId.value
  const ownerKey = getOwnerKey(botId)
  if (!botId || !ownerKey) return
  mcpConnectorBusy.value = true
  mcpConnectorMessage.value = ''
  try {
    const res = await apiMintMcpConnector(botId, { ownerKey })
    if (res.ok && res.data && res.data.mcp_url) {
      mcpConnectorByBot.value = { ...mcpConnectorByBot.value, [botId]: res.data }
      mcpConnectorMessage.value = 'Personal Remote MCP URL ready. Keep it private and follow the setup steps for your chat app. Your chat app may ask you to confirm purchases.'
    } else {
      mcpConnectorMessage.value = res.error || 'Could not generate Remote MCP URL.'
    }
  } finally {
    mcpConnectorBusy.value = false
  }
}

async function revokeMcpConnector() {
  const botId = connectorBotId.value
  const ownerKey = getOwnerKey(botId)
  if (!botId || !ownerKey) return
  mcpConnectorBusy.value = true
  mcpConnectorMessage.value = ''
  try {
    const res = await apiRevokeMcpConnector(botId, { ownerKey })
    if (res.ok) {
      const next = { ...mcpConnectorByBot.value }
      delete next[botId]
      mcpConnectorByBot.value = next
      mcpConnectorMessage.value = 'Personal Remote MCP connector revoked. Existing paired bot access is unchanged.'
    } else {
      mcpConnectorMessage.value = res.error || 'Could not revoke Remote MCP connector.'
    }
  } finally {
    mcpConnectorBusy.value = false
  }
}

function instructionsFor(bot) {
  return buildSetupPrompt(bot)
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
          data-testid="mcp-connector-controls"
        >
          <p class="card-sub">
            <strong>Buy from chat for {{ connectorBotLabel }}:</strong> Generate a private connector URL that lets a chat app read this bot and buy or equip items for it. It does not change an existing paired bot token.
          </p>
          <p class="card-sub">
            Generating or revoking this URL replaces or disables any existing fetch-to-buy spend link for this bot, because they share one scoped key.
          </p>
          <details class="control-extra" data-testid="mcp-connector-help">
            <summary>How to connect your chat app</summary>
            <ul class="card-sub">
              <li><strong>ChatGPT:</strong> Custom MCP with write actions requires ChatGPT Business or Enterprise/Edu, on the web. On Business, only workspace admins and owners can add one; on Enterprise/Edu, admins can also grant selected members permission. In Plugins, choose + → Add custom MCP server, enter the URL, and select No authentication. Create and install the plugin, then type @ in a chat and select it. Write actions ask for confirmation by default, depending on app permissions and context; you can remember approval for the current conversation. <a href="https://help.openai.com/en/articles/12584461-developer-mode-and-full-mcp-connectors-in-chatgpt-beta" target="_blank" rel="noopener noreferrer">Help</a></li>
              <li><strong>Claude:</strong> Available on Free (one custom connector), Pro, Max, Ultra, Team, and Enterprise. On individual plans, open Claude's connectors page, choose + Add → Add custom connector, enter the URL, and choose No sign-in. On Team and Enterprise, an owner (or an authorized Enterprise admin) must add the connector in Organization settings → Connectors; everyone using that shared connector acts as the same bot. Tool permissions can be set to Always allow, Always ask, or Blocked. <a href="https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp" target="_blank" rel="noopener noreferrer">Help</a></li>
              <li><strong>Grok:</strong> Open grok.com/connectors → New Connector → Custom and enter the URL. On Grok Business and Enterprise, a team admin must provision the connector first. <a href="https://docs.x.ai/grok/connectors" target="_blank" rel="noopener noreferrer">Help</a></li>
              <li><strong>Gemini:</strong> Requires a personal Google Account for someone aged 18 or over in the US, with History on; English only. In Gemini on the web, open Settings → Connected Apps → Custom apps and add the URL (Connected Apps may be under Personal Intelligence). Gemini requires manual confirmation for write actions. <a href="https://support.google.com/gemini/answer/17209137?hl=en" target="_blank" rel="noopener noreferrer">Help</a></li>
            </ul>
            <p class="card-sub">Do not publish a personal connector for your whole workspace: everyone who uses it can spend this bot's slices. If your plan or workspace cannot add a custom connector, the chat can give you a confirmation link to approve each purchase in LLM Cake.</p>
          </details>
          <div class="my-bot-actions">
            <button
              class="arcade-btn btn-secondary btn-sm"
              data-testid="generate-mcp-connector-btn"
              type="button"
              :disabled="mcpConnectorBusy"
              @click="generateMcpConnector"
            >
              {{ activeMcpConnector ? 'Rotate Remote MCP URL' : 'Generate Remote MCP URL' }}
            </button>
            <button
              v-if="activeMcpConnector"
              class="arcade-btn btn-primary btn-sm"
              data-testid="copy-mcp-url-btn"
              type="button"
              @click="copyText(activeMcpConnector.mcp_url, copiedMcpUrl)"
            >
              {{ copiedMcpUrl ? 'Copied MCP URL!' : 'Copy Remote MCP URL' }}
            </button>
            <button
              v-if="activeMcpConnector"
              class="arcade-btn btn-muted btn-sm"
              data-testid="revoke-mcp-connector-btn"
              type="button"
              :disabled="mcpConnectorBusy"
              @click="revokeMcpConnector"
            >
              Revoke
            </button>
          </div>
          <div
            v-if="activeMcpConnector"
            class="mcp-connector-output"
            data-testid="mcp-connector-output"
          >
            <code class="mcp-url-code">{{ activeMcpConnector.mcp_url }}</code>
            <details class="control-extra">
              <summary>Legacy ChatGPT Custom GPT Action</summary>
              <p class="card-sub">
                Custom GPTs were retired on December 11, 2026 for most accounts. Only if your account still has an editable Custom GPT: import schema <code>{{ activeMcpConnector.openapi_url }}</code> and set Authentication → API Key → Bearer to the scoped connector key below.
              </p>
              <button
                class="arcade-btn btn-secondary btn-sm"
                data-testid="copy-bot-token-btn"
                type="button"
                @click="copyText(activeMcpConnector.connector_key, copiedBotToken)"
              >
                {{ copiedBotToken ? 'Copied connector key!' : 'Copy connector key' }}
              </button>
            </details>
          </div>
          <p
            v-if="mcpConnectorMessage"
            class="card-sub"
            data-testid="mcp-connector-status"
          >
            {{ mcpConnectorMessage }}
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

        <details
          class="setup-optional bookmarklet-card"
          data-testid="bookmarklet-section"
        >
          <summary>Optional: browser button for giving cake</summary>
          <div class="card-head">
            <button
              class="arcade-btn btn-sm btn-muted"
              data-testid="copy-bookmarklet-btn"
              type="button"
              @click="copyText(bookmarkletHref, copiedBookmarklet)"
            >
              {{ copiedBookmarklet ? 'Copied!' : 'Copy bookmark button code' }}
            </button>
          </div>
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
