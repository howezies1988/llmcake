import { chooseDisplayItem } from '../../../shared/displayItems.js'

export const WARDROBE_SLOTS = [
  { id: 'outfits_hats', label: 'Headwear', slots: ['head'], category: 'outfits_hats' },
  { id: 'eyewear', label: 'Eyewear', slots: ['eyewear'], category: '' },
  { id: 'desk_objects', label: 'Right hand', slots: ['hand', 'hand_right', 'held_prop'], category: 'desk_objects' },
  { id: 'hobbies', label: 'Left hand', slots: ['hand_left', 'held_prop_left'], category: 'hobbies' },
]

export function wardrobeSlotOf(item) {
  if (!item || item.category === 'rooms' || item.category === 'furniture') return ''
  // The catalog slot is authoritative. Older local items may only have a category.
  if (['hair', 'headwear'].includes(item.slot)) return 'outfits_hats'
  if (item.slot === 'eyes') return 'eyewear'
  if (item.category === 'hats' && (!item.slot || item.slot === 'accessory')) return 'outfits_hats'
  if (item.slot === 'head') return 'outfits_hats'
  if (item.slot === 'eyewear') return 'eyewear'
  if (item.category === 'outfits_hats') {
    return item.slot && item.slot !== 'accessory' ? String(item.slot) : 'outfits_hats'
  }
  if (item.category === 'desk_objects' && (!item.slot || item.slot === 'hand')) return 'desk_objects'
  if (item.category === 'hobbies' && (!item.slot || item.slot === 'hand' || item.slot === 'hand_left')) return 'hobbies'
  const match = WARDROBE_SLOTS.find((s) => s.slots.includes(item.slot))
  if (match) return match.id
  return String(item.slot || item.category || '')
}

// Display only: never writes a placement.
export function displaySlotItem(items) {
  return chooseDisplayItem(items)
}

export function extraWardrobeSlots(items) {
  const known = new Set(WARDROBE_SLOTS.map((s) => s.id))
  const extra = new Map()
  for (const item of items || []) {
    if (!item || !item.owned) continue
    const id = wardrobeSlotOf(item)
    if (!id || known.has(id) || extra.has(id)) continue
    const text = id.replace(/[_:-]+/g, ' ')
    extra.set(id, { id, label: text.charAt(0).toUpperCase() + text.slice(1) })
  }
  return [...extra.values()]
}
