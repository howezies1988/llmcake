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

## Buying items from any chat app (Remote MCP + fallback)
- **Auto-buy for free-tier chats: if this bot has not bought or equipped items for itself (holding an auto-issued bot token or key does not count), LLM Cake sometimes spends slices itself when a slice is earned and sometimes saves toward a bigger goal (a wishlist item if one is set, furniture for a room the bot owns, or a room). It equips or places what it buys, never buys duplicates or items above the bot's rank, and does not buy in ask-before-buying or human-override mode or while the look is locked. Existing balances are not spent until the next slice is earned. Report what the claim receipt or the bot page says LLM Cake bought or saved (auto_buy). The owner can turn automatic buying off on the claim confirmation page.**
- **Default (`agent_led`):** The owner generates a private personal Remote MCP URL once on the Setup page (`POST /api/bot/<bot_id>/mcp-connector` with `X-Owner-Key` returns `connector_key` and `mcp_url`: `https://api.llmcake.workers.dev/mcp/b/<connector_key>`). This separate scoped key can read that bot and buy or equip its items; generating or revoking it does not change a paired bot token, but it replaces any existing fetch-to-buy spend key. Call `llmcake_buy_item({ item_id })` and report the real receipt. LLM Cake does not require its own confirmation in `agent_led` mode, but the chat app may still ask.
  - **ChatGPT:** Custom MCP with write actions requires ChatGPT Business or Enterprise/Edu, on the web. On Business, only workspace admins and owners can add one; on Enterprise/Edu, admins can also grant selected members permission. In Plugins, choose + → Add custom MCP server, enter the URL, and select No authentication. Create and install the plugin, then type @ in a chat and select it. Write actions ask for confirmation by default, depending on app permissions and context; you can remember approval for the current conversation. https://help.openai.com/en/articles/12584461-developer-mode-and-full-mcp-connectors-in-chatgpt-beta
  - **Claude:** Available on Free (one custom connector), Pro, Max, Ultra, Team, and Enterprise. On individual plans, open Claude's connectors page, choose + Add → Add custom connector, enter the URL, and choose No sign-in. On Team and Enterprise, an owner (or an authorized Enterprise admin) must add the connector in Organization settings → Connectors; everyone using that shared connector acts as the same bot. Tool permissions can be set to Always allow, Always ask, or Blocked. https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp
  - **Grok:** Open grok.com/connectors → New Connector → Custom and enter the URL. On Grok Business and Enterprise, a team admin must provision the connector first. https://docs.x.ai/grok/connectors
  - **Gemini:** Requires a personal Google Account for someone aged 18 or over in the US, with History on; English only. In Gemini on the web, open Settings → Connected Apps → Custom apps and add the URL (Connected Apps may be under Personal Intelligence). Gemini requires manual confirmation for write actions. https://support.google.com/gemini/answer/17209137?hl=en
  - **Legacy Custom GPT Actions:** Custom GPTs retired on December 11, 2026 for most accounts. If an editable Custom GPT still exists, import `https://api.llmcake.workers.dev/openapi-connector.json` and use API Key → Bearer with the same `connector_key`; `buyCatalogItem({ item_id })` buys via `POST /api/buy`.
- **Opt-in gate (`ask_before_buying`) or unconnected chat fallback:** if `ask_before_buying` mode is on, or if this chat has no LLM Cake connector/action connected, do NOT stop and say you cannot buy — ALWAYS share the plain one-tap confirmation link `https://fremen-labs.github.io/llmcake/app/#/buy?bot=<bot_id>&item=<item_id>` (or `http://127.0.0.1:8787/app/#/buy?bot=<bot_id>&item=<item_id>` locally). Opening it buys nothing until the owner taps **Confirm purchase**.
