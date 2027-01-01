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
  headphones: {
    accessory_id: 'headphones',
    name: 'Headphones',
    attach: 'head',
  },
}

export const CHARACTERS = {
  // Saved looks still store pickle_001. The selector shows Elf, and that id
  // keeps old bedroom looks on the character who lives here.
  pickle_001: {
    character_id: 'pickle_001',
    name: 'Elf',
    family: 'holiday',
    builder: 'elf',
    rig_type: 'skinned_biped',
    animation_profile: 'biped_wander',
    animations: ['idle', 'walk', 'wave', 'celebrate'],
    accessories: ['sunglasses', 'utility_vest', 'headphones'],
    attachment_points: {
      head: { position: [0, 0.08, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
      face: { position: [0, 0.02, 0.05], rotation: [0, 0, 0], scale: [1, 1, 1] },
      chest: { position: [0, -0.16, 0.02], rotation: [0, 0, 0], scale: [0.92, 0.92, 0.92] },
    },
    accessory_fits: {
      headphones: { position: [0, 0.16, 0.0], rotation: [0, 0, 0], scale: [1.68, 1.68, 1.68] },
      sunglasses: { position: [0, 0.068, 0.06], rotation: [0, 0, 0], scale: [0.78, 0.78, 0.78] },
      utility_vest: { position: [0, -0.04, 0.03], rotation: [0, 0, 0], scale: [0.68, 0.82, 0.66] },
    },
    scale: 1,
    hover: 0,
  },
  alien_001: {
    character_id: 'alien_001',
    name: 'Alien',
    family: 'visitor',
    builder: 'alien',
    rig_type: 'small_biped',
    animation_profile: 'biped_wander',
    animations: ['idle', 'walk', 'wave'],
    accessories: ['sunglasses', 'alien_antenna', 'headphones'],
    attachment_points: {
      head: { position: [0, 1.295, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
      face: { position: [0, 1.108, 0.215], rotation: [0, 0, 0], scale: [1.05, 1.05, 1.05] },
    },
    accessory_fits: {
      headphones: { position: [0, 1.12, 0.0], rotation: [0, 0, 0], scale: [2.05, 2.05, 2.05] },
    },
    scale: 1.16,
    hover: 0,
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
