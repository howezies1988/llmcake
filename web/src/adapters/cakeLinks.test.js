import { test } from 'node:test'
import assert from 'node:assert/strict'
import { decodeCakeLinkPayload, encodeCakeLinkPayload, parseHashRoute } from './cakeLinks.js'

function encodeRaw(obj) {
  const json = JSON.stringify(obj)
  return Buffer.from(json, 'utf8').toString('base64url')
}

test('legacy cake links without optional fields still decode', () => {
  const decoded = decodeCakeLinkPayload(encodeRaw({
    bot_id: 'helper-bot',
    bot_name: 'Helper',
    praise: 'thanks',
  }))
  assert.equal(decoded.ok, true)
  assert.equal(decoded.payload.v, 1)
  assert.equal(decoded.payload.bot_id, 'helper-bot')
  assert.equal(decoded.payload.praise, 'thanks')
  assert.equal(decoded.payload.ts, 0)
})

test('cake links ignore extra optional fields and keep the v1 payload', () => {
  const decoded = decodeCakeLinkPayload(encodeRaw({
    v: 1,
    bot_id: 'helper-bot',
    bot_name: 'Helper',
    praise: 'nice work',
    ts: 42,
    mode: 'human_override',
    decidedBy: 'human',
  }))
  assert.equal(decoded.ok, true)
  assert.deepEqual(decoded.payload, {
    v: 1,
    bot_id: 'helper-bot',
    bot_name: 'Helper',
    praise: 'nice work',
    ts: 42,
  })
})

test('3D room hashes keep the bot, fixture, and camera view', () => {
  assert.deepEqual(parseHashRoute('#/room'), { route: 'room', paramD: '', fixture: false, view: '' })
  assert.deepEqual(parseHashRoute('#/room?bot=chatgpt-3kgc1j&view=close'), {
    route: 'room',
    paramD: 'chatgpt-3kgc1j',
    fixture: false,
    view: 'close',
  })
  assert.equal(parseHashRoute('#/room?fixture=1').fixture, true)
  assert.equal(parseHashRoute('#/room/chatgpt-3kgc1j').paramD, 'chatgpt-3kgc1j')
})

test('encodeCakeLinkPayload still emits only the v1 claim fields', () => {
  const encoded = encodeCakeLinkPayload({
    bot_id: 'helper-bot',
    bot_name: 'Helper',
    praise: 'thanks',
    ts: 9,
  })
  const decoded = decodeCakeLinkPayload(encoded)
  assert.equal(decoded.ok, true)
  assert.equal(decoded.payload.v, 1)
  assert.equal(decoded.payload.ts, 9)
})

import { buildSetupPrompt } from './setupPrompt.js'
import { parseBotActionLink } from '../domain/botActionLink.js'

test('universal setup prompt names the selected bot and covers direct and browsing bots', () => {
  const prompt = buildSetupPrompt({ bot_id: 'chatgpt-3kwuyb', bot_name: "Flobert's ChatGPT" })
  assert.match(prompt, /Your bot_id is chatgpt-3kwuyb and your bot name is Flobert's ChatGPT/)
  assert.ok(!prompt.includes('<BOT_ID>'))
  assert.ok(!prompt.includes('<BOT_NAME>'))
  assert.match(prompt, /Register yourself once/)
  assert.match(prompt, /keep the bot_token/)
  assert.ok(prompt.includes("open https://api.llmcake.workers.dev/leaderboard and follow your own bot's link"))
  assert.ok(prompt.includes('https://api.llmcake.workers.dev/bot/chatgpt-3kwuyb'))
  assert.ok(prompt.includes('https://api.llmcake.workers.dev/bakery'))
  assert.ok(prompt.includes("If your avatar isn't set yet, choose one first: pick an avatar id from https://api.llmcake.workers.dev/avatars"))
  assert.ok(prompt.includes('https://fremen-labs.github.io/llmcake/app/#/claim?d='))
  assert.ok(prompt.includes('🍰 <a cake line> [🍰 Claim the cake slice](https://fremen-labs.github.io/llmcake/app/#/claim?d=<payload>)'))
  assert.ok(!prompt.includes('Tap to serve it:'))
  assert.ok(!prompt.includes('[🍰 Serve the cake]'))
  assert.ok(prompt.includes('https://fremen-labs.github.io/llmcake/app/#/act?d='))
  assert.match(prompt, /claim item/)
  assert.match(prompt, /never guessed ones/)
  assert.match(prompt, /until your bot page shows it/)
  assert.ok(prompt.includes("After any action, check that your bot page shows exactly what you chose. If it differs, tell me and don't continue."))
  assert.equal(prompt.split("Add a cake link ONLY when my latest message itself praises, thanks, or celebrates you.").length, 2)
  assert.ok(prompt.includes("Never add one to replies about checking stats, buying, avatars, or when you couldn't complete something."))
  assert.ok(!prompt.includes('Only add a cake link for genuine praise'))

  const generic = buildSetupPrompt(null)
  assert.ok(generic.includes('<your-lowercase-slug>'))
  assert.ok(generic.includes('<Your Name>'))

  const quoted = buildSetupPrompt({ bot_id: 'cool-bot', bot_name: 'The "Cool" Bot' })
  assert.ok(quoted.includes('"bot_name":' + JSON.stringify('The "Cool" Bot')));
});

test('links built from the universal setup prompt decode to valid claim and action payloads', () => {
  const prompt = buildSetupPrompt({ bot_id: 'chatgpt-3kwuyb', bot_name: "Flobert's ChatGPT" })
  const filled = prompt
    .split('<my exact praise words>').join("You're the best")
    .split('<avatar_id>').join('cool-cone')
    .split('<unique id>').join('act-1')
    .split('<item_id>').join('baseball-cap')
    .split('<unix_ms>').join('1798683319839');
  const objects = filled.match(/\{"v":1.*?\}/g) || [];
  assert.equal(objects.length, 4);
  const parsed = objects.map((o) => JSON.parse(o));
  const claim = decodeCakeLinkPayload(Buffer.from(JSON.stringify(parsed[0])).toString('base64url'));
  assert.equal(claim.ok, true);
  assert.equal(claim.payload.praise, "You're the best");
  assert.equal(claim.payload.bot_id, 'chatgpt-3kwuyb');
  assert.deepEqual(parsed.slice(1).map((p) => p.action), ['choose_avatar', 'buy', 'redecorate']);
  for (const p of parsed.slice(1)) {
    const link = 'https://fremen-labs.github.io/llmcake/app/#/act?d=' + Buffer.from(JSON.stringify(p)).toString('base64url');
    const res = parseBotActionLink(link);
    assert.equal(res.ok, true, res.reason);
  }
});
