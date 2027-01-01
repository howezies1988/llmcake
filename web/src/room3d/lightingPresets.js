// Lighting presets are data only. LightingManager applies whichever preset is
// named, so a second look does not need a second light rig.

export const DEFAULT_LIGHTING_PRESET = 'cozy_bedroom'

export const LIGHTING_PRESETS = {
  cozy_bedroom: {
    id: 'cozy_bedroom',
    exposure: 1.0,
    environmentIntensity: 0.2,
    hemisphere: {
      sky: '#f4dcc6',
      ground: '#3c241c',
      intensity: 0.3,
    },
    sun: {
      color: '#ffd0a4',
      intensity: 1.92,
      // Outside and above the back-right window, aimed just past the glass so
      // daylight clears the wall crown and falls across the bed and floor.
      position: [3.35, 5.15, -6.85],
      target: [1.05, 0.62, -1.05],
    },
    lamps: [
      { color: '#ffc48a', intensity: 0.3, distance: 2.6, decay: 2, position: [1.68, 1.12, -2.38] },
      { color: '#ffb060', intensity: 0.95, distance: 2.35, decay: 2, position: [3.18, 1.22, 1.98] },
    ],
  },
  neutral_interior: {
    id: 'neutral_interior',
    exposure: 1.02,
    environmentIntensity: 0.48,
    hemisphere: {
      sky: '#e4edf6',
      ground: '#6e6a66',
      intensity: 0.56,
    },
    sun: {
      color: '#f4f2ee',
      intensity: 1.28,
      position: [3.35, 5.15, -6.85],
      target: [1.05, 0.62, -1.05],
    },
    lamps: [
      { color: '#f0e6d8', intensity: 0.12, distance: 2.5, decay: 2, position: [1.68, 1.12, -2.38] },
      { color: '#f3e2cc', intensity: 0.32, distance: 2.15, decay: 2, position: [3.18, 1.22, 1.98] },
    ],
  },
}

export function resolveLightingPreset(name) {
  if (name && Object.prototype.hasOwnProperty.call(LIGHTING_PRESETS, name)) return name
  return DEFAULT_LIGHTING_PRESET
}

export function lightingPresetFromSearch(search = '', hash = '') {
  const hashQuery = String(hash).includes('?') ? String(hash).slice(String(hash).indexOf('?') + 1) : ''
  const params = new globalThis.URLSearchParams(String(search).replace(/^\?/, ''))
  const hashParams = new globalThis.URLSearchParams(hashQuery)
  return resolveLightingPreset(params.get('lighting') || hashParams.get('lighting') || '')
}
