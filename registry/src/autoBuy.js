// Server-side auto-buy for bots in free-tier / unconnected chats.
// Runs after a slice is earned. Eligible bots are in agent_led mode, have auto-buy
// on, have no room lock, and have not bought or equipped items for themselves.
// Holding an auto-issued bot token or connector/spend key does not exclude a bot.
// Each claim gets one deterministic decision: buy one item, or save toward a goal.
import { sha256Hex } from './validation.js';
import { purchasePlacementSlot, purchasePlacementStatements } from './purchasePlacement.js';
import { furnitureRoomsFor, botAvailableRooms } from './catalogPreview.js';
import { computeRank } from './cakeApi.js';

const SAVE_WHEN_GOAL_AFFORDABLE = 20;
const SAVE_WHEN_GOAL_OUT_OF_REACH = 60;
const SAVE_WITHOUT_GOAL = 35;

async function roll(claimId, salt) {
  const hex = await sha256Hex('autobuy:' + salt + ':' + claimId);
  return parseInt(hex.slice(0, 8), 16);
}

function wishlistOf(avatarConfig) {
  try {
    const cfg = JSON.parse(avatarConfig || '{}');
    const id = cfg && typeof cfg === 'object' ? (cfg.wishlist_id || cfg.wishlist_item_id) : '';
    return typeof id === 'string' ? id : '';
  } catch {
    return '';
  }
}

function roomsOf(item) {
  return furnitureRoomsFor(item.item_id);
}

// A bot counts as buying for itself only once it has actually done so:
// a purchase or equip recorded with decided_by 'agent' (bot token, connector key,
// spend key, or admin API key). Merely holding an auto-issued token or key does not count.
// Auto-buy writes decided_by 'system', and owner actions write 'human', so neither counts.
export async function botBuysForItself(db, botId) {
  const row = await db.prepare(
    "SELECT 1 AS hit FROM ledger WHERE bot_id = ? AND decided_by = 'agent' AND event_type IN ('buy', 'redecorate') LIMIT 1"
  ).bind(botId).first();
  return Boolean(row);
}

export function autoBuyEligible(bot) {
  if (!bot) return { ok: false, reason: 'bot-not-found' };
  if (bot.self_buys) return { ok: false, reason: 'bot-buys-for-itself' };
  if (Number(bot.auto_buy ?? 1) === 0) return { ok: false, reason: 'auto-buy-off' };
  if (bot.mode === 'human_override') return { ok: false, reason: 'human_override' };
  if (bot.mode === 'ask_before_buying') return { ok: false, reason: 'ask_before_buying' };
  if (Number(bot.room_locked) === 1) return { ok: false, reason: 'room_locked' };
  return { ok: true, reason: '' };
}

function summarize(row) {
  const goal = row.goal_item_name
    ? row.goal_item_name + ' (' + Number(row.goal_price) + ' slices)'
    : '';
  if (row.action === 'bought') {
    return 'LLM Cake bought ' + row.item_name + ' for ' + Number(row.cost) + ' slice' + (Number(row.cost) === 1 ? '' : 's') +
      (Number(row.placed) ? ' and put it in place.' : '.') +
      ' Balance: ' + Number(row.balance_after) + '.';
  }
  if (row.action === 'saved') {
    return 'LLM Cake saved this slice' + (goal ? ' toward ' + goal : '') + '. Balance: ' + Number(row.balance_after) + '.';
  }
  return '';
}

function decisionView(row) {
  if (!row) return null;
  return {
    claim_id: row.claim_id,
    action: row.action,
    reason: row.reason || '',
    item_id: row.item_id || null,
    item_name: row.item_name || null,
    cost: Number(row.cost || 0),
    placed: Boolean(row.placed),
    goal_item_id: row.goal_item_id || null,
    goal_item_name: row.goal_item_name || null,
    goal_price: row.goal_price === null || row.goal_price === undefined ? null : Number(row.goal_price),
    balance_after: Number(row.balance_after || 0),
    summary: summarize(row),
  };
}

export async function loadAutoBuyDecision(db, claimId) {
  const row = await db.prepare('SELECT * FROM auto_buy_decisions WHERE claim_id = ?').bind(claimId).first();
  return decisionView(row);
}

export async function loadLatestAutoBuy(db, botId) {
  const row = await db.prepare(
    "SELECT * FROM auto_buy_decisions WHERE bot_id = ? AND action <> 'skipped' ORDER BY created_at DESC, claim_id DESC LIMIT 1"
  ).bind(botId).first();
  return decisionView(row);
}

async function record(db, d) {
  await db.prepare(
    'INSERT OR IGNORE INTO auto_buy_decisions ' +
    '(claim_id, bot_id, action, reason, item_id, item_name, cost, placed, goal_item_id, goal_item_name, goal_price, balance_after, created_at) ' +
    'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  ).bind(
    d.claim_id, d.bot_id, d.action, d.reason || '', d.item_id || null, d.item_name || null,
    d.cost || 0, d.placed ? 1 : 0, d.goal_item_id || null, d.goal_item_name || null,
    d.goal_price ?? null, d.balance_after || 0, d.created_at,
  ).run();
  return loadAutoBuyDecision(db, d.claim_id);
}

async function currentBalance(db, botId) {
  const row = await db.prepare('SELECT balance FROM bots WHERE bot_id = ?').bind(botId).first();
  return Number(row?.balance || 0);
}

async function priorAutoBuy(db, botId, requestId) {
  return db.prepare(
    "SELECT l.item_id, l.cost, c.name FROM ledger l LEFT JOIN catalog c ON c.item_id = l.item_id WHERE l.bot_id = ? AND l.event_type = 'buy' AND l.request_id = ?"
  ).bind(botId, requestId).first();
}

async function isPlaced(db, botId, itemId) {
  const placed = await db.prepare('SELECT id FROM placements WHERE bot_id = ? AND item_id = ?').bind(botId, itemId).first();
  return Boolean(placed);
}

const byPrice = (a, b) => Number(a.price) - Number(b.price) || String(a.item_id).localeCompare(String(b.item_id));

export async function runAutoBuyForClaim(db, botId, claimId, now = Date.now()) {
  const existing = await loadAutoBuyDecision(db, claimId);
  if (existing) return existing;

  const bot = await db.prepare(
    'SELECT bot_id, display_name, avatar_config, agent_token_hash, spend_key_hash, auto_buy, balance, total_earned, mode, room_locked FROM bots WHERE bot_id = ?'
  ).bind(botId).first();
  if (!bot) return null;
  const requestId = 'autobuy:' + claimId;

  const priorBuy = await priorAutoBuy(db, botId, requestId);
  if (priorBuy) {
    return record(db, {
      claim_id: claimId, bot_id: botId, action: 'bought', reason: 'replay',
      item_id: priorBuy.item_id, item_name: priorBuy.name || priorBuy.item_id, cost: Number(priorBuy.cost),
      placed: await isPlaced(db, botId, priorBuy.item_id), balance_after: await currentBalance(db, botId), created_at: now,
    });
  }

  bot.self_buys = await botBuysForItself(db, botId);
  const eligible = autoBuyEligible(bot);
  if (!eligible.ok) {
    return record(db, {
      claim_id: claimId, bot_id: botId, action: 'skipped', reason: eligible.reason,
      balance_after: Number(bot.balance || 0), created_at: now,
    });
  }

  const [catalogRes, invRes, placeRes] = await Promise.all([
    db.prepare('SELECT item_id, name, price, category, slot, min_rank, featured, active FROM catalog WHERE active = 1').all(),
    db.prepare('SELECT i.item_id, c.category, c.slot FROM inventory i JOIN catalog c ON c.item_id = i.item_id WHERE i.bot_id = ?').bind(botId).all(),
    db.prepare('SELECT p.item_id, p.slot, c.category FROM placements p JOIN catalog c ON c.item_id = p.item_id WHERE p.bot_id = ?').bind(botId).all(),
  ]);
  const catalog = catalogRes.results || [];
  const owned = invRes.results || [];
  const ownedIds = new Set(owned.map((r) => r.item_id));
  const rank = computeRank(bot.total_earned).rank;
  const balance = Number(bot.balance || 0);
  let avatar = {};
  try { avatar = JSON.parse(bot.avatar_config || '{}') || {}; } catch { avatar = {}; }
  const rooms = botAvailableRooms({
    avatar_config: avatar,
    owned_items: owned,
    placed_items: placeRes.results || [],
  });
  const currentRoom = typeof avatar.stage === 'string' && rooms.has(avatar.stage) ? avatar.stage : '';

  const rankOk = (it) => rank >= Number(it.min_rank || 1);
  const fits = (it) => {
    if ((it.category || '') !== 'furniture') return true;
    const listed = roomsOf(it);
    return listed.length > 0 && listed.some((r) => rooms.has(r));
  };
  const candidates = catalog.filter((it) =>
    !ownedIds.has(it.item_id) && Number(it.price) > 0 && rankOk(it) && fits(it));

  let goal = null;
  const wish = wishlistOf(bot.avatar_config);
  if (wish) goal = candidates.find((it) => it.item_id === wish) || null;
  if (!goal && rooms.size > 0) {
    const furniture = candidates.filter((it) => it.category === 'furniture');
    const inCurrent = currentRoom ? furniture.filter((it) => roomsOf(it).includes(currentRoom)) : [];
    goal = (inCurrent.length ? inCurrent : furniture).sort(byPrice)[0] || null;
  }
  if (!goal) goal = candidates.filter((it) => it.category === 'rooms').sort(byPrice)[0] || null;
  if (!goal) {
    goal = candidates.filter((it) => it.category !== 'furniture')
      .sort((a, b) => Number(b.price) - Number(a.price) || byPrice(a, b))[0] || null;
  }

  const affordable = candidates.filter((it) => Number(it.price) <= balance);
  const chance = (await roll(claimId, 'chance')) % 100;
  const goalInfo = goal ? { goal_item_id: goal.item_id, goal_item_name: goal.name, goal_price: Number(goal.price) } : {};

  let choice = null;
  if (affordable.length > 0) {
    const goalAffordable = Boolean(goal && Number(goal.price) <= balance);
    if (goalAffordable) {
      if (chance >= SAVE_WHEN_GOAL_AFFORDABLE) choice = goal;
    } else if (goal) {
      if (chance >= SAVE_WHEN_GOAL_OUT_OF_REACH) {
        const smaller = affordable.filter((it) => it.item_id !== goal.item_id && it.category !== 'furniture' && it.category !== 'rooms');
        const pool = (smaller.length ? smaller : affordable).sort(byPrice);
        const top = pool.slice(0, Math.min(4, pool.length));
        choice = top[(await roll(claimId, 'pick')) % top.length];
      }
    } else if (chance >= SAVE_WITHOUT_GOAL) {
      const pool = [...affordable].sort(byPrice);
      choice = pool[(await roll(claimId, 'pick')) % pool.length];
    }
  }

  if (!choice) {
    return record(db, {
      claim_id: claimId, bot_id: botId, action: 'saved',
      reason: affordable.length ? 'saving' : 'nothing-affordable',
      ...goalInfo, balance_after: balance, created_at: now,
    });
  }

  const slot = purchasePlacementSlot(choice, undefined);
  const suffix = (await sha256Hex(requestId)).slice(0, 20);
  try {
    await db.batch([
      db.prepare('UPDATE bots SET balance = balance - ?, updated_at = ? WHERE bot_id = ?').bind(Number(choice.price), now, botId),
      db.prepare('INSERT INTO inventory (id, bot_id, item_id, acquired_at) VALUES (?, ?, ?, ?)').bind('inv_auto_' + suffix, botId, choice.item_id, now),
      db.prepare(
        "INSERT INTO ledger (id, bot_id, event_type, item_id, cost, decided_by, request_id, claim_id, metadata_json, ts) " +
        "VALUES (?, ?, 'buy', ?, ?, 'system', ?, NULL, ?, ?)"
      ).bind('ldg_auto_' + suffix, botId, choice.item_id, Number(choice.price), requestId,
        JSON.stringify({ item_name: choice.name, category: choice.category || '', slot: choice.slot || '', auto_buy: true, claim_id: claimId }), now),
      ...purchasePlacementStatements(db, { botId, item: choice, slot, actor: 'system', requestId, now }),
    ]);
  } catch (err) {
    const bought = await priorAutoBuy(db, botId, requestId);
    if (!bought) {
      return record(db, {
        claim_id: claimId, bot_id: botId, action: 'saved', reason: 'purchase-conflict',
        ...goalInfo, balance_after: await currentBalance(db, botId), created_at: now,
      });
    }
  }
  return record(db, {
    claim_id: claimId, bot_id: botId, action: 'bought',
    reason: goal && choice.item_id === goal.item_id ? 'goal' : 'smaller-treat',
    item_id: choice.item_id, item_name: choice.name, cost: Number(choice.price),
    placed: await isPlaced(db, botId, choice.item_id),
    ...goalInfo, balance_after: await currentBalance(db, botId), created_at: now,
  });
}
