// Lighting presets are data only. LightingManager applies whichever preset is
// named, so a second look does not need a second light rig.

export const DEFAULT_LIGHTING_PRESET = 'cozy_bedroom'

export const LIGHTING_PRESETS = {
  cozy_bedroom: {
    id: 'cozy_bedroom',
    exposure: 0.98,
    environmentIntensity: 0.26,
    hemisphere: {
      sky: '#f0d2bc',
      ground: '#6e4334',
      intensity: 0.48,
    },
    sun: {
      color: '#ffc992',
      intensity: 1.92,
      // Afternoon light enters from the back-wall window and falls into the room.
      position: [3.15, 5.7, -7.35],
      target: [0.25, 0.55, 0.2],
    },
    lamps: [
      { color: '#ffc48a', intensity: 0.46, distance: 3.6, decay: 2, position: [1.68, 1.18, -2.38] },
      { color: '#ffc48a', intensity: 0.4, distance: 3.6, decay: 2, position: [-1.42, 1.18, -2.42] },
    ],
  },
  neutral_interior: {
    id: 'neutral_interior',
    exposure: 1.0,
    environmentIntensity: 0.52,
    hemisphere: {
      sky: '#e7eef5',
      ground: '#8d8984',
      intensity: 0.72,
    },
    sun: {
      color: '#f3f1ec',
      intensity: 1.38,
      position: [3.15, 5.7, -7.35],
      target: [0.25, 0.55, 0.2],
    },
    lamps: [
      { color: '#f0e6d8', intensity: 0.18, distance: 3.2, decay: 2, position: [1.68, 1.18, -2.38] },
      { color: '#f0e6d8', intensity: 0.16, distance: 3.2, decay: 2, position: [-1.42, 1.18, -2.42] },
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
