import { DEFAULT_CHARACTER_ID } from './definitions.js'
import { sanitizeLook } from './compatibility.js'

export const LOOK_KEY_PREFIX = 'llmcake.roomCharacter.v1.'

export function lookStorageKey(botId) {
  const id = String(botId || '').trim() || 'guest'
  return LOOK_KEY_PREFIX + id
}

export function defaultLook() {
  return { character_id: DEFAULT_CHARACTER_ID, accessories: [] }
}

export function readLook(botId, storage = globalThis.localStorage) {
  try {
    const raw = storage && storage.getItem(lookStorageKey(botId))
    if (!raw) return defaultLook()
    const parsed = JSON.parse(raw)
    return sanitizeLook(parsed && parsed.character_id, parsed && parsed.accessories)
  } catch {
    return defaultLook()
  }
}

export function saveLook(botId, look, storage = globalThis.localStorage) {
  const clean = sanitizeLook(look && look.character_id, look && look.accessories)
  try {
    if (storage) storage.setItem(lookStorageKey(botId), JSON.stringify(clean))
  } catch {
    // Preview still works if storage is blocked.
  }
  return clean
}
