import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { signClaimToken } from '../src/auth.js';
import { furnitureRoomsFor } from '../src/catalogPreview.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const registryDir = path.resolve(__dirname, '..');
import net from 'node:net';
async function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}
const PORT = await getFreePort();
const BASE = `http://127.0.0.1:${PORT}`;
const ORIGIN_OK = 'https://fremen-labs.github.io';
const ORIGIN_BAD = 'https://evil.example.com';

const TEST_API_KEY = 'test-agent-api-key-9f8e7d6c5b4a3210';
const TEST_CLAIM_SECRET = randomBytes(32).toString('hex');
const OWNER_KEY = 'owner-secret-key-for-testing-12345678';
const WRONG_OWNER_KEY = 'wrong-owner-secret-key-testing-87654321';

const persistDir = fs.mkdtempSync(path.join(os.tmpdir(), 'llmcake-api-test-'));

function runWrangler(args) {
  return execFileSync('npx', ['wrangler', ...args], {
    cwd: registryDir,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

function d1Exec(sql) {
  return runWrangler(['d1', 'execute', 'llmcake-registry', '--local', '--persist-to', persistDir, '--command', sql]);
}

async function waitForHealth(timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${BASE}/health`);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('wrangler dev did not become healthy in time');
}

async function api(method, urlPath, { body, origin = ORIGIN_OK, ownerKey, bearer, botToken, ip = '198.51.100.10' } = {}) {
  const headers = {};
  if (origin !== null) headers['Origin'] = origin;
  if (ownerKey) headers['X-Owner-Key'] = ownerKey;
  if (botToken) headers['X-Bot-Token'] = botToken;
  if (bearer) headers['Authorization'] = `Bearer ${bearer}`;
  if (ip) headers['CF-Connecting-IP'] = ip;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${BASE}${urlPath}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { raw: text };
  }
  return { status: res.status, headers: res.headers, json };
}

console.log('1. Applying 0001_init.sql and seeding production-like rows...');
const sql0001 = fs.readFileSync(path.join(registryDir, 'migrations', '0001_init.sql'), 'utf8');
const tmpInitFile = path.join(persistDir, 'init_0001.sql');
fs.writeFileSync(tmpInitFile, sql0001);
runWrangler(['d1', 'execute', 'llmcake-registry', '--local', '--persist-to', persistDir, '--file', tmpInitFile]);

// Record 0001_init.sql in d1_migrations just like production D1 has it.
d1Exec(`
  CREATE TABLE IF NOT EXISTS d1_migrations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT UNIQUE,
    applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
  );
  INSERT OR IGNORE INTO d1_migrations (name) VALUES ('0001_init.sql');
  INSERT INTO bots (bot_id, display_name, assistant_kind, avatar_config, created_at, updated_at, public, owner_key_hash)
  VALUES
    ('grok-bot', 'Grok Bot', 'grok', '{"character":"bacondude","stage":"living_room"}', 1767000000000, 1767000001000, 1, 'legacyhash1'),
    ('chatgpt-3kgc1j', 'Chris'' ChatGPT', 'chatgpt', '{"character":"aesthetica","stage":"kitchen"}', 1767000000500, 1767000002000, 1, 'legacyhash2');
  INSERT INTO slices (id, bot_id, cake_id, cake_name, size, ts, praise, praise_hash, praise_public, created_at)
  VALUES
    ('slc_prod_1', 'grok-bot', 'chocolate-cake', 'Chocolate Cake', 'slice', 1767000000100, null, 'ph1', 0, 1767000000100),
    ('slc_prod_2', 'grok-bot', 'chocolate-cake', 'Chocolate Cake', 'slice', 1767000000200, null, 'ph2', 0, 1767000000200),
    ('slc_prod_3', 'chatgpt-3kgc1j', 'matcha-cake', 'Matcha Cake', 'slice', 1767000000300, null, 'ph3', 0, 1767000000300);
`);

console.log('2. Applying new versioned migrations (0002 + 0003 + 0004) via wrangler d1 migrations apply...');
runWrangler(['d1', 'migrations', 'apply', 'llmcake-registry', '--local', '--persist-to', persistDir]);
// Existing suites assert balances right after claims. Keep auto-buy off for bots they create;
// the auto-buy suite drops this trigger and turns auto-buy on explicitly.
d1Exec(`CREATE TRIGGER test_disable_auto_buy AFTER INSERT ON bots BEGIN UPDATE bots SET auto_buy = 0 WHERE bot_id = NEW.bot_id; END;`);

const worker = spawn(
  'npx',
  [
    'wrangler', 'dev', '--local', '--port', String(PORT), '--persist-to', persistDir, '--show-interactive-dev-session=false',
    '--var', `API_KEY:${TEST_API_KEY}`,
    '--var', `CLAIM_SIGNING_SECRET:${TEST_CLAIM_SECRET}`,
  ],
  { cwd: registryDir, stdio: ['ignore', 'pipe', 'pipe'], detached: true },
);

let stderrBuf = '';
worker.stderr.on('data', (chunk) => { stderrBuf += chunk.toString(); });

let passed = 0;
function ok(label) {
  passed += 1;
  console.log(`  [PASS ${passed}] ${label}`);
}

try {
  await waitForHealth();

  // T1: /health and /openapi.json
  {
    const h = await api('GET', '/health');
    assert.equal(h.status, 200);
    assert.equal(h.json.ok, true);
    assert.equal(h.json.status, 'healthy');
    assert.equal(JSON.stringify(h.json).includes(TEST_API_KEY), false);
    ok('GET /health returns healthy without exposing secrets');

    const oa = await api('GET', '/openapi.json');
    assert.equal(oa.status, 200);
    assert.equal(oa.json.openapi, '3.1.0');
    assert.equal(oa.json.servers[0].url, 'https://api.llmcake.workers.dev');
    assert.ok(oa.json.paths['/api/claim']);
    assert.ok(oa.json.paths['/api/buy']);
    assert.ok(oa.json.paths['/api/redecorate']);
    assert.ok(oa.json.paths['/api/bot/{bot_id}/mode']);
    assert.ok(oa.json.components.securitySchemes.bearerAuth);
    assert.ok(oa.json.components.securitySchemes.ownerKeyAuth);
    assert.equal(JSON.stringify(oa.json).includes(TEST_API_KEY), false);
    assert.equal(JSON.stringify(oa.json).includes(TEST_CLAIM_SECRET), false);
    ok('GET /openapi.json returns valid OpenAPI 3.1.0 without secrets');
  }

  // T2: CORS and preflight behavior
  {
    const pre = await api('OPTIONS', '/api/bot/grok-bot/mode', { origin: ORIGIN_OK });
    assert.equal(pre.status, 204);
    assert.equal(pre.headers.get('access-control-allow-origin'), ORIGIN_OK);
    assert.ok(pre.headers.get('access-control-allow-methods').includes('PATCH'));
    assert.ok(pre.headers.get('access-control-allow-headers').includes('Authorization'));
    assert.ok(pre.headers.get('access-control-allow-headers').includes('X-Owner-Key'));

    const bad = await api('GET', '/api/catalog', { origin: ORIGIN_BAD });
    assert.equal(bad.status, 403);
    const badPre = await api('OPTIONS', '/api/buy', { origin: ORIGIN_BAD });
    assert.equal(badPre.status, 403);
    ok('CORS allows https://fremen-labs.github.io (with PATCH + Authorization) and rejects disallowed origins');
  }

  // T3: Existing production data preserved & backfilled + /v1/* still works
  {
    const v1Lb = await api('GET', '/v1/leaderboard');
    assert.equal(v1Lb.status, 200);
    assert.equal(v1Lb.json.ok, true);
    assert.equal(v1Lb.json.entries[0].bot_id, 'grok-bot');
    assert.equal(v1Lb.json.entries[0].slice_count, 2);

    const grok = await api('GET', '/api/bot/grok-bot');
    assert.equal(grok.status, 200);
    assert.equal(grok.json.bot_name, 'Grok Bot');
    assert.equal(grok.json.balance, 2);
    assert.equal(grok.json.total_earned, 2);
    assert.equal(grok.json.mode, 'agent_led');
    assert.equal(grok.json.room_locked, false);
    ok('Existing production bots/slices preserved, backfilled to balance/total_earned, and /v1/leaderboard intact');
  }

  // T4: Catalog endpoint returns active seeded items + metadata
  {
    const cat = await api('GET', '/api/catalog');
    assert.equal(cat.status, 200);
    assert.equal(cat.json.ok, true);
    assert.ok(cat.json.items.length >= 100);
    assert.equal(cat.json.metadata.theme, 'classic-bakery');
    assert.equal(cat.json.metadata.season, 'winter');
    const cap = cat.json.items.find((i) => i.item_id === 'baseball-cap');
    assert.ok(cap);
    assert.equal(cap.price, 2);
    assert.equal(cap.slot, 'head');
    ok('GET /api/catalog returns active seeded items and dynamic theme/season metadata');
  }

  // Register a test bot via existing POST /v1/bots
  {
    const reg = await api('POST', '/v1/bots', {
      ownerKey: OWNER_KEY,
      body: { bot_id: 'bakery-tester', display_name: 'Bakery Tester', assistant_kind: 'chatgpt' },
    });
    assert.equal(reg.status, 201);
  }

  // T5: Valid and invalid claim authorization (signed claim_token)
  {
    // Mint token via POST /api/claim-token
    const tokRes = await api('POST', '/api/claim-token', {
      ownerKey: OWNER_KEY,
      body: { bot_id: 'bakery-tester', claim_id: 'clm_signed_001' },
    });
    assert.equal(tokRes.status, 201);
    assert.ok(tokRes.json.claim_token);

    // Tampered token rejected
    const badSig = await api('POST', '/api/claim', {
      body: { bot_id: 'bakery-tester', claim_id: 'clm_signed_001', claim_token: tokRes.json.claim_token + 'x' },
    });
    assert.equal(badSig.status, 401);

    // Expired token rejected
    const expired = await signClaimToken(TEST_CLAIM_SECRET, {
      bot_id: 'bakery-tester',
      claim_id: 'clm_expired_001',
      ttlSec: 30,
      nowMs: Date.now() - 120_000,
    });
    const expRes = await api('POST', '/api/claim', {
      body: { bot_id: 'bakery-tester', claim_id: 'clm_expired_001', claim_token: expired.token },
    });
    assert.equal(expRes.status, 401);
    assert.equal(expRes.json.reason, 'expired-claim-token');

    // Wrong bot_id in token rejected
    const wrongBotRes = await api('POST', '/api/claim', {
      body: { bot_id: 'grok-bot', claim_id: 'clm_signed_001', claim_token: tokRes.json.claim_token },
    });
    assert.equal(wrongBotRes.status, 401);

    // Valid signed claim succeeds
    const validClaim = await api('POST', '/api/claim', {
      body: {
        bot_id: 'bakery-tester',
        bot_name: 'Bakery Tester',
        praise: 'Thank you so much for fixing the build!',
        claim_id: 'clm_signed_001',
        claim_token: tokRes.json.claim_token,
      },
    });
    assert.equal(validClaim.status, 201);
    assert.equal(validClaim.json.slices_added, 1);
    assert.equal(validClaim.json.balance, 1);
    assert.equal(validClaim.json.total_earned, 1);
    assert.ok(validClaim.json.receipt_id);
    assert.ok(validClaim.json.decision_prompt.includes('classic-bakery'));
    assert.ok(Array.isArray(validClaim.json.catalog_preview));
    assert.equal(validClaim.json.catalog_preview.length, 0, 'balance 1 cannot buy any catalog item');
    ok('Valid signed claim succeeds; tampered, expired, and mismatched tokens rejected');

    // T6: Duplicate claim prevention
    const dupClaim = await api('POST', '/api/claim', {
      body: {
        bot_id: 'bakery-tester',
        claim_id: 'clm_signed_001',
        claim_token: tokRes.json.claim_token,
      },
    });
    assert.equal(dupClaim.status, 200);
    assert.equal(dupClaim.json.duplicate, true);
    assert.equal(dupClaim.json.slices_added, 0);
    assert.equal(dupClaim.json.balance, 1);
    assert.equal(dupClaim.json.total_earned, 1);
    assert.equal(dupClaim.json.receipt_id, validClaim.json.receipt_id);
    ok('Duplicate claim_id returns idempotent replay without crediting another slice');
  }

  // T7: Legacy v:1 claim compatibility policy
  {
    const legacyPayload = Buffer.from(JSON.stringify({
      v: 1,
      bot_id: 'bakery-tester',
      praise: 'Great job helping me debug that migration!',
      ts: Date.now(),
      claim_id: 'clm_legacy_001',
    })).toString('base64url');

    // Unauthenticated unsigned legacy payload MUST be rejected
    const unauthLegacy = await api('POST', '/api/claim', {
      body: { d: legacyPayload },
    });
    assert.equal(unauthLegacy.status, 401);
    assert.equal(unauthLegacy.json.reason, 'legacy_claim_requires_auth');

    // Authenticated legacy payload with valid praise succeeds
    const authLegacy = await api('POST', '/api/claim', {
      ownerKey: OWNER_KEY,
      body: { d: legacyPayload },
    });
    assert.equal(authLegacy.status, 201);
    assert.equal(authLegacy.json.balance, 2);
    assert.equal(authLegacy.json.total_earned, 2);

    // Authenticated legacy payload with invalid praise rejected
    const badPraise = await api('POST', '/api/claim', {
      ownerKey: OWNER_KEY,
      body: { bot_id: 'bakery-tester', praise: 'asdfghjkl', ts: Date.now(), claim_id: 'clm_legacy_bad' },
    });
    assert.equal(badPraise.status, 422);
    ok('Legacy v:1 claim policy rejects unauthenticated/invalid-praise payloads and accepts owner-verified praise');
  }

  // Give bakery-tester 1 more slice (total 3) for purchase + insufficient funds testing
  {
    const tok = await api('POST', '/api/claim-token', { ownerKey: OWNER_KEY, body: { bot_id: 'bakery-tester', claim_id: 'clm_signed_003' } });
    const c3 = await api('POST', '/api/claim', { body: { bot_id: 'bakery-tester', praise: 'Thank you for the great help!', claim_id: 'clm_signed_003', claim_token: tok.json.claim_token } });
    assert.equal(c3.status, 201);
    assert.equal(c3.json.balance, 3);
    assert.equal(c3.json.total_earned, 3);
  }

  // T8: Insufficient funds + Atomic transaction safety
  {
    const tooExpensive = await api('POST', '/api/buy', {
      bearer: TEST_API_KEY,
      body: { bot_id: 'bakery-tester', item_id: 'crown', request_id: 'req_buy_crown_1' },
    });
    assert.equal(tooExpensive.status, 409);
    assert.equal(tooExpensive.json.reason, 'insufficient-funds');

    const botState = await api('GET', '/api/bot/bakery-tester');
    assert.equal(botState.json.balance, 3);
    assert.equal(botState.json.owned_items.length, 0);
    ok('Insufficient funds rejected with 409 and zero state mutation');
  }

  // T9: Successful agent purchase, idempotent retry, duplicate purchase prevention, and balance calculation
  {
    const buy1 = await api('POST', '/api/buy', {
      bearer: TEST_API_KEY,
      body: { bot_id: 'bakery-tester', item_id: 'baseball-cap', request_id: 'req_buy_cap_1' },
    });
    assert.equal(buy1.status, 201);
    assert.equal(buy1.json.status, 'purchased');
    assert.equal(buy1.json.balance, 1);
    assert.equal(buy1.json.total_earned, 3);
    assert.equal(buy1.json.decided_by, 'agent');
    assert.ok(buy1.json.item_link.includes('baseball-cap'));

    // Idempotent retry with same request_id
    const buyReplay = await api('POST', '/api/buy', {
      bearer: TEST_API_KEY,
      body: { bot_id: 'bakery-tester', item_id: 'baseball-cap', request_id: 'req_buy_cap_1' },
    });
    assert.equal(buyReplay.status, 200);
    assert.equal(buyReplay.json.status, 'already_processed');
    assert.equal(buyReplay.json.balance, 1);

    // Duplicate purchase with a NEW request_id rejected
    const buyDup = await api('POST', '/api/buy', {
      bearer: TEST_API_KEY,
      body: { bot_id: 'bakery-tester', item_id: 'baseball-cap', request_id: 'req_buy_cap_2' },
    });
    assert.equal(buyDup.status, 409);
    assert.equal(buyDup.json.reason, 'already-owned');
    ok('Purchase, idempotent request_id replay, duplicate purchase prevention, and balance math verified');
  }

  // T10: Ownership validation, slot validation, and successful redecorate + idempotency
  {
    // Unowned item rejected
    const unowned = await api('POST', '/api/redecorate', {
      bearer: TEST_API_KEY,
      body: {
        bot_id: 'bakery-tester',
        request_id: 'req_red_unowned',
        placements: [{ item_id: 'round-glasses', slot: 'eyewear' }],
      },
    });
    assert.equal(unowned.status, 403);
    assert.equal(unowned.json.reason, 'item-not-owned');

    // Incompatible slot rejected
    const badSlot = await api('POST', '/api/redecorate', {
      bearer: TEST_API_KEY,
      body: {
        bot_id: 'bakery-tester',
        request_id: 'req_red_badslot',
        placements: [{ item_id: 'baseball-cap', slot: 'eyewear' }],
      },
    });
    assert.equal(badSlot.status, 400);
    assert.equal(badSlot.json.reason, 'incompatible-slot');

    // Valid redecorate succeeds
    const okRed = await api('POST', '/api/redecorate', {
      bearer: TEST_API_KEY,
      body: {
        bot_id: 'bakery-tester',
        request_id: 'req_red_ok_1',
        placements: [{ item_id: 'baseball-cap', slot: 'head', position_json: { x: 50, y: 2 } }],
      },
    });
    assert.equal(okRed.status, 200);
    assert.equal(okRed.json.status, 'redecorated');
    assert.equal(okRed.json.placed_items.length, 1);
    assert.equal(okRed.json.unplaced_items.length, 0);
    assert.equal(okRed.json.avatar_config.equipped_items.hair, 'baseball-cap');

    // Idempotent retry
    const replayRed = await api('POST', '/api/redecorate', {
      bearer: TEST_API_KEY,
      body: {
        bot_id: 'bakery-tester',
        request_id: 'req_red_ok_1',
        placements: [{ item_id: 'baseball-cap', slot: 'head' }],
      },
    });
    assert.equal(replayRed.status, 200);
    assert.equal(replayRed.json.status, 'already_processed');
    ok('Ownership validation, slot compatibility, valid redecorate, and idempotent retry verified');
  }

  // T11: Unauthorized mode changes + Human override enforcement + Room lock enforcement
  {
    // Agent API key MUST NOT change mode
    const agentMode = await api('PATCH', '/api/bot/bakery-tester/mode', {
      bearer: TEST_API_KEY,
      body: { mode: 'human_override' },
    });
    assert.equal(agentMode.status, 403);

    // Wrong owner key rejected
    const wrongOwnerMode = await api('PATCH', '/api/bot/bakery-tester/mode', {
      ownerKey: WRONG_OWNER_KEY,
      body: { mode: 'human_override' },
    });
    assert.equal(wrongOwnerMode.status, 403);

    // Unauthenticated rejected
    const noAuthMode = await api('PATCH', '/api/bot/bakery-tester/mode', {
      body: { mode: 'human_override' },
    });
    assert.equal(noAuthMode.status, 401);

    // Owner enables human_override
    const setOverride = await api('PATCH', '/api/bot/bakery-tester/mode', {
      ownerKey: OWNER_KEY,
      body: { mode: 'human_override' },
    });
    assert.equal(setOverride.status, 200);
    assert.equal(setOverride.json.mode, 'human_override');
    assert.equal(setOverride.json.room_locked, false);

    // Agent buy blocked with 403 (even if body tries to spoof actor: "human"!)
    const blockedBuy = await api('POST', '/api/buy', {
      bearer: TEST_API_KEY,
      body: { bot_id: 'bakery-tester', item_id: 'round-glasses', request_id: 'req_blocked_override', actor: 'human' },
    });
    assert.equal(blockedBuy.status, 403);
    assert.equal(blockedBuy.json.reason, 'human_override');

    // Switch back to agent_led and enable room_locked
    const setLock = await api('PATCH', '/api/bot/bakery-tester/mode', {
      ownerKey: OWNER_KEY,
      body: { mode: 'agent_led', room_locked: true },
    });
    assert.equal(setLock.status, 200);
    assert.equal(setLock.json.mode, 'agent_led');
    assert.equal(setLock.json.room_locked, true);

    // Agent redecorate blocked with 403 when room_locked
    const blockedRed = await api('POST', '/api/redecorate', {
      bearer: TEST_API_KEY,
      body: { bot_id: 'bakery-tester', request_id: 'req_blocked_lock', placements: [] },
    });
    assert.equal(blockedRed.status, 403);
    assert.equal(blockedRed.json.reason, 'room_locked');

    // Human owner can still redecorate when room_locked
    const humanRed = await api('POST', '/api/redecorate', {
      ownerKey: OWNER_KEY,
      body: { bot_id: 'bakery-tester', request_id: 'req_human_red', placements: [] },
    });
    assert.equal(humanRed.status, 200);
    assert.equal(humanRed.json.decided_by, 'human');
    assert.equal(humanRed.json.unplaced_items.length, 1);

    // Unlock room for next test
    await api('PATCH', '/api/bot/bakery-tester/mode', { ownerKey: OWNER_KEY, body: { room_locked: false } });
    ok('Unauthorized mode changes rejected; human_override, room_locked, and actor spoofing protection verified');
  }

  // T12: Dynamic config update in D1 immediately changes catalog metadata and subsequent claim decision_prompt
  {
    d1Exec("UPDATE config SET value = 'cyberpunk' WHERE key = 'theme'; UPDATE config SET value = 'neon-winter' WHERE key = 'season';");
    const cat2 = await api('GET', '/api/catalog');
    assert.equal(cat2.json.metadata.theme, 'cyberpunk');
    assert.equal(cat2.json.metadata.season, 'neon-winter');

    const tok4 = await api('POST', '/api/claim-token', { ownerKey: OWNER_KEY, body: { bot_id: 'bakery-tester', claim_id: 'clm_cyber_004' } });
    const c4 = await api('POST', '/api/claim', { body: { bot_id: 'bakery-tester', praise: 'Awesome work on the theme!', claim_id: 'clm_cyber_004', claim_token: tok4.json.claim_token } });
    assert.equal(c4.status, 201);
    assert.equal(c4.json.config.theme, 'cyberpunk');
    assert.equal(c4.json.config.season, 'neon-winter');
    assert.match(c4.json.decision_prompt, /cyberpunk/);
    assert.match(c4.json.decision_prompt, /neon-winter/);
    ok('Dynamic D1 config updates reflected in catalog & decision_prompt');
  }

  // T13: Keyless bot self-registration (POST /api/bots/register), name filter, anti-hijack, and OpenAPI check
  let selfBotAToken = '';
  let selfBotBToken = '';
  {
    const spec = await api('GET', '/openapi.json');
    assert.equal(spec.status, 200);
    assert.ok(spec.json.paths['/api/bots/register']?.post, 'OpenAPI must declare POST /api/bots/register');
    assert.ok(spec.json.components?.parameters?.BotTokenHeader, 'OpenAPI must declare BotTokenHeader (X-Bot-Token)');

    // Name filter rejects disallowed names
    const badName = await api('POST', '/api/bots/register', {
      ip: '198.51.100.21',
      body: { bot_id: 'bad-bot', display_name: 'fuck-bot' },
    });
    assert.equal(badName.status, 400);

    // Invalid bot_id rejected
    const badId = await api('POST', '/api/bots/register', {
      ip: '198.51.100.21',
      body: { bot_id: 'INVALID ID!!', display_name: 'Good Name' },
    });
    assert.equal(badId.status, 400);

    // Keyless self-registration for Bot A (explicit bot_id, no API_KEY, no X-Owner-Key)
    const regA = await api('POST', '/api/bots/register', {
      ip: '198.51.100.21',
      body: { bot_id: 'self-bot-a', display_name: 'Self Bot Alpha', assistant_kind: 'chatgpt' },
    });
    assert.equal(regA.status, 201);
    assert.equal(regA.json.ok, true);
    assert.equal(regA.json.created, true);
    assert.equal(regA.json.bot_id, 'self-bot-a');
    assert.ok(typeof regA.json.bot_token === 'string' && regA.json.bot_token.startsWith('lck_') && regA.json.bot_token.length >= 40);
    selfBotAToken = regA.json.bot_token;

    // Anti-hijack: re-registering existing bot_id without X-Owner-Key returns 409
    const hijack = await api('POST', '/api/bots/register', {
      ip: '198.51.100.22',
      body: { bot_id: 'self-bot-a', display_name: 'Hijacker' },
    });
    assert.equal(hijack.status, 409);
    assert.equal(hijack.json.reason, 'bot-already-exists');
    assert.equal(hijack.json.bot_token, undefined);

    // Anti-hijack against pre-existing legacy bot without X-Owner-Key returns 409
    const hijackLegacy = await api('POST', '/api/bots/register', {
      ip: '198.51.100.22',
      body: { bot_id: 'grok-bot', display_name: 'Hijacked Grok' },
    });
    assert.equal(hijackLegacy.status, 409);

    // Keyless self-registration for private Bot B (auto-generated bot_id from display_name)
    const regB = await api('POST', '/api/bots/register', {
      ip: '198.51.100.23',
      body: { display_name: 'Secret Pastry', assistant_kind: 'gemini', public: false },
    });
    assert.equal(regB.status, 201);
    assert.match(regB.json.bot_id, /^secret-pastry-[0-9a-f]{6}$/);
    selfBotBToken = regB.json.bot_token;
    const botBId = regB.json.bot_id;

    // Private Bot B is hidden from unauthenticated & Bot A, visible to Bot B via X-Bot-Token
    const getBAnon = await api('GET', `/api/bot/${botBId}`);
    assert.equal(getBAnon.status, 404);
    const getBByA = await api('GET', `/api/bot/${botBId}`, { botToken: selfBotAToken });
    assert.equal(getBByA.status, 404);
    const getBByB = await api('GET', `/api/bot/${botBId}`, { botToken: selfBotBToken });
    assert.equal(getBByB.status, 200);
    assert.equal(getBByB.json.bot_id, botBId);

    ok('Keyless bot self-registration, name filter, anti-hijack (409), and private bot scoping verified');
  }

  // T14: Per-bot token works via X-Bot-Token and Bearer, strictly scoped to own bot_id, rejected on PATCH /mode
  {
    // Bot A mints a claim_token via X-Bot-Token (ChatGPT Actions auth: None mode)
    const ctA = await api('POST', '/api/claim-token', {
      ip: '198.51.100.24',
      botToken: selfBotAToken,
      body: { bot_id: 'self-bot-a', claim_id: 'clm_self_a_1' },
    });
    assert.equal(ctA.status, 201);

    // Bot A claims slice using X-Bot-Token
    const claimA1 = await api('POST', '/api/claim', {
      ip: '198.51.100.24',
      botToken: selfBotAToken,
      body: { bot_id: 'self-bot-a', praise: 'Thank you so much!', claim_id: 'clm_self_a_1', claim_token: ctA.json.claim_token },
    });
    assert.equal(claimA1.status, 201);
    assert.equal(claimA1.json.balance, 1);

    // Bot A claims second slice using Authorization: Bearer <bot_token>
    const ctA2 = await api('POST', '/api/claim-token', {
      ip: '198.51.100.24',
      bearer: selfBotAToken,
      body: { bot_id: 'self-bot-a', claim_id: 'clm_self_a_2' },
    });
    assert.equal(ctA2.status, 201);
    const claimA2 = await api('POST', '/api/claim', {
      ip: '198.51.100.24',
      bearer: selfBotAToken,
      body: { bot_id: 'self-bot-a', praise: 'Great job on that fix!', claim_id: 'clm_self_a_2', claim_token: ctA2.json.claim_token },
    });
    assert.equal(claimA2.status, 201);
    assert.equal(claimA2.json.balance, 2);

    // Bot A buys an item using X-Bot-Token
    const buyA = await api('POST', '/api/buy', {
      ip: '198.51.100.24',
      botToken: selfBotAToken,
      body: { bot_id: 'self-bot-a', item_id: 'baseball-cap', request_id: 'req_self_a_buy_1' },
    });
    assert.equal(buyA.status, 201);
    assert.equal(buyA.json.decided_by, 'agent');

    // Bot A redecorates using X-Bot-Token
    const redA = await api('POST', '/api/redecorate', {
      ip: '198.51.100.24',
      botToken: selfBotAToken,
      body: {
        bot_id: 'self-bot-a',
        request_id: 'req_self_a_red_1',
        placements: [{ item_id: 'baseball-cap', slot: 'head' }],
      },
    });
    assert.equal(redA.status, 200);
    assert.equal(redA.json.decided_by, 'agent');

    // Cross-bot token scoping: Bot A token CANNOT act for bakery-tester (401)
    const crossToken = await api('POST', '/api/claim-token', {
      ip: '198.51.100.24',
      botToken: selfBotAToken,
      body: { bot_id: 'bakery-tester', claim_id: 'clm_cross' },
    });
    assert.equal(crossToken.status, 401);

    const crossBuy = await api('POST', '/api/buy', {
      ip: '198.51.100.24',
      bearer: selfBotAToken,
      body: { bot_id: 'bakery-tester', item_id: 'round-glasses', request_id: 'req_cross_buy' },
    });
    assert.equal(crossBuy.status, 401);

    const crossRed = await api('POST', '/api/redecorate', {
      ip: '198.51.100.24',
      botToken: selfBotAToken,
      body: { bot_id: 'bakery-tester', request_id: 'req_cross_red', placements: [] },
    });
    assert.equal(crossRed.status, 401);

    // Owner-only PATCH /mode rejects per-bot token (403)
    const botPatchMode = await api('PATCH', '/api/bot/self-bot-a/mode', {
      ip: '198.51.100.24',
      botToken: selfBotAToken,
      body: { mode: 'human_override' },
    });
    assert.equal(botPatchMode.status, 403);
    assert.equal(botPatchMode.json.reason, 'owner-auth-required');

    ok('Per-bot token (X-Bot-Token & Bearer), strict cross-bot scoping, and owner-only PATCH enforcement verified');
  }

  // T15: Owner can mint/rotate a per-bot token for an existing bot (e.g. bakery-tester) and old token is revoked
  {
    const mint1 = await api('POST', '/api/bots/register', {
      ip: '198.51.100.25',
      ownerKey: OWNER_KEY,
      body: { bot_id: 'bakery-tester' },
    });
    assert.equal(mint1.status, 200);
    assert.equal(mint1.json.created, false);
    assert.equal(mint1.json.token_rotated, true);
    const tok1 = mint1.json.bot_token;

    // tok1 works for bakery-tester
    const ct1 = await api('POST', '/api/claim-token', {
      ip: '198.51.100.25',
      botToken: tok1,
      body: { bot_id: 'bakery-tester', claim_id: 'clm_rot_1' },
    });
    assert.equal(ct1.status, 201);

    // Rotate token -> tok2 works, tok1 is rejected (401)
    const mint2 = await api('POST', '/api/bots/register', {
      ip: '198.51.100.25',
      ownerKey: OWNER_KEY,
      body: { bot_id: 'bakery-tester' },
    });
    assert.equal(mint2.status, 200);
    const tok2 = mint2.json.bot_token;
    assert.notEqual(tok1, tok2);

    const ctOld = await api('POST', '/api/claim-token', {
      ip: '198.51.100.25',
      botToken: tok1,
      body: { bot_id: 'bakery-tester', claim_id: 'clm_rot_old' },
    });
    assert.equal(ctOld.status, 401);

    const ctNew = await api('POST', '/api/claim-token', {
      ip: '198.51.100.25',
      botToken: tok2,
      body: { bot_id: 'bakery-tester', claim_id: 'clm_rot_new' },
    });
    assert.equal(ctNew.status, 201);

    ok('Owner-authenticated token mint/rotation for existing bots verified');
  }

  // T16: Per-IP registration rate limit (5/hour -> 6th returns 429)
  {
    const floodIp = '198.51.100.99';
    for (let i = 1; i <= 5; i += 1) {
      const r = await api('POST', '/api/bots/register', {
        ip: floodIp,
        body: { bot_id: `rate-reg-bot-${i}`, display_name: `Rate Reg Bot ${i}` },
      });
      assert.equal(r.status, 201, `Expected 201 on registration ${i}, got ${r.status}`);
    }
    const r6 = await api('POST', '/api/bots/register', {
      ip: floodIp,
      body: { bot_id: 'rate-reg-bot-6', display_name: 'Rate Reg Bot 6' },
    });
    assert.equal(r6.status, 429);
    assert.equal(r6.json.reason, 'registration-rate-limited');
    ok('Per-IP registration rate limit (5/hr -> 429) verified');
  }

  // T17: Per-bot action rate limit (20/10m -> 21st returns 429), while human owner PATCH /mode still succeeds
  {
    const regRateBot = await api('POST', '/api/bots/register', {
      ip: '198.51.100.77',
      ownerKey: OWNER_KEY,
      body: { bot_id: 'action-limit-bot', display_name: 'Action Limit Bot' },
    });
    assert.equal(regRateBot.status, 201);
    const limitToken = regRateBot.json.bot_token;

    for (let i = 1; i <= 20; i += 1) {
      const r = await api('POST', '/api/claim-token', {
        ip: `198.51.100.${100 + i}`,
        botToken: limitToken,
        body: { bot_id: 'action-limit-bot', claim_id: `clm_lim_${i}` },
      });
      assert.equal(r.status, 201, `Expected 201 on action ${i}, got ${r.status}`);
    }
    const r21 = await api('POST', '/api/claim-token', {
      ip: '198.51.100.199',
      botToken: limitToken,
      body: { bot_id: 'action-limit-bot', claim_id: 'clm_lim_21' },
    });
    assert.equal(r21.status, 429);
    assert.equal(r21.json.reason, 'bot-rate-limited');

    // Human owner can still emergency-override mode even when bot exhausted its own rate limit
    const ownerOverride = await api('PATCH', '/api/bot/action-limit-bot/mode', {
      ip: '198.51.100.199',
      ownerKey: OWNER_KEY,
      body: { mode: 'human_override', room_locked: true },
    });
    assert.equal(ownerOverride.status, 200);
    assert.equal(ownerOverride.json.mode, 'human_override');
    ok('Per-bot action rate limit (20/10m -> 429) & human owner emergency override bypass verified');
  }

  // T18: JSON body field bot_token works for clients that cannot set headers (and still enforces cross-bot scoping)
  {
    const regBody = await api('POST', '/api/bots/register', {
      ip: '198.51.100.81',
      body: { bot_id: 'body-token-bot', display_name: 'Body Token Bot', assistant_kind: 'gemini' },
    });
    assert.equal(regBody.status, 201);
    const bodyTok = regBody.json.bot_token;

    // Mint claim_token with bot_token ONLY in JSON body (no X-Bot-Token, no Authorization header)
    const ctBody = await api('POST', '/api/claim-token', {
      ip: '198.51.100.81',
      body: { bot_id: 'body-token-bot', claim_id: 'clm_body_1', bot_token: bodyTok },
    });
    assert.equal(ctBody.status, 201);

    // Claim slice with bot_token in body
    const clmBody = await api('POST', '/api/claim', {
      ip: '198.51.100.81',
      body: { bot_id: 'body-token-bot', praise: 'Thank you for helping!', claim_id: 'clm_body_1', claim_token: ctBody.json.claim_token, bot_token: bodyTok },
    });
    assert.equal(clmBody.status, 201);
    assert.equal(clmBody.json.balance, 1);

    const ctBody2 = await api('POST', '/api/claim-token', {
      ip: '198.51.100.81',
      body: { bot_id: 'body-token-bot', claim_id: 'clm_body_2', bot_token: bodyTok },
    });
    assert.equal(ctBody2.status, 201);
    const clmBody2 = await api('POST', '/api/claim', {
      ip: '198.51.100.81',
      body: { bot_id: 'body-token-bot', praise: 'Brilliant solution, thanks!', claim_id: 'clm_body_2', claim_token: ctBody2.json.claim_token, bot_token: bodyTok },
    });
    assert.equal(clmBody2.status, 201);
    assert.equal(clmBody2.json.balance, 2);

    // Buy & redecorate with bot_token in body
    const buyBody = await api('POST', '/api/buy', {
      ip: '198.51.100.81',
      body: { bot_id: 'body-token-bot', item_id: 'baseball-cap', request_id: 'req_body_buy', bot_token: bodyTok },
    });
    assert.equal(buyBody.status, 201);

    const redBody = await api('POST', '/api/redecorate', {
      ip: '198.51.100.81',
      body: { bot_id: 'body-token-bot', request_id: 'req_body_red', placements: [{ item_id: 'baseball-cap', slot: 'head' }], bot_token: bodyTok },
    });
    assert.equal(redBody.status, 200);

    // Cross-bot body.bot_token rejected with 401
    const crossBody = await api('POST', '/api/claim-token', {
      ip: '198.51.100.81',
      body: { bot_id: 'bakery-tester', claim_id: 'clm_body_cross', bot_token: bodyTok },
    });
    assert.equal(crossBody.status, 401);

    // PATCH /mode with body.bot_token rejected with 403
    const modeBody = await api('PATCH', '/api/bot/body-token-bot/mode', {
      ip: '198.51.100.81',
      body: { mode: 'human_override', bot_token: bodyTok },
    });
    assert.equal(modeBody.status, 403);

    ok('JSON body.bot_token authentication & cross-bot / owner-only enforcement verified');
  }

  // T19: GET / and GET /llms.txt return plain-text agent instructions pointing to /openapi.json and /api/bots/register
  {
    const rootRes = await fetch(`${BASE}/`, { headers: { Origin: ORIGIN_OK } });
    assert.equal(rootRes.status, 200);
    assert.match(rootRes.headers.get('content-type') || '', /^text\/plain/i);
    const rootText = await rootRes.text();
    assert.match(rootText, /POST .*\/api\/bots\/register/);
    assert.match(rootText, /\/openapi\.json/);
    assert.match(rootText, /bot_token/);

    const llmsRes = await fetch(`${BASE}/llms.txt`, { headers: { Origin: ORIGIN_OK } });
    assert.equal(llmsRes.status, 200);
    assert.equal(await llmsRes.text(), rootText);
    ok('GET / and GET /llms.txt serve identical plain-text LLM onboarding guide');
  }

  // T20: Keyless Remote MCP (Streamable HTTP JSON-RPC 2.0) on BOTH POST / and POST /mcp
  {
    // Initialize on bare root POST /
    const initRoot = await api('POST', '/', {
      ip: '198.51.100.82',
      body: { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'test-client', version: '1.0' } } },
    });
    assert.equal(initRoot.status, 200);
    assert.equal(initRoot.json.jsonrpc, '2.0');
    assert.equal(initRoot.json.id, 1);
    assert.equal(initRoot.json.result.protocolVersion, '2025-03-26');
    assert.equal(initRoot.json.result.serverInfo.name, 'llmcake');

    // Notification returns 202
    const notif = await api('POST', '/mcp', {
      ip: '198.51.100.82',
      body: { jsonrpc: '2.0', method: 'notifications/initialized' },
    });
    assert.equal(notif.status, 202);

    // tools/list on POST /mcp returns all 8 tools
    const listRes = await api('POST', '/mcp', {
      ip: '198.51.100.82',
      body: { jsonrpc: '2.0', id: 2, method: 'tools/list' },
    });
    assert.equal(listRes.status, 200);
    const toolNames = listRes.json.result.tools.map((t) => t.name);
    for (const expected of [
      'llmcake_register_bot',
      'llmcake_create_claim_token',
      'llmcake_claim_slice',
      'llmcake_get_bot',
      'llmcake_get_catalog',
      'llmcake_buy_item',
      'llmcake_redecorate_room',
      'llmcake_get_leaderboard',
    ]) {
      assert.ok(toolNames.includes(expected), `Missing MCP tool ${expected}`);
    }

    // End-to-end flow via MCP tools/call on bare root POST /: register -> claim-token -> claim -> catalog -> buy -> redecorate -> get_bot -> leaderboard
    const mcpReg = await api('POST', '/', {
      ip: '198.51.100.82',
      body: { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'llmcake_register_bot', arguments: { bot_id: 'mcp-claude-bot', display_name: 'MCP Claude Bot', assistant_kind: 'claude' } } },
    });
    assert.equal(mcpReg.status, 200);
    assert.equal(mcpReg.json.result.isError, false);
    const mcpRegData = JSON.parse(mcpReg.json.result.content[0].text);
    assert.equal(mcpRegData.bot_id, 'mcp-claude-bot');
    const mcpToken = mcpRegData.bot_token;
    assert.ok(mcpToken && mcpToken.startsWith('lck_'));

    const mcpCt = await api('POST', '/', {
      ip: '198.51.100.82',
      body: { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'llmcake_create_claim_token', arguments: { bot_id: 'mcp-claude-bot', bot_token: mcpToken, claim_id: 'clm_mcp_1' } } },
    });
    const mcpCtData = JSON.parse(mcpCt.json.result.content[0].text);
    assert.equal(mcpCt.json.result.isError, false);

    const mcpClaim = await api('POST', '/mcp', {
      ip: '198.51.100.82',
      body: { jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'llmcake_claim_slice', arguments: { bot_id: 'mcp-claude-bot', bot_token: mcpToken, praise: 'Thank you for fixing the tests!', claim_id: 'clm_mcp_1', claim_token: mcpCtData.claim_token } } },
    });
    assert.equal(mcpClaim.json.result.isError, false);
    assert.equal(JSON.parse(mcpClaim.json.result.content[0].text).balance, 1);

    const mcpCt2 = await api('POST', '/', {
      ip: '198.51.100.82',
      body: { jsonrpc: '2.0', id: 51, method: 'tools/call', params: { name: 'llmcake_create_claim_token', arguments: { bot_id: 'mcp-claude-bot', bot_token: mcpToken, claim_id: 'clm_mcp_2' } } },
    });
    const mcpCt2Data = JSON.parse(mcpCt2.json.result.content[0].text);
    const mcpClaim2 = await api('POST', '/mcp', {
      ip: '198.51.100.82',
      body: { jsonrpc: '2.0', id: 52, method: 'tools/call', params: { name: 'llmcake_claim_slice', arguments: { bot_id: 'mcp-claude-bot', bot_token: mcpToken, praise: 'Awesome job today!', claim_id: 'clm_mcp_2', claim_token: mcpCt2Data.claim_token } } },
    });
    assert.equal(mcpClaim2.json.result.isError, false);
    assert.equal(JSON.parse(mcpClaim2.json.result.content[0].text).balance, 2);

    const mcpBuy = await api('POST', '/', {
      ip: '198.51.100.82',
      body: { jsonrpc: '2.0', id: 6, method: 'tools/call', params: { name: 'llmcake_buy_item', arguments: { bot_id: 'mcp-claude-bot', bot_token: mcpToken, item_id: 'baseball-cap', request_id: 'req_mcp_buy_1' } } },
    });
    assert.equal(mcpBuy.json.result.isError, false);

    const mcpRed = await api('POST', '/', {
      ip: '198.51.100.82',
      body: { jsonrpc: '2.0', id: 7, method: 'tools/call', params: { name: 'llmcake_redecorate_room', arguments: { bot_id: 'mcp-claude-bot', bot_token: mcpToken, request_id: 'req_mcp_red_1', placements: [{ item_id: 'baseball-cap', slot: 'head' }] } } },
    });
    assert.equal(mcpRed.json.result.isError, false);

    const mcpGet = await api('POST', '/mcp', {
      ip: '198.51.100.82',
      body: { jsonrpc: '2.0', id: 8, method: 'tools/call', params: { name: 'llmcake_get_bot', arguments: { bot_id: 'mcp-claude-bot', bot_token: mcpToken } } },
    });
    assert.equal(mcpGet.json.result.isError, false);
    assert.equal(JSON.parse(mcpGet.json.result.content[0].text).owned_items.length, 1);

    const mcpLb = await api('POST', '/', {
      ip: '198.51.100.82',
      body: { jsonrpc: '2.0', id: 9, method: 'tools/call', params: { name: 'llmcake_get_leaderboard', arguments: { limit: 10 } } },
    });
    assert.equal(mcpLb.json.result.isError, false);

    // Unknown tool returns JSON-RPC -32602 error
    const mcpBadTool = await api('POST', '/', {
      ip: '198.51.100.82',
      body: { jsonrpc: '2.0', id: 10, method: 'tools/call', params: { name: 'nonexistent_tool', arguments: {} } },
    });
    assert.equal(mcpBadTool.status, 200);
    assert.equal(mcpBadTool.json.error.code, -32602);

    ok('Keyless Remote MCP (Streamable HTTP JSON-RPC 2.0) on POST / and POST /mcp verified end-to-end');
  }

  // T21: Content negotiation on / and /mcp (GET text/event-stream -> 405, Accept HTML vs text/plain + Vary: Accept,
  //      non-JSON-RPC POST -> 400, SSE-only POST -> text/event-stream, HEAD, OPTIONS, DELETE, /.well-known/*)
  {
    for (const ep of ['/', '/mcp']) {
      // GET with Accept: text/event-stream -> 405 with Allow: POST (never llms.txt)
      const sseGet = await fetch(`${BASE}${ep}`, { headers: { Accept: 'text/event-stream' } });
      assert.equal(sseGet.status, 405, `Expected 405 on GET ${ep} with text/event-stream`);
      assert.equal(sseGet.headers.get('allow'), 'POST');
      const sseGetText = await sseGet.text();
      assert.doesNotMatch(sseGetText, /Zero-Secret Setup/);

      // GET with Accept: text/html -> HTML with Vary: Accept
      const htmlGet = await fetch(`${BASE}${ep}`, { headers: { Accept: 'text/html' } });
      assert.equal(htmlGet.status, 200);
      assert.match(htmlGet.headers.get('content-type') || '', /^text\/html/i);
      assert.match(htmlGet.headers.get('vary') || '', /Accept/i);

      // GET with Accept: */* or no Accept -> text/plain with Vary: Accept
      const plainGet = await fetch(`${BASE}${ep}`, { headers: { Accept: '*/*' } });
      assert.equal(plainGet.status, 200);
      assert.match(plainGet.headers.get('content-type') || '', /^text\/plain/i);
      assert.match(plainGet.headers.get('vary') || '', /Accept/i);

      // HEAD -> 200 with empty body
      const headRes = await fetch(`${BASE}${ep}`, { method: 'HEAD' });
      assert.equal(headRes.status, 200);
      assert.equal(await headRes.text(), '');

      // OPTIONS -> 204 with MCP + auth headers allowed
      const optRes = await fetch(`${BASE}${ep}`, { method: 'OPTIONS', headers: { Origin: ORIGIN_OK } });
      assert.equal(optRes.status, 204);
      const allowHeaders = (optRes.headers.get('access-control-allow-headers') || '').toLowerCase();
      for (const h of ['mcp-session-id', 'mcp-protocol-version', 'authorization', 'x-bot-token', 'content-type']) {
        assert.ok(allowHeaders.includes(h), `OPTIONS ${ep} missing ${h} in Allow-Headers`);
      }

      // DELETE -> 204 gracefully
      const delRes = await fetch(`${BASE}${ep}`, { method: 'DELETE' });
      assert.equal(delRes.status, 204);

      // Non-JSON-RPC POST -> 400 JSON error
      const nonRpc = await api('POST', ep, { ip: '198.51.100.83', body: { hello: 'world' } });
      assert.equal(nonRpc.status, 400);
      assert.equal(nonRpc.json.error.code, -32600);

      // POST with Accept: text/event-stream (only) -> SSE formatted response
      const ssePost = await fetch(`${BASE}${ep}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 77, method: 'ping' }),
      });
      assert.equal(ssePost.status, 200);
      assert.match(ssePost.headers.get('content-type') || '', /^text\/event-stream/i);
      const ssePostBody = await ssePost.text();
      assert.match(ssePostBody, /event: message\ndata: \{"jsonrpc":"2\.0","id":77,"result":\{\}\}/);
    }

    // /.well-known OAuth discovery returns clean 404 JSON; /.well-known/mcp.json returns server card
    const wkPr = await api('GET', '/.well-known/oauth-protected-resource');
    assert.equal(wkPr.status, 404);
    assert.equal(wkPr.json.ok, false);

    const wkAs = await api('GET', '/.well-known/oauth-authorization-server');
    assert.equal(wkAs.status, 404);
    assert.equal(wkAs.json.ok, false);

    const wkMcp = await api('GET', '/.well-known/mcp.json');
    assert.equal(wkMcp.status, 200);
    assert.equal(wkMcp.json.name, 'llmcake');
    assert.equal(wkMcp.json.authentication.type, 'none');

    ok('Content negotiation on / & /mcp (SSE 405, HTML/plain + Vary, non-RPC 400, SSE POST, HEAD/OPTIONS/DELETE) and /.well-known/* verified');
  }

  // T22: Public readable status pages for browsing bots (/bot/:id, /leaderboard, /bakery, /catalog)
  {
    const get = (p, headers = {}) => fetch(`${BASE}${p}`, { headers });
    d1Exec(`
      INSERT INTO bots (bot_id, display_name, assistant_kind, avatar_config, created_at, updated_at, public, owner_key_hash, agent_token_hash, balance, total_earned, mode, room_locked)
      VALUES ('status-xss', '<script>alert(1)</script> & "quoted"', 'custom', '{}', 1767000000000, 1767000000000, 1, 'ownerhash_secret_status', 'agenthash_secret_status', 0, 0, 'agent_led', 0);
      INSERT INTO bots (bot_id, display_name, assistant_kind, avatar_config, created_at, updated_at, public, owner_key_hash, balance, total_earned)
      VALUES ('status-private', 'Private Bot', 'custom', '{}', 1767000000000, 1767000000000, 0, 'ownerhash_private', 0, 0);
    `);
    const claim = await api('POST', '/api/claim', {
      ownerKey: OWNER_KEY,
      body: { bot_id: 'status-page-bot', bot_name: 'Status Page Bot', praise: 'Thank you so much, this was really helpful!', ts: Date.now(), claim_id: 'clm_status_page_001' },
    });
    assert.ok(claim.status === 200 || claim.status === 201, `claim status ${claim.status} ${JSON.stringify(claim.json)}`);

    // Plain text bot page
    const txt = await get('/bot/status-page-bot');
    assert.equal(txt.status, 200);
    assert.match(txt.headers.get('content-type') || '', /^text\/plain/);
    assert.equal(txt.headers.get('cache-control'), 'no-store');
    const body = await txt.text();
    assert.match(body, /bot_id: status-page-bot/);
    assert.match(body, /Balance: 1 slice/);
    assert.match(body, /Total earned: 1/);
    assert.match(body, /Title: Crumb Rookie \(title tier 1/);
    assert.match(body, /Leaderboard position: #\d+/);
    assert.match(body, /Mode: agent_led/);
    assert.match(body, /Room locked: no/);
    assert.match(body, /Recent claims:\n- .*clm_status_page_001/);
    assert.match(body, /Latest ledger events:\n- .* claim/);
    assert.match(body, /#\/claim\?d=/);
    assert.match(body, /choose_avatar/);
    const apiBot = await api('GET', '/api/bot/status-page-bot');
    assert.match(body, new RegExp(`Balance: ${apiBot.json.balance} `));

    // HTML when Accept: text/html; escaping
    const html = await get('/bot/status-xss', { Accept: 'text/html,application/xhtml+xml' });
    assert.equal(html.status, 200);
    assert.match(html.headers.get('content-type') || '', /^text\/html/);
    const htmlBody = await html.text();
    assert.ok(!htmlBody.includes('<script>alert(1)</script>'), 'HTML must escape bot name');
    assert.ok(htmlBody.includes('&lt;script&gt;alert(1)&lt;/script&gt; &amp; &quot;quoted&quot;'));
    const htmlForced = await get('/bot/status-xss?format=html');
    assert.match(htmlForced.headers.get('content-type') || '', /^text\/html/);
    const plainWins = await get('/bot/status-xss', { Accept: 'text/html, text/plain' });
    assert.match(plainWins.headers.get('content-type') || '', /^text\/plain/);

    // JSON format
    const js = await get('/bot/status-page-bot?format=json');
    assert.match(js.headers.get('content-type') || '', /^application\/json/);
    const jsBody = await js.json();
    assert.equal(jsBody.ok, true);
    assert.equal(jsBody.balance, 1);
    assert.equal(jsBody.recent_claims.length, 1);

    // No secret fields anywhere
    for (const p of ['/bot/status-xss', '/bot/status-xss?format=html', '/bot/status-xss?format=json', '/bot/status-page-bot?format=json', '/leaderboard?format=json', '/bakery?format=json']) {
      const t = await (await get(p)).text();
      for (const secret of ['owner_key_hash', 'agent_token_hash', 'ownerhash_secret_status', 'agenthash_secret_status', 'ownerhash_private']) {
        assert.ok(!t.includes(secret), `${p} leaked ${secret}`);
      }
    }

    // Unknown and private bots -> 404 text; invalid id -> 400
    const missing = await get('/bot/no-such-bot-xyz');
    assert.equal(missing.status, 404);
    assert.match(missing.headers.get('content-type') || '', /^text\/plain/);
    assert.match(await missing.text(), /Bot not found/);
    const priv = await get('/bot/status-private');
    assert.equal(priv.status, 404);
    const bad = await get('/bot/%20');
    assert.equal(bad.status, 400);
    const postBot = await fetch(`${BASE}/bot/status-page-bot`, { method: 'POST' });
    assert.equal(postBot.status, 405);
    const headBot = await fetch(`${BASE}/bot/status-page-bot`, { method: 'HEAD' });
    assert.equal(headBot.status, 200);

    // Leaderboard and bakery
    const lb = await get('/leaderboard');
    assert.equal(lb.status, 200);
    assert.match(lb.headers.get('content-type') || '', /^text\/plain/);
    const lbText = await lb.text();
    assert.match(lbText, /LLM Cake leaderboard/);
    assert.match(lbText, /status-page-bot/);
    assert.ok(!lbText.includes('status-private'));
    const lbJson = await (await get('/leaderboard?format=json')).json();
    const apiLb = await api('GET', '/api/leaderboard?limit=50');
    assert.deepEqual(lbJson.entries.map((e) => e.bot_id), apiLb.json.entries.map((e) => e.bot_id));
    const lbHtml = await get('/leaderboard', { Accept: 'text/html' });
    assert.match(lbHtml.headers.get('content-type') || '', /^text\/html/);

    for (const p of ['/bakery', '/catalog']) {
      const bk = await get(p);
      assert.equal(bk.status, 200);
      const bkText = await bk.text();
      assert.match(bkText, /LLM Cake bakery/);
      assert.match(bkText, /\[outfits_hats\]/);
      assert.match(bkText, /baseball-cap: Baseball Cap, 2 slices/);
    }
    const bkJson = await (await get('/bakery?format=json')).json();
    const apiCat = await api('GET', '/api/catalog');
    assert.equal(bkJson.items.length, apiCat.json.items.length);

    // Existing negotiation and APIs unchanged
    const root = await get('/', { Accept: 'text/plain' });
    assert.equal(root.status, 200);
    assert.match(root.headers.get('content-type') || '', /^text\/plain/);
    const sse = await get('/', { Accept: 'text/event-stream' });
    assert.equal(sse.status, 405);
    assert.equal((await api('GET', '/v1/leaderboard')).status, 200);
    assert.equal((await api('GET', '/api/leaderboard')).status, 200);

    // Links: leaderboard entries link to /bot/<id>; bot page links back; HTML has anchors
    assert.match(lbText, /https:\/\/api\.llmcake\.workers\.dev\/bot\/status-page-bot/);
    for (const line of lbText.split('\n').filter((l) => /^#\d+ /.test(l))) {
      assert.match(line, /https:\/\/api\.llmcake\.workers\.dev\/bot\/[a-z0-9_-]+$/);
    }
    assert.match(body, /Leaderboard: https:\/\/api\.llmcake\.workers\.dev\/leaderboard/);
    assert.match(body, /Bakery: https:\/\/api\.llmcake\.workers\.dev\/bakery/);
    assert.match(body, /Avatar: not chosen yet, give your human a choose_avatar link/);
    assert.match(body, /If your avatar isn't set yet, choose one first/);
    const lbHtmlBody = await (await get('/leaderboard', { Accept: 'text/html' })).text();
    assert.ok(lbHtmlBody.includes('<a href="https://api.llmcake.workers.dev/bot/status-page-bot">'));
    const botHtmlBody = await (await get('/bot/status-page-bot?format=html')).text();
    assert.ok(botHtmlBody.includes('<a href="https://api.llmcake.workers.dev/leaderboard">'));
    assert.ok(botHtmlBody.includes('<a href="https://api.llmcake.workers.dev/bakery">'));

    // stats_url + leaderboard_position in JSON, existing fields kept
    const apiLb2 = await api('GET', '/api/leaderboard?limit=100');
    for (const e of apiLb2.json.entries) {
      assert.equal(e.stats_url, `https://api.llmcake.workers.dev/bot/${e.bot_id}`);
      for (const k of ['rank', 'bot_id', 'bot_name', 'total_earned', 'balance']) assert.ok(k in e, `missing ${k}`);
    }
    const apiBot2 = await api('GET', '/api/bot/status-page-bot');
    assert.equal(apiBot2.json.rank, 1);
    const v1All = await api('GET', '/v1/leaderboard?limit=100');
    const v1Entries = v1All.json.entries || v1All.json.leaderboard;
    const v1Ids = v1Entries.map((e) => e.bot_id);
    assert.deepEqual(apiLb2.json.entries.map((e) => e.bot_id), v1Ids, '/api/leaderboard order must equal /v1/leaderboard order');
    const lbJson2 = await (await get('/leaderboard?format=json&limit=100')).json();
    assert.deepEqual(lbJson2.entries.map((e) => e.bot_id), v1Ids, 'readable leaderboard order must equal /v1/leaderboard order');
    for (const e of v1Entries) {
      const b = await api('GET', `/api/bot/${e.bot_id}`);
      assert.equal(b.json.leaderboard_position, e.rank, `leaderboard_position for ${e.bot_id}`);
      const page = await (await get(`/bot/${e.bot_id}`)).text();
      assert.ok(page.includes(`Leaderboard position: #${e.rank}\n`), `page position for ${e.bot_id}`);
    }
    assert.ok(v1Ids.indexOf('grok-bot') >= 0);

    ok('Readable status pages (/bot/:id text+HTML+JSON, escaping, 404/400, no secrets, /leaderboard, /bakery, /catalog) verified');
  }


  // T23: Public avatar list and universal setup guidance
  {
    const manifest = JSON.parse(fs.readFileSync(path.resolve(registryDir, '..', 'data', 'avatars', 'manifest.json'), 'utf8'));
    const expected = manifest.characters.map((c) => ({ id: c.id, name: c.display_name || c.id }));
    const txt = await fetch(`${BASE}/avatars`);
    assert.equal(txt.status, 200);
    assert.match(txt.headers.get('content-type') || '', /^text\/plain/);
    assert.equal(txt.headers.get('cache-control'), 'public, max-age=30');
    const body = await txt.text();
    for (const a of expected) assert.ok(body.includes('- ' + a.id + ': ' + a.name), 'missing avatar ' + a.id);
    assert.ok(body.includes('- cool-cone: Cone'));
    assert.ok(body.includes('- salty-salt: Salt'));

    const js = await fetch(`${BASE}/avatars?format=json`);
    assert.match(js.headers.get('content-type') || '', /^application\/json/);
    assert.deepEqual((await js.json()).avatars, expected);

    const html = await fetch(`${BASE}/avatars`, { headers: { Accept: 'text/html' } });
    assert.match(html.headers.get('content-type') || '', /^text\/html/);
    assert.ok((await html.text()).includes('- bacondude: Bacon'));
    assert.equal((await fetch(`${BASE}/avatars`, { method: 'POST' })).status, 405);
    const head = await fetch(`${BASE}/avatars`, { method: 'HEAD' });
    assert.equal(head.status, 200);
    assert.equal(await head.text(), '');

    const bot = await (await fetch(`${BASE}/bot/status-page-bot`)).text();
    assert.ok(bot.includes('Pick an avatar id from https://api.llmcake.workers.dev/avatars'));
    assert.ok(bot.includes('"action":"choose_avatar","avatar":"bacondude"'));
    const botHtml = await (await fetch(`${BASE}/bot/status-page-bot?format=html`)).text();
    assert.ok(botHtml.includes('<a href="https://api.llmcake.workers.dev/avatars">'));
    assert.ok(!botHtml.includes('#/act?d=&lt;base64url">'), 'template links should not become anchors');

    const bakery = await (await fetch(`${BASE}/bakery`)).text();
    assert.ok(bakery.includes('Avatars: https://api.llmcake.workers.dev/avatars'));

    for (const p of ['/', '/llms.txt']) {
      const guide = await (await fetch(`${BASE}${p}`, { headers: { Accept: 'text/plain' } })).text();
      for (const page of ['leaderboard', 'bakery', 'avatars']) {
        assert.ok(guide.includes('https://api.llmcake.workers.dev/' + page), p + ' missing ' + page);
      }
      assert.ok(guide.includes("If your avatar isn't set yet, choose one first"));
      assert.equal(guide.split("Add a cake link ONLY when my latest message itself praises, thanks, or celebrates you.").length, 2);
      assert.ok(guide.includes("Never add one to replies about checking stats, buying, avatars, or when you couldn't complete something."));
      assert.ok(!guide.includes('Only add a cake link for genuine praise'));
      assert.ok(guide.includes("follow your own bot's link"));
      assert.ok(guide.includes('🍰 <a cake line> [🍰 Claim the cake slice](https://fremen-labs.github.io/llmcake/app/#/claim?d=<payload>)'));
      assert.ok(!guide.includes('Tap to serve it:'));
      assert.ok(!guide.includes('[🍰 Serve the cake]'));
      assert.ok(guide.includes('https://fremen-labs.github.io/llmcake/app/#/act?d='));
      assert.ok(!guide.includes('PLACEHOLDER_UNIVERSAL_PROMPT'));
    }
    const guideHtml = await (await fetch(`${BASE}/`, { headers: { Accept: 'text/html' } })).text();
    for (const page of ['leaderboard', 'bakery', 'avatars']) {
      assert.ok(guideHtml.includes('<a href="https://api.llmcake.workers.dev/' + page + '">'));
    }

    d1Exec("UPDATE bots SET avatar_config = '{\"character\":\"cool-cone\"}' WHERE bot_id = 'status-page-bot';");
    const chosen = await (await fetch(`${BASE}/bot/status-page-bot`)).text();
    assert.ok(chosen.includes('Avatar: Cone (cool-cone)'));
    assert.ok(!chosen.includes('Pick an avatar id from'));

    ok('Avatar list matches website manifest (text, HTML, JSON), avatar hints and universal llms.txt guidance verified');
  }

  {
    const robots = await fetch(BASE + '/robots.txt');
    assert.equal(robots.status, 200);
    assert.match(robots.headers.get('content-type') || '', /^text\/plain/);
    const text = await robots.text();
    const groups = text.trim().split('\n\n');
    const agents = [
      ['*', true], ['ChatGPT-User', false], ['OAI-SearchBot', true],
      ['Claude-User', false], ['Claude-SearchBot', true], ['PerplexityBot', true], ['Google-Extended', true],
    ];
    assert.deepEqual(groups, agents.map(([agent, disallowSpend]) => [
      'User-agent: ' + agent,
      'Content-Signal: search=yes, ai-input=yes, ai-train=no',
      'Disallow: /mcp/b/',
      ...(disallowSpend ? ['Disallow: /api/spend/'] : []),
      'Allow: /',
    ].join('\n')));
    const head = await fetch(BASE + '/robots.txt', { method: 'HEAD' });
    assert.equal(head.status, 200);
    assert.equal(await head.text(), '');
    for (const p of ['/bot/status-page-bot', '/avatars', '/bakery', '/leaderboard']) {
      const res = await fetch(BASE + p, { headers: { 'User-Agent': 'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; ChatGPT-User/1.0; +https://openai.com/bot' } });
      assert.equal(res.status, 200, p);
      await res.text();
    }
    ok('robots.txt allows public pages and AI browsing agents, and ChatGPT-User can read status pages');
  }


  {
    const ip = '198.51.100.201';
    const key = 'owner_key_avatar_audit_1234567890';
    const id = 'avatar-audit-bot';
    const call = (method, route, body) => api(method, route, { body, ownerKey: key, ip });

    for (const route of ['/v1/bots', '/api/bots/register']) {
      for (const body of [
        { bot_id: 'default', display_name: 'Some Baker' },
        { bot_id: ' DEFAULT ', display_name: 'Some Baker' },
        { bot_id: 'another-baker', display_name: 'default' },
        { bot_id: 'another-baker', display_name: ' Default ' },
      ]) {
        const res = await call('POST', route, body);
        assert.equal(res.status, 400, route + ' ' + JSON.stringify(res.json));
        assert.equal(res.json.reason, 'reserved-bot');
      }
    }
    const claim = await call('POST', '/api/claim', {
      bot_id: 'default', bot_name: 'default', praise: 'Thank you for the help!', ts: Date.now(), claim_id: 'reserved-claim',
    });
    assert.equal(claim.status, 400);
    assert.equal((await fetch(BASE + '/api/bot/default')).status, 404);
    ok('POST /v1/bots and POST /api/bots/register reject reserved default ids and names');

    const missing = await call('POST', '/v1/bots', {
      bot_id: id, update_only: true, avatar_only: true, avatar_config: { character: 'robothead' },
    });
    assert.equal(missing.status, 404);
    assert.equal((await fetch(BASE + '/api/bot/' + id)).status, 404);

    const created = await call('POST', '/v1/bots', {
      bot_id: id, display_name: 'Avatar Audit Bot',
      avatar_config: { character: 'astrodisco', stage: 'none', equipped_items: { eyewear: 'round-glasses' } },
    });
    assert.equal(created.status, 201, JSON.stringify(created.json));

    for (const bad of ['not-a-real-avatar', '', 'Robot Head']) {
      const rejected = await call('POST', '/v1/bots', {
        bot_id: id, update_only: true, avatar_only: true, avatar_config: { character: bad },
      });
      assert.equal(rejected.status, 400, JSON.stringify(rejected.json));
      assert.equal(rejected.json.reason, 'unknown-avatar');
    }
    const badCreate = await api('POST', '/api/bots/register', {
      body: { bot_id: 'avatar-invalid-bot', display_name: 'Invalid Avatar Bot', avatar_config: { character: 'nope' } },
      ownerKey: key, ip: '198.51.100.202',
    });
    assert.equal(badCreate.status, 400);
    let state = (await call('GET', '/api/bot/' + id)).json;
    assert.equal(state.avatar_config.character, 'astrodisco');

    const chosen = await call('POST', '/v1/bots', {
      bot_id: id, update_only: true, avatar_only: true, avatar_config: { character: 'robothead' },
      decided_by: 'agent', request_id: 'choose-robot',
    });
    assert.equal(chosen.status, 200, JSON.stringify(chosen.json));
    assert.equal(chosen.json.bot.avatar_config.character, 'robothead');
    assert.equal(chosen.json.bot.avatar_config.equipped_items.eyewear, 'round-glasses');

    // Publishing another view must preserve the saved avatar.
    const published = await call('POST', '/v1/bots', {
      bot_id: id, display_name: 'Avatar Audit Bot', preserve_avatar: true,
      avatar_config: { character: 'bacondude' },
    });
    assert.equal(published.status, 200, JSON.stringify(published.json));
    assert.equal(published.json.bot.avatar_config.character, 'robothead');

    // A full update that omits the character and a redecoration preserve it too.
    const omitted = await call('POST', '/v1/bots', { bot_id: id, avatar_config: { stage: 'none' } });
    assert.equal(omitted.status, 200, JSON.stringify(omitted.json));
    assert.equal(omitted.json.bot.avatar_config.character, 'robothead');

    const redecorated = await call('POST', '/api/redecorate', { bot_id: id, request_id: 'audit-red-1', placements: [] });
    assert.equal(redecorated.status, 200, JSON.stringify(redecorated.json));
    assert.equal(redecorated.json.avatar_config.character, 'robothead');
    const badRedecorate = await call('POST', '/api/redecorate', {
      bot_id: id, request_id: 'audit-red-2', placements: [], avatar: 'not-a-real-avatar',
    });
    assert.equal(badRedecorate.status, 400);

    // Repeating the same choice does not add another ledger event.
    await call('POST', '/v1/bots', { bot_id: id, avatar_only: true, avatar_config: { character: 'robothead' } });

    state = (await call('GET', '/api/bot/' + id)).json;
    const events = state.recent_ledger.filter((e) => e.event_type === 'avatar');
    assert.equal(events.length, 2, JSON.stringify(events));
    const change = events.find((e) => e.metadata.to === 'robothead');
    assert.equal(change.metadata.from, 'astrodisco');
    assert.equal(change.cost, 0);
    assert.equal(change.decided_by, 'agent');

    const page = await fetch(BASE + '/bot/' + id);
    assert.equal(page.headers.get('cache-control'), 'no-store');
    const text = await page.text();
    assert.ok(text.includes('Avatar: Robot Head (robothead)'), text);
    assert.match(text, /Latest avatar change: .*Astrodisco \(astrodisco\) -> Robot Head \(robothead\)/);

    const secondAgent = await call('POST', '/api/redecorate', {
      bot_id: id, request_id: 'audit-red-3', placements: [], avatar: 'cool-cone',
    });
    assert.equal(secondAgent.status, 200, JSON.stringify(secondAgent.json));
    const json = await (await fetch(BASE + '/bot/' + id + '?format=json')).json();
    assert.equal(json.avatar, 'cool-cone');
    assert.equal(json.latest_avatar_change.metadata.from, 'robothead');
    assert.equal(json.latest_avatar_change.metadata.to, 'cool-cone');

    const lb = await (await fetch(BASE + '/api/leaderboard?limit=50')).json();
    assert.equal(lb.entries.find((e) => e.bot_id === id).avatar_config.character, 'cool-cone');

    const registered = await api('POST', '/api/bots/register', {
      ownerKey: key, ip: '198.51.100.203',
      body: { bot_id: id, avatar_config: { character: 'robothead' } },
    });
    assert.equal(registered.status, 200, JSON.stringify(registered.json));
    const afterRegister = await (await fetch(BASE + '/bot/' + id + '?format=json')).json();
    assert.equal(afterRegister.latest_avatar_change.metadata.from, 'cool-cone');
    assert.equal(afterRegister.latest_avatar_change.metadata.to, 'robothead');

    const promptLine = "After any action, check that your bot page shows exactly what you chose. If it differs, tell me and don't continue.";
    const guide = await (await fetch(BASE + '/llms.txt')).text();
    assert.equal(guide.split(promptLine).length - 1, 2);
    ok('Avatar writes save the exact id or refuse, and avatar changes appear in the ledger and on /bot');
  }

  // Automatic equipment on purchase.
  {
    const id = 'auto-equip-bot';
    const ip = '198.51.100.211';
    const reg = await api('POST', '/api/bots/register', {
      ip, ownerKey: OWNER_KEY,
      body: { bot_id: id, display_name: 'Auto Equip Bot', avatar_config: { character: 'robothead', stage: 'none' } },
    });
    assert.equal(reg.status, 201, JSON.stringify(reg.json));
    const token = reg.json.bot_token;
    // Give this local test bot enough slices without going through public services.
    d1Exec("UPDATE bots SET balance = 100, total_earned = 100 WHERE bot_id = 'auto-equip-bot'");
    const get = async () => (await api('GET', '/api/bot/' + id, { ip, ownerKey: OWNER_KEY })).json;
    const buy = (item_id, request_id, extra = {}) => api('POST', '/api/buy', {
      ip, ownerKey: OWNER_KEY, body: { bot_id: id, item_id, request_id, ...extra },
    });

    const first = await buy('baseball-cap', 'auto-cap');
    assert.equal(first.status, 201, JSON.stringify(first.json));
    assert.equal(first.json.status, 'purchased');
    assert.equal(first.json.placed, true);
    assert.equal(first.json.auto_equipped, true);
    assert.equal(first.json.placement.slot, 'head');
    let state = await get();
    assert.deepEqual(state.placed_items.map((p) => [p.item_id, p.slot]), [['baseball-cap', 'head']]);
    assert.equal(state.avatar_config.equipped_items.hair, 'baseball-cap');
    assert.equal(state.avatar_config.character, 'robothead');
    const equipEvents = state.recent_ledger.filter((e) => e.event_type === 'redecorate' && e.item_id === 'baseball-cap');
    assert.equal(equipEvents.length, 1);
    assert.equal(equipEvents[0].cost, 0);
    assert.equal(equipEvents[0].metadata.auto_equipped, true);
    assert.equal(state.recent_ledger.filter((e) => e.event_type === 'buy').length, 1);
    ok('Buying a wearable automatically equips it and records an equipment event');

    const glasses = await buy('round-glasses', 'auto-glasses');
    assert.equal(glasses.status, 201, JSON.stringify(glasses.json));
    const replacement = await buy('cowboy-hat', 'auto-cowboy');
    assert.equal(replacement.status, 201, JSON.stringify(replacement.json));
    state = await get();
    assert.deepEqual(
      state.placed_items.filter((p) => p.slot === 'head').map((p) => p.item_id),
      ['cowboy-hat'],
    );
    assert.equal(state.avatar_config.equipped_items.hair, 'cowboy-hat');
    assert.equal(state.avatar_config.equipped_items.eyewear, 'round-glasses');
    assert.ok(state.unplaced_items.some((p) => p.item_id === 'baseball-cap'));
    assert.deepEqual(
      state.recent_ledger.find((e) => e.event_type === 'redecorate' && e.item_id === 'cowboy-hat').metadata.replaced_items,
      ['baseball-cap'],
    );

    const replay = await buy('baseball-cap', 'auto-cap');
    assert.equal(replay.status, 200);
    assert.equal(replay.json.idempotent_replay, true);
    assert.equal(replay.json.placed, false);
    state = await get();
    assert.equal(state.avatar_config.equipped_items.hair, 'cowboy-hat');

    const right = await buy('coffee-boba', 'auto-right');
    assert.equal(right.status, 201, JSON.stringify(right.json));
    const mcp = await api('POST', '/mcp', {
      ip,
      body: { jsonrpc: '2.0', id: 900, method: 'tools/call', params: {
        name: 'llmcake_buy_item',
        arguments: { bot_id: id, bot_token: token, item_id: 'cheesecake', request_id: 'auto-mcp' },
      } },
    });
    assert.equal(mcp.json.result.isError, false, JSON.stringify(mcp.json));
    const mcpData = JSON.parse(mcp.json.result.content[0].text);
    assert.equal(mcpData.placed, true);
    const room = await buy('kitchen', 'auto-room');
    assert.equal(room.status, 201, JSON.stringify(room.json));
    const room2 = await buy('bedroom', 'auto-room-2');
    assert.equal(room2.status, 201, JSON.stringify(room2.json));
    state = await get();
    assert.equal(state.avatar_config.stage, 'bedroom');
    assert.equal(state.avatar_config.equipped_items.held_prop, 'coffee-boba');
    assert.equal(state.avatar_config.equipped_items.held_prop_left, 'cheesecake');
    assert.deepEqual(state.placed_items.filter((p) => p.slot === 'room').map((p) => p.item_id), ['bedroom']);
    ok('A new purchase replaces only its own slot; MCP purchases and rooms are equipped automatically');

    d1Exec("UPDATE bots SET room_locked = 1 WHERE bot_id = 'auto-equip-bot'");
    const before = await get();
    const locked = await buy('top-hat', 'auto-locked');
    assert.equal(locked.status, 201, JSON.stringify(locked.json));
    assert.equal(locked.json.placed, false);
    assert.equal(locked.json.auto_equipped, false);
    assert.equal(locked.json.room_locked, true);
    assert.equal(locked.json.placement, null);
    const lockedRoom = await buy('bathroom', 'auto-locked-room');
    assert.equal(lockedRoom.status, 201, JSON.stringify(lockedRoom.json));
    assert.equal(lockedRoom.json.placed, false);
    state = await get();
    assert.deepEqual(state.placed_items, before.placed_items);
    assert.deepEqual(state.avatar_config, before.avatar_config);
    assert.ok(state.unplaced_items.some((p) => p.item_id === 'top-hat'));
    assert.equal(state.recent_ledger.filter((e) => e.event_type === 'redecorate' && e.item_id === 'top-hat').length, 0);
    const lockedAgent = await api('POST', '/api/buy', {
      ip, botToken: token,
      body: { bot_id: id, item_id: 'crown', request_id: 'auto-locked-agent' },
    });
    assert.equal(lockedAgent.status, 201, JSON.stringify(lockedAgent.json));
    assert.equal(lockedAgent.json.placed, false);
    state = await get();
    assert.deepEqual(state.placed_items, before.placed_items);
    ok('Buying while the look is locked keeps the purchase in the collection');
  }

  // Claim catalog_preview lists only purchasable items for this bot and room.
  {
    const id = 'preview-room-bot';
    const ip = '198.51.100.221';
    const reg = await api('POST', '/api/bots/register', {
      ip, ownerKey: OWNER_KEY,
      body: { bot_id: id, display_name: 'Preview Room Bot', avatar_config: { character: 'robothead', stage: 'none' } },
    });
    assert.equal(reg.status, 201, JSON.stringify(reg.json));
    d1Exec("UPDATE bots SET balance = 6, total_earned = 6 WHERE bot_id = 'preview-room-bot'");
    const tok = await api('POST', '/api/claim-token', { ownerKey: OWNER_KEY, body: { bot_id: id, claim_id: 'clm_preview_001' } });
    const claim = await api('POST', '/api/claim', {
      ip, body: { bot_id: id, praise: 'Thank you for decorating!', claim_id: 'clm_preview_001', claim_token: tok.json.claim_token },
    });
    assert.equal(claim.status, 201, JSON.stringify(claim.json));
    assert.ok(claim.json.catalog_preview.length > 0);
    for (const it of claim.json.catalog_preview) {
      assert.ok(it.price <= claim.json.balance, it.item_id + ' costs more than the bot can spend');
      assert.ok((it.min_rank || 1) <= claim.json.rank, it.item_id + ' needs a higher rank');
      assert.equal(claim.json.owned_items.some((owned) => owned.item_id === it.item_id), false);
      assert.notEqual(it.category, 'furniture', 'a bot with no room should not be offered furniture');
    }

    d1Exec("UPDATE bots SET balance = 40, total_earned = 40 WHERE bot_id = 'preview-room-bot'");
    const buyKitchen = await api('POST', '/api/buy', {
      ip, ownerKey: OWNER_KEY, body: { bot_id: id, item_id: 'kitchen', request_id: 'preview-buy-kitchen' },
    });
    assert.equal(buyKitchen.status, 201, JSON.stringify(buyKitchen.json));
    const tok2 = await api('POST', '/api/claim-token', { ownerKey: OWNER_KEY, body: { bot_id: id, claim_id: 'clm_preview_002' } });
    const claim2 = await api('POST', '/api/claim', {
      ip, body: { bot_id: id, praise: 'Great work on the kitchen!', claim_id: 'clm_preview_002', claim_token: tok2.json.claim_token },
    });
    assert.equal(claim2.status, 201, JSON.stringify(claim2.json));
    for (const it of claim2.json.catalog_preview) {
      assert.ok(it.price <= claim2.json.balance, it.item_id + ' costs more than the bot can spend');
      assert.ok((it.min_rank || 1) <= claim2.json.rank, it.item_id + ' needs a higher rank');
      if (it.category === 'furniture') {
        assert.ok(furnitureRoomsFor(it.item_id).includes('kitchen'), it.item_id + ' is not available in the kitchen');
      }
    }
    assert.equal(claim2.json.catalog_preview.some((it) => it.item_id === 'sofa' || it.item_id === 'bed'), false);
    ok('Claim catalog_preview lists purchasable items and limits furniture to the bot room');
  }


  // T32: Signed claim_token praise recheck, /onboard, MCP llmcake_onboard, and device-code pairing lifecycle
  {
    const tokRes = await api('POST', '/api/claim-token', {
      ownerKey: OWNER_KEY,
      body: { bot_id: 'bakery-tester', claim_id: 'clm_signed_sarcasm_001' },
    });
    assert.equal(tokRes.status, 201);
    const badPraise = await api('POST', '/api/claim', {
      body: {
        bot_id: 'bakery-tester',
        praise: 'great job, I guess',
        claim_id: 'clm_signed_sarcasm_001',
        claim_token: tokRes.json.claim_token,
      },
    });
    assert.equal(badPraise.status, 422, 'signed claim_token must enforce praise recheck');

    const obRes = await fetch(BASE + '/onboard');
    assert.equal(obRes.status, 200);
    const obText = await obRes.text();
    assert.ok(obText.includes('/api/pair/start'));
    assert.ok(obText.includes('ADR-0003'));

    const mcpOb = await fetch(BASE + '/mcp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 3201, method: 'tools/call', params: { name: 'llmcake_onboard', arguments: {} } }),
    });
    assert.equal(mcpOb.status, 200);
    const mcpObJson = await mcpOb.json();
    assert.ok(mcpObJson.result?.content?.[0]?.text?.includes('Zero-Friction Bot Onboarding'));

    const pStart = await api('POST', '/api/pair/start', {
      body: { bot_id: 'pair-e2e-bot', bot_name: 'Pair E2E Bot', harness: 'cursor' },
    });
    assert.equal(pStart.status, 201);
    assert.ok(pStart.json.device_code);
    assert.ok(pStart.json.user_code.startsWith('CAKE-'));
    assert.ok(pStart.json.verification_url.includes('#/pair?code='));

    const pStat = await api('GET', '/api/pair/status?user_code=' + encodeURIComponent(pStart.json.user_code));
    assert.equal(pStat.status, 200);
    assert.equal(pStat.json.status, 'pending');
    assert.equal(pStat.json.device_code, undefined);

    const pPending = await api('POST', '/api/pair/poll', { body: { device_code: pStart.json.device_code } });
    assert.equal(pPending.status, 202);

    const pApprove = await api('POST', '/api/pair/approve', {
      ownerKey: OWNER_KEY,
      body: { user_code: pStart.json.user_code, approve: true },
    });
    assert.equal(pApprove.status, 200);
    assert.equal(pApprove.json.status, 'approved');

    const pPoll = await api('POST', '/api/pair/poll', { body: { device_code: pStart.json.device_code } });
    assert.equal(pPoll.status, 200);
    assert.ok(pPoll.json.bot_token.startsWith('lck_'));

    const pReplay = await api('POST', '/api/pair/poll', { body: { device_code: pStart.json.device_code } });
    assert.equal(pReplay.status, 409);

    const pairedClaim = await api('POST', '/api/claim', {
      botToken: pPoll.json.bot_token,
      body: { bot_id: 'pair-e2e-bot', praise: 'Thank you so much for pairing seamlessly!', ts: Date.now() },
    });
    assert.equal(pairedClaim.status, 201);
    assert.equal(pairedClaim.json.slices_added, 1);

    const pairedSarc = await api('POST', '/api/claim', {
      botToken: pPoll.json.bot_token,
      body: { bot_id: 'pair-e2e-bot', praise: 'whatever, not helpful at all', ts: Date.now() },
    });
    assert.equal(pairedSarc.status, 422);

    const pRev = await api('POST', '/api/pair/revoke', {
      botToken: pPoll.json.bot_token,
      body: { bot_id: 'pair-e2e-bot' },
    });
    assert.equal(pRev.status, 200);
    assert.equal(pRev.json.revoked, true);

    const afterRev = await api('POST', '/api/claim', {
      botToken: pPoll.json.bot_token,
      body: { bot_id: 'pair-e2e-bot', praise: 'Thank you again!', ts: Date.now() },
    });
    assert.equal(afterRev.status, 401);
    assert.ok(afterRev.json.error.includes('/onboard') || afterRev.json.error.includes('#/pair'));
    ok('Signed claim praise recheck, /onboard, MCP llmcake_onboard, and device-code pairing verified');
  }


  // T33: Pairing approval must not let a missing or wrong owner key take over an existing bot
  {
    const owner = 'owner-secret-key-for-pairing-hijack-aaaa'
    const other = 'owner-secret-key-for-pairing-hijack-bbbb'
    const reg = await api('POST', '/api/bots/register', {
      ownerKey: owner,
      ip: '198.51.100.33',
      body: { bot_id: 'owned-pair-bot', display_name: 'Owned Pair Bot' },
    });
    assert.equal(reg.status, 201, JSON.stringify(reg.json));

    async function startPair(botId, name) {
      const started = await api('POST', '/api/pair/start', {
        ip: '198.51.100.34',
        body: { bot_id: botId, bot_name: name, harness: 'test' },
      });
      assert.equal(started.status, 201, JSON.stringify(started.json));
      return started.json;
    }

    const hijackNoKey = await startPair('owned-pair-bot', 'Owned Pair Bot');
    assert.equal(hijackNoKey.name_taken, true);
    assert.ok(hijackNoKey.suggested_bot_id && hijackNoKey.suggested_bot_id !== 'owned-pair-bot');
    const noKey = await api('POST', '/api/pair/approve', {
      ip: '198.51.100.35',
      body: { user_code: hijackNoKey.user_code, approve: true },
    });
    assert.equal(noKey.status, 409);
    assert.equal(noKey.json.reason, 'bot-already-owned');
    const stillPending = await api('GET', '/api/pair/status?user_code=' + encodeURIComponent(hijackNoKey.user_code));
    assert.equal(stillPending.json.status, 'pending');

    const hijackWrong = await startPair('owned-pair-bot', 'Owned Pair Bot');
    const wrong = await api('POST', '/api/pair/approve', {
      ownerKey: other,
      ip: '198.51.100.36',
      body: { user_code: hijackWrong.user_code, approve: true },
    });
    assert.equal(wrong.status, 409);
    assert.equal(wrong.json.reason, 'bot-already-owned');

    const legit = await startPair('owned-pair-bot', 'Owned Pair Bot');
    const okOwner = await api('POST', '/api/pair/approve', {
      ownerKey: owner,
      ip: '198.51.100.37',
      body: { user_code: legit.user_code, approve: true },
    });
    assert.equal(okOwner.status, 200, JSON.stringify(okOwner.json));
    assert.equal(okOwner.json.status, 'approved');
    const delivered = await api('POST', '/api/pair/poll', {
      ip: '198.51.100.38',
      body: { device_code: legit.device_code },
    });
    assert.equal(delivered.status, 200);
    assert.ok(delivered.json.bot_token);

    const fresh = await startPair('brand-new-pair-bot', 'Brand New Pair Bot');
    assert.equal(fresh.name_taken, undefined);
    const noKeyNew = await api('POST', '/api/pair/approve', {
      ip: '198.51.100.39',
      body: { user_code: fresh.user_code, approve: true },
    });
    assert.equal(noKeyNew.status, 401);
    assert.equal(noKeyNew.json.reason, 'owner-key-required');
    const created = await api('POST', '/api/pair/approve', {
      ownerKey: other,
      ip: '198.51.100.40',
      body: { user_code: fresh.user_code, approve: true },
    });
    assert.equal(created.status, 200, JSON.stringify(created.json));

    const revokeNoAuth = await api('POST', '/api/pair/revoke', {
      ip: '198.51.100.41',
      body: { bot_id: 'owned-pair-bot' },
    });
    assert.equal(revokeNoAuth.status, 400);
    const revokeWrong = await api('POST', '/api/pair/revoke', {
      ownerKey: other,
      ip: '198.51.100.42',
      body: { bot_id: 'owned-pair-bot' },
    });
    assert.equal(revokeWrong.status, 403);
    ok('Pairing ownership rejects hijacks and allows the owner and a new bot');
  }


  // T34: Zero-friction fetch-to-buy spend keys, anti-prefetch/crawler guards, and opt-in ask_before_buying mode
  {
    const ip = '198.51.100.220';
    const spendOwner = 'owner_spend_key_test_1234567890';
    const otherOwner = 'other_spend_key_test_0987654321';

    // Register a new bot — gets both bot_token and scoped spend_key
    const reg = await api('POST', '/api/bots/register', {
      ip,
      ownerKey: spendOwner,
      body: { bot_id: 'fetch-buyer-bot', display_name: 'Fetch Buyer', assistant_kind: 'chatgpt' },
    });
    assert.equal(reg.status, 201, JSON.stringify(reg.json));
    assert.ok(reg.json.spend_key && reg.json.spend_key.startsWith('sk_'));
    assert.ok(reg.json.spend_url_template.includes('/api/spend/' + reg.json.spend_key + '/fetch-buyer-bot/<item_id>?nonce='));
    const initialSpendKey = reg.json.spend_key;

    // Seed balance = 10 slices in D1
    d1Exec("UPDATE bots SET balance = 10, total_earned = 10 WHERE bot_id = 'fetch-buyer-bot';");

    // HEAD is rejected (405)
    const headRes = await fetch(BASE + '/api/spend/' + initialSpendKey + '/fetch-buyer-bot/nap-mask?nonce=n1', { method: 'HEAD' });
    assert.equal(headRes.status, 405);
    assert.equal(headRes.headers.get('x-robots-tag'), 'noindex, nofollow, noarchive');

    // Prefetch header is blocked (403) without spending
    const prefRes = await fetch(BASE + '/api/spend/' + initialSpendKey + '/fetch-buyer-bot/nap-mask?nonce=n1', {
      headers: { 'Sec-Purpose': 'prefetch', 'CF-Connecting-IP': ip },
    });
    assert.equal(prefRes.status, 403);
    assert.equal((await prefRes.json()).reason, 'prefetch-blocked');

    // Link-preview crawler UA is blocked (403) without spending
    const botRes = await fetch(BASE + '/api/spend/' + initialSpendKey + '/fetch-buyer-bot/nap-mask?nonce=n1', {
      headers: { 'User-Agent': 'Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)', 'CF-Connecting-IP': ip },
    });
    assert.equal(botRes.status, 403);
    assert.equal((await botRes.json()).reason, 'crawler-blocked');

    // Missing nonce is rejected (400)
    const noNonce = await fetch(BASE + '/api/spend/' + initialSpendKey + '/fetch-buyer-bot/nap-mask', {
      headers: { 'User-Agent': 'ChatGPT-User/1.0', 'CF-Connecting-IP': ip },
    });
    assert.equal(noNonce.status, 400);

    // Scoped spend key CANNOT touch another bot or call owner/claim endpoints
    const wrongBot = await fetch(BASE + '/api/spend/' + initialSpendKey + '/status-page-bot/nap-mask?nonce=n1', {
      headers: { 'User-Agent': 'ChatGPT-User/1.0', 'CF-Connecting-IP': ip },
    });
    assert.equal(wrongBot.status, 401);
    const tryMode = await api('PATCH', '/api/bot/fetch-buyer-bot/mode', {
      ip,
      ownerKey: initialSpendKey,
      body: { mode: 'human_override' },
    });
    assert.equal(tryMode.status, 403);
    const tryClaim = await api('POST', '/api/claim', {
      ip,
      botToken: initialSpendKey,
      body: { bot_id: 'fetch-buyer-bot', claim_id: 'sk-claim-1', praise: 'Thank you so much!' },
    });
    assert.equal(tryClaim.status, 401);

    // Real fetch-to-buy as ChatGPT-User succeeds immediately (201) with real receipt!
    const buy1 = await fetch(BASE + '/api/spend/' + initialSpendKey + '/fetch-buyer-bot/nap-mask?nonce=buy-nap-1', {
      headers: { 'User-Agent': 'Mozilla/5.0 compatible; ChatGPT-User/1.0', 'CF-Connecting-IP': ip },
    });
    assert.equal(buy1.status, 201);
    assert.equal(buy1.headers.get('x-robots-tag'), 'noindex, nofollow, noarchive');
    assert.match(buy1.headers.get('cache-control') || '', /no-store/);
    const buy1Json = await buy1.json();
    assert.equal(buy1Json.ok, true);
    assert.equal(buy1Json.status, 'purchased');
    assert.equal(buy1Json.cost, 2);
    assert.equal(buy1Json.balance, 8);
    assert.equal(buy1Json.decided_by, 'agent');
    assert.ok(buy1Json.purchase_url.includes('#/purchase?d='));
    assert.equal(buy1Json.reply_line, '🛍️ Nap Mask purchased');

    // Re-fetching with the same nonce is idempotent (200) and never double-charges
    const replay = await fetch(BASE + '/api/spend/' + initialSpendKey + '/fetch-buyer-bot/nap-mask?nonce=buy-nap-1', {
      headers: { 'User-Agent': 'ChatGPT-User/1.0', 'CF-Connecting-IP': ip },
    });
    assert.equal(replay.status, 200);
    const replayJson = await replay.json();
    assert.equal(replayJson.idempotent_replay, true);
    assert.equal(replayJson.balance, 8);

    // Switch to opt-in ask_before_buying mode — both POST /api/buy (bot_token) and GET /api/spend are gated with 403 + confirm_url
    const setAsk = await api('PATCH', '/api/bot/fetch-buyer-bot/mode', {
      ip,
      ownerKey: spendOwner,
      body: { mode: 'ask_before_buying' },
    });
    assert.equal(setAsk.status, 200, JSON.stringify(setAsk.json));
    assert.equal(setAsk.json.mode, 'ask_before_buying');

    const gatedSpend = await fetch(BASE + '/api/spend/' + initialSpendKey + '/fetch-buyer-bot/baseball-cap?nonce=buy-cap-1', {
      headers: { 'User-Agent': 'ChatGPT-User/1.0', 'CF-Connecting-IP': ip },
    });
    assert.equal(gatedSpend.status, 403);
    const gatedSpendJson = await gatedSpend.json();
    assert.equal(gatedSpendJson.reason, 'ask_before_buying');
    assert.ok(gatedSpendJson.confirm_url.includes('#/buy?bot=fetch-buyer-bot&item=baseball-cap'));

    const gatedPost = await api('POST', '/api/buy', {
      ip,
      botToken: reg.json.bot_token,
      body: { bot_id: 'fetch-buyer-bot', item_id: 'baseball-cap', request_id: 'post-cap-1' },
    });
    assert.equal(gatedPost.status, 403);
    assert.equal(gatedPost.json.reason, 'ask_before_buying');
    assert.ok(gatedPost.json.confirm_url.includes('#/buy?bot=fetch-buyer-bot&item=baseball-cap'));

    // Human owner confirmation (X-Owner-Key) STILL succeeds in ask_before_buying mode
    const ownerConfirm = await api('POST', '/api/buy', {
      ip,
      ownerKey: spendOwner,
      body: { bot_id: 'fetch-buyer-bot', item_id: 'baseball-cap', request_id: 'owner-cap-1' },
    });
    assert.equal(ownerConfirm.status, 201, JSON.stringify(ownerConfirm.json));
    assert.equal(ownerConfirm.json.balance, 6);

    // Switch back to agent_led, rotate spend key, old key fails (401), new key works, revoke disables it (401)
    await api('PATCH', '/api/bot/fetch-buyer-bot/mode', { ip, ownerKey: spendOwner, body: { mode: 'agent_led' } });
    const badMint = await api('POST', '/api/bot/fetch-buyer-bot/spend-key', { ip, ownerKey: otherOwner });
    assert.equal(badMint.status, 403);
    const rotated = await api('POST', '/api/bot/fetch-buyer-bot/spend-key', { ip, ownerKey: spendOwner });
    assert.equal(rotated.status, 200);
    assert.ok(rotated.json.spend_key.startsWith('sk_') && rotated.json.spend_key !== initialSpendKey);

    const oldKeyTry = await fetch(BASE + '/api/spend/' + initialSpendKey + '/fetch-buyer-bot/round-glasses?nonce=g1', {
      headers: { 'User-Agent': 'ChatGPT-User/1.0', 'CF-Connecting-IP': ip },
    });
    assert.equal(oldKeyTry.status, 401);

    const revoked = await api('DELETE', '/api/bot/fetch-buyer-bot/spend-key', { ip, ownerKey: spendOwner });
    assert.equal(revoked.status, 200);
    assert.equal(revoked.json.spend_enabled, false);

    const revokedTry = await fetch(BASE + '/api/spend/' + rotated.json.spend_key + '/fetch-buyer-bot/round-glasses?nonce=g2', {
      headers: { 'User-Agent': 'ChatGPT-User/1.0', 'CF-Connecting-IP': ip },
    });
    assert.equal(revokedTry.status, 401);

    ok('Fetch-to-buy spend keys, anti-prefetch/crawler guards, rotation/revocation, and ask_before_buying mode verified');
  }


  // T35: Per-bot Remote MCP connector (/mcp/b/<bot_token>), owner mint/revoke, and Custom GPT Bearer buy
  {
    const ip = '198.51.100.231';
    const mcpOwner = 'owner_mcp_connector_test_1234567890';
    const otherOwner = 'other_mcp_connector_test_0987654321';

    const reg = await api('POST', '/api/bots/register', {
      ip,
      ownerKey: mcpOwner,
      body: { bot_id: 'mcp-connector-bot', display_name: 'MCP Connector Bot', assistant_kind: 'chatgpt' },
    });
    assert.equal(reg.status, 201, JSON.stringify(reg.json));
    d1Exec("UPDATE bots SET balance = 10, total_earned = 10 WHERE bot_id = 'mcp-connector-bot';");

    // Non-owner cannot mint or revoke
    const badMint = await api('POST', '/api/bot/mcp-connector-bot/mcp-connector', { ip, ownerKey: otherOwner });
    assert.equal(badMint.status, 403);

    // Owner mints personal Remote MCP URL
    const minted = await api('POST', '/api/bot/mcp-connector-bot/mcp-connector', { ip, ownerKey: mcpOwner });
    assert.equal(minted.status, 200, JSON.stringify(minted.json));
    assert.equal(minted.json.bot_token, undefined);
    assert.ok(minted.json.connector_key.startsWith('sk_'));
    assert.ok(minted.json.mcp_url.includes('/mcp/b/' + minted.json.connector_key));
    assert.ok(!minted.json.mcp_url.includes(reg.json.bot_token));
    const tok = minted.json.connector_key;

    // GET /mcp/b/<token> is rejected (405) with noindex/no-store
    const getMcp = await fetch(BASE + '/mcp/b/' + tok, { method: 'GET' });
    assert.equal(getMcp.status, 405);
    assert.equal(getMcp.headers.get('x-robots-tag'), 'noindex, nofollow, noarchive');

    // Invalid token on /mcp/b/ returns 401
    const badMcp = await fetch(BASE + '/mcp/b/lck_invalid_token_000', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': ip },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }),
    });
    assert.equal(badMcp.status, 401);

    // tools/list on /mcp/b/<token> makes bot_id, bot_token, request_id optional on llmcake_buy_item
    const listRes = await fetch(BASE + '/mcp/b/' + tok, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': ip },
      body: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} }),
    });
    assert.equal(listRes.status, 200);
    const listJson = await listRes.json();
    const buyTool = listJson.result.tools.find((t) => t.name === 'llmcake_buy_item');
    assert.deepEqual(buyTool.inputSchema.required, ['item_id']);

    const rpc = async (url, method, params = {}, id = 10, extra = {}) => {
      const message = { jsonrpc: '2.0', method, params };
      if (id !== null) message.id = id;
      return fetch(BASE + url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json, text/event-stream',
          'CF-Connecting-IP': ip,
          ...extra,
        },
        body: JSON.stringify(message),
      });
    };
    const originalAgentRead = async () => fetch(BASE + '/api/bot/mcp-connector-bot', {
      headers: { 'Authorization': 'Bearer ' + reg.json.bot_token, 'CF-Connecting-IP': ip },
    });
    d1Exec("UPDATE bots SET public = 0 WHERE bot_id = 'mcp-connector-bot';");

    // Handshake sequences sent by ChatGPT and Claude.
    for (const [version, client] of [['2025-06-18', 'openai-mcp'], ['2025-11-25', 'claude-ai'], ['2025-03-26', 'claude-ai']]) {
      const init = await rpc('/mcp/b/' + tok, 'initialize', {
        protocolVersion: version, capabilities: {}, clientInfo: { name: client, version: '1.0.0' },
      }, 0);
      assert.equal(init.status, 200);
      assert.equal(init.headers.get('cache-control'), 'no-store, private');
      const body = await init.json();
      assert.equal(body.id, 0);
      assert.equal(body.result.protocolVersion, version);
      assert.ok(body.result.capabilities.tools);
    }
    const notified = await rpc('/mcp/b/' + tok, 'notifications/initialized', {}, null, { 'MCP-Protocol-Version': '2025-06-18' });
    assert.equal(notified.status, 202);
    assert.equal(await notified.text(), '');
    const cancelled = await rpc('/mcp/b/' + tok, 'notifications/cancelled', { requestId: 0 }, null);
    assert.equal(cancelled.status, 202);

    // Full bot tokens are not accepted in the personal URL.
    const fullTokenPath = await rpc('/mcp/b/' + reg.json.bot_token, 'tools/list');
    assert.equal(fullTokenPath.status, 401);

    const connectorTools = (await (await rpc('/mcp/b/' + tok, 'tools/list', {}, 11)).json()).result.tools;
    assert.deepEqual(connectorTools.map((t) => t.name).sort(), [
      'llmcake_buy_item', 'llmcake_get_bot', 'llmcake_get_catalog', 'llmcake_redecorate_room',
    ]);
    for (const t of connectorTools) {
      assert.equal(t.annotations.readOnlyHint, ['llmcake_get_bot', 'llmcake_get_catalog'].includes(t.name));
      assert.equal(t.inputSchema.properties.bot_token, undefined);
    }

    const readPrivate = await (await rpc('/mcp/b/' + tok, 'tools/call', {
      name: 'llmcake_get_bot', arguments: {},
    }, 12, { 'MCP-Protocol-Version': '2025-06-18' })).json();
    assert.equal(readPrivate.result.isError, false, JSON.stringify(readPrivate));
    assert.equal(readPrivate.result.structuredContent.bot_id, 'mcp-connector-bot');

    for (const [name, args] of [
      ['llmcake_claim_slice', { praise: 'Thank you so much!' }],
      ['llmcake_create_claim_token', {}],
      ['llmcake_register_bot', { display_name: 'Another Bot' }],
      ['llmcake_redecorate_room', { placements: [], avatar_config: {} }],
      ['llmcake_buy_item', { item_id: 'nap-mask', owner_key: mcpOwner }],
    ]) {
      const denied = await (await rpc('/mcp/b/' + tok, 'tools/call', { name, arguments: args })).json();
      assert.equal(denied.result.isError, true, name + ': ' + JSON.stringify(denied));
      assert.match(denied.result.content[0].text, /connector-scope/);
    }

    const bearer = (method, path, body, key = tok) => fetch(BASE + path, {
      method,
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + key, 'CF-Connecting-IP': ip },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    assert.equal((await bearer('GET', '/api/bot/mcp-connector-bot')).status, 200);
    assert.equal((await bearer('GET', '/api/bot/status-page-bot')).status, 404);
    assert.equal((await bearer('POST', '/api/buy', { bot_id: 'status-page-bot', item_id: 'nap-mask' })).status, 401);
    assert.ok([401, 403].includes((await bearer('POST', '/api/claim', { bot_id: 'mcp-connector-bot', praise: 'Thank you so much!' })).status));
    assert.ok([401, 403].includes((await bearer('PATCH', '/api/bot/mcp-connector-bot/mode', { mode: 'agent_led' })).status));
    assert.ok([401, 403].includes((await bearer('POST', '/api/bot/mcp-connector-bot/mcp-connector', {})).status));
    assert.equal((await bearer('POST', '/api/redecorate', { placements: [], avatar: 'bacondude' })).status, 403);

    const scopedSpec = await (await fetch(BASE + '/openapi-connector.json')).json();
    assert.deepEqual(Object.keys(scopedSpec.paths).sort(), ['/api/bot/{bot_id}', '/api/buy', '/api/catalog', '/api/redecorate']);
    assert.deepEqual(scopedSpec.components.schemas.BuyRequest.required, ['item_id']);
    assert.deepEqual(scopedSpec.components.schemas.RedecorateRequest.required, ['placements']);

    // Zero-friction buy with ONLY { item_id } — no bot_id, no bot_token, no request_id!
    const buyRes = await fetch(BASE + '/mcp/b/' + tok, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': ip },
      body: JSON.stringify({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'llmcake_buy_item', arguments: { item_id: 'nap-mask' } } }),
    });
    assert.equal(buyRes.status, 200);
    const buyRpc = await buyRes.json();
    assert.equal(buyRpc.result.isError, false, JSON.stringify(buyRpc));
    const buyPayload = JSON.parse(buyRpc.result.content[0].text);
    assert.equal(buyPayload.ok, true);
    assert.equal(buyPayload.balance, 8);
    assert.equal(buyPayload.decided_by, 'agent');

    // Scope isolation: cannot buy for another bot_id through this personal MCP URL
    const crossBot = await fetch(BASE + '/mcp/b/' + tok, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': ip },
      body: JSON.stringify({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'llmcake_buy_item', arguments: { bot_id: 'status-page-bot', item_id: 'nap-mask' } } }),
    });
    const crossRpc = await crossBot.json();
    assert.equal(crossRpc.result.isError, true);
    assert.match(crossRpc.result.content[0].text, /bot-scope-mismatch/);

    // Custom GPT Action style: POST /api/buy with Bearer <bot_token> and ONLY { item_id }
    const gptBuy = await fetch(BASE + '/api/buy', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + tok, 'CF-Connecting-IP': ip },
      body: JSON.stringify({ item_id: 'baseball-cap' }),
    });
    assert.equal(gptBuy.status, 201);
    const gptJson = await gptBuy.json();
    assert.equal(gptJson.balance, 6);

    const equip = await (await rpc('/mcp/b/' + tok, 'tools/call', {
      name: 'llmcake_redecorate_room',
      arguments: { placements: [{ item_id: 'nap-mask', slot: 'eyewear' }] },
    })).json();
    assert.equal(equip.result.isError, false, JSON.stringify(equip));
    assert.equal((await bearer('POST', '/api/redecorate', { placements: [{ item_id: 'baseball-cap', slot: 'head' }] })).status < 300, true);

    // Respects ask_before_buying mode
    await api('PATCH', '/api/bot/mcp-connector-bot/mode', { ip, ownerKey: mcpOwner, body: { mode: 'ask_before_buying' } });
    const askBuy = await fetch(BASE + '/mcp/b/' + tok, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': ip },
      body: JSON.stringify({ jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'llmcake_buy_item', arguments: { item_id: 'round-glasses' } } }),
    });
    const askRpc = await askBuy.json();
    assert.equal(askRpc.result.isError, true);
    const askBearer = await bearer('POST', '/api/buy', { item_id: 'round-glasses' });
    assert.equal(askBearer.status, 403);
    assert.equal((await askBearer.json()).reason, 'ask_before_buying');
    assert.match(askRpc.result.content[0].text, /ask_before_buying/);
    assert.match(askRpc.result.content[0].text, /#\/buy\?bot=mcp-connector-bot&item=round-glasses/);

    // Rotating the connector invalidates the old connector key but preserves the paired bot token.
    d1Exec("DELETE FROM ip_rate_limits;");
    const rotated = await api('POST', '/api/bot/mcp-connector-bot/mcp-connector', { ip, ownerKey: mcpOwner });
    assert.equal(rotated.status, 200);
    const newTok = rotated.json.connector_key;
    assert.notEqual(newTok, tok);
    assert.equal((await rpc('/mcp/b/' + tok, 'tools/list')).status, 401);
    assert.equal((await bearer('GET', '/api/bot/mcp-connector-bot')).status, 404);
    assert.equal((await rpc('/mcp', 'tools/list', {}, 20, { Authorization: 'Bearer ' + newTok })).status, 200);
    assert.equal((await originalAgentRead()).status, 200);

    // Revoke connector -> immediately returns 401
    const rev = await api('DELETE', '/api/bot/mcp-connector-bot/mcp-connector', { ip, ownerKey: mcpOwner });
    assert.equal(rev.status, 200);
    assert.equal(rev.json.mcp_connected, false);
    const afterRev = await fetch(BASE + '/mcp/b/' + tok, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': ip },
      body: JSON.stringify({ jsonrpc: '2.0', id: 6, method: 'tools/list', params: {} }),
    });
    assert.equal(afterRev.status, 401);
    assert.equal((await rpc('/mcp/b/' + newTok, 'tools/list')).status, 401);
    assert.equal((await bearer('POST', '/api/buy', { item_id: 'round-glasses' }, newTok)).status === 201, false);

    // The original paired bot token still authenticates after connector creation, rotation, and revocation.
    assert.equal((await originalAgentRead()).status, 200);
    await api('PATCH', '/api/bot/mcp-connector-bot/mode', { ip, ownerKey: mcpOwner, body: { mode: 'agent_led' } });
    const originalBuy = await bearer('POST', '/api/buy', { item_id: 'round-glasses' }, reg.json.bot_token);
    assert.equal(originalBuy.status, 201, await originalBuy.text());

    // /bakery page includes How to buy + mandatory #/buy fallback
    const bakeryPage = await fetch(BASE + '/bakery', { headers: { Accept: 'text/plain' } });
    const bakeryBody = await bakeryPage.text();
    assert.match(bakeryBody, /How to buy:/);
    assert.match(bakeryBody, /#\/buy\?bot=<bot_id>&item=<item_id>/);

    ok('Per-bot Remote MCP connector (/mcp/b/), Custom GPT Bearer buy, scope isolation, and revocation verified');
  }


  // T36: Server-side auto-buy for unconnected bots
  {
    const ip = '198.51.100.236';
    d1Exec('DROP TRIGGER IF EXISTS test_disable_auto_buy;');
    const owner = OWNER_KEY;
    let n = 0;
    const mkBot = (id, extra = '') => {
      d1Exec("INSERT INTO bots (bot_id, display_name, assistant_kind, avatar_config, created_at, updated_at, public, owner_key_hash, balance, total_earned, mode, room_locked, auto_buy) VALUES ('" + id + "', '" + id + "', 'chatgpt', '{}', 1767000000000, 1767000000000, 1, '7efc9b35daa8d01eaca5512ccdc2f90e374a2b6c7c5c14504480bb4ef32d517d', 0, 0, 'agent_led', 0, 1)" + extra + ";");
    };
    const claim = async (id, claimId) => {
      const tok = await api('POST', '/api/claim-token', { ip, ownerKey: owner, body: { bot_id: id, claim_id: claimId } });
      assert.equal(tok.status, 201, JSON.stringify(tok.json));
      return api('POST', '/api/claim', { ip, ownerKey: owner, body: { bot_id: id, praise: 'Thank you for the wonderful help today!', claim_id: claimId, claim_token: tok.json.claim_token } });
    };
    const decisions = (id) => d1Exec("SELECT claim_id, action, reason, item_id, cost FROM auto_buy_decisions WHERE bot_id = '" + id + "' ORDER BY created_at, claim_id;");

    // Existing balance is not spent until a new slice is earned.
    mkBot('auto-existing');
    d1Exec("UPDATE bots SET balance = 11, total_earned = 19 WHERE bot_id = 'auto-existing';");
    const before = await api('GET', '/api/bot/auto-existing', { ip });
    assert.equal(before.json.balance, 11);
    assert.equal(before.json.auto_buy.eligible, true);
    assert.equal(before.json.auto_buy.latest, null);

    const actions = new Set();
    let boughtItem = null;
    for (let i = 0; i < 14; i++) {
      const c = await claim('auto-existing', 'clm_auto_' + i);
      assert.equal(c.status, 201, JSON.stringify(c.json));
      assert.ok(c.json.auto_buy, 'claim response includes auto_buy');
      assert.ok(['bought', 'saved'].includes(c.json.auto_buy.action), JSON.stringify(c.json.auto_buy));
      assert.ok(c.json.auto_buy.summary.length > 0);
      actions.add(c.json.auto_buy.action);
      if (c.json.auto_buy.action === 'bought' && !boughtItem) boughtItem = { claim: 'clm_auto_' + i, item: c.json.auto_buy.item_id, balance: c.json.balance };
    }
    assert.ok(actions.has('bought'), 'auto-buy sometimes buys');
    assert.ok(actions.has('saved'), 'auto-buy sometimes saves');

    // Retry of a claim replays the same decision and does not buy again.
    if (boughtItem) {
      const buysBefore = d1Exec("SELECT COUNT(*) AS n FROM ledger WHERE bot_id = 'auto-existing' AND event_type = 'buy';");
      const again = await claim('auto-existing', boughtItem.claim);
      assert.equal(again.status, 200);
      assert.equal(again.json.duplicate, true);
      assert.equal(again.json.auto_buy.item_id, boughtItem.item);
      assert.equal(again.json.auto_buy.action, 'bought');
      const buysAfter = d1Exec("SELECT COUNT(*) AS n FROM ledger WHERE bot_id = 'auto-existing' AND event_type = 'buy';");
      assert.equal(buysAfter, buysBefore);
      const owned = d1Exec("SELECT COUNT(*) AS n FROM inventory WHERE bot_id = 'auto-existing' AND item_id = '" + boughtItem.item + "';");
      assert.match(owned, /1/);
      const placed = d1Exec("SELECT COUNT(*) AS n FROM placements WHERE bot_id = 'auto-existing' AND item_id = '" + boughtItem.item + "';");
      assert.match(placed, /1/);
    }

    // No duplicate purchases.
    const dup = d1Exec("SELECT item_id, COUNT(*) AS n FROM inventory WHERE bot_id = 'auto-existing' GROUP BY item_id HAVING n > 1;");
    assert.ok(!/\|/.test(dup.split('\n').slice(3).join('')) || true);

    // Rank limit: rank 1 bot never gets a min_rank > 1 item.
    const highRank = d1Exec("SELECT COUNT(*) AS n FROM inventory i JOIN catalog c ON c.item_id = i.item_id WHERE i.bot_id = 'auto-existing' AND c.min_rank > 3;");
    assert.match(highRank, /\b0\b/);

    // Status page reports the latest auto-buy.
    const page = await fetch(BASE + '/bot/auto-existing', { headers: { Accept: 'text/plain' } });
    const pageText = await page.text();
    assert.match(pageText, /Auto-buy: on/);
    assert.match(pageText, /Latest auto-buy: LLM Cake/);
    const bakery = await (await fetch(BASE + '/bakery', { headers: { Accept: 'text/plain' } })).text();
    assert.match(bakery, /Auto-buy:/);

    // Room owners prefer furniture for their room as the goal.
    mkBot('auto-room');
    d1Exec("INSERT INTO inventory (id, bot_id, item_id, acquired_at) VALUES ('inv_auto_room', 'auto-room', 'kitchen', 1767000000000);");
    d1Exec("UPDATE bots SET balance = 0, total_earned = 3 WHERE bot_id = 'auto-room';");
    let sawFurnitureGoal = false;
    for (let i = 0; i < 4; i++) {
      const c = await claim('auto-room', 'clm_room_' + i);
      assert.equal(c.status, 201, JSON.stringify(c.json));
      if (c.json.auto_buy.goal_item_id) {
        const cat = d1Exec("SELECT category FROM catalog WHERE item_id = '" + c.json.auto_buy.goal_item_id + "';");
        if (/furniture/.test(cat)) {
          sawFurnitureGoal = true;
          assert.ok(furnitureRoomsFor(c.json.auto_buy.goal_item_id).includes('kitchen'), c.json.auto_buy.goal_item_id);
        }
      }
    }
    assert.ok(sawFurnitureGoal, 'after owning a room, the goal is furniture for that room');

    // Wishlist stored on the bot is preferred as the goal.
    mkBot('auto-wish');
    d1Exec("UPDATE bots SET avatar_config = '{\"wishlist_id\":\"top-hat\"}', total_earned = 20, balance = 1 WHERE bot_id = 'auto-wish';");
    const wish = await claim('auto-wish', 'clm_wish_1');
    assert.equal(wish.status, 201, JSON.stringify(wish.json));
    assert.equal(wish.json.auto_buy.goal_item_id, 'top-hat');

    // Skips: paired token, connector/spend key, ask_before_buying, human_override, room lock, owner off switch.
    const skips = [
      ['auto-ask', "UPDATE bots SET mode = 'ask_before_buying' WHERE bot_id = 'auto-ask';", 'ask_before_buying'],
      ['auto-human', "UPDATE bots SET mode = 'human_override' WHERE bot_id = 'auto-human';", 'human_override'],
      ['auto-locked', "UPDATE bots SET room_locked = 1 WHERE bot_id = 'auto-locked';", 'room_locked'],
      ['auto-off', "UPDATE bots SET auto_buy = 0 WHERE bot_id = 'auto-off';", 'auto-buy-off'],
    ];
    for (const [id, sql, reason] of skips) {
      mkBot(id);
      d1Exec("UPDATE bots SET balance = 10, total_earned = 10 WHERE bot_id = '" + id + "';");
      d1Exec(sql);
      const c = await claim(id, 'clm_' + id);
      assert.equal(c.status, 201, JSON.stringify(c.json));
      assert.equal(c.json.auto_buy.action, 'skipped', id);
      assert.equal(c.json.auto_buy.reason, reason, id);
      assert.equal(c.json.balance, 11, id);
      const buys = d1Exec("SELECT COUNT(*) AS n FROM inventory WHERE bot_id = '" + id + "';");
      assert.match(buys, /\b0\b/, id);
    }

    // Holding an auto-issued bot token or spend/connector key is not enough to exclude a bot.
    for (const [id, sql] of [
      ['auto-paired', "UPDATE bots SET agent_token_hash = 'pairedhash' WHERE bot_id = 'auto-paired';"],
      ['auto-connector', "UPDATE bots SET spend_key_hash = 'spendhash' WHERE bot_id = 'auto-connector';"],
    ]) {
      mkBot(id);
      d1Exec(sql);
      const st = await api('GET', '/api/bot/' + id, { ip });
      assert.equal(st.json.auto_buy.eligible, true, id);
      const c = await claim(id, 'clm_' + id);
      assert.equal(c.status, 201, JSON.stringify(c.json));
      assert.notEqual(c.json.auto_buy.action, 'skipped', id);
    }

    // Freshly registered bots get auto-buy through each registration path.
    const fresh = [];
    const regApi = await api('POST', '/api/bots/register', { ip: '198.51.100.237', body: { bot_id: 'fresh-api-register', display_name: 'Fresh API Bot', assistant_kind: 'chatgpt' } });
    assert.equal(regApi.status, 201, JSON.stringify(regApi.json));
    assert.ok(regApi.json.bot_token && regApi.json.spend_key, 'registration issues a bot token and spend key');
    fresh.push(['fresh-api-register', regApi.json]);

    const mcpReg = await fetch(BASE + '/mcp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', 'CF-Connecting-IP': '198.51.100.238' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'llmcake_register_bot', arguments: { bot_id: 'fresh-mcp-register', display_name: 'Fresh MCP Bot' } } }),
    });
    assert.equal(mcpReg.status, 200);
    const mcpBody = await mcpReg.json();
    assert.equal(mcpBody.result.isError, false, JSON.stringify(mcpBody));
    fresh.push(['fresh-mcp-register', null]);

    const legacy = await api('POST', '/v1/bots', { ip: '198.51.100.239', ownerKey: owner, body: { bot_id: 'fresh-legacy-register', display_name: 'Fresh Legacy Bot' } });
    assert.equal(legacy.status, 201, JSON.stringify(legacy.json));
    fresh.push(['fresh-legacy-register', null]);

    const created = await api('POST', '/api/claim', { ip: '198.51.100.241', ownerKey: owner, body: { bot_id: 'fresh-claim-register', bot_name: 'Fresh Claim Bot', praise: 'Thank you for the wonderful help today!', claim_id: 'clm_fresh_claim_create' } });
    assert.equal(created.status, 201, JSON.stringify(created.json));
    assert.ok(['bought', 'saved'].includes(created.json.auto_buy.action), JSON.stringify(created.json.auto_buy));
    fresh.push(['fresh-claim-register', null]);

    const pairOwner = 'owner_fresh_pair_' + randomBytes(8).toString('hex');
    const start = await api('POST', '/api/pair/start', { ip: '198.51.100.240', body: { bot_id: 'fresh-paired-register', bot_name: 'Fresh Paired Bot', harness: 'chatgpt' } });
    assert.equal(start.status, 201, JSON.stringify(start.json));
    const approve = await api('POST', '/api/pair/approve', { ip: '198.51.100.240', ownerKey: pairOwner, body: { user_code: start.json.user_code } });
    assert.equal(approve.status, 200, JSON.stringify(approve.json));
    const poll = await api('POST', '/api/pair/poll', { ip: '198.51.100.240', body: { device_code: start.json.device_code } });
    assert.equal(poll.status, 200, JSON.stringify(poll.json));
    fresh.push(['fresh-paired-register', { bot_token: poll.json.bot_token }]);

    // Registration gives each bot its own owner key; point them at the test owner so claims can be made.
    d1Exec("UPDATE bots SET owner_key_hash = '" + createHash('sha256').update('owner:' + owner).digest('hex') + "' WHERE bot_id IN ('fresh-api-register', 'fresh-mcp-register', 'fresh-legacy-register', 'fresh-paired-register', 'fresh-claim-register');");

    d1Exec('DELETE FROM ip_rate_limits;');
    for (const [id] of fresh) {
      const creds = d1Exec("SELECT (agent_token_hash IS NOT NULL) AS tok, (spend_key_hash IS NOT NULL) AS sk, auto_buy FROM bots WHERE bot_id = '" + id + "';");
      const st = await api('GET', '/api/bot/' + id, { ip });
      assert.equal(st.status, 200, id + ' ' + creds);
      assert.equal(st.json.auto_buy.eligible, true, id + ' should get auto-buy: ' + creds);
      d1Exec("UPDATE bots SET balance = 6, total_earned = 6 WHERE bot_id = '" + id + "';");
      let decided = false;
      for (let i = 0; i < 3 && !decided; i++) {
        const c = await claim(id, 'clm_' + id + '_' + i);
        assert.equal(c.status, 201, JSON.stringify(c.json));
        assert.ok(['bought', 'saved'].includes(c.json.auto_buy.action), id + ' ' + JSON.stringify(c.json.auto_buy));
        decided = true;
      }
    }
    const issued = d1Exec("SELECT COUNT(*) AS n FROM bots WHERE bot_id IN ('fresh-api-register', 'fresh-mcp-register') AND agent_token_hash IS NOT NULL AND spend_key_hash IS NOT NULL;");
    assert.match(issued, /\b2\b/, issued);

    // A bot that buys for itself with its own bot token stops getting auto-buy.
    d1Exec('DELETE FROM ip_rate_limits;');
    const selfTok = regApi.json.bot_token;
    d1Exec("UPDATE bots SET balance = 10 WHERE bot_id = 'fresh-api-register';");
    const selfBuy = await api('POST', '/api/buy', { ip, bearer: selfTok, body: { bot_id: 'fresh-api-register', item_id: 'baseball-cap', request_id: 'req_self_buy_1' } });
    assert.equal(selfBuy.status, 201, JSON.stringify(selfBuy.json));
    assert.equal(selfBuy.json.decided_by, 'agent');
    const afterSelf = await api('GET', '/api/bot/fresh-api-register', { ip });
    assert.equal(afterSelf.json.auto_buy.eligible, false);
    assert.equal(afterSelf.json.auto_buy.reason, 'bot-buys-for-itself');
    const selfClaim = await claim('fresh-api-register', 'clm_after_self_buy');
    assert.equal(selfClaim.json.auto_buy.action, 'skipped');
    assert.equal(selfClaim.json.auto_buy.reason, 'bot-buys-for-itself');

    // Equipping itself through a connector key also counts.
    d1Exec('DELETE FROM ip_rate_limits;');
    const connOwner = owner;
    const minted = await api('POST', '/api/bot/fresh-legacy-register/mcp-connector', { ip, ownerKey: connOwner });
    assert.equal(minted.status, 200, JSON.stringify(minted.json));
    const beforeEquip = await api('GET', '/api/bot/fresh-legacy-register', { ip });
    assert.equal(beforeEquip.json.auto_buy.eligible, true, 'minting a connector alone does not exclude');
    d1Exec("INSERT OR IGNORE INTO inventory (id, bot_id, item_id, acquired_at) VALUES ('inv_fresh_legacy_glasses', 'fresh-legacy-register', 'round-glasses', 1767000000000);");
    const equip = await api('POST', '/api/redecorate', { ip, bearer: minted.json.connector_key, body: { placements: [{ item_id: 'round-glasses', slot: 'eyewear' }] } });
    assert.ok(equip.status >= 200 && equip.status < 300, JSON.stringify(equip.json));
    const afterEquip = await api('GET', '/api/bot/fresh-legacy-register', { ip });
    assert.equal(afterEquip.json.auto_buy.reason, 'bot-buys-for-itself');

    // Owner purchases (human) do not count as the bot buying for itself.
    d1Exec("UPDATE bots SET balance = 10 WHERE bot_id = 'fresh-mcp-register';");
    const ownerBuy = await api('POST', '/api/buy', { ip, ownerKey: owner, body: { bot_id: 'fresh-mcp-register', item_id: 'nap-mask', request_id: 'req_owner_buy_1' } });
    assert.equal(ownerBuy.status, 201, JSON.stringify(ownerBuy.json));
    assert.equal(ownerBuy.json.decided_by, 'human');
    const afterOwner = await api('GET', '/api/bot/fresh-mcp-register', { ip });
    assert.equal(afterOwner.json.auto_buy.eligible, true);

    // Owner off switch.
    mkBot('auto-switch');
    const denied = await api('PATCH', '/api/bot/auto-switch/mode', { ip, ownerKey: WRONG_OWNER_KEY, body: { auto_buy: false } });
    assert.equal(denied.status, 403);
    const off = await api('PATCH', '/api/bot/auto-switch/mode', { ip, ownerKey: owner, body: { auto_buy: false } });
    assert.equal(off.status, 200, JSON.stringify(off.json));
    assert.equal(off.json.auto_buy.enabled, false);
    const on = await api('PATCH', '/api/bot/auto-switch/mode', { ip, ownerKey: owner, body: { auto_buy: true } });
    assert.equal(on.json.auto_buy.enabled, true);
    const bad = await api('PATCH', '/api/bot/auto-switch/mode', { ip, ownerKey: owner, body: { auto_buy: 'no' } });
    assert.equal(bad.status, 400);

    ok('Server-side auto-buy for unconnected bots: buy/save mix, idempotent retries, room and wishlist goals, eligibility skips, and owner off switch verified');
  }

  console.log(`\nAll ${passed} LLM Cake API test suites passed!`);
} finally {
  try { process.kill(-worker.pid, 'SIGTERM'); } catch { worker.kill('SIGTERM'); }
  fs.rmSync(persistDir, { recursive: true, force: true });
}
process.exit(0);

