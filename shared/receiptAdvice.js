// Shared receipt advice: ignore same-slot swap leftovers, mix shop suggestions,
// and pick a savings or collection goal from owned items, catalog, and theme.

const WEARABLE_SLOTS = new Set(['head', 'eyewear', 'hand', 'hand_left', 'neck', 'feet']);

export function wearableSlot(item) {
  if (!item) return '';
  const slot = String(item.slot || '');
  if (slot === 'hair' || slot === 'headwear') return 'head';
  if (slot === 'eyes') return 'eyewear';
  if (slot === 'hand' && item.category === 'hobbies') return 'hand_left';
  return WEARABLE_SLOTS.has(slot) ? slot : '';
}

function itemId(item) {
  return String((item && (item.item_id || item.id)) || '');
}

/** Unplaced wearables whose slot is already filled are swap leftovers, not a redecorate job. */
export function isSwapLeftover(item, placedItems) {
  const slot = wearableSlot(item);
  if (!slot) return false;
  const id = itemId(item);
  return (placedItems || []).some((placed) => placed && itemId(placed) !== id && wearableSlot(placed) === slot);
}

export function actionableUnplaced(ownedItems, placedItems) {
  const placedIds = new Set((placedItems || []).map((row) => itemId(row)).filter(Boolean));
  return (ownedItems || []).filter((item) => {
    const id = itemId(item);
    if (!id || placedIds.has(id)) return false;
    return !isSwapLeftover(item, placedItems);
  });
}

function seedNumber(seed) {
  const text = String(seed || '0');
  let hash = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function rotate(list, seed) {
  if (!list.length) return [];
  const start = seedNumber(seed) % list.length;
  return list.slice(start).concat(list.slice(0, start));
}

/** Mix categories and rotate by seed so consecutive receipts are not the same three cheap items. */
export function mixCatalogPreview(rows, seed, limit = 3) {
  const eligible = Array.isArray(rows) ? rows.slice() : [];
  const cap = Math.max(0, Math.floor(Number(limit) || 0));
  if (!eligible.length || cap === 0) return [];
  const groups = new Map();
  for (const row of eligible) {
    const category = String((row && row.category) || 'other');
    if (!groups.has(category)) groups.set(category, []);
    groups.get(category).push(row);
  }
  const categories = rotate([...groups.keys()].sort(), seed);
  const picked = [];
  const seen = new Set();
  for (const category of categories) {
    if (picked.length >= cap) break;
    const choice = rotate(groups.get(category) || [], seed + ':' + category)[0];
    const id = itemId(choice);
    if (!choice || !id || seen.has(id)) continue;
    seen.add(id);
    picked.push(choice);
  }
  for (const row of rotate(eligible, seed)) {
    if (picked.length >= cap) break;
    const id = itemId(row);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    picked.push(row);
  }
  return picked;
}

function comboItemIds(combo) {
  const seen = new Set();
  const out = [];
  const add = (ids) => {
    for (const id of ids || []) {
      if (!id || seen.has(id)) continue;
      seen.add(id);
      out.push(id);
    }
  };
  add(combo && combo.items);
  if (combo && combo.require) {
    add(combo.require.hat);
    add(combo.require.eyewear);
    add(combo.require.hand);
  }
  for (const group of (combo && combo.groups) || []) add(group.any);
  return out;
}

function cheapestRanked(ids, byId, owned, rankOk) {
  return (ids || [])
    .map((id) => byId.get(id))
    .filter((row) => row && rankOk(row) && !owned.has(itemId(row)))
    .sort((a, b) => Number(a.price) - Number(b.price) || itemId(a).localeCompare(itemId(b)))[0] || null;
}

function ownedNames(ids, byId, owned) {
  return (ids || []).filter((id) => owned.has(id)).map((id) => (byId.get(id) && byId.get(id).name) || id);
}

/** Progress for one named combo: owned pieces, missing slot picks, and cost. */
export function comboGoalProgress(combo, { ownedIds = [], catalog = [], rank = 1 } = {}) {
  if (!combo) return null;
  const owned = new Set(ownedIds || []);
  const byId = catalogById(catalog);
  const bakerRank = Math.max(1, Math.floor(Number(rank) || 1));
  const rankOk = (row) => row && (Number(row.min_rank) || 1) <= bakerRank && Number(row.price) > 0;
  const haveNames = [];
  const missing = [];

  if (combo.kind === 'outfit' && combo.require) {
    const slots = [
      { ids: combo.require.hat || [] },
      { ids: combo.require.eyewear || [], any: Boolean(combo.require.eyewear_any) },
      { ids: combo.require.hand || [] },
    ];
    for (const slot of slots) {
      const ownedSlot = slot.any
        ? [...owned].filter((id) => {
          const row = byId.get(id);
          return row && (row.slot === 'eyewear' || row.slot === 'eyes');
        })
        : (slot.ids || []).filter((id) => owned.has(id));
      if (ownedSlot.length) {
        haveNames.push(...ownedNames(ownedSlot, byId, owned));
        continue;
      }
      const next = slot.any
        ? cheapestRanked([...byId.keys()].filter((id) => {
          const row = byId.get(id);
          return row && (row.slot === 'eyewear' || row.slot === 'eyes');
        }), byId, owned, rankOk)
        : cheapestRanked(slot.ids, byId, owned, rankOk);
      if (next) missing.push(next);
    }
    const total = slots.filter((slot) => slot.any || (slot.ids && slot.ids.length)).length;
    return {
      combo,
      have: haveNames,
      missing,
      ownedCount: total - missing.length,
      total,
      complete: missing.length === 0 && total > 0,
    };
  }

  const ids = comboItemIds(combo);
  const need = combo.kind === 'owned' && combo.count ? combo.count : ids.length;
  const ownedHere = ids.filter((id) => owned.has(id));
  haveNames.push(...ownedNames(ownedHere, byId, owned));
  for (const id of ids) {
    if (ownedHere.length + missing.length >= need) break;
    if (owned.has(id)) continue;
    const row = byId.get(id);
    if (row && rankOk(row)) missing.push(row);
  }
  missing.sort((a, b) => Number(a.price) - Number(b.price) || itemId(a).localeCompare(itemId(b)));
  return {
    combo,
    have: haveNames,
    missing,
    ownedCount: Math.min(ownedHere.length, need),
    total: need,
    complete: ownedHere.length >= need && need > 0,
  };
}

export function closestComboGoal(opts = {}) {
  const owned = new Set(opts.ownedIds || []);
  const rooms = new Set((opts.rooms || []).filter((room) => room && room !== 'none'));
  let best = null;
  for (const combo of opts.combos || []) {
    const progress = comboGoalProgress(combo, opts);
    if (!progress || progress.complete || progress.total <= 0) continue;
    if (!progress.missing.length) continue;
    let score = progress.ownedCount / progress.total;
    if (progress.ownedCount > 0) score += 2;
    if (rooms.has(combo.room_affinity)) score += 1;
    if (combo.id === 'garden_elf' || combo.id === 'diner_shift') score += 0.2;
    if (!best || score > best.score) best = { ...progress, score };
  }
  return best;
}

function comboGoalText(progress) {
  const name = progress.combo.name || 'this set';
  const have = progress.have.length ? progress.have.join(', ') : 'nothing yet';
  const missing = progress.missing
    .slice(0, 3)
    .map((row) => `${row.name || itemId(row)} (${Number(row.price)} slices)`)
    .join(', ');
  return `${name}: have ${have}. Still need ${missing}.`;
}

/** Prefer missing combo pieces, then fill with the mixed purchasable preview. */
export function steerPreviewTowardCombo(rows, missingIds, seed, limit = 3) {
  const eligible = Array.isArray(rows) ? rows.slice() : [];
  const cap = Math.max(0, Math.floor(Number(limit) || 0));
  const want = new Set(missingIds || []);
  const picked = [];
  const seen = new Set();
  for (const row of eligible) {
    if (picked.length >= cap) break;
    const id = itemId(row);
    if (!id || !want.has(id) || seen.has(id)) continue;
    seen.add(id);
    picked.push(row);
  }
  for (const row of mixCatalogPreview(eligible, seed, cap)) {
    if (picked.length >= cap) break;
    const id = itemId(row);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    picked.push(row);
  }
  return picked;
}

function roomLabel(room) {
  if (room === 'living_room') return 'living room';
  return String(room || 'room').replace(/_/g, ' ');
}

function catalogById(catalog) {
  const map = new Map();
  for (const row of catalog || []) {
    const id = itemId(row);
    if (id) map.set(id, row);
  }
  return map;
}

/**
 * Pick plain-language goals from data already on the bot:
 * a savings target for room furniture, plus the closest named combo.
 */
export function pickReceiptGoal({
  balance = 0,
  rank = 1,
  catalog = [],
  ownedIds = [],
  rooms = [],
  theme = '',
  combos = [],
} = {}) {
  const wallet = Math.max(0, Math.floor(Number(balance) || 0));
  const bakerRank = Math.max(1, Math.floor(Number(rank) || 1));
  const owned = new Set(ownedIds || []);
  const roomList = [...new Set((rooms || []).filter((room) => room && room !== 'none'))];
  const rankOk = (row) => row && (Number(row.min_rank) || 1) <= bakerRank && Number(row.price) > 0;
  const parts = [];
  let kind = '';
  let itemIdOut = '';
  let slicesNeeded = 0;

  const furniture = (catalog || [])
    .filter((row) => row && row.category === 'furniture' && !owned.has(itemId(row)) && rankOk(row))
    .filter((row) => {
      const listed = Array.isArray(row.rooms) ? row.rooms : [];
      return roomList.some((room) => listed.includes(room));
    })
    .sort((a, b) => Number(a.price) - Number(b.price) || itemId(a).localeCompare(itemId(b)));

  if (furniture.length) {
    const target = furniture[0];
    const price = Number(target.price);
    const room = roomList.find((id) => (target.rooms || []).includes(id)) || roomList[0];
    const name = target.name || itemId(target);
    if (price > wallet) {
      slicesNeeded = price - wallet;
      parts.push(`Save ${slicesNeeded} more slice${slicesNeeded === 1 ? '' : 's'} for a ${name} in your ${roomLabel(room)}.`);
      kind = 'save';
    } else {
      parts.push(`You can buy a ${name} for your ${roomLabel(room)} (${price} slices).`);
      kind = 'buy';
    }
    itemIdOut = itemId(target);
  } else {
    const roomShop = (catalog || [])
      .filter((row) => row && row.category === 'rooms' && !owned.has(itemId(row)) && rankOk(row))
      .sort((a, b) => Number(a.price) - Number(b.price) || itemId(a).localeCompare(itemId(b)));
    if (!roomList.length && roomShop.length) {
      const target = roomShop[0];
      const price = Number(target.price);
      const name = target.name || itemId(target);
      if (price > wallet) {
        slicesNeeded = price - wallet;
        parts.push(`Save ${slicesNeeded} more slice${slicesNeeded === 1 ? '' : 's'} for a ${name}.`);
        kind = 'save';
      } else {
        parts.push(`You can buy a ${name} (${price} slices) and start decorating it.`);
        kind = 'buy';
      }
      itemIdOut = itemId(target);
    }
  }

  const combo = closestComboGoal({ balance, rank, catalog, ownedIds, rooms, theme, combos });
  const missingIds = combo ? combo.missing.map((row) => itemId(row)) : [];
  if (combo) {
    parts.push(comboGoalText(combo));
    if (!kind) kind = 'collect';
    if (!itemIdOut && missingIds.length) itemIdOut = missingIds[0];
  }

  if (!parts.length) return null;
  return {
    kind: kind || 'collect',
    text: parts.join(' '),
    item_id: itemIdOut,
    slices_needed: slicesNeeded,
    combo_id: combo ? combo.combo.id : '',
    combo_name: combo ? combo.combo.name : '',
    missing_ids: missingIds,
  };
}
