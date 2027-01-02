package httpapi

import (
	"context"
	"encoding/json"

	"llmcake/internal/botassign"
	"llmcake/internal/botident"
	"llmcake/internal/cartridge"
	"net/http"
	"strings"
	"unicode"
	"unicode/utf8"

	"llmcake/internal/gear"
	"llmcake/internal/ledger"
)

// maxBotIdentityLen bounds bot ids and names accepted on a claim.
const maxBotIdentityLen = 64

// claimIdentityJSON lists every field a caller may use to name the bot that
// earned a slice. bot_id / bot_name are canonical; the rest are aliases.
type claimIdentityJSON struct {
	BotID     string          `json:"bot_id"`
	BotName   string          `json:"bot_name"`
	BotIDCaml string          `json:"botId"`
	BotNmCaml string          `json:"botName"`
	Bot       json.RawMessage `json:"bot"`
	Agent     json.RawMessage `json:"agent"`
	AgentID   string          `json:"agent_id"`
	AgentName string          `json:"agent_name"`
}

// claimBotIdentity resolves the bot identity for POST /v1/claims from the JSON
// body (bot_id, bot_name, and the aliases botId, botName, bot, agent,
// agent_id, agent_name) and, when the body names no bot, from the headers
// X-Bot-Id / X-Bot-Name (or X-LLMCake-Bot-Id / X-LLMCake-Bot-Name, or X-Bot
// for a bare name).
//
// Ids are normalized to a lowercase slug and a name without an id derives a
// stable slug id, so every distinct bot becomes its own row in GET /v1/bots.
// No identity returns "", "" and the claim stays with the default baker.
func claimBotIdentity(body []byte, h http.Header) (string, string) {
	var m claimIdentityJSON
	_ = json.Unmarshal(body, &m)
	id := firstNonEmpty(m.BotID, m.BotIDCaml, m.AgentID)
	name := firstNonEmpty(m.BotName, m.BotNmCaml, m.AgentName)
	for _, raw := range []json.RawMessage{m.Bot, m.Agent} {
		if len(raw) == 0 || (id != "" && name != "") {
			continue
		}
		bid, bname := identityFromRaw(raw)
		if id == "" {
			id = bid
		}
		if name == "" {
			name = bname
		}
	}
	if id == "" && name == "" && h != nil {
		id = firstNonEmpty(h.Get("X-Bot-Id"), h.Get("X-LLMCake-Bot-Id"))
		name = firstNonEmpty(h.Get("X-Bot-Name"), h.Get("X-LLMCake-Bot-Name"))
		if id == "" && name == "" {
			name = h.Get("X-Bot")
		}
	}
	id = cleanIdentity(id)
	name = cleanIdentity(name)
	if id == "" && name == "" {
		return "", ""
	}
	if id == "" {
		id = name
	}
	id = slugBotID(id)
	if id == "" {
		// Nothing slug-able (for example punctuation only); stay stable anyway.
		id = "bot-" + shortHash(name+id)
	}
	if name == "" {
		name = id
	}
	return id, name
}

func identityFromRaw(raw json.RawMessage) (string, string) {
	var s string
	if err := json.Unmarshal(raw, &s); err == nil {
		return "", s
	}
	var obj struct {
		ID      string `json:"id"`
		Name    string `json:"name"`
		BotID   string `json:"bot_id"`
		BotName string `json:"bot_name"`
	}
	if err := json.Unmarshal(raw, &obj); err == nil {
		return firstNonEmpty(obj.BotID, obj.ID), firstNonEmpty(obj.BotName, obj.Name)
	}
	return "", ""
}

func firstNonEmpty(vals ...string) string {
	for _, v := range vals {
		if strings.TrimSpace(v) != "" {
			return v
		}
	}
	return ""
}

func cleanIdentity(s string) string {
	s = strings.Map(func(r rune) rune {
		if unicode.IsControl(r) {
			return -1
		}
		return r
	}, s)
	s = strings.Join(strings.Fields(s), " ")
	if utf8.RuneCountInString(s) > maxBotIdentityLen {
		s = string([]rune(s)[:maxBotIdentityLen])
	}
	return strings.TrimSpace(s)
}

// slugBotID lowercases and turns runs of other characters into single dashes.
func slugBotID(s string) string {
	var b strings.Builder
	dash := false
	for _, r := range strings.ToLower(s) {
		switch {
		case r >= 'a' && r <= 'z', r >= '0' && r <= '9', r == '_':
			b.WriteRune(r)
			dash = false
		case unicode.IsLetter(r) || unicode.IsDigit(r):
			b.WriteRune(r)
			dash = false
		default:
			if b.Len() > 0 && !dash {
				b.WriteByte('-')
				dash = true
			}
		}
	}
	return strings.Trim(b.String(), "-")
}

func shortHash(s string) string {
	var h uint32 = 2166136261
	for i := 0; i < len(s); i++ {
		h ^= uint32(s[i])
		h *= 16777619
	}
	const digits = "0123456789abcdef"
	out := make([]byte, 8)
	for i := 7; i >= 0; i-- {
		out[i] = digits[h&0xf]
		h >>= 4
	}
	return string(out)
}

// requestBotIdentity resolves the target bot for wallet/gear/avatar endpoints
// from query parameters (?bot_id=, ?bot_name=), JSON body fields, or headers
// (X-Bot-Id / X-LLMCake-Bot-Id / X-Bot-Name / X-Bot).
// Returns a normalized botID ("default" when unspecified) and any explicit name.
func requestBotIdentity(r *http.Request, body []byte) (string, string) {
	var id, name string
	if r != nil && r.URL != nil {
		q := r.URL.Query()
		id = firstNonEmpty(q.Get("bot_id"), q.Get("botId"))
		name = firstNonEmpty(q.Get("bot_name"), q.Get("botName"))
	}
	if id == "" && name == "" {
		var h http.Header
		if r != nil {
			h = r.Header
		}
		id, name = claimBotIdentity(body, h)
	} else {
		id = cleanIdentity(id)
		name = cleanIdentity(name)
		if id == "" && name != "" {
			id = slugBotID(name)
		} else if id != "" {
			id = slugBotID(id)
		}
	}
	return gear.NormalizeBotID(id), name
}

// recordsForBot filters ledger records belonging to botID ("default" matches unnamed records too).
func recordsForBot(records []ledger.Record, botID string) []ledger.Record {
	target := gear.NormalizeBotID(botID)
	out := make([]ledger.Record, 0, len(records))
	for _, rec := range records {
		if gear.NormalizeBotID(rec.BotID) == target {
			out = append(out, rec)
		}
	}
	return out
}

// resolveBotDisplayName finds the display name for botID from explicit input or ledger history.
func resolveBotDisplayName(records []ledger.Record, botID, explicit string) string {
	if strings.TrimSpace(explicit) != "" {
		return strings.TrimSpace(explicit)
	}
	target := gear.NormalizeBotID(botID)
	best := ""
	for _, rec := range records {
		if gear.NormalizeBotID(rec.BotID) != target {
			continue
		}
		if n := strings.TrimSpace(rec.BotName); n != "" && n != target && n != "Primary Baker" {
			best = n
		}
	}
	if best != "" {
		return best
	}
	if target == gear.DefaultBotID {
		return "Primary Baker"
	}
	return target
}

// leaderboardDisplayNames maps each bot id to the display name the arcade
// leaderboards give it (for example the default baker playing as "Bimble").
// Names equal to the id or the generic "Primary Baker" carry no information
// and are ignored. When a bot has several names, the most frequent wins, with
// ties broken alphabetically, so the result does not depend on map order.
func leaderboardDisplayNames(entries []cartridge.LeaderboardEntry) map[string]string {
	counts := map[string]map[string]int{}
	for _, e := range entries {
		id := gear.NormalizeBotID(strings.TrimSpace(e.BotID))
		name := strings.TrimSpace(e.PlayerName)
		if name == "" || name == id || name == "Primary Baker" {
			continue
		}
		if counts[id] == nil {
			counts[id] = map[string]int{}
		}
		counts[id][name]++
	}
	out := make(map[string]string, len(counts))
	for id, names := range counts {
		best, bestN := "", 0
		for name, n := range names {
			if n > bestN || (n == bestN && name < best) {
				best, bestN = name, n
			}
		}
		out[id] = best
	}
	return out
}

// botDisplayName resolves the display name shared by GET /v1/balance,
// GET /v1/bots, gear, and avatar endpoints: an explicit request name wins,
// then a leaderboard name for that bot, then ledger history, then
// "Primary Baker" for the default baker (or the id for any other bot).
func (s *Server) botDisplayName(records []ledger.Record, botID, explicit string) string {
	if strings.TrimSpace(explicit) != "" {
		return strings.TrimSpace(explicit)
	}
	if s.cartridges != nil {
		if n := leaderboardDisplayNames(s.cartridges.Store().AllLeaderboardEntries())[gear.NormalizeBotID(botID)]; n != "" {
			return n
		}
	}
	return resolveBotDisplayName(records, botID, "")
}

// assignClaimBot remaps generic host identities (Grok, Cursor, default, ...)
// to this install's unique cake-themed bot. Empty HTTP identity stays empty
// so the default baker still receives unnamed human Give cake.
func (s *Server) assignClaimBot(ctx context.Context, id, name string, assignEmpty bool) (string, string) {
	who := botident.Normalize(id, name)
	if strings.TrimSpace(id) == "" && strings.TrimSpace(name) == "" {
		who = botident.Identity{}
	}
	got, err := botassign.Resolve(s.backend.Home(), who, botassign.Names(s.backend.Catalog()), s.takenBotIDs(ctx), assignEmpty)
	if err != nil {
		return id, name
	}
	return got.ID, got.Name
}

func (s *Server) takenBotIDs(ctx context.Context) []string {
	list, err := s.backend.List(ctx)
	if err != nil {
		return nil
	}
	out := make([]string, 0, len(list.Records))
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
