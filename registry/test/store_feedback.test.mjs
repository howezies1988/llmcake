import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sanitizeSize, sanitizeAvatarConfig } from '../src/validation.js';

const here = path.dirname(fileURLToPath(import.meta.url));

test('public sizes keep wedge like the local ledger', () => {
  for (const size of ['sliver', 'slice', 'wedge', 'slab']) {
    assert.equal(sanitizeSize(size), size);
  }
  assert.equal(sanitizeSize(' Wedge '), 'wedge');
  assert.equal(sanitizeSize('huge'), 'slice');
  assert.equal(sanitizeSize(undefined), 'slice');
});

test('public avatar config keeps local profile colors and seed', () => {
  const saved = JSON.parse(sanitizeAvatarConfig({
    style: 'voxel-art',
    character: 'polybot',
    stage: 'none',
    seed: 'DEA47F33',
    profile_config: { skin: '#f1c27d', hair: '#3b2414', bg: '#F4E1C1', extra: 'drop' },
    equipped_items: { eyewear: 'round-glasses' },
  }));
  assert.deepEqual(saved.profile_config, { skin: '#f1c27d', hair: '#3b2414', bg: '#f4e1c1' });
  assert.equal(saved.seed, 'dea47f33');
  assert.equal(saved.character, 'polybot');
});

test('public avatar config drops colors outside the local palette', () => {
  const saved = JSON.parse(sanitizeAvatarConfig({
    character: 'polybot',
    seed: 'not-hex!',
    profile_config: { bg: '#123456', skin: 'red' },
  }));
  assert.equal(saved.profile_config, undefined);
  assert.equal(saved.seed, undefined);
});

test('prop descriptions no longer repeat the name plus held in hand', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(here, '../../data/gear/manifest.json'), 'utf8'));
  const filler = manifest.items.filter((it) => /held in hand\.?$/i.test(it.blurb || ''));
  assert.equal(filler.length, 0);
  const seed = fs.readFileSync(path.join(here, '../migrations/0003_seed_catalog_and_config.sql'), 'utf8');
  assert.equal(seed.includes('held in hand'), false);
  const update = fs.readFileSync(path.join(here, '../migrations/0009_catalog_prop_descriptions.sql'), 'utf8');
  assert.equal((update.match(/^UPDATE catalog SET description/gm) || []).length, 115);
});
