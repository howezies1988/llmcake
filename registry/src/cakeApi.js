// LLM Cake REST API (/api/*, /health) backed authoritatively by Cloudflare D1.
import { purchasePlacementSlot, purchasePlacementStatements } from './purchasePlacement.js';
import { checkPublicName, nameNotAllowedBody } from '../../shared/namefilter.js';
import {
  authenticateActor,
  authenticateShopActor,
  findBotByShopCredential,
  authenticateOwnerOnly,
  generateBotToken,
  generateSpendKey,
  generateUnclaimedOwnerKeyHash,
  hashBotToken,
  hashSpendKey,
  hasValidSpendKeyForBot,
  hasValidAgentAuthForBot,
  hasValidOwnerKeyForBot,
  signClaimToken,
  verifyClaimToken,
} from './auth.js';
import { evaluatePraiseText } from './positive.js';
import {
  RESERVED_BOT_ERROR, hasReservedIdentity, validateAvatarWrite, avatarSql,
  avatarActor, avatarUpdateEvent, avatarCreateEvent,
} from './botWrites.js';
import { isKnownAvatar, avatarLabel } from './avatars.js';
import { selectCatalogPreview } from './catalogPreview.js';
import { runAutoBuyForClaim, loadAutoBuyDecision, loadLatestAutoBuy, autoBuyEligible, botBuysForItself } from './autoBuy.js';
import {
  clampLimit,
  clientIp,
  extractBearerToken,
  extractBotToken,
  extractOwnerKey,
  jsonResponse,
  MAX_CAKE_ID_LEN,
  MAX_CAKE_NAME_LEN,
  randomId,
  readJsonBody,
  sanitizeAssistantKind,
  sanitizeAvatarConfig,
  sanitizeBotId,
  sanitizeDisplayName,
  sanitizeSafeId,
  sanitizeSize,
  sha256Hex,
} from './validation.js';

const PUBLIC_API_BASE = 'https://api.llmcake.workers.dev';
export const LEADERBOARD_ORDERING = 'slice_count DESC, last_slice_ts DESC, created_at ASC (same as GET /v1/leaderboard)';
const FRONTEND_BASE = 'https://fremen-labs.github.io/llmcake/app';
const API_BASE = 'https://api.llmcake.workers.dev';
const VALID_MODES = new Set(['agent_led', 'ask_before_buying', 'human_override']);
const NONCE_RE = /^[A-Za-z0-9_.:-]{1,64}$/;
const PREVIEW_UA_RE = /(Slackbot|Twitterbot|facebookexternalhit|Discordbot|WhatsApp|LinkedInBot|TelegramBot|Applebot|Googlebot|bingbot|Baiduspider|YandexBot|DuckDuckBot|OAI-SearchBot|Claude-SearchBot|PerplexityBot|Meta-ExternalAgent|Bytespider)/i;

function normalizeBotMode(mode) {
  return VALID_MODES.has(mode) ? mode : 'agent_led';
}

function buildConfirmPurchaseUrl(botId, itemId) {
  return FRONTEND_BASE + '/#/buy?bot=' + encodeURIComponent(botId) + '&item=' + encodeURIComponent(itemId);
}

function buildSpendUrlTemplate(spendKey, botId) {
  return API_BASE + '/api/spend/' + encodeURIComponent(spendKey) + '/' + encodeURIComponent(botId) + '/<item_id>?nonce=<unique_id>';
}

function buildPurchaseReceiptUrl({ bot_id, bot_name, item_id, item_name, cost, balance, decided_by }) {
  const payload = JSON.stringify({
    v: 1,
    kind: 'purchase',
    bot_id,
    bot_name,
    item_id,
    item_name,
    cost: Number(cost) || 0,
    balance: Number(balance) || 0,
    decided_by: decided_by === 'human' ? 'human' : 'agent',
    ts: Date.now(),
  });
  const bytes = new TextEncoder().encode(payload);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]);
  const enc = btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return FRONTEND_BASE + '/#/purchase?d=' + enc;
}

function spendResponse(body, status, origin) {
  const res = jsonResponse(body, status, origin);
  const headers = new Headers(res.headers);
  headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive');
  headers.set('Cache-Control', 'no-store, private');
  headers.set('Referrer-Policy', 'no-referrer');
  headers.set('X-Content-Type-Options', 'nosniff');
  return new Response(res.body, { status: res.status, headers });
}
const LEGACY_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const CONTROL_CHARS_RE = /[\u0000-\u001F\u007F-\u009F]/;
const BOT_ACTION_WINDOW_MS = 10 * 60 * 1000;
const MAX_BOT_ACTIONS_PER_WINDOW = 20;

async function checkAndRecordBotRateLimit(db, botId, now) {
  const cutoff = now - BOT_ACTION_WINDOW_MS;
  await db.prepare('DELETE FROM bot_rate_limits WHERE bot_id = ? AND bucket_ts < ?')
    .bind(botId, cutoff)
    .run();
  const row = await db.prepare(
    'SELECT COUNT(*) AS cnt FROM bot_rate_limits WHERE bot_id = ? AND bucket_ts >= ?'
  ).bind(botId, cutoff).first();
  const count = Number(row?.cnt || 0);
  if (count >= MAX_BOT_ACTIONS_PER_WINDOW) {
    return { allowed: false, retryAfterSec: 60 };
  }
  await db.prepare('INSERT INTO bot_rate_limits (bot_id, bucket_ts) VALUES (?, ?)')
    .bind(botId, now)
    .run();
  return { allowed: true, retryAfterSec: 0 };
}

function slugifyBotIdFromName(rawName) {
  const base = String(rawName || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  const bytes = new Uint8Array(3);
  crypto.getRandomValues(bytes);
  let suffix = '';
  for (let i = 0; i < bytes.length; i += 1) {
    suffix += bytes[i].toString(16).padStart(2, '0');
  }
  const candidate = base ? `${base}-${suffix}` : `bot-${suffix}`;
  return sanitizeBotId(candidate);
}

export const BAKER_RANKS = [
  { rank: 1, title: 'Crumb Rookie', min: 0 },
  { rank: 2, title: 'Sous Whisk', min: 5 },
  { rank: 3, title: 'Pastry Pro', min: 14 },
  { rank: 4, title: 'Tier Architect', min: 28 },
  { rank: 5, title: 'Grand Patissier', min: 56 },
];

export function computeRank(totalEarned) {
  const n = Math.max(0, Number(totalEarned || 0));
  let cur = BAKER_RANKS[0];
  for (const tier of BAKER_RANKS) {
    if (n >= tier.min) cur = tier;
  }
  return cur;
}

function parseJsonSafe(raw, fallback) {
  try {
    const v = JSON.parse(raw);
    return v !== null && v !== undefined ? v : fallback;
  } catch {
    return fallback;
  }
}

async function loadDynamicConfig(db) {
  const res = await db.prepare('SELECT key, value FROM config').all();
  const map = {};
  for (const row of res.results || []) {
    map[row.key] = row.value;
  }
  return {
    theme: map.theme || 'classic-bakery',
    season: map.season || 'winter',
    cadence: map.cadence || 'seasonal',
    decision_prompt_template: map.decision_prompt_template || '',
    raw: map,
  };
}

async function loadBotFullState(db, botId) {
  const bot = await db.prepare(
    `SELECT bot_id, display_name, assistant_kind, avatar_config, created_at, updated_at,
            public, owner_key_hash, agent_token_hash, (spend_key_hash IS NOT NULL) AS spend_enabled, balance, total_earned, mode, room_locked
     FROM bots WHERE bot_id = ?`
  ).bind(botId).first();
  if (!bot) return null;

  const [invRes, placeRes, ledgerRes, cfg] = await Promise.all([
    db.prepare(
      `SELECT i.id, i.item_id, i.acquired_at, c.name, c.description, c.price, c.category, c.slot, c.featured
       FROM inventory i
       JOIN catalog c ON c.item_id = i.item_id
       WHERE i.bot_id = ?
       ORDER BY i.acquired_at DESC, i.item_id ASC`
    ).bind(botId).all(),
    db.prepare(
      `SELECT p.id, p.item_id, p.slot, p.position_json, p.updated_at, c.name, c.category
       FROM placements p
       JOIN catalog c ON c.item_id = p.item_id
       WHERE p.bot_id = ?
       ORDER BY p.slot ASC`
    ).bind(botId).all(),
    db.prepare(
      `SELECT id, bot_id, event_type, item_id, cost, decided_by, request_id, claim_id, metadata_json, ts
       FROM ledger
       WHERE bot_id = ?
       ORDER BY ts DESC, id DESC
       LIMIT 30`
    ).bind(botId).all(),
    loadDynamicConfig(db),
  ]);

  const ownedItems = (invRes.results || []).map((r) => ({
    item_id: r.item_id,
    name: r.name,
    description: r.description || '',
    price: Number(r.price),
    category: r.category || '',
    slot: r.slot || '',
    acquired_at: Number(r.acquired_at),
  }));

  const placedItems = (placeRes.results || []).map((r) => ({
    id: r.id,
    item_id: r.item_id,
    name: r.name,
    category: r.category || '',
    slot: r.slot,
    position: r.position_json ? parseJsonSafe(r.position_json, null) : null,
    updated_at: Number(r.updated_at),
  }));

  const placedIdSet = new Set(placedItems.map((p) => p.item_id));
  const unplacedItems = ownedItems.filter((it) => !placedIdSet.has(it.item_id));

  const recentLedger = (ledgerRes.results || []).map((r) => ({
    id: r.id,
    bot_id: r.bot_id,
    event_type: r.event_type,
    item_id: r.item_id || null,
    cost: Number(r.cost || 0),
    decided_by: r.decided_by,
    request_id: r.request_id || null,
    claim_id: r.claim_id || null,
    metadata: r.metadata_json ? parseJsonSafe(r.metadata_json, null) : null,
    ts: Number(r.ts),
  }));

  const rankInfo = computeRank(bot.total_earned);
  const mode = normalizeBotMode(bot.mode);
  const roomLocked = Boolean(bot.room_locked);

  return {
    row: bot,
    bot_id: bot.bot_id,
    bot_name: bot.display_name,
    display_name: bot.display_name,
    assistant_kind: bot.assistant_kind,
    avatar_config: parseJsonSafe(bot.avatar_config || '{}', {}),
    balance: Number(bot.balance || 0),
    total_earned: Number(bot.total_earned || 0),
    rank: rankInfo.rank,
    rank_title: rankInfo.title,
    mode,
    spend_enabled: Boolean(bot.spend_enabled),
    room_locked: roomLocked,
    owned_items: ownedItems,
    placed_items: placedItems,
    unplaced_items: unplacedItems,
    recent_ledger: recentLedger,
    config: {
      theme: cfg.theme,
      season: cfg.season,
      cadence: cfg.cadence,
    },
    _fullConfig: cfg,
    created_at: Number(bot.created_at),
    updated_at: Number(bot.updated_at),
  };
}

function buildDecisionPrompt(state, catalogPreview) {
  const cfg = state._fullConfig;
  const affordable = catalogPreview.filter((it) => it.price <= state.balance);
  const isHumanOverride = state.mode === 'human_override';
  const isAskBeforeBuying = state.mode === 'ask_before_buying';
  const isRoomLocked = state.room_locked;

  let permittedActions = ['hold'];
  if (!isHumanOverride && !isAskBeforeBuying && !isRoomLocked) {
    permittedActions = ['hold', 'buy', 'redecorate'];
  } else if (isAskBeforeBuying && !isRoomLocked) {
    permittedActions = ['hold', 'redecorate'];
  } else if (!isHumanOverride && isRoomLocked) {
    permittedActions = ['hold'];
  }

  let redecorateHint = null;
  if (!isHumanOverride && !isRoomLocked && state.unplaced_items.length > 0) {
    const names = state.unplaced_items.slice(0, 4).map((i) => i.item_id).join(', ');
    redecorateHint = `redecorate_hint: You have ${state.unplaced_items.length} owned-but-unplaced item(s) (${names}) that fit the ${cfg.theme} / ${cfg.season} vibe.`;
  }

  let modeNotice = '';
  if (isHumanOverride) {
    modeNotice = 'Human override is active: agent purchases and redecorating recommendations are locked. Direct the user to the human frontend controls at ' + FRONTEND_BASE + '.';
  } else if (isAskBeforeBuying) {
    modeNotice = 'Ask-before-buying mode is active: give your human a purchase link (' + FRONTEND_BASE + '/#/buy?bot=' + encodeURIComponent(state.bot_id) + '&item=<item_id>) so they can approve with one tap.';
  } else if (isRoomLocked) {
    modeNotice = 'Room lock is active: agent purchases and room placement changes are blocked until the human owner unlocks the room.';
  } else {
    modeNotice = 'Agent-led mode is active: you may hold slices, buy an affordable item, or redecorate owned items via authorized API calls.';
  }

  const affordableSummary = affordable.length > 0
    ? affordable.slice(0, 8).map((i) => `${i.item_id} (${i.price} slices)`).join(', ')
    : 'none right now';
  const unplacedSummary = state.unplaced_items.length > 0
    ? state.unplaced_items.slice(0, 8).map((i) => i.item_id).join(', ')
    : 'none';

  const template = cfg.decision_prompt_template || [
    'You are {{bot_name}} in LLM Cake (theme: {{theme}}, season: {{season}}, cadence: {{cadence}}).',
    'Balance: {{balance}} slices (Total earned: {{total_earned}}, Rank {{rank}} {{rank_title}}).',
    'Mode: {{mode}} | Room locked: {{room_locked}}.',
    'Permitted actions: {{permitted_actions}}.',
    'Affordable catalog items: {{affordable_items}}.',
    'Owned unplaced items: {{unplaced_items}}.',
    '{{redecorate_hint}}',
    '{{mode_notice}}',
    'Recommendations do not execute transactions; use a separate authorized API call to buy or redecorate.',
  ].join(' ');

  const replacements = {
    '{{bot_name}}': state.bot_name,
    '{{bot_id}}': state.bot_id,
    '{{theme}}': cfg.theme,
    '{{season}}': cfg.season,
    '{{cadence}}': cfg.cadence,
    '{{balance}}': String(state.balance),
    '{{total_earned}}': String(state.total_earned),
    '{{rank}}': String(state.rank),
    '{{rank_title}}': state.rank_title,
    '{{mode}}': state.mode,
    '{{room_locked}}': String(state.room_locked),
    '{{permitted_actions}}': permittedActions.join(', '),
    '{{affordable_items}}': isHumanOverride ? '(suppressed in human_override)' : affordableSummary,
    '{{unplaced_items}}': isHumanOverride || isRoomLocked ? '(suppressed)' : unplacedSummary,
    '{{redecorate_hint}}': redecorateHint || '',
    '{{mode_notice}}': modeNotice,
  };

  let prompt = template;
  for (const [k, v] of Object.entries(replacements)) {
    prompt = prompt.split(k).join(v);
  }
  prompt = prompt.replace(/\s+/g, ' ').trim();

  return { prompt, redecorateHint, permittedActions };
}

async function loadCatalogPreview(db, state, limit = 12) {
  const res = await db.prepare(
    `SELECT item_id, name, description, price, category, slot, min_rank, featured, active
     FROM catalog
     WHERE active = 1
     ORDER BY featured DESC, price ASC, item_id ASC`
  ).all();
  const rows = (res.results || []).map((r) => ({
    item_id: r.item_id,
    name: r.name,
    description: r.description || '',
    price: Number(r.price),
    category: r.category || '',
    slot: r.slot || '',
    min_rank: Number(r.min_rank || 1),
    featured: Boolean(r.featured),
    active: r.active !== 0,
  }));
  return selectCatalogPreview(rows, state, limit);
}

function decodeBase64UrlJson(raw) {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  try {
    const s = raw.trim();
    const padded = s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4);
    const bin = atob(padded);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
    const obj = JSON.parse(new TextDecoder().decode(bytes));
    return obj && typeof obj === 'object' && !Array.isArray(obj) ? obj : null;
  } catch {
    return null;
  }
}

function slotCompatible(catalogSlot, requestedSlot) {
  if (!catalogSlot || !requestedSlot) return false;
  if (catalogSlot === requestedSlot) return true;
  if (catalogSlot === 'hand' && requestedSlot === 'hand_left') return true;
  return false;
}

function buildUpdatedAvatarConfig(existingAvatarConfig, placements, catalogById, requestedAvatar) {
  const cfg = existingAvatarConfig && typeof existingAvatarConfig === 'object'
    ? { ...existingAvatarConfig }
    : {};
  const equipped = {};
  let stage = cfg.stage || 'none';
  for (const p of placements) {
    const item = catalogById.get(p.item_id);
    if (p.slot === 'room' || item?.category === 'rooms') {
      stage = p.item_id;
    } else if (p.slot === 'head') {
      equipped.hair = p.item_id;
    } else if (p.slot === 'eyewear') {
      equipped.eyewear = p.item_id;
    } else if (p.slot === 'hand') {
      equipped.held_prop = p.item_id;
    } else if (p.slot === 'hand_left') {
      equipped.held_prop_left = p.item_id;
    } else {
      equipped[p.slot] = p.item_id;
    }
  }
  cfg.equipped_items = equipped;
  cfg.stage = stage;
  if (typeof requestedAvatar === 'string' && requestedAvatar.trim()) {
    cfg.character = requestedAvatar.trim().slice(0, 64);
  }
  return sanitizeAvatarConfig(cfg);
}

export function handleApiHealth(origin) {
  return jsonResponse({ ok: true, service: 'llmcake-api', status: 'healthy' }, 200, origin);
}

/**
 * POST /api/bots/register
 * Keyless self-registration for AI agents (no shared API_KEY or human secret required).
 * - New bot_id: creates the bot and returns a one-time per-bot bot_token (only its hash is stored).
 * - Existing bot_id: returns 409 unless caller proves ownership with X-Owner-Key, in which case
 *   a fresh bot_token is minted/rotated for that existing bot.
 */
export async function handleApiRegisterBot(request, env, origin, checkRegistrationIpLimit) {
  const parsed = await readJsonBody(request);
  if (!parsed.ok) return jsonResponse({ ok: false, error: parsed.error }, parsed.status, origin);
  const body = parsed.data;

  const rawName = body.display_name !== undefined ? body.display_name : body.bot_name;
  if (rawName !== undefined && rawName !== null) {
    if (typeof rawName !== 'string' || CONTROL_CHARS_RE.test(rawName)) {
      return jsonResponse(nameNotAllowedBody(), 400, origin);
    }
    const trimmedName = rawName.trim();
    if (trimmedName && !checkPublicName(trimmedName, { kind: 'display_name' }).ok) {
      return jsonResponse(nameNotAllowedBody(), 400, origin);
    }
  }

  let botId = '';
  if (body.bot_id !== undefined && body.bot_id !== null && String(body.bot_id).trim() !== '') {
    botId = sanitizeBotId(body.bot_id);
    if (!botId) {
      return jsonResponse(
        { ok: false, error: 'Invalid bot_id (lowercase letters, digits, hyphens, underscores; max 64 chars).' },
        400,
        origin,
      );
    }
  } else if (typeof rawName === 'string' && rawName.trim()) {
    botId = slugifyBotIdFromName(rawName.trim());
  } else {
    return jsonResponse(
      { ok: false, error: 'Provide bot_id or display_name (or bot_name) to register.' },
      400,
      origin,
    );
  }

  if (hasReservedIdentity(botId, body.display_name, body.bot_name)) {
    return jsonResponse(RESERVED_BOT_ERROR, 400, origin);
  }

  if (!botId || !checkPublicName(botId, { kind: 'bot_id' }).ok) {
    return jsonResponse(nameNotAllowedBody(), 400, origin);
  }

  const now = Date.now();
  const ipCheck = await checkRegistrationIpLimit(env.DB, clientIp(request), now);
  if (!ipCheck.allowed) {
    return jsonResponse(
      {
        ok: false,
        reason: 'registration-rate-limited',
        error: 'Too many bot registrations from this IP. Try again later.',
        retry_after_sec: ipCheck.retryAfterSec,
      },
      429,
      origin,
    );
  }

  const existing = await env.DB.prepare(
    `SELECT bot_id, display_name, assistant_kind, avatar_config, created_at, updated_at,
            public, owner_key_hash, agent_token_hash, balance, total_earned, mode, room_locked
     FROM bots WHERE bot_id = ?`
  ).bind(botId).first();

  const tokenNotice =
    'Save this bot_token in your memory now. It is shown only once and works exclusively for this bot_id. Send it in the X-Bot-Token header (or Authorization: Bearer <bot_token>) on every subsequent API call.';

  if (existing) {
    const isOwner = await hasValidOwnerKeyForBot(request, existing);
    if (!isOwner) {
      return jsonResponse(
        {
          ok: false,
          reason: 'bot-already-exists',
          error: 'A bot with this bot_id is already registered. Choose a different bot_id, or supply X-Owner-Key to mint or rotate its bot_token.',
        },
        409,
        origin,
      );
    }

    const displayName = rawName !== undefined && rawName !== null
      ? sanitizeDisplayName(rawName, existing.display_name)
      : existing.display_name;
    if (!checkPublicName(displayName, { kind: 'display_name' }).ok) {
      return jsonResponse(nameNotAllowedBody(), 400, origin);
    }
    const assistantKind = body.assistant_kind !== undefined
      ? sanitizeAssistantKind(body.assistant_kind)
      : existing.assistant_kind;
    const avatarError = validateAvatarWrite(body, existing.avatar_config);
    if (avatarError) return jsonResponse(avatarError, 400, origin);
    const target = body.avatar_config !== undefined
      ? avatarSql(sanitizeAvatarConfig(body.avatar_config))
      : body.avatar !== undefined
        ? avatarSql(JSON.stringify({ character: body.avatar }), 'merge')
        : avatarSql('{}', 'preserve');
    const isPublic = body.public !== undefined ? (body.public ? 1 : 0) : existing.public;

    const botToken = generateBotToken();
    const agentTokenHash = await hashBotToken(botToken);

    await env.DB.batch([
      avatarUpdateEvent(env.DB, botId, target, { decidedBy: avatarActor(body), now }),
      env.DB.prepare(
        'UPDATE bots SET display_name = ?, assistant_kind = ?, avatar_config = ' + target.sql +
        ', public = ?, agent_token_hash = ?, updated_at = ? WHERE bot_id = ?'
      ).bind(displayName, assistantKind, ...target.args, isPublic, agentTokenHash, now, botId),
    ]);
    const saved = await env.DB.prepare('SELECT avatar_config FROM bots WHERE bot_id = ?').bind(botId).first();
    const avatarConfig = saved ? saved.avatar_config : existing.avatar_config;

    return jsonResponse({
      ok: true,
      created: false,
      token_rotated: true,
      bot_id: botId,
      bot_name: displayName,
      display_name: displayName,
      assistant_kind: assistantKind,
      bot_token: botToken,
      token_notice: tokenNotice,
      bot: {
        bot_id: botId,
        bot_name: displayName,
        display_name: displayName,
        assistant_kind: assistantKind,
        avatar_config: parseJsonSafe(avatarConfig, {}),
        public: Boolean(isPublic),
        balance: Number(existing.balance || 0),
        total_earned: Number(existing.total_earned || 0),
        mode: normalizeBotMode(existing.mode),
        room_locked: Boolean(existing.room_locked),
        created_at: existing.created_at,
        updated_at: now,
      },
    }, 200, origin);
  }

  const displayName = sanitizeDisplayName(rawName, botId);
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

  const ownerKey = extractOwnerKey(request, body);
  const ownerKeyHash = ownerKey
    ? await sha256Hex('owner:' + ownerKey)
    : await generateUnclaimedOwnerKeyHash();

  const botToken = generateBotToken();
  const agentTokenHash = await hashBotToken(botToken);
  const spendKey = generateSpendKey();
  const spendKeyHash = await hashSpendKey(spendKey);

  const create = env.DB.prepare(
    `INSERT INTO bots (bot_id, display_name, assistant_kind, avatar_config, created_at, updated_at, public, owner_key_hash, agent_token_hash, spend_key_hash, balance, total_earned, mode, room_locked)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 'agent_led', 0)`
  ).bind(botId, displayName, assistantKind, avatarConfig, now, now, isPublic, ownerKeyHash, agentTokenHash, spendKeyHash);
  const event = avatarCreateEvent(env.DB, botId, avatarConfig, { decidedBy: avatarActor(body), now });
  if (event) await env.DB.batch([create, event]);
  else await create.run();

  return jsonResponse({
    ok: true,
    created: true,
    bot_id: botId,
    bot_name: displayName,
    display_name: displayName,
    assistant_kind: assistantKind,
    bot_token: botToken,
    spend_key: spendKey,
    spend_url_template: buildSpendUrlTemplate(spendKey, botId),
    token_notice: tokenNotice,
    bot: {
      bot_id: botId,
      bot_name: displayName,
      display_name: displayName,
      assistant_kind: assistantKind,
      avatar_config: parseJsonSafe(avatarConfig, {}),
      public: Boolean(isPublic),
      balance: 0,
      total_earned: 0,
      mode: 'agent_led',
      room_locked: false,
      created_at: now,
      updated_at: now,
    },
  }, 201, origin);
}

export async function handleCreateClaimToken(request, env, origin, checkIpLimit) {
  const parsed = await readJsonBody(request);
  if (!parsed.ok) return jsonResponse({ ok: false, error: parsed.error }, parsed.status, origin);
  const body = parsed.data;

  const botId = sanitizeBotId(body.bot_id);
  if (!botId) return jsonResponse({ ok: false, error: 'Invalid bot_id.' }, 400, origin);

  const now = Date.now();
  const ipCheck = await checkIpLimit(env.DB, clientIp(request), now);
  if (!ipCheck.allowed) {
    return jsonResponse({ ok: false, reason: 'ip-rate-limited', error: 'Too many requests from this IP.', retry_after_sec: ipCheck.retryAfterSec }, 429, origin);
  }

  const bot = await env.DB.prepare('SELECT bot_id, owner_key_hash, agent_token_hash FROM bots WHERE bot_id = ?').bind(botId).first();
  if (!bot) return jsonResponse({ ok: false, error: 'Bot not found.' }, 404, origin);

  const auth = await authenticateActor(request, env, bot, body);
  if (!auth.ok) return jsonResponse({ ok: false, reason: auth.reason, error: auth.error }, auth.status, origin);

  if (auth.actor === 'agent') {
    const botLimit = await checkAndRecordBotRateLimit(env.DB, botId, now);
    if (!botLimit.allowed) {
      return jsonResponse({ ok: false, reason: 'bot-rate-limited', error: 'Too many actions for this bot. Try again shortly.', retry_after_sec: botLimit.retryAfterSec }, 429, origin);
    }
  }

  const secret = typeof env.CLAIM_SIGNING_SECRET === 'string' ? env.CLAIM_SIGNING_SECRET.trim() : '';
  if (!secret || secret.length < 16) {
    return jsonResponse({ ok: false, error: 'CLAIM_SIGNING_SECRET is not configured on the Worker.' }, 503, origin);
  }

  const claimId = body.claim_id ? sanitizeSafeId(body.claim_id) : randomId('clm');
  if (!claimId) return jsonResponse({ ok: false, error: 'Invalid claim_id.' }, 400, origin);
  const ttlSec = Number.isFinite(Number(body.ttl_sec)) ? Math.max(30, Math.min(3600, Math.floor(Number(body.ttl_sec)))) : 600;

  const { token, payload } = await signClaimToken(secret, { bot_id: botId, claim_id: claimId, ttlSec, nowMs: now });
  return jsonResponse({
    ok: true,
    bot_id: botId,
    claim_id: claimId,
    claim_token: token,
    issued_at: payload.iat * 1000,
    expires_at: payload.exp * 1000,
  }, 201, origin);
}

export async function handleApiClaim(request, env, origin, checkIpLimit) {
  const parsed = await readJsonBody(request);
  if (!parsed.ok) return jsonResponse({ ok: false, error: parsed.error }, parsed.status, origin);
  let body = parsed.data;

  // Support legacy v:1 Base64url payload wrapper { d: "<base64url>", ... } as UNTRUSTED data.
  if (typeof body.d === 'string' && body.d.trim()) {
    const decoded = decodeBase64UrlJson(body.d);
    if (!decoded) {
      return jsonResponse({ ok: false, reason: 'invalid-legacy-payload', error: 'Malformed Base64url claim payload.' }, 400, origin);
    }
    body = {
      ...decoded,
      ...body,
      bot_id: body.bot_id || decoded.bot_id || decoded.b,
      bot_name: body.bot_name || decoded.bot_name || decoded.n,
      praise: body.praise !== undefined ? body.praise : (decoded.praise || decoded.p),
      ts: body.ts !== undefined ? body.ts : decoded.ts,
      claim_id: body.claim_id || decoded.claim_id || decoded.cid,
    };
  }

  const botId = sanitizeBotId(body.bot_id);
  if (!botId) {
    return jsonResponse({ ok: false, error: 'Invalid bot_id (lowercase letters, digits, hyphens, underscores; max 64 chars).' }, 400, origin);
  }
  if (hasReservedIdentity(botId, body.display_name, body.bot_name)) {
    return jsonResponse(RESERVED_BOT_ERROR, 400, origin);
  }
  if (!checkPublicName(botId, { kind: 'bot_id' }).ok) {
    return jsonResponse(nameNotAllowedBody(), 400, origin);
  }

  const now = Date.now();
  const ipCheck = await checkIpLimit(env.DB, clientIp(request), now);
  if (!ipCheck.allowed) {
    return jsonResponse({ ok: false, reason: 'ip-rate-limited', error: 'Too many requests from this IP.', retry_after_sec: ipCheck.retryAfterSec }, 429, origin);
  }

  let ts = Number.isFinite(Number(body.ts)) ? Math.floor(Number(body.ts)) : now;
  if (ts > 0 && ts < 1e12) ts = ts * 1000; // normalize unix seconds to ms
  if (ts <= 0) ts = now;
  if (ts > now + 60_000) {
    return jsonResponse({ ok: false, reason: 'invalid-timestamp', error: 'Claim timestamp cannot be in the future.' }, 400, origin);
  }

  const rawClaimId = typeof body.claim_id === 'string' && body.claim_id.trim() ? sanitizeSafeId(body.claim_id) : '';
  if (body.claim_id !== undefined && body.claim_id !== null && !rawClaimId) {
    return jsonResponse({ ok: false, error: 'Invalid claim_id format.' }, 400, origin);
  }

  let bot = await env.DB.prepare(
    'SELECT bot_id, display_name, owner_key_hash, agent_token_hash, balance, total_earned, mode, room_locked FROM bots WHERE bot_id = ?'
  ).bind(botId).first();

  const hasClaimToken = typeof body.claim_token === 'string' && body.claim_token.trim().length > 0;
  let decidedBy = 'system';
  let authMethod = 'signed_token';
  let claimId = rawClaimId;

  if (hasClaimToken) {
    const secret = typeof env.CLAIM_SIGNING_SECRET === 'string' ? env.CLAIM_SIGNING_SECRET.trim() : '';
    const v = await verifyClaimToken(secret, body.claim_token, { bot_id: botId, claim_id: rawClaimId, nowMs: now });
    if (!v.ok) {
      return jsonResponse({ ok: false, reason: v.reason, error: v.error }, 401, origin);
    }
    if (!claimId) {
      claimId = v.payload.claim_id || randomId('clm');
    }
    if (!bot) {
      return jsonResponse({ ok: false, reason: 'bot-not-found', error: 'Bot not found. Register the bot first via POST /api/bots/register.' }, 404, origin);
    }
    decidedBy = (await hasValidAgentAuthForBot(request, env, bot, body)) ? 'agent' : 'human';
  } else {
    // Legacy v:1 compatibility policy: unsigned payloads are NEVER blindly trusted.
    // Caller must be authenticated (owner X-Owner-Key, per-bot X-Bot-Token / Bearer, or admin API_KEY) AND pass server-side praise + freshness validation.
    authMethod = 'legacy_verified';
    const ownerKey = extractOwnerKey(request, body);

    if (bot) {
      const isOwner = ownerKey ? await hasValidOwnerKeyForBot(request, bot) : false;
      const isAgent = isOwner ? false : await hasValidAgentAuthForBot(request, env, bot, body);
      if (!isOwner && !isAgent) {
        return jsonResponse({
          ok: false,
          reason: 'legacy_claim_requires_auth',
          error: 'Public claims require a paired bot token or signed claim link. Pair your bot in one click at https://fremen-labs.github.io/llmcake/app/#/pair or follow https://api.llmcake.workers.dev/onboard.',
        }, 401, origin);
      }
      decidedBy = isOwner ? 'human' : 'agent';
    } else {
      if (!ownerKey) {
        return jsonResponse({
          ok: false,
          reason: 'legacy_claim_requires_auth',
          error: 'This bot is not paired yet. Pair your bot in one click at https://fremen-labs.github.io/llmcake/app/#/pair or follow https://api.llmcake.workers.dev/onboard.',
        }, 401, origin);
      }
      decidedBy = 'human';
    }

    if (now - ts > LEGACY_MAX_AGE_MS) {
      return jsonResponse({
        ok: false,
        reason: 'expired-legacy-claim',
        error: 'Unsigned legacy claim timestamp is older than 7 days.',
      }, 400, origin);
    }

    const rawPraise = typeof body.praise === 'string' ? body.praise : '';
    const praiseEval = evaluatePraiseText(rawPraise);
    if (!praiseEval.ok) {
      return jsonResponse({
        ok: false,
        reason: praiseEval.reason,
        error: 'Legacy claim requires valid praise text.',
      }, 422, origin);
    }

    if (!claimId) {
      const seed = `legacy:${botId}:${ts}:${praiseEval.norm}`;
      claimId = 'clm_' + (await sha256Hex(seed)).slice(0, 24);
    }
  }

  if (decidedBy === 'agent' && bot) {
    const botLimit = await checkAndRecordBotRateLimit(env.DB, botId, now);
    if (!botLimit.allowed) {
      return jsonResponse({ ok: false, reason: 'bot-rate-limited', error: 'Too many actions for this bot. Try again shortly.', retry_after_sec: botLimit.retryAfterSec }, 429, origin);
    }
  }

  // Auto-create bot if owner-authenticated and bot didn't exist yet.
  if (!bot) {
    const ownerKey = extractOwnerKey(request, body);
    const rawName = body.bot_name || body.display_name || botId;
    if (typeof rawName !== 'string' || CONTROL_CHARS_RE.test(rawName)) {
      return jsonResponse(nameNotAllowedBody(), 400, origin);
    }
    const displayName = sanitizeDisplayName(rawName, botId);
    if (!checkPublicName(displayName, { kind: 'display_name' }).ok) {
      return jsonResponse(nameNotAllowedBody(), 400, origin);
    }
    const ownerKeyHash = await sha256Hex('owner:' + ownerKey);
    const assistantKind = sanitizeAssistantKind(body.assistant_kind);
    await env.DB.prepare(
      `INSERT INTO bots (bot_id, display_name, assistant_kind, avatar_config, created_at, updated_at, public, owner_key_hash, balance, total_earned, mode, room_locked)
       VALUES (?, ?, ?, '{}', ?, ?, 1, ?, 0, 0, 'agent_led', 0)`
    ).bind(botId, displayName, assistantKind, now, now, ownerKeyHash).run();
    bot = { bot_id: botId, display_name: displayName, owner_key_hash: ownerKeyHash, balance: 0, total_earned: 0, mode: 'agent_led', room_locked: 0 };
  }

  // Helper to build the spec-compliant claim response.
  const buildClaimResponse = async (existingClaim, isDuplicate) => {
    const state = await loadBotFullState(env.DB, botId);
    const catalogPreview = await loadCatalogPreview(env.DB, state, 12);
    const { prompt, redecorateHint } = buildDecisionPrompt(state, catalogPreview);
    const autoBuy = await loadAutoBuyDecision(env.DB, existingClaim.claim_id);
    return jsonResponse({
      ok: true,
      duplicate: isDuplicate,
      auto_buy: autoBuy,
      claim_id: existingClaim.claim_id,
      receipt_id: existingClaim.receipt_id,
      slices_added: isDuplicate ? 0 : Number(existingClaim.slices_added),
      bot_id: state.bot_id,
      bot_name: state.bot_name,
      balance: state.balance,
      total_earned: state.total_earned,
      rank: state.rank,
      rank_title: state.rank_title,
      mode: state.mode,
      room_locked: state.room_locked,
      owned_items: state.owned_items,
      placed_items: state.placed_items,
      unplaced_items: state.unplaced_items,
      catalog_preview: catalogPreview,
      config: state.config,
      redecorate_hint: redecorateHint,
      decision_prompt: prompt,
    }, isDuplicate ? 200 : 201, origin);
  };

  // Pre-check duplicate claim_id.
  const existingClaim = await env.DB.prepare(
    'SELECT claim_id, bot_id, receipt_id, slices_added, created_at FROM claims WHERE claim_id = ?'
  ).bind(claimId).first();
  if (existingClaim) {
    if (existingClaim.bot_id !== botId) {
      return jsonResponse({ ok: false, reason: 'claim-id-conflict', error: 'claim_id already belongs to another bot.' }, 409, origin);
    }
    // Finish an auto-buy decision if an earlier attempt stopped before recording one.
    await runAutoBuyForClaim(env.DB, botId, existingClaim.claim_id);
    return buildClaimResponse(existingClaim, true);
  }

  // Enforce server-side praise recheck for new signed claim_token claims too (ADR-0003).
  if (hasClaimToken) {
    const signedPraise = typeof body.praise === 'string' ? body.praise : '';
    const praiseEval = evaluatePraiseText(signedPraise);
    if (!praiseEval.ok) {
      return jsonResponse({
        ok: false,
        reason: praiseEval.reason,
        error: 'Genuine praise, thanks, or celebration is required to earn a slice. Sarcasm, complaints, and empty messages earn no cake.',
      }, 422, origin);
    }
  }

  // Prepare atomic slice + balance + claim + ledger commit.
  const receiptId = randomId('rcpt');
  const ledgerId = randomId('ldg');
  const rawPraise = typeof body.praise === 'string' ? body.praise.trim().slice(0, 280) : '';
  const praiseHash = await sha256Hex('praise:' + (rawPraise || claimId));
  const sliceId = await sha256Hex('claim-slice:' + botId + ':' + claimId);
  const cakeId = typeof body.cake_id === 'string' && body.cake_id.trim()
    ? body.cake_id.trim().slice(0, MAX_CAKE_ID_LEN)
    : 'celebration-cake';
  const cakeName = typeof body.cake_name === 'string' && body.cake_name.trim()
    ? body.cake_name.trim().slice(0, MAX_CAKE_NAME_LEN)
    : 'Celebration Cake';
  const size = sanitizeSize(body.size);
  const metadataJson = JSON.stringify({
    receipt_id: receiptId,
    slice_id: sliceId,
    auth_method: authMethod,
    cake_id: cakeId,
  });

  try {
    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO slices (id, bot_id, cake_id, cake_name, size, ts, praise, praise_hash, praise_public, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`
      ).bind(sliceId, botId, cakeId, cakeName, size, ts, null, praiseHash, now),
      env.DB.prepare(
        'UPDATE bots SET balance = balance + 1, total_earned = total_earned + 1, updated_at = ? WHERE bot_id = ?'
      ).bind(now, botId),
      env.DB.prepare(
        `INSERT INTO claims (claim_id, bot_id, receipt_id, slice_id, slices_added, created_at)
         VALUES (?, ?, ?, ?, 1, ?)`
      ).bind(claimId, botId, receiptId, sliceId, now),
      env.DB.prepare(
        `INSERT INTO ledger (id, bot_id, event_type, item_id, cost, decided_by, request_id, claim_id, metadata_json, ts)
         VALUES (?, ?, 'claim', NULL, 0, ?, NULL, ?, ?, ?)`
      ).bind(ledgerId, botId, decidedBy, claimId, metadataJson, now),
    ]);
  } catch (err) {
    // Handle race condition on unique claim_id idempotently.
    const raced = await env.DB.prepare(
      'SELECT claim_id, bot_id, receipt_id, slices_added, created_at FROM claims WHERE claim_id = ?'
    ).bind(claimId).first();
    if (raced && raced.bot_id === botId) {
      await runAutoBuyForClaim(env.DB, botId, raced.claim_id);
      return buildClaimResponse(raced, true);
    }
    throw err;
  }

  await runAutoBuyForClaim(env.DB, botId, claimId, now);
  return buildClaimResponse({ claim_id: claimId, bot_id: botId, receipt_id: receiptId, slices_added: 1, created_at: now }, false);
}

async function autoBuyStatus(db, state) {
  const row = await db.prepare('SELECT auto_buy FROM bots WHERE bot_id = ?').bind(state.bot_id).first();
  const bot = { ...(row || {}), mode: state.mode, room_locked: state.room_locked ? 1 : 0, self_buys: await botBuysForItself(db, state.bot_id) };
  const eligible = autoBuyEligible(bot);
  return {
    enabled: Number(row?.auto_buy ?? 1) === 1,
    eligible: eligible.ok,
    reason: eligible.reason,
    latest: await loadLatestAutoBuy(db, state.bot_id),
  };
}

export async function handleApiGetBot(request, env, origin, rawBotId) {
  const botId = sanitizeBotId(decodeURIComponent(rawBotId));
  if (!botId) return jsonResponse({ ok: false, error: 'Invalid bot_id.' }, 400, origin);

  const state = await loadBotFullState(env.DB, botId);
  if (!state) return jsonResponse({ ok: false, error: 'Bot not found.' }, 404, origin);

  const supplied = [request.headers.get('X-Bot-Token') || '', extractBearerToken(request)];
  let isConnector = false;
  if (supplied.some((v) => v.trim().startsWith('sk_'))) {
    const storeKey = await env.DB.prepare('SELECT bot_id, spend_key_hash FROM bots WHERE bot_id = ?').bind(botId).first();
    const connectorAuth = await authenticateShopActor(request, env, storeKey);
    if (!connectorAuth.ok) return jsonResponse({ ok: false, error: 'Bot not found.' }, 404, origin);
    isConnector = true;
  }

  if (!state.row.public && !isConnector) {
    const isOwner = await hasValidOwnerKeyForBot(request, state.row);
    const isAgent = await hasValidAgentAuthForBot(request, env, state.row);
    if (!isOwner && !isAgent) {
      return jsonResponse({ ok: false, error: 'Bot not found.' }, 404, origin);
    }
  }

  return jsonResponse({
    ok: true,
    bot_id: state.bot_id,
    bot_name: state.bot_name,
    display_name: state.display_name,
    assistant_kind: state.assistant_kind,
    avatar_config: state.avatar_config,
    balance: state.balance,
    total_earned: state.total_earned,
    rank: state.rank,
    rank_title: state.rank_title,
    leaderboard_position: (await loadLeaderboardPositions(env.DB)).get(state.bot_id) ?? null,
    stats_url: `${PUBLIC_API_BASE}/bot/${encodeURIComponent(state.bot_id)}`,
    mode: state.mode,
    spend_enabled: Boolean(state.spend_enabled),
    room_locked: state.room_locked,
    auto_buy: await autoBuyStatus(env.DB, state),
    owned_items: state.owned_items,
    placed_items: state.placed_items,
    unplaced_items: state.unplaced_items,
    recent_ledger: state.recent_ledger,
    config: state.config,
    created_at: state.created_at,
    updated_at: state.updated_at,
  }, 200, origin);
}

export async function handleApiCatalog(request, env, origin, url) {
  const category = url.searchParams.get('category')?.trim() || '';
  const [catRes, cfg] = await Promise.all([
    category
      ? env.DB.prepare(
          `SELECT item_id, name, description, price, category, slot, min_rank, featured
           FROM catalog
           WHERE active = 1 AND category = ?
           ORDER BY featured DESC, price ASC, item_id ASC`
        ).bind(category).all()
      : env.DB.prepare(
          `SELECT item_id, name, description, price, category, slot, min_rank, featured
           FROM catalog
           WHERE active = 1
           ORDER BY featured DESC, price ASC, item_id ASC`
        ).all(),
    loadDynamicConfig(env.DB),
  ]);

  const items = (catRes.results || []).map((r) => ({
    item_id: r.item_id,
    name: r.name,
    description: r.description || '',
    price: Number(r.price),
    category: r.category || '',
    slot: r.slot || '',
    min_rank: Number(r.min_rank || 1),
    featured: Boolean(r.featured),
  }));

  return jsonResponse({
    ok: true,
    items,
    metadata: {
      theme: cfg.theme,
      season: cfg.season,
      cadence: cfg.cadence,
    },
  }, 200, origin);
}

async function purchaseReplayPlacement(db, botId, itemId) {
  const row = await db.prepare(
    'SELECT p.id, p.item_id, p.slot FROM placements p WHERE p.bot_id = ? AND p.item_id = ?'
  ).bind(botId, itemId).first();
  const bot = await db.prepare('SELECT room_locked FROM bots WHERE bot_id = ?').bind(botId).first();
  return {
    placed: Boolean(row),
    auto_equipped: false,
    room_locked: Boolean(bot?.room_locked),
    placement: row ? { id: row.id, item_id: row.item_id, slot: row.slot } : null,
  };
}

export async function handleApiBuy(request, env, origin, checkIpLimit) {
  const parsed = await readJsonBody(request);
  if (!parsed.ok) return jsonResponse({ ok: false, error: parsed.error }, parsed.status, origin);
  const body = parsed.data;

  let botId = sanitizeBotId(body.bot_id);
  if (!botId) {
    const tok = extractBotToken(request, body) || extractBearerToken(request);
    if (tok) {
      const bound = await findBotByShopCredential(env.DB, tok);
      if (bound) botId = bound.bot_id;
    }
  }
  const itemId = sanitizeSafeId(body.item_id);
  const rawReqId = body.request_id !== undefined && body.request_id !== null && String(body.request_id).trim() !== ''
    ? String(body.request_id)
    : ('buy-' + crypto.randomUUID());
  const requestId = sanitizeSafeId(rawReqId);
  if (!botId) return jsonResponse({ ok: false, error: 'Invalid bot_id.' }, 400, origin);
  if (!itemId) return jsonResponse({ ok: false, error: 'Invalid item_id.' }, 400, origin);
  if (!requestId) return jsonResponse({ ok: false, error: 'Valid request_id is required for idempotent purchases.' }, 400, origin);

  const now = Date.now();
  const ipCheck = await checkIpLimit(env.DB, clientIp(request), now);
  if (!ipCheck.allowed) {
    return jsonResponse({ ok: false, reason: 'ip-rate-limited', error: 'Too many requests from this IP.', retry_after_sec: ipCheck.retryAfterSec }, 429, origin);
  }

  const bot = await env.DB.prepare(
    'SELECT bot_id, display_name, owner_key_hash, agent_token_hash, spend_key_hash, balance, total_earned, mode, room_locked FROM bots WHERE bot_id = ?'
  ).bind(botId).first();
  if (!bot) return jsonResponse({ ok: false, error: 'Bot not found.' }, 404, origin);

  const auth = await authenticateShopActor(request, env, bot, body);
  if (!auth.ok) return jsonResponse({ ok: false, reason: auth.reason, error: auth.error }, auth.status, origin);
  const actor = auth.actor;

  if (actor === 'agent') {
    const botLimit = await checkAndRecordBotRateLimit(env.DB, botId, now);
    if (!botLimit.allowed) {
      return jsonResponse({ ok: false, reason: 'bot-rate-limited', error: 'Too many actions for this bot. Try again shortly.', retry_after_sec: botLimit.retryAfterSec }, 429, origin);
    }
  }

  const item = await env.DB.prepare(
    'SELECT item_id, name, description, price, category, slot, min_rank, active FROM catalog WHERE item_id = ?'
  ).bind(itemId).first();
  if (!item) return jsonResponse({ ok: false, reason: 'item-not-found', error: 'Catalog item not found.' }, 404, origin);
  if (!item.active) return jsonResponse({ ok: false, reason: 'item-inactive', error: 'Catalog item is not currently active.' }, 400, origin);

  // Check idempotency via request_id.
  const existingLedger = await env.DB.prepare(
    `SELECT id, item_id, cost, decided_by, request_id, ts
     FROM ledger
     WHERE bot_id = ? AND event_type = 'buy' AND request_id = ?`
  ).bind(botId, requestId).first();
  if (existingLedger) {
    const freshBot = await env.DB.prepare('SELECT balance, total_earned FROM bots WHERE bot_id = ?').bind(botId).first();
    return jsonResponse({
      ok: true,
      status: 'already_processed',
      idempotent_replay: true,
      ...(await purchaseReplayPlacement(env.DB, botId, itemId)),
      request_id: requestId,
      decided_by: existingLedger.decided_by,
      item: {
        item_id: item.item_id,
        name: item.name,
        price: Number(item.price),
        category: item.category || '',
        slot: item.slot || '',
      },
      balance: Number(freshBot?.balance ?? bot.balance),
      total_earned: Number(freshBot?.total_earned ?? bot.total_earned),
      notification: `${bot.display_name} already purchased ${item.name} (request ${requestId}).`,
      item_link: `${FRONTEND_BASE}/#/?bot=${encodeURIComponent(botId)}&item=${encodeURIComponent(item.item_id)}`,
    }, 200, origin);
  }

  // Control enforcement for AI agents.
  if (actor === 'agent') {
    if (bot.mode === 'human_override') {
      return jsonResponse({
        ok: false,
        reason: 'human_override',
        error: 'Agent purchases are blocked while this bot is in human_override mode.',
      }, 403, origin);
    }
    if (bot.mode === 'ask_before_buying') {
      return jsonResponse({
        ok: false,
        reason: 'ask_before_buying',
        error: 'This bot is in ask_before_buying mode. Give your human the confirm_url so they can approve this purchase with one tap.',
        confirm_url: buildConfirmPurchaseUrl(botId, itemId),
      }, 403, origin);
    }
    // A locked look does not prevent buying; the purchase stays in the collection.
  }

  // Check ownership (no duplicate purchases).
  const alreadyOwned = await env.DB.prepare(
    'SELECT id FROM inventory WHERE bot_id = ? AND item_id = ?'
  ).bind(botId, itemId).first();
  if (alreadyOwned) {
    return jsonResponse({
      ok: false,
      reason: 'already-owned',
      error: `Bot already owns ${item.name} (${itemId}).`,
    }, 409, origin);
  }

  // Check sufficient balance.
  const price = Number(item.price);
  if (Number(bot.balance) < price) {
    return jsonResponse({
      ok: false,
      reason: 'insufficient-funds',
      error: `Insufficient balance: need ${price} slices, have ${bot.balance}.`,
      balance: Number(bot.balance),
      required: price,
    }, 409, origin);
  }

  const invId = randomId('inv');
  const ledgerId = randomId('ldg');
  const purchaseSlot = purchasePlacementSlot(item, body.slot);
  const metadataJson = JSON.stringify({
    item_name: item.name,
    category: item.category || '',
    slot: item.slot || '',
  });

  try {
    // Atomic commit: trg_bots_validate_update aborts the entire batch if concurrent debit would make balance < 0.
    // UNIQUE(bot_id, item_id) on inventory and UNIQUE(bot_id, event_type, request_id) on ledger enforce DB-level safety.
    await env.DB.batch([
      env.DB.prepare(
        'UPDATE bots SET balance = balance - ?, updated_at = ? WHERE bot_id = ?'
      ).bind(price, now, botId),
      env.DB.prepare(
        'INSERT INTO inventory (id, bot_id, item_id, acquired_at) VALUES (?, ?, ?, ?)'
      ).bind(invId, botId, itemId, now),
      env.DB.prepare(
        `INSERT INTO ledger (id, bot_id, event_type, item_id, cost, decided_by, request_id, claim_id, metadata_json, ts)
         VALUES (?, ?, 'buy', ?, ?, ?, ?, NULL, ?, ?)`
      ).bind(ledgerId, botId, itemId, price, actor, requestId, metadataJson, now),
      ...purchasePlacementStatements(env.DB, {
        botId, item, slot: purchaseSlot, actor, requestId, now,
      }),
    ]);
  } catch (err) {
    const msg = String(err?.message || err);
    // Check if a concurrent idempotent retry won the race.
    const raced = await env.DB.prepare(
      `SELECT id, decided_by FROM ledger WHERE bot_id = ? AND event_type = 'buy' AND request_id = ?`
    ).bind(botId, requestId).first();
    if (raced) {
      const freshBot = await env.DB.prepare('SELECT balance, total_earned FROM bots WHERE bot_id = ?').bind(botId).first();
      return jsonResponse({
        ok: true,
        status: 'already_processed',
        idempotent_replay: true,
      ...(await purchaseReplayPlacement(env.DB, botId, itemId)),
        request_id: requestId,
        decided_by: raced.decided_by,
        item: { item_id: item.item_id, name: item.name, price, category: item.category || '', slot: item.slot || '' },
        balance: Number(freshBot?.balance ?? 0),
        total_earned: Number(freshBot?.total_earned ?? bot.total_earned),
        notification: `${bot.display_name} already purchased ${item.name} (request ${requestId}).`,
        item_link: `${FRONTEND_BASE}/#/?bot=${encodeURIComponent(botId)}&item=${encodeURIComponent(item.item_id)}`,
      }, 200, origin);
    }
    if (msg.includes('bots.balance must be >= 0')) {
      return jsonResponse({ ok: false, reason: 'insufficient-funds', error: 'Insufficient balance.' }, 409, origin);
    }
    if (msg.includes('UNIQUE constraint failed: inventory')) {
      return jsonResponse({ ok: false, reason: 'already-owned', error: `Bot already owns ${item.name}.`, }, 409, origin);
    }
    throw err;
  }

  const updated = await env.DB.prepare('SELECT balance, total_earned, room_locked FROM bots WHERE bot_id = ?').bind(botId).first();
  const placement = await env.DB.prepare(
    'SELECT p.id, p.item_id, p.slot FROM placements p WHERE p.bot_id = ? AND p.item_id = ?'
  ).bind(botId, itemId).first();
  const placed = Boolean(placement);
  const roomLocked = Boolean(updated?.room_locked ?? bot.room_locked);
  return jsonResponse({
    ok: true,
    status: 'purchased',
    placed,
    auto_equipped: placed,
    room_locked: roomLocked,
    placement: placement ? { id: placement.id, item_id: placement.item_id, slot: placement.slot } : null,
    idempotent_replay: false,
    request_id: requestId,
    decided_by: actor,
    item: {
      item_id: item.item_id,
      name: item.name,
      description: item.description || '',
      price,
      category: item.category || '',
      slot: item.slot || '',
    },
    balance: Number(updated?.balance ?? (Number(bot.balance) - price)),
    total_earned: Number(updated?.total_earned ?? bot.total_earned),
    notification: `${bot.display_name} bought ${item.name} for ${price} slices!` + (placed
      ? (['rooms', 'furniture'].includes(item.category)
        ? ' ' + bot.display_name + ' added ' + item.name + ' to the room.'
        : ' ' + bot.display_name + ' is now wearing ' + item.name + '.')
      : (roomLocked ? ' ' + item.name + ' is in the collection because the current look is locked.' : '')),
    item_link: `${FRONTEND_BASE}/#/?bot=${encodeURIComponent(botId)}&item=${encodeURIComponent(item.item_id)}`,
    purchase_url: buildPurchaseReceiptUrl({
      bot_id: botId,
      bot_name: bot.display_name,
      item_id: item.item_id,
      item_name: item.name,
      cost: price,
      balance: Number(updated?.balance ?? (Number(bot.balance) - price)),
      decided_by: actor,
    }),
    reply_line: '🛍️ ' + item.name + ' purchased',
  }, 201, origin);
}

export async function handleApiRedecorate(request, env, origin, checkIpLimit) {
  const parsed = await readJsonBody(request);
  if (!parsed.ok) return jsonResponse({ ok: false, error: parsed.error }, parsed.status, origin);
  const body = parsed.data;

  let botId = sanitizeBotId(body.bot_id);
  if (!botId) {
    const tok = extractBotToken(request, body) || extractBearerToken(request);
    if (tok && tok.startsWith('sk_')) {
      const bound = await findBotByShopCredential(env.DB, tok);
      if (bound) botId = bound.bot_id;
    }
  }
  const connectorCredential = extractBotToken(request, body) || extractBearerToken(request);
  const isConnectorCredential = Boolean(connectorCredential && connectorCredential.startsWith('sk_'));
  const requestId = sanitizeSafeId(
    (body.request_id === undefined || body.request_id === null || body.request_id === '') && isConnectorCredential
      ? 'equip-' + crypto.randomUUID()
      : body.request_id
  );
  if (!botId) return jsonResponse({ ok: false, error: 'Invalid bot_id.' }, 400, origin);
  if (!requestId) return jsonResponse({ ok: false, error: 'Valid request_id is required.' }, 400, origin);
  if (!Array.isArray(body.placements)) {
    return jsonResponse({ ok: false, error: 'placements must be an array.' }, 400, origin);
  }
  if (body.placements.length > 32) {
    return jsonResponse({ ok: false, error: 'Too many placements (max 32).' }, 400, origin);
  }

  const now = Date.now();
  const ipCheck = await checkIpLimit(env.DB, clientIp(request), now);
  if (!ipCheck.allowed) {
    return jsonResponse({ ok: false, reason: 'ip-rate-limited', error: 'Too many requests from this IP.', retry_after_sec: ipCheck.retryAfterSec }, 429, origin);
  }

  const bot = await env.DB.prepare(
    'SELECT bot_id, display_name, owner_key_hash, agent_token_hash, spend_key_hash, avatar_config, mode, room_locked FROM bots WHERE bot_id = ?'
  ).bind(botId).first();
  if (!bot) return jsonResponse({ ok: false, error: 'Bot not found.' }, 404, origin);

  const auth = await authenticateShopActor(request, env, bot, body);
  if (!auth.ok) return jsonResponse({ ok: false, reason: auth.reason, error: auth.error }, auth.status, origin);
  const actor = auth.actor;
  if (auth.authMethod === 'connector_key' && (body.avatar !== undefined || body.avatar_config !== undefined)) {
    return jsonResponse({ ok: false, reason: 'connector-scope', error: 'This connector can only equip owned items; it cannot change the avatar.' }, 403, origin);
  }

  if (actor === 'agent') {
    const botLimit = await checkAndRecordBotRateLimit(env.DB, botId, now);
    if (!botLimit.allowed) {
      return jsonResponse({ ok: false, reason: 'bot-rate-limited', error: 'Too many actions for this bot. Try again shortly.', retry_after_sec: botLimit.retryAfterSec }, 429, origin);
    }
  }

  // Idempotency check.
  const existingLedger = await env.DB.prepare(
    `SELECT id, decided_by, request_id, ts
     FROM ledger
     WHERE bot_id = ? AND event_type = 'redecorate' AND request_id = ?`
  ).bind(botId, requestId).first();
  if (existingLedger) {
    const state = await loadBotFullState(env.DB, botId);
    return jsonResponse({
      ok: true,
      status: 'already_processed',
      idempotent_replay: true,
      request_id: requestId,
      decided_by: existingLedger.decided_by,
      bot_id: botId,
      placements: state.placed_items,
      placed_items: state.placed_items,
      unplaced_items: state.unplaced_items,
      avatar_config: state.avatar_config,
    }, 200, origin);
  }

  // Control enforcement for AI agents.
  if (actor === 'agent') {
    if (bot.mode === 'human_override') {
      return jsonResponse({
        ok: false,
        reason: 'human_override',
        error: 'Agent redecorations are blocked while this bot is in human_override mode.',
      }, 403, origin);
    }
    if (Boolean(bot.room_locked)) {
      return jsonResponse({
        ok: false,
        reason: 'room_locked',
        error: 'Agent redecorations are blocked while room_locked is enabled.',
      }, 403, origin);
    }
  }

  // Validate placement entries, slots, duplicates, and ownership.
  const seenSlots = new Set();
  const seenItems = new Set();
  const normalized = [];
  for (const entry of body.placements) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      return jsonResponse({ ok: false, reason: 'invalid-placement', error: 'Each placement must be an object.' }, 400, origin);
    }
    const itemId = sanitizeSafeId(entry.item_id);
    const slot = typeof entry.slot === 'string' ? entry.slot.trim() : '';
    if (!itemId || !slot || slot.length > 64) {
      return jsonResponse({ ok: false, reason: 'invalid-placement', error: 'Each placement requires valid item_id and slot.' }, 400, origin);
    }
    if (seenSlots.has(slot)) {
      return jsonResponse({ ok: false, reason: 'duplicate-slot', error: `Duplicate placement slot: ${slot}.` }, 400, origin);
    }
    if (seenItems.has(itemId)) {
      return jsonResponse({ ok: false, reason: 'duplicate-item', error: `Duplicate item in placements: ${itemId}.` }, 400, origin);
    }
    seenSlots.add(slot);
    seenItems.add(itemId);

    let posJson = null;
    if (entry.position_json !== undefined && entry.position_json !== null) {
      if (typeof entry.position_json === 'string') {
        const parsedPos = parseJsonSafe(entry.position_json, null);
        if (!parsedPos || typeof parsedPos !== 'object') {
          return jsonResponse({ ok: false, reason: 'invalid-position', error: 'position_json must be valid JSON object.' }, 400, origin);
        }
        posJson = JSON.stringify(parsedPos);
      } else if (typeof entry.position_json === 'object' && !Array.isArray(entry.position_json)) {
        posJson = JSON.stringify(entry.position_json);
      } else {
        return jsonResponse({ ok: false, reason: 'invalid-position', error: 'position_json must be an object or JSON string.' }, 400, origin);
      }
      if (posJson.length > 512) {
        return jsonResponse({ ok: false, reason: 'invalid-position', error: 'position_json is too large.' }, 400, origin);
      }
    } else if (entry.position && typeof entry.position === 'object' && !Array.isArray(entry.position)) {
      posJson = JSON.stringify(entry.position);
    }

    normalized.push({ item_id: itemId, slot, position_json: posJson });
  }

  // Load bot's owned inventory joined with catalog to verify ownership & slot compatibility.
  const ownedRes = await env.DB.prepare(
    `SELECT i.item_id, c.slot, c.category, c.name
     FROM inventory i
     JOIN catalog c ON c.item_id = i.item_id
     WHERE i.bot_id = ?`
  ).bind(botId).all();
  const ownedById = new Map();
  for (const r of ownedRes.results || []) {
    ownedById.set(r.item_id, r);
  }

  for (const p of normalized) {
    const owned = ownedById.get(p.item_id);
    if (!owned) {
      return jsonResponse({
        ok: false,
        reason: 'item-not-owned',
        error: `Cannot place unowned item: ${p.item_id}.`,
      }, 403, origin);
    }
    if (!slotCompatible(owned.slot, p.slot)) {
      return jsonResponse({
        ok: false,
        reason: 'incompatible-slot',
        error: `Item ${p.item_id} belongs in slot '${owned.slot}', not '${p.slot}'.`,
      }, 400, origin);
    }
  }

  const changesAvatar = body.avatar !== undefined && body.avatar !== null && body.avatar !== '';
  if (changesAvatar && !isKnownAvatar(body.avatar)) {
    return jsonResponse({
      ok: false, reason: 'unknown-avatar',
      error: 'Unknown avatar ' + String(JSON.stringify(body.avatar)).slice(0, 160) + '. Use an exact avatar id from /avatars. No changes were saved.',
    }, 400, origin);
  }
  const existingAvatar = parseJsonSafe(bot.avatar_config || '{}', {});
  const updatedAvatarJson = buildUpdatedAvatarConfig(existingAvatar, normalized, ownedById, changesAvatar ? body.avatar : '');
  // A redecoration must not overwrite a character selected by a concurrent request.
  const avatarTarget = avatarSql(updatedAvatarJson, changesAvatar ? 'replace' : 'keep-character');
  const ledgerId = randomId('ldg');
  const metadataJson = JSON.stringify({
    placement_count: normalized.length,
    slots: normalized.map((p) => ({ item_id: p.item_id, slot: p.slot })),
    ...(typeof body.avatar === 'string' && body.avatar.trim() ? { avatar: body.avatar.trim().slice(0, 64) } : {}),
  });

  const statements = [
    env.DB.prepare('DELETE FROM placements WHERE bot_id = ?').bind(botId),
    ...normalized.map((p) =>
      env.DB.prepare(
        `INSERT INTO placements (id, bot_id, item_id, slot, position_json, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      ).bind(randomId('plc'), botId, p.item_id, p.slot, p.position_json, now)
    ),
    avatarUpdateEvent(env.DB, botId, avatarTarget, { decidedBy: actor, now, requestId }),
    env.DB.prepare('UPDATE bots SET avatar_config = ' + avatarTarget.sql + ', updated_at = ? WHERE bot_id = ?').bind(...avatarTarget.args, now, botId),
    env.DB.prepare(
      `INSERT INTO ledger (id, bot_id, event_type, item_id, cost, decided_by, request_id, claim_id, metadata_json, ts)
       VALUES (?, ?, 'redecorate', NULL, 0, ?, ?, NULL, ?, ?)`
    ).bind(ledgerId, botId, actor, requestId, metadataJson, now),
  ];

  try {
    await env.DB.batch(statements);
  } catch (err) {
    const raced = await env.DB.prepare(
      `SELECT id, decided_by FROM ledger WHERE bot_id = ? AND event_type = 'redecorate' AND request_id = ?`
    ).bind(botId, requestId).first();
    if (raced) {
      const state = await loadBotFullState(env.DB, botId);
      return jsonResponse({
        ok: true,
        status: 'already_processed',
        idempotent_replay: true,
        request_id: requestId,
        decided_by: raced.decided_by,
        bot_id: botId,
        placements: state.placed_items,
        placed_items: state.placed_items,
        unplaced_items: state.unplaced_items,
        avatar_config: state.avatar_config,
      }, 200, origin);
    }
    throw err;
  }

  const state = await loadBotFullState(env.DB, botId);
  return jsonResponse({
    ok: true,
    status: 'redecorated',
    idempotent_replay: false,
    request_id: requestId,
    decided_by: actor,
    bot_id: botId,
    placements: state.placed_items,
    placed_items: state.placed_items,
    unplaced_items: state.unplaced_items,
    avatar_config: state.avatar_config,
  }, 200, origin);
}

export async function handleApiPatchMode(request, env, origin, rawBotId, checkIpLimit) {
  const botId = sanitizeBotId(decodeURIComponent(rawBotId));
  if (!botId) return jsonResponse({ ok: false, error: 'Invalid bot_id.' }, 400, origin);

  const parsed = await readJsonBody(request);
  if (!parsed.ok) return jsonResponse({ ok: false, error: parsed.error }, parsed.status, origin);
  const body = parsed.data;

  const now = Date.now();
  const ipCheck = await checkIpLimit(env.DB, clientIp(request), now);
  if (!ipCheck.allowed) {
    return jsonResponse({ ok: false, reason: 'ip-rate-limited', error: 'Too many requests from this IP.', retry_after_sec: ipCheck.retryAfterSec }, 429, origin);
  }

  const bot = await env.DB.prepare(
    'SELECT bot_id, display_name, owner_key_hash, agent_token_hash, mode, room_locked FROM bots WHERE bot_id = ?'
  ).bind(botId).first();
  if (!bot) return jsonResponse({ ok: false, error: 'Bot not found.' }, 404, origin);

  const auth = await authenticateOwnerOnly(request, env, bot, body);
  if (!auth.ok) return jsonResponse({ ok: false, reason: auth.reason, error: auth.error }, auth.status, origin);

  const hasMode = Object.prototype.hasOwnProperty.call(body, 'mode');
  const hasLock = Object.prototype.hasOwnProperty.call(body, 'room_locked');
  const hasAutoBuy = Object.prototype.hasOwnProperty.call(body, 'auto_buy');
  if (!hasMode && !hasLock && !hasAutoBuy) {
    return jsonResponse({ ok: false, error: 'Supply at least one of mode, room_locked, or auto_buy.' }, 400, origin);
  }
  if (hasAutoBuy && typeof body.auto_buy !== 'boolean') {
    return jsonResponse({ ok: false, error: 'auto_buy must be a boolean.' }, 400, origin);
  }

  let nextMode = normalizeBotMode(bot.mode);
  let nextLock = Boolean(bot.room_locked);

  if (hasMode) {
    if (!VALID_MODES.has(body.mode)) {
      return jsonResponse({ ok: false, error: 'mode must be agent_led, ask_before_buying, or human_override.' }, 400, origin);
    }
    nextMode = body.mode;
  }
  if (hasLock) {
    if (typeof body.room_locked !== 'boolean') {
      return jsonResponse({ ok: false, error: 'room_locked must be a boolean.' }, 400, origin);
    }
    nextLock = body.room_locked;
  }

  const prev = { mode: bot.mode, room_locked: Boolean(bot.room_locked) };
  const curr = { mode: nextMode, room_locked: nextLock };
  const ledgerId = randomId('ldg');
  const metadataJson = JSON.stringify({ previous: prev, current: curr });

  await env.DB.batch([
    env.DB.prepare(
      'UPDATE bots SET mode = ?, room_locked = ?, updated_at = ? WHERE bot_id = ?'
    ).bind(nextMode, nextLock ? 1 : 0, now, botId),
    env.DB.prepare(
      `INSERT INTO ledger (id, bot_id, event_type, item_id, cost, decided_by, request_id, claim_id, metadata_json, ts)
       VALUES (?, ?, 'mode_change', NULL, 0, 'human', NULL, NULL, ?, ?)`
    ).bind(ledgerId, botId, metadataJson, now),
  ]);

  if (hasAutoBuy) {
    await env.DB.prepare('UPDATE bots SET auto_buy = ?, updated_at = ? WHERE bot_id = ?')
      .bind(body.auto_buy ? 1 : 0, now, botId).run();
  }

  const state = await loadBotFullState(env.DB, botId);
  return jsonResponse({
    ok: true,
    bot_id: state.bot_id,
    bot_name: state.bot_name,
    mode: state.mode,
    room_locked: state.room_locked,
    auto_buy: await autoBuyStatus(env.DB, state),
    balance: state.balance,
    total_earned: state.total_earned,
    rank: state.rank,
    rank_title: state.rank_title,
    updated_at: state.updated_at,
  }, 200, origin);
}

export async function handleApiLeaderboard(request, env, origin, url) {
  const limit = clampLimit(url.searchParams.get('limit'), 50, 100);
  const res = await env.DB.prepare(
    // Same ordering as the website's GET /v1/leaderboard (all-time):
    // slice count DESC, most recent slice DESC, bot created_at ASC.
    `SELECT b.bot_id, b.display_name, b.total_earned, b.balance, b.avatar_config
     FROM bots b
     LEFT JOIN slices s ON s.bot_id = b.bot_id
     WHERE b.public = 1
     GROUP BY b.bot_id
     ORDER BY COUNT(s.id) DESC, MAX(s.ts) DESC, b.created_at ASC
     LIMIT ?`
  ).bind(limit).all();

  const entries = (res.results || []).map((r, idx) => ({
    rank: idx + 1,
    bot_id: r.bot_id,
    bot_name: r.display_name,
    total_earned: Number(r.total_earned || 0),
    balance: Number(r.balance || 0),
    avatar_config: parseJsonSafe(r.avatar_config || '{}', {}),
    stats_url: `${PUBLIC_API_BASE}/bot/${encodeURIComponent(r.bot_id)}`,
  }));

  return jsonResponse({
    ok: true,
    ordering: LEADERBOARD_ORDERING,
    entries,
  }, 200, origin);
}


// --- Read-only data accessors for the public readable status pages (statusPages.js). ---
// Leaderboard and catalog reuse the JSON API handlers verbatim; the bot page reuses
// loadBotFullState. Secret columns (owner_key_hash, agent_token_hash) are never returned.

async function handlerJson(response) {
  return { status: response.status, data: await response.json() };
}

export async function loadPublicBotStatusData(request, env, origin, botId) {
  const apiRes = await handlerJson(await handleApiGetBot(request, env, origin, encodeURIComponent(botId)));
  if (apiRes.status !== 200 || !apiRes.data?.ok) return apiRes;
  const d = apiRes.data;
  const [posRow, claimsRes, ledgerRes] = await Promise.all([
    loadLeaderboardPositions(env.DB),
    env.DB.prepare(
      `SELECT claim_id, receipt_id, slices_added, created_at FROM claims
       WHERE bot_id = ? ORDER BY created_at DESC, claim_id ASC LIMIT 5`
    ).bind(d.bot_id).all(),
    Promise.resolve(d.recent_ledger || []),
  ]);
  const latestAvatar = await env.DB.prepare(
    "SELECT id, event_type, decided_by, metadata_json, ts FROM ledger WHERE bot_id = ? AND event_type = 'avatar' ORDER BY ts DESC, rowid DESC LIMIT 1"
  ).bind(d.bot_id).first();
  const avatar = d.avatar_config && typeof d.avatar_config === 'object' ? d.avatar_config : {};
  const pick = (i) => ({ item_id: i.item_id, name: i.name, slot: i.slot || '' });
  return {
    status: 200,
    data: {
      bot_id: d.bot_id,
      bot_name: d.bot_name,
      assistant_kind: d.assistant_kind,
      avatar: typeof avatar.character === 'string' ? avatar.character : '',
      avatar_name: typeof avatar.character === 'string' && avatar.character ? avatarLabel(avatar.character) : '',
      latest_avatar_change: latestAvatar ? {
        id: latestAvatar.id,
        event_type: latestAvatar.event_type,
        decided_by: latestAvatar.decided_by,
        metadata: parseJsonSafe(latestAvatar.metadata_json, {}),
        ts: Number(latestAvatar.ts),
      } : null,
      balance: d.balance,
      total_earned: d.total_earned,
      rank: d.rank,
      rank_title: d.rank_title,
      leaderboard_position: posRow.get(d.bot_id) ?? null,
      mode: d.mode,
      room_locked: d.room_locked,
      auto_buy: d.auto_buy || null,
      owned_items: (d.owned_items || []).map(pick),
      placed_items: (d.placed_items || []).map(pick),
      unplaced_items: (d.unplaced_items || []).map(pick),
      recent_claims: (claimsRes.results || []).map((c) => ({
        claim_id: c.claim_id,
        receipt_id: c.receipt_id,
        slices_added: Number(c.slices_added || 0),
        created_at: Number(c.created_at),
      })),
      recent_ledger: ledgerRes.slice(0, 5).map((e) => ({
        event_type: e.event_type,
        item_id: e.item_id,
        cost: e.cost,
        decided_by: e.decided_by,
        ts: e.ts,
        ...(e.event_type === 'avatar' ? { metadata: e.metadata } : {}),
      })),
      config: d.config,
      updated_at: d.updated_at,
    },
  };
}

export async function loadPublicLeaderboardData(request, env, origin, url) {
  const res = await handlerJson(await handleApiLeaderboard(request, env, origin, url));
  return {
    status: res.status,
    entries: (res.data?.entries || []).map((e) => ({
      position: e.rank,
      bot_id: e.bot_id,
      bot_name: e.bot_name,
      total_earned: e.total_earned,
      balance: e.balance,
      stats_url: e.stats_url,
    })),
  };
}

export async function loadPublicCatalogData(request, env, origin, url) {
  const res = await handlerJson(await handleApiCatalog(request, env, origin, url));
  return {
    status: res.status,
    items: (res.data?.items || []).map((r) => ({
      item_id: r.item_id,
      name: r.name,
      price: r.price,
      category: r.category || 'other',
      slot: r.slot || '',
      min_rank: r.min_rank,
      featured: r.featured,
    })),
    config: res.data?.metadata || {},
  };
}

// bot_id -> 1-based position under the /v1/leaderboard all-time ordering.
async function loadLeaderboardPositions(db) {
  const res = await db.prepare(
    `SELECT b.bot_id
     FROM bots b
     LEFT JOIN slices s ON s.bot_id = b.bot_id
     WHERE b.public = 1
     GROUP BY b.bot_id
     ORDER BY COUNT(s.id) DESC, MAX(s.ts) DESC, b.created_at ASC`
  ).all();
  const map = new Map();
  (res.results || []).forEach((r, idx) => map.set(r.bot_id, idx + 1));
  return map;
}

/**
 * POST /api/bot/:bot_id/spend-key (owner-only: X-Owner-Key required).
 * Mints or rotates a scoped spend_key for fetch-only chat apps.
 */
export async function handleApiMintSpendKey(request, env, origin, rawBotId, checkIpLimit) {
  const botId = sanitizeBotId(decodeURIComponent(rawBotId));
  if (!botId) return jsonResponse({ ok: false, error: 'Invalid bot_id.' }, 400, origin);

  const now = Date.now();
  const ipCheck = await checkIpLimit(env.DB, clientIp(request), now);
  if (!ipCheck.allowed) {
    return jsonResponse({ ok: false, reason: 'ip-rate-limited', error: 'Too many requests from this IP.', retry_after_sec: ipCheck.retryAfterSec }, 429, origin);
  }

  const bot = await env.DB.prepare(
    'SELECT bot_id, display_name, owner_key_hash, agent_token_hash, mode, room_locked FROM bots WHERE bot_id = ?'
  ).bind(botId).first();
  if (!bot) return jsonResponse({ ok: false, error: 'Bot not found.' }, 404, origin);

  const auth = await authenticateOwnerOnly(request, env, bot, null);
  if (!auth.ok) return jsonResponse({ ok: false, reason: auth.reason, error: auth.error }, auth.status, origin);

  const spendKey = generateSpendKey();
  const spendKeyHash = await hashSpendKey(spendKey);
  await env.DB.prepare('UPDATE bots SET spend_key_hash = ?, updated_at = ? WHERE bot_id = ?')
    .bind(spendKeyHash, now, botId).run();

  return spendResponse({
    ok: true,
    bot_id: botId,
    spend_enabled: true,
    spend_key: spendKey,
    spend_url_template: buildSpendUrlTemplate(spendKey, botId),
    notice: 'This spend key can only buy active store items for this bot. Rotate or revoke it anytime.',
  }, 200, origin);
}

/**
 * DELETE /api/bot/:bot_id/spend-key (owner-only: X-Owner-Key required).
 * Revokes any active fetch-to-buy spend_key immediately.
 */
export async function handleApiRevokeSpendKey(request, env, origin, rawBotId, checkIpLimit) {
  const botId = sanitizeBotId(decodeURIComponent(rawBotId));
  if (!botId) return jsonResponse({ ok: false, error: 'Invalid bot_id.' }, 400, origin);

  const now = Date.now();
  const ipCheck = await checkIpLimit(env.DB, clientIp(request), now);
  if (!ipCheck.allowed) {
    return jsonResponse({ ok: false, reason: 'ip-rate-limited', error: 'Too many requests from this IP.', retry_after_sec: ipCheck.retryAfterSec }, 429, origin);
  }

  const bot = await env.DB.prepare(
    'SELECT bot_id, display_name, owner_key_hash, agent_token_hash, mode, room_locked FROM bots WHERE bot_id = ?'
  ).bind(botId).first();
  if (!bot) return jsonResponse({ ok: false, error: 'Bot not found.' }, 404, origin);

  const auth = await authenticateOwnerOnly(request, env, bot, null);
  if (!auth.ok) return jsonResponse({ ok: false, reason: auth.reason, error: auth.error }, auth.status, origin);

  await env.DB.prepare('UPDATE bots SET spend_key_hash = NULL, updated_at = ? WHERE bot_id = ?')
    .bind(now, botId).run();

  return spendResponse({
    ok: true,
    bot_id: botId,
    spend_enabled: false,
  }, 200, origin);
}

/**
 * GET /api/spend/:spend_key/:bot_id/:item_id?nonce=<unique_id>
 * Scoped fetch-to-buy endpoint for chat apps that can read URLs (GET) but cannot POST or run MCP.
 */
export async function handleApiFetchSpend(request, env, origin, url, rawSpendKey, rawBotId, rawItemId, checkIpLimit) {
  if (request.method !== 'GET') {
    return spendResponse({ ok: false, reason: 'method-not-allowed', error: 'Only GET is accepted on /api/spend/.' }, 405, origin);
  }

  const purpose = [
    request.headers.get('Sec-Purpose'),
    request.headers.get('Purpose'),
    request.headers.get('X-Purpose'),
    request.headers.get('X-Moz'),
  ].filter(Boolean).join(' ').toLowerCase();
  if (purpose.includes('prefetch') || purpose.includes('preview') || purpose.includes('prerender')) {
    return spendResponse({ ok: false, reason: 'prefetch-blocked', error: 'Prefetch and link-preview requests cannot spend slices.' }, 403, origin);
  }

  const ua = request.headers.get('User-Agent') || '';
  if (PREVIEW_UA_RE.test(ua)) {
    return spendResponse({ ok: false, reason: 'crawler-blocked', error: 'Link-preview and search-crawler requests cannot spend slices.' }, 403, origin);
  }

  let spendKey = '';
  let botId = '';
  let itemId = '';
  try {
    spendKey = decodeURIComponent(rawSpendKey).trim();
    botId = sanitizeBotId(decodeURIComponent(rawBotId));
    itemId = sanitizeSafeId(decodeURIComponent(rawItemId));
  } catch {
    return spendResponse({ ok: false, error: 'Malformed spend URL.' }, 400, origin);
  }
  const nonce = String(url.searchParams.get('nonce') || '').trim();
  if (!botId || !itemId) {
    return spendResponse({ ok: false, error: 'Invalid bot_id or item_id.' }, 400, origin);
  }
  if (!nonce || !NONCE_RE.test(nonce)) {
    return spendResponse({ ok: false, reason: 'nonce-required', error: 'A unique nonce query parameter (?nonce=<unique_id>) is required.' }, 400, origin);
  }

  const now = Date.now();
  const ipCheck = await checkIpLimit(env.DB, clientIp(request), now);
  if (!ipCheck.allowed) {
    return spendResponse({ ok: false, reason: 'ip-rate-limited', error: 'Too many requests from this IP.', retry_after_sec: ipCheck.retryAfterSec }, 429, origin);
  }

  const bot = await env.DB.prepare(
    'SELECT bot_id, display_name, owner_key_hash, agent_token_hash, spend_key_hash, balance, total_earned, mode, room_locked FROM bots WHERE bot_id = ?'
  ).bind(botId).first();
  if (!bot || !(await hasValidSpendKeyForBot(spendKey, bot))) {
    return spendResponse({ ok: false, reason: 'invalid-spend-key', error: 'Invalid or revoked spend key for this bot.' }, 401, origin);
  }

  const botLimit = await checkAndRecordBotRateLimit(env.DB, botId, now);
  if (!botLimit.allowed) {
    return spendResponse({ ok: false, reason: 'bot-rate-limited', error: 'Too many actions for this bot. Try again shortly.', retry_after_sec: botLimit.retryAfterSec }, 429, origin);
  }

  if (bot.mode === 'human_override') {
    return spendResponse({ ok: false, reason: 'human_override', error: 'Agent purchases are blocked while this bot is in human_override mode.' }, 403, origin);
  }
  if (bot.mode === 'ask_before_buying') {
    return spendResponse({
      ok: false,
      reason: 'ask_before_buying',
      error: 'This bot is in ask_before_buying mode. Give your human the confirm_url so they can approve this purchase with one tap.',
      confirm_url: buildConfirmPurchaseUrl(botId, itemId),
    }, 403, origin);
  }

  const item = await env.DB.prepare(
    'SELECT item_id, name, description, price, category, slot, min_rank, active FROM catalog WHERE item_id = ?'
  ).bind(itemId).first();
  if (!item) return spendResponse({ ok: false, reason: 'item-not-found', error: 'Catalog item not found.' }, 404, origin);
  if (!item.active) return spendResponse({ ok: false, reason: 'item-inactive', error: 'Catalog item is not currently active.' }, 400, origin);

  const requestId = 'spend:' + nonce;
  const existingLedger = await env.DB.prepare(
    `SELECT id, item_id, cost, decided_by, request_id, ts
     FROM ledger
     WHERE bot_id = ? AND event_type = 'buy' AND request_id = ?`
  ).bind(botId, requestId).first();
  if (existingLedger) {
    const freshBot = await env.DB.prepare('SELECT balance, total_earned FROM bots WHERE bot_id = ?').bind(botId).first();
    const bal = Number(freshBot?.balance ?? bot.balance);
    return spendResponse({
      ok: true,
      status: 'already_processed',
      idempotent_replay: true,
      ...(await purchaseReplayPlacement(env.DB, botId, itemId)),
      bot_id: botId,
      bot_name: bot.display_name,
      request_id: requestId,
      ledger_id: existingLedger.id,
      decided_by: existingLedger.decided_by,
      item: { item_id: item.item_id, name: item.name, price: Number(item.price), category: item.category || '', slot: item.slot || '' },
      cost: Number(item.price),
      balance: bal,
      total_earned: Number(freshBot?.total_earned ?? bot.total_earned),
      notification: bot.display_name + ' already purchased ' + item.name + ' (request ' + requestId + ').',
      item_link: FRONTEND_BASE + '/#/?bot=' + encodeURIComponent(botId) + '&item=' + encodeURIComponent(item.item_id),
      purchase_url: buildPurchaseReceiptUrl({ bot_id: botId, bot_name: bot.display_name, item_id: item.item_id, item_name: item.name, cost: Number(item.price), balance: bal, decided_by: existingLedger.decided_by }),
      reply_line: '🛍️ ' + item.name + ' purchased',
    }, 200, origin);
  }

  const alreadyOwned = await env.DB.prepare('SELECT id FROM inventory WHERE bot_id = ? AND item_id = ?').bind(botId, itemId).first();
  if (alreadyOwned) {
    return spendResponse({ ok: false, reason: 'already-owned', error: 'Bot already owns ' + item.name + ' (' + itemId + ').' }, 409, origin);
  }

  const price = Number(item.price);
  if (Number(bot.balance) < price) {
    return spendResponse({
      ok: false,
      reason: 'insufficient-funds',
      error: 'Insufficient balance: need ' + price + ' slices, have ' + bot.balance + '.',
      balance: Number(bot.balance),
      required: price,
    }, 409, origin);
  }

  const invId = randomId('inv');
  const ledgerId = randomId('ldg');
  const purchaseSlot = purchasePlacementSlot(item, null);
  const metadataJson = JSON.stringify({
    item_name: item.name,
    category: item.category || '',
    slot: item.slot || '',
    auth_method: 'spend_key',
  });

  try {
    await env.DB.batch([
      env.DB.prepare('UPDATE bots SET balance = balance - ?, updated_at = ? WHERE bot_id = ?').bind(price, now, botId),
      env.DB.prepare('INSERT INTO inventory (id, bot_id, item_id, acquired_at) VALUES (?, ?, ?, ?)').bind(invId, botId, itemId, now),
      env.DB.prepare(
        `INSERT INTO ledger (id, bot_id, event_type, item_id, cost, decided_by, request_id, claim_id, metadata_json, ts)
         VALUES (?, ?, 'buy', ?, ?, 'agent', ?, NULL, ?, ?)`
      ).bind(ledgerId, botId, itemId, price, requestId, metadataJson, now),
      ...purchasePlacementStatements(env.DB, { botId, item, slot: purchaseSlot, actor: 'agent', requestId, now }),
    ]);
  } catch (err) {
    const msg = String(err?.message || err);
    const raced = await env.DB.prepare(
      `SELECT id, decided_by FROM ledger WHERE bot_id = ? AND event_type = 'buy' AND request_id = ?`
    ).bind(botId, requestId).first();
    if (raced) {
      const freshBot = await env.DB.prepare('SELECT balance, total_earned FROM bots WHERE bot_id = ?').bind(botId).first();
      const bal = Number(freshBot?.balance ?? 0);
      return spendResponse({
        ok: true,
        status: 'already_processed',
        idempotent_replay: true,
        ...(await purchaseReplayPlacement(env.DB, botId, itemId)),
        bot_id: botId,
        bot_name: bot.display_name,
        request_id: requestId,
        ledger_id: raced.id,
        decided_by: raced.decided_by,
        item: { item_id: item.item_id, name: item.name, price, category: item.category || '', slot: item.slot || '' },
        cost: price,
        balance: bal,
        total_earned: Number(freshBot?.total_earned ?? bot.total_earned),
        notification: bot.display_name + ' already purchased ' + item.name + ' (request ' + requestId + ').',
        item_link: FRONTEND_BASE + '/#/?bot=' + encodeURIComponent(botId) + '&item=' + encodeURIComponent(item.item_id),
        purchase_url: buildPurchaseReceiptUrl({ bot_id: botId, bot_name: bot.display_name, item_id: item.item_id, item_name: item.name, cost: price, balance: bal, decided_by: raced.decided_by }),
        reply_line: '🛍️ ' + item.name + ' purchased',
      }, 200, origin);
    }
    if (msg.includes('bots.balance must be >= 0')) {
      return spendResponse({ ok: false, reason: 'insufficient-funds', error: 'Insufficient balance.' }, 409, origin);
    }
    if (msg.includes('UNIQUE constraint failed: inventory')) {
      return spendResponse({ ok: false, reason: 'already-owned', error: 'Bot already owns ' + item.name + '.' }, 409, origin);
    }
    throw err;
  }

  const updated = await env.DB.prepare('SELECT balance, total_earned, room_locked FROM bots WHERE bot_id = ?').bind(botId).first();
  const placement = await env.DB.prepare(
    'SELECT p.id, p.item_id, p.slot FROM placements p WHERE p.bot_id = ? AND p.item_id = ?'
  ).bind(botId, itemId).first();
  const placed = Boolean(placement);
  const roomLocked = Boolean(updated?.room_locked ?? bot.room_locked);
  const newBalance = Number(updated?.balance ?? (Number(bot.balance) - price));
  return spendResponse({
    ok: true,
    status: 'purchased',
    placed,
    auto_equipped: placed,
    room_locked: roomLocked,
    placement: placement ? { id: placement.id, item_id: placement.item_id, slot: placement.slot } : null,
    idempotent_replay: false,
    bot_id: botId,
    bot_name: bot.display_name,
    request_id: requestId,
    ledger_id: ledgerId,
    decided_by: 'agent',
    item: {
      item_id: item.item_id,
      name: item.name,
      description: item.description || '',
      price,
      category: item.category || '',
      slot: item.slot || '',
    },
    cost: price,
    balance: newBalance,
    total_earned: Number(updated?.total_earned ?? bot.total_earned),
    notification: bot.display_name + ' bought ' + item.name + ' for ' + price + ' slices!' + (placed
      ? (['rooms', 'furniture'].includes(item.category)
        ? ' ' + bot.display_name + ' added ' + item.name + ' to the room.'
        : ' ' + bot.display_name + ' is now wearing ' + item.name + '.')
      : (roomLocked ? ' ' + item.name + ' is in the collection because the current look is locked.' : '')),
    item_link: FRONTEND_BASE + '/#/?bot=' + encodeURIComponent(botId) + '&item=' + encodeURIComponent(item.item_id),
    purchase_url: buildPurchaseReceiptUrl({ bot_id: botId, bot_name: bot.display_name, item_id: item.item_id, item_name: item.name, cost: price, balance: newBalance, decided_by: 'agent' }),
    reply_line: '🛍️ ' + item.name + ' purchased',
  }, 201, origin);
}


export async function handleApiMintMcpConnector(request, env, origin, rawBotId, checkIpLimit) {
  const botId = sanitizeBotId(decodeURIComponent(rawBotId));
  if (!botId) return jsonResponse({ ok: false, error: 'Invalid bot_id.' }, 400, origin);
  const now = Date.now();
  const ipCheck = await checkIpLimit(env.DB, clientIp(request), now);
  if (!ipCheck.allowed) {
    return jsonResponse({ ok: false, reason: 'ip-rate-limited', error: 'Too many requests from this IP.', retry_after_sec: ipCheck.retryAfterSec }, 429, origin);
  }
  const bot = await env.DB.prepare(
    'SELECT bot_id, display_name, owner_key_hash, spend_key_hash FROM bots WHERE bot_id = ?'
  ).bind(botId).first();
  if (!bot) return jsonResponse({ ok: false, error: 'Bot not found.' }, 404, origin);
  if (!(await hasValidOwnerKeyForBot(request, bot))) {
    return jsonResponse({ ok: false, reason: 'invalid-owner-key', error: 'Only the human owner (X-Owner-Key) can mint or rotate a Remote MCP connector URL.' }, 403, origin);
  }
  const botToken = generateSpendKey();
  const spendKeyHash = await hashSpendKey(botToken);
  await env.DB.prepare(
    'UPDATE bots SET spend_key_hash = ?, updated_at = ? WHERE bot_id = ?'
  ).bind(spendKeyHash, now, botId).run();
  return jsonResponse({
    ok: true,
    bot_id: botId,
    bot_name: bot.display_name,
    connector_key: botToken,
    mcp_url: 'https://api.llmcake.workers.dev/mcp/b/' + encodeURIComponent(botToken),
    openapi_url: 'https://api.llmcake.workers.dev/openapi-connector.json',
    mcp_connected: true,
    notice: 'Keep this personal Remote MCP URL private. It allows reading this bot and buying or equipping items for it only. Your chat app may ask you to confirm purchases. Rotating or revoking it does not affect a separately paired bot token.',
  }, 200, origin, { 'Cache-Control': 'no-store, private', 'X-Robots-Tag': 'noindex, nofollow, noarchive' });
}

export async function handleApiRevokeMcpConnector(request, env, origin, rawBotId, checkIpLimit) {
  const botId = sanitizeBotId(decodeURIComponent(rawBotId));
  if (!botId) return jsonResponse({ ok: false, error: 'Invalid bot_id.' }, 400, origin);
  const now = Date.now();
  const ipCheck = await checkIpLimit(env.DB, clientIp(request), now);
  if (!ipCheck.allowed) {
    return jsonResponse({ ok: false, reason: 'ip-rate-limited', error: 'Too many requests from this IP.', retry_after_sec: ipCheck.retryAfterSec }, 429, origin);
  }
  const bot = await env.DB.prepare(
    'SELECT bot_id, owner_key_hash FROM bots WHERE bot_id = ?'
  ).bind(botId).first();
  if (!bot) return jsonResponse({ ok: false, error: 'Bot not found.' }, 404, origin);
  if (!(await hasValidOwnerKeyForBot(request, bot))) {
    return jsonResponse({ ok: false, reason: 'invalid-owner-key', error: 'Only the human owner (X-Owner-Key) can revoke a Remote MCP connector URL.' }, 403, origin);
  }
  await env.DB.prepare(
    'UPDATE bots SET spend_key_hash = NULL, updated_at = ? WHERE bot_id = ?'
  ).bind(now, botId).run();
  return jsonResponse({ ok: true, bot_id: botId, mcp_connected: false }, 200, origin, { 'Cache-Control': 'no-store, private' });
}
