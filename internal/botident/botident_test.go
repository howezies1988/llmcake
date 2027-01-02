package botident

import "testing"

func lookup(env map[string]string) func(string) string {
	return func(k string) string { return env[k] }
}

func TestFromClientName(t *testing.T) {
	cases := map[string]Identity{
		"cursor":        {"cursor", "Cursor"},
		"cursor-vscode": {"cursor", "Cursor"},
		"Cursor":        {"cursor", "Cursor"},
		"claude-code":   {"claude-code", "Claude Code"},
		"claude-ai":     {"claude-code", "Claude Code"},
		"grok":          {"grok", "Grok"},
		"grok-bot":      {"grok", "Grok"},
		"grok-build":    {"grok-build", "Grok Build"},
		"windsurf":      {"windsurf", "Windsurf"},
		"ReleaseFlow":   {"releaseflow", "ReleaseFlow"},
		"Visual Studio": {"visual-studio", "Visual Studio"},
		"":              {},
	}
	for in, want := range cases {
		if got := FromClientName(in); got != want {
			t.Errorf("FromClientName(%q) = %+v, want %+v", in, got, want)
		}
	}
}

func TestNormalize(t *testing.T) {
	cases := []struct {
		id, name string
		want     Identity
	}{
		{"releaseflow-engineering", "ReleaseFlow Engineering", Identity{"releaseflow-engineering", "ReleaseFlow Engineering"}},
		{"", "ReleaseFlow Engineering", Identity{"releaseflow-engineering", "ReleaseFlow Engineering"}},
		{"claude-code", "", Identity{"claude-code", "Claude Code"}},
		{"Bimble", "", Identity{"bimble", "Bimble"}},
		{"", "", Identity{}},
	}
	for _, c := range cases {
		if got := Normalize(c.id, c.name); got != c.want {
			t.Errorf("Normalize(%q,%q) = %+v, want %+v", c.id, c.name, got, c.want)
		}
	}
}

func TestResolveHook(t *testing.T) {
	cursor := Identity{"cursor", "Cursor"}
	claude := Identity{"claude-code", "Claude Code"}
	grok := Identity{"grok", "Grok"}
	cases := []struct {
		name string
		raw  string
		env  map[string]string
		want Identity
	}{
		{"cursor payload", `{"hook_event_name":"beforeSubmitPrompt","cursor_version":"2.1.0","prompt":"nice"}`, nil, cursor},
		{"cursor event only", `{"hook_event_name":"beforeSubmitPrompt","prompt":"nice"}`, nil, cursor},
		{"cursor env", "nice", map[string]string{"CURSOR_AGENT": "1"}, cursor},
		{"claude env", `{"session_id":"s","hook_event_name":"UserPromptSubmit","prompt":"thanks"}`, map[string]string{"CLAUDE_PROJECT_DIR": "/p"}, claude},
		{"claude transcript", `{"transcript_path":"/Users/x/.claude/projects/p/s.jsonl","hook_event_name":"UserPromptSubmit","prompt":"thanks"}`, nil, claude},
		{"grok env", `{"hookEventName":"user_prompt_submit","hook_event_name":"UserPromptSubmit","prompt":"great job"}`, map[string]string{"GROK_SESSION_ID": "g"}, grok},
		{"grok payload host", `{"host":"grok","prompt":"great job"}`, nil, grok},
		{"payload bot beats host", `{"cursor_version":"2","bot_id":"releaseflow-engineering","bot_name":"ReleaseFlow Engineering","prompt":"nice"}`, nil, Identity{"releaseflow-engineering", "ReleaseFlow Engineering"}},
		{"payload agent alias", `{"agent":"Docs Bot","prompt":"nice"}`, map[string]string{"CURSOR_AGENT": "1"}, Identity{"docs-bot", "Docs Bot"}},
		{"env beats payload bot", `{"bot_name":"Docs Bot","cursor_version":"2","prompt":"nice"}`, map[string]string{"LLMCAKE_BOT_ID": "qa-bot", "LLMCAKE_BOT_NAME": "QA Bot"}, Identity{"qa-bot", "QA Bot"}},
		{"env name only derives id", "nice", map[string]string{"LLMCAKE_BOT_NAME": "Claude Code"}, claude},
		{"nothing", `{"prompt":"nice"}`, nil, Identity{}},
		{"plain text", "nice", nil, Identity{}},
	}
	for _, c := range cases {
		if got := ResolveHook([]byte(c.raw), lookup(c.env)); got != c.want {
			t.Errorf("%s: got %+v want %+v", c.name, got, c.want)
		}
	}
}

func TestFamilyAndIsGeneric(t *testing.T) {
	cases := []struct {
		id  Identity
		fam string
		gen bool
	}{
		{Identity{}, "baker", true},
		{Identity{"cursor", "Cursor"}, "cursor", true},
		{Identity{"grok", "Grok"}, "grok", true},
		{Identity{"default", "Primary Baker"}, "baker", true},
		{Identity{"grok-build", "Grok Build"}, "", false},
		{Identity{"releaseflow-engineering", "ReleaseFlow Engineering"}, "", false},
		{Identity{"grok-red-velvet-a1b2", "Red Velvet Grok"}, "", false},
	}
	for _, c := range cases {
		if got := Family(c.id); got != c.fam {
			t.Errorf("Family(%+v)=%q want %q", c.id, got, c.fam)
		}
		if got := IsGeneric(c.id); got != c.gen {
			t.Errorf("IsGeneric(%+v)=%v want %v", c.id, got, c.gen)
		}
	}
}

func TestResolveCLI(t *testing.T) {
	if got := ResolveCLI(lookup(map[string]string{"CLAUDECODE": "1"})); got != (Identity{"claude-code", "Claude Code"}) {
		t.Errorf("claude: %+v", got)
	}
	if got := ResolveCLI(lookup(map[string]string{"CLAUDECODE": "1", "LLMCAKE_BOT_NAME": "Paladin"})); got != (Identity{"paladin", "Paladin"}) {
		t.Errorf("override: %+v", got)
	}
	if got := ResolveCLI(lookup(nil)); !got.Empty() {
		t.Errorf("none: %+v", got)
	}
}
