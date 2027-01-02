import test from 'node:test'
import assert from 'node:assert/strict'
import { BAKERY_TABS, readBakeryTab, readHashBot, bakeryTabHash } from './bakeryTabs.js'
import { homeBotCandidates } from '../../../shared/homeBot.js'

test('bakery tabs use the requested order and preserve old links', () => {
  assert.deepEqual(BAKERY_TABS.map((t) => t.label), ['Bakery', 'Avatar', 'Wardrobe', 'Arcade', 'Stats', 'Leaderboard', 'Setup'])
  assert.equal(readBakeryTab('#/?tab=wardrobe'), 'wardrobe')
  assert.equal(readBakeryTab('#/?tab=closet'), 'wardrobe')
  assert.equal(readBakeryTab('#/closet'), 'wardrobe')
  assert.equal(readBakeryTab('#/setup'), 'setup')
  assert.equal(readBakeryTab('#/arcade'), 'arcade')
  assert.equal(readBakeryTab('#/leaderboard'), 'leaderboard')
  assert.equal(readBakeryTab('#wardrobe-heading'), 'bakery')
  assert.equal(readBakeryTab(''), 'avatar')
  const hash = bakeryTabHash('avatar', 'chatgpt-3kwuyb')
  assert.equal(hash, '#/?tab=avatar&bot=chatgpt-3kwuyb')
  assert.equal(readHashBot(hash), 'chatgpt-3kwuyb')
  assert.equal(readHashBot('#/act?d=abc&bot=other'), '')
})

test('homepage prefers the last selected bot, then linked owner keys', () => {
  const store = (values) => ({ getItem: (key) => values[key] ?? null })
  const registryState = JSON.stringify({ owner_keys: { default: 'ignored', 'owned-bot': 'owner-key' } })
  assert.deepEqual(homeBotCandidates(store({
    'llmcake.activeBotId': 'chatgpt-3kwuyb',
    'llmcake.registryState.v1': registryState,
  })), ['chatgpt-3kwuyb', 'owned-bot'])
  assert.deepEqual(homeBotCandidates(store({ 'llmcake.registryState.v1': registryState })), ['owned-bot'])
  assert.deepEqual(homeBotCandidates(store({})), [])
})

test('cake catalog links open the Bakery tab', () => {
  for (const search of ['?cake=sachertorte', '?base=sponge', '?q=chocolate', '?region=asia']) {
    assert.equal(readBakeryTab('', search), 'bakery')
  }
})
