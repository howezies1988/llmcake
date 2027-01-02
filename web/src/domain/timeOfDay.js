export const TOD_BANDS = ['morning', 'day', 'evening', 'night']

export const TOD_DOTS = [
  { id: 'morning', label: 'AM' },
  { id: 'day', label: 'Day' },
  { id: 'evening', label: 'PM' },
  { id: 'night', label: 'Night' },
]

export function timeOfDayBand(date = new Date()) {
  const hour = date instanceof Date ? date.getHours() : new Date(date).getHours()
  if (hour >= 6 && hour < 11) return 'morning'
  if (hour >= 11 && hour < 17) return 'day'
  if (hour >= 17 && hour < 21) return 'evening'
  return 'night'
}

export function resolveTod(override, date = new Date()) {
  if (TOD_BANDS.includes(override)) return override
  return timeOfDayBand(date)
}

export function readTodQuery(search = '') {
  try {
    const params = new globalThis.URLSearchParams(search.startsWith('?') ? search.slice(1) : search)
    const value = params.get('tod')
    return TOD_BANDS.includes(value) ? value : ''
  } catch {
    return ''
  }
}

export function lightsFromLayout(layout) {
  return layout && Array.isArray(layout.lights) ? layout.lights : []
}

export function visibleStageLights(lights, pieces) {
  const ids = new Set((pieces || []).map((row) => row && row.id).filter(Boolean))
  return (lights || []).filter((light) => {
    if (!light || !(Number(light.radius) > 0)) return false
    if (!light.id) return true
    return ids.has(light.id)
  })
}

export function projectLightStyle(light) {
  const x = Number(light && light.x)
  const y = Number(light && light.y)
  const radius = Number(light && light.radius)
  return {
    '--light-x': `${Number.isFinite(x) ? x : 50}%`,
    '--light-y': `${Number.isFinite(y) ? y : 50}%`,
    '--light-r': `${Number.isFinite(radius) && radius > 0 ? radius : 12}%`,
  }
}

export function projectFloorPoolStyle(light) {
  const x = Number(light && light.x)
  const y = Number(light && light.y)
  const radius = Number(light && light.radius)
  const r = Number.isFinite(radius) && radius > 0 ? radius : 12
  const poolY = Math.min(82, Math.round(((Number.isFinite(y) ? y : 50) + r * 1.6) * 10) / 10)
  return {
    '--light-x': `${Number.isFinite(x) ? x : 50}%`,
    '--light-y': `${poolY}%`,
    '--light-r': `${r}%`,
  }
}

export function todLabel(band, room, lights) {
  const names = { morning: 'Morning', day: 'Day', evening: 'Evening', night: 'Night' }
  const title = names[band] || 'Day'
  const kinds = new Set((lights || []).map((light) => light && light.kind).filter(Boolean))
  let detail = ''
  if (band === 'morning' && room === 'kitchen') detail = 'Coffee time'
  else if (band === 'night' && room === 'bedroom') detail = 'Tucked in'
  else if (band === 'evening' || band === 'night') {
    if (kinds.has('hearth')) detail = 'Hearth lit'
    else if (kinds.has('string')) detail = 'String lights on'
    else if (kinds.has('lamp')) detail = 'Lamps lit'
  } else if (band === 'morning' && kinds.has('lamp')) {
    detail = 'Soft lamps'
  }
  return detail ? `${title} · ${detail}` : title
}
