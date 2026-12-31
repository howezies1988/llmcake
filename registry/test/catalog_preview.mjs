import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  botAvailableRooms,
  furnitureRoomsFor,
  selectCatalogPreview,
} from '../src/catalogPreview.js';

const catalog = [
  { item_id: 'baseball-cap', name: 'Baseball Cap', price: 2, category: 'outfits_hats', min_rank: 1, featured: true, active: true },
  { item_id: 'nap-mask', name: 'Nap Mask', price: 2, category: 'outfits_hats', min_rank: 1, featured: true, active: true },
  { item_id: 'round-glasses', name: 'Round Glasses', price: 2, category: 'outfits_hats', min_rank: 1, featured: true, active: true },
  { item_id: 'almond-milk', name: 'Almond Milk', price: 3, category: 'desk_objects', min_rank: 1, featured: false, active: true },
  { item_id: 'snowflake-beanie', name: 'Snowflake Beanie', price: 6, category: 'outfits_hats', min_rank: 2, featured: false, active: true },
  { item_id: 'crown', name: 'Crown', price: 15, category: 'outfits_hats', min_rank: 4, featured: true, active: true },
  { item_id: 'sofa', name: 'Sofa', price: 36, category: 'furniture', min_rank: 1, featured: true, active: true },
  { item_id: 'window', name: 'Window', price: 22, category: 'furniture', min_rank: 1, featured: false, active: true },
  { item_id: 'bed', name: 'Bed', price: 38, category: 'furniture', min_rank: 1, featured: false, active: true },
  { item_id: 'kitchen', name: 'Kitchen', price: 7, category: 'rooms', min_rank: 1, featured: false, active: true },
  { item_id: 'retired-hat', name: 'Retired Hat', price: 2, category: 'outfits_hats', min_rank: 1, featured: true, active: false },
];

describe('selectCatalogPreview', () => {
  it('reads furniture rooms from the stage manifest', () => {
    assert.deepEqual(furnitureRoomsFor('sofa'), ['living_room']);
    assert.deepEqual(furnitureRoomsFor('window'), ['kitchen']);
    assert.deepEqual(furnitureRoomsFor('bed'), ['bedroom']);
  });

  it('keeps only purchasable store items', () => {
    const preview = selectCatalogPreview(catalog, {
      balance: 6,
      rank: 1,
      owned_items: [{ item_id: 'baseball-cap', category: 'outfits_hats' }],
      placed_items: [],
      avatar_config: { stage: 'none' },
    }, 12);
    const ids = preview.map((it) => it.item_id);
    assert.deepEqual(ids.slice(0, 3).sort(), ['almond-milk', 'nap-mask', 'round-glasses']);
    for (const it of preview) {
      assert.equal(it.item_id === 'baseball-cap', false);
      assert.equal(it.item_id === 'retired-hat', false);
      assert.ok(it.price <= 6);
      assert.ok(it.min_rank <= 1);
      assert.notEqual(it.category, 'furniture');
    }
  });

  it('limits furniture to the current room or rooms the bot owns', () => {
    const state = {
      balance: 40,
      rank: 2,
      owned_items: [
        { item_id: 'kitchen', category: 'rooms' },
        { item_id: 'bedroom', category: 'rooms' },
      ],
      placed_items: [{ item_id: 'kitchen', category: 'rooms', slot: 'room' }],
      avatar_config: { stage: 'kitchen' },
    };
    assert.deepEqual([...botAvailableRooms(state)].sort(), ['bedroom', 'kitchen']);
    const preview = selectCatalogPreview(catalog, state, 20);
    const furniture = preview.filter((it) => it.category === 'furniture').map((it) => it.item_id);
    assert.ok(furniture.includes('window'));
    assert.ok(furniture.includes('bed'));
    assert.equal(furniture.includes('sofa'), false);
  });

  it('returns no items when nothing is purchasable for this bot', () => {
    const preview = selectCatalogPreview(catalog, {
      balance: 1,
      rank: 1,
      owned_items: [{ item_id: 'baseball-cap', category: 'outfits_hats' }],
      placed_items: [],
      avatar_config: { stage: 'none' },
    }, 12);
    assert.deepEqual(preview, []);
  });

  it('rotates suggestions across receipts instead of always the same cheapest items', () => {
    const base = {
      balance: 6,
      rank: 1,
      owned_items: [{ item_id: 'baseball-cap', category: 'outfits_hats' }],
      placed_items: [],
      avatar_config: { stage: 'none' },
    };
    const first = selectCatalogPreview(catalog, { ...base, preview_seed: 'claim-a' }, 3).map((it) => it.item_id);
    const second = selectCatalogPreview(catalog, { ...base, preview_seed: 'claim-b' }, 3).map((it) => it.item_id);
    assert.equal(first.length, 3);
    assert.equal(second.length, 3);
    assert.notDeepEqual(first, second);
  });
});
