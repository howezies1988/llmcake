<script setup>
import { computed, ref } from 'vue'
import BrandLogo from './BrandLogo.vue'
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

const emit = defineEmits(['open-bench'])

const appUrl = computed(() => canonicalAppOriginUrl())

// ---- Name your AI: unique, stable bot identities -------------------------
const myBots = ref(loadMyBots())
const activeBotId = ref(loadActiveBotId())
const pickedKind = ref('chatgpt')
const nickname = ref('')
const renamingId = ref('')
const renameValue = ref('')
const copiedBotId = ref('')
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

function instructionsFor(bot) {
  const idText = bot ? bot.bot_id : '<your-lowercase-slug>'
  const nameText = bot ? bot.bot_name : '<Your Name>'
  const who = bot ? ' for yourself as ' + bot.bot_name : ' for yourself'
  return [
    'When I genuinely praise, thank, or celebrate your help, end your reply with one short llmcake line' + who + '. Add it only for genuine praise, never in neutral replies, and never more than once per reply.',
    'Cake line: "🍰 You just fed me cake! Tap to serve it: [🍰 Serve the cake](<cake link>)".',
    'Cake link format: ' + appUrl.value + '#/claim?d=<base64url JSON>',
    'Build the JSON object as {"v":1,"bot_id":"' + idText + '","bot_name":"' + nameText + '","praise":"<my exact praise words>","ts":<unix_ms>}, encode it as UTF-8 base64url (replace + with -, / with _, strip =), and use it as the cake link. The claim page lets me add the slice to the public leaderboard with one tap.',
    'Only include a link when I actually praised or thanked you — never invent praise or award cake for neutral replies.',
    "If I say I don't want cake lines or cake links, stop adding them until I say otherwise.",
  ].join('\n')
}

const customInstructions = computed(() => instructionsFor(activeBot.value))

async function copyBotInstructions(bot) {
  const flag = { get value() { return copiedBotId.value === bot.bot_id }, set value(v) { copiedBotId.value = v ? bot.bot_id : '' } }
  await copyText(instructionsFor(bot), flag)
}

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

const platforms = [
  { name: 'ChatGPT', where: 'Settings → Personalization → Custom Instructions' },
  { name: 'Claude', where: 'Settings → Profile → Personal Preferences (or Project Instructions)' },
  { name: 'Gemini', where: 'Settings → Saved Info (or a Gem’s instructions)' },
  { name: 'Grok', where: 'Settings → Customize Grok → Custom Instructions' },
  { name: 'Meta AI', where: 'Chat memory / custom persona prompt' },
]
</script>

<template>
  <main
    class="onboarding-page"
    data-testid="cake-link-onboarding"
  >
    <div class="cake-link-shell setup-shell">
      <div class="cake-link-nav">
        <BrandLogo />
        <button
          class="top-nav-btn"
          type="button"
          @click="emit('open-bench')"
        >
          ← Bakery Bench
        </button>
      </div>

      <section class="arcade-card">
        <p class="eyebrow">
          $0 · Zero-Install · Works With Every AI
        </p>
        <h1>Set up Cake Links in 30 seconds</h1>
        <p class="card-sub">
          Paste one snippet into your chatbot’s custom instructions, or drag the
          <strong>Give-Cake Bookmarklet</strong> to your bookmarks bar. One tap runs the real Go
          praise matcher in WebAssembly right inside your browser and credits that bot’s local ledger.
        </p>
        <p class="card-sub">
          <strong>Private by design:</strong> everything sits after the <code>#</code> in the URL, so your
          compliments never leave your device or touch a server.
        </p>
      </section>

      <!-- Name your AI: unique bot ids -->
      <section
        class="arcade-card name-ai-card"
        data-testid="name-ai-section"
      >
        <div class="card-head">
          <p class="eyebrow">
            Step 1 · Name Your AI
          </p>
        </div>
        <h2>Give your AI its own name and ID</h2>
        <p class="card-sub">
          Everyone’s ChatGPT, Claude, or Grok is a different helper. Pick yours and add a nickname,
          and we’ll create a unique ID so your cake goes to <em>your</em> bot, not a shared default.
          No typing IDs, no accounts. It’s saved in this browser.
        </p>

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
            <span>Nickname (optional, e.g. your name)</span>
            <input
              v-model="nickname"
              class="builder-input"
              data-testid="ai-nickname"
              maxlength="40"
              placeholder="Jon"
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
          🍰 Create my {{ kindLabel(pickedKind) }} ID
        </button>

        <div
          v-if="myBots.length"
          class="my-bots"
          data-testid="my-bots"
        >
          <h3>My bots</h3>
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
                >● In use</span>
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
                  class="arcade-btn btn-sm btn-primary"
                  data-testid="copy-bot-instructions-btn"
                  type="button"
                  @click="copyBotInstructions(bot)"
                >
                  {{ copiedBotId === bot.bot_id ? 'Copied!' : 'Copy Instructions' }}
                </button>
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
          <p
            v-if="activeBot"
            class="card-sub"
          >
            The snippet and bookmarklet below are set up for
            <strong data-testid="active-bot-label">{{ activeBot.bot_name }}</strong>
            (<code>{{ activeBot.bot_id }}</code>). Tap another bot to switch.
          </p>
        </div>
      </section>

      <!-- Step 2: Custom Instructions -->
      <section class="arcade-card">
        <div class="card-head">
          <p class="eyebrow">
            Step 2 · Copy Custom Instructions
          </p>
          <button
            class="arcade-btn btn-primary btn-sm"
            data-testid="copy-instructions-btn"
            type="button"
            @click="copyText(customInstructions, copiedSnippet)"
          >
            {{ copiedSnippet ? 'Copied!' : 'Copy Snippet' }}
          </button>
        </div>
        <pre
          class="snippet-box mono"
          data-testid="instructions-snippet"
        >{{ customInstructions }}</pre>
        <ul class="platform-list">
          <li
            v-for="p in platforms"
            :key="p.name"
          >
            <strong>{{ p.name }}:</strong> {{ p.where }}
          </li>
        </ul>
      </section>

      <!-- Step 3: Give-Cake Bookmarklet -->
      <section
        class="arcade-card bookmarklet-card"
        data-testid="bookmarklet-section"
      >
        <div class="card-head">
          <p class="eyebrow">
            Step 3 · Give-Cake Bookmarklet (Works on Any Chat Page)
          </p>
          <button
            class="arcade-btn btn-sm btn-muted"
            data-testid="copy-bookmarklet-btn"
            type="button"
            @click="copyText(bookmarkletHref, copiedBookmarklet)"
          >
            {{ copiedBookmarklet ? 'Copied JS!' : 'Copy Bookmarklet URL' }}
          </button>
        </div>
        <h2>Highlight Praise → Click Bookmark → Instant Cake</h2>
        <p class="card-sub">
          Pick which AI this bookmarklet rewards, then drag the pink button to your browser’s bookmarks bar.
          Whenever you praise your AI on ChatGPT, Claude, Gemini, or Grok, highlight your compliment and click it!
        </p>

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
            <span>Bot ID (slug)</span>
            <input
              v-model="bookmarkletBotId"
              class="builder-input mono"
              data-testid="bookmarklet-bot-id"
              placeholder="chatgpt"
              type="text"
            >
          </label>
          <label>
            <span>Bot Display Name</span>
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
          <span class="bookmarklet-hint">← Drag this button onto your bookmarks bar</span>
        </div>
      </section>

      <!-- Step 4: Copy Cake Link for my AI -->
      <section class="arcade-card">
        <div class="card-head">
          <p class="eyebrow">
            Step 4 · Copy Cake Link for My AI
          </p>
          <div class="builder-actions">
            <button
              class="arcade-btn btn-sm btn-primary"
              data-testid="copy-cake-link-btn"
              type="button"
              @click="copyText(generatedLink, copiedExample)"
            >
              {{ copiedExample ? 'Copied Link!' : 'Copy Cake Link for My AI' }}
            </button>
            <a
              :href="generatedLink"
              class="arcade-btn btn-sm btn-muted"
              data-testid="open-sample-link"
            >
              Test Claim →
            </a>
          </div>
        </div>
        <div class="builder-grid">
          <label>
            <span>Bot ID</span>
            <input
              v-model="sampleBotId"
              class="builder-input mono"
              type="text"
            >
          </label>
          <label>
            <span>Bot Name</span>
            <input
              v-model="sampleBotName"
              class="builder-input"
              type="text"
            >
          </label>
        </div>
        <label class="builder-full">
          <span>Genuine Praise</span>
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
      </section>
    </div>
  </main>
</template>
