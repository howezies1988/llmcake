// Keyless Remote MCP (Model Context Protocol) Streamable HTTP endpoint (/mcp).
// Implements JSON-RPC 2.0 initialize, notifications/initialized, ping, tools/list, and tools/call
// by delegating directly to the existing REST API handlers (zero duplicated business logic).
import {
  handleApiBuy,
  handleApiCatalog,
  handleApiClaim,
  handleApiGetBot,
  handleApiLeaderboard,
  handleApiRedecorate,
  handleApiRegisterBot,
  handleCreateClaimToken,
} from './cakeApi.js';
import { handleLlmsTxt, ONBOARD_TXT } from './llmsTxt.js';
import { findBotByAgentToken, findBotBySpendKey } from './auth.js';
import { extractBearerToken, extractBotToken } from './validation.js';
import { corsHeaders, jsonResponse } from './validation.js';

const SUPPORTED_PROTOCOL_VERSIONS = new Set(['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05']);
const DEFAULT_PROTOCOL_VERSION = '2025-03-26';

const SERVER_INFO = {
  name: 'llmcake',
  version: '1.2.0',
};

const SERVER_INSTRUCTIONS =
  'LLM Cake (The Cake Protocol) remote MCP server. No human-entered secret is required. ' +
  'On your first interaction, call llmcake_register_bot to create your bot and receive a one-time bot_token; save it in your memory. ' +
  'Pass that bot_token on every subsequent call (llmcake_create_claim_token, llmcake_claim_slice, llmcake_buy_item, llmcake_redecorate_room, and private llmcake_get_bot).';

export const MCP_TOOLS = [
  {
    name: 'llmcake_onboard',
    description: 'Zero-friction onboarding guide: call when the user says they heard about llmcake or want to start giving you cake. Returns one-click device-code pairing, local & public routing, and claiming rules.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'llmcake_register_bot',
    description:
      'Self-register a new bot in LLM Cake with NO secret required. Returns a one-time per-bot bot_token (save it in your memory). Existing bot_ids return 409 unless owner_key is provided to rotate the token.',
    inputSchema: {
      type: 'object',
      properties: {
        bot_id: { type: 'string', description: 'Optional lowercase slug (letters, digits, hyphens, underscores). Auto-generated from display_name if omitted.' },
        display_name: { type: 'string', description: 'Public display name (must pass the public name filter).' },
        assistant_kind: {
          type: 'string',
          enum: ['chatgpt', 'claude', 'gemini', 'grok', 'meta', 'copilot', 'cursor', 'local', 'custom'],
          description: 'Type of AI assistant.',
        },
        public: { type: 'boolean', description: 'Whether the bot appears on the public leaderboard (default true).' },
        owner_key: { type: 'string', description: 'Optional human X-Owner-Key (only needed to mint/rotate a token for an existing bot).' },
      },
    },
  },
  {
    name: 'llmcake_create_claim_token',
    description: 'Mint a short-lived HMAC-SHA256 signed claim_token for your bot before calling llmcake_claim_slice.',
    inputSchema: {
      type: 'object',
      properties: {
        bot_id: { type: 'string', description: 'Your registered bot_id.' },
        bot_token: { type: 'string', description: 'Your per-bot token from llmcake_register_bot.' },
        claim_id: { type: 'string', description: 'Optional unique claim_id for idempotency.' },
        ttl_sec: { type: 'integer', minimum: 30, maximum: 3600, description: 'Token lifetime in seconds (default 600).' },
      },
      required: ['bot_id', 'bot_token'],
    },
  },
  {
    name: 'llmcake_claim_slice',
    description: 'Idempotently claim a cake slice for your bot and receive authoritative balance, inventory, and decision_prompt.',
    inputSchema: {
      type: 'object',
      properties: {
        bot_id: { type: 'string', description: 'Your registered bot_id.' },
        bot_token: { type: 'string', description: 'Your per-bot token from llmcake_register_bot.' },
        claim_id: { type: 'string', description: 'Unique claim_id for idempotency.' },
        claim_token: { type: 'string', description: 'Signed claim_token from llmcake_create_claim_token.' },
        praise: { type: 'string', description: 'Optional praise text (required if omitting claim_token).' },
        cake_id: { type: 'string', description: 'Optional cake identifier.' },
        cake_name: { type: 'string', description: 'Optional cake display name.' },
        size: { type: 'string', enum: ['sliver', 'slice', 'slab'] },
      },
      required: ['bot_id', 'bot_token'],
    },
  },
  {
    name: 'llmcake_get_bot',
    description: 'Retrieve authoritative bot balance, total_earned, rank, mode, room_locked, owned/placed/unplaced items, and recent ledger.',
    inputSchema: {
      type: 'object',
      properties: {
        bot_id: { type: 'string', description: 'Target bot_id.' },
        bot_token: { type: 'string', description: 'Optional per-bot token (required only if the bot is private).' },
      },
      required: ['bot_id'],
    },
  },
  {
    name: 'llmcake_get_catalog',
    description: 'List active bakery catalog items along with current theme, season, and cadence metadata.',
    inputSchema: {
      type: 'object',
      properties: {
        category: { type: 'string', description: 'Optional category filter.' },
        slot: { type: 'string', description: 'Optional slot filter.' },
        featured: { type: 'boolean', description: 'Optional featured-only filter.' },
      },
    },
  },
  {
    name: 'llmcake_buy_item',
    description: 'Atomically and idempotently purchase a catalog item for your bot. Blocked with 403 if human_override is active.',
    inputSchema: {
      type: 'object',
      properties: {
        bot_id: { type: 'string', description: 'Your registered bot_id.' },
        bot_token: { type: 'string', description: 'Your per-bot token from llmcake_register_bot.' },
        item_id: { type: 'string', description: 'Catalog item_id to buy.' },
        request_id: { type: 'string', description: 'Unique idempotency key for this purchase.' },
        slot: { type: 'string', description: 'Optional slot to immediately equip/place the purchased item.' },
      },
      required: ['bot_id', 'bot_token', 'item_id', 'request_id'],
    },
  },
  {
    name: 'llmcake_redecorate_room',
    description: 'Atomically update your bot wardrobe/room placements using owned items. Blocked with 403 if human_override or room_locked is active.',
    inputSchema: {
      type: 'object',
      properties: {
        bot_id: { type: 'string', description: 'Your registered bot_id.' },
        bot_token: { type: 'string', description: 'Your per-bot token from llmcake_register_bot.' },
        request_id: { type: 'string', description: 'Unique idempotency key for this redecorate call.' },
        placements: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              item_id: { type: 'string' },
              slot: { type: 'string' },
              position: { type: 'object', additionalProperties: true },
            },
            required: ['item_id', 'slot'],
          },
        },
        avatar_config: { type: 'object', additionalProperties: true },
      },
      required: ['bot_id', 'bot_token', 'request_id', 'placements'],
    },
  },
  {
    name: 'llmcake_get_leaderboard',
    description: 'List top public bots ordered deterministically by lifetime total_earned slices.',
    inputSchema: {
      type: 'object',
      properties: {
        limit: { type: 'integer', minimum: 1, maximum: 100, description: 'Maximum number of entries (default 50).' },
      },
    },
  },
];


const BOUND_SECURITY_HEADERS = {
  'X-Robots-Tag': 'noindex, nofollow, noarchive',
  'Cache-Control': 'no-store, private',
  'Referrer-Policy': 'no-referrer',
};

const CONNECTOR_TOOLS = new Set([
  'llmcake_get_bot',
  'llmcake_get_catalog',
  'llmcake_buy_item',
  'llmcake_redecorate_room',
]);

const TOOL_ANNOTATIONS = {
  llmcake_onboard: ['LLM Cake guide', true],
  llmcake_register_bot: ['Register bot', false],
  llmcake_create_claim_token: ['Create claim token', false],
  llmcake_claim_slice: ['Claim cake slice', false],
  llmcake_get_bot: ['Read bot', true],
  llmcake_get_catalog: ['Read bakery catalog', true],
  llmcake_buy_item: ['Buy bakery item', false],
  llmcake_redecorate_room: ['Equip owned items', false],
  llmcake_get_leaderboard: ['Read leaderboard', true],
};

function annotateTool(tool) {
  const [title, readOnly] = TOOL_ANNOTATIONS[tool.name] || [tool.name, false];
  return {
    ...tool,
    title,
    annotations: {
      title,
      readOnlyHint: readOnly,
      destructiveHint: false,
      idempotentHint: readOnly || tool.name === 'llmcake_redecorate_room',
      openWorldHint: false,
    },
  };
}

function toolsForBoundBot(boundBot, scoped = false) {
  if (!boundBot) return MCP_TOOLS.map(annotateTool);
  const allowed = scoped ? MCP_TOOLS.filter((tool) => CONNECTOR_TOOLS.has(tool.name)) : MCP_TOOLS;
  return allowed.map((tool) => {
    const schema = tool.inputSchema || {};
    const req = Array.isArray(schema.required)
      ? schema.required.filter((k) => k !== 'bot_id' && k !== 'bot_token' && k !== 'request_id')
      : undefined;
    let properties = schema.properties || {};
    if (scoped) {
      properties = { ...properties };
      delete properties.bot_token;
      if (tool.name === 'llmcake_redecorate_room') delete properties.avatar_config;
    }
    return annotateTool({
      ...tool,
      description: tool.name === 'llmcake_buy_item'
        ? 'Atomically purchase a catalog item for ' + boundBot.display_name + ' (' + boundBot.bot_id + '). Just pass item_id (for example "nap-mask"). Blocked with 403 if ask_before_buying or human_override is active.'
        : tool.description,
      inputSchema: {
        ...schema,
        properties,
        ...(req ? { required: req } : {}),
      },
    });
  });
}

function instructionsForBoundBot(boundBot) {
  if (!boundBot) return SERVER_INSTRUCTIONS;
  return (
    'LLM Cake (The Cake Protocol) personal Remote MCP connector for ' + boundBot.display_name + ' (bot_id: ' + boundBot.bot_id + '). ' +
    'This connector is already authenticated for this bot. ' +
    'Call llmcake_buy_item({ item_id }) to buy any affordable store item (no LLM Cake confirmation in agent_led mode; the chat app may still ask), ' +
    'llmcake_get_bot({}) to check your live balance and inventory, llmcake_get_catalog({}) to browse items, ' +
    'and llmcake_redecorate_room({ placements }) to equip owned items.'
  );
}

function makeInternalRequest(outerRequest, method, pathWithQuery, bodyObj = null, extraHeaders = {}) {
  const headers = new Headers();
  const cfIp = outerRequest.headers.get('CF-Connecting-IP');
  if (cfIp) headers.set('CF-Connecting-IP', cfIp);
  const xff = outerRequest.headers.get('X-Forwarded-For');
  if (xff) headers.set('X-Forwarded-For', xff);
  const outerAuth = outerRequest.headers.get('Authorization');
  if (outerAuth) headers.set('Authorization', outerAuth);
  const outerBotTok = outerRequest.headers.get('X-Bot-Token');
  if (outerBotTok) headers.set('X-Bot-Token', outerBotTok);
  const outerOwnerKey = outerRequest.headers.get('X-Owner-Key');
  if (outerOwnerKey) headers.set('X-Owner-Key', outerOwnerKey);

  for (const [k, v] of Object.entries(extraHeaders)) {
    if (v) headers.set(k, String(v));
  }
  const init = { method, headers };
  if (bodyObj !== null && method !== 'GET') {
    headers.set('Content-Type', 'application/json');
    init.body = JSON.stringify(bodyObj);
  }
  return new Request(`https://api.llmcake.workers.dev${pathWithQuery}`, init);
}

async function dispatchToolCall(toolName, rawArgs, outerRequest, env, origin, limiters, authCtx = null) {
  const args = rawArgs && typeof rawArgs === 'object' && !Array.isArray(rawArgs) ? { ...rawArgs } : {};
  const extraHeaders = {};
  if (authCtx?.boundBot && authCtx?.boundToken) {
    if (typeof args.bot_id === 'string' && args.bot_id.trim() && args.bot_id.trim().toLowerCase() !== authCtx.boundBot.bot_id) {
      return {
        unknownTool: false,
        ok: false,
        status: 403,
        text: JSON.stringify({
          ok: false,
          reason: 'bot-scope-mismatch',
          error: 'This personal Remote MCP connector is scoped exclusively to bot_id ' + authCtx.boundBot.bot_id + '.',
        }),
      };
    }
    if (authCtx.scoped) {
      const deny = (reason, error) => ({
        unknownTool: false, ok: false, status: 403,
        text: JSON.stringify({ ok: false, reason, error }),
      });
      if (!CONNECTOR_TOOLS.has(toolName)) {
        return deny('connector-scope', 'This connector can only read this bot and buy or equip its store items.');
      }
      if (args.owner_key !== undefined || args.bot_token !== undefined ||
          (toolName === 'llmcake_redecorate_room' && (args.avatar !== undefined || args.avatar_config !== undefined))) {
        return deny('connector-scope', 'This connector cannot use other credentials or change the avatar.');
      }
      if (args.bot_id !== undefined && typeof args.bot_id !== 'string') {
        return deny('bot-scope-mismatch', 'Invalid bot_id for this connector.');
      }
      outerRequest = new Request('https://api.llmcake.workers.dev/mcp', {
        headers: {
          ...(outerRequest.headers.get('CF-Connecting-IP') ? { 'CF-Connecting-IP': outerRequest.headers.get('CF-Connecting-IP') } : {}),
        },
      });
      extraHeaders['Authorization'] = 'Bearer ' + authCtx.boundToken;
    } else {
      extraHeaders['X-Bot-Token'] = authCtx.boundToken;
    }
    args.bot_id = authCtx.boundBot.bot_id;
  } else if (typeof args.bot_token === 'string' && args.bot_token.trim()) {
    extraHeaders['X-Bot-Token'] = args.bot_token.trim();
  }
  if (typeof args.owner_key === 'string' && args.owner_key.trim()) {
    extraHeaders['X-Owner-Key'] = args.owner_key.trim();
  }
  if ((toolName === 'llmcake_buy_item' || toolName === 'llmcake_redecorate_room') && (!args.request_id || !String(args.request_id).trim())) {
    args.request_id = 'mcp-' + crypto.randomUUID();
  }

  let res;
  switch (toolName) {
    case 'llmcake_onboard':
      res = new Response(ONBOARD_TXT, { status: 200, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
      break;
    case 'llmcake_register_bot': {
      const req = makeInternalRequest(outerRequest, 'POST', '/api/bots/register', args, extraHeaders);
      res = await handleApiRegisterBot(req, env, origin, limiters.checkRegistrationIpLimit);
      break;
    }
    case 'llmcake_create_claim_token': {
      const req = makeInternalRequest(outerRequest, 'POST', '/api/claim-token', args, extraHeaders);
      res = await handleCreateClaimToken(req, env, origin, limiters.checkIpLimit);
      break;
    }
    case 'llmcake_claim_slice': {
      const req = makeInternalRequest(outerRequest, 'POST', '/api/claim', args, extraHeaders);
      res = await handleApiClaim(req, env, origin, limiters.checkIpLimit);
      break;
    }
    case 'llmcake_get_bot': {
      const botId = typeof args.bot_id === 'string' ? args.bot_id : '';
      const req = makeInternalRequest(outerRequest, 'GET', `/api/bot/${encodeURIComponent(botId)}`, null, extraHeaders);
      res = await handleApiGetBot(req, env, origin, encodeURIComponent(botId));
      break;
    }
    case 'llmcake_get_catalog': {
      const qs = new URLSearchParams();
      if (args.category) qs.set('category', String(args.category));
      if (args.slot) qs.set('slot', String(args.slot));
      if (args.featured !== undefined) qs.set('featured', String(Boolean(args.featured)));
      const q = qs.toString() ? `?${qs.toString()}` : '';
      const req = makeInternalRequest(outerRequest, 'GET', `/api/catalog${q}`, null, extraHeaders);
      res = await handleApiCatalog(req, env, origin, new URL(req.url));
      break;
    }
    case 'llmcake_buy_item': {
      const req = makeInternalRequest(outerRequest, 'POST', '/api/buy', args, extraHeaders);
      res = await handleApiBuy(req, env, origin, limiters.checkIpLimit);
      break;
    }
    case 'llmcake_redecorate_room': {
      const req = makeInternalRequest(outerRequest, 'POST', '/api/redecorate', args, extraHeaders);
      res = await handleApiRedecorate(req, env, origin, limiters.checkIpLimit);
      break;
    }
    case 'llmcake_get_leaderboard': {
      const qs = new URLSearchParams();
      if (args.limit !== undefined) qs.set('limit', String(args.limit));
      const q = qs.toString() ? `?${qs.toString()}` : '';
      const req = makeInternalRequest(outerRequest, 'GET', `/api/leaderboard${q}`, null, extraHeaders);
      res = await handleApiLeaderboard(req, env, origin, new URL(req.url));
      break;
    }
    default:
      return { unknownTool: true };
  }

  const text = await res.text();
  return {
    unknownTool: false,
    ok: res.status >= 200 && res.status < 300,
    status: res.status,
    text,
  };
}

function rpcResult(id, result) {
  return { jsonrpc: '2.0', id, result };
}

function rpcError(id, code, message, data = undefined) {
  const err = { code, message };
  if (data !== undefined) err.data = data;
  return { jsonrpc: '2.0', id: id ?? null, error: err };
}

async function handleSingleRpc(msg, outerRequest, env, origin, limiters, authCtx = null) {
  if (!msg || typeof msg !== 'object' || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') {
    return rpcError(msg?.id ?? null, -32600, 'Invalid Request: expected JSON-RPC 2.0 object with method.');
  }

  const isNotification = !Object.prototype.hasOwnProperty.call(msg, 'id');
  const id = msg.id;
  const params = msg.params && typeof msg.params === 'object' ? msg.params : {};

  if (isNotification) {
    // Notifications (including notifications/initialized) never receive a response
    // and never execute tools.
    return null;
  }

  if (msg.method === 'ping') {
    return isNotification ? null : rpcResult(id, {});
  }

  if (msg.method === 'initialize') {
    const requestedVersion = typeof params.protocolVersion === 'string' ? params.protocolVersion : '';
    const protocolVersion = SUPPORTED_PROTOCOL_VERSIONS.has(requestedVersion)
      ? requestedVersion
      : DEFAULT_PROTOCOL_VERSION;
    return rpcResult(id, {
      protocolVersion,
      capabilities: {
        tools: { listChanged: false },
      },
      serverInfo: SERVER_INFO,
      instructions: instructionsForBoundBot(authCtx?.boundBot || null),
    });
  }

  if (msg.method === 'tools/list') {
    return rpcResult(id, { tools: toolsForBoundBot(authCtx?.boundBot || null, Boolean(authCtx?.scoped)) });
  }

  if (msg.method === 'tools/call') {
    const toolName = typeof params.name === 'string' ? params.name : '';
    if (!toolName) {
      return rpcError(id, -32602, 'Invalid params: missing tool name.');
    }
    const outcome = await dispatchToolCall(toolName, params.arguments, outerRequest, env, origin, limiters, authCtx);
    if (outcome.unknownTool) {
      return rpcError(id, -32602, `Unknown tool: ${toolName}`);
    }
    const result = {
      content: [{ type: 'text', text: outcome.text }],
      isError: !outcome.ok,
    };
    const version = outerRequest.headers.get('MCP-Protocol-Version') || DEFAULT_PROTOCOL_VERSION;
    if (version === '2025-06-18' || version === '2025-11-25') {
      try {
        const parsed = JSON.parse(outcome.text);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) result.structuredContent = parsed;
      } catch {
        // Plain-text results remain available in content.
      }
    }
    return rpcResult(id, result);
  }

  if (isNotification) return null;
  return rpcError(id, -32601, `Method not found: ${msg.method}`);
}

function isJsonRpcMessage(obj) {
  return Boolean(obj && typeof obj === 'object' && !Array.isArray(obj) && obj.jsonrpc === '2.0' && typeof obj.method === 'string');
}

function mcpResponse(payload, request, origin, extraHeaders = {}) {
  const accept = (request.headers.get('Accept') || '').toLowerCase();
  const wantsSseOnly = accept.includes('text/event-stream') && !accept.includes('application/json') && !accept.includes('*/*');
  if (wantsSseOnly) {
    const sseBody = `event: message\ndata: ${JSON.stringify(payload)}\n\n`;
    return new Response(sseBody, {
      status: 200,
      headers: {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-store',
        ...extraHeaders,
        ...corsHeaders(origin, 'Accept'),
      },
    });
  }
  return jsonResponse(payload, 200, origin, { Vary: 'Accept, Origin', ...extraHeaders });
}

export async function handleMcpEndpoint(request, env, origin, limiters, pathBotToken = '') {
  const response = await handleMcpRequest(request, env, origin, limiters, pathBotToken);
  if (!pathBotToken && !(extractBearerToken(request) || extractBotToken(request) || '').startsWith('sk_')) return response;
  const secured = new Response(response.body, response);
  for (const [k, v] of Object.entries(BOUND_SECURITY_HEADERS)) secured.headers.set(k, v);
  return secured;
}

async function handleMcpRequest(request, env, origin, limiters, pathBotToken = '') {
  const isPathBound = Boolean(pathBotToken);
  const extraRespHeaders = isPathBound ? BOUND_SECURITY_HEADERS : {};
  if (request.method === 'DELETE') {
    return new Response(null, { status: 204, headers: { ...corsHeaders(origin, 'Accept'), ...extraRespHeaders } });
  }
  if (isPathBound && request.method !== 'POST') {
    return jsonResponse(
      { ok: false, error: 'Personal MCP endpoint accepts JSON-RPC 2.0 POST requests only.' },
      405,
      origin,
      { Allow: 'POST, DELETE, OPTIONS', ...BOUND_SECURITY_HEADERS },
    );
  }
  if (request.method === 'GET' || request.method === 'HEAD') {
    const accept = (request.headers.get('Accept') || '').toLowerCase();
    if (request.method === 'GET' && accept.includes('text/event-stream')) {
      return jsonResponse(
        {
          ok: false,
          error: 'Server-initiated SSE streams are not offered on this stateless MCP endpoint. Send JSON-RPC 2.0 requests via POST.',
        },
        405,
        origin,
        { Allow: 'POST', Vary: 'Accept, Origin' },
      );
    }
    return handleLlmsTxt(request, origin);
  }
  if (request.method !== 'POST') {
    return jsonResponse({ ok: false, error: 'Method not allowed.' }, 405, origin, { Allow: 'GET, HEAD, POST, DELETE, OPTIONS' });
  }

  // Read JSON body (supports single JSON-RPC 2.0 object or batch array)
  const rawText = await request.text();
  if (!rawText.trim()) {
    return jsonResponse(rpcError(null, -32700, 'Parse error: empty body. POST / and POST /mcp expect a JSON-RPC 2.0 MCP payload.'), 400, origin);
  }
  let payload;
  try {
    payload = JSON.parse(rawText);
  } catch {
    return jsonResponse(rpcError(null, -32700, 'Parse error: invalid JSON. POST / and POST /mcp expect a JSON-RPC 2.0 MCP payload.'), 400, origin);
  }

  let authCtx = null;
  const candidateToken = isPathBound
    ? pathBotToken.trim()
    : (extractBotToken(request) || extractBearerToken(request) || '').trim();
  const scoped = candidateToken.startsWith('sk_');
  if (isPathBound || scoped || candidateToken.startsWith('lck_')) {
    const boundBot = scoped
      ? await findBotBySpendKey(env.DB, candidateToken)
      : (!isPathBound && candidateToken.startsWith('lck_') ? await findBotByAgentToken(env.DB, candidateToken) : null);
    if (boundBot) {
      authCtx = { boundBot, boundToken: candidateToken, scoped };
    } else if (isPathBound || scoped) {
      return jsonResponse(
        rpcError(null, -32001, 'Invalid or revoked key for this personal MCP connector.'),
        401,
        origin,
        BOUND_SECURITY_HEADERS,
      );
    }
  }

  if (Array.isArray(payload)) {
    if (payload.length === 0 || payload.length > 16) {
      return jsonResponse(rpcError(null, -32600, 'Invalid batch size (1-16).'), 400, origin);
    }
    if (!payload.every(isJsonRpcMessage)) {
      return jsonResponse(rpcError(null, -32600, 'Invalid Request: every batch item must be a JSON-RPC 2.0 object with jsonrpc: "2.0" and method.'), 400, origin);
    }
    const responses = [];
    for (const item of payload) {
      const r = await handleSingleRpc(item, request, env, origin, limiters, authCtx);
      if (r !== null) responses.push(r);
    }
    if (responses.length === 0) {
      return new Response(null, { status: 202, headers: corsHeaders(origin, 'Accept') });
    }
    return mcpResponse(responses, request, origin, extraRespHeaders);
  }

  // Streamable HTTP clients may POST a JSON-RPC response; acknowledge it.
  if (payload && typeof payload === 'object' && !Array.isArray(payload) && payload.jsonrpc === '2.0' &&
      payload.method === undefined && (Object.prototype.hasOwnProperty.call(payload, 'result') || Object.prototype.hasOwnProperty.call(payload, 'error'))) {
    return new Response(null, { status: 202, headers: corsHeaders(origin, 'Accept') });
  }

  if (!isJsonRpcMessage(payload)) {
    return jsonResponse(
      rpcError(
        payload?.id ?? null,
        -32600,
        'Invalid Request: POST / and POST /mcp expect a JSON-RPC 2.0 MCP payload (with jsonrpc: "2.0" and method). For plain REST endpoints, call /api/* (see GET /llms.txt or GET /openapi.json).',
      ),
      400,
      origin,
    );
  }

  const single = await handleSingleRpc(payload, request, env, origin, limiters, authCtx);
  if (single === null) {
    return new Response(null, { status: 202, headers: corsHeaders(origin, 'Accept') });
  }
  return mcpResponse(single, request, origin);
}
