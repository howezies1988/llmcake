// Catalog preview for claim receipts and decision prompts.
// Suggestions must be items the bot can actually buy: active, unowned,
// affordable, and allowed by Baker Rank. Furniture is limited to the bot's
// current room and any rooms it already owns, using the stage manifest.
import stagesManifest from '../../data/stages/manifest.json' with { type: 'json' };
import { closestComboGoal, steerPreviewTowardCombo } from '../../shared/receiptAdvice.js';
import combosDoc from '../../data/combos.json' with { type: 'json' };

const FURNITURE_ROOMS = new Map();
for (const row of stagesManifest.furniture || []) {
  if (!row || typeof row.id !== 'string' || !Array.isArray(row.rooms)) continue;
  FURNITURE_ROOMS.set(row.id, row.rooms.filter((room) => typeof room === 'string' && room && room !== 'none'));
}

export function furnitureRoomsFor(itemId) {
  return FURNITURE_ROOMS.get(itemId) || [];
}

function addRoom(rooms, value) {
  if (typeof value === 'string' && value && value !== 'none') rooms.add(value);
}

/** Rooms the bot is in or already owns. Furniture outside this set is not suggested. */
export function botAvailableRooms(state = {}) {
  const rooms = new Set();
  addRoom(rooms, state.avatar_config && state.avatar_config.stage);
  addRoom(rooms, state.stage);
  for (const row of state.placed_items || []) {
    if (!row) continue;
    if (row.slot === 'room' || row.category === 'rooms') addRoom(rooms, row.item_id || row.id);
  }
  for (const row of state.owned_items || []) {
    if (!row) continue;
    if (row.category === 'rooms' || row.slot === 'room') addRoom(rooms, row.stage_id || row.item_id || row.id);
  }
  return rooms;
}

export function itemFitsAvailableRooms(item, rooms) {
  if (!item) return false;
  if ((item.category || '') !== 'furniture') return true;
  const listed = Array.isArray(item.rooms) && item.rooms.length
    ? item.rooms
    : furnitureRoomsFor(item.item_id || item.id);
  if (!listed.length || !rooms || rooms.size === 0) return false;
  return listed.some((room) => rooms.has(room));
}

export function isPurchasablePreviewItem(item, { ownedIds, balance, rank } = {}) {
  if (!item) return false;
  const id = item.item_id || item.id;
  if (!id || (ownedIds && ownedIds.has(id))) return false;
  if (item.active === 0 || item.active === false) return false;
  const price = Number(item.price);
  const minRank = Number(item.min_rank || 1);
  const wallet = Number(balance || 0);
  const bakerRank = Math.max(1, Number(rank || 1));
  if (!Number.isFinite(price) || price <= 0 || price > wallet) return false;
  if (!Number.isFinite(minRank) || bakerRank < minRank) return false;
  return true;
}

/**
 * Pick catalog rows the bot can buy right now.
 * Keeps the previous featured-then-price order after the filters.
 */
export function selectCatalogPreview(rows, state = {}, limit = 12) {
  const ownedIds = new Set((state.owned_items || []).map((row) => row && (row.item_id || row.id)).filter(Boolean));
  if (state.ownedIds instanceof Set) {
    for (const id of state.ownedIds) ownedIds.add(id);
  }
  const availableRooms = botAvailableRooms(state);
  const eligible = [];
  for (const row of rows || []) {
    if (!isPurchasablePreviewItem(row, { ownedIds, balance: state.balance, rank: state.rank })) continue;
    if (!itemFitsAvailableRooms(row, availableRooms)) continue;
    eligible.push(row);
  }
  eligible.sort((a, b) => {
    const featured = Number(Boolean(b.featured)) - Number(Boolean(a.featured));
    if (featured) return featured;
    const price = Number(a.price) - Number(b.price);
    if (price) return price;
    return String(a.item_id || a.id).localeCompare(String(b.item_id || b.id));
  });
  const cap = Math.max(0, Math.floor(Number(limit) || 0));
  const seed = state.preview_seed || state.claim_id || state.total_earned || state.bot_id || '0';
  const roomList = [...availableRooms];
  const combo = closestComboGoal({
    rank: state.rank,
    catalog: (rows || []).map((row) => ({
      ...row,
      id: row.item_id || row.id,
      rooms: row.category === 'furniture' ? furnitureRoomsFor(row.item_id || row.id) : row.rooms,
    })),
    ownedIds: [...ownedIds],
    rooms: roomList,
    theme: state.theme || (state.config && (state.config.season || state.config.theme)) || '',
    combos: Array.isArray(combosDoc.combos) ? combosDoc.combos : [],
  });
  const missingIds = combo ? combo.missing.map((row) => row.item_id || row.id) : [];
  return steerPreviewTowardCombo(eligible, missingIds, seed, cap);
}
