// Device-code pairing & token revocation for zero-friction public bot onboarding.
import {
  generateBotToken,
  hasValidOwnerKeyForBot,
  hashBotToken,
} from './auth.js';
import { checkPublicName, nameNotAllowedBody } from '../../shared/namefilter.js';
import { hasReservedIdentity } from './botWrites.js';
import {
  corsHeaders,
  extractBotToken,
  extractOwnerKey,
  readJsonBody,
  sanitizeAssistantKind,
  sanitizeBotId,
  sanitizeDisplayName,
  sha256Hex,
  timingSafeEqualStr,
} from './validation.js';

const PAIR_TTL_MS = 10 * 60 * 1000;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CAKE_PREFIXES = [
  'Velvet', 'Sacher', 'Matcha', 'Tiramisu', 'Mochi', 'Brioche', 'Pavlova', 'Chiffon',
  'Cannoli', 'Battenberg', 'Madeleine', 'Babka', 'Torte', 'Ganache', 'Tres-Leches', 'Bundt',
];
const PUBLIC_PAIR_BASE = 'https://fremen-labs.github.io/llmcake/app/#/pair?code=';

function jsonResponse(data, status = 200, origin = '*') {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...corsHeaders(origin),
    },
  });
}

function clientIp(request) {
  return (
    request.headers.get('CF-Connecting-IP') ||
    request.headers.get('X-Forwarded-For')?.split(',')[0]?.trim() ||
    'unknown'
  );
}

function randomHex(byteLen = 32) {
  const bytes = new Uint8Array(byteLen);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) out += bytes[i].toString(16).padStart(2, '0');
  return out;
}

function randomUserCode() {
  const bytes = new Uint8Array(4);
  crypto.getRandomValues(bytes);
  let code = '';
  for (let i = 0; i < 4; i += 1) code += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  return 'CAKE-' + code;
}

function normalizeUserCode(raw) {
  const s = String(raw || '').trim().toUpperCase();
  return s.length === 4 ? 'CAKE-' + s : s;
}

function autoCakeIdentity(harness) {
  const bytes = new Uint8Array(3);
  crypto.getRandomValues(bytes);
  const cake = CAKE_PREFIXES[bytes[0] % CAKE_PREFIXES.length];
  const suffix = bytes[1].toString(16).padStart(2, '0') + bytes[2].toString(16).padStart(2, '0');
  const family = sanitizeBotId(harness || 'baker') || 'baker';
  const id = sanitizeBotId(family + '-' + cake.toLowerCase() + '-' + suffix) || ('baker-' + suffix);
  const name = cake.replace(/-/g, ' ') + ' ' + (family.charAt(0).toUpperCase() + family.slice(1));
  return { botId: id, botName: name.slice(0, 48) };
}

export async function handleApiPairStart(request, env, origin, checkRegistrationIpLimit) {
  const parsed = await readJsonBody(request);
  if (!parsed.ok) return jsonResponse({ ok: false, error: parsed.error }, parsed.status, origin);
  const body = parsed.data || {};
  const now = Date.now();

  const ipCheck = await checkRegistrationIpLimit(env.DB, clientIp(request), now);
  if (!ipCheck.allowed) {
    return jsonResponse({ ok: false, reason: 'ip-rate-limited', error: 'Too many pairing requests from this IP. Try again shortly.', retry_after_sec: ipCheck.retryAfterSec }, 429, origin);
  }

  const harness = typeof body.harness === 'string' ? body.harness.trim().slice(0, 48) : '';
  const assistantKind = sanitizeAssistantKind(body.assistant_kind || harness);
  let botId = sanitizeBotId(body.bot_id);
  let botName = typeof body.bot_name === 'string' ? body.bot_name.trim() : '';

  if (!botId || hasReservedIdentity(botId, botName, botName)) {
    const auto = autoCakeIdentity(harness || assistantKind || 'baker');
    botId = auto.botId;
    if (!botName || hasReservedIdentity(botId, botName, botName)) botName = auto.botName;
  }
  botName = sanitizeDisplayName(botName || botId, botId);

  if (!checkPublicName(botId, { kind: 'bot_id' }).ok || !checkPublicName(botName, { kind: 'display_name' }).ok) {
    return jsonResponse(nameNotAllowedBody(), 400, origin);
  }

  const deviceCode = randomHex(32);
  const deviceCodeHash = await sha256Hex('pair:' + deviceCode);
  let userCode = '';
  for (let i = 0; i < 12; i += 1) {
    const candidate = randomUserCode();
    const existing = await env.DB.prepare('SELECT user_code FROM device_pairings WHERE user_code = ?').bind(candidate).first();
    if (!existing) {
      userCode = candidate;
      break;
    }
  }
  if (!userCode) {
    return jsonResponse({ ok: false, error: 'Could not allocate pairing code. Try again.' }, 503, origin);
  }

  const expiresAt = now + PAIR_TTL_MS;
  await env.DB.prepare(
    `INSERT INTO device_pairings (device_code_hash, user_code, bot_id, bot_name, assistant_kind, harness, status, created_at, expires_at)
     VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, ?)`
  ).bind(deviceCodeHash, userCode, botId, botName, assistantKind, harness, now, expiresAt).run();

  const taken = await env.DB.prepare('SELECT bot_id FROM bots WHERE bot_id = ?').bind(botId).first();
  const startBody = {
    ok: true,
    device_code: deviceCode,
    user_code: userCode,
    bot_id: botId,
    bot_name: botName,
    harness,
    verification_url: PUBLIC_PAIR_BASE + encodeURIComponent(userCode),
    expires_in: Math.floor(PAIR_TTL_MS / 1000),
    interval: 3,
  };
  if (taken) {
    const suggestion = (sanitizeBotId(botId + '-' + randomHex(2)) || (botId + '-pair')).slice(0, 64);
    startBody.name_taken = true;
    startBody.suggested_bot_id = suggestion;
    startBody.notice = 'The bot id "' + botId + '" is already taken on the public bakery. Only its owner key can approve this pairing. To start a new bot, use ' + suggestion + '.';
  }
  return jsonResponse(startBody, 201, origin);
}

export async function handleApiPairStatus(request, env, origin, url) {
  const rawCode = url.searchParams.get('user_code') || url.searchParams.get('code') || '';
  const userCode = normalizeUserCode(rawCode);
  if (!userCode) {
    return jsonResponse({ ok: false, error: 'Missing user_code query parameter.' }, 400, origin);
  }
  const row = await env.DB.prepare(
    'SELECT user_code, bot_id, bot_name, harness, status, expires_at FROM device_pairings WHERE user_code = ?'
  ).bind(userCode).first();
  if (!row) {
    return jsonResponse({ ok: false, reason: 'pairing-not-found', error: 'Pairing code not found.' }, 404, origin);
  }
  let status = row.status;
  if (status === 'pending' && Date.now() > Number(row.expires_at)) {
    status = 'expired';
  }
  return jsonResponse({
    ok: true,
    user_code: row.user_code,
    bot_id: row.bot_id,
    bot_name: row.bot_name,
    harness: row.harness || '',
    status,
    expires_at: Number(row.expires_at),
  }, 200, origin);
}

export async function handleApiPairApprove(request, env, origin, checkIpLimit) {
  const parsed = await readJsonBody(request);
  if (!parsed.ok) return jsonResponse({ ok: false, error: parsed.error }, parsed.status, origin);
  const body = parsed.data || {};
  const now = Date.now();

  const ipCheck = await checkIpLimit(env.DB, clientIp(request), now);
  if (!ipCheck.allowed) {
    return jsonResponse({ ok: false, reason: 'ip-rate-limited', error: 'Too many requests from this IP.', retry_after_sec: ipCheck.retryAfterSec }, 429, origin);
  }

  const userCode = normalizeUserCode(body.user_code || body.code);
  if (!userCode) {
    return jsonResponse({ ok: false, error: 'Missing user_code.' }, 400, origin);
  }
  const row = await env.DB.prepare('SELECT * FROM device_pairings WHERE user_code = ?').bind(userCode).first();
  if (!row) {
    return jsonResponse({ ok: false, reason: 'pairing-not-found', error: 'Pairing code not found.' }, 404, origin);
  }
  if (row.status !== 'pending') {
    const code = row.status === 'expired' ? 410 : 409;
    return jsonResponse({ ok: false, reason: 'pairing-' + row.status, error: 'This pairing code is no longer pending.' }, code, origin);
  }
  if (now > Number(row.expires_at)) {
    await env.DB.prepare('UPDATE device_pairings SET status = ? WHERE device_code_hash = ?').bind('expired', row.device_code_hash).run();
    return jsonResponse({ ok: false, reason: 'pairing-expired', error: 'Pairing code expired.' }, 410, origin);
  }

  const approve = body.approve !== false;
  if (!approve) {
    await env.DB.prepare('UPDATE device_pairings SET status = ?, approved_at = ? WHERE device_code_hash = ?')
      .bind('denied', now, row.device_code_hash).run();
    return jsonResponse({ ok: true, user_code: row.user_code, bot_id: row.bot_id, bot_name: row.bot_name, status: 'denied' }, 200, origin);
  }

  const ownerKey = extractOwnerKey(request, body);
  const existingBot = await env.DB.prepare('SELECT bot_id, owner_key_hash FROM bots WHERE bot_id = ?').bind(row.bot_id).first();

  // Existing bots may only be re-paired by the owner key that already owns them.
  // A missing key is not a pass: otherwise anyone who can start a pairing could
  // overwrite that bot's agent token.
  if (existingBot) {
    const presented = ownerKey ? await sha256Hex('owner:' + ownerKey) : '';
    const owned = Boolean(ownerKey && existingBot.owner_key_hash && timingSafeEqualStr(presented, existingBot.owner_key_hash));
    if (!owned) {
      return jsonResponse({
        ok: false,
        reason: 'bot-already-owned',
        error: 'This bot belongs to another bakery key. Open this link in the browser that owns it, or import your owner key, then try again.',
      }, 409, origin);
    }
  } else if (!ownerKey) {
    return jsonResponse({
      ok: false,
      reason: 'owner-key-required',
      error: "Approving a new bot needs this browser's bakery owner key. Reload the pairing page and try again.",
    }, 401, origin);
  }

  const ownerKeyHash = await sha256Hex('owner:' + ownerKey);
  const botToken = generateBotToken();
  const agentTokenHash = await hashBotToken(botToken);

  if (existingBot) {
    await env.DB.prepare('UPDATE bots SET agent_token_hash = ?, updated_at = ? WHERE bot_id = ?')
      .bind(agentTokenHash, now, row.bot_id).run();
  } else {
    await env.DB.prepare(
      `INSERT INTO bots (bot_id, display_name, assistant_kind, avatar_config, created_at, updated_at, public, owner_key_hash, agent_token_hash, balance, total_earned, mode, room_locked)
       VALUES (?, ?, ?, '{}', ?, ?, 1, ?, ?, 0, 0, 'agent_led', 0)`
    ).bind(row.bot_id, row.bot_name, row.assistant_kind || 'custom', now, now, ownerKeyHash, agentTokenHash).run();
  }

  await env.DB.prepare(
    'UPDATE device_pairings SET status = ?, owner_key_hash = ?, issued_token = ?, approved_at = ? WHERE device_code_hash = ?'
  ).bind('approved', ownerKeyHash, botToken, now, row.device_code_hash).run();

  return jsonResponse({
    ok: true,
    user_code: row.user_code,
    bot_id: row.bot_id,
    bot_name: row.bot_name,
    status: 'approved',
  }, 200, origin);
}

export async function handleApiPairPoll(request, env, origin, checkIpLimit) {
  const parsed = await readJsonBody(request);
  if (!parsed.ok) return jsonResponse({ ok: false, error: parsed.error }, parsed.status, origin);
  const body = parsed.data || {};
  const now = Date.now();

  // Polling is authenticated by the device code and happens every few seconds.
  // Counting those polls against the shared write budget locks the approver out.
  const deviceCode = typeof body.device_code === 'string' ? body.device_code.trim() : '';
  if (!deviceCode) {
    return jsonResponse({ ok: false, error: 'Missing device_code.' }, 400, origin);
  }
  const hash = await sha256Hex('pair:' + deviceCode);
  const row = await env.DB.prepare('SELECT * FROM device_pairings WHERE device_code_hash = ?').bind(hash).first();
  if (!row) {
    return jsonResponse({ ok: false, reason: 'pairing-not-found', error: 'Pairing session not found.' }, 404, origin);
  }
  if (row.status === 'pending') {
    if (now > Number(row.expires_at)) {
      await env.DB.prepare('UPDATE device_pairings SET status = ? WHERE device_code_hash = ?').bind('expired', hash).run();
      return jsonResponse({ ok: false, status: 'expired', error: 'Pairing code expired.' }, 410, origin);
    }
    return jsonResponse({ ok: true, status: 'pending' }, 202, origin);
  }
  if (row.status === 'denied') {
    return jsonResponse({ ok: false, status: 'denied', error: 'Pairing was denied by the bakery owner.' }, 403, origin);
  }
  if (row.status === 'expired') {
    return jsonResponse({ ok: false, status: 'expired', error: 'Pairing code expired.' }, 410, origin);
  }
  if (row.status === 'delivered' || !row.issued_token) {
    return jsonResponse({ ok: false, status: 'delivered', error: 'This pairing token was already collected.' }, 409, origin);
  }
  // One-time delivery: immediately clear issued_token in D1 before responding.
  const token = row.issued_token;
  await env.DB.prepare('UPDATE device_pairings SET status = ?, issued_token = NULL WHERE device_code_hash = ?')
    .bind('delivered', hash).run();
  return jsonResponse({
    ok: true,
    status: 'approved',
    bot_id: row.bot_id,
    bot_name: row.bot_name,
    bot_token: token,
  }, 200, origin);
}

export async function handleApiPairRevoke(request, env, origin, checkIpLimit) {
  const parsed = await readJsonBody(request);
  if (!parsed.ok) return jsonResponse({ ok: false, error: parsed.error }, parsed.status, origin);
  const body = parsed.data || {};
  const now = Date.now();

  const ipCheck = await checkIpLimit(env.DB, clientIp(request), now);
  if (!ipCheck.allowed) {
    return jsonResponse({ ok: false, reason: 'ip-rate-limited', error: 'Too many requests from this IP.', retry_after_sec: ipCheck.retryAfterSec }, 429, origin);
  }

  const botId = sanitizeBotId(body.bot_id);
  const botToken = extractBotToken(request, body);
  const ownerKey = extractOwnerKey(request, body);

  if (botToken) {
    const tokHash = await hashBotToken(botToken);
    const bot = botId
      ? await env.DB.prepare('SELECT bot_id, agent_token_hash FROM bots WHERE bot_id = ?').bind(botId).first()
      : await env.DB.prepare('SELECT bot_id, agent_token_hash FROM bots WHERE agent_token_hash = ?').bind(tokHash).first();
    if (!bot || !bot.agent_token_hash || !timingSafeEqualStr(bot.agent_token_hash, tokHash)) {
      return jsonResponse({ ok: false, error: 'Invalid or already revoked bot token.' }, 401, origin);
    }
    await env.DB.prepare('UPDATE bots SET agent_token_hash = NULL, updated_at = ? WHERE bot_id = ?').bind(now, bot.bot_id).run();
    return jsonResponse({ ok: true, bot_id: bot.bot_id, revoked: true }, 200, origin);
  }

  if (ownerKey && botId) {
    const bot = await env.DB.prepare('SELECT bot_id, owner_key_hash FROM bots WHERE bot_id = ?').bind(botId).first();
    if (!bot) return jsonResponse({ ok: false, error: 'Bot not found.' }, 404, origin);
    if (!(await hasValidOwnerKeyForBot(request, bot))) {
      return jsonResponse({ ok: false, error: 'Invalid X-Owner-Key for this bot.' }, 403, origin);
    }
    await env.DB.prepare('UPDATE bots SET agent_token_hash = NULL, updated_at = ? WHERE bot_id = ?').bind(now, bot.bot_id).run();
    return jsonResponse({ ok: true, bot_id: bot.bot_id, revoked: true }, 200, origin);
  }

  return jsonResponse({ ok: false, error: 'Provide X-Bot-Token (or Authorization: Bearer) or X-Owner-Key with bot_id to revoke.' }, 400, origin);
}
