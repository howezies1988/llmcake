// End-to-end checks for bimblebot store feedback: wedge sizes, legacy /v1/slices
// ledger rows, avatar profile colors, and the catalog description migration.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const registryDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const persistDir = fs.mkdtempSync(path.join(os.tmpdir(), 'llmcake-feedback-'));
const wrangler = (args) => execFileSync('npx', ['wrangler', ...args], { cwd: registryDir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const d1 = (args) => wrangler(['d1', 'execute', 'llmcake-registry', '--local', '--persist-to', persistDir, ...args]);
const rows = (sql) => JSON.parse(d1(['--command', sql, '--json']))[0].results;

wrangler(['d1', 'migrations', 'apply', 'llmcake-registry', '--local', '--persist-to', persistDir]);

// Simulate a deployed catalog that still has filler descriptions, plus one hand-edited row.
d1(['--command', "UPDATE catalog SET description = name || ' held in hand.' WHERE item_id IN ('apple', 'banana', 'scroll')"]);
d1(['--command', "UPDATE catalog SET description = 'Custom apple copy' WHERE item_id = 'apple'"]);
d1(['--file', path.join(registryDir, 'migrations', '0009_catalog_prop_descriptions.sql')]);
const desc = Object.fromEntries(rows("SELECT item_id, description FROM catalog WHERE item_id IN ('apple', 'banana', 'scroll')").map((r) => [r.item_id, r.description]));
assert.equal(desc.apple, 'Custom apple copy');
assert.equal(desc.banana, 'A ripe banana for a quick potassium boost before standup.');
assert.equal(desc.scroll, 'An ancient scroll holding secret bakery recipes.');
assert.equal(rows("SELECT COUNT(*) AS n FROM catalog WHERE description LIKE '% held in hand.'")[0].n, 0);
console.log('✓ Migration 0009 rewrites filler descriptions and keeps hand-edited copy');

const port = await new Promise((resolve, reject) => {
  const srv = net.createServer();
  srv.on('error', reject);
  srv.listen(0, '127.0.0.1', () => { const p = srv.address().port; srv.close(() => resolve(p)); });
});
const base = 'http://127.0.0.1:' + port;
const worker = spawn('npx', ['wrangler', 'dev', '--local', '--port', String(port), '--persist-to', persistDir, '--show-interactive-dev-session=false'], { cwd: registryDir, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
try {
  const deadline = Date.now() + 30000;
  for (;;) {
    try { if ((await fetch(base + '/v1/health')).ok) break; } catch {}
    if (Date.now() > deadline) throw new Error('wrangler dev did not start');
    await new Promise((r) => setTimeout(r, 250));
  }
  const ownerKey = 'owner_key_feedback_1234567890abcdef';
  const post = async (p, body, headers = {}) => {
    const res = await fetch(base + p, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://fremen-labs.github.io', ...headers }, body: JSON.stringify(body) });
    return { status: res.status, json: await res.json().catch(() => null) };
  };
  const reg = await post('/v1/bots', { bot_id: 'feedback-bot', display_name: 'Feedback Bot' }, { 'X-Owner-Key': ownerKey });
  assert.ok(reg.status === 201 || reg.status === 200, 'register ' + reg.status);

  const wedge = await post('/v1/slices', { id: 'fb-1', bot_id: 'feedback-bot', cake_id: 'german-chocolate-cake', cake_name: 'German Chocolate Cake', size: 'wedge', ts: Date.now() - 3600_000, praise: 'Awesome work today!' }, { 'X-Owner-Key': ownerKey });
  assert.equal(wedge.status, 201, JSON.stringify(wedge.json));
  assert.equal(wedge.json.slice.size, 'wedge');
  const profile = await (await fetch(base + '/v1/bots/feedback-bot', { headers: { Origin: 'https://fremen-labs.github.io' } })).json();
  assert.equal(profile.slices[0].size, 'wedge');
  console.log('✓ POST /v1/slices keeps a wedge as a wedge');

  const ledger = rows("SELECT event_type, decided_by, metadata_json FROM ledger WHERE bot_id = 'feedback-bot' AND event_type = 'claim'");
  assert.equal(ledger.length, 1);
  assert.equal(JSON.parse(ledger[0].metadata_json).size, 'wedge');
  const dup = await post('/v1/slices', { id: 'fb-1', bot_id: 'feedback-bot', cake_id: 'german-chocolate-cake', size: 'wedge', ts: Date.now() - 3600_000, praise: 'Awesome work today!' }, { 'X-Owner-Key': ownerKey });
  assert.equal(dup.json.deduped, true);
  assert.equal(rows("SELECT COUNT(*) AS n FROM ledger WHERE bot_id = 'feedback-bot' AND event_type = 'claim'")[0].n, 1);
  console.log('✓ POST /v1/slices writes one ledger claim entry, and deduped retries add none');

  const avatar = await post('/v1/bots', { bot_id: 'feedback-bot', avatar_config: { style: 'voxel-art', character: 'polybot', stage: 'none', profile_config: { skin: '#f1c27d', hair: '#3b2414', bg: '#f4e1c1' } } }, { 'X-Owner-Key': ownerKey });
  assert.ok(avatar.status < 300, 'avatar ' + avatar.status + ' ' + JSON.stringify(avatar.json));
  const saved = JSON.parse(rows("SELECT avatar_config FROM bots WHERE bot_id = 'feedback-bot'")[0].avatar_config);
  assert.equal(saved.profile_config && saved.profile_config.bg, '#f4e1c1');
  const merged = await post('/v1/bots', { bot_id: 'feedback-bot', avatar_patch: true, avatar_config: { stage: 'kitchen' } }, { 'X-Owner-Key': ownerKey });
  assert.ok(merged.status < 300, 'merge ' + merged.status);
  const after = JSON.parse(rows("SELECT avatar_config FROM bots WHERE bot_id = 'feedback-bot'")[0].avatar_config);
  assert.equal(after.profile_config && after.profile_config.bg, '#f4e1c1', 'patch keeps background');
  console.log('✓ Public avatar keeps the local profile background color');
} finally {
  try { process.kill(-worker.pid, 'SIGTERM'); } catch { worker.kill('SIGTERM'); }
  fs.rmSync(persistDir, { recursive: true, force: true });
}
