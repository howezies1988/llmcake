// The bakery store list is the active catalog the shop UI renders.
// Live GitHub Pages reads that list from GET /api/catalog. Local llmcake
// serve uses GET /v1/gear. Wishlist cards must use this same list.

export function bakeryStoreId(item, aliases = {}) {
  const raw = String((item && (item.item_id || item.id)) || '').trim()
  if (!raw) return ''
  return aliases[raw] || raw
}

export function isBakeryStoreItem(item) {
  if (!item) return false
  if (!bakeryStoreId(item)) return false
  if (item.active === false || item.active === 0) return false
  return true
}

export function bakeryStoreItems(rows, aliases = {}) {
  const out = []
  const seen = new Set()
  for (const row of Array.isArray(rows) ? rows : []) {
    if (!isBakeryStoreItem(row)) continue
    const id = bakeryStoreId(row, aliases)
    if (!id || seen.has(id)) continue
    seen.add(id)
    out.push({
      ...row,
      id,
      item_id: id,
      name: row.name || row.label || id,
      price: Number(row.price ?? row.cost ?? 0),
      cost: Number(row.price ?? row.cost ?? 0),
      min_rank: Number(row.min_rank || 1),
    })
  }
  return out
}
