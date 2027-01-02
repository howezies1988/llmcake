import { BAKERY_SECTIONS } from '../../../shared/bakerySections.js'

export const BAKERY_TABS = BAKERY_SECTIONS.map(([id, label]) => ({ id, label }))

const ALIASES = {
  'wardrobe-heading': 'bakery',
  wardrobe: 'bakery',
  shop: 'bakery',
  bakery: 'bakery',
  avatar: 'avatar',
  closet: 'wardrobe',
  'live-avatar': 'avatar',
  stats: 'stats',
  leaderboard: 'leaderboard',
  setup: 'setup',
  onboarding: 'setup',
  arcade: 'arcade',
}

export function readBakeryTab(hash = '', search = '') {
  const raw = String(hash || '').replace(/^#/, '')
  const [path, query = ''] = raw.split('?')
  const clean = path.replace(/^\/+|\/+$/g, '').toLowerCase()
  const params = new globalThis.URLSearchParams(query)
  const tab = params.get('tab')
  if (tab === 'closet') return 'wardrobe'
  if (tab && BAKERY_TABS.some((t) => t.id === tab)) return tab
  if (Object.prototype.hasOwnProperty.call(ALIASES, clean)) return ALIASES[clean]
  const outer = new globalThis.URLSearchParams(search || '')
  if (outer.get('shop')) return 'bakery'
  if (outer.has('cake') || outer.has('base') || outer.has('q') || outer.has('region')) return 'bakery'
  return 'avatar'
}

export function readHashBot(hash = '') {
  const raw = String(hash || '').replace(/^#/, '')
  const index = raw.indexOf('?')
  if (index < 0) return ''
  const path = raw.slice(0, index).split('/').filter(Boolean).join('/')
  if (['claim', 'act', 'purchase', 'sync'].includes(path)) return ''
  const params = new globalThis.URLSearchParams(raw.slice(index + 1))
  return (params.get('bot') || params.get('bot_id') || '').trim()
}

export function bakeryTabHash(tab, botId = '') {
  const id = String(botId || '').trim()
  return '#/?tab=' + encodeURIComponent(tab) +
    (id && id !== 'default' ? '&bot=' + encodeURIComponent(id) : '')
}
