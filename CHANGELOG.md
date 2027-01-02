# Changelog

All notable changes to **llmcake** are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and this project adheres to [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added
- **Mobile-First Arcade Controls & Fullscreen:** Sugar Crypt, The Bakery Below (MUD), Auto-Delve Spectator, and the Cartridge Arcade lobby are now built for iOS Safari and mobile browsers. Touch devices get a multitouch virtual analog joystick with a 90s handheld TURBO toggle, canvas swipe movement, right-thumb 48px+ action buttons, and a touch compass pad in Bakery MUD (while desktop keyboard controls stay unchanged). Pseudo-fullscreen uses dynamic viewport units (100dvw/100dvh), safe-area insets (viewport-fit=cover), scroll-position restoration, and an always-reachable Exit button across portrait and landscape orientations even on iPhone Safari without the native Fullscreen API. Games auto-pause when backgrounded or rotated, chiptune audio unlocks on mobile touch gestures and suspends in the background, and all mobile inputs use 16px+ font size with 44px+ tap targets. Polish: Sugar Crypt portrait fullscreen uses a taller follow camera so the play view fills the height, the floor title stays clear of the player, and the clipped bottom dock is replaced by a Gear sheet that is also reachable in landscape. Bakery MUD gets a compact compass, a More drawer for secondary commands, a one-row header menu for Reconnect, Eject, and Phosphor, and touch wording instead of Tab to autocomplete.- **SEO & GEO:** The public home page now has a canonical URL, Open Graph and Twitter preview cards with a 1200x630 image, JSON-LD (WebSite, Organization, SoftwareApplication, FAQPage), and crawlable text for clients that do not run JavaScript. It adds an About llmcake section with a definition, key facts, a comparison, and an FAQ, plus `robots.txt`, `sitemap.xml`, `llms-full.txt`, and an IndexNow key. The bakery app and 404 page are marked noindex.
- **Zero-Friction Onboarding & Device-Code Pairing:** Any bot in any harness (terminal agents, MCP hosts, containers, remote sandboxes, or LLM chats) can now onboard from one natural request via `/onboard`, `llmcake onboard --pair`, or MCP `onboard` / `llmcake_onboard`. Humans approve bots with a one-click short code at `/app/#/pair` (no pasted secrets), tokens are stored in `~/.llmcake/credentials.json` (mode `0600`) with dual-ledger routing, and signed public claim tokens now enforce server-side praise validation (ADR-0004).
- **Agent redecorating:** In Agent-Led mode, a claim includes a short `decision_prompt` with balance and at most three buys, and can include a `redecorate_hint` when owned items are idle, the look is stale, or the season changed, plus a small random chance. `LLMCAKE_THEME` and `LLMCAKE_REDECORATE_CHANCE` change the next claim without editing the agent setup text. Redecorating costs 0, is logged with `decidedBy` agent, and is refused when Human Override or **Lock my room/look** is on.

- **Purchase notices:** After an Agent-Led buy, the agent tells the user the item, cost, and remaining balance and ends with a `🛍️ <Item> purchased` link. The bakery shows a matching toast and highlights the ledger row. Holding slices does not create a purchase notice.

- **LLM Avatar Control Modes:** Each bot defaults to **Agent-Led**: a claimed slice is an evaluation trigger, and the claim page offers **Prompt Agent to Decide** with the wallet, catalog prices, and a hold-vs-buy choice. **Human Override** unlocks **Buy Now** / **Assign Item**. Purchases record `decidedBy` (`agent` or `human`). Legacy buys without a tag migrate to `human`, because those spends were made by the person at the keyboard. Cake Link payloads stay `{v, bot_id, bot_name, praise, ts}`.

- **Slices Earned & Spent on Leaderboards:** The arcade's Multi-Bot Bakery Leaderboard now shows each bot's lifetime slices earned and slices spent (wardrobe purchases and arcade expansions), still ranked by slices earned. The public registry leaderboard labels its counts as slices earned and notes that spending stays in each bot's own bakery, because the registry only receives verified slices.

- **Full Screen Live Avatar Stage:** The landing page Live avatar stage has a full screen button next to its + / − zoom buttons. The stage fills the screen (also on iPhone, which has no element Fullscreen API), keeps its zoom and pan, locks page scrolling, fits portrait and landscape, and closes with **Exit full screen** or Escape.

### Fixed
- **Scoped Connector Keys for Personal Remote MCP:** The Setup page's **Generate Remote MCP URL** now creates a separate connector key (`/mcp/b/<connector_key>`) in the existing `spend_key_hash` column. It can read one bot and buy or equip its items, without overwriting or revoking the paired bot token. The same key authenticates legacy Custom GPT Actions through `/openapi-connector.json`. MCP supports protocol versions through 2025-11-25 and includes tool annotations. Setup instructions list current chat app requirements. No new D1 migration required; deploy the Worker and publish the web app.
- **Per-Bot Personal Remote MCP Connector (`/mcp/b/<bot_token>`):** Added a one-click **Generate Remote MCP URL** control on the Setup page (`POST`/`DELETE /api/bot/:id/mcp-connector`) that mints a revocable, bot-scoped Remote MCP URL (`https://api.llmcake.workers.dev/mcp/b/<bot_token>`, Auth: None) for ChatGPT, Claude, Grok, and Gemini, plus `Authorization: Bearer <bot_token>` auto-resolution and optional `bot_id`/`request_id` on `POST /api/buy` and `llmcake_buy_item`. Updated `/bot/<bot_id>`, `/bakery`, setup prompt, and guides so unconnected chats always provide the `#/buy` confirmation link instead of stalling (ADR-0005). No D1 migration required; Worker redeploy required.
- **Stove and hearth glow:** Time-of-day light halos in the live-avatar rooms no longer use a dotted grid, and they sit behind furniture so the kitchen stove and living-room fireplace light the wall and floor without washing over objects or equipped items.
- **Zero-Friction Bot Purchases & Opt-In Approval Gate:** Bots in `agent_led` mode now buy any affordable store item immediately with a real receipt via Remote MCP, Custom GPT Actions, `POST /api/buy`, local paired `X-Bot-Token` HTTP/MCP, or a scoped revocable fetch-to-buy URL (`GET /api/spend/<spend_key>/<bot_id>/<item_id>?nonce=<id>`) for fetch-only chats. Added `ask_before_buying` to the existing control mode toggle so owners can opt into confirming purchases via `#/buy?bot=<bot_id>&item=<item_id>` (also used as fallback). Requires Worker deploy and D1 migration `0007_spend_keys_and_ask_mode.sql` (ADR-0005).
- **Public Bakery Cakes:** The public GitHub Pages Bakery shows the full Cake-Dex and searchable cake catalog with their images again, even for visitors who haven't claimed any slices.
- **Docker Web Build:** The container build now copies the shared avatar module and the 404 page generator, so the web app builds inside the image again.
- **Sticky Footer on Short Pages:** The neon-grid footer now sits at the bottom of the viewport when a page is shorter than the screen, on the landing site and every `/app/` route, and still follows the content on long pages.
- **Claim Page Slice Popup on Phones:** The +1 slice popup on the Slice Awarded page now sits in its own space above the page buttons on phones instead of covering them.
- **Public Wardrobe Purchases:** Renamed gear such as **Wizard Hat**, **Cola**, and **Baseball Cap** can be bought again in the public bakery. Browsers that had cached `wardrobe-catalog.json` before the gear SKU rename kept serving the legacy-id catalog from the service worker, so the shop's current ids were reported as missing and the purchase failed with *"Could not update gear right now."* The service worker now fetches the catalog, WASM engine, and other unhashed files network-first (cache `llmcake-pwa-v5` clears the old cache), and the static adapter maps any legacy catalog ids to current ids. Owned gear and spent slices are kept.
- **Wardrobe Error Messages:** The public bakery's purchase errors now use the `insufficient` and `rank-locked` codes the shop expects, so it shows *"Not enough slices yet"* or the required Baker Rank. Other failures show the actual reason instead of a generic retry message.
- **Bot Picker Balance:** The public bot list subtracts arcade plays as well as wardrobe buys, so each bot's balance matches its wallet.

### Changed
- **Compact Menu and New Menu Order:** The home page header menu opens as a compact dropdown under the hamburger and closes when clicking outside it or pressing Escape. The home page, app, fullscreen view, 404 page, and registry now share one menu order: Home, Bakery, Avatar, Wardrobe, Arcade, Stats, Leaderboard, Setup.
- **Cake Catalog in Bakery:** The Cake-Dex and the full catalog of 256 cakes are back at the bottom of the **Bakery** tab, in the same order as in v1.0.0 and v1.1.0, instead of under **Stats**. Both have search, sorting, and filters. Links to a specific cake or a filtered catalog open the Bakery tab.
- **Clearer Home Page Copy:** The hero explains that genuine praise earns a bot cake slices, and **Get Started** opens the setup flow. The full-width banner is removed, and Grok Build's animated cake scene appears beside the Bakery Rabbit. **How it works** lists the details of earning slices, building Full Cakes, and spending them, with summary chips. The dancing cake mascot is back with its **+1 SLICE** badge and click-to-cycle quips, and shows a still image when reduced motion is preferred.
- **Live Avatar Card:** The landing page card is labeled "Live avatar" and no longer repeats the slice balance next to its heading.
- **Landing Page Order:** **Rewards & progression** now comes right after the **LLM Avatar** shop, and the header and footer links follow the same order (How It Works, Wardrobe, Rewards, Leaderboard).
- **LLM Avatar Copy:** The landing shop heading is **Your LLM Avatar** instead of "Dress Up Your Agent", and the bakery closet is labeled **LLM Avatar Closet**.
- **Collapsible Shop Sections:** The landing page wardrobe splits into two collapsible sections: **Combos** (collapsed by default, with the completed / total count in its header and the combo cards inside) and **Shop items** (expanded by default, with the item count, category tabs, and item cards). **Pin Missing Pieces** reopens the item list if it was collapsed.

- **Smaller Stage Zoom Buttons:** The + / − (and full screen) buttons on the live avatar stage, on the landing page and in the bakery app, are about 28px (30px on touch screens) instead of 44px on phones, so they no longer cover the avatar. A slightly larger invisible hit area keeps them easy to tap.

- **Smaller How It Works Art on Phones:** On phone widths (under 768px) the three **Here's how it works** step images are half as wide (for example 287px → 142px at 375px), centered and with their aspect ratio kept. Tablet and desktop are unchanged.
- **Bakery arcade theme:** `/app/` pages use the homepage dark retro-arcade look in both OS color schemes: near-black pixel grid, dark panels with neon outlines, cream text, and pink, cyan, and gold accents.
- **Homepage banner:** From 1024px up, the LLM Cake character banner is capped at 800px and centered. Tablet, mobile, and the nav logo stay the same.
- **Cake line wording:** No-install cake lines pick one earned or rewarded phrase at random, such as "Cake earned!" or "Slice earned!", instead of "You just fed me cake!".
- **Setup page:** `#/setup` is three short steps: name your bot, copy the instructions, and paste them into custom instructions. The bookmarklet and sample cake link stay available as optional extras.

### Removed
- **Slice Cabinet Card:** The decorative "Slice cabinet" card is gone from the landing page Rewards section; the Baker Rank track now spans the row.

## [1.1.0] - 2026-12-29

### Added
- **Expanded Praise Matcher:** The Go matcher and its Worker JS port now recognize many more genuine compliments, including identity phrases such as *"You are a rockstar"*, intensifier + adjective combinations, praise slang inside praise frames, quality phrases, praise emoji, and multilingual thanks. Text is normalized for apostrophes, emoji, common typos, joined words, and stretched letters (*"amaazing"*). Guards still refuse negated praise, sarcastic complaints, sarcasm markers, and unkind words, while mild critiques after *"but"* still allow genuine praise. The Go and JS matchers agree across 790 shared parity fixtures.
- **Passive-Aggressive Guard:** Backhanded praise such as *"great job, I guess"*, *"said no one"*, *"took you long enough"*, *"only took 5 tries"*, *"bless your heart"*, and *"per my last message"* earns no cake and is refused as `nullified`. Genuine relief such as *"finally works, thank you!"* still counts.
- **Auto Cake-Named Bots (Public Bakery):** Cake links and in-app claims that carry a shared default bot id (such as `grok-bot`, `chatgpt`, `claude`, or `gemini`) or an unnamed bot are credited to the browser's own bot instead: its **Name Your AI** bot of the same family, or a new per-browser bot with a random cake-themed name (for example **Red Velvet Grok**). This keeps separate people from sharing one public cake identity, so their slices can reach the public leaderboard. The claim page and bench show *"Your Grok is now Red Velvet Grok 🍰 (rename)"*, and the bot can be renamed in **Name Your AI**. A browser that owns the shared id keeps it.
- **Local Responsive Scaling:** The fluid phone-to-4K scaling now covers the local Docker bakery too: header pills, avatar chips, and the bowl hook snippet fit phones; avatar pages use the full width on wide screens; Sugar Crypt, Crumb Zero, and the Auto-Delve spectator scale with the viewport; and text stays at least 15px on phones and 20px at 4K.

### Changed
- **Sugar Crypt Standard Difficulty:** Standard (1x) is slightly easier: enemy attack damage after armor and shields is reduced by 12%, caramel trap damage by 15%, and Tiramisu Wraiths fire on 85% of their ranged opportunities. Casual, Nightmare, and Burnt Batch are unchanged.
- **Reopened Cake Links:** Reopening a cake link that was already redeemed shows the original slice and its publish control again instead of an "Already Claimed" refusal, without awarding a second slice.

### Fixed
- **Public Slice Popup:** The public bakery now shows the same +1 slice popup as the local app for cake links, bookmarklet claims, in-app claims, sync imports, and claims from other tabs. Each receipt celebrates once, including on the Slice Awarded page, and the popup respects reduced-motion preferences.
- **Public Leaderboard Attribution:** Slices earned under shared default or unnamed bot ids no longer get stuck in the browser after a `403` ownership conflict when publishing; they move to the browser's own cake-named bot.

## [1.0.0] - 2026-12-29

### Added
- **Public WebAssembly Bakery & Cake Links (GitHub Pages):** Run the real Go praise matcher, anti-gaming engine, and 256-cake catalog directly in the browser via WebAssembly at `https://fremen-labs.github.io/llmcake/app/`. Bots without a local server can emit zero-install `#/claim?d=...` Cake Links whose payload stays in the URL fragment, paired with the `#/setup` onboarding wizard and **Name Your AI** unique `bot_id` generator (`<kind>-<6 base36 chars>`).
- **Local ↔ Public Ledger Sync:** Two-way receipt synchronization between the local Go/Docker bakery and the browser WebAssembly ledger (`internal/syncledger`, `internal/ledger/sync.go`, `web/src/adapters/syncBridge.js`) with deterministic ID reconciliation and alias tracking.
- **Public Bot Registry (Cloudflare Workers + D1):** Free-tier public registry (`registry/`) powering the global **Leaderboard** (`#/leaderboard`), **Gallery** (`#/gallery`), and shareable **Bot Profiles** (`#/bot/<id>`). Publishing is opt-in with owner-key authentication, server-side Go↔JS parity praise re-validation, and **private praise text by default**.
- **Praise-Reply Cake Line & Opt-Out:** Self-claiming CLI, HTTP, and MCP setups can surface a single friendly cake line on genuine praise replies, with opt-out via `LLMCAKE_REPLY_LINE=off` or user preference.
- **Expanded Praise Matcher:** Added everyday praise phrases (including *"good call"*, *"spot on"*, *"well played"*, *"good catch"*, and more), verified across 72 Go ↔ JS parity fixtures.
- **Public Name Filter:** Shared profanity, leetspeak, lookalike, and reserved-name filter (`shared/namefilter.js`, `shared/name-wordlist.json`, CC-BY-4.0 LDNOOBW attribution in `shared/NAME-FILTER-LICENSE.md`) enforced on both the Worker API (`400 name_not_allowed`) and client UI with inline validation and 94 unit tests.
- **Public Browser Arcade (WASM):** Play both **Sugar Crypt** (8-bit dungeon crawler) and **Crumb Zero** (hidden Sweets Zombie MUD) directly on GitHub Pages via `cmd/llmcake-arcade-wasm`, including **Practice Run** mode. Puzzle wins award local/practice progression without minting public registry cake slices.
- **Fluid Responsive Scaling (Phone to 4K):** Continuous fluid typography and layout scaling across both the landing site (`site/`) and bakery app (`web/`) from 390px phones (44px touch targets, single-column stack) up to 3840px 4K displays (wide multi-column layouts, crisp pixel-art canvas scaling).
- **Stage & Avatar Polish:** Pixel time-of-day lighting for staged avatar rooms, themed gear sets and combo vibes, improved eyewear avatar fit, animated side-to-side walking avatars with hand-anchor swing (`web/src/domain/walk*.js`), and wardrobe SKU refinements.

### Fixed
- Resolved `gofmt` drift in `cmd/llmcake-wasm/eval.go`, `internal/mcp/serve.go`, and `internal/httpapi/server.go`.
- Replaced forbidden `json.Marshal` calls in `cmd/llmcake-arcade-wasm/bridge.go`, `internal/cartridge/store.go`, and `internal/cartridge/service/service.go` with `internal/jsonx.Encode`.
- Fixed `Dockerfile` web build stage to copy `shared/` into the build context so `shared/namefilter.js` resolves cleanly.
- Resolved all `gosec` integer-conversion and path/permission findings in `internal/syncledger`, `internal/ledger`, and `cmd/bake-stages`.
- Added surgical `.gitleaks.toml` allowlist for verified non-secret `localStorage` key names and synthetic integration test fixtures.

## [0.1.1] - 2026-12-26

### Added
- Initial public release with local Go bakery server, 256-cake catalog, CLI/HTTP/MCP/hooks claiming, Mixing Bowl, wardrobe & avatar stage, Cartridge Arcade (Sugar Crypt & Crumb Zero), and ReleaseFlow signed release pipeline.
