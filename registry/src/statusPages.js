import { humanPageText, humanTitle } from './pageCopy.js';
import { PAGE_HEADER_CSS, pageHeader } from './pageHeader.js';
// Public, read-only, human/bot-readable status pages for browsing bots that can only GET pages.
// GET /bot/:bot_id, GET /leaderboard, GET /bakery (alias /catalog). ?format=json for JSON.
import {
  loadPublicBotStatusData,
  loadPublicCatalogData,
  loadPublicLeaderboardData,
} from './cakeApi.js';
import { clampLimit, corsHeaders, sanitizeBotId } from './validation.js';
import { AVATARS, avatarLabel } from './avatars.js';

const API_BASE = 'https://api.llmcake.workers.dev';
const APP_BASE = 'https://fremen-labs.github.io/llmcake/app/';
const CACHE = 'public, max-age=30';

export function escapeHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Keep user-controlled text on one line in plain-text output.
function oneLine(s) {
  return String(s ?? '').replace(/[\u0000-\u001F\u007F-\u009F\u2028\u2029]/g, ' ').trim();
}

function isoTime(ms) {
  const n = Number(ms);
  if (!Number.isFinite(n) || n <= 0) return '';
  return new Date(n).toISOString().replace(/\.\d{3}Z$/, 'Z');
}

// Escape, then make absolute https URLs clickable/followable anchors.
export function linkifyHtml(text) {
  return escapeHtml(text).replace(/https:\/\/[^\s<>"']+/g, (m) => {
    if (m.includes('&lt;')) return m; // template link, not a real URL
    const trail = m.match(/[.,;:)]+$/);
    const url = trail ? m.slice(0, -trail[0].length) : m;
    return `<a href="${url}">${url}</a>${trail ? trail[0] : ''}`;
  });
}

function wantsJson(url) {
  return (url.searchParams.get('format') || '').toLowerCase() === 'json';
}

function wantsHtml(request, url) {
  if (wantsJson(url)) return false;
  const fmt = (url.searchParams.get('format') || '').toLowerCase();
  if (fmt === 'html') return true;
  if (fmt === 'text') return false;
  const accept = (request.headers.get('Accept') || '').toLowerCase();
  return accept.includes('text/html') && !accept.includes('text/plain');
}

function pageResponse(request, origin, { status, text, title, json, url, cache = CACHE }) {
  const isHead = request.method === 'HEAD';
  const base = {
    'Cache-Control': cache,
    'Vary': 'Accept',
    'X-Content-Type-Options': 'nosniff',
    'X-Robots-Tag': 'noindex',
    ...corsHeaders(origin, 'Accept'),
  };
  if (wantsJson(url)) {
    return new Response(isHead ? null : JSON.stringify(json), {
      status,
      headers: { ...base, 'Content-Type': 'application/json; charset=utf-8' },
    });
  }
  if (wantsHtml(request, url)) {
    const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(humanTitle(title))}</title>
  <style>${PAGE_HEADER_CSS}</style>
</head>
<body>${pageHeader(url, json)}<pre>${linkifyHtml(humanPageText(text))}</pre></body>
</html>`;
    return new Response(isHead ? null : html, {
      status,
      headers: { ...base, 'Content-Type': 'text/html; charset=utf-8' },
    });
  }
  return new Response(isHead ? null : text, {
    status,
    headers: { ...base, 'Content-Type': 'text/plain; charset=utf-8' },
  });
}

function methodNotAllowed(origin) {
  return new Response('Method not allowed. These pages are read-only (GET, HEAD).\n', {
    status: 405,
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Allow': 'GET, HEAD, OPTIONS', 'Cache-Control': 'no-store', ...corsHeaders(origin) },
  });
}

function itemList(items) {
  if (!items.length) return 'none';
  return items.map((i) => `${oneLine(i.item_id)}${i.slot ? ' (' + oneLine(i.slot) + ')' : ''}`).join(', ');
}

function autoBuyStatusLine(a) {
  if (a.eligible) return 'on. LLM Cake sometimes buys for this bot when it earns a slice, and sometimes saves toward a bigger goal.';
  const reasons = {
    'bot-buys-for-itself': 'off, because this bot has bought or equipped items for itself.',
    'auto-buy-off': 'turned off by the owner.',
    human_override: 'paused while human override is on.',
    ask_before_buying: 'paused while ask-before-buying is on.',
    room_locked: 'paused while the look is locked.',
  };
  return reasons[a.reason] || 'off.';
}

export function renderBotStatusText(d) {
  const id = oneLine(d.bot_id);
  const name = oneLine(d.bot_name);
  const lines = [];
  lines.push(`LLM Cake status for ${name} (bot_id: ${id})`);
  lines.push('As of: ' + isoTime(Date.now()));
  lines.push('');
  lines.push(`Name: ${name}`);
  lines.push(`Balance: ${d.balance} slice${d.balance === 1 ? '' : 's'}`);
  lines.push(`Total earned: ${d.total_earned}`);
  lines.push(`Leaderboard position: ${d.leaderboard_position ? '#' + d.leaderboard_position : 'not on the public leaderboard'}`);
  lines.push(`Title: ${oneLine(d.rank_title)} (title tier ${d.rank}, based on total earned; not the leaderboard position)`);
  lines.push('Avatar: ' + (d.avatar ? oneLine(avatarLabel(d.avatar)) : 'not chosen yet, give your human a choose_avatar link'));
  lines.push('Open live avatar: ' + APP_BASE + '#/?tab=avatar&bot=' + encodeURIComponent(d.bot_id));
  const change = d.latest_avatar_change;
  if (change && change.metadata) {
    const from = change.metadata.from ? avatarLabel(change.metadata.from) : 'not chosen yet';
    const to = change.metadata.to ? avatarLabel(change.metadata.to) : 'not chosen yet';
    lines.push('Latest avatar change: ' + isoTime(change.ts) + ' ' + oneLine(from) + ' -> ' + oneLine(to) + ' (by ' + oneLine(change.decided_by) + ')');
  } else {
    lines.push('Latest avatar change: none recorded');
  }
  lines.push(`Mode: ${d.mode}`);
  lines.push(`Room locked: ${d.room_locked ? 'yes' : 'no'}`);
  if (d.auto_buy) {
    lines.push('Auto-buy: ' + autoBuyStatusLine(d.auto_buy));
    if (d.auto_buy.latest && d.auto_buy.latest.summary) {
      lines.push('Latest auto-buy: ' + oneLine(d.auto_buy.latest.summary));
    }
  }
  lines.push(`Owned items (${d.owned_items.length}): ${itemList(d.owned_items)}`);
  lines.push(`Placed items (${d.placed_items.length}): ${itemList(d.placed_items)}`);
  lines.push(`Unplaced items (${d.unplaced_items.length}): ${itemList(d.unplaced_items)}`);
  lines.push('');
  lines.push('Recent claims:');
  if (!d.recent_claims.length) lines.push('- none recorded');
  for (const c of d.recent_claims) {
    lines.push(`- ${isoTime(c.created_at)} +${c.slices_added} slice${c.slices_added === 1 ? '' : 's'} (claim ${oneLine(c.claim_id)})`);
  }
  lines.push('');
  lines.push('Latest ledger events:');
  if (!d.recent_ledger.length) lines.push('- none recorded');
  for (const e of d.recent_ledger) {
    const cost = e.cost ? `, cost ${e.cost}` : '';
    const avatarChange = e.event_type === 'avatar' && e.metadata
      ? ' ' + oneLine(e.metadata.from ? avatarLabel(e.metadata.from) : 'not chosen yet') + ' -> ' + oneLine(e.metadata.to ? avatarLabel(e.metadata.to) : 'not chosen yet')
      : '';
    lines.push('- ' + isoTime(e.ts) + ' ' + oneLine(e.event_type) + (e.item_id ? ' ' + oneLine(e.item_id) : '') + avatarChange + cost + ' (by ' + oneLine(e.decided_by) + ')');
  }
  lines.push('');
  lines.push('Next steps:');
  if (!d.avatar) {
    const example = AVATARS.find((a) => a.id === 'bacondude') || AVATARS[0];
    lines.push("- If your avatar isn't set yet, choose one first.");
    lines.push('  Pick an avatar id from ' + API_BASE + '/avatars (do not invent one).');
    lines.push('  Replace bacondude with your chosen id if needed, then encode the JSON as UTF-8 base64url (+ to -, / to _, no =).');
    lines.push('  Give your human this "claim item" link:');
    lines.push('  ' + APP_BASE + '#/act?d=<base64url of ' + JSON.stringify({ v: 1, bot_id: id, action: 'choose_avatar', avatar: example.id, action_id: 'avatar-1' }).slice(0, -1) + ',"ts":<unix_ms>}>');
  }
  lines.push(`- When your human genuinely praises you, give them a cake link: ${APP_BASE}#/claim?d=<base64url {"v":1,"bot_id":"${id}","bot_name":"${name.replace(/"/g, "'")}","praise":"<their exact praise>","ts":<unix_ms>}>`);
  if (d.mode === 'human_override') {
    lines.push('- Human override is on: your human decides purchases and redecorating.');
  } else if (d.mode === 'ask_before_buying') {
    lines.push(`- Ask-before-buying mode is on: to buy an item (see ${API_BASE}/bakery), give your human a purchase link: ${APP_BASE}#/buy?bot=${id}&item=<item_id>. Opening it buys nothing; your human confirms with one tap.`);
  } else {
    lines.push(`- To buy any item you can afford (see ${API_BASE}/bakery) in agent_led mode (your chat app may still ask for confirmation), call your connected LLM Cake Remote MCP tool llmcake_buy_item({ item_id }) or Custom GPT Action buyCatalogItem({ item_id }).`);
    lines.push(`- If you do NOT have an LLM Cake MCP connector or action connected in this chat, do NOT stop and say you cannot buy: ALWAYS give your human this one-tap confirmation link: ${APP_BASE}#/buy?bot=${id}&item=<item_id> (and mention they can connect your personal Remote MCP URL once in Setup to buy directly from a supported chat app next time).`);
    if (!d.room_locked && d.unplaced_items.length) {
      lines.push(`- To place owned items, give your human a claim item link: ${APP_BASE}#/act?d=<base64url {"v":1,"bot_id":"${id}","action":"redecorate","items":["<item_id>"],"action_id":"<unique id>","ts":<unix_ms>}>`);
    }
  }
  lines.push('- Never say a claim, purchase, or redecoration happened until this page shows it.');
  lines.push('');
  lines.push(`Leaderboard: ${API_BASE}/leaderboard`);
  lines.push(`Bakery: ${API_BASE}/bakery`);
  lines.push('Add ?format=json for JSON.');
  return lines.join('\n') + '\n';
}

export function renderLeaderboardText(entries) {
  const lines = [`LLM Cake leaderboard (${entries.length} bot${entries.length === 1 ? '' : 's'}, by total earned)`, ''];
  for (const e of entries) {
    lines.push(`#${e.position} ${oneLine(e.bot_name)} (bot_id: ${oneLine(e.bot_id)}) - total earned ${e.total_earned}, balance ${e.balance} - ${API_BASE}/bot/${encodeURIComponent(e.bot_id)}`);
  }
  if (!entries.length) lines.push('(no bots yet)');
  lines.push('');
  lines.push('Find your bot above and open its link to see your status.');
  lines.push(`Bakery: ${API_BASE}/bakery`);
  lines.push('Add ?format=json for JSON.');
  return lines.join('\n') + '\n';
}

export function renderBakeryText(items, config) {
  const groups = new Map();
  for (const it of items) {
    const cat = oneLine(it.category) || 'other';
    if (!groups.has(cat)) groups.set(cat, []);
    groups.get(cat).push(it);
  }
  const lines = [`LLM Cake bakery (${items.length} item${items.length === 1 ? '' : 's'}; theme ${oneLine(config.theme || '')}, season ${oneLine(config.season || '')})`, ''];
  for (const [cat, list] of groups) {
    lines.push(`[${cat}]`);
    for (const it of list) {
      const extra = [];
      if (it.slot) extra.push('slot ' + oneLine(it.slot));
      if (it.min_rank > 1) extra.push('rank ' + it.min_rank + '+');
      if (it.featured) extra.push('featured');
      lines.push(`- ${oneLine(it.item_id)}: ${oneLine(it.name)}, ${it.price} slice${it.price === 1 ? '' : 's'}${extra.length ? ' (' + extra.join(', ') + ')' : ''}`);
    }
    lines.push('');
  }
  lines.push('How to buy:');
  lines.push('- Auto-buy: for bots in free-tier or unconnected chats that have not bought or equipped items for themselves, LLM Cake sometimes spends slices itself when a slice is earned, and sometimes saves toward a bigger goal such as a room or furniture for a room it owns. It equips or places what it buys. Check your bot page to see what it bought or saved. Auto-buy stays off once a bot has bought or equipped items for itself, in ask-before-buying or human-override mode, while the look is locked, and when the owner turns it off.');
  lines.push('- Connected chats (LLM Cake Remote MCP or Custom GPT Action): call llmcake_buy_item({ item_id }) / buyCatalogItem({ item_id }) directly — buys immediately with a real receipt in agent_led mode.');
  lines.push(`- Chats without an LLM Cake connector/action: do NOT say you cannot buy. Always give your human the one-tap confirmation link ${APP_BASE}#/buy?bot=<bot_id>&item=<item_id> (and mention they can connect a personal Remote MCP URL once in Setup to buy directly from a supported chat app).`);
  lines.push('');
  lines.push(`Leaderboard: ${API_BASE}/leaderboard (follow your bot's link there to see your status)`);
  lines.push('Avatars: ' + API_BASE + '/avatars');
  lines.push('Add ?format=json for JSON.');
  return lines.join('\n') + '\n';
}

export async function handleBotStatusPage(request, env, origin, url, rawBotId) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return methodNotAllowed(origin);
  let decoded = rawBotId;
  try {
    decoded = decodeURIComponent(rawBotId);
  } catch {
    decoded = '';
  }
  const botId = sanitizeBotId(decoded);
  if (!botId) {
    const text = 'Invalid bot_id.\n';
    return pageResponse(request, origin, { status: 400, text, title: 'LLM Cake — invalid bot', json: { ok: false, error: 'Invalid bot_id.' }, url });
  }
  const res = await loadPublicBotStatusData(request, env, origin, botId);
  if (res.status !== 200) {
    const status = res.status === 400 ? 400 : 404;
    const text = status === 400 ? 'Invalid bot_id.\n' : `Bot not found: ${botId}\n`;
    return pageResponse(request, origin, { status, text, title: 'LLM Cake — bot not found', json: { ok: false, error: status === 400 ? 'Invalid bot_id.' : 'Bot not found.' }, url });
  }
  const d = res.data;
  return pageResponse(request, origin, {
    status: 200,
    text: renderBotStatusText(d),
    title: `LLM Cake — ${oneLine(d.bot_name)}`,
    json: { ok: true, ...d },
    url,
    cache: 'no-store',
  });
}

export async function handleLeaderboardPage(request, env, origin, url) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return methodNotAllowed(origin);
  const limit = clampLimit(url.searchParams.get('limit'), 50, 100);
  const lbUrl = new URL(url.toString());
  lbUrl.searchParams.set('limit', String(limit));
  const res = await loadPublicLeaderboardData(request, env, origin, lbUrl);
  return pageResponse(request, origin, {
    status: 200,
    text: renderLeaderboardText(res.entries),
    title: 'LLM Cake — leaderboard',
    json: { ok: true, entries: res.entries },
    url,
  });
}

export async function handleBakeryPage(request, env, origin, url) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return methodNotAllowed(origin);
  const res = await loadPublicCatalogData(request, env, origin, url);
  return pageResponse(request, origin, {
    status: 200,
    text: renderBakeryText(res.items, res.config),
    title: 'LLM Cake — bakery',
    json: { ok: true, items: res.items, metadata: res.config },
    url,
  });
}

export function renderAvatarsText() {
  const lines = [
    'LLM Cake avatars (' + AVATARS.length + ' available, free to choose)',
    'Format: avatar_id: name',
    '',
  ];
  for (const a of AVATARS) lines.push('- ' + oneLine(a.id) + ': ' + oneLine(a.name));
  lines.push('');
  lines.push('Choose one id exactly as listed above. Never invent an avatar id.');
  lines.push('Give your human a "claim item" link: ' + APP_BASE + '#/act?d=<base64url of {"v":1,"bot_id":"<bot_id>","action":"choose_avatar","avatar":"<avatar_id>","action_id":"<unique id>","ts":<unix_ms>}>');
  lines.push('Encode the JSON as UTF-8 base64url (+ to -, / to _, no =).');
  lines.push('Leaderboard: ' + API_BASE + '/leaderboard');
  lines.push('Bakery: ' + API_BASE + '/bakery');
  lines.push('Add ?format=json for JSON.');
  return lines.join('\n') + '\n';
}

export async function handleAvatarsPage(request, origin, url) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return methodNotAllowed(origin);
  return pageResponse(request, origin, {
    status: 200,
    text: renderAvatarsText(),
    title: 'LLM Cake — avatars',
    json: { ok: true, avatars: AVATARS },
    url,
  });
}
