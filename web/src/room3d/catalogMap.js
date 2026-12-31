// Maps existing catalog ids onto procedural bedroom models.
// Unmapped owned items still appear as labeled stand-ins.

export const MODEL_BY_ID = {
  bed: 'bed',
  wardrobe: 'wardrobe',
  dresser: 'dresser',
  'nightstand-left': 'nightstand',
  'nightstand-right': 'nightstand',
  'lamp-left': 'lamp',
  'lamp-right': 'lamp',
  'floor-lamp': 'floorLamp',
  'string-lights': 'stringLights',
  'rug-center': 'rug',
  rug: 'rug',
  'rug-lounge-large': 'rug',
  'rug-lounge-small': 'rug',
  'rug-dining': 'rug',
  'rug-kitchen': 'rug',
  bookshelf: 'bookshelf',
  houseplant: 'plant',
  'plant-corner-bl': 'plant',
  'plant-grey-pot': 'plant',
  'plant-hearth': 'plant',
  'plant-yellow-pot': 'plant',
  'potted-tree': 'tallPlant',
  'painting-landscape': 'painting',
  'painting-city': 'painting',
  window: 'window',
  'window-double': 'window',
  'window-double-left': 'window',
  'window-double-right': 'window',
  'coffee-table': 'table',
  'console-table': 'table',
  'dining-table': 'table',
  'dining-table-kitchen': 'table',
  sofa: 'sofa',
  'couch-front': 'sofa',
  'couch-side': 'sofa',
  'floor-mirror': 'mirror',
  'tall-cabinet-left': 'cabinet',
  'linen-cabinet': 'cabinet',
  'kitchen-cabinet': 'cabinet',
  'curtain-rod': 'curtains',
  'shower-curtain': 'curtains',
  'chair-top': 'chair',
  'chair-bottom': 'chair',
  'chair-left': 'chair',
  'chair-right': 'chair',
  'chair-front': 'chair',
  'chair-top-kitchen': 'chair',
  'supply-chest': 'chest',
  backpack: 'backpack',
  'watering-can': 'wateringCan',
  scroll: 'book',
  'baseball-cap': 'hat',
  'cowboy-hat': 'hat',
  'snowflake-beanie': 'hat',
  'rainbow-cap': 'hat',
  'candy-stripe-top-hat': 'hat',
  'trapper-hat': 'hat',
  'elf-hat': 'hat',
  'jester-hat': 'hat',
  'rainbow-hat': 'hat',
  'top-hat': 'hat',
  crown: 'hat',
  'wizard-hat': 'hat',
  'rainbow-pom-beanie': 'hat',
  sombrero: 'hat',
  'round-glasses': 'glasses',
  'nap-mask': 'glasses',
  'pixel-shades': 'glasses',
  'safety-goggles': 'glasses',
  'arcade-visor-lens': 'glasses',
  'heart-frames': 'glasses',
  'gold-monocle': 'glasses',
  'diner-aviators': 'glasses',
}

const DRINK_IDS = new Set([
  'coffee-boba', 'mango-boba', 'matcha-boba', 'milk-tea-boba', 'strawberry-boba', 'taro-boba', 'thai-tea-boba',
  'dark-roast', 'espresso-coffee', 'foam-coffee', 'green-tea', 'light-roast', 'medium-roast', 'mocha', 'tea',
  'milk-jug', 'cola', 'orange-soda', 'dark-cola', 'lemon-lime-soda',
  'almond-milk', 'banana-milk', 'chocolate-soy-milk', 'chocomint-soy-milk', 'coffee-milk', 'mango-milk',
  'matcha-soy-milk', 'peach-milk', 'soy-milk', 'strawberry-milk',
])

const CAKE_IDS = new Set([
  'cheesecake', 'chocolate-cake', 'matcha-cake', 'red-velvet-cake', 'strawberry-cake',
])

export function modelForItem(item) {
  const id = String((item && (item.item_id || item.id || item.sku)) || '').trim()
  if (!id) return { id: '', model: 'standin', mapped: false }
  if (MODEL_BY_ID[id]) return { id, model: MODEL_BY_ID[id], mapped: true }
  if (DRINK_IDS.has(id)) return { id, model: 'drink', mapped: true }
  if (CAKE_IDS.has(id)) return { id, model: 'cake', mapped: true }
  const category = String((item && item.category) || '')
  const slot = String((item && item.slot) || '')
  if (category === 'furniture' || slot.startsWith('furniture:')) {
    return { id, model: 'standin', mapped: false }
  }
  if (category === 'desk_objects' || category === 'hobbies' || slot === 'hand') {
    return { id, model: 'prop', mapped: true }
  }
  if (category === 'outfits_hats' || slot === 'head' || slot === 'hair') {
    return { id, model: 'hat', mapped: true }
  }
  if (slot === 'eyewear') return { id, model: 'glasses', mapped: true }
  return { id, model: 'standin', mapped: false }
}

export function mappedCatalogIds() {
  return Object.keys(MODEL_BY_ID).sort()
}

export function bedroomFits(item) {
  const mapped = modelForItem(item)
  if (mapped.model === 'sofa' || mapped.model === 'table') return true
  const category = String((item && item.category) || '')
  if (category === 'rooms') return false
  return true
}
