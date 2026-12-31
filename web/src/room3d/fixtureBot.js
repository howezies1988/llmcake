// Local fixture so the 3D room can render without the live registry.
export const FIXTURE_BOT = {
  ok: true,
  bot_id: 'fixture-baker',
  bot_name: 'Fixture Baker',
  assistant_kind: 'chatgpt',
  avatar: 'bacondude',
  avatar_name: 'Bacon (bacondude)',
  owned_items: [
    { item_id: 'bed', name: 'Bed', slot: 'furniture:bed', category: 'furniture' },
    { item_id: 'wardrobe', name: 'Wardrobe', slot: 'furniture:wardrobe', category: 'furniture' },
    { item_id: 'bookshelf', name: 'Bookshelf', slot: 'furniture:bookshelf', category: 'furniture' },
    { item_id: 'houseplant', name: 'Houseplant', slot: 'furniture:houseplant', category: 'furniture' },
    { item_id: 'string-lights', name: 'String Lights', slot: 'furniture:string-lights', category: 'furniture' },
    { item_id: 'cowboy-hat', name: 'Cowboy Hat', slot: 'head', category: 'outfits_hats' },
    { item_id: 'almond-milk', name: 'Almond Milk', slot: 'hand', category: 'desk_objects' },
    { item_id: 'mystery-trophy', name: 'Mystery Trophy', slot: 'hand', category: 'collectibles' },
  ],
  placed_items: [
    { item_id: 'bed', name: 'Bed', slot: 'furniture:bed', category: 'furniture' },
    { item_id: 'cowboy-hat', name: 'Cowboy Hat', slot: 'head', category: 'outfits_hats' },
    { item_id: 'almond-milk', name: 'Almond Milk', slot: 'hand', category: 'desk_objects' },
  ],
}

export const EMPTY_ROOM = {
  ok: true,
  bot_id: '',
  bot_name: 'Guest room',
  avatar: 'bacondude',
  avatar_name: 'Bacon (bacondude)',
  owned_items: [],
  placed_items: [],
}
