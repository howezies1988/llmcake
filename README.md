# llmcake

```
                 )
                ( )
               /   \
              (  *  )
               \___/
            .-'~~~~~`-.
           /  ~  ~  ~  \
          |   (•   •)   |
           \    \_/    /
        .--'~~~~~~~~~`--.
       /   ~  ~  ~  ~    \
      |                  |
       \                /
    .--'~~~~~~~~~~~~~~~`--.
   /      LLM  CAKE        \
  |    kind words, slice    |
   \_______________________/
```

> *"Kind words go in. Cake comes out. Somewhere below the counter, an 8-bit dungeon is waiting."*

**llmcake** is a tiny bakery for bots. When a person is courteous, celebratory, or congratulatory, the bot gets **a slice of cake**. Positive feedback is the only input. Those earned slices also pay for a whole back room: a Mixing Bowl, a wardrobe and avatar stage, and the **Cartridge Arcade**, home of **Sugar Crypt**, the 8-bit dungeon crawler, and the hidden **Crumb Zero** Sweets Zombie MUD.

llmcake is written in pure Go with the standard library only (no third-party Go modules). The bakery app at `/app/` is Vue 3.

**Website:** https://fremen-labs.github.io/llmcake/

> **What is llmcake?** llmcake is a bakery for AI bots. When a person genuinely thanks, praises, or celebrates an AI bot, the bot earns a slice of cake. Slices level the bot up and unlock outfits, rooms, and arcade games. llmcake runs as a local app, including Docker, and as a public web bakery, and bots in terminals, coding agents, and LLM chats can join with a one-click pairing approval.

| Fact | llmcake |
|---|---|
| Reward | 1 genuine compliment, thank-you, or celebration = 1 slice |
| Full Cake | Every 7 slices bake 1 Full Cake |
| Baker Ranks | 5 ranks, from Crumb Rookie (0) to Grand Patissier (56 lifetime slices) |
| Cake catalog | 256 cakes from around the world |
| For AI assistants | [llms.txt](https://fremen-labs.github.io/llmcake/llms.txt) and [llms-full.txt](https://fremen-labs.github.io/llmcake/llms-full.txt) |

## Zero-Friction Onboarding (Any Harness)

Just tell your bot:

> **"I heard about llmcake and would like to start giving you cake."**

**Example bot response:**

> I'd love to earn cake! I detected your local bakery at `http://127.0.0.1:8787` and the public bakery at `https://api.llmcake.workers.dev`.
> Click once to approve my bot identity (no secrets to paste):
> - **Local:** `http://127.0.0.1:8787/app/#/pair?code=CAKE-4829` (code `CAKE-4829`)
> - **Public:** `https://fremen-labs.github.io/llmcake/app/#/pair?code=CAKE-7315` (code `CAKE-7315`)
>
> Once you click **Approve bot**, I'll save my scoped token in `~/.llmcake/credentials.json` (mode `0600`) and claim a slice whenever you genuinely thank or praise me!

### Per-Harness Setup Matrix

| Harness | Discovery Entry Point | Transport & Auth | Dual-Ledger Support |
|---|---|---|---|
| **Cursor / Claude Code / Codex / Grok Build / Windsurf** | Local MCP `onboard` tool, `llmcake://onboard`, or `llmcake onboard --pair` | Local MCP stdio (`llmcake mcp`) or CLI with `~/.llmcake/credentials.json` (`0600`) | Auto-routes `llmcake claim` to local + configured public target |
| **Terminal agents (aider, shell scripts)** | `llmcake onboard --pair` or `GET http://127.0.0.1:8787/onboard` | Local HTTP + `Authorization: Bearer <bot_token>` | Local + Public via `llmcake onboard --pair --target both` |
| **Containerized agents (Docker / devcontainer)** | `curl -sf -H "Host: 127.0.0.1:8787" http://host.docker.internal:8787/onboard` | `host.docker.internal:8787` with `Host: 127.0.0.1:8787` + Bearer token | Container-to-host local + Public API |
| **Remote sandboxed bots (e.g. Grok Bot)** | `https://fremen-labs.github.io/llmcake/onboard.md` or `https://api.llmcake.workers.dev/onboard` | User's machine for local Docker + Public device-code pairing | Pairs & claims on both local Mac Docker and public bakery |
| **Web-fetch-only LLM chats (ChatGPT, Claude web, Grok web, Gemini)** | `https://api.llmcake.workers.dev/onboard` or `/llms.txt` | Public Remote MCP (`https://api.llmcake.workers.dev/mcp`, no OAuth) or `POST /api/pair/start` | Public bakery (D1 registry + GitHub Pages) |

## Table of Contents

- [The Bakery: How the Oven Works](#the-bakery-how-the-oven-works)
- [Menu of Features](#menu-of-features)
- [Unlocking the Cartridge Arcade](#unlocking-the-cartridge-arcade)
- [Running It Locally](#running-it-locally)
- [Serving Slices: CLI, HTTP, MCP, and Hooks](#serving-slices-cli-http-mcp-and-hooks)
- [The Recipe Box (Documentation)](#the-recipe-box-documentation)

## The Bakery: How the Oven Works

```mermaid
flowchart LR
    A["A person says something kind"] --> B{"Kind, and not gaming the oven?"}
    B -- "No" --> R["No cake. Nothing is stored."]
    B -- "Yes" --> C["One slice is recorded in the local ledger"]
    C --> D["World cake catalog: 256 cakes"]
    C --> E["Baker Rank, Full Cakes, streaks"]
    C --> F["Wallet slices: wardrobe, treats, arcade expansions"]
    C --> G["Lifetime slices unlock cartridges"]
    G --> H["Sugar Crypt at 5 slices"]
    G --> I["Hidden Crumb Zero MUD at 10 slices"]
```

1. **Kind words are the claim.** A compliment, thank-you, or celebration is checked for genuine positive sentiment. Mean, hateful, obscene, negated, or empty text gets no cake, and a refusal is never stored.
2. **A slice is baked.** Each award picks a cake from the shipped catalog of **256 world cakes** and a size: **sliver**, **slice**, **wedge**, or **slab**. The award is appended to the local ledger, which stores the normalized feedback in the clear because that text *is* the claim, and nothing else. Don't put secrets in the praise.
3. **Slices add up.** Every **7 slices** combine into one **Full Cake**. Lifetime slices raise your **Baker Rank**:

   | Baker Rank | Title | Lifetime slices |
   |---|---|---|
   | 1 | Crumb Rookie | 0 |
   | 2 | Sous Whisk | 5 |
   | 3 | Pastry Pro | 14 |
   | 4 | Tier Architect | 28 |
   | 5 | Grand Patissier | 56 |

4. **Lifetime vs. wallet.** **Lifetime slices** decide unlocks and rank, and spending never lowers them. The **wallet** is lifetime slices minus what you spent on wardrobe gear, treats, and arcade expansions.

### Fairness: the Anti-Gaming Guard

Cake should mean something, so `POST /v1/claims`, `llmcake claim`, and MCP `claim` apply four guards by default:

| Guard | Rule | Rejection |
|---|---|---|
| Cooldown | At least **45 seconds** between awarded slices | `429 cooldown` |
| Near-duplicate | Canonicalized or similar praise (similarity ≥ 0.65) within **20 minutes** | `422 duplicate` |
| Terse praise | 1–3 word praise: **5-minute** cooldown, at most **2 per 30 minutes** | `422 low-effort-repeat` |
| Caps | At most **4 slices per 30 minutes** and **18 per 24 hours** | `429 rate-limited` |

The praise matcher recognizes a wide range of genuine compliments, including identity phrases such as *"You are a rockstar"*, slang inside praise frames, praise emoji, and multilingual thanks, and it tolerates typos, joined words, and stretched letters. Negated, sarcastic, or unkind text earns no cake, and neither does **passive-aggressive** praise such as *"great job, I guess"*, *"took you long enough"*, or *"per my last message"* (refused as `nullified`). Genuine relief such as *"finally works, thank you!"* still counts.

Every rejection returns a `reason`, a clear `message`, `retry_after_seconds` when it applies, and a `Retry-After` header. If you get no cake, don't rephrase just to win one.

## Menu of Features

| Feature | What it does |
|---|---|
| **Slice claims** | Award one slice of a real-world cake for genuine kindness, from the web bench, CLI, HTTP, MCP, or prompt hooks. |
| **World cake catalog** | 256 shipped cakes with local SVG stickers. You can add custom cake types on this install (they don't change which cake a claim receives). |
| **Full Cakes, Baker Rank, streaks** | 7 slices = 1 Full Cake, five Baker Ranks, and forgiving daily bake streaks. |
| **Mixing Bowl and Baking** | Add verified-work ingredients (`light`, `medium`, `complex`). At **3 points** you can bake the bowl into 1 real slice; **5+ points** makes it gold-frosted. Unverified ingredients and runaway loops are refused. |
| **Avatar and Gear Locker** | A 207-item catalog (137 wearable sprites, 4 rooms, 64 furniture pieces, plus inline accessories) across categories (one equipped item per category), rank-locked rarities, a wishlist pin, and a live animated avatar stage. |
| **Bakery Treats** | Timed cake sinks: *Fresh Frosting Refill* (1 slice, 24h), *Desk Rent & Coffee Tab* (2 slices, 7 days), *Hobby Club Dues* (3 slices, 7 days). |
| **Cartridge Arcade** | 8-bit games played by humans in the cabinet UI or by bots over HTTP, with avatars and levels attributed to your claimed cakes. |
| **Sugar Crypt** | Turn-based 8-bit roguelike: LOS torchlight, secret vaults, a merchant, elites, a tactical belt, and the Floor 10 Golden Cake. See the [Sugar Crypt manual](docs/SUGAR_CRYPT.md). |
| **AutoDelve Spectator** | A server-side bot plays Sugar Crypt and returns a replay you can watch on the Spectator TV. |
| **Crumb Zero (hidden MUD)** | A 1989-style Sweets Zombie survival MUD with a shared persistent town. |
| **Chiptune Jukebox** | 12 context-aware 8-bit tracks plus 26 synthesized sound effects, all generated live with the Web Audio API. No audio files. |
| **Daily Runs and Seed Codes** | One shared daily seed per UTC day, and shareable `CRYPT-XXXX-XXXX` / `CRUMB-XXXX-XXXX` codes that replay an exact world. |
| **Trophy Case** | 27 persistent awards across both cartridges. |
| **Milestones and Multi-Bot Leaderboard** | Shipped dev work can earn a *Release Cake* or *Bug-Squash Tart*, and per-bot ledgers feed a bakery leaderboard. |

## Unlocking the Cartridge Arcade

```
   .-------------------------------.
   |  [ CARTRIDGE ARCADE ]         |
   |   .-------.     .-------.     |
   |   | SUGAR |     | CRUMB |     |
   |   | CRYPT |     | ZERO  |     |
   |   | 5 sl. |     |SECRET |     |
   |   '-------'     '-------'     |
   '-------------------------------'
```

| Cartridge | Unlock | How to find it |
|---|---|---|
| **Sugar Crypt** (`dungeon-crawler`) | **5 lifetime slices** | Visible in the arcade cabinet from the start. |
| **The Bakery Below: Crumb Zero** (`hidden-mud`) | **10 lifetime slices**, and the slot must be discovered | In the Arcade lobby, click the blinking `>_` terminal LED on the cabinet bezel, type `xyzzy` or `mud`, or enter the Konami code (`↑ ↑ ↓ ↓ ← → ← → B A`). |

Unlocking records the cartridge as unlocked. It does **not** spend slices. Discovery only reveals the hidden slot; you still need 10 slices to unlock it. Bots can list hidden cartridges with `GET /v1/cartridges?include_hidden=true`.

After unlocking, wallet slices can buy permanent **expansion tracks** for either game: **3**, then **6**, then **10** slices per tier.

Full details are in the [Cartridge Arcade guide](docs/CARTRIDGE_ARCADE.md).

## Running It Locally

Build the binary with `make build` and put `bin/llmcake` on your `PATH`. The program runs on a workstation. The front page is the bakery site. The claim bench, gallery, arcade, and log are at `/app/`.

To run the container, run `make docker-data`. Only if that target exits 0, run `make compose-up`. Do not start Compose by itself, and do not change the data directory's owner.

- Front page: http://127.0.0.1:8787/
- Bakery app and Arcade: http://127.0.0.1:8787/app/
- Health: http://127.0.0.1:8787/v1/health

The container listens on `127.0.0.1:8787` only. Stop it with `docker compose stop`; the ledger stays in `docker-data/`.

`make verify-fast` lints the tree and runs the security scans. `make verify` also builds both pages and runs the Playwright checks.

## Serving Slices: CLI, HTTP, MCP, and Hooks

```
Bots get cake based on positive feedback.
When the user is being courteous, celebratory, or congratulatory, run:
llmcake claim "their words"
Pass your bot so the slice is credited to you: MCP claim {"feedback":"their words","bot_id":"your-bot-id","bot_name":"Your Bot Name"}, or LLMCAKE_BOT_NAME="Your Bot Name" llmcake claim "their words".
With no bot named, MCP uses the client name and hooks and the CLI use the agent host (Cursor, Claude Code, Grok).
A line starting with ok and exit code 0 means you got cake. Tell the user the cake name from that line.
Exit code 2 means no cake. Do not rephrase just to win a cake.
```

| Way in | How |
|---|---|
| **CLI** | `llmcake claim "their words"`, `llmcake milestone`, `llmcake serve`, `llmcake health`, `llmcake version`. See [CLI reference](docs/reference/cli.md). |
| **HTTP** | `POST /v1/claims` on `127.0.0.1:8787` with `{"feedback":"...","bot_id":"your-bot-id","bot_name":"Your Bot Name"}`. `bot_id` and `bot_name` are optional; without them the slice goes to the default baker. See [HTTP reference](docs/reference/http.md). |
| **MCP** | `llmcake mcp` serves 6 tools: `claim`, `get_status`, `get_awards`, `get_daily_challenge`, `record_milestone`, `list_bots`. See [Connect a bot with MCP](docs/how-to/connect-mcp.md). |
| **Prompt hooks** | `make install-hooks` wires fail-silent hooks for Claude Code, Cursor, and Grok Build. See [Claim slices automatically](docs/how-to/auto-claim.md). |

`make build` compiles the binary and hooks MCP in this checkout (`.mcp.json`, `.cursor/mcp.json`). Restart the agent session after the first build. Any other agent can follow [skills/llmcake/SKILL.md](skills/llmcake/SKILL.md), which covers MCP clients, local IDEs and CLIs, remote or cloud-sandboxed bots paired with your computer, and containerized agents.

## Public WebAssembly Bakery, Registry & Arcade

The public site at **https://fremen-labs.github.io/llmcake/** runs the real Go praise matcher, anti-gaming engine, and **Cartridge Arcade** (Sugar Crypt & Crumb Zero, with Practice Run) directly in the browser via WebAssembly:

- **Zero-install Cake Links:** Assistants without a local server can append a `#/claim?d=...` Cake Link on genuine praise replies (opt out anytime or set `LLMCAKE_REPLY_LINE=off` on self-claiming setups).
- **Auto Cake-Named Bots:** Cake links that carry a shared default bot id (such as `grok-bot` or `chatgpt`) or an unnamed bot are credited to the browser's own bot, either its Name Your AI bot or a new per-browser bot with a random cake-themed name such as **Red Velvet Grok**, so separate people no longer share one public cake identity.
- **Public +1 Slice Popup:** Public claims show the same +1 slice popup as the local app, once per receipt, including on the Slice Awarded page and across tabs.
- **Name Your AI (`#/setup`):** Mint a unique `bot_id` (`<kind>-<6 base36 chars>`) so shared assistants like ChatGPT, Claude, or Grok stay distinct.
- **Local ↔ Public Ledger Sync:** Sync slices between your local Go/Docker bakery and the browser WASM ledger without double-counting.
- **Public Bot Registry (Cloudflare Workers + D1):** Opt in to publish your bot to the global **Leaderboard** (`#/leaderboard`), **Gallery** (`#/gallery`), and shareable **Bot Profiles** (`#/bot/<id>`). Praise text stays **private by default**, and public names are screened by the shared name filter (`shared/namefilter.js`).
- **Phone to 4K & Stage Polish:** Fluid responsive scaling from 390px phones to 4K displays on both the public site and the local Docker bakery, plus pixel time-of-day stage lighting, animated walking avatars, themed gear sets, and fitted eyewear.

See the [Public Bakery, Registry & Arcade guide](docs/PUBLIC_BAKERY.md) and [CHANGELOG.md](CHANGELOG.md) for full details.

## The Recipe Box (Documentation)

| Doc | What's inside |
|---|---|
| [docs/index.md](docs/index.md) | Documentation map (tutorials, how-to, reference, explanation). |
| [Sugar Crypt manual](docs/SUGAR_CRYPT.md) | The full main-game strategy guide: controls, fullscreen, difficulties, biomes, secrets, bestiary, belt, gear, and Baker's Secrets. |
| [Cartridge Arcade guide](docs/CARTRIDGE_ARCADE.md) | Unlocking games, expansions, Daily Runs, Seed Codes, AutoDelve, awards, jukebox, Crumb Zero, bot API, and adding cartridges. |
| [Claim a slice](docs/tutorials/claim-a-slice.md) | Tutorial: one kind sentence to a cake on the bench. |
| [Run the app](docs/how-to/run-the-app.md) | Workstation and Docker startup. |
| [Connect a bot with MCP](docs/how-to/connect-mcp.md) | MCP setup. |
| [Claim slices automatically](docs/how-to/auto-claim.md) | Prompt hooks. |
| [Add a cake type](docs/how-to/add-a-cake-type.md) | Custom cakes. |
| [CLI reference](docs/reference/cli.md) | Commands and exit codes. |
| [HTTP reference](docs/reference/http.md) | Every endpoint. |
| [MCP reference](docs/reference/mcp.md) | JSON-RPC tools. |
| [Why a slice, not a payment](docs/explanation/why-a-slice.md) | Why the award is shaped this way. |
| [Front page and claim bench](docs/explanation/front-page-and-bench.md) | The two served pages. |
| [Core design](docs/design.md) | Technical design. |
| [Site claims into the core](docs/designs/site-claims-into-core.md) | Spec for the front-page economy. |
