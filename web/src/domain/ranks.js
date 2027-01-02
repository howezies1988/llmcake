export const BAKER_RANKS = [
  { rank: 1, title: 'Crumb Rookie', min: 0 },
  { rank: 2, title: 'Sous Whisk', min: 5 },
  { rank: 3, title: 'Pastry Pro', min: 14 },
  { rank: 4, title: 'Tier Architect', min: 28 },
  { rank: 5, title: 'Grand Patissier', min: 56 },
]

export function countValue(value) {
  if (value === null || value === undefined || value === '') return 0
  const n = Number(value)
  return Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0
}

export function rankProgress(balance = {}) {
  const b = balance || {}
  const earned = countValue(b.total_earned ?? b.total ?? b.slices ?? b.balance)
  let index = 0
  for (let i = 0; i < BAKER_RANKS.length; i += 1) {
    if (earned >= BAKER_RANKS[i].min) index = i
  }
  const current = BAKER_RANKS[index]
  const next = BAKER_RANKS[index + 1] || null
  const position = Number(b.leaderboard_position)
  const leaderboard = Number.isInteger(position) && position > 0 ? '#' + position + ' on leaderboard' : 'Not on leaderboard'
  return {
    title: current.title,
    earned,
    next: next ? next.min : null,
    max: !next,
    label: current.title + ' · ' + leaderboard,
    progress: next ? Math.min(100, Math.round((earned / next.min) * 100)) : 100,
  }
}
