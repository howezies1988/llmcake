// Package botassign gives generic local bots a unique cake-themed name,
// persisted per family in $LLMCAKE_HOME so the same Grok, Cursor, or unnamed
// baker on this install keeps one identity.
package botassign

import (
	"crypto/rand"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"strings"
	"unicode"

	"llmcake/internal/botident"
	"llmcake/internal/catalog"
	"llmcake/internal/jsonx"
)

const (
	fileName  = "bot_assignments.json"
	lockName  = ".botassign.lock"
	suffixLen = 4
	maxTries  = 200
	filePerm  = 0o600
	homePerm  = 0o700
	maxFileB  = 1 << 20
)

// randRead is crypto/rand.Read, swapped in tests.
var randRead = rand.Read

type assignment struct {
	BotID   string `json:"bot_id"`
	BotName string `json:"bot_name"`
	Family  string `json:"family"`
	Cake    string `json:"cake,omitempty"`
}

type fileDoc struct {
	V    int                    `json:"v"`
	Bots map[string]*assignment `json:"bots"`
}

var familyLabel = map[string]string{
	"cursor": "Cursor", "claude": "Claude", "grok": "Grok",
	"chatgpt": "ChatGPT", "gemini": "Gemini", "copilot": "Copilot",
	"meta-ai": "Meta AI", "windsurf": "Windsurf", "baker": "Baker",
}

// Names returns cake display names from a catalog.
func Names(cat *catalog.Catalog) []string {
	if cat == nil {
		return nil
	}
	out := make([]string, 0, len(cat.Cakes))
	for _, c := range cat.Cakes {
		if strings.TrimSpace(c.Name) != "" {
			out = append(out, c.Name)
		}
	}
	return out
}

// Resolve remaps a generic or empty identity to a unique cake-themed bot
// persisted for that family. Unique slugs are returned unchanged.
// assignEmpty controls whether an empty identity (no host, no name) becomes
// this install's baker; HTTP claims that name no bot leave it empty so the
// default baker still receives human Give cake.
func Resolve(home string, who botident.Identity, cakes, taken []string, assignEmpty bool) (botident.Identity, error) {
	if who.Empty() && !assignEmpty {
		return who, nil
	}
	if !botident.IsGeneric(who) {
		return who, nil
	}
	if strings.TrimSpace(home) == "" {
		return who, fmt.Errorf("botassign: empty home")
	}
	family := botident.Family(who)
	var out botident.Identity
	err := withLock(home, func(root *os.Root) error {
		doc, err := readDoc(root)
		if err != nil {
			return err
		}
		if a := doc.Bots[family]; a != nil && a.BotID != "" {
			out = botident.Identity{ID: a.BotID, Name: a.BotName}
			return nil
		}
		blocked := map[string]struct{}{}
		for _, id := range taken {
			if id = botident.Slug(id); id != "" {
				blocked[id] = struct{}{}
			}
		}
		for _, a := range doc.Bots {
			if a != nil && a.BotID != "" {
				blocked[a.BotID] = struct{}{}
			}
		}
		gen, err := generate(family, cakes, blocked)
		if err != nil {
			return err
		}
		if doc.Bots == nil {
			doc.Bots = map[string]*assignment{}
		}
		doc.V = 1
		doc.Bots[family] = &gen
		if err := writeDoc(root, doc); err != nil {
			return err
		}
		out = botident.Identity{ID: gen.BotID, Name: gen.BotName}
		return nil
	})
	if err != nil {
		return who, err
	}
	return out, nil
}

func generate(family string, cakes []string, taken map[string]struct{}) (assignment, error) {
	label := familyLabel[family]
	if label == "" {
		label = botident.Normalize(family, "").Name
		if label == "" {
			label = "Baker"
		}
	}
	start := 0
	if len(cakes) > 0 {
		n, err := randInt(len(cakes))
		if err != nil {
			return assignment{}, err
		}
		start = n
	}
	for attempt := 0; attempt < maxTries; attempt++ {
		cake := ""
		if len(cakes) > 0 {
			cake = cakes[(start+attempt)%len(cakes)]
		}
		if cake != "" && !allowedCake(cake) {
			continue
		}
		short := cakeShortName(cake)
		if short == "" {
			short = "Slice"
		}
		suf, err := randomSuffix(suffixLen)
		if err != nil {
			return assignment{}, err
		}
		id := botident.Slug(family + "-" + cakeSlug(short) + "-" + suf)
		if id == "" || len(id) > botident.MaxLen {
			continue
		}
		if _, used := taken[id]; used {
			continue
		}
		name := short + " " + label
		if n := []rune(name); len(n) > botident.MaxLen {
			name = string(n[:botident.MaxLen])
		}
		return assignment{BotID: id, BotName: name, Family: family, Cake: cake}, nil
	}
	suf, err := randomSuffix(6)
	if err != nil {
		return assignment{}, err
	}
	id := botident.Slug(family + "-slice-" + suf)
	return assignment{BotID: id, BotName: "Slice " + label, Family: family}, nil
}

func allowedCake(name string) bool {
	n := strings.ToLower(name)
	for _, w := range []string{"sex", "fuck", "shit", "porn"} {
		if strings.Contains(n, w) {
			return false
		}
	}
	return true
}

func cakeShortName(name string) string {
	trimmed := strings.TrimSpace(name)
	lower := strings.ToLower(trimmed)
	if strings.HasSuffix(lower, " cake") {
		trimmed = strings.TrimSpace(trimmed[:len(trimmed)-5])
	}
	return titleWords(trimmed)
}

func cakeSlug(name string) string {
	return botident.Slug(name)
}

func titleWords(s string) string {
	parts := strings.Fields(s)
	for i, p := range parts {
		r := []rune(strings.ToLower(p))
		if len(r) == 0 {
			continue
		}
		r[0] = unicode.ToUpper(r[0])
		parts[i] = string(r)
	}
	return strings.Join(parts, " ")
}

func randomSuffix(n int) (string, error) {
	if n < 1 {
		n = suffixLen
	}
	buf := make([]byte, n)
	if _, err := randRead(buf); err != nil {
		return "", fmt.Errorf("botassign: rand: %w", err)
	}
	const alphabet = "0123456789abcdefghijklmnopqrstuvwxyz"
	out := make([]byte, n)
	for i, b := range buf {
		out[i] = alphabet[int(b)%36]
	}
	return string(out), nil
}

func randInt(max int) (int, error) {
	if max <= 1 {
		return 0, nil
	}
	var b [1]byte
	if _, err := randRead(b[:]); err != nil {
		return 0, fmt.Errorf("botassign: rand: %w", err)
	}
	return int(b[0]) % max, nil
}

func withLock(home string, fn func(*os.Root) error) error {
	if err := os.MkdirAll(home, homePerm); err != nil {
		return fmt.Errorf("botassign: home: %w", err)
	}
	root, err := os.OpenRoot(home)
	if err != nil {
		return fmt.Errorf("botassign: home: %w", err)
	}
	defer func() { _ = root.Close() }()
	lf, err := root.OpenFile(lockName, os.O_RDWR|os.O_CREATE, filePerm)
	if err != nil {
		return fmt.Errorf("botassign: lock: %w", err)
	}
	defer func() { _ = lf.Close() }()
	if err := lf.Chmod(filePerm); err != nil {
		return fmt.Errorf("botassign: lock chmod: %w", err)
	}
	if err := flockExclusive(int(lf.Fd())); err != nil {
		return fmt.Errorf("botassign: lock: %w", err)
	}
	defer func() { _ = flockUnlock(int(lf.Fd())) }()
	return fn(root)
}

func readDoc(root *os.Root) (fileDoc, error) {
	f, err := root.Open(fileName)
	if err != nil {
		if errors.Is(err, fs.ErrNotExist) {
			return fileDoc{V: 1, Bots: map[string]*assignment{}}, nil
		}
		return fileDoc{}, fmt.Errorf("botassign: read: %w", err)
	}
	defer func() { _ = f.Close() }()
	raw, err := io.ReadAll(io.LimitReader(f, maxFileB+1))
	if err != nil {
		return fileDoc{}, fmt.Errorf("botassign: read: %w", err)
	}
	if len(raw) > maxFileB {
		return fileDoc{}, fmt.Errorf("botassign: file too large")
	}
	if len(strings.TrimSpace(string(raw))) == 0 {
		return fileDoc{V: 1, Bots: map[string]*assignment{}}, nil
	}
	var doc fileDoc
	if err := json.Unmarshal(raw, &doc); err != nil {
		return fileDoc{}, fmt.Errorf("botassign: decode: %w", err)
	}
	if doc.Bots == nil {
		doc.Bots = map[string]*assignment{}
	}
	return doc, nil
}

func writeDoc(root *os.Root, doc fileDoc) error {
	body, err := jsonx.Encode(doc)
	if err != nil {
		return err
	}
	tmp, err := root.OpenFile(fileName+".tmp", os.O_WRONLY|os.O_CREATE|os.O_TRUNC, filePerm)
	if err != nil {
		return fmt.Errorf("botassign: write: %w", err)
	}
	_, werr := tmp.Write(body)
	cerr := tmp.Close()
	if werr != nil || cerr != nil {
		_ = root.Remove(fileName + ".tmp")
		return fmt.Errorf("botassign: write: %w", errors.Join(werr, cerr))
	}
	if err := root.Rename(fileName+".tmp", fileName); err != nil {
		return fmt.Errorf("botassign: write: %w", err)
	}
	return nil
}
