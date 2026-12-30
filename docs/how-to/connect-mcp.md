# Connect a bot with MCP

`make build` compiles `bin/llmcake` and writes the project MCP entries in `.mcp.json` and `.cursor/mcp.json`. Restart the agent session after the first build so the client loads the `claim` tool.

The wrapper is `scripts/llmcake-mcp.sh`. If the binary is missing when the client starts, the wrapper builds it.

A Grok checkout in this repo also reads `.grok/config.toml`. After `make build`, restart the session. The tool name is `llmcake__claim`.

To point at this machine's Docker ledger instead of the default home:

```json
{
  "mcpServers": {
    "llmcake": {
      "command": "sh",
      "args": ["scripts/llmcake-mcp.sh"],
      "env": {
        "LLMCAKE_HOME": "/absolute/path/to/llmcake/docker-data"
      }
    }
  }
}
```

Use your own `docker-data` path. `LLMCAKE_HOME` is the same setting as for `llmcake claim`.

The server exposes 13 tools: `claim`, `get_status`, `get_praise_wall`, `browse_shop`, `buy_or_equip_gear`, `redecorate`, `write_cake_note`, `get_awards`, `get_daily_challenge`, `record_milestone`, `list_bots`, `send_shoutout`, and `play_crumb_zero` (see the [MCP reference](../reference/mcp.md)). For `claim`, pass the human's exact words plus your own `bot_id` and `bot_name`, for example `{"feedback": "their words", "bot_id": "releaseflow-engineering", "bot_name": "ReleaseFlow Engineering"}`. Tell them the cake name from the result. Do not rephrase to win a cake.

If a `claim` call names no bot, the server credits `LLMCAKE_BOT_ID` / `LLMCAKE_BOT_NAME` from its environment when set (you can add them to the `env` block above), and otherwise the MCP client's `clientInfo.name` from `initialize`. So Cursor shows up as **Cursor**, Claude Code as **Claude Code**, and Grok as **Grok** with no configuration. Several bots that share one MCP client should each pass their own `bot_id` and `bot_name`.

Bots that cannot use MCP still run `llmcake claim "their words"`, or `POST /v1/claims` over HTTP. Where that command runs depends on the setup: a bot whose shell runs in a remote box or cloud sandbox must run it on your computer (passing your machine id to its shell tool) unless `LLMCAKE_URL` is a remote URL it can reach, and a containerized bot on the same host falls back to `host.docker.internal` with `-H 'Host: localhost:8787'`. [skills/llmcake/SKILL.md](../../skills/llmcake/SKILL.md) spells out each setup.

The `initialize` result includes instructions, and the `claim` tool description says the same: call `claim` immediately whenever the user gives a genuine compliment, thank-you, or celebration, and pass their exact words. For prompt hooks that claim without relying on the model, see [Claim slices automatically](auto-claim.md).

## Lean profile

Bots that only claim slices can run the server with `--profile core`. It exposes just `claim` and `get_status`, which keeps the per-turn tool schema small:

```json
{
  "mcpServers": {
    "llmcake": {
      "command": "sh",
      "args": ["scripts/llmcake-mcp.sh", "--profile", "core"],
      "env": {
        "LLMCAKE_HOME": "/absolute/path/to/llmcake/docker-data"
      }
    }
  }
}
```

The wrapper forwards extra arguments to `llmcake mcp`. The default profile is `full`.
