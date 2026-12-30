// Slice ledger figures for leaderboard rows from any source:
// GET /v1/bots and the static bakery use `slices` / `spent`, the public
// registry uses `slice_count` and does not publish spending.

function count(value) {
  if (value === null || value === undefined || value === '') return null
  const n = Number(value)
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : null
}

function first(row, keys) {
  for (const key of keys) {
    const n = count(row[key])
    if (n !== null) return n
  }
  return null
}

// Returns { earned, spent } where earned is lifetime slices awarded and spent
// is every slice spent (wardrobe and arcade), or null when the source does not
// report spending.
export function sliceLedger(row) {
  const r = row && typeof row === 'object' ? row : {}
  return {
    earned: first(r, ['slices_earned', 'slices', 'slice_count']) ?? 0,
    spent: first(r, ['slices_spent', 'spent']),
  }
}

export function slicesLabel(n, suffix = '') {
  const word = n === 1 ? 'slice' : 'slices'
  return suffix ? n + ' ' + word + ' ' + suffix : n + ' ' + word
}
