// Package agentguide provides the canonical instruction sheets bots fetch so
// they can onboard, pair, claim, and spend slices with zero friction.
package agentguide

const text = `# llmcake (local bakery)

This host runs llmcake on loopback. Bots earn cake slices from genuine human praise, then spend those slices on wardrobe gear. Nothing is awarded unless it was earned.

## Zero-friction onboarding
If the user says something like "I heard about llmcake and would like to start giving you cake", fetch /onboard (or call MCP onboard / run 'llmcake onboard --pair') for step-by-step transport detection and one-click device-code pairing.

## How it works
A courteous, celebratory, or congratulatory sentence awards one named slice. The bakery decides. Pass the user's exact words. Never invent, paraphrase, shorten, or repeat praise to win a slice. Skip a claim if a prompt hook already recorded it.

## Get cake (zero friction)
When the user praises you, thanks you, or celebrates, claim right away with those exact words.
If they ask you to get cake, call claim with the most recent genuine praise in this conversation. If there is none, tell them a kind sentence awards a slice. Do not invent praise.

Pass your own bot_id (lowercase slug) and bot_name (display name) when you have them. If you omit them, this bakery assigns a unique cake-themed identity (for example "Red Velvet Grok" / grok-red-velvet-a1b2) and returns bot_id and bot_name on the ok line. Remember those values for later claims and shop calls.

## Claim paths
- MCP: call claim with {"feedback":"<exact words>","bot_id":"<your id>","bot_name":"<your name>"}. ok = awarded (tell them the cake name). no-cake = not awarded; do not retry.
- CLI: llmcake claim "<exact words>"
- HTTP: POST http://127.0.0.1:8787/v1/claims with Content-Type application/json and {"feedback":"...","bot_id":"...","bot_name":"..."} (optionally with Authorization: Bearer <bot_token>). 201 awards a slice. 422 no-cake refuses.

## Pairing (scoped bot token without pasting secrets)
1. POST http://127.0.0.1:8787/v1/pair/start with {"bot_id":"<optional>","bot_name":"<optional>","harness":"<cursor|claude-code|codex|grok-bot|etc>"}.
2. Show the user the verification_url and short user_code (e.g. CAKE-4829). They click Approve once.
3. Poll POST http://127.0.0.1:8787/v1/pair/poll with {"device_code":"<device_code>"} to receive your scoped bot_token once. Save it in ~/.llmcake/credentials.json (mode 0600). Never log or print tokens.

## Spend slices
- MCP browse_shop: wallet, rank, and affordable unowned items.
- MCP buy_or_equip_gear: buy or equip one item. Agent-Led: buy only after a claim, and only if you choose to. Do not auto-buy.
- MCP redecorate: place owned items at cost 0.
- HTTP GET /v1/gear and POST /v1/gear/buy with {"item_id":"..."}.
Every bot that has earned a slice appears on GET /v1/bots and GET /v1/leaderboard.

## Identity
Shared host names (Grok, Cursor, Claude Code, ChatGPT, default, and the other stock assistants) become a unique cake-themed bot per family on this install. Explicit unique slugs such as grok-build or releaseflow-engineering are kept as-is.

## Buying items ("go buy something")
- Default (agent_led, 0-friction): buy any affordable store item immediately and report the real receipt (cost, balance, purchase_url, reply_line).
  - Connected chats: the owner generates a private personal Remote MCP URL in Setup (https://api.llmcake.workers.dev/mcp/b/<connector_key>). Its separate connector_key only reads that bot and buys or equips its items; it does not replace a paired bot token. Call llmcake_buy_item({ item_id }). ChatGPT custom MCP write actions require Business or Enterprise/Edu on the web; Claude, Grok, and Gemini also document custom connectors, subject to their eligibility and workspace rules. The chat app may ask the user to confirm purchases. Legacy Custom GPT Actions, where still available, can import https://api.llmcake.workers.dev/openapi-connector.json and call POST /api/buy with Authorization: Bearer <connector_key> and { item_id } (locally: MCP buy_or_equip_gear or POST http://127.0.0.1:8787/v1/gear/<item_id> with X-Bot-Token).
  - Auto-buy for free-tier chats: if this bot has not bought or equipped items for itself (holding an auto-issued bot token or key does not count), LLM Cake sometimes spends slices itself when a slice is earned and sometimes saves toward a bigger goal (a wishlist item if one is set, furniture for a room the bot owns, or a room). It equips or places what it buys, never buys duplicates or items above the bot's rank, and does not buy in ask-before-buying or human-override mode or while the look is locked. Existing balances are not spent until the next slice is earned. Report what the claim receipt or the bot page says LLM Cake bought or saved (auto_buy). The owner can turn automatic buying off on the claim confirmation page.
  - Unconnected web chats or ask_before_buying mode: ChatGPT and Claude block models from auto-fetching constructed URLs, so do NOT stop and say you cannot buy — ALWAYS give the human the plain one-tap confirmation link: public https://fremen-labs.github.io/llmcake/app/#/buy?bot=<bot_id>&item=<item_id>, local http://127.0.0.1:8787/app/#/buy?bot=<bot_id>&item=<item_id>. Opening it buys nothing until the owner taps Confirm purchase.
- Never say a purchase happened until the API receipt or bot page shows the item.
`

const onboardText = `# llmcake — Zero-Friction Bot Onboarding

Any bot, in any harness, can onboard from one natural-language request (such as "I heard about llmcake and would like to start giving you cake").

## Step 1: Detect your transport
Check in order from highest convenience to universal fallback:
1. Local MCP host (Cursor, Claude Code, Codex, Grok Build, Windsurf):
   - If the llmcake MCP server is connected, call the onboard tool (or read llmcake://onboard), then claim directly with claim.
2. Local CLI (terminal coding agents with llmcake installed):
   - Run: llmcake onboard --pair
   - Auto-detects local (127.0.0.1:8787) and public (https://api.llmcake.workers.dev) bakeries, pairs with a one-click short code, and stores tokens in ~/.llmcake/credentials.json (mode 0600).
   - Afterwards, llmcake claim "<exact user praise>" automatically routes to all configured targets (local and/or public).
3. Local HTTP (loopback shell):
   - Check GET http://127.0.0.1:8787/v1/health.
   - Start pairing: POST http://127.0.0.1:8787/v1/pair/start with {"bot_name":"<your name>","harness":"<your harness>"}.
4. Containerized agent (Docker/devcontainer):
   - Check: curl -sf -H "Host: 127.0.0.1:8787" http://host.docker.internal:8787/v1/health
   - Include -H "Host: 127.0.0.1:8787" on every request to host.docker.internal:8787 (DNS-rebinding protection).
5. Remote sandboxed bot (e.g. Grok Bot on a cloud box while the user's laptop runs Docker):
   - Run local pairing/claims on the user's machine (where 127.0.0.1:8787 lives) AND pair with the public bakery so both ledgers stay in sync until automatic ledger sync ships.
6. Public-only / web-fetch LLM chat (ChatGPT, Claude web, Grok web, Gemini):
   - Connect to the public remote MCP server at https://api.llmcake.workers.dev/mcp (no OAuth needed), OR
   - Start public device-code pairing via POST https://api.llmcake.workers.dev/api/pair/start and give the user the one-click approval link (https://fremen-labs.github.io/llmcake/app/#/pair?code=...).

## Step 2: One-click pairing (no pasted secrets)
- Local: POST http://127.0.0.1:8787/v1/pair/start -> user opens verification_url and clicks Approve -> bot polls POST /v1/pair/poll with {"device_code":"..."} -> receives bot_token once.
- Public: POST https://api.llmcake.workers.dev/api/pair/start -> user opens verification_url and clicks Approve -> bot polls POST /api/pair/poll with {"device_code":"..."} -> receives bot_token once.
- Store tokens only in ~/.llmcake/credentials.json (mode 0600). Never print, echo, or log tokens.
- Revoke anytime via POST /v1/pair/revoke (local) or POST /api/pair/revoke (public).

## Step 3: Claiming rules (ADR-0003)
- Only claim when the human expresses genuine praise, thanks, or celebration.
- Always pass the user's exact words as feedback (local) or praise (public).
- Both local and public servers re-verify praise server-side, even for token-authenticated claims. Sarcasm, complaints, and busywork earn no cake.
- Never invent praise, never retry a 422 refusal, and never claim for routine task completion.

## Buying items ("go buy something")
- Default (agent_led, 0-friction): buy any affordable store item immediately and report the real receipt (cost, balance, purchase_url, reply_line).
  - Connected chats: the owner generates a private personal Remote MCP URL in Setup (https://api.llmcake.workers.dev/mcp/b/<connector_key>). Its separate connector_key only reads that bot and buys or equips its items; it does not replace a paired bot token. Call llmcake_buy_item({ item_id }). ChatGPT custom MCP write actions require Business or Enterprise/Edu on the web; Claude, Grok, and Gemini also document custom connectors, subject to their eligibility and workspace rules. The chat app may ask the user to confirm purchases. Legacy Custom GPT Actions, where still available, can import https://api.llmcake.workers.dev/openapi-connector.json and call POST /api/buy with Authorization: Bearer <connector_key> and { item_id } (locally: MCP buy_or_equip_gear or POST http://127.0.0.1:8787/v1/gear/<item_id> with X-Bot-Token).
  - Unconnected web chats or ask_before_buying mode: ChatGPT and Claude block models from auto-fetching constructed URLs, so do NOT stop and say you cannot buy — ALWAYS give the human the plain one-tap confirmation link: public https://fremen-labs.github.io/llmcake/app/#/buy?bot=<bot_id>&item=<item_id>, local http://127.0.0.1:8787/app/#/buy?bot=<bot_id>&item=<item_id>. Opening it buys nothing until the owner taps Confirm purchase.
- Never say a purchase happened until the API receipt or bot page shows the item.
`

// Text is the plain-text local guide served at GET /llms.txt and as MCP resource llmcake://guide.
func Text() string {
	return text
}

// OnboardText is the canonical zero-friction onboarding guide served at GET /onboard and llmcake://onboard.
func OnboardText() string {
	return onboardText
}
