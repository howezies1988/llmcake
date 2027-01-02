package mcp

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"testing"

	"llmcake/data"
	"llmcake/internal/catalog"
	"llmcake/internal/engine"
	"llmcake/internal/positive"
)

func TestToolsListAndClaim(t *testing.T) {
	eng := testEngine(t)
	in := strings.Join([]string{
		`{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-03-26","capabilities":{},"clientInfo":{"name":"test","version":"1"}}}`,
		`{"jsonrpc":"2.0","method":"notifications/initialized"}`,
		`{"jsonrpc":"2.0","id":2,"method":"tools/list"}`,
		`{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"claim","arguments":{"feedback":"Nice work"}}}`,
		`{"jsonrpc":"2.0","id":4,"method":"tools/call","params":{"name":"claim","arguments":{"feedback":"The cupboard stays shut."}}}`,
	}, "\n") + "\n"
	var out bytes.Buffer
	if err := Serve(context.Background(), Options{Engine: eng, Stdin: strings.NewReader(in), Stdout: &out, Version: "test"}); err != nil {
		t.Fatal(err)
	}
	lines := strings.Split(strings.TrimSpace(out.String()), "\n")
	if len(lines) != 4 {
		t.Fatalf("got %d lines:\n%s", len(lines), out.String())
	}
	var init reply
	if err := json.Unmarshal([]byte(lines[0]), &init); err != nil {
		t.Fatal(err)
	}
	if init.Error != nil {
		t.Fatalf("initialize %+v", init.Error)
	}
	var listed struct {
		Result struct {
			Tools []struct {
				Name string `json:"name"`
			} `json:"tools"`
		} `json:"result"`
	}
	if err := json.Unmarshal([]byte(lines[1]), &listed); err != nil {
		t.Fatal(err)
	}
	if len(listed.Result.Tools) != 13 || listed.Result.Tools[0].Name != "claim" {
		t.Fatalf("tools %+v", listed.Result.Tools)
	}
	var awarded struct {
		Result toolResult `json:"result"`
	}
	if err := json.Unmarshal([]byte(lines[2]), &awarded); err != nil {
		t.Fatal(err)
	}
	if awarded.Result.IsError || len(awarded.Result.Content) != 1 || !strings.HasPrefix(awarded.Result.Content[0].Text, "ok cake=") {
		t.Fatalf("award %+v", awarded.Result)
	}
	var refused struct {
		Result toolResult `json:"result"`
	}
	if err := json.Unmarshal([]byte(lines[3]), &refused); err != nil {
		t.Fatal(err)
	}
	if !refused.Result.IsError || !strings.HasPrefix(refused.Result.Content[0].Text, "no-cake:") {
		t.Fatalf("refuse %+v", refused.Result)
	}
}

func TestGuideResource(t *testing.T) {
	eng := testEngine(t)
	in := strings.Join([]string{
		`{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-03-26","capabilities":{},"clientInfo":{"name":"test","version":"1"}}}`,
		`{"jsonrpc":"2.0","id":2,"method":"resources/list"}`,
		`{"jsonrpc":"2.0","id":3,"method":"resources/read","params":{"uri":"llmcake://guide"}}`,
	}, "\n") + "\n"
	var out bytes.Buffer
	if err := Serve(context.Background(), Options{Engine: eng, Stdin: strings.NewReader(in), Stdout: &out, Version: "test"}); err != nil {
		t.Fatal(err)
	}
	lines := strings.Split(strings.TrimSpace(out.String()), "\n")
	if len(lines) != 3 {
		t.Fatalf("got %d lines:\n%s", len(lines), out.String())
	}
	var init struct {
		Result struct {
			Capabilities map[string]any `json:"capabilities"`
			Instructions string         `json:"instructions"`
		} `json:"result"`
	}
	if err := json.Unmarshal([]byte(lines[0]), &init); err != nil {
		t.Fatal(err)
	}
	if _, ok := init.Result.Capabilities["resources"]; !ok {
		t.Fatalf("initialize missing resources capability: %+v", init.Result.Capabilities)
	}
	if !strings.Contains(init.Result.Instructions, "get cake") {
		t.Fatalf("instructions missing get-cake path: %q", init.Result.Instructions)
	}
	var listed struct {
		Result struct {
			Resources []struct {
				URI string `json:"uri"`
			} `json:"resources"`
		} `json:"result"`
	}
	if err := json.Unmarshal([]byte(lines[1]), &listed); err != nil {
		t.Fatal(err)
	}
	if len(listed.Result.Resources) != 2 || listed.Result.Resources[0].URI != "llmcake://guide" || listed.Result.Resources[1].URI != "llmcake://onboard" {
		t.Fatalf("resources %+v", listed.Result.Resources)
	}
	var read struct {
		Result struct {
			Contents []struct {
				URI  string `json:"uri"`
				Text string `json:"text"`
			} `json:"contents"`
		} `json:"result"`
	}
	if err := json.Unmarshal([]byte(lines[2]), &read); err != nil {
		t.Fatal(err)
	}
	if len(read.Result.Contents) != 1 || !strings.Contains(read.Result.Contents[0].Text, "llmcake (local bakery)") {
		t.Fatalf("read %+v", read.Result)
	}
}

func TestStdoutIsOnlyJSONRPC(t *testing.T) {
	eng := testEngine(t)
	in := `{"jsonrpc":"2.0","id":1,"method":"ping"}` + "\n"
	var out bytes.Buffer
	if err := Serve(context.Background(), Options{Engine: eng, Stdin: strings.NewReader(in), Stdout: &out}); err != nil {
		t.Fatal(err)
	}
	if !strings.HasPrefix(out.String(), `{"jsonrpc":"2.0"`) {
		t.Fatalf("stdout %q", out.String())
	}
	if strings.Count(out.String(), "\n") != 1 {
		t.Fatalf("embedded newline %q", out.String())
	}
}

func testEngine(t *testing.T) *engine.Engine {
	t.Helper()
	lex, err := positive.Load(data.Phrases())
	if err != nil {
		t.Fatal(err)
	}
	raw, err := data.Cakes()
	if err != nil {
		t.Fatal(err)
	}
	cat, err := catalog.Load(raw)
	if err != nil {
		t.Fatal(err)
	}
	eng, err := engine.New(t.TempDir(), cat, lex)
	if err != nil {
		t.Fatal(err)
	}
	return eng
}

func TestExtendedMCPTools(t *testing.T) {
	eng := testEngine(t)
	in := strings.Join([]string{
		`{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"claim","arguments":{"feedback":"Awesome job!","bot_id":"bimble","bot_name":"Bimble"}}}`,
		`{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"record_milestone","arguments":{"kind":"release_cake","repo":"llmcake","commit_sha":"deadbeef","pr_ref":"#42","bot_id":"bimble"}}}`,
		`{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"get_status","arguments":{}}}`,
		`{"jsonrpc":"2.0","id":4,"method":"tools/call","params":{"name":"get_awards","arguments":{}}}`,
		`{"jsonrpc":"2.0","id":5,"method":"tools/call","params":{"name":"get_daily_challenge","arguments":{}}}`,
		`{"jsonrpc":"2.0","id":6,"method":"tools/call","params":{"name":"list_bots","arguments":{}}}`,
	}, "\n") + "\n"
	var out bytes.Buffer
	if err := Serve(context.Background(), Options{Engine: eng, Stdin: strings.NewReader(in), Stdout: &out, Version: "test"}); err != nil {
		t.Fatal(err)
	}
	lines := strings.Split(strings.TrimSpace(out.String()), "\n")
	if len(lines) != 6 {
		t.Fatalf("expected 6 JSON-RPC responses, got %d", len(lines))
	}
	for i, line := range lines {
		var resp struct {
			Result toolResult `json:"result"`
		}
		if err := json.Unmarshal([]byte(line), &resp); err != nil {
			t.Fatalf("line %d decode: %v", i, err)
		}
		if resp.Result.IsError {
			t.Fatalf("tool call %d returned error: %+v", i+1, resp.Result)
		}
	}
}

func TestFeedbackLoopMCPTools(t *testing.T) {
	eng := testEngine(t)
	eng.SetAntiGaming(engine.AntiGamingPolicy{})
	// Award 7 slices so Full Cake #1 is baked and wallet has 7 slices to buy/equip gear.
	phrases := []string{"Nice work!", "Awesome job!", "Thank you!", "Great job!", "Well done!", "Thanks a lot!", "You nailed it!"}
	var claimCalls []string
	for i, ph := range phrases {
		claimCalls = append(claimCalls, fmt.Sprintf(`{"jsonrpc":"2.0","id":%d,"method":"tools/call","params":{"name":"claim","arguments":{"feedback":%q,"bot_id":"bimble","bot_name":"Bimble"}}}`, i+1, ph))
	}
	extraCalls := []string{
		`{"jsonrpc":"2.0","id":10,"method":"tools/call","params":{"name":"get_status","arguments":{"bot_id":"bimble"}}}`,
		`{"jsonrpc":"2.0","id":11,"method":"tools/call","params":{"name":"get_praise_wall","arguments":{"limit":3}}}`,
		`{"jsonrpc":"2.0","id":12,"method":"tools/call","params":{"name":"browse_shop","arguments":{"bot_id":"bimble"}}}`,
		`{"jsonrpc":"2.0","id":13,"method":"tools/call","params":{"name":"buy_or_equip_gear","arguments":{"item_id":"baseball-cap","equip":true,"bot_id":"bimble"}}}`,
		`{"jsonrpc":"2.0","id":14,"method":"tools/call","params":{"name":"write_cake_note","arguments":{"note":"Baked our first Full Cake together!","bot_id":"bimble","bot_name":"Bimble"}}}`,
		`{"jsonrpc":"2.0","id":15,"method":"tools/call","params":{"name":"send_shoutout","arguments":{"from_bot":"Bimble","to_bot":"Reviewer","message":"Great test review!"}}}`,
		`{"jsonrpc":"2.0","id":16,"method":"tools/call","params":{"name":"list_bots","arguments":{}}}`,
		`{"jsonrpc":"2.0","id":17,"method":"tools/call","params":{"name":"play_crumb_zero","arguments":{"seed":"daily"}}}`,
	}
	in := strings.Join(append(claimCalls, extraCalls...), "\n") + "\n"
	var out bytes.Buffer
	if err := Serve(context.Background(), Options{Engine: eng, Stdin: strings.NewReader(in), Stdout: &out}); err != nil {
		t.Fatal(err)
	}
	lines := strings.Split(strings.TrimSpace(out.String()), "\n")
	if len(lines) != len(claimCalls)+len(extraCalls) {
		t.Fatalf("got %d lines, want %d", len(lines), len(claimCalls)+len(extraCalls))
	}
	parseText := func(line string) string {
		t.Helper()
		var rep struct {
			Result toolResult `json:"result"`
		}
		if err := json.Unmarshal([]byte(line), &rep); err != nil {
			t.Fatal(err)
		}
		if rep.Result.IsError || len(rep.Result.Content) == 0 {
			t.Fatalf("unexpected error tool result: %+v", rep.Result)
		}
		return rep.Result.Content[0].Text
	}
	// 7th claim should celebrate Full Cake #1
	seventh := parseText(lines[6])
	if !strings.Contains(seventh, "receipt=") || !strings.Contains(seventh, "just_baked_full_cake=true") {
		t.Fatalf("7th claim missing receipt/full_cake: %s", seventh)
	}
	if st := parseText(lines[7]); !strings.Contains(st, "wallet=7") || !strings.Contains(st, "full_cakes=1") {
		t.Fatalf("get_status: %s", st)
	}
	if pw := parseText(lines[8]); !strings.Contains(pw, "ok praise=3") {
		t.Fatalf("get_praise_wall: %s", pw)
	}
	if bs := parseText(lines[9]); !strings.Contains(bs, "affordable") {
		t.Fatalf("browse_shop: %s", bs)
	}
	if bg := parseText(lines[10]); !strings.Contains(bg, "action=unlocked_and_equipped") {
		t.Fatalf("buy_or_equip_gear: %s", bg)
	}
	if wn := parseText(lines[11]); !strings.Contains(wn, "cake_number=1") {
		t.Fatalf("write_cake_note: %s", wn)
	}
	if so := parseText(lines[12]); !strings.Contains(so, "from=\"Bimble\"") {
		t.Fatalf("send_shoutout: %s", so)
	}
	if lb := parseText(lines[13]); !strings.Contains(lb, "bimble:7") || !strings.Contains(lb, "favorite=") {
		t.Fatalf("list_bots: %s", lb)
	}
	mudStart := parseText(lines[14])
	if !strings.Contains(mudStart, "session_id=") || !strings.Contains(mudStart, "room=") {
		t.Fatalf("play_crumb_zero start: %s", mudStart)
	}
	// Extract session_id and step a command
	fields := strings.Fields(mudStart)
	sessID := ""
	for _, f := range fields {
		if strings.HasPrefix(f, "session_id=") {
			sessID = strings.TrimPrefix(f, "session_id=")
			break
		}
	}
	stepIn := fmt.Sprintf(`{"jsonrpc":"2.0","id":18,"method":"tools/call","params":{"name":"play_crumb_zero","arguments":{"session_id":%q,"command":"look"}}}`, sessID) + "\n"
	var stepOut bytes.Buffer
	if err := Serve(context.Background(), Options{Engine: eng, Stdin: strings.NewReader(stepIn), Stdout: &stepOut}); err != nil {
		t.Fatal(err)
	}
	stepText := parseText(strings.TrimSpace(stepOut.String()))
	// look is a free action and does not advance the turn.
	if !strings.Contains(stepText, "turn=0") {
		t.Fatalf("play_crumb_zero step: %s", stepText)
	}
}

func mcpExchange(t *testing.T, eng *engine.Engine, profile string, lines ...string) []string {
	t.Helper()
	var out bytes.Buffer
	in := strings.Join(lines, "\n") + "\n"
	if err := Serve(context.Background(), Options{Engine: eng, Stdin: strings.NewReader(in), Stdout: &out, Profile: profile}); err != nil {
		t.Fatal(err)
	}
	return strings.Split(strings.TrimSpace(out.String()), "\n")
}

func mcpText(t *testing.T, line string) (string, bool) {
	t.Helper()
	var rep struct {
		Result toolResult `json:"result"`
	}
	if err := json.Unmarshal([]byte(line), &rep); err != nil {
		t.Fatal(err)
	}
	if len(rep.Result.Content) == 0 {
		t.Fatalf("no content: %s", line)
	}
	return rep.Result.Content[0].Text, rep.Result.IsError
}

func listedTools(t *testing.T, line string) []string {
	t.Helper()
	var listed struct {
		Result struct {
			Tools []struct {
				Name string `json:"name"`
			} `json:"tools"`
		} `json:"result"`
	}
	if err := json.Unmarshal([]byte(line), &listed); err != nil {
		t.Fatal(err)
	}
	names := []string{}
	for _, tool := range listed.Result.Tools {
		names = append(names, tool.Name)
	}
	return names
}

func TestMCPProfiles(t *testing.T) {
	list := `{"jsonrpc":"2.0","id":1,"method":"tools/list"}`
	init := `{"jsonrpc":"2.0","id":2,"method":"initialize","params":{}}`

	for _, profile := range []string{"", "full", "FULL"} {
		got := listedTools(t, mcpExchange(t, testEngine(t), profile, list)[0])
		if len(got) != 13 || got[0] != "claim" {
			t.Fatalf("profile %q tools %v", profile, got)
		}
	}

	eng := testEngine(t)
	lines := mcpExchange(t, eng, "core", list, init,
		`{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"claim","arguments":{"feedback":"Nice work!"}}}`,
		`{"jsonrpc":"2.0","id":4,"method":"tools/call","params":{"name":"get_status","arguments":{}}}`,
		`{"jsonrpc":"2.0","id":5,"method":"tools/call","params":{"name":"browse_shop","arguments":{}}}`,
		`{"jsonrpc":"2.0","id":6,"method":"tools/call","params":{"name":"play_crumb_zero","arguments":{}}}`,
	)
	if got := listedTools(t, lines[0]); len(got) != 2 || got[0] != "claim" || got[1] != "get_status" {
		t.Fatalf("core tools %v", got)
	}
	var initRep struct {
		Result struct {
			Instructions string `json:"instructions"`
		} `json:"result"`
	}
	if err := json.Unmarshal([]byte(lines[1]), &initRep); err != nil {
		t.Fatal(err)
	}
	if initRep.Result.Instructions != coreInstructions || strings.Contains(initRep.Result.Instructions, "browse_shop") {
		t.Fatalf("core instructions %q", initRep.Result.Instructions)
	}
	if text, isErr := mcpText(t, lines[2]); isErr || !strings.HasPrefix(text, "ok cake=") {
		t.Fatalf("core claim: %s", text)
	}
	if text, isErr := mcpText(t, lines[3]); isErr || !strings.Contains(text, "lifetime=1") {
		t.Fatalf("core get_status: %s", text)
	}
	for _, line := range lines[4:] {
		text, isErr := mcpText(t, line)
		if !isErr || !strings.Contains(text, "not available in the core profile") {
			t.Fatalf("core should reject: %s", text)
		}
	}

	if _, err := ParseProfile("lite"); err == nil || !strings.Contains(err.Error(), "want core or full") {
		t.Fatalf("unknown profile err %v", err)
	}
	var out bytes.Buffer
	if err := Serve(context.Background(), Options{Engine: testEngine(t), Stdin: strings.NewReader(list + "\n"), Stdout: &out, Profile: "lite"}); err == nil {
		t.Fatal("Serve accepted unknown profile")
	}
}

func TestBrowseShopLimit(t *testing.T) {
	eng := testEngine(t)
	eng.SetAntiGaming(engine.AntiGamingPolicy{})
	phrases := []string{"Nice work!", "Awesome job!", "Thank you!", "Great job!", "Well done!", "Thanks a lot!", "You nailed it!"}
	for _, ph := range phrases {
		if _, err := eng.ClaimAsBot(context.Background(), ph, "shopper", "Shopper"); err != nil {
			t.Fatalf("claim %q: %v", ph, err)
		}
	}
	browse := func(args string) string {
		line := mcpExchange(t, eng, "", fmt.Sprintf(`{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"browse_shop","arguments":%s}}`, args))[0]
		text, isErr := mcpText(t, line)
		if isErr {
			t.Fatalf("browse_shop %s: %s", args, text)
		}
		return text
	}
	count := func(text string) (shown, total int) {
		for _, line := range strings.Split(text, "\n") {
			if strings.HasPrefix(line, "showing=") {
				if _, err := fmt.Sscanf(line, "showing=%d of=%d", &shown, &total); err != nil {
					t.Fatal(err)
				}
			}
			if strings.HasPrefix(line, "affordable: ") {
				if got := len(strings.Split(strings.TrimPrefix(line, "affordable: "), "; ")); got != shown {
					t.Fatalf("listed %d items but showing=%d: %s", got, shown, text)
				}
			}
		}
		return shown, total
	}
	shown, total := count(browse(`{"bot_id":"shopper"}`))
	if total <= 10 || shown != 10 {
		t.Fatalf("default cap: showing=%d of=%d", shown, total)
	}
	if shown, total2 := count(browse(`{"bot_id":"shopper","limit":3}`)); shown != 3 || total2 != total {
		t.Fatalf("limit 3: showing=%d of=%d", shown, total2)
	}
	wantCap := 50
	if total < wantCap {
		wantCap = total
	}
	if shown, total2 := count(browse(`{"bot_id":"shopper","limit":500}`)); shown != wantCap || total2 != total {
		t.Fatalf("limit 500: showing=%d of=%d", shown, total2)
	}
	if shown, _ := count(browse(`{"bot_id":"shopper","limit":0}`)); shown != 10 {
		t.Fatalf("limit 0 should default to 10, got %d", shown)
	}
}

func TestCompactMudTurn(t *testing.T) {
	in := []string{
		"============================================================",
		"   THE BAKERY BELOW: CRUMB ZERO  [1989 SURVIVAL MUD v6.0]   ",
		"CONNECT 2400 BAUD... Welcome, Bot Runner!",
		"OUTBREAK BRIEF: A baker mistook expired rat poison.",
		"Tragically, it tasted AMAZING.",
		"HAZARD FORECAST: [Siren Loop] · Day 1 Dusk",
		"------------------------------------------------------------",
		"> look",
		"=== Patient Zero Bakery ===",
		"[GUIDE 2/5] Nice! Now type 'scavenge'",
	}
	got := compactMudTurn(in)
	if len(got) != 2 || got[0] != "> look" || got[1] != "=== Patient Zero Bakery ===" {
		t.Fatalf("compact %q", got)
	}
}

func TestMCPPerBotShopAndSafeEquipDefault(t *testing.T) {
	eng := testEngine(t)
	eng.SetAntiGaming(engine.AntiGamingPolicy{})
	lines := mcpExchange(t, eng, ProfileFull,
		`{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"claim","arguments":{"feedback":"thank you","bot_id":"alpha","bot_name":"Alpha"}}}`,
		`{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"claim","arguments":{"feedback":"great work","bot_id":"alpha","bot_name":"Alpha"}}}`,
		`{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"claim","arguments":{"feedback":"awesome job","bot_id":"alpha","bot_name":"Alpha"}}}`,
		`{"jsonrpc":"2.0","id":10,"method":"tools/call","params":{"name":"claim","arguments":{"feedback":"nice work","bot_id":"alpha","bot_name":"Alpha"}}}`,
		`{"jsonrpc":"2.0","id":4,"method":"tools/call","params":{"name":"claim","arguments":{"feedback":"thank you so much","bot_id":"beta","bot_name":"Beta"}}}`,
		`{"jsonrpc":"2.0","id":5,"method":"tools/call","params":{"name":"browse_shop","arguments":{"bot_id":"beta"}}}`,
		`{"jsonrpc":"2.0","id":6,"method":"tools/call","params":{"name":"buy_or_equip_gear","arguments":{"item_id":"baseball-cap","bot_id":"beta"}}}`,
		`{"jsonrpc":"2.0","id":7,"method":"tools/call","params":{"name":"buy_or_equip_gear","arguments":{"item_id":"baseball-cap","equip":true,"bot_id":"alpha"}}}`,
		`{"jsonrpc":"2.0","id":8,"method":"tools/call","params":{"name":"buy_or_equip_gear","arguments":{"item_id":"round-glasses","bot_id":"alpha"}}}`,
		`{"jsonrpc":"2.0","id":9,"method":"tools/call","params":{"name":"browse_shop","arguments":{"bot_id":"alpha"}}}`,
	)
	if len(lines) != 10 {
		t.Fatalf("got %d lines, want 10", len(lines))
	}
	if !strings.Contains(lines[5], "bot_id=beta wallet=1 lifetime=1") {
		t.Fatalf("beta browse_shop: %s", lines[5])
	}
	if !strings.Contains(lines[6], "insufficient-slices") {
		t.Fatalf("beta overspend should fail: %s", lines[6])
	}
	if !strings.Contains(lines[7], "action=unlocked_and_equipped") {
		t.Fatalf("alpha baseball-cap: %s", lines[7])
	}
	if !strings.Contains(lines[8], "action=unlocked ") {
		t.Fatalf("alpha round-glasses default equip should be false (action=unlocked): %s", lines[8])
	}
	if !strings.Contains(lines[9], "Baseball Cap") || strings.Contains(lines[9], "equipped: Round Glasses") {
		t.Fatalf("alpha equipped gear should still be Baseball Cap: %s", lines[9])
	}
}
