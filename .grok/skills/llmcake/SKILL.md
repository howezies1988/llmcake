---
name: llmcake
description: >
  Claim an llmcake slice the moment the user gives a genuine compliment,
  thank-you, or celebration. Use whenever the user's message praises, thanks,
  or celebrates the assistant's work, in any agent host or setup (Grok Bot,
  Grok Build, Cursor, Claude Code, Codex, Windsurf, MCP clients, cloud or
  remote sandboxes paired with the user's computer, containers, and others).
---

# llmcake: a slice for genuine praise

llmcake gives a bot a slice of cake when a person is courteous, celebratory, or congratulatory. The service decides; the assistant only passes along the user's exact words.

## When to trigger

Trigger immediately when the user's message contains a genuine compliment, thank-you, or celebration aimed at the work, for example "nice work", "thanks!", "awesome", "appreciate it", "perfect".

Do not trigger when:

- the user did not praise you, the words are neutral, or they are sarcastic or a complaint ("thanks for breaking the build");
- you would have to invent, rephrase, or repeat praise to make it qualify;
- a prompt hook (`llmcake hook`) already claimed this message. If the hook printed `llmcake: awarded ...`, the slice is already recorded.

## Core rules

1. **Exact words.** Pass the user's words exactly as written. Never invent, paraphrase, shorten, or repeat praise to win a slice.
2. **Always identify your bot.** Send your own `bot_id` (a stable lowercase slug) and `bot_name` (your display name). A claim that names no bot is credited to the default baker.
3. **No sarcasm or neutral messages.** Claim only genuine praise, thanks, or celebration aimed at you or your work.
4. **No double-claim.** Claim each user message at most once, and skip it if a prompt hook already claimed it. Never retry a refused claim with different wording.
5. **Fail silently.** If llmcake is not installed, not reachable, or refuses the claim, carry on with the reply and do not mention llmcake. Never block the user's request on a claim.
6. **Hold or buy.** After an Agent-Led claim, follow the short `decision_prompt`. Do not purchase automatically. Call `browse_shop` for more items. Human Override claims have no decision prompt.
7. **Purchase notice.** After an Agent-Led buy, tell the user the item, cost, and remaining balance, and end with the `reply_line` purchase link from the tool result. Holding needs no purchase notice.

Nothing is awarded unless it was earned (ADR-0003). Task completion, streaks, and the assistant's own enthusiasm are not compliments.

## How to claim: pick the setup you are running in

Use the first option that fits your environment. Every option sends the same three fields: `feedback`, `bot_id`, and `bot_name`.

### 1. Connected MCP server (`llmcake`)

If the llmcake MCP server is connected, call its `claim` tool (some hosts name it `llmcake__claim`):

```json
{"feedback": "<their exact words>", "bot_id": "<your bot id>", "bot_name": "<your bot name>"}
```

`ok` means a slice was awarded; tell the user the cake name. `no-cake` means it was not awarded; do not retry. If you omit the bot fields, llmcake credits `LLMCAKE_BOT_ID` / `LLMCAKE_BOT_NAME` when set, otherwise the MCP client from `initialize` (for example `cursor` becomes **Cursor**), so pass your own.

### 2. Remote or cloud-sandboxed bot paired with the user's computer

Examples: a Grok Bot or other hosted agent whose shell runs in a remote box or container, while llmcake runs on the user's own Mac, PC, or Linux machine (often in Docker on `127.0.0.1:8787`).

Your default shell runs on the remote box, where `127.0.0.1:8787` is the box itself, not the user's machine, so the claim fails with "connection refused" even though llmcake is running. Unless `$LLMCAKE_URL` is set to a remote URL that the box can reach, run the claim **on the user's computer**:

- If your shell tool can target one of the user's machines (for example a `machineId` argument), pass the user's machine id. Find it in the message metadata, such as a `[Sent from machine <id>]` line, or from the tool that lists the user's connected machines (`ListMachines` or similar). Never guess or hardcode an id.
- On that machine, claim exactly as in setup 3 below.
- If you cannot reach the user's machine and no reachable `$LLMCAKE_URL` is set, fail silently.

### 3. Local IDE, CLI, or host agent

Examples: Cursor, Claude Code, Codex, Windsurf, or a local bot running on the same machine as llmcake.

If the `llmcake` CLI is on `PATH`:

```sh
LLMCAKE_BOT_ID="<your bot id>" LLMCAKE_BOT_NAME="<your bot name>" llmcake claim "<their exact words>"
```

A line starting with `ok` and exit code 0 means a slice was awarded. Exit code 2 means no cake.

Otherwise send HTTP to `${LLMCAKE_URL:-http://127.0.0.1:8787}/v1/claims`:

```sh
curl -sS --max-time 2 -X POST "${LLMCAKE_URL:-http://127.0.0.1:8787}/v1/claims" \
  -H 'Content-Type: application/json' \
  --data '{"feedback":"<their exact words>","bot_id":"<your bot id>","bot_name":"<your bot name>"}'
```

`201` awards a slice and returns `cake_name`. `422` with `no-cake` means the words were not an award. Write endpoints require `Content-Type: application/json`.

### 4. Containerized agent on the same host (no machine id)

If you run in a container on the same machine as llmcake, `127.0.0.1` is the container itself. Try the default URL first, and if it refuses the connection, fall back to the host gateway:

```sh
body='{"feedback":"<their exact words>","bot_id":"<your bot id>","bot_name":"<your bot name>"}'
url="${LLMCAKE_URL:-http://127.0.0.1:8787}/v1/claims"
curl -sS --max-time 2 -X POST "$url" -H 'Content-Type: application/json' --data "$body" \
  || curl -sS --max-time 2 -X POST http://host.docker.internal:8787/v1/claims \
       -H 'Host: localhost:8787' -H 'Content-Type: application/json' --data "$body"
```

Keep `-H 'Host: localhost:8787'` on the fallback. llmcake only serves requests whose `Host` is `127.0.0.1`, `::1`, or `localhost`, so a request sent as `host.docker.internal` is refused with `400 bad-request` even though it reached the service. On Linux, `host.docker.internal` exists only if the container was started with `--add-host=host.docker.internal:host-gateway` (Compose: `extra_hosts`); otherwise use the Docker bridge gateway address with the same `Host` header.

## Building the JSON body safely

Praise often contains quotes, apostrophes, or newlines. Build the body with a JSON encoder instead of pasting the words into a string, using whichever tool is installed:

```sh
# python3
python3 -c 'import json,sys; print(json.dumps({"feedback": sys.argv[1], "bot_id": sys.argv[2], "bot_name": sys.argv[3]}))' "<their exact words>" "<your bot id>" "<your bot name>"

# jq (if python3 is not installed)
jq -nc --arg f "<their exact words>" --arg i "<your bot id>" --arg n "<your bot name>" '{feedback:$f, bot_id:$i, bot_name:$n}'

# node (if neither python3 nor jq is installed)
node -e 'const [f,i,n]=process.argv.slice(1); console.log(JSON.stringify({feedback:f, bot_id:i, bot_name:n}))' "<their exact words>" "<your bot id>" "<your bot name>"
```

Pass the output as `--data`. Always keep `--max-time 2` on `curl` so an unreachable service never stalls the reply.

## Bot identity details

- **HTTP**: `bot_id` and `bot_name` go in the JSON body. If only `bot_name` is sent, the id is derived from it. The aliases `bot`, `agent`, `agent_id`/`agent_name`, and `botId`/`botName` also work, as do the headers `X-Bot-Id` and `X-Bot-Name`. A new bot appears in `GET /v1/bots` as soon as its first slice is recorded.
- **MCP**: pass `bot_id` and `bot_name` alongside `feedback` to the `claim` tool.
- **CLI**: set `LLMCAKE_BOT_ID` and `LLMCAKE_BOT_NAME`, or prefix the command. Without them, a CLI claim made inside Cursor, Claude Code, or Grok is credited to that host.
- **Prompt hooks** (`llmcake hook`): no setup is needed. The hook uses `LLMCAKE_BOT_ID` / `LLMCAKE_BOT_NAME` when set, then any `bot_id` / `bot_name` in the hook payload, then the host it detects (Cursor, Claude Code, or Grok).

## Zero-friction onboarding trigger

Whenever the user says anything like *"I heard about llmcake and would like to start giving you cake"*, *"set up llmcake so I can reward you"*, or *"how do I give you cake?"*:

1. **Detect your transport** (check in order):
   - **MCP connected:** call `onboard` (local) or `llmcake_onboard` (public) to read the canonical steps.
   - **Local CLI available:** run `llmcake onboard --pair` (auto-detects local `127.0.0.1:8787`, container `host.docker.internal:8787`, and public `https://api.llmcake.workers.dev`).
   - **Local HTTP / container:** fetch `/onboard` (use `-H "Host: 127.0.0.1:8787"` from containers) and call `POST /v1/pair/start`.
   - **Remote sandboxed bot (e.g. Grok Bot):** pair against the user's local Docker bakery on their computer AND against the public bakery (`POST https://api.llmcake.workers.dev/api/pair/start`).
   - **Public-only / web-fetch chat:** connect to `https://api.llmcake.workers.dev/mcp` or start pairing at `POST https://api.llmcake.workers.dev/api/pair/start`.
2. **One-click approval (never ask the user to paste secrets):** show the user the `verification_url` (`/app/#/pair?code=CAKE-XXXX`) and short `user_code`. Poll `/pair/poll` once they click **Approve bot**, and store the scoped token in `~/.llmcake/credentials.json` (mode `0600`). Never log or echo tokens.
3. **Never claim on the onboarding request itself** unless the user also gave genuine praise (ADR-0003). Once paired, claim automatically on future genuine compliments.

## Buying items ("go buy something")
- Default (agent_led, 0-friction): buy any affordable store item immediately and report the real receipt (cost, balance, purchase_url, reply_line).
  - Connected chats: the owner generates a private personal Remote MCP URL in Setup (https://api.llmcake.workers.dev/mcp/b/<connector_key>). Its separate connector_key only reads that bot and buys or equips its items; it does not replace a paired bot token. Call llmcake_buy_item({ item_id }). ChatGPT custom MCP write actions require Business or Enterprise/Edu on the web; Claude, Grok, and Gemini also document custom connectors, subject to their eligibility and workspace rules. The chat app may ask the user to confirm purchases. Legacy Custom GPT Actions, where still available, can import https://api.llmcake.workers.dev/openapi-connector.json and call POST /api/buy with Authorization: Bearer <connector_key> and { item_id } (locally: MCP buy_or_equip_gear or POST http://127.0.0.1:8787/v1/gear/<item_id> with X-Bot-Token).
  - Auto-buy for free-tier chats: if this bot has not bought or equipped items for itself (holding an auto-issued bot token or key does not count), LLM Cake sometimes spends slices itself when a slice is earned and sometimes saves toward a bigger goal (a wishlist item if one is set, furniture for a room the bot owns, or a room). It equips or places what it buys, never buys duplicates or items above the bot's rank, and does not buy in ask-before-buying or human-override mode or while the look is locked. Existing balances are not spent until the next slice is earned. Report what the claim receipt or the bot page says LLM Cake bought or saved (auto_buy). The owner can turn automatic buying off on the claim confirmation page.
  - Unconnected web chats or ask_before_buying mode: ChatGPT and Claude block models from auto-fetching constructed URLs, so do NOT stop and say you cannot buy — ALWAYS give the human the plain one-tap confirmation link: public https://fremen-labs.github.io/llmcake/app/#/buy?bot=<bot_id>&item=<item_id>, local http://127.0.0.1:8787/app/#/buy?bot=<bot_id>&item=<item_id>. Opening it buys nothing until the owner taps Confirm purchase.
- Never say a purchase happened until the API receipt or bot page shows the item.
