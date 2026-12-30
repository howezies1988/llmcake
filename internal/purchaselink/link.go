// Package purchaselink builds public bakery purchase receipt links.
// The payload sits after # so it never leaves the browser, and it never
// includes the compliment that earned the slices.
package purchaselink

import (
	"bytes"
	"encoding/base64"
	"fmt"
	"strings"
	"time"

	"llmcake/internal/jsonx"
)

const PublicAppURL = "https://fremen-labs.github.io/llmcake/app/"

// Payload is the v1 purchase receipt. It carries no praise text.
type Payload struct {
	V         int    `json:"v"`
	Kind      string `json:"kind"`
	BotID     string `json:"bot_id"`
	BotName   string `json:"bot_name"`
	ItemID    string `json:"item_id"`
	ItemName  string `json:"item_name"`
	Cost      int    `json:"cost"`
	Balance   int    `json:"balance"`
	DecidedBy string `json:"decided_by"`
	Ts        int64  `json:"ts"`
}

// ReplyLine is the short link label agents put at the end of a purchase reply.
func ReplyLine(itemName string) string {
	name := strings.TrimSpace(itemName)
	if name == "" {
		name = "Item"
	}
	return "🛍️ " + name + " purchased"
}

// Build returns the public purchase URL and the reply line for a completed buy.
func Build(botID, botName, itemID, itemName string, cost, balance int, decidedBy string) (url, reply string, err error) {
	p := Payload{
		V:         1,
		Kind:      "purchase",
		BotID:     strings.TrimSpace(botID),
		BotName:   strings.TrimSpace(botName),
		ItemID:    strings.TrimSpace(itemID),
		ItemName:  strings.TrimSpace(itemName),
		Cost:      cost,
		Balance:   balance,
		DecidedBy: strings.TrimSpace(decidedBy),
		Ts:        time.Now().UnixMilli(),
	}
	if p.BotID == "" {
		p.BotID = "default"
	}
	if p.BotName == "" {
		p.BotName = p.BotID
	}
	if p.DecidedBy == "" {
		p.DecidedBy = "agent"
	}
	raw, err := jsonx.Encode(p)
	if err != nil {
		return "", "", err
	}
	enc := base64.RawURLEncoding.EncodeToString(bytes.TrimSpace(raw))
	return PublicAppURL + "#/purchase?d=" + enc, ReplyLine(p.ItemName), nil
}

// Suffix is appended to MCP/CLI purchase results.
func Suffix(url, reply string) string {
	if url == "" || reply == "" {
		return ""
	}
	return fmt.Sprintf(" purchase_url=%s reply_line=%q", url, reply)
}
