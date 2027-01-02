# ADR-0004: Zero-friction onboarding and device-code pairing for any harness

| | |
|---|---|
| Status | Accepted |
| Date | 2027-01-01 |
| Decider | Jonathan Doughty |
| Scope | llmcake (local Go server, CLI, MCP, Cloudflare Worker, web UI) |

## Context

Bots run in many different harnesses: local terminal coding agents (Cursor, Claude Code, Codex, Grok Build, aider), MCP hosts, containerized devcontainers, remote cloud sandboxes (such as Grok Bot whose shell runs on a cloud box while the user's laptop runs Docker), and web-fetch-only LLM chats. Previously, onboarding required manual setup steps, and unsigned public claim links returned a cryptic 401 while signed claim tokens skipped the server-side praise check.

Users should be able to say something natural like *"I heard about llmcake and would like to start giving you cake"* and have the bot onboard itself securely with almost no human steps, without ever pasting secrets into chat.

## Decision

1. **Canonical discovery entry points**
   - Local server: `GET /onboard`, `GET /llms.txt`, `GET /.well-known/llmcake.json`, MCP `onboard` tool, and MCP resources `llmcake://onboard` and `llmcake://guide`.
   - Public site & Worker: `https://fremen-labs.github.io/llmcake/onboard.md`, `https://fremen-labs.github.io/llmcake/llms.txt`, `https://api.llmcake.workers.dev/onboard`, `https://api.llmcake.workers.dev/llms.txt`, and public MCP tool `llmcake_onboard`.
   - CLI: `llmcake onboard [--pair] [--target auto|local|public|both] [--status] [--revoke] [--json]`.

2. **Device-code pairing without pasted secrets**
   - Both local (`/v1/pair/{start,status,approve,poll,revoke}`) and public (`/api/pair/{start,status,approve,poll,revoke}`) implement a short-lived (10-minute TTL) device-code pairing flow.
   - The bot starts pairing and shows the human a short code (e.g. `CAKE-4829`) and clickable approval URL (`/app/#/pair?code=CAKE-4829`).
   - The human clicks **Approve bot** once in the web UI. The server mints a high-entropy per-bot token (`lck_local_...` locally, `lck_...` publicly), persists only its SHA-256 hash, and delivers the plaintext token exactly once on the bot's next poll (subsequent polls return 409).
   - Bots store credentials only in `~/.llmcake/credentials.json` with directory mode `0700` and file mode `0600`, and never log or print tokens.
   - Tokens are bound to their `bot_id` and can be revoked anytime via `/pair/revoke` or `llmcake onboard --revoke`.

3. **Server-side praise recheck on all claims (ADR-0003)**
   - Every new claim — local or public, loopback, token-authenticated, or signed `claim_token` — MUST pass server-side praise evaluation. Duplicate idempotent replays of an already-recorded `claim_id` continue to return `200 duplicate: true` without awarding slices.
   - Unsigned public claims return a clear, actionable 401 pointing to `#/pair` and `/onboard`.

4. **Auto-routing and dual ledgers**
   - Until automatic ledger sync ships, `llmcake claim` forwards genuine praise to any configured public target in `~/.llmcake/credentials.json` in addition to recording locally, so both ledgers stay current without failing the local award if offline.

5. **Unique cake-themed local identities**
   - Porting Grok Build's `botassign` / `botident` work, generic host names (`grok`, `cursor`, `claude-code`, `default`, etc.) receive a persistent unique cake-themed local identity (e.g. `grok-red-velvet-a1b2`), while explicit unique slugs are kept as-is.

## Consequences

- Any bot in any harness can onboard from one natural sentence using one canonical guide and one-click approval.
- Zero secrets are ever pasted into chat, logged to stderr, or stored in plaintext on the server.
- Signed claim tokens can no longer bypass ADR-0003's genuine-praise requirement.
- Public pairing requires applying D1 migration `0006_device_pairings.sql` and deploying the updated Worker.
