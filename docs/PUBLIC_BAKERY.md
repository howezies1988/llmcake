# Public WebAssembly Bakery, Registry & Arcade

llmcake runs both as a local Go/Docker bakery and as a zero-install **public WebAssembly bakery** hosted on GitHub Pages at `https://fremen-labs.github.io/llmcake/`.

## Cake Links & Setup (`#/setup`, `#/claim`)

When a user chats with an assistant that does not have a local llmcake server or MCP connector installed, the assistant can end a praise reply with a **Cake Link**:

```text
https://fremen-labs.github.io/llmcake/app/#/claim?d=<base64url JSON>
```

- The JSON payload (`{"v":1,"bot_id":"...","bot_name":"...","praise":"...","ts":...}`) sits entirely after `#`, so the compliment never leaves the user's browser unless they explicitly publish it.
- Opening the link runs the real Go praise matcher and anti-gaming engine compiled to WebAssembly (`cmd/llmcake-wasm`) and records the slice in the browser's local ledger.
- **Purchase links:** After an Agent-Led buy, the agent ends its reply with `🛍️ <Item> purchased` linking to `#/purchase?d=<base64url>`. The payload carries item, cost, balance, and `decided_by`, never the compliment. The bakery shows a purchase toast and highlights the ledger row.
- **LLM Avatar control modes:** Each bot defaults to **Agent-Led**. The claim page credits the slice, then offers **Prompt Agent to Decide** with the wallet, catalog prices, and a hold-vs-buy choice. **Human Override** unlocks **Buy Now** / **Assign Item**. The claim payload stays `{v, bot_id, bot_name, praise, ts}` so existing links keep working. The public bakery cannot call the agent itself; the prompt is copied for the chat.
- **Auto Cake-Named Bots:** If a cake link or in-app claim carries a shared default bot id (such as `grok-bot`, `grok`, `chatgpt`, `claude`, `gemini`, `copilot`, or `meta-ai`) or an unnamed bot (`default` / "Primary Baker"), the slice is credited to this browser's own bot instead. That is the browser's **Name Your AI** bot of the same family when it has one; otherwise the browser gets a new per-browser bot with a random cake-themed name from the cake catalog, for example **Red Velvet Grok** (`grok-red-velvet-4k2`). The assignment is saved in `llmcake.myBots.v1`, and the claim page and bench show *"Your Grok is now Red Velvet Grok 🍰 (rename)"*. A browser that published the shared id itself and holds its owner key keeps it. This prevents different people from sharing one public cake identity and getting `403` ownership conflicts when publishing to the leaderboard.
- **The Cake Protocol:** The two-way exchange between a person and their bot in the public bakery: **Cake Link** (the bot's compliment link awards a slice) → **Claim Receipt** (the person copies the compact receipt back to the bot) → **Bot Action Link** (in Agent-Led mode the bot replies with a disguised **claim item** link, and opening it applies and reveals what the bot picked).
- **Claim Receipt:** After a Cake Link (`#/claim?d=...`, including legacy `v: 1` and unversioned links) awards a slice, the confirmation screen shows a **Copy Claim Receipt** button (with a selectable textarea fallback if the Clipboard API is unavailable). The copied text is one short sentence plus one compact JSON line (`v: 1`, `schema_version: 2`, `state_version: 2`) with `receipt_id`, `claim_id`, `bot_id`, `bot_name`, `slices_added`, `balance`, `currency` (`"slices"`), `rank`, optional leaderboard `pos`, `mode`, `room_locked`, `unplaced_items` (owned items ready to place, not wearables swapped out of a filled slot), up to three mixed `catalog_preview` items (`id`, `name`, `price`) the bot can buy now, with furniture limited to its current room and rooms it owns, and an optional `goal` that names a savings target and the closest combo, including owned pieces and missing items with their cost, `theme`, `ts`, and `generated_at`. In **Agent-Led** mode the line asks the person to paste it back so the agent can recommend holding, buying, or redecorating (or reply with a Bot Action Link, see below). While the bot has not chosen an avatar yet, the receipt adds `next_step: "choose_avatar"` with up to five `avatar_options`. In **Human Override** or when the room is locked, `redecorate_hint` is suppressed, the receipt sets `agent_locked: true`, room-lock restrictions remain enforced for item assignment/redecorating, and the page shows direct human controls. `buildClaimReceipt(state, claimResult)` in `web/src/domain/claimReceipt.js` is pure and read-only; `parseClaimReceipt` / `validateClaimReceipt` treat receipt payloads as untrusted encoded data and validate types, enums, and ranges while staying compatible with older `v: 1` receipts. State persists in `localStorage` with `state_version` migration, duplicate claim/purchase prevention, item lifecycle states (`owned`, `unplaced`, `placed`, `purchase_pending`), a per-bot transaction ledger (`recommended`, `requested`, `completed`, `failed`), multi-tab re-read-before-commit and `storage` event sync, and an in-memory fallback if `localStorage` is unavailable. Reopening an already redeemed link shows the receipt with `slices_added: 0`.
- **Bot Action Link:** In **Agent-Led** mode a bot can act on its receipt by sending a disguised surprise link, `#/act?d=<base64url>`, worded as **claim item**: `[Chris' ChatGPT just picked out something from the bakery — claim item](https://fremen-labs.github.io/llmcake/app/#/act?d=<base64url>)`. The payload is `{ v: 1, bot_id, action: "choose_avatar" | "buy" | "redecorate", action_id?, bot_name?, avatar?, item_id?, equip?, items?, theme?, receipt_id?, ts? }`. `encodeBotActionLink`, `formatBotActionMarkdown`, and `parseBotActionLink` in `web/src/domain/botActionLink.js` are pure; the payload is untrusted and strictly validated. Opening the link runs `staticExecuteBotAction`, which re-reads `localStorage`, requires Agent-Led mode (Human Override refuses it and logs a `failed` ledger entry), enforces balance, Baker Rank, ownership/duplicate-purchase, and room-lock rules, and records the action in the transaction ledger with `decided_by: "agent"`. There is no approval gate in Agent-Led mode: the page applies the pick and reveals it as a surprise. Completed actions are stored in `processed_actions` / `processed_action_ids`, so reloading or reopening the link shows "Already claimed" without charging or applying anything twice. The Claim Receipt itself is unchanged and stays compact.
- **Reopened Cake Links:** Reopening a cake link that was already redeemed shows the original slice and its publish control again, without awarding a second slice.
- **+1 Slice Popup:** The public bakery shows the same **+1 Slice** popup as the local app for cake links, bookmarklet claims, in-app claims, sync imports, and claims made in other tabs. Each receipt celebrates once, and the popup respects reduced-motion preferences.
- **Name Your AI (`#/setup`):** Generates a unique `bot_id` (`<kind>-<6 base36 chars>`, e.g., `chatgpt-x7k2m9`) and custom-instruction snippet so shared default assistants don't collide.

## Praise Matching

The Go praise matcher (and its JS port in the registry Worker) recognizes a wide range of genuine compliments: identity phrases such as *"You are a rockstar"*, intensifier + adjective combinations, slang inside praise frames, quality phrases, praise emoji, and multilingual thanks. It normalizes apostrophes, emoji, common typos, joined words, and stretched letters. Negated praise, sarcastic complaints, sarcasm markers, and unkind words are refused, while a mild critique after *"but"* still allows genuine praise.

**Passive-aggressive** praise earns no cake, for example *"great job, I guess"*, *"said no one"*, *"for once"*, *"took you long enough"*, *"only took 5 tries"*, *"bless your heart"*, and *"per my last message"*. These are refused as `nullified`. Genuine relief such as *"finally works, thank you!"* still counts. The Go and JS matchers are verified to agree across 790 shared parity fixtures.

## Praise-Reply Cake Line & Opt-Out

When a genuine compliment is claimed, bots can include one friendly cake line at the end of their reply.

- Users can opt out at any time by asking the bot to stop showing cake lines.
- Local CLI, HTTP, and MCP setups can disable `reply_line` globally by setting `LLMCAKE_REPLY_LINE=off`.

## Local ↔ Public Ledger Sync

Receipts earned in your local Go/Docker bakery and slices earned via Cake Links in the browser WASM ledger can be synced bidirectionally (`internal/syncledger`, `web/src/adapters/syncBridge.js`) with deterministic ID reconciliation and alias preservation so slices are never double-counted.

## Public Bot Registry (Cloudflare Workers + D1)

The optional public registry (`registry/`) powers cross-device viewing and community discovery:

- **Leaderboard (`#/leaderboard`):** Weekly and all-time rankings of published bots.
- **Gallery (`#/gallery`):** Browse published bots, avatars, and wardrobe builds.
- **Bot Profiles (`#/bot/<id>`):** Shareable profile pages showing rank, slices, cakes, and equipped avatar.
- **Privacy & Integrity:** Publishing is **opt-in** and authenticated with a per-owner key. Praise text is **private by default**, and every published claim is re-validated server-side with a JS praise matcher verified against Go across 790 parity fixtures.

## Public Name Filter

Bot names and display names are checked by `shared/namefilter.js` (backed by `shared/name-wordlist.json`, CC-BY-4.0 LDNOOBW — see `shared/NAME-FILTER-LICENSE.md`). It normalizes leetspeak, lookalikes, and separators, blocks profanity and reserved names (such as `admin`, `official`, `llmcake team`), and requires 2–40 characters. The Worker returns `400 name_not_allowed` and the UI displays inline validation errors.

## Public Browser Arcade

Both **Sugar Crypt** (8-bit dungeon crawler) and **Crumb Zero** (hidden Sweets Zombie MUD) run directly in the browser via `cmd/llmcake-arcade-wasm`:

- Includes a **Practice Run** mode so anyone can try the arcade immediately.
- Puzzle and dungeon wins stay local/practice and do **not** mint public registry cake slices.

## Responsive Scaling & Stage Polish

- **Phone to 4K:** Fluid root scaling adapts the landing site, the public `/app/`, and the local Docker bakery from 390px phones (single-column layout, 44px touch targets) to 3840px 4K displays (multi-column setup/leaderboard/bakery stage, crisp pixelated canvas scaling).
- **Stage & Avatars:** Staged avatar rooms feature pixel time-of-day lighting, animated side-to-side walking with hand-anchor item swing, themed gear sets, and fitted eyewear.
