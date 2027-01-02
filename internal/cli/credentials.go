package cli

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path/filepath"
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
