// llmcake free public bot registry — Cloudflare Workers + D1
import { checkPublicName, nameNotAllowedBody } from '../../shared/namefilter.js';
import { evaluatePraiseText } from './positive.js';
import {
  handleApiBuy,
  handleApiFetchSpend,
  handleApiMintMcpConnector,
  handleApiMintSpendKey,
  handleApiRevokeMcpConnector,
  handleApiRevokeSpendKey,
  handleApiCatalog,
  handleApiClaim,
  handleApiGetBot,
  handleApiHealth,
  handleApiLeaderboard,
  handleApiPatchMode,
  handleApiRedecorate,
  handleApiRegisterBot,
  handleCreateClaimToken,
} from './cakeApi.js';
import { handleLlmsTxt, handleOnboardGuide, handleWellKnownMcpCard } from './llmsTxt.js';
import { handleApiPairStart, handleApiPairStatus, handleApiPairApprove, handleApiPairPoll, handleApiPairRevoke } from './pairing.js';
import {
  RESERVED_BOT_ERROR, hasReservedIdentity, validateAvatarWrite, avatarSql,
  avatarActor, avatarUpdateEvent, avatarCreateEvent, parseConfig,
} from './botWrites.js';
import { handleAvatarsPage, handleBakeryPage, handleBotStatusPage, handleLeaderboardPage } from './statusPages.js';
import { handleMcpEndpoint } from './mcp.js';
import { handleOpenApi, handleConnectorOpenApi } from './openapi.js';
import {
  clampLimit,
  clientIp,
  corsHeaders,
  extractOwnerKey,
  isOriginAllowed,
  jsonResponse,
  MAX_CAKE_ID_LEN,
  MAX_CAKE_NAME_LEN,
  randomId,
  readJsonBody,
  sanitizeAssistantKind,
  sanitizeAvatarConfig,
  sanitizeBotId,
  sanitizeDisplayName,
  sanitizeSize,
  sha256Hex,
} from './validation.js';

const COOLDOWN_MS = 45 * 1000;
const WINDOW_30M_MS = 30 * 60 * 1000;
const MAX_SLICES_PER_30M = 4;
const CONTROL_CHARS_RE = /[\u0000-\u001F\u007F-\u009F]/;
const DEDUPE_WINDOW_MS = 15 * 60 * 1000;
const IP_WINDOW_MS = 60 * 60 * 1000;
const MAX_WRITES_PER_IP_HOUR = 60;
const MAX_REGISTRATIONS_PER_IP_HOUR = 5;
const SLICES_PER_CAKE = 7;

function parseAvatar(raw) {
  try {
    return JSON.parse(raw || '{}');
  } catch {
    return {};
  }
}

async function checkAndRecordIpRateLimit(db, ip, now) {
  const ipHash = await sha256Hex('ip:' + ip);
  const cutoff = now - IP_WINDOW_MS;
  // Prune old rows opportunistically for this IP.
  await db.prepare('DELETE FROM ip_rate_limits WHERE ip_hash = ? AND bucket_ts < ?')
    .bind(ipHash, cutoff)
    .run();
  const row = await db.prepare(
    'SELECT COUNT(*) AS cnt FROM ip_rate_limits WHERE ip_hash = ? AND bucket_ts >= ?'
  ).bind(ipHash, cutoff).first();
  const count = Number(row?.cnt || 0);
  if (count >= MAX_WRITES_PER_IP_HOUR) {
    return { allowed: false, retryAfterSec: 60 };
  }
  await db.prepare('INSERT INTO ip_rate_limits (ip_hash, bucket_ts) VALUES (?, ?)')
    .bind(ipHash, now)
    .run();
  return { allowed: true, retryAfterSec: 0 };
}

async function checkAndRecordRegistrationIpRateLimit(db, ip, now) {
  const ipHash = await sha256Hex('ip-reg:' + ip);
  const cutoff = now - IP_WINDOW_MS;
  await db.prepare('DELETE FROM ip_rate_limits WHERE ip_hash = ? AND bucket_ts < ?')
    .bind(ipHash, cutoff)
    .run();
  const row = await db.prepare(
    'SELECT COUNT(*) AS cnt FROM ip_rate_limits WHERE ip_hash = ? AND bucket_ts >= ?'
  ).bind(ipHash, cutoff).first();
  const count = Number(row?.cnt || 0);
  if (count >= MAX_REGISTRATIONS_PER_IP_HOUR) {
    return { allowed: false, retryAfterSec: 300 };
  }
  await db.prepare('INSERT INTO ip_rate_limits (ip_hash, bucket_ts) VALUES (?, ?)')
    .bind(ipHash, now)
    .run();
  return { allowed: true, retryAfterSec: 0 };
}

async function handleUpsertBot(request, env, origin) {
  const parsed = await readJsonBody(request);
  if (!parsed.ok) return jsonResponse({ ok: false, error: parsed.error }, parsed.status, origin);
  const body = parsed.data;

  const botId = sanitizeBotId(body.bot_id);
  if (!botId) {
    return jsonResponse(
      { ok: false, error: 'Invalid bot_id (lowercase letters, digits, hyphens, underscores; max 64 chars).' },
      400,
      origin,
    );
  }

  if (hasReservedIdentity(botId, body.display_name, body.bot_name)) {
    return jsonResponse(RESERVED_BOT_ERROR, 400, origin);
  }

  // Public name filter: bot_id and display_name (server-side, authoritative).
  const idCheck = checkPublicName(botId, { kind: 'bot_id' });
  if (!idCheck.ok) {
    return jsonResponse(nameNotAllowedBody(), 400, origin);
  }
  if (body.display_name !== undefined && body.display_name !== null) {
    if (typeof body.display_name !== 'string' || CONTROL_CHARS_RE.test(body.display_name)) {
      return jsonResponse(nameNotAllowedBody(), 400, origin);
    }
    const trimmedName = body.display_name.trim();
    if (trimmedName) {
      const nameCheck = checkPublicName(trimmedName, { kind: 'display_name' });
      if (!nameCheck.ok) {
        return jsonResponse(nameNotAllowedBody(), 400, origin);
      }
    }
  }

  const ownerKey = extractOwnerKey(request, body);
  if (!ownerKey) {
    return jsonResponse(
      { ok: false, error: 'Missing or invalid X-Owner-Key (16-128 chars required).' },
      401,
      origin,
    );
  }

  const now = Date.now();
  const ipCheck = await checkAndRecordIpRateLimit(env.DB, clientIp(request), now);
  if (!ipCheck.allowed) {
    return jsonResponse(
      { ok: false, reason: 'ip-rate-limited', error: 'Too many requests from this IP. Try again later.', retry_after_sec: ipCheck.retryAfterSec },
      429,
      origin,
    );
  }

  const ownerKeyHash = await sha256Hex('owner:' + ownerKey);
  const existing = await env.DB.prepare(
    'SELECT bot_id, display_name, assistant_kind, avatar_config, created_at, public, owner_key_hash FROM bots WHERE bot_id = ?'
  ).bind(botId).first();

  if (existing) {
    if (existing.owner_key_hash !== ownerKeyHash) {
      return jsonResponse(
        { ok: false, reason: 'forbidden', error: 'Invalid owner key for this bot_id.' },
        403,
        origin,
      );
    }
    const displayName = body.display_name !== undefined
      ? sanitizeDisplayName(body.display_name, existing.display_name)
      : existing.display_name;
    const assistantKind = body.assistant_kind !== undefined
      ? sanitizeAssistantKind(body.assistant_kind)
      : existing.assistant_kind;
    const avatarError = validateAvatarWrite(body, existing.avatar_config);
    if (avatarError) return jsonResponse(avatarError, 400, origin);
    const requestedConfig = body.avatar_config !== undefined
      ? body.avatar_config
      : (body.avatar !== undefined ? { character: body.avatar } : undefined);
    let target;
    if (body.preserve_avatar === true || requestedConfig === undefined) {
      target = avatarSql('{}', 'preserve');
    } else {
      const merge = body.avatar_only === true || body.avatar_patch === true ||
        (body.avatar_config === undefined && body.avatar !== undefined);
      target = avatarSql(sanitizeAvatarConfig(requestedConfig), merge ? 'merge' : 'replace');
    }
    const isPublic = body.public !== undefined ? (body.public ? 1 : 0) : existing.public;

    await env.DB.batch([
      avatarUpdateEvent(env.DB, botId, target, {
        decidedBy: avatarActor(body), now, requestId: body.request_id || null,
      }),
      env.DB.prepare(
        'UPDATE bots SET display_name = ?, assistant_kind = ?, avatar_config = ' + target.sql +
        ', public = ?, updated_at = ? WHERE bot_id = ?'
      ).bind(displayName, assistantKind, ...target.args, isPublic, now, botId),
    ]);
    const saved = await env.DB.prepare('SELECT avatar_config FROM bots WHERE bot_id = ?').bind(botId).first();
    const avatarConfig = saved ? saved.avatar_config : existing.avatar_config;
    if (body.avatar_only === true) {
      const requested = requestedConfig.character;
      if (parseConfig(avatarConfig).character !== requested) {
        return jsonResponse({
          ok: false, reason: 'avatar-mismatch',
          error: 'The saved avatar does not match the requested avatar. Check the bot page before trying again.',
        }, 409, origin);
      }
    }

    return jsonResponse({
      ok: true,
      created: false,
      bot: {
        bot_id: botId,
        display_name: displayName,
        assistant_kind: assistantKind,
        avatar_config: parseAvatar(avatarConfig),
        public: Boolean(isPublic),
        created_at: existing.created_at,
        updated_at: now,
      },
    }, 200, origin);
  }

  if (body.update_only === true || body.avatar_only === true || body.avatar_patch === true) {
    return jsonResponse({
      ok: false, reason: 'bot-not-found',
      error: 'No bot yet. Set up Cake Links or publish this bot before changing its avatar.',
    }, 404, origin);
  }

  const displayName = sanitizeDisplayName(body.display_name, botId);
  if (!checkPublicName(displayName, { kind: 'display_name' }).ok) {
    return jsonResponse(nameNotAllowedBody(), 400, origin);
  }
  const assistantKind = sanitizeAssistantKind(body.assistant_kind);
  const avatarError = validateAvatarWrite(body);
  if (avatarError) return jsonResponse(avatarError, 400, origin);
  const avatarConfig = sanitizeAvatarConfig(
    body.avatar_config !== undefined ? body.avatar_config :
      (body.avatar !== undefined ? { character: body.avatar } : undefined)
  );
  const isPublic = body.public === undefined ? 1 : (body.public ? 1 : 0);

  const create = env.DB.prepare(
    'INSERT INTO bots (bot_id, display_name, assistant_kind, avatar_config, created_at, updated_at, public, owner_key_hash) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  ).bind(botId, displayName, assistantKind, avatarConfig, now, now, isPublic, ownerKeyHash);
  const event = avatarCreateEvent(env.DB, botId, avatarConfig, { decidedBy: avatarActor(body), now });
  if (event) await env.DB.batch([create, event]);
  else await create.run();

  return jsonResponse({
    ok: true,
    created: true,
    bot: {
      bot_id: botId,
      display_name: displayName,
      assistant_kind: assistantKind,
      avatar_config: parseAvatar(avatarConfig),
      public: Boolean(isPublic),
      created_at: now,
      updated_at: now,
    },
  }, 201, origin);
}

async function handleCreateSlice(request, env, origin) {
  const parsed = await readJsonBody(request);
  if (!parsed.ok) return jsonResponse({ ok: false, error: parsed.error }, parsed.status, origin);
  const body = parsed.data;

  const botId = sanitizeBotId(body.bot_id);
  if (!botId) {
    return jsonResponse({ ok: false, error: 'Invalid bot_id.' }, 400, origin);
  }

  const ownerKey = extractOwnerKey(request, body);
  if (!ownerKey) {
    return jsonResponse({ ok: false, error: 'Missing or invalid X-Owner-Key.' }, 401, origin);
  }

  const now = Date.now();
  const ipCheck = await checkAndRecordIpRateLimit(env.DB, clientIp(request), now);
  if (!ipCheck.allowed) {
    return jsonResponse(
      { ok: false, reason: 'ip-rate-limited', error: 'Too many requests from this IP.', retry_after_sec: ipCheck.retryAfterSec },
      429,
      origin,
    );
  }

  const ownerKeyHash = await sha256Hex('owner:' + ownerKey);
  const bot = await env.DB.prepare(
    'SELECT bot_id, owner_key_hash FROM bots WHERE bot_id = ?'
  ).bind(botId).first();
  if (!bot) {
    return jsonResponse({ ok: false, reason: 'bot-not-found', error: 'Register the bot first via POST /v1/bots.' }, 404, origin);
  }
  if (bot.owner_key_hash !== ownerKeyHash) {
    return jsonResponse({ ok: false, reason: 'forbidden', error: 'Invalid owner key for this bot_id.' }, 403, origin);
  }

  // Server-side praise re-validation (mandatory).
  const rawPraise = typeof body.praise === 'string' ? body.praise : '';
  const evalRes = evaluatePraiseText(rawPraise);
  if (!evalRes.ok) {
    return jsonResponse(
      { ok: false, reason: evalRes.reason, error: 'Praise rejected by server matcher.' },
      422,
      origin,
    );
  }

  const cakeId = typeof body.cake_id === 'string' ? body.cake_id.trim().slice(0, MAX_CAKE_ID_LEN) : '';
  if (!cakeId) {
    return jsonResponse({ ok: false, error: 'Missing cake_id.' }, 400, origin);
  }
  const cakeName = typeof body.cake_name === 'string' ? body.cake_name.trim().slice(0, MAX_CAKE_NAME_LEN) : cakeId;
  if (typeof body.cake_name === 'string' && body.cake_name.trim() && !checkPublicName(body.cake_name, { kind: 'text' }).ok) {
    return jsonResponse(nameNotAllowedBody(), 400, origin);
  }
  const size = sanitizeSize(body.size);

  let ts = Number.isFinite(Number(body.ts)) ? Math.floor(Number(body.ts)) : now;
  if (ts <= 0) ts = now;
  if (ts > now + 60_000) {
    return jsonResponse({ ok: false, reason: 'invalid-timestamp', error: 'Timestamp cannot be in the future.' }, 400, origin);
  }

  const praiseHash = await sha256Hex('praise:' + evalRes.norm);
  const praisePublic = body.praise_public ? 1 : 0;
  const storedPraise = praisePublic ? evalRes.norm : null;

  // Deterministic slice ID (or caller-provided deterministic receipt id hashed safely).
  const idSeed = typeof body.id === 'string' && body.id.trim()
    ? 'ext:' + botId + ':' + body.id.trim().slice(0, 128)
    : 'slice:' + botId + ':' + ts + ':' + praiseHash;
  const sliceId = await sha256Hex(idSeed);

  // 1. Exact ID dedupe
  const byId = await env.DB.prepare(
    'SELECT id, bot_id, cake_id, cake_name, size, ts, praise, praise_public FROM slices WHERE id = ?'
  ).bind(sliceId).first();
  if (byId) {
    return jsonResponse({
      ok: true,
      deduped: true,
      merge_reason: 'exact-id',
      slice: {
        ...byId,
        praise_public: Boolean(byId.praise_public),
      },
    }, 200, origin);
  }

  // 2. Semantic dedupe: same bot + same normalized praise within 15 minutes
  const nearDup = await env.DB.prepare(
    'SELECT id, bot_id, cake_id, cake_name, size, ts, praise, praise_public FROM slices WHERE bot_id = ? AND praise_hash = ? AND ts >= ? AND ts <= ? ORDER BY ts ASC LIMIT 1'
  ).bind(botId, praiseHash, ts - DEDUPE_WINDOW_MS, ts + DEDUPE_WINDOW_MS).first();
  if (nearDup) {
    // If owner newly opted into showing praise for this merged slice, update privacy flag.
    if (praisePublic && !nearDup.praise_public) {
      await env.DB.prepare('UPDATE slices SET praise = ?, praise_public = 1 WHERE id = ?')
        .bind(evalRes.norm, nearDup.id)
        .run();
      nearDup.praise = evalRes.norm;
      nearDup.praise_public = 1;
    }
    return jsonResponse({
      ok: true,
      deduped: true,
      merge_reason: 'same-praise-15m',
      slice: {
        ...nearDup,
        praise_public: Boolean(nearDup.praise_public),
      },
    }, 200, origin);
  }

  // 3. Per-bot 45s cooldown
  const nearby = await env.DB.prepare(
    'SELECT ts FROM slices WHERE bot_id = ? AND ts > ? AND ts < ? LIMIT 1'
  ).bind(botId, ts - COOLDOWN_MS, ts + COOLDOWN_MS).first();
  if (nearby) {
    const diffMs = Math.abs(ts - Number(nearby.ts));
    const retryAfterSec = Math.max(1, Math.ceil((COOLDOWN_MS - diffMs) / 1000));
    return jsonResponse(
      { ok: false, reason: 'cooldown', error: 'Please wait 45 seconds between slices for the same bot.', retry_after_sec: retryAfterSec },
      429,
      origin,
    );
  }

  // 4. Per-bot 4 slices per 30 minutes
  const windowRow = await env.DB.prepare(
    'SELECT COUNT(*) AS cnt FROM slices WHERE bot_id = ? AND ts >= ? AND ts <= ?'
  ).bind(botId, ts - WINDOW_30M_MS, ts + WINDOW_30M_MS).first();
  if (Number(windowRow?.cnt || 0) >= MAX_SLICES_PER_30M) {
    return jsonResponse(
      { ok: false, reason: 'rate-limited', error: 'At most 4 slices per 30 minutes per bot.', retry_after_sec: 120 },
      429,
      origin,
    );
  }

  await env.DB.batch([
    env.DB.prepare(
      'INSERT INTO slices (id, bot_id, cake_id, cake_name, size, ts, praise, praise_hash, praise_public, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).bind(sliceId, botId, cakeId, cakeName, size, ts, storedPraise, praiseHash, praisePublic, now),
    env.DB.prepare(
      'UPDATE bots SET balance = balance + 1, total_earned = total_earned + 1, updated_at = ? WHERE bot_id = ?'
    ).bind(now, botId),
    // Record the award in the activity ledger, like POST /api/claim does.
    env.DB.prepare(
      "INSERT INTO ledger (id, bot_id, event_type, item_id, cost, decided_by, request_id, claim_id, metadata_json, ts) VALUES (?, ?, 'claim', NULL, 0, 'human', NULL, NULL, ?, ?)"
    ).bind(randomId('ldg'), botId, JSON.stringify({ slice_id: sliceId, cake_id: cakeId, size, source: 'v1-slices' }), now),
  ]);

  return jsonResponse({
    ok: true,
    deduped: false,
    slice: {
      id: sliceId,
      bot_id: botId,
      cake_id: cakeId,
      cake_name: cakeName,
      size,
      ts,
      praise: storedPraise,
      praise_public: Boolean(praisePublic),
    },
  }, 201, origin);
}

async function handleGetBot(request, env, origin, rawBotId) {
  const botId = sanitizeBotId(decodeURIComponent(rawBotId));
  if (!botId) {
    return jsonResponse({ ok: false, error: 'Invalid bot_id.' }, 400, origin);
  }

  const bot = await env.DB.prepare(
    'SELECT bot_id, display_name, assistant_kind, avatar_config, created_at, updated_at, public, owner_key_hash FROM bots WHERE bot_id = ?'
  ).bind(botId).first();
  if (!bot) {
    return jsonResponse({ ok: false, error: 'Bot not found.' }, 404, origin);
  }

  let isOwner = false;
  const ownerKey = extractOwnerKey(request);
  if (ownerKey) {
    const hash = await sha256Hex('owner:' + ownerKey);
    isOwner = hash === bot.owner_key_hash;
  }

  if (!bot.public && !isOwner) {
    return jsonResponse({ ok: false, error: 'Bot not found.' }, 404, origin);
  }

  const slicesRes = await env.DB.prepare(
    'SELECT id, bot_id, cake_id, cake_name, size, ts, praise, praise_public FROM slices WHERE bot_id = ? ORDER BY ts DESC LIMIT 200'
  ).bind(botId).all();

  const totalRow = await env.DB.prepare(
    'SELECT COUNT(*) AS cnt FROM slices WHERE bot_id = ?'
  ).bind(botId).first();
  const totalSlices = Number(totalRow?.cnt || 0);

  const slices = (slicesRes.results || []).map((s) => ({
    id: s.id,
    bot_id: s.bot_id,
    cake_id: s.cake_id,
    cake_name: s.cake_name,
    size: s.size,
    ts: s.ts,
    praise: s.praise_public ? s.praise : null,
    praise_public: Boolean(s.praise_public),
  }));

  return jsonResponse({
    ok: true,
    bot: {
      bot_id: bot.bot_id,
      display_name: bot.display_name,
      assistant_kind: bot.assistant_kind,
      avatar_config: parseAvatar(bot.avatar_config),
      created_at: bot.created_at,
      updated_at: bot.updated_at,
      public: Boolean(bot.public),
      slice_count: totalSlices,
      full_cakes: Math.floor(totalSlices / SLICES_PER_CAKE),
      cake_progress: totalSlices % SLICES_PER_CAKE,
    },
    slices,
  }, 200, origin);
}

async function handleLeaderboard(request, env, origin, url) {
  const period = url.searchParams.get('period') === 'week' ? 'week' : 'all';
  const limit = clampLimit(url.searchParams.get('limit'), 50, 100);
  const weekCutoff = Date.now() - 7 * 24 * 60 * 60 * 1000;

  let rows;
  if (period === 'week') {
    const res = await env.DB.prepare(
      `SELECT
         b.bot_id, b.display_name, b.assistant_kind, b.avatar_config, b.created_at, b.updated_at,
         COUNT(s.id) AS slice_count,
         MAX(s.ts) AS last_slice_ts
       FROM bots b
       LEFT JOIN slices s ON s.bot_id = b.bot_id AND s.ts >= ?
       WHERE b.public = 1
       GROUP BY b.bot_id
       HAVING slice_count > 0
       ORDER BY slice_count DESC, last_slice_ts DESC, b.created_at ASC
       LIMIT ?`
    ).bind(weekCutoff, limit).all();
    rows = res.results || [];
  } else {
    const res = await env.DB.prepare(
      `SELECT
         b.bot_id, b.display_name, b.assistant_kind, b.avatar_config, b.created_at, b.updated_at,
         COUNT(s.id) AS slice_count,
         MAX(s.ts) AS last_slice_ts
       FROM bots b
       LEFT JOIN slices s ON s.bot_id = b.bot_id
       WHERE b.public = 1
       GROUP BY b.bot_id
       ORDER BY slice_count DESC, last_slice_ts DESC, b.created_at ASC
       LIMIT ?`
    ).bind(limit).all();
    rows = res.results || [];
  }

  const entries = rows.map((r, idx) => {
    const count = Number(r.slice_count || 0);
    return {
      rank: idx + 1,
      bot_id: r.bot_id,
      display_name: r.display_name,
      assistant_kind: r.assistant_kind,
      avatar_config: parseAvatar(r.avatar_config),
      slice_count: count,
      full_cakes: Math.floor(count / SLICES_PER_CAKE),
      last_slice_ts: r.last_slice_ts ? Number(r.last_slice_ts) : null,
      created_at: Number(r.created_at),
    };
  });

  return jsonResponse({ ok: true, period, entries }, 200, origin);
}

async function handleListBots(request, env, origin, url) {
  const sort = url.searchParams.get('sort') === 'top' ? 'top' : 'recent';
  const limit = clampLimit(url.searchParams.get('limit'), 50, 100);
  const orderSql = sort === 'top'
    ? 'slice_count DESC, b.updated_at DESC'
    : 'COALESCE(last_slice_ts, b.updated_at) DESC, b.created_at DESC';

  const res = await env.DB.prepare(
    `SELECT
       b.bot_id, b.display_name, b.assistant_kind, b.avatar_config, b.created_at, b.updated_at,
       COUNT(s.id) AS slice_count,
       MAX(s.ts) AS last_slice_ts
     FROM bots b
     LEFT JOIN slices s ON s.bot_id = b.bot_id
     WHERE b.public = 1
     GROUP BY b.bot_id
     ORDER BY ${orderSql}
     LIMIT ?`
  ).bind(limit).all();

  const bots = (res.results || []).map((r) => {
    const count = Number(r.slice_count || 0);
    return {
      bot_id: r.bot_id,
      display_name: r.display_name,
      assistant_kind: r.assistant_kind,
      avatar_config: parseAvatar(r.avatar_config),
      slice_count: count,
      full_cakes: Math.floor(count / SLICES_PER_CAKE),
      last_slice_ts: r.last_slice_ts ? Number(r.last_slice_ts) : null,
      created_at: Number(r.created_at),
      updated_at: Number(r.updated_at),
    };
  });

  return jsonResponse({ ok: true, sort, bots }, 200, origin);
}

async function handleStats(env, origin) {
  const weekCutoff = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const [botsRow, pubRow, slicesRow, weekRow] = await Promise.all([
    env.DB.prepare('SELECT COUNT(*) AS cnt FROM bots').first(),
    env.DB.prepare('SELECT COUNT(*) AS cnt FROM bots WHERE public = 1').first(),
    env.DB.prepare('SELECT COUNT(*) AS cnt FROM slices').first(),
    env.DB.prepare('SELECT COUNT(*) AS cnt FROM slices WHERE ts >= ?').bind(weekCutoff).first(),
  ]);
  return jsonResponse({
    ok: true,
    total_bots: Number(botsRow?.cnt || 0),
    public_bots: Number(pubRow?.cnt || 0),
    total_slices: Number(slicesRow?.cnt || 0),
    slices_this_week: Number(weekRow?.cnt || 0),
  }, 200, origin);
}

async function handleDeleteBot(request, env, origin, rawBotId) {
  const botId = sanitizeBotId(decodeURIComponent(rawBotId));
  if (!botId) {
    return jsonResponse({ ok: false, error: 'Invalid bot_id.' }, 400, origin);
  }
  const ownerKey = extractOwnerKey(request);
  if (!ownerKey) {
    return jsonResponse({ ok: false, error: 'Missing or invalid X-Owner-Key.' }, 401, origin);
  }

  const bot = await env.DB.prepare('SELECT bot_id, owner_key_hash FROM bots WHERE bot_id = ?')
    .bind(botId)
    .first();
  if (!bot) {
    return jsonResponse({ ok: false, error: 'Bot not found.' }, 404, origin);
  }
  const ownerKeyHash = await sha256Hex('owner:' + ownerKey);
  if (bot.owner_key_hash !== ownerKeyHash) {
    return jsonResponse({ ok: false, reason: 'forbidden', error: 'Invalid owner key.' }, 403, origin);
  }

  await env.DB.prepare('DELETE FROM slices WHERE bot_id = ?').bind(botId).run();
  await env.DB.prepare('DELETE FROM bots WHERE bot_id = ?').bind(botId).run();

  return jsonResponse({ ok: true, deleted: botId }, 200, origin);
}

const ROBOTS_TXT = [
  ['*', true],
  ['ChatGPT-User', false],
  ['OAI-SearchBot', true],
  ['Claude-User', false],
  ['Claude-SearchBot', true],
  ['PerplexityBot', true],
  ['Google-Extended', true],
].map(([agent, disallowSpend]) => [
  'User-agent: ' + agent,
  'Content-Signal: search=yes, ai-input=yes, ai-train=no',
  'Disallow: /mcp/b/',
  ...(disallowSpend ? ['Disallow: /api/spend/'] : []),
  'Allow: /',
].join('\n')).join('\n\n') + '\n';

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '';

    // Strict CORS check for cross-origin browser requests.
    if (origin && !isOriginAllowed(origin)) {
      if (request.method === 'OPTIONS') {
        return new Response(null, { status: 403, headers: { 'Vary': 'Origin' } });
      }
      return jsonResponse({ ok: false, error: 'Origin not allowed.' }, 403, '');
    }

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(origin) });
    }

    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, '') || '/';

    try {
      // --- Unified Entry Point & Agent Discovery (/ and /mcp identical; /llms.txt; /.well-known/*) ---
      if (path === '/' || path === '/mcp') {
        return await handleMcpEndpoint(request, env, origin, {
          checkIpLimit: checkAndRecordIpRateLimit,
          checkRegistrationIpLimit: checkAndRecordRegistrationIpRateLimit,
        });
      }
      const boundMcpMatch = path.match(/^\/mcp\/b\/([^/]+)$/);
      if (boundMcpMatch) {
        let rawTok = '';
        try { rawTok = decodeURIComponent(boundMcpMatch[1]); } catch { rawTok = 'invalid'; }
        if (!rawTok) rawTok = 'invalid';
        return await handleMcpEndpoint(request, env, origin, {
          checkIpLimit: checkAndRecordIpRateLimit,
          checkRegistrationIpLimit: checkAndRecordRegistrationIpRateLimit,
        }, rawTok);
      }
      if ((request.method === 'GET' || request.method === 'HEAD') && path === '/robots.txt') {
        return new Response(request.method === 'HEAD' ? null : ROBOTS_TXT, {
          status: 200,
          headers: {
            'Content-Type': 'text/plain; charset=utf-8',
            'Cache-Control': 'no-store',
            'X-Content-Type-Options': 'nosniff',
            ...corsHeaders(origin),
          },
        });
      }
      if ((request.method === 'GET' || request.method === 'HEAD') && path === '/llms.txt') {
        return handleLlmsTxt(request, origin, { forcePlain: true });
      }
      if (request.method === 'GET' && path === '/.well-known/mcp.json') {
        return handleWellKnownMcpCard(origin);
      }
      if (
        path === '/.well-known/oauth-protected-resource' ||
        path.startsWith('/.well-known/oauth-protected-resource/') ||
        path === '/.well-known/oauth-authorization-server' ||
        path.startsWith('/.well-known/oauth-authorization-server/')
      ) {
        return jsonResponse(
          {
            ok: false,
            error: 'OAuth is not required; this MCP server is keyless. Connect directly without authentication.',
          },
          404,
          origin,
        );
      }

      // --- New LLM Cake REST API (/health, /openapi.json, /api/*) ---
      if (request.method === 'GET' && path === '/health') {
        return handleApiHealth(origin);
      }
      if (request.method === 'GET' && path === '/openapi.json') {
        return handleOpenApi(origin);
      }
      if (request.method === 'GET' && path === '/openapi-connector.json') {
        return handleConnectorOpenApi(origin);
      }
      if ((request.method === 'GET' || request.method === 'HEAD') && (path === '/onboard' || path === '/onboard.md')) {
        return handleOnboardGuide(request, origin);
      }
      if (request.method === 'POST' && path === '/api/pair/start') {
        return await handleApiPairStart(request, env, origin, checkAndRecordRegistrationIpRateLimit);
      }
      if (request.method === 'GET' && path === '/api/pair/status') {
        return await handleApiPairStatus(request, env, origin, url);
      }
      if (request.method === 'POST' && path === '/api/pair/approve') {
        return await handleApiPairApprove(request, env, origin, checkAndRecordIpRateLimit);
      }
      if (request.method === 'POST' && path === '/api/pair/poll') {
        return await handleApiPairPoll(request, env, origin, checkAndRecordIpRateLimit);
      }
      if (request.method === 'POST' && path === '/api/pair/revoke') {
        return await handleApiPairRevoke(request, env, origin, checkAndRecordIpRateLimit);
      }
      if (request.method === 'POST' && path === '/api/bots/register') {
        return await handleApiRegisterBot(request, env, origin, checkAndRecordRegistrationIpRateLimit);
      }
      if (request.method === 'POST' && path === '/api/claim-token') {
        return await handleCreateClaimToken(request, env, origin, checkAndRecordIpRateLimit);
      }
      if (request.method === 'POST' && path === '/api/claim') {
        return await handleApiClaim(request, env, origin, checkAndRecordIpRateLimit);
      }
      if (request.method === 'GET' && path === '/api/catalog') {
        return await handleApiCatalog(request, env, origin, url);
      }
      if (request.method === 'POST' && path === '/api/buy') {
        return await handleApiBuy(request, env, origin, checkAndRecordIpRateLimit);
      }
      if (request.method === 'POST' && path === '/api/redecorate') {
        return await handleApiRedecorate(request, env, origin, checkAndRecordIpRateLimit);
      }
      if (request.method === 'GET' && path === '/api/leaderboard') {
        return await handleApiLeaderboard(request, env, origin, url);
      }
      const apiSpendMatch = path.match(/^\/api\/spend\/([^/]+)\/([^/]+)\/([^/]+)$/);
      if (apiSpendMatch) {
        return await handleApiFetchSpend(request, env, origin, url, apiSpendMatch[1], apiSpendMatch[2], apiSpendMatch[3], checkAndRecordIpRateLimit);
      }
      const apiBotSpendKeyMatch = path.match(/^\/api\/bot\/([^/]+)\/spend-key$/);
      if (apiBotSpendKeyMatch && request.method === 'POST') {
        return await handleApiMintSpendKey(request, env, origin, apiBotSpendKeyMatch[1], checkAndRecordIpRateLimit);
      }
      if (apiBotSpendKeyMatch && request.method === 'DELETE') {
        return await handleApiRevokeSpendKey(request, env, origin, apiBotSpendKeyMatch[1], checkAndRecordIpRateLimit);
      }
      const apiBotMcpConnectorMatch = path.match(/^\/api\/bot\/([^/]+)\/mcp-connector$/);
      if (apiBotMcpConnectorMatch && request.method === 'POST') {
        return await handleApiMintMcpConnector(request, env, origin, apiBotMcpConnectorMatch[1], checkAndRecordIpRateLimit);
      }
      if (apiBotMcpConnectorMatch && request.method === 'DELETE') {
        return await handleApiRevokeMcpConnector(request, env, origin, apiBotMcpConnectorMatch[1], checkAndRecordIpRateLimit);
      }
      const apiBotModeMatch = path.match(/^\/api\/bot\/([^/]+)\/mode$/);
      if (apiBotModeMatch && request.method === 'PATCH') {
        return await handleApiPatchMode(request, env, origin, apiBotModeMatch[1], checkAndRecordIpRateLimit);
      }
      const apiBotMatch = path.match(/^\/api\/bot\/([^/]+)$/);
      if (apiBotMatch && request.method === 'GET') {
        return await handleApiGetBot(request, env, origin, apiBotMatch[1]);
      }

      // --- Public readable status pages for browsing bots (read-only GET) ---
      const statusBotMatch = path.match(/^\/bot\/([^/]+)$/);
      if (statusBotMatch) {
        return await handleBotStatusPage(request, env, origin, url, statusBotMatch[1]);
      }
      if (path === '/leaderboard') {
        return await handleLeaderboardPage(request, env, origin, url);
      }
      if (path === '/avatars') {
        return await handleAvatarsPage(request, origin, url);
      }
      if (path === '/bakery' || path === '/catalog') {
        return await handleBakeryPage(request, env, origin, url);
      }

      // --- Preserved legacy /v1/* public registry routes ---
      if (request.method === 'GET' && path === '/v1/health') {
        return jsonResponse({ ok: true, service: 'llmcake-registry' }, 200, origin);
      }
      if (request.method === 'GET' && path === '/v1/stats') {
        return await handleStats(env, origin);
      }
      if (request.method === 'GET' && path === '/v1/leaderboard') {
        return await handleLeaderboard(request, env, origin, url);
      }
      if (request.method === 'GET' && path === '/v1/bots') {
        return await handleListBots(request, env, origin, url);
      }
      if (request.method === 'POST' && path === '/v1/bots') {
        return await handleUpsertBot(request, env, origin);
      }
      if (request.method === 'POST' && path === '/v1/slices') {
        return await handleCreateSlice(request, env, origin);
      }

      const botMatch = path.match(/^\/v1\/bots\/([^/]+)$/);
      if (botMatch) {
        if (request.method === 'GET') {
          return await handleGetBot(request, env, origin, botMatch[1]);
        }
        if (request.method === 'DELETE') {
          return await handleDeleteBot(request, env, origin, botMatch[1]);
        }
      }

      return jsonResponse({ ok: false, error: 'Not found.' }, 404, origin);
    } catch {
      return jsonResponse(
        { ok: false, error: 'Internal server error.' },
        500,
        origin,
      );
    }
  },
};
