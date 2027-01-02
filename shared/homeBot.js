export const SELECTED_BOT_KEY = 'llmcake.activeBotId'

function validId(value) {
  const id = typeof value === 'string' ? value.trim() : ''
  return id && id.toLowerCase() !== 'default' ? id : ''
}

// Only UI preferences and owner-key associations are read here; bot data comes from the server.
export function homeBotCandidates(storage = globalThis.localStorage) {
  const result = []
  const add = (value) => {
    const id = validId(value)
    if (id && !result.includes(id)) result.push(id)
  }
  try {
    const selected = storage.getItem(SELECTED_BOT_KEY)
    if (selected === ':showcase:') return result
    add(selected)
  } catch {
    // Storage can be unavailable.
  }
  try {
    const state = JSON.parse(storage.getItem('llmcake.registryState.v1') || '{}')
    const keys = state && state.owner_keys && typeof state.owner_keys === 'object' ? state.owner_keys : {}
    for (const [id, key] of Object.entries(keys)) {
      if (typeof key === 'string' && key) add(id)
    }
  } catch {
    // Ignore unreadable association data.
  }
  return result
}

export function readHomeBotCandidates() {
  try {
    return homeBotCandidates(globalThis.localStorage)
  } catch {
    return []
  }
}
