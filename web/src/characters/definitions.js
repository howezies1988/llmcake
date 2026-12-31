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
  utility_vest: {
    accessory_id: 'utility_vest',
    name: 'Utility vest',
    attach: 'chest',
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
    accessories: ['baseball_cap', 'sunglasses', 'utility_vest'],
    attachment_points: {
      head: { position: [0, 1.44, 0.01], rotation: [0, 0, 0], scale: [1.08, 1.08, 1.08] },
      face: { position: [0, 1.2, 0.205], rotation: [0, 0, 0], scale: [1.12, 1.12, 1.12] },
      chest: { position: [0, 0.9, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
    },
    scale: 1.08,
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
      head: { position: [0, 0.98, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
      face: { position: [0, 0.77, 0.19], rotation: [0, 0, 0], scale: [1.05, 1.05, 1.05] },
    },
    scale: 1.15,
    hover: 0.34,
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
