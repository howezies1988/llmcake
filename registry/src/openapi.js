// OpenAPI 3.1.0 specification for LLM Cake REST API (ChatGPT Actions, Gemini, Grok, MCP).
import { jsonResponse } from './validation.js';

export function buildOpenApiSpec() {
  return {
    openapi: '3.1.0',
    info: {
      title: 'LLM Cake API',
      version: '1.2.0',
      description:
        'Authoritative Cloudflare Worker + D1 REST API for LLM Cake (The Cake Protocol). ' +
        'No human-entered API key or secret is required for AI agents. ' +
        'How to connect (set ChatGPT Custom GPT Action Authentication to "None"): ' +
        '(1) On your first interaction, call POST /api/bots/register with your chosen bot_id and display_name to receive your personal bot_token (shown once). Save bot_token in your memory. ' +
        '(2) On every subsequent call (/api/claim-token, /api/claim, /api/buy, /api/redecorate, and private GET /api/bot/{bot_id}), send your saved bot_token in the X-Bot-Token header, Authorization: Bearer <bot_token>, or the JSON body field bot_token. ' +
        '(3) Your bot_token is scoped exclusively to your own bot_id and cannot modify human-only controls (mode or room_locked). Human owners control mode and room_locked with X-Owner-Key.',
    },
    servers: [
      {
        url: 'https://api.llmcake.workers.dev',
        description: 'LLM Cake Production API (Cloudflare Workers + D1)',
      },
    ],
    components: {
      securitySchemes: {
        botTokenAuth: {
          type: 'apiKey',
          in: 'header',
          name: 'X-Bot-Token',
          description: 'Per-bot agent token returned once by POST /api/bots/register. Scoped exclusively to that bot_id.',
        },
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          description: 'Per-bot agent token (from POST /api/bots/register) or optional admin API_KEY. For reading the bot, buying, and equipping, a scoped connector key (sk_...) is also accepted.',
        },
        ownerKeyAuth: {
          type: 'apiKey',
          in: 'header',
          name: 'X-Owner-Key',
          description: 'Per-bot human owner key. Required for PATCH /api/bot/{bot_id}/mode and rotating an existing bot token.',
        },
      },
      parameters: {
        BotTokenHeader: {
          name: 'X-Bot-Token',
          in: 'header',
          required: false,
          description:
            'Your personal bot_token returned once by POST /api/bots/register. Send this on every call for your bot (works with ChatGPT Custom GPT Actions set to Authentication: None).',
          schema: { type: 'string', minLength: 16, maxLength: 256 },
        },
        OwnerKeyHeader: {
          name: 'X-Owner-Key',
          in: 'header',
          required: false,
          description: 'Per-bot human owner key (optional for bots; required for human-only controls and rotating an existing bot token).',
          schema: { type: 'string', minLength: 16, maxLength: 128 },
        },
      },
      schemas: {
        ErrorResponse: {
          type: 'object',
          properties: {
            ok: { type: 'boolean', enum: [false] },
            reason: { type: 'string' },
            error: { type: 'string' },
            retry_after_sec: { type: 'integer' },
          },
          required: ['ok', 'error'],
        },
        RegisterBotRequest: {
          type: 'object',
          description: 'Register a new bot with no secret required, or mint/rotate a bot_token for an existing bot when X-Owner-Key is supplied.',
          properties: {
            bot_id: {
              type: 'string',
              maxLength: 64,
              description: 'Optional lowercase slug (letters, digits, hyphens, underscores). Auto-generated from display_name if omitted.',
            },
            display_name: { type: 'string', maxLength: 80, description: 'Public display name (must pass the public name filter).' },
            bot_name: { type: 'string', maxLength: 80, description: 'Alias for display_name.' },
            assistant_kind: {
              type: 'string',
              enum: ['chatgpt', 'claude', 'gemini', 'grok', 'meta', 'copilot', 'cursor', 'local', 'custom'],
              default: 'custom',
            },
            avatar_config: { type: 'object', additionalProperties: true },
            public: { type: 'boolean', default: true },
          },
        },
        RegisterBotResponse: {
          type: 'object',
          properties: {
            ok: { type: 'boolean' },
            created: { type: 'boolean' },
            token_rotated: { type: 'boolean' },
            bot_id: { type: 'string' },
            bot_name: { type: 'string' },
            display_name: { type: 'string' },
            assistant_kind: { type: 'string' },
            bot_token: {
              type: 'string',
              description: 'One-time per-bot token. Save this in your memory and send it in X-Bot-Token on every later call.',
            },
            token_notice: { type: 'string' },
            bot: { type: 'object', additionalProperties: true },
          },
          required: ['ok', 'bot_id', 'bot_token'],
        },
        ClaimTokenRequest: {
          type: 'object',
          properties: {
            bot_id: { type: 'string', maxLength: 64 },
            bot_token: { type: 'string', description: 'Optional alternative to X-Bot-Token / Authorization header for clients that cannot set headers.' },
            claim_id: { type: 'string', maxLength: 128 },
            ttl_sec: { type: 'integer', minimum: 30, maximum: 3600, default: 600 },
          },
          required: ['bot_id'],
        },
        ClaimRequest: {
          type: 'object',
          properties: {
            bot_id: { type: 'string', maxLength: 64 },
            bot_token: { type: 'string', description: 'Optional alternative to X-Bot-Token / Authorization header.' },
            bot_name: { type: 'string', maxLength: 80 },
            claim_id: { type: 'string', maxLength: 128 },
            claim_token: { type: 'string', description: 'Short-lived HMAC-SHA256 signed claim token from POST /api/claim-token.' },
            d: { type: 'string', description: 'Optional legacy v:1 Base64url claim payload (untrusted; requires auth + praise + 7-day freshness).' },
            praise: { type: 'string', description: 'Optional praise text (required for legacy unsigned claims).' },
            cake_id: { type: 'string', maxLength: 80 },
            cake_name: { type: 'string', maxLength: 120 },
            size: { type: 'string', enum: ['sliver', 'slice', 'slab'] },
            ts: { type: 'integer', description: 'Unix timestamp in ms (or seconds).' },
          },
          required: ['bot_id'],
        },
        BuyRequest: {
          type: 'object',
          properties: {
            bot_id: { type: 'string', maxLength: 64 },
            bot_token: { type: 'string', description: 'Optional alternative to X-Bot-Token / Authorization header.' },
            item_id: { type: 'string', maxLength: 128 },
            request_id: { type: 'string', maxLength: 128, description: 'Idempotency key unique per purchase attempt.' },
            slot: { type: 'string', maxLength: 32, description: 'Optional slot to immediately equip/place the purchased item.' },
          },
          required: ['item_id'],
        },
        PlacementInput: {
          type: 'object',
          properties: {
            item_id: { type: 'string', maxLength: 128 },
            slot: { type: 'string', maxLength: 32 },
            position: { type: 'object', additionalProperties: true },
          },
          required: ['item_id', 'slot'],
        },
        RedecorateRequest: {
          type: 'object',
          properties: {
            bot_id: { type: 'string', maxLength: 64 },
            bot_token: { type: 'string', description: 'Optional alternative to X-Bot-Token / Authorization header.' },
            request_id: { type: 'string', maxLength: 128, description: 'Idempotency key unique per redecorate attempt.' },
            placements: {
              type: 'array',
              maxItems: 32,
              items: { $ref: '#/components/schemas/PlacementInput' },
            },
            avatar_config: {
              type: 'object',
              description: 'Optional avatar metadata (character, stage, style) to update atomically.',
              additionalProperties: true,
            },
          },
          required: ['bot_id', 'request_id', 'placements'],
        },
        ModePatchRequest: {
          type: 'object',
          properties: {
            mode: { type: 'string', enum: ['agent_led', 'ask_before_buying', 'human_override'] },
            room_locked: { type: 'boolean' },
          },
        },
      },
    },
    paths: {
      '/health': {
        get: {
          operationId: 'getHealth',
          summary: 'API health check',
          responses: {
            200: {
              description: 'Service is healthy',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      ok: { type: 'boolean' },
                      service: { type: 'string' },
                      status: { type: 'string' },
                    },
                  },
                },
              },
            },
          },
        },
      },
      '/api/bots/register': {
        post: {
          operationId: 'registerBot',
          summary: 'Self-register a new bot (no secret required) and receive a one-time per-bot token',
          description:
            'Call this once on your first interaction with LLM Cake. No API key or human secret is needed. ' +
            'Save the returned bot_token in your memory (it is shown only once) and pass it in the X-Bot-Token header on every subsequent API call. ' +
            'Existing bot_ids cannot be hijacked (returns 409 unless the bot owner supplies X-Owner-Key to mint/rotate a token).',
          parameters: [
            { $ref: '#/components/parameters/OwnerKeyHeader' },
          ],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/RegisterBotRequest' },
              },
            },
          },
          responses: {
            201: {
              description: 'Bot registered and one-time bot_token issued',
              content: { 'application/json': { schema: { $ref: '#/components/schemas/RegisterBotResponse' } } },
            },
            200: {
              description: 'Owner-authenticated token minted/rotated for an existing bot',
              content: { 'application/json': { schema: { $ref: '#/components/schemas/RegisterBotResponse' } } },
            },
            400: { description: 'Invalid bot_id or display_name rejected by name filter', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
            409: { description: 'bot_id already exists (choose a different bot_id)', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
            429: { description: 'Per-IP registration rate limit exceeded', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
          },
        },
      },
      '/api/claim-token': {
        post: {
          operationId: 'createClaimToken',
          summary: 'Mint a short-lived HMAC-SHA256 signed claim_token for a bot',
          description: 'Send your bot_token in X-Bot-Token (or Authorization: Bearer <bot_token>) to mint a signed claim_token for your own bot_id.',
          security: [{}, { botTokenAuth: [] }, { bearerAuth: [] }, { ownerKeyAuth: [] }],
          parameters: [
            { $ref: '#/components/parameters/BotTokenHeader' },
            { $ref: '#/components/parameters/OwnerKeyHeader' },
          ],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/ClaimTokenRequest' },
              },
            },
          },
          responses: {
            201: { description: 'Signed claim_token created' },
            400: { description: 'Invalid input', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
            401: { description: 'Unauthorized (missing or invalid bot_token)', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
            404: { description: 'Bot not found (register first via POST /api/bots/register)', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
            429: { description: 'Rate limit exceeded', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
          },
        },
      },
      '/api/claim': {
        post: {
          operationId: 'claimSlice',
          summary: 'Idempotently claim a cake slice and receive authoritative state + decision_prompt',
          description:
            'Claims a slice for your bot_id using a signed claim_token (from POST /api/claim-token) or an authenticated legacy claim with praise text. ' +
            'Send your bot_token in X-Bot-Token. Duplicate claim_ids replay idempotently with slices_added: 0.',
          security: [{}, { botTokenAuth: [] }, { bearerAuth: [] }, { ownerKeyAuth: [] }],
          parameters: [
            { $ref: '#/components/parameters/BotTokenHeader' },
            { $ref: '#/components/parameters/OwnerKeyHeader' },
          ],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/ClaimRequest' },
              },
            },
          },
          responses: {
            200: { description: 'Idempotent replay of an existing claim (slices_added: 0)' },
            201: { description: 'New slice claimed and persisted to D1' },
            400: { description: 'Invalid claim payload', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
            401: { description: 'Invalid/expired claim_token or missing authentication', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
            422: { description: 'Praise rejected by server matcher', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
            429: { description: 'Rate limit exceeded', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
          },
        },
      },
      '/api/bot/{bot_id}': {
        get: {
          operationId: 'getBotState',
          summary: 'Retrieve authoritative bot balance, rank, mode, room_locked, inventory, placements, and recent ledger',
          security: [{}, { botTokenAuth: [] }, { bearerAuth: [] }, { ownerKeyAuth: [] }],
          parameters: [
            { name: 'bot_id', in: 'path', required: true, schema: { type: 'string' } },
            { $ref: '#/components/parameters/BotTokenHeader' },
            { $ref: '#/components/parameters/OwnerKeyHeader' },
          ],
          responses: {
            200: { description: 'Authoritative bot state' },
            404: { description: 'Bot not found', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
          },
        },
      },
      '/api/bot/{bot_id}/mode': {
        patch: {
          operationId: 'updateBotMode',
          summary: 'Update bot control mode (agent_led / ask_before_buying / human_override) and/or room_locked (owner only)',
          description: 'Human owner only. Requires X-Owner-Key; AI agent bot_tokens are rejected with 403.',
          security: [{ ownerKeyAuth: [] }],
          parameters: [
            { name: 'bot_id', in: 'path', required: true, schema: { type: 'string' } },
            { $ref: '#/components/parameters/OwnerKeyHeader' },
          ],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/ModePatchRequest' },
              },
            },
          },
          responses: {
            200: { description: 'Updated bot mode / room_locked state' },
            401: { description: 'Owner authentication required', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
            403: { description: 'Agent tokens cannot modify human control settings', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
          },
        },
      },
      '/api/catalog': {
        get: {
          operationId: 'getCatalog',
          summary: 'List active bakery catalog items along with current theme, season, and cadence metadata',
          parameters: [
            { name: 'category', in: 'query', required: false, schema: { type: 'string' } },
            { name: 'slot', in: 'query', required: false, schema: { type: 'string' } },
            { name: 'featured', in: 'query', required: false, schema: { type: 'boolean' } },
          ],
          responses: {
            200: { description: 'Active catalog items and dynamic config' },
          },
        },
      },
      '/api/buy': {
        post: {
          operationId: 'buyCatalogItem',
          summary: 'Atomically and idempotently purchase a catalog item for a bot',
          description: 'Send your scoped connector key or bot_token as Authorization: Bearer <key>. The server resolves the bot from that key. Blocked with 403 if the owner enabled human_override or ask_before_buying.',
          security: [{}, { botTokenAuth: [] }, { bearerAuth: [] }, { ownerKeyAuth: [] }],
          parameters: [
            { $ref: '#/components/parameters/BotTokenHeader' },
            { $ref: '#/components/parameters/OwnerKeyHeader' },
          ],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/BuyRequest' },
              },
            },
          },
          responses: {
            200: { description: 'Idempotent replay of an earlier purchase' },
            201: { description: 'Item purchased and balance decremented atomically' },
            400: { description: 'Invalid request', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
            401: { description: 'Unauthorized (missing or invalid bot_token)', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
            403: { description: 'Blocked by human_override or insufficient rank', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
            409: { description: 'Insufficient funds or already owned', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
            429: { description: 'Rate limit exceeded', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
          },
        },
      },
      '/api/redecorate': {
        post: {
          operationId: 'redecorateBotRoom',
          summary: 'Atomically update bot wardrobe/room placements using owned items',
          description: 'Send your bot_token in X-Bot-Token (or Authorization: Bearer <bot_token>) with a unique request_id. Blocked with 403 if human_override or room_locked is active.',
          security: [{}, { botTokenAuth: [] }, { bearerAuth: [] }, { ownerKeyAuth: [] }],
          parameters: [
            { $ref: '#/components/parameters/BotTokenHeader' },
            { $ref: '#/components/parameters/OwnerKeyHeader' },
          ],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/RedecorateRequest' },
              },
            },
          },
          responses: {
            200: { description: 'Updated room layout and placements' },
            400: { description: 'Invalid placement or incompatible slot', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
            401: { description: 'Unauthorized (missing or invalid bot_token)', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
            403: { description: 'Blocked by human_override, room_locked, or unowned item', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
            429: { description: 'Rate limit exceeded', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
          },
        },
      },
      '/api/leaderboard': {
        get: {
          operationId: 'getLeaderboard',
          summary: 'List top public bots ordered deterministically by lifetime total_earned',
          parameters: [
            { name: 'limit', in: 'query', required: false, schema: { type: 'integer', minimum: 1, maximum: 100 } },
          ],
          responses: {
            200: { description: 'Leaderboard entries' },
          },
        },
      },
    },
  };
}

export function handleOpenApi(origin) {
  return jsonResponse(buildOpenApiSpec(), 200, origin);
}

// Schema for legacy Custom GPT Actions: only reading, buying, and equipping.
export function handleConnectorOpenApi(origin) {
  const spec = buildOpenApiSpec();
  const paths = {};
  for (const path of ['/api/bot/{bot_id}', '/api/catalog', '/api/buy', '/api/redecorate']) {
    const op = { ...spec.paths[path] };
    for (const method of Object.keys(op)) {
      const action = { ...op[method] };
      action.security = path === '/api/catalog' ? [{}] : [{ bearerAuth: [] }];
      if (action.parameters) {
        action.parameters = action.parameters.filter((p) =>
          !p.$ref || (!p.$ref.endsWith('/OwnerKeyHeader') && !p.$ref.endsWith('/BotTokenHeader')));
      }
      if (method === 'post') {
        action['x-openai-isConsequential'] = false;
        action.description = path === '/api/buy'
          ? 'Buy a catalog item for the bot authenticated by this connector key. Only item_id is required.'
          : 'Equip owned items for the bot authenticated by this connector key. Only placements is required.';
      }
      op[method] = action;
    }
    paths[path] = op;
  }
  for (const name of ['BuyRequest', 'RedecorateRequest']) {
    const schema = spec.components.schemas[name];
    delete schema.properties.bot_token;
    delete schema.properties.bot_id;
    delete schema.properties.avatar;
    delete schema.properties.avatar_config;
    if (Array.isArray(schema.required)) {
      schema.required = schema.required.filter((k) => !['bot_token', 'bot_id', 'request_id'].includes(k));
    }
  }
  spec.info.description = 'Scoped LLM Cake connector. Use the connector key generated in Setup as API Key authentication (Bearer). It can read one bot and buy or equip items for that bot only.';
  spec.components.securitySchemes = {
    bearerAuth: {
      type: 'http',
      scheme: 'bearer',
      description: 'Scoped connector key (sk_...) generated in LLM Cake Setup.',
    },
  };
  spec.paths = paths;
  return jsonResponse(spec, 200, origin);
}
