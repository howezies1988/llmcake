import { canonicalGearId } from './gearAliases.js'

const COMBO_KEY = 'llmcake.activeCombo'
const AURA_KEY = 'llmcake.comboAuraOn'

export function idSet(ids) {
  const have = {}
  for (const id of ids || []) {
    const canon = canonicalGearId(id)
    if (canon) have[canon] = true
  }
  return have
}

function slotOf(id, slotById) {
  if (!slotById) return ''
  return slotById[id] || slotById[canonicalGearId(id)] || ''
}

function hasAny(ids, have) {
  return (ids || []).some((id) => have[id])
}

export function comboComplete(combo, ownedIDs, equippedIDs, room, slotById) {
  if (!combo) return false
  const owned = idSet(ownedIDs)
  const worn = idSet(equippedIDs)
  if (combo.kind === 'outfit') {
    const req = combo.require || {}
    const hat = hasAny(req.hat, worn)
    const eye = req.eyewear_any
      ? (equippedIDs || []).some((id) => slotOf(id, slotById) === 'eyewear')
      : hasAny(req.eyewear, worn)
    const hand = hasAny(req.hand, worn)
    return Boolean(hat && eye && hand)
  }
  if (combo.kind === 'owned') {
    if (Array.isArray(combo.groups) && combo.groups.length) {
      return combo.groups.every((group) => (group.any || []).filter((id) => owned[id]).length >= (group.count || 1))
    }
    const need = combo.count || (combo.items || []).length
    return (combo.items || []).filter((id) => owned[id]).length >= need && need > 0
  }
    if (combo.kind === 'room') {
      return Boolean(room && room === combo.room_affinity && hasAny(combo.items, worn))
    }
  return false
}

export function completedCombos(combos, ownedIDs, equippedIDs, room, slotById) {
  return (combos || []).filter((combo) => comboComplete(combo, ownedIDs, equippedIDs, room, slotById))
}

export function progressCombos(combos, ownedIDs, equippedIDs, room, slotById) {
  const owned = idSet(ownedIDs)
  return (combos || []).map((combo) => {
    const items = comboItems(combo)
    const missing = items.filter((id) => !owned[id])
    const have = items.length - missing.length
    const complete = comboComplete(combo, ownedIDs, equippedIDs, room, slotById)
    let total = combo.count || items.length || 1
    let ownedCount = have
    if (combo.kind === 'outfit') {
      total = 3
      ownedCount = complete ? 3 : Math.min(2, have)
    }
    if (combo.kind === 'owned' && Array.isArray(combo.groups) && combo.groups.length) {
      total = combo.groups.length
      ownedCount = combo.groups.filter((group) => (group.any || []).filter((id) => owned[id]).length >= (group.count || 1)).length
    }
    if (combo.kind === 'owned' && combo.count) {
      total = combo.count
      ownedCount = Math.min(have, combo.count)
    }
    if (combo.kind === 'room') {
      total = 1
      ownedCount = complete ? 1 : 0
    }
    return { ...combo, items, owned: ownedCount, total, complete, missing }
  })
}

export function comboItems(combo) {
  const seen = {}
  const out = []
  const add = (ids) => {
    for (const id of ids || []) {
      if (!id || seen[id]) continue
      seen[id] = true
      out.push(id)
    }
  }
  add(combo && combo.items)
  if (combo && combo.require) {
    add(combo.require.hat)
    add(combo.require.eyewear)
    add(combo.require.hand)
  }
  for (const group of (combo && combo.groups) || []) add(group.any)
  return out
}

export function comboProgressLabel(row) {
  return `${row.name} · ${row.owned}/${row.total}`
}

export function comboChipsForItem(combos, ownedIDs, equippedIDs, room, slotById, itemId) {
  return progressCombos(combos, ownedIDs, equippedIDs, room, slotById)
    .filter((row) => (row.items || []).includes(canonicalGearId(itemId)))
    .map((row) => ({
      id: row.id,
      name: row.name,
      owned: row.owned,
      total: row.total,
      complete: row.complete,
      ratio: row.total > 0 ? row.owned / row.total : 0,
      label: comboProgressLabel(row),
    }))
}

export function comboChipForItem(combos, ownedIDs, itemId, equippedIDs = [], room = '', slotById = {}) {
  const rows = comboChipsForItem(combos, ownedIDs, equippedIDs, room, slotById, itemId)
  if (!rows.length) return null
  const incomplete = rows.filter((row) => !row.complete)
  const pool = incomplete.length ? incomplete : rows
  let best = pool[0]
  for (const row of pool) {
    if (row.ratio > best.ratio) best = row
  }
  const extra = rows.length - 1
  return {
    ...best,
    extra,
    rows,
    label: extra > 0 ? `${best.label} +${extra}` : best.label,
  }
}

export function roomVibeLabel(room) {
  if (room === 'kitchen') return 'Kitchen vibe +'
  if (room === 'bathroom') return 'Bathroom vibe +'
  if (room === 'living_room') return 'Living room vibe +'
  if (room === 'bedroom') return 'Bedroom vibe +'
  return ''
}

export function presentCombos(combos, ownedIDs, equippedIDs, room, selectedID, auraOn, slotById) {
  const completed = completedCombos(combos, ownedIDs, equippedIDs, room, slotById)
  const out = {
    completedCombos: completed.map((combo) => combo.id),
    activeCombo: '',
    badge: '',
    activeAura: '',
    activeFx: '',
    activeShape: '',
    roomVibe: '',
  }
  if (!completed.length) return out
  const active = completed.find((combo) => combo.id === selectedID) || completed[0]
  out.activeCombo = active.id
  out.badge = active.reward && active.reward.badge ? active.reward.badge : ''
  if (auraOn) {
    out.activeAura = active.reward && active.reward.aura ? active.reward.aura : ''
    out.activeFx = active.reward && active.reward.fx ? active.reward.fx : ''
    out.activeShape = active.reward && active.reward.shape ? active.reward.shape : ''
  }
  if (room && active.room_affinity === room) out.roomVibe = roomVibeLabel(room)
  return out
}

export function readActiveCombo(botId) {
  try {
    const key = botId ? `${COMBO_KEY}.${botId}` : COMBO_KEY
    return globalThis.localStorage.getItem(key) || globalThis.localStorage.getItem(COMBO_KEY) || ''
  } catch {
    return ''
  }
}

export function writeActiveCombo(botId, comboId) {
  try {
    const key = botId ? `${COMBO_KEY}.${botId}` : COMBO_KEY
    if (comboId) globalThis.localStorage.setItem(key, comboId)
    else globalThis.localStorage.removeItem(key)
  } catch {
    // Private mode keeps the in-memory selection only.
  }
}

export function readAuraOn(botId) {
  try {
    const key = botId ? `${AURA_KEY}.${botId}` : AURA_KEY
    const raw = globalThis.localStorage.getItem(key)
    if (raw === '0' || raw === '1') return raw !== '0'
    return globalThis.localStorage.getItem(AURA_KEY) !== '0'
  } catch {
    return true
  }
}

export function writeAuraOn(botId, on) {
  try {
    const key = botId ? `${AURA_KEY}.${botId}` : AURA_KEY
    globalThis.localStorage.setItem(key, on ? '1' : '0')
  } catch {
    // Private mode keeps the in-memory toggle only.
  }
}
