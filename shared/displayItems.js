// Single display selection shared by the live avatar, Wardrobe and receipts.
// Display only: automatic selections never write a placement.
export const DISPLAY_SLOTS = ['outfits_hats', 'eyewear', 'desk_objects', 'hobbies']

export function displaySlotOf(item) {
  if (!item) return ''
  if (item.category === 'rooms' || item.slot === 'room' || item.slot === 'stage') return 'rooms'
  if (item.category === 'furniture') return 'furniture'
  const slot = String(item.anchor || item.slot || '')
  if (['eyewear', 'eyes'].includes(slot)) return 'eyewear'
  if (['head', 'hair', 'headwear'].includes(slot)) return 'outfits_hats'
  if (['hand_left', 'held_prop_left'].includes(slot)) return 'hobbies'
  if (['hand', 'hand_right', 'held_prop'].includes(slot)) {
    return item.category === 'hobbies' ? 'hobbies' : 'desk_objects'
  }
  if (item.category === 'outfits_hats' || item.category === 'hats') return 'outfits_hats'
  if (item.category === 'desk_objects') return 'desk_objects'
  if (item.category === 'hobbies') return 'hobbies'
  return slot || String(item.category || '')
}

export function chooseDisplayItem(items) {
  const owned = (items || []).filter((item) => item && item.owned)
  const placed = owned.find((item) => item.equipped)
  if (placed) return placed
  let latest = null
  for (const item of owned) {
    if (!latest || (Number(item.acquired_at) || 0) > (Number(latest.acquired_at) || 0)) latest = item
  }
  return latest
}

export function resolveDisplayItems(items, cleared = {}) {
  const groups = new Map()
  for (const item of items || []) {
    if (!item || !item.owned) continue
    const slot = displaySlotOf(item)
    if (!slot || slot === 'furniture') continue
    if (!groups.has(slot)) groups.set(slot, [])
    groups.get(slot).push(item)
  }
  const selected = {}
  for (const [slot, choices] of groups) {
    const placed = choices.some((item) => item.equipped)
    if (cleared[slot] && !placed) continue
    const item = chooseDisplayItem(choices)
    if (item) selected[slot] = item
  }
  return selected
}

export function displayItemStatus(bot, itemId) {
  if (!bot) return 'unknown'
  const placedRows = Array.isArray(bot.placed_items) ? bot.placed_items : []
  const idOf = (row) => String(row.item_id || row.id || '')
  if (placedRows.some((row) => idOf(row) === itemId)) return 'placed'
  const owned = Array.isArray(bot.owned_items) ? bot.owned_items : []
  const items = owned.map((row) => {
    const id = idOf(row)
    const placement = placedRows.find((p) => idOf(p) === id)
    return {
      ...row,
      id,
      slot: placement?.slot || row.slot,
      owned: true,
      equipped: Boolean(placement),
    }
  })
  if (bot.room_locked) return 'collection'
  const selected = resolveDisplayItems(items)
  return Object.values(selected).some((item) => item.id === itemId) ? 'automatic' : 'collection'
}

export function displayItemCopy(status, item, botName = '', locked = false) {
  const category = item?.category || ''
  const wearable = category !== 'rooms' && category !== 'furniture'
  const name = item?.name || item?.item_id || item?.id || 'this item'
  if (status === 'placed') {
    if (botName) return wearable ? botName + ' is now wearing ' + name + '.' : botName + ' added ' + name + ' to the room.'
    return wearable ? 'Worn by your avatar.' : 'Placed in the room.'
  }
  if (status === 'automatic') {
    if (wearable) return 'Worn by your avatar automatically because nothing else is placed in this slot.'
    return 'Showing this room automatically because no room is placed.'
  }
  if (status === 'unknown') return 'Saved to your collection. Current placement is unavailable.'
  if (locked) return 'Saved in the collection because "Keep my look as is" is on.'
  return 'Saved in the collection; it is not currently in use.'
}
