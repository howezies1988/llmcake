# HTTP

The server binds loopback unless `LLMCAKE_BIND` names an exact opt-in host. Requests are served only when `Host` is `127.0.0.1`, `::1`, or `localhost`. The field list is the OpenAPI file [api/openapi.yaml](../../api/openapi.yaml).

| Method and path | Result |
|---|---|
| `POST /v1/claims` | Body `{"feedback":"..."}`. 201 awards a slice. The 201 body includes `control_mode` and `wallet`. Agent-Led claims also include a short `decision_prompt` with balance and at most three buys. `redecorate_hint` appears only when cadence and chance allow. Human Override claims omit `decision_prompt`. 422 `no-cake` refuses. Optional bot identity: `bot_id` and `bot_name` (aliases `botId`/`botName`, `bot` or `agent` as a string or `{id,name}`, `agent_id`/`agent_name`), or headers `X-Bot-Id`/`X-Bot-Name` (`X-LLMCake-Bot-Id`/`X-LLMCake-Bot-Name`). Ids are slugified; a name alone derives the id. Without identity the slice goes to the default baker. The 201 body echoes `bot_id`/`bot_name`, and the `claim` SSE event on `GET /v1/events` carries `bot_id`, `bot_name`, and `seq`. Claims appended by another process (CLI, MCP, hook) are announced on `/v1/events` within about a second. |
| `GET /v1/claims` | Local awards, newest first when `order=desc`. |
| `GET /v1/cakes` | Shipped catalog plus cakes added on this install. |
| `POST /v1/cakes` | Add one cake type. See [Add a cake type](../how-to/add-a-cake-type.md). |
| `GET /v1/cakes/{id}` | One cake. |
| `GET /v1/cakes/{id}/svg` | Local SVG. No cake name in the markup. |
| `GET /v1/balance` | Awarded slices, spend, balance, weekly Full Cake rollup (`slices_per_cake`, `full_cakes`, `cake_progress`), Baker Rank progression (`baker_rank`, `baker_rank_title`, `next_rank_slices`), and forgiving daily bake streaks (`streak_days`, `best_streak_days`). |
| `GET /v1/gear` | Categorized wardrobe catalog (`category`, `rarity`, `min_rank`, `price`/`cost`, `owned`, `equipped`, optional overlay `url`), including overlay-library SKUs that are not in the original shop list, plus rooms and furniture, `wishlist_id`, optional timed `treats` (Bakery Sinks), the combo catalog, `combo_progress`, `completed_combos`, `owned_ids`, `equipped_ids`, `control_mode` (`agent_led` or `human_override`), and `purchases` with `decided_by`. Hats and eyewear occupy separate slots so an outfit combo can be worn at once. Furniture stacks. |
| `POST /v1/gear/mode` | Body `{"mode":"agent_led"}` or `{"mode":"human_override"}`, optional `bot_id`. Sets who decides wardrobe purchases. New bots default to `agent_led`. Human HTTP buys require Human Override. |
| `POST /v1/gear/lock` | Body `{"locked":true|false}`, optional `bot_id`. Locks or unlocks the room and look. A locked look suppresses `redecorate_hint` and refuses agent redecorate. |
| `POST /v1/gear/redecorate` | Body optional `theme`, `items`, `stage`, `bot_id`. Equips owned items at cost 0 and records a ledger row with `decided_by`. 409 `look-locked` or `human-override` when the agent cannot change the room. |
| `GET /v1/gear/combos` | Declarative combo catalog (`id`, `name`, `kind`, `items`, `require`, `room_affinity`, `reward`). No ownership state. |
| `GET /v1/gear/catalog` | Shop metadata, avatar slots, slot item ids, and allowlisted palette. No ownership state. |
| `GET /v1/gear/manifest` | Sanitized local overlay catalog (`sku`, `label`, `slot`, `url`, `scale`, `offset_x`, `offset_y`, `rotation_deg`). |
| `GET /v1/gear/{slot}/{filename}` | Embedded overlay PNG. `slot` is `head`, `eyewear`, `neck`, `hand`, or `feet`. Same PNG headers as portraits. 400 for a bad slot, traversal, or non-`.png` name. 404 for an unknown SKU. |
| `GET /v1/stages/manifest` | Baked room plates (`id`, `label`, optional `url`), furniture sprites (`id`, `label`, `url`, `width`, `height`, `rooms`, `x`, `y`, optional percent `slots`), and room `layouts` with plate datums and the default avatar stand. Each piece has a fixed slot in its rooms. Raw tileset sheets are not served. |
| `GET /v1/stages/furniture/{id}` | Embedded furniture PNG. Same PNG headers as portraits. 400 for a bad id. 404 for an unknown id. |
| `GET /v1/stages/{id}` | Embedded stage PNG (`living_room`, `kitchen`, `bedroom`, or `bathroom`, with or without `.png`). Same PNG headers as portraits. 400 for a bad id. 404 for `none` or an unknown id. |
| `GET /v1/avatar/options` | Slots, owned unlocked item ids, palette, vendored character ids with optional sprite metadata, `anchor_offsets` (`dx`, `dy`, `scale`), idle-median `bounds`, `bounds_source`, owned `stages` plus `none`, furniture catalog, room `layouts`, and the current avatar. |
| `GET /v1/avatar/state` | Live stage snapshot: current character, animation metadata, resolved `anchor_offsets`, `bounds`, `bounds_source`, slice ledger (`lifetime_slices`, `balance_slices`, `full_cakes`, `baker_rank`, `last_seq`), active treats, equipped chips (including overlay `url`, `anchor`, `scale`, `offset_x`, `offset_y`, `rotation_deg` when a PNG mapping exists), `stage`, optional `stage_url`, equipped `furniture`, optional `stage_layout`, `owned_ids`, `equipped_ids`, the combo catalog, `completed_combos`, and `state_hash`. No install id, feedback, or cake names. |
| `GET /v1/avatar/events` | Server-Sent Events for the live avatar stage. Same `event: update` feed and 25s keepalive as `GET /v1/events`. |
| `GET /v1/avatar.svg` | Current avatar as `image/svg+xml` with CSP `default-src 'none'`. |
| `GET /v1/avatar.png` | Current vendored portrait as `image/png` with CSP `default-src 'none'`. Missing portrait bytes fall back to the SVG compositor with the same CSP, `nosniff`, and `no-store` headers. |
| `GET /v1/avatar/sprite.png` | Current character sprite sheet. Query `action=idle|celebrate|floss|shuffle|victory` (default `idle`). Same PNG headers. 400 if the clip is unknown. Missing emote bytes fall back to `celebrate`, then `idle`. |
| `GET /v1/avatar/portraits/{id}` | One vendored portrait by manifest id (`aesthetica` or `aesthetica.png`). Same PNG headers. Does not change the current avatar. 404 for an unknown id. |
| `GET /v1/avatar/sprites/{id}/{clip}` | One offline-baked sprite sheet (`idle`, `celebrate`, `floss`, `shuffle`, or `victory`, with or without `.png`). Same PNG headers. 400 for an unknown clip. 404 for an unknown id. Missing emote bytes fall back to `celebrate`, then `idle`. |
| `PATCH /v1/avatar` | Partial avatar body. Omitted fields keep the current value. `""` in an equipped slot clears it. `stage` is `none` or an owned room (`living_room`, `kitchen`, `bedroom`, or `bathroom`). Rooms and furniture are bought with `POST /v1/gear/{id}` like other shop items. 200 returns the saved state. 400 for unknown keys or unknown `character`. 422 `invalid` for unowned items, bad slots, off-palette colors, an unknown stage, or an unowned room. 409 `rank-locked` if Baker Rank is too low. Default `character` is SHA-256(`llmcake-avatar:` \|\| raw install id), first 8 bytes as big-endian uint64, modulo the lexicographically sorted manifest ids. Default `stage` is `none`. |
| `POST /v1/gear/{id}` | Body `{"equip":true|false}`. 201 on purchase or toggle. A new purchase also returns `cost`, `balance`, `decided_by`, `purchase_url`, and `reply_line`. 409 `rank-locked` if Baker Rank is below `min_rank`. 409 `agent-led` if Human Override is off. 422 `insufficient` if the install cannot pay. |
| `POST /v1/gear/buy` | Body `{"item_id":"..."}`. Purchases and equips an item (same status codes and CSRF checks as `POST /v1/gear/{id}`). |
| `POST /v1/gear/wishlist` | Body `{"item_id":"..."}` (empty string clears pin). 200 returns `{"wishlist_id":"..."}`. |
| `POST /v1/gear/treat` | Body `{"treat_id":"frosting-refill"|"studio-tab"|"hobby-club"}`. 201 activates or extends a timed Bakery Treat (Cake Sink) using an atomic slice balance check. 402 `insufficient-slices` if balance is too low. |
| `GET /v1/bowl` | Current verified-work Mixing Bowl: `ingredients`, `counts` (`flour`, `sugar_eggs`, `frosting`), `points`, `bake_threshold` (`3`), `ready_to_bake`, `golden_candle`, and predicted `slice_quality` (`light`, `solid`, `gold-frosted`). |
| `POST /v1/bowl/ingredients` | Body `{"tier":"light"|"medium"|"complex","gate":"tests-green","verified":true,"efficient":false,"looped":false,"note":"..."}`. 201 adds verified ingredients (capped at 32 entries). 422 `unverified` if `verified` is false; 422 `runaway-loop` if `looped` is true. |
| `POST /v1/bowl/bake` | Bakes the Mixing Bowl once `points >= 3`: atomically awards 1 real cake slice into the ledger, resets the bowl, and returns 201 with `claim`, `slice_quality`, `points`, `golden_candle`, `balance`, and `bowl`. 409 `bowl-not-ready` if under threshold. |
| `GET /v1/feed` | The local claim log. Same body as `GET /v1/claims`. |
| `GET /v1/events` | Server-Sent Events (`text/event-stream`) live feed. Emits `event: update` with `{"kind":"claim"|"bowl"|"gear"|"treat","cake_name":...}` on mutations and `: ping` keepalives every 25s (capped at 32 subscribers). |
| `GET /v1/cartridges` | Cartridge Arcade catalog: unlock progress, slices earned, wallet balance, expansions, and avatar presets. Hidden cartridges appear only with `?include_hidden=true`. |
| `POST /v1/cartridges/{id}/unlock` | Unlock a cartridge once lifetime slices reach its threshold (Sugar Crypt 5, Crumb Zero 10). Spends nothing. 402 `insufficient-slices` if too early. |
| `POST /v1/cartridges/{id}/expand` | Body `{"upgrade":"<track>"}`. Spend wallet slices on the next tier of an expansion track (3, then 6, then 10). 402 `insufficient-slices` if the wallet is short. |
| `POST /v1/cartridges/{id}/sessions` | Start a session. Optional `player_name`, `avatar_id`, `bot_id`, `seed_code` (`CRYPT-XXXX-XXXX` / `CRUMB-XXXX-XXXX`), `daily`, and for Sugar Crypt `difficulty` (`casual`, `standard`, `nightmare`, `burnt_batch`) or `hardcore`. 403 `cartridge-locked` if locked. Optional `tz` (query parameter or JSON field): IANA timezone such as `America/New_York`; the daily seed and attempt tracking use that local date. Missing or invalid values fall back to UTC. Responses include `next_reset_at` (RFC3339) and `reset_tz`. |
| `GET /v1/cartridges/{id}/sessions/{sessionId}` | Current session state. Sugar Crypt tiles and entities that are neither explored nor visible are hidden by fog of war. Accepts optional `tz` and returns `next_reset_at` and `reset_tz`. |
| `POST /v1/cartridges/{id}/sessions/{sessionId}/actions` | One turn or command: `{"type":"move","dir":"e"}` in Sugar Crypt, `{"command":"look"}` in Crumb Zero. Crumb Zero `look` is free, and better weapons are equipped automatically. Accepts optional `tz` (query parameter or JSON field) and returns `next_reset_at` and `reset_tz`. |
| `GET /v1/cartridges/{id}/leaderboard` | Top scores for a cartridge. |
| `GET /v1/cartridges/awards` | The 27-award Arcade Trophy Case with progress and lifetime stats. |
| `GET /v1/cartridges/daily` | Today's Daily Seeded Challenge codes in the player's local timezone and ranked daily leaderboards for both cartridges. Optional query parameter `tz`: IANA timezone such as `America/New_York`. Missing or invalid values fall back to UTC. Response includes `next_reset_at` (RFC3339) and `reset_tz`. |
| `GET /v1/cartridges/dungeon-crawler/notes` | Sugar Crypt floor notes (`?floor=N`). |
| `POST /v1/cartridges/dungeon-crawler/notes` | Etch a sanitized Dark Souls-style floor note. |
| `POST /v1/cartridges/dungeon-crawler/auto-delve` | Run the server-side Auto-Delve bot and return a Spectator Replay. Optional `daily`, `hardcore`, `difficulty`, `max_turns` (default 96). Optional `tz` (query parameter or JSON field) selects the local date for daily runs; defaults to UTC. |
| `GET /v1/bots` | Multi-Bot Bakery Leaderboard: per-bot slices earned (`slices`), slices spent on wardrobe and arcade expansions (`spent`), balance, trophies, milestones, and best scores. |
| `GET /v1/milestones` | Verified engineering milestones (Release Cakes and Bug-Squash Tarts). |
| `POST /v1/milestones` | Record a `release_cake` or `bug_squash_tart` milestone. 409 `duplicate-milestone` for repeats; 429 `daily-cap` after 6 per UTC day. |
| `POST /v1/dev/grant` | Local-developer grant of 1000 slices. Present only when the server was started with `LLMCAKE_DEV=1`. Otherwise 404. Same JSON and CSRF checks as other writes. 201 returns `slices` and `lifetime`. |
| `GET /v1/health` | `{"ok":true}`. |
| `GET /` | Front page. |
| `GET /avatars` | Avatar library page. |
| `GET /app/` | Claim bench and living cake wardrobe. |
| `GET /app/avatars` | Avatar library on the claim bench. |
| `GET /app/avatar` | Live animated avatar stage. |

Refusal tokens include `empty`, `too-long`, `no-positive-phrase`, `negated`, `nullified`, `invalid-characters`, and `not-kind`. The bench maps those tokens to sentences. Unknown failures use "The cake did not go through. Try again."

All write `POST` and `PATCH` endpoints enforce `Content-Type: application/json`, `Sec-Fetch-Site` (rejecting `cross-site` with 403), and loopback `Origin` checks.

The front page and `/app/` read balance, gear, and feed from these routes. A failed fetch does not invent a balance.
