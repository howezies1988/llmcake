import { isKnownAvatar } from './avatars.js';
import { randomId } from './validation.js';

export const RESERVED_BOT_ERROR = {
  ok: false,
  reason: 'reserved-bot',
  error: '"default" is reserved. Choose a different bot_id and display name.',
};

export function hasReservedIdentity(botId, ...names) {
  const values = [botId === undefined || botId === null ? '' : String(botId), ...names];
  return values.some((v) => typeof v === 'string' && v.trim().toLowerCase() === 'default');
}

export function parseConfig(raw) {
  try {
    const v = typeof raw === 'string' ? JSON.parse(raw) : raw;
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  } catch {
    return {};
  }
}

function unknown(value) {
  return {
    ok: false,
    reason: 'unknown-avatar',
    error: 'Unknown avatar ' + String(JSON.stringify(value === undefined ? null : value)).slice(0, 160) + '. Use an exact avatar id from /avatars. No changes were saved.',
  };
}

export function validateAvatarWrite(body, existingConfig = '{}') {
  const existing = parseConfig(existingConfig).character;
  const check = (value) => {
    if (isKnownAvatar(value)) return null;
    // An existing older avatar may remain when other settings are updated.
    if (body.avatar_only !== true && typeof value === 'string' && value && value === existing) return null;
    return unknown(value);
  };
  if (body.avatar !== undefined) {
    const err = check(body.avatar);
    if (err) return err;
  }
  if (body.avatar_config !== undefined) {
    const cfg = body.avatar_config;
    if (!cfg || typeof cfg !== 'object' || Array.isArray(cfg)) {
      return { ok: false, reason: 'invalid-avatar-config', error: 'avatar_config must be an object. No changes were saved.' };
    }
    if (Object.prototype.hasOwnProperty.call(cfg, 'character')) {
      const err = check(cfg.character);
      if (err) return err;
    }
    if (new TextEncoder().encode(JSON.stringify(cfg)).length > 4096) {
      return { ok: false, reason: 'invalid-avatar-config', error: 'avatar_config is too large. No changes were saved.' };
    }
  }
  const cfg = body.avatar_config || {};
  if (body.avatar !== undefined && body.avatar_config !== undefined && cfg.character !== body.avatar) {
    return { ok: false, reason: 'conflicting-avatar', error: 'avatar and avatar_config.character must be the same avatar id. No changes were saved.' };
  }
  if (body.avatar_only === true && !isKnownAvatar(cfg.character !== undefined ? cfg.character : body.avatar)) {
    return unknown(cfg.character);
  }
  return null;
}

const CURRENT = "(CASE WHEN json_valid(avatar_config) THEN CASE WHEN json_type(avatar_config) = 'object' THEN avatar_config ELSE '{}' END ELSE '{}' END)";
const CURRENT_CHARACTER = "NULLIF(json_extract(" + CURRENT + ", '$.character'), '')";

export function avatarSql(nextJson, mode = 'replace') {
  if (mode === 'preserve') return { sql: 'avatar_config', args: [] };
  const next = parseConfig(nextJson);
  if (mode === 'merge') {
    let sql = CURRENT;
    const args = [];
    for (const key of ['style', 'character', 'stage', 'equipped_items', 'seed', 'profile_config']) {
      if (Object.prototype.hasOwnProperty.call(next, key)) {
        sql = "json_set(" + sql + ", '$." + key + "', json(?))";
        args.push(JSON.stringify(next[key]));
      }
    }
    return { sql, args };
  }
  if (mode === 'keep-character' || !Object.prototype.hasOwnProperty.call(next, 'character')) {
    return {
      sql: "(CASE WHEN " + CURRENT_CHARACTER + " IS NOT NULL THEN json_set(?, '$.character', " + CURRENT_CHARACTER + ") ELSE json_remove(?, '$.character') END)",
      args: [JSON.stringify(next), JSON.stringify(next)],
    };
  }
  return { sql: '?', args: [JSON.stringify(next)] };
}

export function avatarActor(body, fallback = 'human') {
  return ['agent', 'human', 'system'].includes(body.decided_by) ? body.decided_by : fallback;
}

// Must precede the bots update in the same atomic D1 batch.
export function avatarUpdateEvent(db, botId, target, { decidedBy = 'human', now = Date.now(), requestId = null } = {}) {
  const metadata = requestId
    ? "json_object('from', previous_character, 'to', next_character, 'request_id', ?)"
    : "json_object('from', previous_character, 'to', next_character)";
  return db.prepare(
    "INSERT INTO ledger (id, bot_id, event_type, item_id, cost, decided_by, request_id, claim_id, metadata_json, ts) " +
    "SELECT ?, bot_id, 'avatar', NULL, 0, ?, NULL, NULL, " + metadata + ", ? FROM (" +
    "SELECT bot_id, " + CURRENT_CHARACTER + " AS previous_character, " +
    "NULLIF(json_extract(" + target.sql + ", '$.character'), '') AS next_character " +
    "FROM bots WHERE bot_id = ?) WHERE previous_character IS NOT next_character"
  ).bind(
    randomId('ldg'), decidedBy,
    ...(requestId ? [String(requestId).slice(0, 128)] : []),
    now, ...target.args, botId,
  );
}

export function avatarCreateEvent(db, botId, configJson, { decidedBy = 'human', now = Date.now() } = {}) {
  const to = parseConfig(configJson).character;
  if (!to) return null;
  return db.prepare(
    "INSERT INTO ledger (id, bot_id, event_type, item_id, cost, decided_by, request_id, claim_id, metadata_json, ts) VALUES (?, ?, 'avatar', NULL, 0, ?, NULL, NULL, ?, ?)"
  ).bind(randomId('ldg'), botId, decidedBy, JSON.stringify({ from: null, to }), now);
}
