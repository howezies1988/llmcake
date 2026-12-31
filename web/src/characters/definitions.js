// Data-driven character definitions. Room rendering and agent identity stay separate.

export const ACCESSORIES = {
  baseball_cap: {
    accessory_id: 'baseball_cap',
    name: 'Baseball cap',
    attach: 'head',
  },
  sunglasses: {
    accessory_id: 'sunglasses',
    name: 'Sunglasses',
    attach: 'face',
  },
  alien_antenna: {
    accessory_id: 'alien_antenna',
    name: 'Antenna',
    attach: 'head',
  },
}

export const CHARACTERS = {
  pickle_001: {
    character_id: 'pickle_001',
    name: 'Pickle',
    family: 'food',
    builder: 'pickle',
    rig_type: 'small_biped',
    animation_profile: 'biped_wander',
    animations: ['idle', 'walk', 'wave'],
    accessories: ['baseball_cap', 'sunglasses'],
    attachment_points: {
      head: { position: [0, 0.92, 0.02], rotation: [0, 0, 0], scale: [1.15, 1.15, 1.15] },
      face: { position: [0, 0.6, 0.22], rotation: [0, 0, 0], scale: [1.2, 1.2, 1.2] },
    },
    scale: 1.45,
    hover: 0,
  },
  alien_001: {
    character_id: 'alien_001',
    name: 'Alien',
    family: 'visitor',
    builder: 'alien',
    rig_type: 'floating',
    animation_profile: 'float_wander',
    animations: ['hover', 'rotate', 'glow', 'celebrate'],
    accessories: ['sunglasses', 'alien_antenna'],
    attachment_points: {
      head: { position: [0, 0.52, 0], rotation: [0, 0, 0], scale: [1.15, 1.15, 1.15] },
      face: { position: [0, 0.34, 0.28], rotation: [0, 0, 0], scale: [1.25, 1.25, 1.25] },
    },
    scale: 1.4,
    hover: 0.28,
  },
}

export const DEFAULT_CHARACTER_ID = 'pickle_001'

export function listCharacters() {
  return Object.values(CHARACTERS)
}

export function getCharacter(characterId) {
  return CHARACTERS[characterId] || null
}

export function getAccessory(accessoryId) {
  return ACCESSORIES[accessoryId] || null
}

export function listAccessories() {
  return Object.values(ACCESSORIES)
}
