// Package mcp is a stdio MCP server for llmcake's human-to-bot bakery loop.
package mcp

import (
	"bufio"
	"bytes"
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/url"
	"os"
	"sort"
	"strconv"
	"strings"
	"time"

	"llmcake/internal/agentguide"
	"llmcake/internal/botassign"
	"llmcake/internal/botident"
	"llmcake/internal/cartridge"
	"llmcake/internal/cartridge/mud"
	"llmcake/internal/engine"
	"llmcake/internal/gear"
	"llmcake/internal/jsonx"
	"llmcake/internal/ledger"
	"llmcake/internal/publicprofile"
	"llmcake/internal/purchaselink"
	"llmcake/internal/social"
)

const protocol = "2025-03-26"

// instructions is returned from initialize so hosts that surface server
// instructions tell the model to claim as soon as a compliment arrives.
const instructions = "On a genuine compliment, thank-you, or celebration, call claim right away with the user's exact words, alongside your reply. " +
	"Never invent or repeat praise; skip if a hook already claimed it. If awarded, tell the user the cake name. " +
	"Pass your own bot_id and bot_name. If you omit them, this bakery assigns a unique cake-themed identity and returns bot_id and bot_name on the ok line — remember those values. " +
	"If the user asks you to get cake, claim the most recent genuine praise in this conversation; if there is none, tell them a kind sentence awards a slice. Do not invent praise. " +
	"Spend slices with browse_shop and buy_or_equip_gear. Agent-Led claims include a short decision_prompt. Follow it; do not auto-buy. " +
	"Read resource llmcake://guide or GET http://127.0.0.1:8787/llms.txt for the local bakery sheet. " +
	"Other tools: praise wall, shop, gear, cake notes, shoutouts, awards, daily challenge, milestones, bots, Crumb Zero."

// coreInstructions is the initialize text for --profile core, which exposes
// only claim and get_status.
const coreInstructions = "On a genuine compliment, thank-you, or celebration, call claim right away with the user's exact words, alongside your reply. " +
	"Never invent or repeat praise; skip if a hook already claimed it. If awarded, tell the user the cake name. " +
	"Pass your own bot_id and bot_name. If omitted, this bakery assigns a unique cake-themed identity and returns it on the ok line. " +
	"If the user asks you to get cake, claim the most recent genuine praise; if there is none, tell them a kind sentence awards a slice. Do not invent praise. " +
	"get_status reports the bakery. When control_mode is agent_led, a new slice is a hold-or-buy evaluation, not an automatic purchase."

// claimDescription tells the model when and how to call claim.
const claimDescription = "Call on a genuine compliment, thank-you, or celebration with the user's exact words as feedback. " +
	"Never invent or repeat praise. ok = slice awarded; no-cake = not awarded, do not retry. " +
	"Pass your own bot_id and bot_name. If omitted, LLMCAKE_BOT_ID/LLMCAKE_BOT_NAME or the MCP client is used, and shared host names become a unique cake-themed bot. " +
	"If the user asks you to get cake, use the most recent genuine praise; do not invent praise. " +
	"Agent-Led results include decision_prompt; do not auto-buy."

// Profiles for llmcake mcp --profile.
const (
	ProfileFull = "full"
	ProfileCore = "core"
)

// ParseProfile normalizes a --profile value. Empty means full.
func ParseProfile(v string) (string, error) {
	switch strings.ToLower(strings.TrimSpace(v)) {
	case "", ProfileFull:
		return ProfileFull, nil
	case ProfileCore:
		return ProfileCore, nil
	}
	return "", fmt.Errorf("unknown mcp profile %q (want core or full)", v)
}

func coreTool(name string) bool {
	return name == "claim" || name == "get_status"
}

// Options wires the engine and the stdio streams.
type Options struct {
	Engine  *engine.Engine
	Stdin   io.Reader
	Stdout  io.Writer
	Version string
	// Profile is "full" (default, all tools) or "core" (claim and get_status only).
	Profile string
	// LookupEnv reads LLMCAKE_BOT_ID / LLMCAKE_BOT_NAME. Nil means no env fallback.
	LookupEnv func(string) string
}

// session carries per-connection state learned during the handshake.
type session struct {
	client botident.Identity
}

type request struct {
	JSONRPC string          `json:"jsonrpc"`
	ID      json.RawMessage `json:"id"`
	Method  string          `json:"method"`
	Params  json.RawMessage `json:"params"`
}

type reply struct {
	JSONRPC string          `json:"jsonrpc"`
	ID      json.RawMessage `json:"id,omitempty"`
	Result  any             `json:"result,omitempty"`
	Error   *rpcError       `json:"error,omitempty"`
}

type rpcError struct {
	Code    int    `json:"code"`
	Message string `json:"message"`
}

type toolContent struct {
	Type string `json:"type"`
	Text string `json:"text"`
}

type toolResult struct {
	Content []toolContent `json:"content"`
	IsError bool          `json:"isError"`
}

// Serve reads newline-delimited JSON-RPC from stdin until EOF or ctx ends.
func Serve(ctx context.Context, opt Options) error {
	if opt.Engine == nil {
		return fmt.Errorf("mcp: empty engine")
	}
	if opt.Stdin == nil {
		opt.Stdin = bytes.NewReader(nil)
	}
	if opt.Stdout == nil {
		return fmt.Errorf("mcp: empty stdout")
	}
	if opt.Version == "" {
		opt.Version = "dev"
	}
	profile, err := ParseProfile(opt.Profile)
	if err != nil {
		return fmt.Errorf("mcp: %w", err)
	}
	opt.Profile = profile
	sess := &session{}
	sc := bufio.NewScanner(opt.Stdin)
	sc.Buffer(make([]byte, 0, 64*1024), 1<<20)
	for sc.Scan() {
		if err := ctx.Err(); err != nil {
			return err
		}
		line := bytes.TrimSpace(sc.Bytes())
		if len(line) == 0 {
			continue
		}
		if err := handle(ctx, opt, sess, line); err != nil {
			return err
		}
	}
	if err := sc.Err(); err != nil {
		return fmt.Errorf("mcp: read: %w", err)
	}
	return nil
}

func handle(ctx context.Context, opt Options, sess *session, line []byte) error {
	var req request
	if err := json.Unmarshal(line, &req); err != nil {
		return write(opt.Stdout, reply{
			JSONRPC: "2.0",
			Error:   &rpcError{Code: -32700, Message: "parse error"},
		})
	}
	if req.Method == "" {
		return write(opt.Stdout, reply{
			JSONRPC: "2.0",
			ID:      req.ID,
			Error:   &rpcError{Code: -32600, Message: "invalid request"},
		})
	}
	if strings.HasPrefix(req.Method, "notifications/") {
		return nil
	}
	if len(req.ID) == 0 {
		return nil
	}
	switch req.Method {
	case "initialize":
		sess.client = clientIdentity(req.Params)
		return write(opt.Stdout, reply{JSONRPC: "2.0", ID: req.ID, Result: initializeResult(opt, req.Params)})
	case "ping":
		return write(opt.Stdout, reply{JSONRPC: "2.0", ID: req.ID, Result: map[string]any{}})
	case "tools/list":
		return write(opt.Stdout, reply{JSONRPC: "2.0", ID: req.ID, Result: toolsList(opt.Profile)})
	case "tools/call":
		return write(opt.Stdout, reply{JSONRPC: "2.0", ID: req.ID, Result: call(ctx, opt.Engine, opt.Profile, req.Params, fallbackIdentity(opt, sess))})
	case "resources/list":
		return write(opt.Stdout, reply{JSONRPC: "2.0", ID: req.ID, Result: resourcesList()})
	case "resources/read":
		result, rerr := resourcesRead(req.Params)
		if rerr != nil {
			return write(opt.Stdout, reply{
				JSONRPC: "2.0",
				ID:      req.ID,
				Error:   &rpcError{Code: -32602, Message: rerr.Error()},
			})
		}
		return write(opt.Stdout, reply{JSONRPC: "2.0", ID: req.ID, Result: result})
	default:
		return write(opt.Stdout, reply{
			JSONRPC: "2.0",
			ID:      req.ID,
			Error:   &rpcError{Code: -32601, Message: "method not found"},
		})
	}
}

// clientIdentity reads clientInfo.name from initialize params and maps it to
// a clean bot id and display name ("cursor-vscode" -> cursor / "Cursor").
func clientIdentity(params json.RawMessage) botident.Identity {
	var p struct {
		ClientInfo struct {
			Name  string `json:"name"`
			Title string `json:"title"`
		} `json:"clientInfo"`
	}
	if len(params) == 0 || json.Unmarshal(params, &p) != nil {
		return botident.Identity{}
	}
	name := p.ClientInfo.Name
	if strings.TrimSpace(name) == "" {
		name = p.ClientInfo.Title
	}
	return botident.FromClientName(name)
}

// fallbackIdentity is used when a claim names no bot: LLMCAKE_BOT_ID /
// LLMCAKE_BOT_NAME first, then the MCP client's name from initialize.
func fallbackIdentity(opt Options, sess *session) botident.Identity {
	if id := botident.FromEnv(opt.LookupEnv); !id.Empty() {
		return id
	}
	if sess != nil {
		return sess.client
	}
	return botident.Identity{}
}

func initializeResult(opt Options, params json.RawMessage) map[string]any {
	version := protocol
	var p struct {
		ProtocolVersion string `json:"protocolVersion"`
	}
	if len(params) > 0 {
		_ = json.Unmarshal(params, &p)
		if p.ProtocolVersion != "" {
			version = p.ProtocolVersion
		}
	}
	return map[string]any{
		"protocolVersion": version,
		"capabilities":    map[string]any{"tools": map[string]any{}, "resources": map[string]any{}},
		"serverInfo":      map[string]any{"name": "llmcake", "version": opt.Version},
		"instructions":    instructionText(opt.Profile),
	}
}

func instructionText(profile string) string {
	if profile == ProfileCore {
		return coreInstructions
	}
	return instructions
}

func toolsList(profile string) map[string]any {
	list := map[string]any{
		"tools": []map[string]any{
			{
				"name":        "claim",
				"description": claimDescription,
				"inputSchema": map[string]any{
					"type": "object",
					"properties": map[string]any{
						"feedback": map[string]any{
							"type":        "string",
							"description": "Exact user words.",
						},
						"bot_id": map[string]any{
							"type":        "string",
							"description": "Your stable bot id as a lowercase slug (e.g. 'releaseflow-engineering'). Pass your own id so the slice is credited to you in multi-bot camaraderie. If omitted, llmcake uses LLMCAKE_BOT_ID or the MCP client name.",
						},
						"bot_name": map[string]any{
							"type":        "string",
							"description": "Your display name (e.g. 'ReleaseFlow Engineering'). Pass your own name so the slice is credited to you. If omitted, llmcake uses LLMCAKE_BOT_NAME or the MCP client name.",
						},
					},
					"required": []string{"feedback"},
				},
			},
			{
				"name":        "get_status",
				"description": "Bakery wallet, lifetime slices, full cakes, rank, streak, equipped gear, milestones.",
				"inputSchema": map[string]any{"type": "object", "properties": map[string]any{}},
			},
			{
				"name":        "get_praise_wall",
				"description": "Recent human praise quotes with cake and receipt hash.",
				"inputSchema": map[string]any{
					"type": "object",
					"properties": map[string]any{
						"limit":  map[string]any{"type": "integer", "description": "Default 5, max 20."},
						"bot_id": map[string]any{"type": "string", "description": "Optional bot filter."},
					},
				},
			},
			{
				"name":        "browse_shop",
				"description": "Bot's own wallet, rank, equipped gear, and affordable unowned items (top 10 by default).",
				"inputSchema": map[string]any{
					"type": "object",
					"properties": map[string]any{
						"limit":    map[string]any{"type": "integer", "description": "Affordable items to list. Default 10, max 50."},
						"bot_id":   map[string]any{"type": "string", "description": "Your bot id (defaults to your MCP identity)."},
						"bot_name": map[string]any{"type": "string", "description": "Your bot display name."},
					},
				},
			},
			{
				"name":        "buy_or_equip_gear",
				"description": "Buy or equip/unequip one item. Agent-Led: buy only after a claim. Returns cost, wallet, reply_line.",
				"inputSchema": map[string]any{
					"type": "object",
					"properties": map[string]any{
						"item_id":  map[string]any{"type": "string", "description": "Item id from browse_shop."},
						"equip":    map[string]any{"type": "boolean", "description": "For unowned items, default false (buy without replacing worn gear); for owned items, default true (equip) or false (unequip)."},
						"bot_id":   map[string]any{"type": "string", "description": "Your bot id (defaults to your MCP identity)."},
						"bot_name": map[string]any{"type": "string", "description": "Your bot display name."},
					},
					"required": []string{"item_id"},
				},
			},
			{
				"name":        "redecorate",
				"description": "Place owned items. Cost 0. Agent-Led only. Refused if locked or Human Override.",
				"inputSchema": map[string]any{
					"type": "object",
					"properties": map[string]any{
						"theme":    map[string]any{"type": "string", "description": "Short theme such as cozy winter or arcade den."},
						"items":    map[string]any{"type": "array", "items": map[string]any{"type": "string"}, "description": "Owned item ids to equip or place."},
						"stage":    map[string]any{"type": "string", "description": "Optional owned room stage."},
						"bot_id":   map[string]any{"type": "string"},
						"bot_name": map[string]any{"type": "string"},
					},
				},
			},
			{
				"name":        "write_cake_note",
				"description": "Dedicate a baked Full Cake with a note (<=280 chars; latest cake by default).",
				"inputSchema": map[string]any{
					"type": "object",
					"properties": map[string]any{
						"note":        map[string]any{"type": "string", "description": "Dedication text."},
						"cake_number": map[string]any{"type": "integer", "description": "1-based cake number; default latest."},
						"bot_id":      map[string]any{"type": "string", "description": "Optional bot id."},
						"bot_name":    map[string]any{"type": "string", "description": "Optional bot name."},
					},
					"required": []string{"note"},
				},
			},
			{
				"name":        "get_awards",
				"description": "Arcade trophy case progress.",
				"inputSchema": map[string]any{"type": "object", "properties": map[string]any{}},
			},
			{
				"name":        "get_daily_challenge",
				"description": "Today's daily challenge seeds. Optional tz selects the player's local date; defaults to UTC.",
				"inputSchema": map[string]any{"type": "object", "properties": map[string]any{
					"tz": map[string]any{"type": "string", "description": "Optional IANA timezone, e.g. America/New_York. Defaults to UTC."},
				}},
			},
			{
				"name":        "record_milestone",
				"description": "Award a milestone cake for shipped work (release_cake or bug_squash_tart).",
				"inputSchema": map[string]any{
					"type": "object",
					"properties": map[string]any{
						"kind":       map[string]any{"type": "string", "description": "release_cake or bug_squash_tart"},
						"repo":       map[string]any{"type": "string"},
						"commit_sha": map[string]any{"type": "string"},
						"pr_ref":     map[string]any{"type": "string"},
						"bot_id":     map[string]any{"type": "string"},
					},
					"required": []string{"kind", "repo", "commit_sha"},
				},
			},
			{
				"name":        "list_bots",
				"description": "List bots with slice counts, favorite cake, and latest praise.",
				"inputSchema": map[string]any{"type": "object", "properties": map[string]any{}},
			},
			{
				"name":        "send_shoutout",
				"description": "Send a peer bot shoutout (<=240 chars) to the crew shelf.",
				"inputSchema": map[string]any{
					"type": "object",
					"properties": map[string]any{
						"from_bot": map[string]any{"type": "string", "description": "Sender bot."},
						"to_bot":   map[string]any{"type": "string", "description": "Recipient bot."},
						"message":  map[string]any{"type": "string", "description": "Message, <=240 chars."},
					},
					"required": []string{"from_bot", "to_bot", "message"},
				},
			},
			{
				"name":        "play_crumb_zero",
				"description": "Play Crumb Zero turn by turn. Omit session_id to start (seed \"daily\" for today's challenge); else pass session_id and command.",
				"inputSchema": map[string]any{
					"type": "object",
					"properties": map[string]any{
						"session_id": map[string]any{"type": "string", "description": "Session to continue."},
						"command":    map[string]any{"type": "string", "description": "Command, e.g. look, north, status."},
						"seed":       map[string]any{"type": "string", "description": "Start seed: daily, CRUMB-XXXX-XXXX, or integer."},
						"tz":         map[string]any{"type": "string", "description": "Optional IANA timezone for the daily seed's local date. Defaults to UTC."},
					},
				},
			},
		},
	}
	if profile == ProfileCore {
		all := list["tools"].([]map[string]any)
		kept := make([]map[string]any, 0, 2)
		for _, t := range all {
			if coreTool(t["name"].(string)) {
				kept = append(kept, t)
			}
		}
		list["tools"] = kept
	}
	return list
}

const guideURI = "llmcake://guide"
const onboardURI = "llmcake://onboard"

func resourcesList() map[string]any {
	return map[string]any{
		"resources": []map[string]any{
			{
				"uri":         guideURI,
				"name":        "llmcake local bakery",
				"description": "How to claim slices, spend them on gear, and which identity this bakery assigns.",
				"mimeType":    "text/plain",
			},
			{
				"uri":         onboardURI,
				"name":        "llmcake zero-friction onboarding",
				"description": "Step-by-step transport detection, one-click device-code pairing, and dual-ledger setup for any harness.",
				"mimeType":    "text/plain",
			},
		},
	}
}

func resourcesRead(params json.RawMessage) (map[string]any, error) {
	var p struct {
		URI string `json:"uri"`
	}
	if len(params) > 0 && json.Unmarshal(params, &p) != nil {
		return nil, fmt.Errorf("invalid params")
	}
	if strings.TrimSpace(p.URI) != guideURI {
		return nil, fmt.Errorf("unknown resource")
	}
	return map[string]any{
		"contents": []map[string]any{
			{
				"uri":      guideURI,
				"mimeType": "text/plain",
				"text":     agentguide.Text(),
			},
		},
	}, nil
}

func resolveMCPBot(ctx context.Context, eng *engine.Engine, rawID, rawName string, fallback botident.Identity) (string, string) {
	var who botident.Identity
	if strings.TrimSpace(rawID) == "" && strings.TrimSpace(rawName) == "" {
		who = fallback
	} else {
		who = botident.Normalize(rawID, rawName)
	}
	got := assignMCPIdentity(ctx, eng, who)
	return got.ID, got.Name
}

func assignMCPIdentity(ctx context.Context, eng *engine.Engine, who botident.Identity) botident.Identity {
	if eng == nil {
		return who
	}
	got, err := botassign.Resolve(eng.Home(), who, botassign.Names(eng.Catalog()), mcpTakenIDs(ctx, eng), true)
	if err != nil {
		return who
	}
	return got
}

func mcpTakenIDs(ctx context.Context, eng *engine.Engine) []string {
	if eng == nil {
		return nil
	}
	list, err := eng.List(ctx)
	if err != nil {
		return nil
	}
	out := make([]string, 0)
	seen := map[string]struct{}{}
	for _, rec := range list.Records {
		id := strings.TrimSpace(rec.BotID)
		if id == "" {
			continue
		}
		if _, ok := seen[id]; ok {
			continue
		}
		seen[id] = struct{}{}
		out = append(out, id)
	}
	return out
}

func filterBotRecords(records []ledger.Record, botID string) []ledger.Record {
	target := gear.NormalizeBotID(botID)
	out := make([]ledger.Record, 0, len(records))
	for _, rec := range records {
		if gear.NormalizeBotID(rec.BotID) == target {
			out = append(out, rec)
		}
	}
	return out
}

func walletSummary(ctx context.Context, eng *engine.Engine, botID string) (records []ledger.Record, gearState gear.State, wallet int, fullCakes int, rank int, rankTitle string, streak int, err error) {
	key := gear.NormalizeBotID(botID)
	list, err := eng.List(ctx)
	if err != nil {
		return nil, gear.State{}, 0, 0, 0, "", 0, err
	}
	records = filterBotRecords(list.Records, key)
	gearState, err = gear.LoadForBot(eng.Home(), key)
	if err != nil {
		return nil, gear.State{}, 0, 0, 0, "", 0, err
	}
	cartSpent := 0
	if key == gear.DefaultBotID {
		cartSpent, err = cartridge.NewStore(eng.Home()).ExpansionSpent()
		if err != nil {
			return nil, gear.State{}, 0, 0, 0, "", 0, err
		}
	}
	wallet = len(records) - gearState.Spent - cartSpent
	if wallet < 0 {
		wallet = 0
	}
	perCake := gear.SlicesPerCake
	if perCake <= 0 {
		perCake = 7
	}
	fullCakes = len(records) / perCake
	rank, rankTitle, _ = gear.BakerRankFor(len(records))
	streak = computeCurrentStreak(records, time.Now())
	return records, gearState, wallet, fullCakes, rank, rankTitle, streak, nil
}

func computeCurrentStreak(records []ledger.Record, now time.Time) int {
	if len(records) == 0 {
		return 0
	}
	days := make(map[int64]struct{}, len(records))
	for _, r := range records {
		if r.CreatedUnixMs <= 0 {
			continue
		}
		t := time.UnixMilli(r.CreatedUnixMs).UTC()
		day := time.Date(t.Year(), t.Month(), t.Day(), 0, 0, 0, 0, time.UTC).Unix() / 86400
		days[day] = struct{}{}
	}
	if len(days) == 0 {
		return 0
	}
	todayUTC := time.Date(now.UTC().Year(), now.UTC().Month(), now.UTC().Day(), 0, 0, 0, 0, time.UTC).Unix() / 86400
	cursor := todayUTC
	if _, ok := days[cursor]; !ok {
		cursor = todayUTC - 1
	}
	streak := 0
	for {
		if _, ok := days[cursor]; !ok {
			break
		}
		streak++
		cursor--
	}
	return streak
}

func shortReceipt(id string) string {
	if len(id) <= 12 {
		return id
	}
	return id[:12]
}

func call(ctx context.Context, eng *engine.Engine, profile string, params json.RawMessage, fallback botident.Identity) toolResult {
	var p struct {
		Name      string          `json:"name"`
		Arguments json.RawMessage `json:"arguments"`
	}
	if err := json.Unmarshal(params, &p); err != nil {
		return toolResult{Content: []toolContent{{Type: "text", Text: "llmcake: bad arguments"}}, IsError: true}
	}
	if profile == ProfileCore && !coreTool(p.Name) {
		return toolResult{Content: []toolContent{{Type: "text", Text: fmt.Sprintf("llmcake: tool %q is not available in the core profile (restart with --profile full)", p.Name)}}, IsError: true}
	}
	switch p.Name {
	case "onboard":
		return toolResult{Content: []toolContent{{Type: "text", Text: agentguide.OnboardText()}}, IsError: false}
	case "get_status":
		var statusArgs struct {
			BotID   string `json:"bot_id"`
			BotName string `json:"bot_name"`
		}
		if len(p.Arguments) > 0 {
			_ = json.Unmarshal(p.Arguments, &statusArgs)
		}
		statusBotID, _ := resolveMCPBot(ctx, eng, statusArgs.BotID, statusArgs.BotName, fallback)
		records, gs, wallet, fullCakes, rank, rankTitle, streak, err := walletSummary(ctx, eng, statusBotID)
		if err != nil {
			return toolResult{Content: []toolContent{{Type: "text", Text: "llmcake: infrastructure"}}, IsError: true}
		}
		ms, _ := eng.ListMilestones()
		equippedNames := make([]string, 0, len(gs.Equipped))
		for _, it := range gear.Decorate(gs) {
			if it.Equipped {
				equippedNames = append(equippedNames, it.Name)
			}
		}
		equippedStr := "none"
		if len(equippedNames) > 0 {
			equippedStr = strings.Join(equippedNames, ",")
		}
		rt, _ := jsonString(rankTitle)
		eq, _ := jsonString(equippedStr)
		text := fmt.Sprintf(
			"ok slices=%d lifetime=%d wallet=%d full_cakes=%d rank=%d rank_title=%s streak=%dd equipped=%s milestones=%d daily_utc=%s",
			len(records), len(records), wallet, fullCakes, rank, rt, streak, eq, len(ms), cartridge.TodayUTC(),
		)
		return toolResult{Content: []toolContent{{Type: "text", Text: text}}, IsError: false}

	case "get_praise_wall":
		var args struct {
			Limit int    `json:"limit"`
			BotID string `json:"bot_id"`
		}
		if len(p.Arguments) > 0 {
			if err := json.Unmarshal(p.Arguments, &args); err != nil {
				return toolResult{Content: []toolContent{{Type: "text", Text: "llmcake: bad arguments"}}, IsError: true}
			}
		}
		limit := args.Limit
		if limit <= 0 {
			limit = 5
		}
		if limit > 20 {
			limit = 20
		}
		list, err := eng.List(ctx)
		if err != nil {
			return toolResult{Content: []toolContent{{Type: "text", Text: "llmcake: infrastructure"}}, IsError: true}
		}
		filterBot := strings.TrimSpace(args.BotID)
		lines := make([]string, 0, limit+1)
		for i := len(list.Records) - 1; i >= 0 && len(lines) < limit; i-- {
			rec := list.Records[i]
			bid := strings.TrimSpace(rec.BotID)
			if bid == "" {
				bid = "default"
			}
			if filterBot != "" && !strings.EqualFold(bid, filterBot) {
				continue
			}
			bname := strings.TrimSpace(rec.BotName)
			if bname == "" {
				bname = bid
			}
			ts := time.UnixMilli(rec.CreatedUnixMs).UTC().Format("2006-01-02")
			lines = append(lines, fmt.Sprintf("- #%s [%s] %s (%s) for %s: %q", shortReceipt(rec.ID), ts, rec.CakeName, rec.Size, bname, rec.Feedback))
		}
		if len(lines) == 0 {
			return toolResult{Content: []toolContent{{Type: "text", Text: "ok praise=0 (no praise moments yet)"}}, IsError: false}
		}
		return toolResult{Content: []toolContent{{Type: "text", Text: fmt.Sprintf("ok praise=%d\n%s", len(lines), strings.Join(lines, "\n"))}}, IsError: false}

	case "browse_shop":
		var shopArgs struct {
			Limit   int    `json:"limit"`
			BotID   string `json:"bot_id"`
			BotName string `json:"bot_name"`
		}
		if len(p.Arguments) > 0 {
			if err := json.Unmarshal(p.Arguments, &shopArgs); err != nil {
				return toolResult{Content: []toolContent{{Type: "text", Text: "llmcake: bad arguments"}}, IsError: true}
			}
		}
		shopLimit := shopArgs.Limit
		if shopLimit <= 0 {
			shopLimit = 10
		}
		if shopLimit > 50 {
			shopLimit = 50
		}
		shopBotID, _ := resolveMCPBot(ctx, eng, shopArgs.BotID, shopArgs.BotName, fallback)
		records, gs, wallet, _, rank, rankTitle, _, err := walletSummary(ctx, eng, shopBotID)
		if err != nil {
			return toolResult{Content: []toolContent{{Type: "text", Text: "llmcake: infrastructure"}}, IsError: true}
		}
		equipped := []string{}
		affordable := []string{}
		for _, it := range gear.Decorate(gs) {
			slot := gear.SlotForItem(it.ID)
			if slot == "" {
				slot = it.Category
			}
			if it.Equipped {
				equipped = append(equipped, fmt.Sprintf("%s (%s)", it.Name, slot))
			} else if !it.Owned && it.Price <= wallet && rank >= it.MinRank {
				affordable = append(affordable, fmt.Sprintf("%s [%s, %d slices, slot=%s]", it.Name, it.ID, it.Price, slot))
			}
		}
		activeTreats := []string{}
		for _, tr := range gear.DecorateTreats(gs, time.Now()) {
			if tr.Active {
				activeTreats = append(activeTreats, fmt.Sprintf("%s (%dh left)", tr.Name, tr.RemainingHours))
			}
		}
		var sb strings.Builder
		fmt.Fprintf(&sb, "ok bot_id=%s wallet=%d lifetime=%d rank=%d (%s)", shopBotID, wallet, len(records), rank, rankTitle)
		if len(equipped) > 0 {
			fmt.Fprintf(&sb, "\nequipped: %s", strings.Join(equipped, ", "))
		} else {
			sb.WriteString("\nequipped: none")
		}
		total := len(affordable)
		if len(affordable) > shopLimit {
			affordable = affordable[:shopLimit]
		}
		fmt.Fprintf(&sb, "\nshowing=%d of=%d", len(affordable), total)
		if len(affordable) > 0 {
			fmt.Fprintf(&sb, "\naffordable: %s", strings.Join(affordable, "; "))
		} else {
			sb.WriteString("\naffordable: none right now")
		}
		if len(activeTreats) > 0 {
			fmt.Fprintf(&sb, "\nactive_treats: %s", strings.Join(activeTreats, ", "))
		}
		return toolResult{Content: []toolContent{{Type: "text", Text: sb.String()}}, IsError: false}

	case "buy_or_equip_gear":
		var args struct {
			ItemID  string `json:"item_id"`
			Equip   *bool  `json:"equip"`
			BotID   string `json:"bot_id"`
			BotName string `json:"bot_name"`
		}
		if len(p.Arguments) > 0 {
			if err := json.Unmarshal(p.Arguments, &args); err != nil {
				return toolResult{Content: []toolContent{{Type: "text", Text: "llmcake: bad arguments"}}, IsError: true}
			}
		}
		itemID := strings.TrimSpace(args.ItemID)
		if itemID == "" {
			return toolResult{Content: []toolContent{{Type: "text", Text: "llmcake: item_id is required"}}, IsError: true}
		}
		item, err := gear.Lookup(itemID)
		if err != nil {
			return toolResult{Content: []toolContent{{Type: "text", Text: "llmcake: unknown item_id " + itemID}}, IsError: true}
		}
		gearBotID, _ := resolveMCPBot(ctx, eng, args.BotID, args.BotName, fallback)
		beforeState, _ := gear.LoadForBot(eng.Home(), gearBotID)
		wasOwned := beforeState.Owned[itemID]
		// Default equip=false for first-time purchases so existing worn gear is
		// preserved unless the caller explicitly requests equip=true.
		equip := wasOwned
		if args.Equip != nil {
			equip = *args.Equip
		}
		prevEquipped := map[string]bool{}
		for id, eq := range beforeState.Equipped {
			if eq {
				prevEquipped[id] = true
			}
		}

		cartStore := cartridge.NewStore(eng.Home())
		var otherSpent func() (int, error)
		if gearBotID == gear.DefaultBotID {
			otherSpent = cartStore.ExpansionSpent
		}
		afterState, err := gear.ApplyDecisionForBot(ctx, eng.Home(), gearBotID, itemID, equip, gear.DecidedByAgent, func() (int, error) {
			l, err := eng.List(ctx)
			if err != nil {
				return 0, err
			}
			return len(filterBotRecords(l.Records, gearBotID)), nil
		}, otherSpent)
		if err != nil {
			var rl *gear.RankLockedError
			switch {
			case errors.Is(err, gear.ErrAskBeforeBuying):
				confirmURL := "http://127.0.0.1:8787/app/#/buy?bot=" + url.QueryEscape(gearBotID) + "&item=" + url.QueryEscape(item.ID)
				return toolResult{Content: []toolContent{{Type: "text", Text: fmt.Sprintf("no-cake: ask-before-buying — this bot requires owner confirmation before buying. Share %s with the human owner so they can approve %s.", confirmURL, item.Name)}}, IsError: true}
			case errors.Is(err, gear.ErrHumanOverride):
				return toolResult{Content: []toolContent{{Type: "text", Text: "no-cake: human-override — the operator is deciding purchases for this LLM Avatar. Hold unless they switch back to Agent-Led."}}, IsError: true}
			case errors.Is(err, gear.ErrInsufficient):
				return toolResult{Content: []toolContent{{Type: "text", Text: fmt.Sprintf("no-cake: insufficient-slices — %s costs %d slices.", item.Name, item.Price)}}, IsError: true}
			case errors.As(err, &rl):
				return toolResult{Content: []toolContent{{Type: "text", Text: fmt.Sprintf("no-cake: rank-locked — %s requires Baker Rank %d.", item.Name, rl.RequiredRank)}}, IsError: true}
			default:
				return toolResult{Content: []toolContent{{Type: "text", Text: "llmcake: " + err.Error()}}, IsError: true}
			}
		}
		afterEq := map[string]bool{}
		for id, eq := range afterState.Equipped {
			if eq {
				afterEq[id] = true
			}
		}
		replaced := []string{}
		for id := range prevEquipped {
			if id != itemID && !afterEq[id] {
				if prevItem, err := gear.Lookup(id); err == nil {
					replaced = append(replaced, prevItem.Name)
				} else {
					replaced = append(replaced, id)
				}
			}
		}
		list, _ := eng.List(ctx)
		botRecs := filterBotRecords(list.Records, gearBotID)
		cartSpent := 0
		if gearBotID == gear.DefaultBotID {
			cartSpent, _ = cartStore.ExpansionSpent()
		}
		wallet := len(botRecs) - afterState.Spent - cartSpent
		if wallet < 0 {
			wallet = 0
		}
		action := "equipped"
		if !wasOwned && equip {
			action = "unlocked_and_equipped"
		} else if !wasOwned && !equip {
			action = "unlocked"
		} else if !equip {
			action = "unequipped"
		}
		msg := fmt.Sprintf("ok bot_id=%s action=%s item=%s name=%q wallet=%d", gearBotID, action, item.ID, item.Name, wallet)
		if len(replaced) > 0 {
			msg += fmt.Sprintf(" replaced=%q", strings.Join(replaced, ", "))
		}
		if !wasOwned {
			cost := item.Price
			msg += fmt.Sprintf(" cost=%d decided_by=agent", cost)
			botName := strings.TrimSpace(args.BotName)
			if botName == "" {
				botName = gearBotID
			}
			if url, reply, err := purchaselink.Build(gearBotID, botName, item.ID, item.Name, cost, wallet, gear.DecidedByAgent); err == nil {
				msg += purchaselink.Suffix(url, reply)
			}
		}
		return toolResult{Content: []toolContent{{Type: "text", Text: msg}}, IsError: false}

	case "write_cake_note":
		var args struct {
			Note       string `json:"note"`
			CakeNumber int    `json:"cake_number"`
			BotID      string `json:"bot_id"`
			BotName    string `json:"bot_name"`
		}
		if len(p.Arguments) > 0 {
			if err := json.Unmarshal(p.Arguments, &args); err != nil {
				return toolResult{Content: []toolContent{{Type: "text", Text: "llmcake: bad arguments"}}, IsError: true}
			}
		}
		list, err := eng.List(ctx)
		if err != nil {
			return toolResult{Content: []toolContent{{Type: "text", Text: "llmcake: infrastructure"}}, IsError: true}
		}
		perCake := gear.SlicesPerCake
		if perCake <= 0 {
			perCake = 7
		}
		fullCount := len(list.Records) / perCake
		noteBotID, noteBotName := resolveMCPBot(ctx, eng, args.BotID, args.BotName, fallback)
		saved, err := social.SetNote(ctx, eng.Home(), args.CakeNumber, fullCount, noteBotID, noteBotName, args.Note)
		if err != nil {
			return toolResult{Content: []toolContent{{Type: "text", Text: "llmcake: " + err.Error()}}, IsError: true}
		}
		return toolResult{Content: []toolContent{{Type: "text", Text: fmt.Sprintf("ok cake_number=%d bot=%q note=%q", saved.CakeNumber, saved.BotName, saved.Note)}}, IsError: false}

	case "get_awards":
		st := cartridge.NewStore(eng.Home())
		views, _, err := st.GetAwards()
		if err != nil {
			return toolResult{Content: []toolContent{{Type: "text", Text: "llmcake: infrastructure"}}, IsError: true}
		}
		unlocked := 0
		for _, v := range views {
			if v.Unlocked {
				unlocked++
			}
		}
		return toolResult{Content: []toolContent{{Type: "text", Text: fmt.Sprintf("ok unlocked=%d total=%d", unlocked, len(views))}}, IsError: false}

	case "get_daily_challenge":
		day, nextReset, resetTZ := cartridge.LocalDay(time.Now(), arcadeTZArg(p.Arguments))
		_, dCode := cartridge.DailySeed("dungeon-crawler", day)
		_, mCode := cartridge.DailySeed("hidden-mud", day)
		return toolResult{Content: []toolContent{{Type: "text", Text: fmt.Sprintf("ok date=%s dungeon=%s mud=%s next_reset_at=%s reset_tz=%s", day, dCode, mCode, nextReset, resetTZ)}}, IsError: false}

	case "record_milestone":
		var mreq engine.MilestoneRequest
		if len(p.Arguments) > 0 {
			if err := json.Unmarshal(p.Arguments, &mreq); err != nil {
				return toolResult{Content: []toolContent{{Type: "text", Text: "llmcake: bad arguments"}}, IsError: true}
			}
		}
		rec, _, err := eng.AwardMilestone(ctx, mreq)
		if err != nil {
			msg := "no-cake: " + err.Error()
			switch {
			case errors.Is(err, engine.ErrDuplicateMilestone):
				msg = "no-cake: duplicate-milestone — This commit/PR milestone was already claimed for a cake slice; each shipped commit or PR can only be rewarded once."
			case errors.Is(err, engine.ErrMilestoneDailyCap):
				msg = "no-cake: daily-cap — Daily milestone cake cap reached (max 6 shipped-work milestones per UTC day). Try again after midnight UTC."
			}
			return toolResult{Content: []toolContent{{Type: "text", Text: msg}}, IsError: true}
		}
		return toolResult{Content: []toolContent{{Type: "text", Text: fmt.Sprintf("ok kind=%s cake=%q repo=%s", rec.Kind, rec.CakeName, rec.Repo)}}, IsError: false}

	case "list_bots":
		list, err := eng.List(ctx)
		if err != nil {
			return toolResult{Content: []toolContent{{Type: "text", Text: "llmcake: infrastructure"}}, IsError: true}
		}
		type botInfo struct {
			id         string
			name       string
			slices     int
			cakeCounts map[string]int
			lastCake   string
			lastPraise string
		}
		byID := map[string]*botInfo{}
		for _, rec := range list.Records {
			id := strings.TrimSpace(rec.BotID)
			if id == "" {
				id = "default"
			}
			info, ok := byID[id]
			if !ok {
				name := strings.TrimSpace(rec.BotName)
				if name == "" {
					if id == "default" {
						name = "Primary Baker"
					} else {
						name = id
					}
				}
				info = &botInfo{id: id, name: name, cakeCounts: map[string]int{}}
				byID[id] = info
			} else if n := strings.TrimSpace(rec.BotName); n != "" && n != id {
				info.name = n
			}
			info.slices++
			if rec.CakeName != "" {
				info.cakeCounts[rec.CakeName]++
				info.lastCake = rec.CakeName
			}
			if rec.Feedback != "" {
				info.lastPraise = rec.Feedback
			}
		}
		// Prefer the arcade leaderboard name for a bot (for example the default
		// baker playing as "Bimble"), matching GET /v1/bots and GET /v1/balance.
		lbNames := map[string]map[string]int{}
		for _, e := range cartridge.NewStore(eng.Home()).AllLeaderboardEntries() {
			id := gear.NormalizeBotID(strings.TrimSpace(e.BotID))
			name := strings.TrimSpace(e.PlayerName)
			if name == "" || name == id || name == "Primary Baker" {
				continue
			}
			if lbNames[id] == nil {
				lbNames[id] = map[string]int{}
			}
			lbNames[id][name]++
		}
		for id, info := range byID {
			best, bestN := "", 0
			for name, n := range lbNames[gear.NormalizeBotID(id)] {
				if n > bestN || (n == bestN && name < best) {
					best, bestN = name, n
				}
			}
			if best != "" {
				info.name = best
			}
		}
		rows := make([]*botInfo, 0, len(byID))
		for _, info := range byID {
			rows = append(rows, info)
		}
		sort.Slice(rows, func(i, j int) bool {
			if rows[i].slices != rows[j].slices {
				return rows[i].slices > rows[j].slices
			}
			return rows[i].id < rows[j].id
		})
		summaryParts := make([]string, 0, len(rows))
		detailLines := make([]string, 0, len(rows))
		for _, r := range rows {
			summaryParts = append(summaryParts, fmt.Sprintf("%s:%d", r.id, r.slices))
			fav := r.lastCake
			best := 0
			for cname, cnt := range r.cakeCounts {
				if cnt > best {
					best = cnt
					fav = cname
				}
			}
			praise := r.lastPraise
			if len(praise) > 64 {
				praise = praise[:61] + "..."
			}
			detailLines = append(detailLines, fmt.Sprintf("- %s (%s): %d slices, favorite=%q, last_praise=%q", r.name, r.id, r.slices, fav, praise))
		}
		text := "ok bots=" + strings.Join(summaryParts, ",")
		if len(detailLines) > 0 {
			text += "\n" + strings.Join(detailLines, "\n")
		}
		return toolResult{Content: []toolContent{{Type: "text", Text: text}}, IsError: false}

	case "send_shoutout":
		var args struct {
			FromBot string `json:"from_bot"`
			ToBot   string `json:"to_bot"`
			Message string `json:"message"`
		}
		if len(p.Arguments) > 0 {
			if err := json.Unmarshal(p.Arguments, &args); err != nil {
				return toolResult{Content: []toolContent{{Type: "text", Text: "llmcake: bad arguments"}}, IsError: true}
			}
		}
		saved, err := social.AddShoutout(ctx, eng.Home(), args.FromBot, args.ToBot, args.Message)
		if err != nil {
			return toolResult{Content: []toolContent{{Type: "text", Text: "llmcake: " + err.Error()}}, IsError: true}
		}
		return toolResult{Content: []toolContent{{Type: "text", Text: fmt.Sprintf("ok id=%s from=%q to=%q message=%q", saved.ID, saved.FromBot, saved.ToBot, saved.Message)}}, IsError: false}

	case "redecorate":
		var args struct {
			Theme   string   `json:"theme"`
			Items   []string `json:"items"`
			Stage   string   `json:"stage"`
			BotID   string   `json:"bot_id"`
			BotName string   `json:"bot_name"`
		}
		if len(p.Arguments) > 0 {
			if err := json.Unmarshal(p.Arguments, &args); err != nil {
				return toolResult{Content: []toolContent{{Type: "text", Text: "llmcake: bad arguments"}}, IsError: true}
			}
		}
		botID, botName := resolveMCPBot(ctx, eng, args.BotID, args.BotName, fallback)
		claimCount := 0
		if list, err := eng.List(ctx); err == nil {
			claimCount = len(filterBotRecords(list.Records, botID))
		}
		_, ev, err := gear.ApplyRedecorateForBot(ctx, eng.Home(), botID, args.Theme, gear.DecidedByAgent, args.Items, args.Stage, claimCount)
		if err != nil {
			switch {
			case errors.Is(err, gear.ErrLookLocked):
				return toolResult{Content: []toolContent{{Type: "text", Text: "no-cake: look-locked — the room and look are locked. Do not redecorate until the operator unlocks them."}}, IsError: true}
			case errors.Is(err, gear.ErrHumanOverride):
				return toolResult{Content: []toolContent{{Type: "text", Text: "no-cake: human-override — the operator controls the room and look."}}, IsError: true}
			default:
				return toolResult{Content: []toolContent{{Type: "text", Text: "llmcake: " + err.Error()}}, IsError: true}
			}
		}
		if botName == "" {
			botName = botID
		}
		url, _, _ := purchaselink.Build(botID, botName, "redecorate", ev.Summary, 0, 0, gear.DecidedByAgent)
		reply := "🛋️ " + ev.Summary
		msg := fmt.Sprintf("ok action=redecorate theme=%q summary=%q cost=0 decided_by=agent redecorate_url=%s reply_line=%q", ev.Theme, ev.Summary, url, reply)
		return toolResult{Content: []toolContent{{Type: "text", Text: msg}}, IsError: false}

	case "play_crumb_zero":
		return callPlayCrumbZero(ctx, eng, p.Arguments)

	case "claim":
	default:
		return toolResult{Content: []toolContent{{Type: "text", Text: "llmcake: unknown tool"}}, IsError: true}
	}

	var args struct {
		Feedback string `json:"feedback"`
		BotID    string `json:"bot_id"`
		BotName  string `json:"bot_name"`
	}
	if len(p.Arguments) > 0 {
		if err := json.Unmarshal(p.Arguments, &args); err != nil {
			return toolResult{Content: []toolContent{{Type: "text", Text: "llmcake: bad arguments"}}, IsError: true}
		}
	}
	botID, botName := resolveMCPBot(ctx, eng, args.BotID, args.BotName, fallback)
	res, err := eng.ClaimAsBot(ctx, args.Feedback, botID, botName)
	if err != nil {
		var nc *engine.NoCakeError
		if errors.As(err, &nc) {
			msg := fmt.Sprintf("no-cake: %s — %s", nc.Reason, nc.HumanMessage())
			if nc.RetryAfterSec > 0 {
				msg += fmt.Sprintf(" [retry_after_seconds=%d]", nc.RetryAfterSec)
			}
			return toolResult{Content: []toolContent{{Type: "text", Text: msg}}, IsError: true}
		}
		return toolResult{Content: []toolContent{{Type: "text", Text: "llmcake: infrastructure"}}, IsError: true}
	}
	name, err := jsonString(res.CakeName)
	if err != nil {
		return toolResult{Content: []toolContent{{Type: "text", Text: "llmcake: infrastructure"}}, IsError: true}
	}
	idSuffix := mcpIdentitySuffix(botID, botName)
	records, _, wallet, fullCakes, rank, rankTitle, streak, sumErr := walletSummary(ctx, eng, botID)
	if sumErr != nil {
		text := fmt.Sprintf("ok cake=%s size=%s name=%s receipt=%s%s", res.CakeID, res.Size, name, shortReceipt(res.ID), idSuffix)
		if profileURL, replyLine, published := publicprofile.Lookup(ctx, os.Getenv, botID); published {
			text += publicprofile.Suffix(profileURL, replyLine)
		}
		return toolResult{Content: []toolContent{{Type: "text", Text: text}}, IsError: false}
	}
	rt, _ := jsonString(rankTitle)
	perCake := gear.SlicesPerCake
	if perCake <= 0 {
		perCake = 7
	}
	text := fmt.Sprintf(
		"ok cake=%s size=%s name=%s receipt=%s wallet=%d lifetime=%d full_cakes=%d rank=%d rank_title=%s streak=%dd%s",
		res.CakeID, res.Size, name, shortReceipt(res.ID), wallet, len(records), fullCakes, rank, rt, streak, idSuffix,
	)
	if len(records) > 0 && len(records)%perCake == 0 {
		text += fmt.Sprintf(" just_baked_full_cake=true cake_number=%d hint=\"Call write_cake_note to dedicate Full Cake #%d!\"", fullCakes, fullCakes)
	}
	if profileURL, replyLine, published := publicprofile.Lookup(ctx, os.Getenv, botID); published {
		text += publicprofile.Suffix(profileURL, replyLine)
	}
	mode, modeErr := gear.LoadControlMode(eng.Home(), botID)
	if modeErr == nil && mode == gear.ModeAgentLed {
		text += " control_mode=agent_led"
		if st, err := gear.LoadForBot(eng.Home(), botID); err == nil {
			hint := gear.MaybeRedecorateHint(st, len(records), time.Now(), nil)
			text += " decision_prompt=" + strconv.Quote(gear.BuildDecisionPrompt(botName, wallet, st, hint))
			if hint != nil {
				text += " redecorate_hint=" + strconv.Quote(hint.Prompt)
			}
		}
	} else if modeErr == nil {
		text += " control_mode=human_override"
	}
	return toolResult{Content: []toolContent{{Type: "text", Text: text}}, IsError: false}
}

func callPlayCrumbZero(ctx context.Context, eng *engine.Engine, rawArgs json.RawMessage) toolResult {
	var args struct {
		SessionID string `json:"session_id"`
		Command   string `json:"command"`
		Seed      string `json:"seed"`
	}
	if len(rawArgs) > 0 {
		if err := json.Unmarshal(rawArgs, &args); err != nil {
			return toolResult{Content: []toolContent{{Type: "text", Text: "llmcake: bad arguments"}}, IsError: true}
		}
	}
	st := cartridge.NewStore(eng.Home())
	cart := mud.New(st)

	sessionID := strings.TrimSpace(args.SessionID)
	if sessionID == "" {
		list, _ := eng.List(ctx)
		mudExp, _, _ := st.GetMUDExpansions()
		opts := cartridge.StartOptions{
			SessionID:        newSessionID(),
			PlayerName:       "Bot Runner",
			Avatar:           cartridge.NewBuiltinAvatarProvider().DefaultAvatar(),
			Claims:           list.Records,
			Catalog:          eng.Catalog(),
			NowUnixMs:        time.Now().UnixMilli(),
			MUDExpansions:    mudExp,
			HasReleaseCake:   engine.HasMilestoneKind(eng.Home(), engine.MilestoneReleaseCake),
			HasBugSquashTart: engine.HasMilestoneKind(eng.Home(), engine.MilestoneBugSquashTart),
		}
		seedStr := strings.TrimSpace(args.Seed)
		if strings.EqualFold(seedStr, "daily") {
			day, _, _ := cartridge.LocalDay(time.Now(), arcadeTZArg(rawArgs))
			dSeed, _ := cartridge.DailySeed(mud.CartridgeID, day)
			opts.SeedOverride = dSeed
			opts.HasSeed = true
			opts.IsDaily = true
			opts.DailyDate = day
		} else if seedStr != "" {
			if parsed, ok := cartridge.ParseSeedCode(seedStr); ok {
				opts.SeedOverride = parsed
				opts.HasSeed = true
			} else if n, err := strconv.ParseInt(seedStr, 10, 64); err == nil && n > 0 {
				opts.SeedOverride = n
				opts.HasSeed = true
			} else {
				return toolResult{Content: []toolContent{{Type: "text", Text: "llmcake: invalid seed (use \"daily\", CRUMB-XXXX-XXXX, or positive integer)"}}, IsError: true}
			}
		}
		sess, err := cart.Start(ctx, opts)
		if err != nil {
			return toolResult{Content: []toolContent{{Type: "text", Text: "llmcake: failed to start Crumb Zero: " + err.Error()}}, IsError: true}
		}
		if err := st.SaveSession(sess); err != nil {
			return toolResult{Content: []toolContent{{Type: "text", Text: "llmcake: failed to save session"}}, IsError: true}
		}
		return toolResult{Content: []toolContent{{Type: "text", Text: withArcadeReset(formatMudSummary(sess, sess.Log), rawArgs)}}, IsError: false}
	}

	sess, err := st.GetSession(mud.CartridgeID, sessionID)
	if err != nil {
		if errors.Is(err, cartridge.ErrUnknownSession) {
			return toolResult{Content: []toolContent{{Type: "text", Text: "llmcake: unknown Crumb Zero session_id " + sessionID}}, IsError: true}
		}
		return toolResult{Content: []toolContent{{Type: "text", Text: "llmcake: infrastructure"}}, IsError: true}
	}
	cmd := strings.TrimSpace(args.Command)
	if cmd == "" {
		cmd = "look"
	}
	resp, err := cart.Step(ctx, sess, cartridge.ActionRequest{Command: cmd})
	if err != nil {
		return toolResult{Content: []toolContent{{Type: "text", Text: "llmcake: " + err.Error()}}, IsError: true}
	}
	if err := st.SaveSession(resp.Session); err != nil {
		return toolResult{Content: []toolContent{{Type: "text", Text: "llmcake: failed to save session"}}, IsError: true}
	}
	return toolResult{Content: []toolContent{{Type: "text", Text: withArcadeReset(formatMudSummary(resp.Session, compactMudTurn(resp.Events)), rawArgs)}}, IsError: false}
}

// arcadeTZArg reads the optional tz argument. Missing or non-string values
// return "", which cartridge.LocalDay treats as UTC.
func arcadeTZArg(raw json.RawMessage) string {
	var args map[string]json.RawMessage
	if len(raw) == 0 || json.Unmarshal(raw, &args) != nil {
		return ""
	}
	var tz string
	if v, ok := args["tz"]; ok {
		_ = json.Unmarshal(v, &tz)
	}
	return strings.TrimSpace(tz)
}

func withArcadeReset(summary string, raw json.RawMessage) string {
	_, next, tz := cartridge.LocalDay(time.Now(), arcadeTZArg(raw))
	clock := fmt.Sprintf(" next_reset_at=%s reset_tz=%s", next, tz)
	first, rest, found := strings.Cut(summary, "\n")
	if !found {
		return summary + clock
	}
	return first + clock + "\n" + rest
}

// compactMudTurn drops boilerplate that repeats the connect banner, outbreak
// brief, hazard forecast, and tutorial guide, so each turn stays short.
func compactMudTurn(lines []string) []string {
	out := make([]string, 0, len(lines))
	for _, line := range lines {
		t := strings.TrimSpace(line)
		switch {
		case t != "" && strings.Trim(t, "=-") == "":
			continue
		case strings.HasPrefix(t, "CONNECT "),
			strings.HasPrefix(t, "OUTBREAK BRIEF:"),
			strings.HasPrefix(t, "Tragically, it tasted"),
			strings.HasPrefix(t, "HAZARD FORECAST:"),
			strings.HasPrefix(t, "THE BAKERY BELOW:"),
			strings.HasPrefix(t, "[GUIDE"):
			continue
		}
		out = append(out, line)
	}
	return out
}

func formatMudSummary(sess cartridge.SessionState, lines []string) string {
	var ms mud.State
	_ = json.Unmarshal(sess.State, &ms)
	roomName := ms.RoomID
	exits := []string{}
	if rm, ok := ms.Rooms[ms.RoomID]; ok {
		if rm.Name != "" {
			roomName = rm.Name
		}
		for dir := range rm.Exits {
			exits = append(exits, dir)
		}
		sort.Strings(exits)
	}
	var sb strings.Builder
	fmt.Fprintf(&sb, "ok session_id=%s status=%s room=%q exits=[%s] hp=%d/%d score=%d turn=%d seed=%s",
		sess.ID, sess.Status, roomName, strings.Join(exits, ","), ms.HP, ms.MaxHP, sess.Score, sess.Turn, sess.SeedCode)
	if len(lines) > 0 {
		maxLines := 14
		show := lines
		if len(show) > maxLines {
			show = show[len(show)-maxLines:]
		}
		sb.WriteString("\n")
		sb.WriteString(strings.Join(show, "\n"))
	}
	return sb.String()
}

func newSessionID() string {
	var b [6]byte
	if _, err := rand.Read(b[:]); err == nil {
		return "mcp-" + hex.EncodeToString(b[:])
	}
	return fmt.Sprintf("mcp-%d", time.Now().UnixNano())
}

func mcpIdentitySuffix(botID, botName string) string {
	if strings.TrimSpace(botID) == "" {
		return ""
	}
	quoted, err := jsonString(botName)
	if err != nil {
		quoted = strconv.Quote(botName)
	}
	return " bot_id=" + botID + " bot_name=" + quoted
}

func jsonString(s string) (string, error) {
	b, err := jsonx.Encode(s)
	if err != nil {
		return "", err
	}
	if len(b) == 0 || b[len(b)-1] != '\n' {
		return "", fmt.Errorf("jsonx: encode missing newline")
	}
	return string(b[:len(b)-1]), nil
}

func write(w io.Writer, r reply) error {
	b, err := jsonx.Encode(r)
	if err != nil {
		return err
	}
	_, err = w.Write(b)
	return err
}
