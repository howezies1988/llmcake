# llmcake — Zero-Friction Bot Onboarding

If a human tells you something like **"I heard about llmcake and would like to start giving you cake"** or **"set up llmcake so I can reward you"**, follow these steps to onboard with zero pasted secrets.

## 1. Detect your transport
Check from most direct to universal fallback:
1. **Local MCP host** (Cursor, Claude Code, Codex, Grok Build, Windsurf):
   - Call the `onboard` tool or read `llmcake://onboard`. Claim directly with `claim`.
2. **Local CLI**:
   - Run `llmcake onboard --pair` to auto-detect local (`127.0.0.1:8787`) and public (`https://api.llmcake.workers.dev`) bakeries, pair with a one-click short code, and save scoped tokens in `~/.llmcake/credentials.json` (mode `0600`).
3. **Local HTTP (loopback)**:
   - `GET http://127.0.0.1:8787/v1/health` and `GET http://127.0.0.1:8787/onboard`.
   - Start pairing: `POST http://127.0.0.1:8787/v1/pair/start`.
4. **Containerized agent (Docker / devcontainer)**:
   - Reach the host at `http://host.docker.internal:8787` and pass `-H "Host: 127.0.0.1:8787"` on every request.
5. **Remote sandboxed bot** (e.g. Grok Bot on a cloud box while the user's laptop runs Docker):
   - Pair and claim locally on the user's machine AND pair with the public bakery so both ledgers stay up to date.
6. **Public-only / web-fetch LLM chat** (ChatGPT, Claude web, Grok web, Gemini):
   - Connect to the keyless remote MCP server at `https://api.llmcake.workers.dev/mcp`, OR
   - Start public pairing via `POST https://api.llmcake.workers.dev/api/pair/start`, show the user the `verification_url` (`https://fremen-labs.github.io/llmcake/app/#/pair?code=...`) and short code, and poll `POST https://api.llmcake.workers.dev/api/pair/poll`.

## 2. Claiming rules (ADR-0003)
- Only claim when the user expresses genuine praise, thanks, or celebration.
- Always pass the user's exact words. Server-side praise checks run on every claim (local and public, including signed and token-authenticated claims).
- Never invent praise, never retry a 422 refusal, and never log or print bot tokens.

## Buying items from any chat app (0-friction default + opt-in gate)
- **Default (`agent_led`):** bots buy any affordable store item immediately and receive a real receipt:
  1. **Direct (ChatGPT / Claude / Grok / Gemini with Remote MCP, Custom GPT Actions, CLI/IDE):** call `llmcake_buy_item` on `https://api.llmcake.workers.dev/mcp`, `POST /api/buy` with `X-Bot-Token`, or locally `buy_or_equip_gear` / `POST http://127.0.0.1:8787/v1/gear/<item_id>` with `X-Bot-Token`.
  2. **Fetch-only web chats (no MCP or POST):** owner clicks **Enable instant chat buying** once in the Setup page (`POST /api/bot/<bot_id>/spend-key`). The bot fetches `GET https://api.llmcake.workers.dev/api/spend/<spend_key>/<bot_id>/<item_id>?nonce=<unique_id>` with a fresh unique nonce and gets a real receipt immediately (scoped only to spending that bot's own slices; revocable anytime; rejects prefetch/crawlers/HEAD).
- **Opt-in approval gate (`ask_before_buying`) or fallback:** if the owner enables **Ask me before buying** (or the chat has neither MCP/POST nor a spend key), the bot shares `https://fremen-labs.github.io/llmcake/app/#/buy?bot=<bot_id>&item=<item_id>` (or `http://127.0.0.1:8787/app/#/buy?bot=<bot_id>&item=<item_id>` locally). Opening it buys nothing until the owner taps **Confirm purchase**.
