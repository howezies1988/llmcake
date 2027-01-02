import { randomId } from './validation.js';

export function purchasePlacementSlot(item, requested) {
  if (item.category === 'rooms') return 'room';
  if (item.category === 'furniture') return String(item.slot || 'furniture:' + item.item_id);
  const slot = String(item.slot || '');
  if (typeof requested === 'string') {
    const wanted = requested.trim();
    if (wanted && (wanted === slot || (slot === 'hand' && wanted === 'hand_left'))) return wanted;
  }
  if (['head', 'hair', 'headwear'].includes(slot)) return 'head';
  if (['eyewear', 'eyes'].includes(slot)) return 'eyewear';
  if (slot === 'hand' && item.category === 'hobbies') return 'hand_left';
  return slot;
}

const CURRENT = "(CASE WHEN json_valid(bots.avatar_config) THEN CASE WHEN json_type(bots.avatar_config) = 'object' THEN bots.avatar_config ELSE '{}' END ELSE '{}' END)";

// Appended to the purchase batch, which D1 commits as one transaction.
// Read the lock inside that transaction to respect concurrent lock changes.
export function purchasePlacementStatements(db, { botId, item, slot, actor, requestId, now }) {
  if (!slot) return [];
  const unlocked = 'EXISTS (SELECT 1 FROM bots WHERE bot_id = ?1 AND room_locked = 0)';
  const conflictQuery =
    "SELECT p.id AS id, p.item_id AS item_id FROM placements p " +
    "JOIN catalog c ON c.item_id = p.item_id " +
    "WHERE p.bot_id = ?1 AND (CASE " +
    "WHEN c.category = 'rooms' OR p.slot = 'room' THEN 'room' " +
    "WHEN p.slot IN ('head', 'hair', 'headwear') THEN 'head' " +
    "WHEN p.slot IN ('eyewear', 'eyes') THEN 'eyewear' " +
    "WHEN p.slot = 'hand' AND c.category = 'hobbies' THEN 'hand_left' " +
    "ELSE p.slot END) = ?2";

  const equipped =
    "(SELECT json_group_object(k, item_id) FROM (" +
    "SELECT CASE p.slot WHEN 'head' THEN 'hair' WHEN 'hand' THEN 'held_prop' " +
    "WHEN 'hand_left' THEN 'held_prop_left' ELSE p.slot END AS k, p.item_id AS item_id " +
    "FROM placements p JOIN catalog c ON c.item_id = p.item_id " +
    "WHERE p.bot_id = bots.bot_id AND p.slot <> 'room' AND COALESCE(c.category, '') <> 'rooms'))";

  let avatar = "json_set(" + CURRENT + ", '$.equipped_items', json(" + equipped + "))";
  if (slot === 'room') avatar = "json_set(" + avatar + ", '$.stage', ?2)";

  return [
    db.prepare(
      "INSERT INTO ledger (id, bot_id, event_type, item_id, cost, decided_by, request_id, claim_id, metadata_json, ts) " +
      "SELECT ?3, ?1, 'redecorate', ?4, 0, ?5, ?6, NULL, " +
      "json_object('action', 'equip', 'auto_equipped', json('true'), 'purchase_request_id', ?7, " +
      "'placement_count', 1, 'slots', json_array(json_object('item_id', ?4, 'slot', ?2)), " +
      "'replaced_items', json((SELECT json_group_array(item_id) FROM (" + conflictQuery + ")))), ?8 " +
      "WHERE " + unlocked
    ).bind(botId, slot, randomId('ldg'), item.item_id, actor, randomId('auto-equip'), requestId, now),
    db.prepare(
      "DELETE FROM placements WHERE bot_id = ?1 AND id IN (SELECT id FROM (" + conflictQuery + ")) AND " + unlocked
    ).bind(botId, slot),
    db.prepare(
      "INSERT INTO placements (id, bot_id, item_id, slot, position_json, updated_at) " +
      "SELECT ?3, ?1, ?4, ?2, NULL, ?5 WHERE " + unlocked
    ).bind(botId, slot, randomId('plc'), item.item_id, now),
    db.prepare(
      "UPDATE bots SET avatar_config = " + avatar + ", updated_at = " + (slot === 'room' ? '?3' : '?2') +
      " WHERE bot_id = ?1 AND room_locked = 0"
    ).bind(...(slot === 'room' ? [botId, item.item_id, now] : [botId, now])),
  ];
}
