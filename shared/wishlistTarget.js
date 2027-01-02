// Pick a wishlist card from the same bakery-store list the shop renders.
// A stale or missing pin falls back to the first unowned store item.

import { bakeryStoreId, bakeryStoreItems } from './bakeryStore.js'

export function canonicalStoreId(id, aliases = {}) {
  const raw = String(id || '').trim()
  if (!raw) return ''
  return aliases[raw] || raw
}

export function pickWishlistTarget(items, wishlistId, options = {}) {
  const aliases = options.aliases || {}
  const store = bakeryStoreItems(items, aliases)
  const unowned = store.filter((item) => !item.owned)
  const pin = bakeryStoreId({ id: wishlistId }, aliases)
  if (pin) {
    const pinned = unowned.find((item) => bakeryStoreId(item, aliases) === pin)
    if (pinned) return { item: pinned, pinned: true }
  }
  return { item: unowned[0] || null, pinned: false }
}
