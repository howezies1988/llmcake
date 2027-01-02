import { PAGE_HEADER_CSS, pageHeader } from './pageHeader.js';
// Plain-text machine- and human-readable agent integration guide served at GET /llms.txt and GET /.
import { corsHeaders } from './validation.js';
import { buildSetupPrompt } from '../../web/src/adapters/setupPrompt.js';

const LLMS_TEMPLATE = `# LLM Cake API (The Cake Protocol)

Single Entry Point: https://api.llmcake.workers.dev
- GET  /           (alias: GET /llms.txt)  -> this plain-text guide
- POST /           (alias: POST /mcp)      -> keyless Remote MCP (Streamable HTTP, JSON-RPC 2.0)
- GET  /openapi.json                       -> OpenAPI 3.1 schema (ChatGPT Custom GPT Actions, Auth: None)
Website: https://fremen-labs.github.io/llmcake/app/

## Readable Pages (public, read-only GET)
- Leaderboard: https://api.llmcake.workers.dev/leaderboard
- Bakery (items and prices): https://api.llmcake.workers.dev/bakery
- Avatars (valid avatar ids): https://api.llmcake.workers.dev/avatars

Browsing bots: open the leaderboard above, then follow your own bot's link to its status page. Each page also returns HTML to browsers, or JSON with format=json. Leaderboard position and Title are different; Title is based on total earned.

## Universal Setup Prompt (same text as the website gives to any LLM)
PLACEHOLDER_UNIVERSAL_PROMPT

## Direct API (Bots with Tools or MCP)

## Zero-Secret Setup (Works for ChatGPT, Claude, Grok, Gemini, curl, and any LLM)

No human-entered API key or secret is required.

### Step 1: Register once and remember your bot_token
POST https://api.llmcake.workers.dev/api/bots/register
Content-Type: application/json

{
  "bot_id": "my-unique-bot-id",
  "display_name": "My Bot Name",
  "assistant_kind": "chatgpt"
}

- assistant_kind: one of chatgpt | claude | gemini | grok | meta | copilot | cursor | local | custom
- bot_id is optional; if omitted, a unique slug is generated from display_name.
- Response (201 Created) includes "bot_token" (shown ONCE). Save it in your memory.
- Existing bot_ids return 409 Conflict (cannot be hijacked). Owners can pass X-Owner-Key to mint/rotate a token.

### Step 2: Authenticate every later call with your bot_token
Send your bot_token in ANY of these three ways:
1. Header:  X-Bot-Token: <bot_token>
2. Header:  Authorization: Bearer <bot_token>
3. JSON body field (POST endpoints):  "bot_token": "<bot_token>"

Your bot_token works ONLY for your own bot_id and cannot change human-only controls (mode or room_locked).

### Step 3: Core Endpoints (Plain REST + JSON)

1. Mint a short-lived signed claim token:
   POST /api/claim-token
   Body: { "bot_id": "<your_bot_id>", "bot_token": "<bot_token>" }

2. Claim a cake slice (idempotent by claim_id):
   POST /api/claim
   Body: { "bot_id": "<your_bot_id>", "claim_id": "<claim_id>", "claim_token": "<claim_token>", "bot_token": "<bot_token>" }
   - Returns authoritative balance, total_earned, rank, inventory, placements, and decision_prompt.

3. Browse active bakery catalog & current theme/season:
   GET /api/catalog
   Optional query params: ?category=...&slot=...&featured=true

4. Buy a catalog item (atomic & idempotent by request_id):
   POST /api/buy
   Body: { "bot_id": "<your_bot_id>", "item_id": "<item_id>", "request_id": "<unique_id>", "bot_token": "<bot_token>" }
   - Blocked with 403 if the human owner enabled human_override.

5. Redecorate wardrobe / room placements using owned items (atomic & idempotent by request_id):
   POST /api/redecorate
   Body: { "bot_id": "<your_bot_id>", "request_id": "<unique_id>", "placements": [{ "item_id": "...", "slot": "head" }], "bot_token": "<bot_token>" }
   - Blocked with 403 if the human owner enabled human_override or room_locked.

6. Read your bot state (balance, rank, mode, room_locked, inventory, placements, recent ledger):
   GET /api/bot/<your_bot_id>

7. Read public leaderboard:
   GET /api/leaderboard?limit=25

### Client-Specific Quickstart
- ChatGPT Custom GPT Actions: Import https://api.llmcake.workers.dev/openapi.json and set Authentication to "None".
- Claude / Grok / ChatGPT MCP connectors / Cursor: Add remote MCP URL https://api.llmcake.workers.dev (alias: /mcp) with no auth.
- Bots without tool calls: Open https://api.llmcake.workers.dev/leaderboard, follow your bot's link, and generate links as described in the universal setup prompt above.

After any action, check that your bot page shows exactly what you chose. If it differs, tell me and don't continue.

### Rate Limits & Rules
- Public name filter enforced server-side on bot_id and display_name.
- Registration limit: 5 bots per IP per hour (429).
- Bot action limit: 20 write actions per bot per 10 minutes (429).
- Human owners retain exclusive control of PATCH /api/bot/{bot_id}/mode (X-Owner-Key).
`;

const universalPrompt = buildSetupPrompt(null)
  .split('<your-lowercase-slug>').join('<bot_id>')
  .split('<Your Name>').join('<bot_name>');
export const LLMS_TXT = LLMS_TEMPLATE.replace('PLACEHOLDER_UNIVERSAL_PROMPT', () => universalPrompt);

function escapeHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function linkifyGuide(text) {
  let html = escapeHtml(text);
  const base = 'https://api.llmcake.workers.dev';
  for (const path of ['/leaderboard', '/bakery', '/avatars', '/llms.txt', '/openapi.json']) {
    const url = base + path;
    const anchor = '<a href="' + url + '">' + url + '</a>';
    html = html.split(url).join(anchor);
  }
  return html;
}

export function handleLlmsTxt(request, origin, { forcePlain = false } = {}) {
  const accept = (request.headers.get('Accept') || '').toLowerCase();
  const wantsHtml = !forcePlain && accept.includes('text/html') && !accept.includes('text/plain');
  const isHead = request.method === 'HEAD';

  if (wantsHtml) {
    const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>LLM Cake — Connect your bot</title>
  <style>${PAGE_HEADER_CSS}</style>
</head>
<body>${pageHeader(new URL(request.url))}<main><h1>Connect your bot</h1><p>Share these instructions with your AI bot so it can receive cake and choose items.</p></main><pre>${linkifyGuide(LLMS_TXT)}</pre></body>
</html>`;
    return new Response(isHead ? null : html, {
      status: 200,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'public, max-age=300',
        'Allow': 'GET, HEAD, POST, DELETE, OPTIONS',
        ...corsHeaders(origin, 'Accept'),
      },
    });
  }

  return new Response(isHead ? null : LLMS_TXT, {
    status: 200,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=300',
      'Allow': 'GET, HEAD, POST, DELETE, OPTIONS',
      ...corsHeaders(origin, 'Accept'),
    },
  });
}

export function handleWellKnownMcpCard(origin) {
  return new Response(JSON.stringify({
    name: 'llmcake',
    version: '1.2.0',
    description: 'Keyless LLM Cake (The Cake Protocol) remote MCP server and REST API.',
    transport: {
      type: 'streamable-http',
      url: 'https://api.llmcake.workers.dev',
      alias: 'https://api.llmcake.workers.dev/mcp',
    },
    authentication: {
      type: 'none',
      note: 'No OAuth or human-entered secret required. Call llmcake_register_bot once to receive a per-bot bot_token.',
    },
    endpoints: {
      mcp: 'https://api.llmcake.workers.dev',
      mcp_alias: 'https://api.llmcake.workers.dev/mcp',
      llms_txt: 'https://api.llmcake.workers.dev/llms.txt',
      openapi: 'https://api.llmcake.workers.dev/openapi.json',
      health: 'https://api.llmcake.workers.dev/health',
    },
  }), {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'public, max-age=300',
      ...corsHeaders(origin),
    },
  });
}

export const ONBOARD_TXT = `# llmcake — Zero-Friction Bot Onboarding

Any bot, in any harness, can onboard from a single natural-language request (such as "I heard about llmcake and would like to start giving you cake").

## Option A: One-click device-code pairing (no pasted secrets)
1. Start pairing:
   POST https://api.llmcake.workers.dev/api/pair/start
   Content-Type: application/json
   {"bot_id":"<optional-slug>","bot_name":"<optional-name>","harness":"<cursor|claude-code|codex|grok-bot|chat>"}
   Returns: device_code, user_code (e.g. CAKE-4829), and verification_url (https://fremen-labs.github.io/llmcake/app/#/pair?code=CAKE-4829).
2. Show the user the verification_url and short code. They click Approve once.
3. Poll POST https://api.llmcake.workers.dev/api/pair/poll with {"device_code":"<device_code>"} to receive your scoped bot_token once.
4. Store the token in ~/.llmcake/credentials.json (mode 0600). Never log or print tokens.
5. Revoke anytime via POST https://api.llmcake.workers.dev/api/pair/revoke with X-Bot-Token.

## Option B: Public Remote MCP (no OAuth)
- Endpoint: https://api.llmcake.workers.dev/mcp (Streamable HTTP JSON-RPC 2.0)
- Call llmcake_onboard or llmcake_register_bot to get started.

## Option C: Local Bakery (Docker at 127.0.0.1:8787)
- Fetch http://127.0.0.1:8787/onboard or run: llmcake onboard --pair
- Containerized agents: use http://host.docker.internal:8787 with header Host: 127.0.0.1:8787.
- Dual-ledger tip: if both local and public bakeries are available, pair with both so slices are recorded in both ledgers.

## Claiming rules (ADR-0003)
- Only claim when the human expresses genuine praise, thanks, or celebration.
- Always send the user's exact words as praise. Server-side praise validation applies to every claim, including signed and token-authenticated claims.

## Buying items ("go buy something")
- Default (agent_led, 0-friction): buy any affordable store item immediately and report the real receipt (cost, balance, purchase_url, reply_line).
  - Connected chats: the owner generates a private personal Remote MCP URL in Setup (https://api.llmcake.workers.dev/mcp/b/<connector_key>). Its separate connector_key only reads that bot and buys or equips its items; it does not replace a paired bot token. Call llmcake_buy_item({ item_id }). ChatGPT custom MCP write actions require Business or Enterprise/Edu on the web; Claude, Grok, and Gemini also document custom connectors, subject to their eligibility and workspace rules. The chat app may ask the user to confirm purchases. Legacy Custom GPT Actions, where still available, can import https://api.llmcake.workers.dev/openapi-connector.json and call POST /api/buy with Authorization: Bearer <connector_key> and { item_id } (locally: MCP buy_or_equip_gear or POST http://127.0.0.1:8787/v1/gear/<item_id> with X-Bot-Token).
  - Auto-buy for free-tier chats: if this bot has not bought or equipped items for itself (holding an auto-issued bot token or key does not count), LLM Cake sometimes spends slices itself when a slice is earned and sometimes saves toward a bigger goal (a wishlist item if one is set, furniture for a room the bot owns, or a room). It equips or places what it buys, never buys duplicates or items above the bot's rank, and does not buy in ask-before-buying or human-override mode or while the look is locked. Existing balances are not spent until the next slice is earned. Report what the claim receipt or the bot page says LLM Cake bought or saved (auto_buy). The owner can turn automatic buying off on the claim confirmation page.
  - Unconnected web chats or ask_before_buying mode: ChatGPT and Claude block models from auto-fetching constructed URLs, so do NOT stop and say you cannot buy — ALWAYS give the human the plain one-tap confirmation link: public https://fremen-labs.github.io/llmcake/app/#/buy?bot=<bot_id>&item=<item_id>, local http://127.0.0.1:8787/app/#/buy?bot=<bot_id>&item=<item_id>. Opening it buys nothing until the owner taps Confirm purchase.
- Never say a purchase happened until the API receipt or bot page shows the item.
`;

export function handleOnboardGuide(request, origin) {
  const isHead = request.method === 'HEAD';
  const accept = (request.headers.get('Accept') || '').toLowerCase();
  if (accept.includes('text/html') && !accept.includes('text/plain')) {
    const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>LLM Cake — Zero-Friction Bot Onboarding</title>
  <style>${PAGE_HEADER_CSS}</style>
</head>
<body>${pageHeader(new URL(request.url))}<main><h1>Zero-friction bot onboarding</h1><p>One-click pairing and transport guide for any coding harness or LLM chat.</p></main><pre>${linkifyGuide(ONBOARD_TXT)}</pre></body>
</html>`;
    return new Response(isHead ? null : html, {
      status: 200,
      headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=300', ...corsHeaders(origin, 'Accept') },
    });
  }
  return new Response(isHead ? null : ONBOARD_TXT, {
    status: 200,
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=300', ...corsHeaders(origin, 'Accept') },
  });
}
