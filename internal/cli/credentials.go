package cli

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"sort"
	"strings"

	"llmcake/internal/jsonx"
)

const (
	credsDirPerm  = 0o700
	credsFilePerm = 0o600
	maxCredBytes  = 256 << 10
)

// TargetCredentials stores a paired bot's endpoint and scoped token.
type TargetCredentials struct {
	URL      string `json:"url"`
	BotID    string `json:"bot_id"`
	BotName  string `json:"bot_name"`
	BotToken string `json:"bot_token,omitempty"`
	HostHdr  string `json:"host_header,omitempty"`
	Harness  string `json:"harness,omitempty"`
}

// Credentials is persisted at ~/.llmcake/credentials.json with mode 0600.
type Credentials struct {
	V       int                `json:"v"`
	Targets []string           `json:"targets,omitempty"`
	Local   *TargetCredentials `json:"local,omitempty"`
	Public  *TargetCredentials `json:"public,omitempty"`
	// Bots keeps every paired bot by bot_id, so pairing a second bot on the
	// same machine no longer discards the first bot's tokens. Local and Public
	// stay the most recently paired bot for older readers. Optional: files
	// written before this field existed load unchanged.
	Bots map[string]BotCredentials `json:"bots,omitempty"`
}

// BotCredentials holds one bot's paired targets.
type BotCredentials struct {
	Local  *TargetCredentials `json:"local,omitempty"`
	Public *TargetCredentials `json:"public,omitempty"`
}

func botKey(tc *TargetCredentials) string {
	if tc == nil {
		return ""
	}
	return strings.ToLower(strings.TrimSpace(tc.BotID))
}

func (c *Credentials) remember(kind string, tc *TargetCredentials) {
	key := botKey(tc)
	if key == "" {
		return
	}
	if c.Bots == nil {
		c.Bots = map[string]BotCredentials{}
	}
	entry := c.Bots[key]
	if kind == "local" {
		entry.Local = tc
	} else {
		entry.Public = tc
	}
	c.Bots[key] = entry
}

// SetLocal stores a newly paired local target, keeping any previously paired bot.
func (c *Credentials) SetLocal(tc TargetCredentials) {
	c.remember("local", c.Local)
	c.Local = &tc
	c.remember("local", c.Local)
}

// SetPublic stores a newly paired public target, keeping any previously paired bot.
func (c *Credentials) SetPublic(tc TargetCredentials) {
	c.remember("public", c.Public)
	c.Public = &tc
	c.remember("public", c.Public)
}

// PublicFor returns the public credentials paired for botID. It falls back to
// the most recently paired public target only when that target is the same bot
// or the caller has no bot id, so one bot's praise is never forwarded with
// another bot's token.
func (c *Credentials) PublicFor(botID string) *TargetCredentials {
	want := strings.ToLower(strings.TrimSpace(botID))
	if want != "" {
		if entry, ok := c.Bots[want]; ok && entry.Public != nil && entry.Public.BotToken != "" {
			return entry.Public
		}
		if c.Public != nil && botKey(c.Public) != want {
			return nil
		}
	}
	return c.Public
}

type storedTarget struct {
	kind string
	tc   TargetCredentials
}

// AllTargets lists every stored target without duplicates.
func (c *Credentials) AllTargets() []storedTarget {
	var out []storedTarget
	seen := map[string]bool{}
	add := func(kind string, tc *TargetCredentials) {
		if tc == nil || tc.BotToken == "" {
			return
		}
		k := kind + "|" + botKey(tc) + "|" + tc.BotToken
		if seen[k] {
			return
		}
		seen[k] = true
		out = append(out, storedTarget{kind: kind, tc: *tc})
	}
	add("local", c.Local)
	add("public", c.Public)
	keys := make([]string, 0, len(c.Bots))
	for k := range c.Bots {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	for _, k := range keys {
		e := c.Bots[k]
		add("local", e.Local)
		add("public", e.Public)
	}
	return out
}

// CredentialsPath resolves ~/.llmcake/credentials.json (or $LLMCAKE_CONFIG_DIR/credentials.json).
func CredentialsPath(lookupEnv func(string) string) (string, error) {
	if lookupEnv != nil {
		if dir := strings.TrimSpace(lookupEnv("LLMCAKE_CONFIG_DIR")); dir != "" {
			return filepath.Join(dir, "credentials.json"), nil
		}
	}
	home, err := os.UserHomeDir()
	if err != nil || strings.TrimSpace(home) == "" {
		return "", fmt.Errorf("could not resolve user home directory")
	}
	return filepath.Join(home, ".llmcake", "credentials.json"), nil
}

// LoadCredentials reads credentials.json if present. Missing file returns empty v1 doc.
func LoadCredentials(path string) (Credentials, error) {
	r, err := os.OpenRoot(filepath.Dir(path))
	if errors.Is(err, fs.ErrNotExist) {
		return Credentials{V: 1}, nil
	}
	if err != nil {
		return Credentials{}, err
	}
	defer func() { _ = r.Close() }()
	f, err := r.Open(filepath.Base(path))
	if errors.Is(err, fs.ErrNotExist) {
		return Credentials{V: 1}, nil
	}
	if err != nil {
		return Credentials{}, err
	}
	defer f.Close()
	raw, err := io.ReadAll(io.LimitReader(f, maxCredBytes+1))
	if err != nil {
		return Credentials{}, err
	}
	if len(raw) > maxCredBytes {
		return Credentials{}, fmt.Errorf("credentials file too large")
	}
	var doc Credentials
	if err := json.Unmarshal(raw, &doc); err != nil {
		return Credentials{}, err
	}
	if doc.V == 0 {
		doc.V = 1
	}
	return doc, nil
}

// SaveCredentials writes credentials.json atomically with 0700 dir and 0600 file perms.
func SaveCredentials(path string, doc Credentials) error {
	dir := filepath.Dir(path)
	if err := os.MkdirAll(dir, credsDirPerm); err != nil {
		return err
	}
	doc.V = 1
	raw, err := jsonx.Encode(doc)
	if err != nil {
		return err
	}
	tmp := path + ".tmp"
	if err := os.WriteFile(tmp, raw, credsFilePerm); err != nil {
		return err
	}
	if err := os.Chmod(tmp, credsFilePerm); err != nil {
		_ = os.Remove(tmp)
		return err
	}
	return os.Rename(tmp, path)
}

// MaskToken returns a redacted token summary safe for logs/status output.
func MaskToken(tok string) string {
	tok = strings.TrimSpace(tok)
	if tok == "" {
		return "none"
	}
	if len(tok) <= 8 {
		return "***"
	}
	return tok[:4] + "..." + tok[len(tok)-4:]
}
