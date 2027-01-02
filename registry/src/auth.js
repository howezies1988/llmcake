// Authentication, authorization, and HMAC-SHA256 signed claim tokens for LLM Cake REST API.
import {
  extractBearerToken,
  extractBotToken,
  extractOwnerKey,
  sha256Hex,
  timingSafeEqualStr,
} from './validation.js';

function randomHex(byteLen = 32) {
  const bytes = new Uint8Array(byteLen);
  crypto.getRandomValues(bytes);
  let hex = '';
  for (let i = 0; i < bytes.length; i += 1) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

/**
 * Generate a high-entropy per-bot agent token (shown once at registration/rotation).
 */
export function generateBotToken() {
  return 'lck_' + randomHex(32);
}

export async function hashBotToken(token) {
  return sha256Hex('agent:' + String(token));
}

export async function findBotByAgentToken(db, rawToken) {
  const clean = typeof rawToken === 'string' ? rawToken.trim() : '';
  if (!clean || !clean.startsWith('lck_')) return null;
  const hash = await hashBotToken(clean);
  const row = await db.prepare(
    'SELECT bot_id, display_name, mode, agent_token_hash FROM bots WHERE agent_token_hash = ?'
  ).bind(hash).first();
  if (!row || !row.agent_token_hash) return null;
  return timingSafeEqualStr(hash, row.agent_token_hash) ? row : null;
}


/**
 * Generate a high-entropy scoped spend key for fetch-only chat apps.
 * Only allows spending this bot's own slices on active store items; never grants owner or claim powers.
 */
export function generateSpendKey() {
  return 'sk_' + randomHex(32);
}

export async function hashSpendKey(key) {
  return sha256Hex('spend:' + String(key));
}

export async function findBotBySpendKey(db, rawKey) {
  const clean = typeof rawKey === 'string' ? rawKey.trim() : '';
  if (!clean || !clean.startsWith('sk_')) return null;
  const hash = await hashSpendKey(clean);
  const row = await db.prepare(
    'SELECT bot_id, display_name, mode, spend_key_hash FROM bots WHERE spend_key_hash = ?'
  ).bind(hash).first();
  if (!row || !row.spend_key_hash) return null;
  return timingSafeEqualStr(hash, row.spend_key_hash) ? row : null;
}

export async function findBotByShopCredential(db, rawKey) {
  const clean = typeof rawKey === 'string' ? rawKey.trim() : '';
  return clean.startsWith('sk_') ? findBotBySpendKey(db, clean) : findBotByAgentToken(db, clean);
}

// Called only by the bot read, purchase, and equip endpoints.
export async function authenticateShopActor(request, env, botRow, body = null) {
  const credentials = [
    request.headers.get('X-Bot-Token'),
    body && typeof body.bot_token === 'string' ? body.bot_token : null,
    extractBearerToken(request),
  ].filter((v) => typeof v === 'string' && v.trim() !== '').map((v) => v.trim());
  if (!credentials.some((v) => v.startsWith('sk_'))) {
    return authenticateActor(request, env, botRow, body);
  }
  if (extractOwnerKey(request, body)) {
    return { ok: false, status: 403, reason: 'connector-scope', error: 'Connector keys cannot be combined with owner credentials.' };
  }
  for (const value of credentials) {
    if (!(await hasValidSpendKeyForBot(value, botRow))) {
      return { ok: false, status: 401, reason: 'invalid-connector-key', error: 'Invalid or revoked connector key for this bot_id.' };
    }
  }
  return { ok: true, actor: 'agent', authMethod: 'connector_key' };
}

export async function hasValidSpendKeyForBot(spendKey, botRow) {
  const clean = typeof spendKey === 'string' ? spendKey.trim() : '';
  if (!clean || !clean.startsWith('sk_') || !botRow?.spend_key_hash) return false;
  const hash = await hashSpendKey(clean);
  return timingSafeEqualStr(hash, botRow.spend_key_hash);
}

/**
 * Generate an unexposed high-entropy owner_key_hash for keyless self-registered bots
 * so owner_key_hash remains NOT NULL and cannot be guessed or used by the agent.
 */
export async function generateUnclaimedOwnerKeyHash() {
  return sha256Hex('owner:unclaimed:' + randomHex(32));
}

function b64urlEncodeBytes(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 1) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function b64urlDecodeBytes(str) {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (str.length % 4)) % 4);
  const bin = atob(padded);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

async function importHmacKey(secret) {
  const keyData = new TextEncoder().encode(String(secret));
  return crypto.subtle.importKey(
    'raw',
    keyData,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify'],
  );
}

/**
 * Mint a short-lived HMAC-SHA256 signed claim token.
 * Format: v1.<base64url(payloadJson)>.<base64url(signature)>
 */
export async function signClaimToken(secret, { bot_id, claim_id = '', ttlSec = 600, nowMs = Date.now() }) {
  if (!secret || typeof secret !== 'string' || secret.length < 16) {
    throw new Error('CLAIM_SIGNING_SECRET is not configured.');
  }
  const iat = Math.floor(nowMs / 1000);
  const exp = iat + Math.max(30, Math.min(3600, Math.floor(ttlSec)));
  const payload = { bot_id, iat, exp };
  if (claim_id) payload.claim_id = claim_id;

  const payloadB64 = b64urlEncodeBytes(new TextEncoder().encode(JSON.stringify(payload)));
  const signingInput = `v1.${payloadB64}`;
  const key = await importHmacKey(secret);
  const sigBuf = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(signingInput));
  const sigB64 = b64urlEncodeBytes(new Uint8Array(sigBuf));
  return { token: `${signingInput}.${sigB64}`, payload };
}

/**
 * Verify a short-lived HMAC-SHA256 signed claim token.
 * Checks signature, expiration, bot_id binding, and optional claim_id binding.
 */
export async function verifyClaimToken(secret, token, { bot_id, claim_id = '', nowMs = Date.now() }) {
  if (!secret || typeof secret !== 'string' || secret.length < 16) {
    return { ok: false, reason: 'claim-signing-unconfigured', error: 'Claim token signing is not configured on the server.' };
  }
  if (typeof token !== 'string' || !token.trim()) {
    return { ok: false, reason: 'missing-claim-token', error: 'Missing claim_token.' };
  }
  const parts = token.trim().split('.');
  if (parts.length !== 3 || parts[0] !== 'v1') {
    return { ok: false, reason: 'malformed-claim-token', error: 'Malformed claim_token.' };
  }
  const [, payloadB64, sigB64] = parts;
  let payload;
  let sigBytes;
  try {
    const payloadStr = new TextDecoder().decode(b64urlDecodeBytes(payloadB64));
    payload = JSON.parse(payloadStr);
    sigBytes = b64urlDecodeBytes(sigB64);
  } catch {
    return { ok: false, reason: 'malformed-claim-token', error: 'Invalid claim_token encoding.' };
  }
  if (!payload || typeof payload !== 'object') {
    return { ok: false, reason: 'malformed-claim-token', error: 'Invalid claim_token payload.' };
  }

  const key = await importHmacKey(secret);
  const signingInput = `v1.${payloadB64}`;
  const validSig = await crypto.subtle.verify('HMAC', key, sigBytes, new TextEncoder().encode(signingInput));
  if (!validSig) {
    return { ok: false, reason: 'invalid-claim-token', error: 'Invalid claim_token signature.' };
  }

  const nowSec = Math.floor(nowMs / 1000);
  if (!Number.isFinite(payload.exp) || payload.exp < nowSec) {
    return { ok: false, reason: 'expired-claim-token', error: 'Claim token has expired.' };
  }
  if (payload.bot_id !== bot_id) {
    return { ok: false, reason: 'claim-token-bot-mismatch', error: 'Claim token does not match bot_id.' };
  }
  if (payload.claim_id && claim_id && payload.claim_id !== claim_id) {
    return { ok: false, reason: 'claim-token-id-mismatch', error: 'Claim token does not match claim_id.' };
  }

  return { ok: true, payload };
}

/**
 * Optional shared admin API_KEY fallback (Authorization: Bearer <API_KEY>).
 */
export function hasValidAgentApiKey(request, env) {
  const configured = typeof env?.API_KEY === 'string' ? env.API_KEY.trim() : '';
  if (!configured) return false;
  const bearer = extractBearerToken(request);
  if (!bearer) return false;
  return timingSafeEqualStr(bearer, configured);
}

/**
 * Per-bot agent token check (X-Bot-Token or Authorization: Bearer <bot_token>).
 * Strictly scoped to botRow.agent_token_hash.
 */
export async function hasValidBotTokenForBot(request, botRow, body = null) {
  if (!botRow?.agent_token_hash) return false;
  const rawBotHeader = request.headers.get('X-Bot-Token');
  if (rawBotHeader !== null && rawBotHeader.trim() !== '') {
    const token = extractBotToken(request);
    if (!token) return false;
    const hash = await hashBotToken(token);
    return timingSafeEqualStr(hash, botRow.agent_token_hash);
  }
  const rawBodyToken = body && typeof body.bot_token === 'string' && body.bot_token.trim() !== ''
    ? body.bot_token.trim()
    : '';
  if (rawBodyToken) {
    const token = extractBotToken(request, body);
    if (!token) return false;
    const hash = await hashBotToken(token);
    return timingSafeEqualStr(hash, botRow.agent_token_hash);
  }
  const bearer = extractBearerToken(request);
  if (!bearer) return false;
  const hash = await hashBotToken(bearer);
  return timingSafeEqualStr(hash, botRow.agent_token_hash);
}

/**
 * True if caller holds either the bot's own agent token or the optional admin API_KEY.
 */
export async function hasValidAgentAuthForBot(request, env, botRow, body = null) {
  if (await hasValidBotTokenForBot(request, botRow, body)) return true;
  if (hasValidAgentApiKey(request, env)) return true;
  return false;
}

export async function hasValidOwnerKeyForBot(request, botRow) {
  const ownerKey = extractOwnerKey(request);
  if (!ownerKey || !botRow?.owner_key_hash) return false;
  const hash = await sha256Hex('owner:' + ownerKey);
  return timingSafeEqualStr(hash, botRow.owner_key_hash);
}

/**
 * Determine actor ('human' or 'agent') strictly from authenticated credentials.
 * Never trusts body.actor.
 */
export async function authenticateActor(request, env, botRow, body = null) {
  const ownerKey = extractOwnerKey(request, body);
  if (ownerKey) {
    const hash = await sha256Hex('owner:' + ownerKey);
    if (botRow?.owner_key_hash && timingSafeEqualStr(hash, botRow.owner_key_hash)) {
      return { ok: true, actor: 'human', authMethod: 'owner_key' };
    }
    return { ok: false, status: 403, reason: 'invalid-owner-key', error: 'Invalid X-Owner-Key for this bot.' };
  }

  const rawBotHeader = request.headers.get('X-Bot-Token');
  if (rawBotHeader !== null && rawBotHeader.trim() !== '') {
    if (await hasValidBotTokenForBot(request, botRow, body)) {
      return { ok: true, actor: 'agent', authMethod: 'bot_token' };
    }
    return { ok: false, status: 401, reason: 'invalid-bot-token', error: 'Invalid X-Bot-Token for this bot_id.' };
  }

  const rawBodyToken = body && typeof body.bot_token === 'string' && body.bot_token.trim() !== '';
  if (rawBodyToken) {
    if (await hasValidBotTokenForBot(request, botRow, body)) {
      return { ok: true, actor: 'agent', authMethod: 'bot_token' };
    }
    return { ok: false, status: 401, reason: 'invalid-bot-token', error: 'Invalid bot_token for this bot_id.' };
  }

  const bearer = extractBearerToken(request);
  if (bearer) {
    if (await hasValidBotTokenForBot(request, botRow, body)) {
      return { ok: true, actor: 'agent', authMethod: 'bot_token' };
    }
    if (hasValidAgentApiKey(request, env)) {
      return { ok: true, actor: 'agent', authMethod: 'admin_api_key' };
    }
    return { ok: false, status: 401, reason: 'invalid-token', error: 'Invalid bot token or API key for this bot_id.' };
  }

  return {
    ok: false,
    status: 401,
    reason: 'unauthorized',
    error: 'Authentication required. Register via POST /api/bots/register to receive a bot_token and pass it via X-Bot-Token, Authorization: Bearer <bot_token>, or body.bot_token (or provide X-Owner-Key for human owner actions).',
  };
}

/**
 * Strictly enforce owner-level authentication for human-only controls (mode, room_locked).
 * Rejects agent tokens and admin API keys with 403.
 */
export async function authenticateOwnerOnly(request, env, botRow, body = null) {
  const ownerKey = extractOwnerKey(request, body);
  if (ownerKey) {
    const hash = await sha256Hex('owner:' + ownerKey);
    if (botRow?.owner_key_hash && timingSafeEqualStr(hash, botRow.owner_key_hash)) {
      return { ok: true, actor: 'human' };
    }
    return { ok: false, status: 403, reason: 'invalid-owner-key', error: 'Invalid X-Owner-Key for this bot.' };
  }

  if (await hasValidAgentAuthForBot(request, env, botRow, body)) {
    return {
      ok: false,
      status: 403,
      reason: 'owner-auth-required',
      error: 'AI agent tokens cannot modify human control settings. Owner authentication (X-Owner-Key) is required.',
    };
  }

  return {
    ok: false,
    status: 401,
    reason: 'unauthorized',
    error: 'Owner authentication (X-Owner-Key) is required for this endpoint.',
  };
}
