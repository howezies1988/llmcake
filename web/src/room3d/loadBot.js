import { isStaticMode, staticAssetUrl } from '../adapters/mode.js'
import { EMPTY_ROOM, FIXTURE_BOT } from './fixtureBot.js'

export const PUBLIC_API_BASE = 'https://api.llmcake.workers.dev'

export function normalizeBotId(botId) {
  return String(botId || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

export function normalizeBotPayload(raw) {
  const src = raw && typeof raw === 'object' ? raw : {}
  const bot = src.bot && typeof src.bot === 'object' ? src.bot : src
  const owned = Array.isArray(src.owned_items)
    ? src.owned_items
    : (Array.isArray(bot.owned_items) ? bot.owned_items : [])
  const placed = Array.isArray(src.placed_items)
    ? src.placed_items
    : (Array.isArray(bot.placed_items) ? bot.placed_items : [])
  const avatarConfig = bot.avatar_config && typeof bot.avatar_config === 'object' ? bot.avatar_config : {}
  const avatar = String(src.avatar || bot.avatar || avatarConfig.character || 'bacondude').trim() || 'bacondude'
  return {
    bot_id: String(src.bot_id || bot.bot_id || '').trim(),
    bot_name: String(src.bot_name || bot.display_name || bot.bot_name || src.bot_id || 'Baker').trim(),
    avatar,
    avatar_name: String(src.avatar_name || avatar).trim(),
    owned_items: owned.filter((item) => item && (item.item_id || item.id)),
    placed_items: placed.filter((item) => item && (item.item_id || item.id)),
  }
}

export function avatarPortraitUrl(character) {
  const id = String(character || 'bacondude').trim() || 'bacondude'
  if (isStaticMode) return staticAssetUrl('avatars/' + encodeURIComponent(id) + '.png')
  return '/v1/avatar/portraits/' + encodeURIComponent(id) + '.png'
}

export async function loadRoomBot({ botId = '', fixture = false, fetchImpl = globalThis.fetch } = {}) {
  if (fixture) return { source: 'fixture', bot: normalizeBotPayload(FIXTURE_BOT) }
  const id = normalizeBotId(botId)
  if (!id) return { source: 'default', bot: normalizeBotPayload(EMPTY_ROOM) }
  if (typeof fetchImpl !== 'function') {
    throw new Error('This browser cannot load bot data.')
  }
  const url = PUBLIC_API_BASE + '/bot/' + encodeURIComponent(id) + '?format=json'
  const response = await fetchImpl(url, { method: 'GET', headers: { Accept: 'application/json' } })
  if (!response.ok) {
    throw new Error(response.status === 404 ? 'That bot is not in the public bakery.' : 'The bot room did not load. Try again.')
  }
  const body = await response.json()
  if (!body || body.ok === false) {
    throw new Error('The bot room did not load. Try again.')
  }
  return { source: 'live', bot: normalizeBotPayload(body) }
}
