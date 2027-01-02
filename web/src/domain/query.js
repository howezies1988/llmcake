const URLSearchParams = globalThis.URLSearchParams

export function readQuery(search) {
  const source = typeof search === 'string' ? search : globalThis.location.search
  const params = new URLSearchParams(source)
  return {
    cake: params.get('cake') || '',
    q: params.get('q') || '',
    base: params.get('base') || '',
    region: params.get('region') || '',
  }
}

export function writeQuery(state) {
  const previous = new URLSearchParams(globalThis.location.search)
  const params = new URLSearchParams()
  const selectedBot = previous.get('bot_id')
  if (selectedBot) params.set('bot_id', selectedBot)
  if (state.cake) params.set('cake', state.cake)
  if (state.q) params.set('q', state.q)
  if (state.base) params.set('base', state.base)
  if (state.region) params.set('region', state.region)
  const qs = params.toString()
  const loc = globalThis.location
  const next = `${loc.pathname}${qs ? `?${qs}` : ''}${loc.hash}`
  const current = `${loc.pathname}${loc.search}${loc.hash}`
  if (next === current) return
  globalThis.history.replaceState(null, '', next)
}
