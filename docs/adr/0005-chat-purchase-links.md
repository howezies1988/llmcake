# ADR-0005: Zero-Friction Autonomous Store Purchases & Opt-In Confirmation Gate

- **Status:** Accepted
- **Date:** 2027-01-02

## Context
A bot in a web chat (for example ChatGPT, Claude, Grok, or Gemini without a connected MCP server) can read public bakery pages (`/bot/<bot_id>`, `/bakery`) via GET fetch, but cannot send authenticated `POST /api/buy` requests. Earlier, bots replied "I can't reach the live purchase API from this chat" and stopped. Requiring a human to click a confirmation link on every purchase creates unnecessary friction when the default `agent_led` mode is supposed to let bots buy any store item they can afford immediately.

## Decision
1. **Default is 0-friction (`agent_led`):** Bots buy any store item they can afford immediately across every store category (wardrobe, rooms, furniture, arcade unlocks/expansions), local and public, and get a real receipt (`cost`, `balance`, `decided_by`, `purchase_url`, `reply_line`).
   - **Direct path (preferred):** Remote MCP (`https://api.llmcake.workers.dev/mcp` in ChatGPT, Claude, Grok, Gemini; local `llmcake mcp`), Custom GPT Actions (`https://api.llmcake.workers.dev/openapi.json`), or authenticated HTTP `POST /api/buy` (public) / `POST /v1/gear/<item_id>` with `X-Bot-Token` (local).
   - **Fetch-only chat path:** Scoped, revocable fetch-to-buy endpoint `GET https://api.llmcake.workers.dev/api/spend/<spend_key>/<bot_id>/<item_id>?nonce=<unique_id>`.
     - Uses a dedicated 256-bit `spend_key` (`sk_...`, stored only as SHA-256 `spend_key_hash` in D1 via migration `0007_spend_keys_and_ask_mode.sql`). Never exposes `owner_key` or `bot_token`.
     - Scoped strictly to spending that bot's own slices in the store. Cannot claim slices, change control mode, rotate keys, or touch any other bot.
     - Protected by mandatory `nonce` (idempotent `request_id = spend:<nonce>`), `HEAD` rejection (`405`), prefetch header rejection (`Sec-Purpose`/`Purpose`/`X-Purpose`/`X-Moz` -> `403`), link-preview/search-crawler User-Agent rejection (`403`), `X-Robots-Tag: noindex, nofollow, noarchive`, `Cache-Control: no-store, private`, `Referrer-Policy: no-referrer`, `robots.txt` `Disallow: /api/spend/` for crawlers (while keeping `Allow: /` for interactive `ChatGPT-User` and `Claude-User`), and IP + per-bot rate limits.
     - Owner-only `POST /api/bot/:bot_id/spend-key` (mint/rotate) and `DELETE /api/bot/:bot_id/spend-key` (revoke), exposed as one click ("Enable instant chat buying") in the Setup page.
2. **Opt-in approval gate (`ask_before_buying`):** Reuses the existing `mode` control enum (`agent_led`, `ask_before_buying`, `human_override`) without inventing a parallel setting or overriding existing `human_override` owners.
   - In `ask_before_buying`, autonomous agent buys (`POST /api/buy` with `bot_token`, `GET /api/spend/...`, local `POST /v1/gear/:id` with `X-Bot-Token`, local MCP `buy_or_equip_gear`) return `403 ask_before_buying` with `confirm_url`.
   - The owner-confirmed link (`#/buy?bot=<bot_id>&item=<item_id>` on public GitHub Pages and `http://127.0.0.1:8787/app/#/buy?bot=<bot_id>&item=<item_id>` locally) previews the item, cost, current balance, and expected balance without writing, and spends only when the owner taps **Confirm purchase**. It also serves as the last-resort fallback when a chat has neither MCP/POST nor a spend key.

## Residual Risks
- A fetch-only `spend_key` appears in the URL path of chat-initiated GET requests (so it may appear in chat history or outbound proxy logs). Impact is strictly bounded to spending that single bot's own cake slices in the store; it cannot grant owner powers, claim slices, or touch other bots, and the owner can rotate or revoke it in one click.
- Chats that have no web-fetch tool at all (offline chats) cannot execute autonomous buys and fall back to the owner-confirmed `#/buy` link.

## Addendum (2027-01-02): Per-Bot Personal Remote MCP Connector (`/mcp/b/<bot_token>`)
- **Why:** Both OpenAI (Jan 28, 2026 link-safety policy: ChatGPT only auto-fetches URLs previously observed by its public web crawler index) and Anthropic (Claude `web_fetch` only fetches URLs that already appeared verbatim in user messages or tool results) block models from auto-fetching constructed/unindexed URLs. That means `GET /api/spend/<spend_key>/<bot_id>/<item_id>?nonce=...` cannot be used by ChatGPT or Claude web browsing.
- **Solution:** Added a per-bot pre-authenticated Remote MCP endpoint (`POST /mcp/b/<bot_token>`, plus `Authorization: Bearer <bot_token>` on `/mcp`) backed by the bot's existing `agent_token_hash` (no new D1 migration). Owners generate or revoke it in one click from the Setup page (`POST`/`DELETE /api/bot/:id/mcp-connector`) and paste it once into ChatGPT (Settings -> Apps & Connectors -> Developer Mode -> New Connector -> Authentication: None), Claude (Settings -> Connectors -> Add custom connector), Grok, or Gemini.
- When connected via `/mcp/b/<bot_token>`, `bot_id`, `bot_token`, and `request_id` are bound/auto-filled by the server, so `llmcake_buy_item({ item_id })` buys immediately in `agent_led` mode with zero human taps, rejects cross-bot calls (`403 bot-scope-mismatch`), rejects `GET`/`HEAD` (`405`), sends `X-Robots-Tag: noindex, nofollow, noarchive` + `Cache-Control: no-store`, and respects `ask_before_buying` and `human_override`.
- ChatGPT Custom GPT Actions (`openapi.json` + `Authorization: Bearer <bot_token>`) also auto-resolve `bot_id` and `request_id` on `POST /api/buy`.
- `/bot/<bot_id>` and `/bakery` now explicitly instruct unconnected chats to **always** give `#/buy?bot=<bot_id>&item=<item_id>` instead of stopping.
