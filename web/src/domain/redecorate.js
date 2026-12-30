export const REDECORATE_CLAIM_INTERVAL = 5
export const REDECORATE_DAY_INTERVAL = 7
export const REDECORATE_CHANCE = 0.35

export function seasonTheme(now = new Date()) {
  const month = now.getMonth() + 1
  if (month === 12 || month <= 2) return 'cozy winter'
  if (month <= 5) return 'spring bakery'
  if (month <= 8) return 'arcade den'
  return 'harvest kitchen'
}

export function maybeRedecorateHint({ mode, lookLocked, items, claimCount, lastLookClaimCount, lastLookUnixMs, lastLookTheme, now = new Date(), rng = Math.random }) {
  if (mode === 'human_override' || lookLocked) return null
  const owned = (items || []).filter((it) => it && it.owned)
  const idle = owned.filter((it) => !it.equipped).map((it) => it.id)
  let reason = ''
  if (idle.length) reason = 'owned items are not placed or worn'
  else if (lastLookClaimCount > 0 && claimCount - lastLookClaimCount >= REDECORATE_CLAIM_INTERVAL) reason = 'no look or room change for several claims'
  else if (lastLookUnixMs > 0 && now.getTime() - lastLookUnixMs >= REDECORATE_DAY_INTERVAL * 86400000) reason = 'no look or room change for several days'
  else if (lastLookTheme && lastLookTheme !== seasonTheme(now)) reason = 'a new season theme is available'
  else if (!lastLookUnixMs && owned.length) reason = 'the room has not been decorated yet'
  if (!reason) return null
  if (rng() >= REDECORATE_CHANCE) return null
  const theme = seasonTheme(now)
  const list = idle.length ? idle : owned.map((it) => it.id)
  return {
    theme,
    reason,
    items: list,
    prompt: `redecorate: ${theme}; ${list.slice(0, 3).join(', ')}`,
  }
}
