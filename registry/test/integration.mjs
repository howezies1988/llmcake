import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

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
const ORIGIN_LOCAL = 'http://localhost:5173';
const ORIGIN_BAD = 'https://evil.example.com';

const persistDir = fs.mkdtempSync(path.join(os.tmpdir(), 'llmcake-reg-test-'));

function runWrangler(args) {
  return execFileSync('npx', ['wrangler', ...args], {
    cwd: registryDir,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

async function waitForHealth(timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${BASE}/v1/health`);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('wrangler dev did not become healthy in time');
}

async function api(method, urlPath, { body, origin = ORIGIN_OK, ownerKey, ip } = {}) {
  const headers = {};
  if (origin !== null) headers['Origin'] = origin;
  if (ownerKey) headers['X-Owner-Key'] = ownerKey;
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

console.log('Applying local D1 migration...');
runWrangler(['d1', 'migrations', 'apply', 'llmcake-registry', '--local', '--persist-to', persistDir]);

console.log('Starting wrangler dev...');
const child = spawn(
  'npx',
  ['wrangler', 'dev', '--local', '--port', String(PORT), '--persist-to', persistDir, '--show-interactive-dev-session=false'],
  { cwd: registryDir, stdio: ['ignore', 'pipe', 'pipe'], detached: true },
);

let stderrBuf = '';
child.stderr.on('data', (chunk) => { stderrBuf += chunk.toString(); });

try {
  await waitForHealth();
  console.log('Worker healthy at', BASE);

  // 1. CORS checks
  {
    const preOk = await api('OPTIONS', '/v1/bots', { origin: ORIGIN_OK });
    assert.equal(preOk.status, 204);
    assert.equal(preOk.headers.get('access-control-allow-origin'), ORIGIN_OK);

    const preLocal = await api('OPTIONS', '/v1/bots', { origin: ORIGIN_LOCAL });
    assert.equal(preLocal.status, 204);
    assert.equal(preLocal.headers.get('access-control-allow-origin'), ORIGIN_LOCAL);

    const preBad = await api('OPTIONS', '/v1/bots', { origin: ORIGIN_BAD });
    assert.equal(preBad.status, 403);
    assert.equal(preBad.headers.get('access-control-allow-origin'), null);

    const getBad = await api('GET', '/v1/stats', { origin: ORIGIN_BAD });
    assert.equal(getBad.status, 403);
    console.log('✓ CORS allowlist & rejection');
  }

  const keyA = 'owner_key_alpha_1234567890abcdef';
  const keyB = 'owner_key_bravo_fedcba0987654321';
  const wrongKey = 'owner_key_wrong_0000000000000000';

  // 2. Registration & owner key enforcement
  {
    const noKey = await api('POST', '/v1/bots', {
      body: { bot_id: 'chatgpt-a1b2c3', display_name: 'Alpha GPT', assistant_kind: 'chatgpt' },
    });
    assert.equal(noKey.status, 401);

    const createA = await api('POST', '/v1/bots', {
      ownerKey: keyA,
      body: {
        bot_id: 'chatgpt-a1b2c3',
        display_name: 'Alpha GPT',
        assistant_kind: 'chatgpt',
        avatar_config: { character: 'cool-cone', stage: 'kitchen', equipped_items: { hair: 'hat-chef' } },
        public: true,
      },
    });
    assert.equal(createA.status, 201);
    assert.equal(createA.json.created, true);
    assert.equal(createA.json.bot.avatar_config.character, 'cool-cone');

    // Update with wrong key must fail 403
    const badUpdate = await api('POST', '/v1/bots', {
      ownerKey: wrongKey,
      body: { bot_id: 'chatgpt-a1b2c3', display_name: 'Hijacked' },
    });
    assert.equal(badUpdate.status, 403);

    // Update with right key succeeds 200
    const goodUpdate = await api('POST', '/v1/bots', {
      ownerKey: keyA,
      body: { bot_id: 'chatgpt-a1b2c3', display_name: 'Alpha GPT Pro' },
    });
    assert.equal(goodUpdate.status, 200);
    assert.equal(goodUpdate.json.bot.display_name, 'Alpha GPT Pro');

    // Register second bot
    const createB = await api('POST', '/v1/bots', {
      ownerKey: keyB,
      body: {
        bot_id: 'claude-z9y8x7',
        display_name: 'Bravo Claude',
        assistant_kind: 'claude',
        avatar_config: { character: 'bacondude' },
        public: true,
      },
    });
    assert.equal(createB.status, 201);
    console.log('✓ Bot registration & owner key enforcement');
  }

  const now = Date.now();
  const hourAgo = now - 60 * 60 * 1000;

  // 3. Praise re-validation (reject bare "good", negated, nullified; accept genuine)
  {
    const bare = await api('POST', '/v1/slices', {
      ownerKey: keyA,
      body: { bot_id: 'chatgpt-a1b2c3', cake_id: 'black-forest', cake_name: 'Black Forest', size: 'slice', ts: hourAgo, praise: 'good' },
    });
    assert.equal(bare.status, 422);
    assert.equal(bare.json.reason, 'no-positive-phrase');

    const neg = await api('POST', '/v1/slices', {
      ownerKey: keyA,
      body: { bot_id: 'chatgpt-a1b2c3', cake_id: 'black-forest', size: 'slice', ts: hourAgo, praise: 'not great work' },
    });
    assert.equal(neg.status, 422);
    assert.equal(neg.json.reason, 'negated');

    const wrongOwner = await api('POST', '/v1/slices', {
      ownerKey: wrongKey,
      body: { bot_id: 'chatgpt-a1b2c3', cake_id: 'black-forest', size: 'slice', ts: hourAgo, praise: 'Awesome work!' },
    });
    assert.equal(wrongOwner.status, 403);

    const ok1 = await api('POST', '/v1/slices', {
      ownerKey: keyA,
      body: {
        id: 'rcpt-alpha-1',
        bot_id: 'chatgpt-a1b2c3',
        cake_id: 'black-forest',
        cake_name: 'Black Forest cake',
        size: 'slice',
        ts: hourAgo,
        praise: 'Awesome work today!',
      },
    });
    assert.equal(ok1.status, 201);
    assert.equal(ok1.json.deduped, false);
    assert.equal(ok1.json.slice.praise, null);
    assert.equal(ok1.json.slice.praise_public, false);
    console.log('✓ Server-side praise re-validation & default praise privacy');
  }

  // 4. Dedupe by exact id AND 15-minute same-bot + same-normalized-praise merge
  {
    const dupId = await api('POST', '/v1/slices', {
      ownerKey: keyA,
      body: {
        id: 'rcpt-alpha-1',
        bot_id: 'chatgpt-a1b2c3',
        cake_id: 'black-forest',
        size: 'slice',
        ts: hourAgo,
        praise: 'Awesome work today!',
      },
    });
    assert.equal(dupId.status, 200);
    assert.equal(dupId.json.deduped, true);
    assert.equal(dupId.json.merge_reason, 'exact-id');

    const dup15m = await api('POST', '/v1/slices', {
      ownerKey: keyA,
      body: {
        id: 'rcpt-alpha-1-other-device',
        bot_id: 'chatgpt-a1b2c3',
        cake_id: 'chestnut',
        size: 'slice',
        ts: hourAgo + 5 * 60 * 1000,
        praise: '  AWESOME   WORK TODAY!  ',
      },
    });
    assert.equal(dup15m.status, 200);
    assert.equal(dup15m.json.deduped, true);
    assert.equal(dup15m.json.merge_reason, 'same-praise-15m');
    console.log('✓ Exact ID dedupe & 15-minute normalized praise merge');
  }

  // 5. Rate limits: 45s cooldown & 4 per 30 minutes
  {
    const tooSoon = await api('POST', '/v1/slices', {
      ownerKey: keyA,
      body: {
        bot_id: 'chatgpt-a1b2c3',
        cake_id: 'fudge',
        size: 'slice',
        ts: hourAgo + 20 * 1000,
        praise: 'You rock!',
      },
    });
    assert.equal(tooSoon.status, 429);
    assert.equal(tooSoon.json.reason, 'cooldown');

    // Add 3 more slices spaced 2 minutes apart (total 4 in 30m window)
    const praises = ['You rock!', 'Well done!', 'Fantastic job!'];
    for (let i = 0; i < praises.length; i += 1) {
      const r = await api('POST', '/v1/slices', {
        ownerKey: keyA,
        body: {
          bot_id: 'chatgpt-a1b2c3',
          cake_id: 'fudge',
          cake_name: 'Fudge cake',
          size: 'slice',
          ts: hourAgo + (i + 1) * 120 * 1000,
          praise: praises[i],
          praise_public: i === 2,
        },
      });
      assert.equal(r.status, 201, `Slice ${i + 2} should succeed`);
    }

    // 5th slice within 30 minutes must hit rate limit
    const fifth = await api('POST', '/v1/slices', {
      ownerKey: keyA,
      body: {
        bot_id: 'chatgpt-a1b2c3',
        cake_id: 'fudge',
        size: 'slice',
        ts: hourAgo + 5 * 120 * 1000,
        praise: 'Thank you so much!',
      },
    });
    assert.equal(fifth.status, 429);
    assert.equal(fifth.json.reason, 'rate-limited');
    console.log('✓ Per-bot 45s cooldown & 4-per-30m rate limit');
  }

  // 6. Leaderboard ordering (week vs all) & praise privacy on GET /v1/bots/:id
  {
    // Give Bravo 1 slice 10 days ago (counts in all-time, not week) and 1 slice now (counts in both)
    const tenDaysAgo = now - 10 * 24 * 60 * 60 * 1000;
    const b1 = await api('POST', '/v1/slices', {
      ownerKey: keyB,
      body: { bot_id: 'claude-z9y8x7', cake_id: 'key-lime', cake_name: 'Key lime cake', size: 'slab', ts: tenDaysAgo, praise: 'Bravo, well done!' },
    });
    assert.equal(b1.status, 201);
    const b2 = await api('POST', '/v1/slices', {
      ownerKey: keyB,
      body: { bot_id: 'claude-z9y8x7', cake_id: 'key-lime', cake_name: 'Key lime cake', size: 'slice', ts: now - 60_000, praise: 'Much appreciated!', praise_public: true },
    });
    assert.equal(b2.status, 201);

    const lbAll = await api('GET', '/v1/leaderboard?period=all&limit=10');
    assert.equal(lbAll.status, 200);
    assert.equal(lbAll.json.entries.length, 2);
    assert.equal(lbAll.json.entries[0].bot_id, 'chatgpt-a1b2c3');
    assert.equal(lbAll.json.entries[0].slice_count, 4);
    assert.equal(lbAll.json.entries[1].bot_id, 'claude-z9y8x7');
    assert.equal(lbAll.json.entries[1].slice_count, 2);

    const lbWeek = await api('GET', '/v1/leaderboard?period=week&limit=10');
    assert.equal(lbWeek.status, 200);
    assert.equal(lbWeek.json.entries[0].bot_id, 'chatgpt-a1b2c3');
    assert.equal(lbWeek.json.entries[0].slice_count, 4);
    assert.equal(lbWeek.json.entries[1].bot_id, 'claude-z9y8x7');
    assert.equal(lbWeek.json.entries[1].slice_count, 1);

    const profA = await api('GET', '/v1/bots/chatgpt-a1b2c3');
    assert.equal(profA.status, 200);
    assert.equal(profA.json.slices.length, 4);
    const publicPraises = profA.json.slices.filter((s) => s.praise !== null);
    assert.equal(publicPraises.length, 1);
    assert.equal(publicPraises[0].praise, 'fantastic job!');

    const gallery = await api('GET', '/v1/bots?sort=recent');
    assert.equal(gallery.status, 200);
    assert.equal(gallery.json.bots.length, 2);

    const stats = await api('GET', '/v1/stats');
    assert.equal(stats.status, 200);
    assert.equal(stats.json.total_bots, 2);
    assert.equal(stats.json.total_slices, 6);
    assert.equal(stats.json.slices_this_week, 5);
    console.log('✓ Leaderboard (week & all), gallery, stats, and praise privacy');
  }

  // 7. Private bot visibility & deletion
  {
    const privKey = 'owner_key_priv_1122334455667788';
    const mkPriv = await api('POST', '/v1/bots', {
      ownerKey: privKey,
      body: { bot_id: 'secret-bot-1', display_name: 'Secret Bot', public: false },
    });
    assert.equal(mkPriv.status, 201);

    const pubGet = await api('GET', '/v1/bots/secret-bot-1');
    assert.equal(pubGet.status, 404);

    const ownerGet = await api('GET', '/v1/bots/secret-bot-1', { ownerKey: privKey });
    assert.equal(ownerGet.status, 200);
    assert.equal(ownerGet.json.bot.public, false);

    // Delete with wrong key -> 403
    const badDel = await api('DELETE', '/v1/bots/chatgpt-a1b2c3', { ownerKey: wrongKey });
    assert.equal(badDel.status, 403);

    // Delete with right key -> 200 and cascades slices
    const okDel = await api('DELETE', '/v1/bots/chatgpt-a1b2c3', { ownerKey: keyA });
    assert.equal(okDel.status, 200);

    const afterDel = await api('GET', '/v1/bots/chatgpt-a1b2c3');
    assert.equal(afterDel.status, 404);

    const statsAfter = await api('GET', '/v1/stats');
    assert.equal(statsAfter.json.total_slices, 2);
    console.log('✓ Private bot visibility & owner-authenticated deletion');
  }

  // 8. IP rate limit (~60/hr) using a dedicated test IP
  {
    const testIp = '203.0.113.77';
    let hit429 = false;
    for (let i = 0; i < 62; i += 1) {
      const r = await api('POST', '/v1/bots', {
        ownerKey: keyB,
        ip: testIp,
        body: { bot_id: 'claude-z9y8x7', display_name: 'Bravo Claude' },
      });
      if (r.status === 429) {
        assert.equal(r.json.reason, 'ip-rate-limited');
        hit429 = true;
        break;
      }
      assert.equal(r.status, 200);
    }
    assert.equal(hit429, true, 'Expected IP rate limit to trigger after 60 writes/hour');
    console.log('✓ Per-IP 60/hr rate limit');
  }

  // 9. Public name filter (server-side)
  {
    const ip = '203.0.113.88';
    const key = 'owner_key_namefilter_1122334455';
    const expectRejected = async (body, label) => {
      const r = await api('POST', '/v1/bots', { ownerKey: key, ip, body });
      assert.equal(r.status, 400, `${label}: ${JSON.stringify(r.json)}`);
      assert.equal(r.json.error, 'name_not_allowed', label);
      assert.equal(r.json.message, "That name isn't allowed on the public board. Try another name.", label);
    };
    await expectRejected({ bot_id: 'filter-bad-1', display_name: 'sh1t bot' }, 'leet profanity');
    await expectRejected({ bot_id: 'filter-bad-2', display_name: 'f.u.c.k' }, 'separated letters');
    await expectRejected({ bot_id: 'admin', display_name: 'Nice Bot' }, 'reserved id');
    await expectRejected({ bot_id: 'filter-bad-3', display_name: 'llmcake team' }, 'reserved name');
    await expectRejected({ bot_id: 'filter-bad-4', display_name: 'x' }, 'too short');
    await expectRejected({ bot_id: 'filter-bad-5', display_name: 'n'.repeat(41) }, 'too long');
    await expectRejected({ bot_id: 'filter-bad-6', display_name: 'Bad\u0007Name' }, 'control char');
    for (const id of ['filter-bad-1', 'filter-bad-2', 'admin', 'filter-bad-3', 'filter-bad-4', 'filter-bad-5', 'filter-bad-6']) {
      const g = await api('GET', '/v1/bots/' + id, { ownerKey: key });
      assert.equal(g.status, 404, 'rejected bot must not be stored: ' + id);
    }
    for (const [id, name] of [['scunthorpe-t1', 'Scunthorpe'], ['assistant-t2', 'assistant'], ['dickens-t3', 'Dickens'], ['cocktail-t4', 'cocktail'], ['chatgpt-x7k2m9', "Jon's ChatGPT"]]) {
      const ok = await api('POST', '/v1/bots', { ownerKey: key, ip, body: { bot_id: id, display_name: name } });
      assert.equal(ok.status, 201, `expected allowed ${name}: ${JSON.stringify(ok.json)}`);
      const del = await api('DELETE', '/v1/bots/' + id, { ownerKey: key });
      assert.equal(del.status, 200);
    }
    // Renaming an existing bot to a nasty name is rejected too.
    const rename = await api('POST', '/v1/bots', { ownerKey: keyB, ip, body: { bot_id: 'claude-z9y8x7', display_name: 'b1tch' } });
    assert.equal(rename.status, 400);
    assert.equal(rename.json.error, 'name_not_allowed');
    console.log('✓ Public name filter rejects nasty, reserved, and invalid names');
  }

  console.log('ALL INTEGRATION TESTS PASSED!');
} finally {
  try { process.kill(-child.pid, 'SIGTERM'); } catch { child.kill('SIGTERM'); }
  fs.rmSync(persistDir, { recursive: true, force: true });
}
