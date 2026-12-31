import { test } from 'node:test'
import assert from 'node:assert/strict'
import { bedroomFits, mappedCatalogIds, modelForItem } from './catalogMap.js'
import { loadRoomBot, normalizeBotPayload } from './loadBot.js'
import { FIXTURE_BOT } from './fixtureBot.js'

test('bedroom furniture and the sample bot items map to models', () => {
  assert.equal(modelForItem({ item_id: 'bed' }).model, 'bed')
  assert.equal(modelForItem({ item_id: 'string-lights' }).mapped, true)
  assert.equal(modelForItem({ item_id: 'cowboy-hat', slot: 'head' }).model, 'hat')
  assert.equal(modelForItem({ item_id: 'almond-milk', category: 'desk_objects' }).model, 'drink')
  assert.equal(modelForItem({ item_id: 'mystery-trophy', name: 'Mystery Trophy' }).model, 'standin')
  assert.ok(mappedCatalogIds().includes('wardrobe'))
  assert.equal(bedroomFits({ item_id: 'bedroom', category: 'rooms' }), false)
})

test('fixture and public bot payloads share one room shape', async () => {
  const fixture = await loadRoomBot({ fixture: true })
  assert.equal(fixture.source, 'fixture')
  assert.equal(fixture.bot.bot_name, FIXTURE_BOT.bot_name)
  assert.ok(fixture.bot.owned_items.length >= 4)

  const live = normalizeBotPayload({
    ok: true,
    bot_id: 'chatgpt-3kgc1j',
    bot_name: "Chris' ChatGPT",
    avatar: 'bacondude',
    owned_items: [{ item_id: 'almond-milk', name: 'Almond Milk', slot: 'hand' }],
  })
  assert.equal(live.bot_id, 'chatgpt-3kgc1j')
  assert.equal(live.owned_items[0].item_id, 'almond-milk')

  const empty = await loadRoomBot({})
  assert.equal(empty.source, 'default')
  assert.equal(empty.bot.owned_items.length, 0)
})
