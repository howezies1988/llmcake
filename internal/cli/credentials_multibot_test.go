package cli

import (
	"encoding/json"
	"os"
	"path/filepath"
	"testing"
)

func TestCredentialsKeepEarlierBotsAndReadLegacyFiles(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "credentials.json")
	legacy := []byte(`{"v":1,"targets":["local","public"],"local":{"url":"http://127.0.0.1:8787","bot_id":"bimblebot","bot_name":"Bimble","bot_token":"legacy-local-token"},"public":{"url":"https://api.llmcake.workers.dev","bot_id":"bimblebot","bot_name":"Bimble","bot_token":"legacy-public-token"}}`)
	if err := os.WriteFile(path, legacy, 0o600); err != nil {
		t.Fatal(err)
	}
	creds, err := LoadCredentials(path)
	if err != nil {
		t.Fatal(err)
	}
	if creds.Public == nil || creds.Public.BotToken != "legacy-public-token" || len(creds.Bots) != 0 {
		t.Fatalf("legacy file did not load unchanged: %+v", creds)
	}
	if got := creds.PublicFor("bimblebot"); got == nil || got.BotToken != "legacy-public-token" {
		t.Fatalf("legacy public lookup failed")
	}

	creds.SetPublic(TargetCredentials{URL: "https://api.llmcake.workers.dev", BotID: "otherbot", BotName: "Other", BotToken: "other-public-token"})
	creds.SetLocal(TargetCredentials{URL: "http://127.0.0.1:8787", BotID: "otherbot", BotName: "Other", BotToken: "other-local-token"})
	if err := SaveCredentials(path, creds); err != nil {
		t.Fatal(err)
	}
	again, err := LoadCredentials(path)
	if err != nil {
		t.Fatal(err)
	}
	if again.Public == nil || again.Public.BotID != "otherbot" || again.Local == nil || again.Local.BotID != "otherbot" {
		t.Fatalf("most recent bot should stay in local/public: %+v", again)
	}
	if got := again.PublicFor("bimblebot"); got == nil || got.BotToken != "legacy-public-token" {
		t.Fatalf("earlier bot public token was lost")
	}
	if got := again.PublicFor("otherbot"); got == nil || got.BotToken != "other-public-token" {
		t.Fatalf("new bot public token missing")
	}
	if got := again.PublicFor("stranger"); got != nil {
		t.Fatalf("unknown bot must not borrow another bot's token")
	}
	if n := len(again.AllTargets()); n != 4 {
		t.Fatalf("AllTargets = %d, want 4", n)
	}
	raw, _ := os.ReadFile(path)
	var doc map[string]any
	if err := json.Unmarshal(raw, &doc); err != nil {
		t.Fatal(err)
	}
	if _, ok := doc["public"]; !ok {
		t.Fatal("public field missing for older readers")
	}
}
