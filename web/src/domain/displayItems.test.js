import { test } from 'node:test'
import assert from 'node:assert/strict'
import { resolveDisplayItems, displayItemStatus, displayItemCopy } from '../../../shared/displayItems.js'
import { pngOverlayStyle } from '../assets/gear/catalog.js'

const cap = { id: 'baseball-cap', item_id: 'baseball-cap', name: 'Baseball Cap', category: 'outfits_hats', slot: 'head', owned: true, acquired_at: 2 }
const cowboy = { id: 'cowboy-hat', item_id: 'cowboy-hat', name: 'Cowboy Hat', category: 'outfits_hats', slot: 'hair', owned: true, acquired_at: 1 }
const glasses = { id: 'round-glasses', item_id: 'round-glasses', name: 'Round Glasses', category: 'outfits_hats', slot: 'eyewear', owned: true, acquired_at: 3 }

test('placed items win over other owned items in legacy head aliases', () => {
  const selected = resolveDisplayItems([cap, { ...cowboy, equipped: true }, glasses])
  assert.equal(selected.outfits_hats.id, 'cowboy-hat')
  assert.equal(selected.eyewear.id, 'round-glasses')
})

test('an empty slot shows the newest owned item unless it was cleared', () => {
  assert.equal(resolveDisplayItems([cowboy, cap]).outfits_hats.id, 'baseball-cap')
  assert.equal(resolveDisplayItems([cowboy, cap], { outfits_hats: true }).outfits_hats, undefined)
  assert.deepEqual(resolveDisplayItems([{ ...cap, owned: false }]), {})
})

test('receipt wording agrees with placement and locked looks', () => {
  const bot = { bot_name: "Flobert's ChatGPT", owned_items: [cap, cowboy], placed_items: [cowboy] }
  assert.equal(displayItemStatus(bot, 'cowboy-hat'), 'placed')
  assert.equal(displayItemStatus(bot, 'baseball-cap'), 'collection')
  assert.equal(displayItemCopy('placed', cowboy, bot.bot_name), "Flobert's ChatGPT is now wearing Cowboy Hat.")
  const room = { id: 'kitchen', name: 'Kitchen', category: 'rooms' }
  assert.equal(displayItemCopy('placed', room, bot.bot_name), "Flobert's ChatGPT added Kitchen to the room.")
  const locked = { owned_items: [cap], placed_items: [], room_locked: true }
  const status = displayItemStatus(locked, 'baseball-cap')
  assert.equal(status, 'collection')
  assert.equal(displayItemCopy(status, cap, bot.bot_name, true), 'Saved in the collection because "Keep my look as is" is on.')
  assert.equal(displayItemStatus(null, 'baseball-cap'), 'unknown')
})

test('caps orient their left-pointing artwork toward the character direction', () => {
  for (const sku of ['baseball-cap', 'rainbow-cap']) {
    const style = pngOverlayStyle({ sku, slot: 'head', anchor: 'head' }, null, null, null, 1)
    assert.equal(String(style.transform || '').split('scaleX(-1)').length - 1, 1)
  }
  const other = pngOverlayStyle({ sku: 'cowboy-hat', slot: 'head', anchor: 'head' }, null, null, null, 1)
  assert.equal(String(other.transform || '').includes('scaleX(-1)'), false)
})
