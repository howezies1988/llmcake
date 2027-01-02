// Pick a wishlist card from real bakery-store items only.
// A stale or missing pin falls back to the first unowned store item.

export function canonicalStoreId(id, aliases = {}) {
  const raw = String(id || '').trim()
  if (!raw) return ''
  return aliases[raw] || raw
}

export function pickWishlistTarget(items, wishlistId, options = {}) {
  const aliases = options.aliases || {}
  const storeIds = Array.isArray(options.storeIds) && options.storeIds.length
    ? new Set(options.storeIds.map((id) => canonicalStoreId(id, aliases)).filter(Boolean))
    : null
  const catalog = Array.isArray(items) ? items : []
  const real = catalog.filter((item) => {
    if (!item || !item.id) return false
    if (!storeIds) return true
    return storeIds.has(canonicalStoreId(item.id, aliases))
  })
  const unowned = real.filter((item) => !item.owned)
  const pin = canonicalStoreId(wishlistId, aliases)
  if (pin) {
    const pinned = unowned.find((item) => canonicalStoreId(item.id, aliases) === pin)
    if (pinned) return { item: pinned, pinned: true }
  }
  return { item: unowned[0] || null, pinned: false }
}
