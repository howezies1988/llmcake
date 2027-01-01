import { getAccessory, getCharacter } from './definitions.js'

export function compatibilityMessage(characterId, accessoryId) {
  const character = getCharacter(characterId)
  const accessory = getAccessory(accessoryId)
  if (!character) return 'Pick a character first.'
  if (!accessory) return 'That accessory is not in this prototype.'
  if (!character.accessories.includes(accessoryId)) {
    if (accessoryId === 'baseball_cap' && character.character_id === 'pickle_001') {
      return 'The elf already wears a hat, so the baseball cap stays off.'
    }
    if (accessoryId === 'baseball_cap') return 'The baseball cap does not fit Alien.'
    if (accessoryId === 'alien_antenna') return 'The antenna fits Alien, not Elf.'
    if (accessoryId === 'utility_vest') return 'The utility vest fits Elf, not Alien.'
    return `${accessory.name} does not fit ${character.name}.`
  }
  const point = character.attachment_points[accessory.attach]
  if (!point) return `${character.name} has nowhere to put ${accessory.name.toLowerCase()}.`
  return ''
}

export function canEquip(characterId, accessoryId) {
  return compatibilityMessage(characterId, accessoryId) === ''
}

export function equipAccessory(characterId, equipped, accessoryId) {
  const message = compatibilityMessage(characterId, accessoryId)
  if (message) {
    return { ok: false, equipped: [...(equipped || [])], message }
  }
  const next = new Set(equipped || [])
  next.add(accessoryId)
  return { ok: true, equipped: [...next], message: '' }
}

export function unequipAccessory(equipped, accessoryId) {
  return (equipped || []).filter((id) => id !== accessoryId)
}

export function sanitizeLook(characterId, accessories) {
  const character = getCharacter(characterId)
  if (!character) {
    return { character_id: 'pickle_001', accessories: [] }
  }
  const clean = []
  for (const id of accessories || []) {
    if (canEquip(character.character_id, id) && !clean.includes(id)) clean.push(id)
  }
  return { character_id: character.character_id, accessories: clean }
}
