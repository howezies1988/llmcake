package cli

import (
	"context"
	"errors"
	"fmt"
	"io"
	"strings"

	"llmcake/internal/botassign"
	"llmcake/internal/botident"
	"llmcake/internal/engine"
	"llmcake/internal/gear"
	"llmcake/internal/jsonx"
	"llmcake/internal/publicprofile"
	"time"
)

func claim(ctx context.Context, opt Options, p parsed) int {
	feedback, code := feedbackText(opt, p.words)
	if code != 0 {
		return code
	}
	home, err := opt.homeDir(p)
	if err != nil {
		fmt.Fprintf(opt.Stderr, "llmcake: %s\n", err)
		return 3
	}
	eng, err := opt.load(home)
	if err != nil {
		fmt.Fprintf(opt.Stderr, "llmcake: %s\n", err)
		return 4
	}
	// LLMCAKE_BOT_ID / LLMCAKE_BOT_NAME win; otherwise a claim run by an agent
	// host (Cursor, Claude Code, Grok) is credited to that host. Shared host
	// names become a unique cake-themed bot on this install.
	who := assignClaimIdentity(ctx, eng, botident.ResolveCLI(opt.LookupEnv))
	res, err := eng.ClaimAsBot(ctx, feedback, who.ID, who.Name)
	if err != nil {
		return claimError(opt.Stderr, err)
	}
	name, err := jsonString(res.CakeName)
	if err != nil {
		fmt.Fprintf(opt.Stderr, "llmcake: %s\n", err)
		return 4
	}
	line := fmt.Sprintf("ok cake=%s size=%s name=%s", res.CakeID, res.Size, name)
	if opt.LookupEnv("LLMCAKE_SKIP_PUBLIC") != "1" {
		if cp, err := CredentialsPath(opt.LookupEnv); err == nil {
			if creds, err := LoadCredentials(cp); err == nil {
				if pub := creds.PublicFor(who.ID); pub != nil && pub.BotToken != "" {
					if pubStatus := forwardPublicClaim(ctx, pub, feedback); pubStatus != "" {
						line += " public=" + pubStatus
					}
				}
			}
		}
	}
	if who.ID != "" {
		quoted, qerr := jsonString(who.Name)
		if qerr == nil {
			line += " bot_id=" + who.ID + " bot_name=" + quoted
		}
	}
	if profileURL, replyLine, published := publicprofile.Lookup(ctx, opt.LookupEnv, who.ID); published {
		line += publicprofile.Suffix(profileURL, replyLine)
	}
	if st, err := gear.LoadForBot(home, who.ID); err == nil {
		claimCount := 0
		if list, lerr := eng.List(ctx); lerr == nil {
			for _, rec := range list.Records {
				if gear.NormalizeBotID(rec.BotID) == gear.NormalizeBotID(who.ID) {
					claimCount++
				}
			}
		}
		hint := gear.MaybeRedecorateHint(st, claimCount, time.Now(), nil)
		if gear.NormalizeMode(st.ControlMode) == gear.ModeAgentLed {
			wallet := claimCount - st.Spent
			if wallet < 0 {
				wallet = 0
			}
			name := who.Name
			if strings.TrimSpace(name) == "" {
				name = who.ID
			}
			quoted, qerr := jsonString(gear.BuildDecisionPrompt(name, wallet, st, hint))
			if qerr == nil {
				line += " control_mode=agent_led decision_prompt=" + quoted
			}
		}
		if hint != nil && gear.NormalizeMode(st.ControlMode) == gear.ModeAgentLed {
			line += " redecorate_hint=" + hint.Prompt
		}
	}
	fmt.Fprintln(opt.Stdout, line)
	return 0
}

func feedbackText(opt Options, words []string) (string, int) {
	if len(words) > 0 {
		return strings.Join(words, " "), 0
	}
	if opt.IsTerminal(opt.Stdin) {
		fmt.Fprint(opt.Stderr, usageLine)
		return "", 1
	}
	buf := make([]byte, 4097)
	n, err := io.ReadFull(opt.Stdin, buf)
	if err == nil {
		fmt.Fprint(opt.Stderr, "llmcake: stdin too long\n")
		return "", 3
	}
	if err != io.EOF && err != io.ErrUnexpectedEOF {
		fmt.Fprintf(opt.Stderr, "llmcake: stdin: %s\n", err)
		return "", 3
	}
	b := buf[:n]
	if len(b) > 0 && b[len(b)-1] == '\n' {
		b = b[:len(b)-1]
		if len(b) > 0 && b[len(b)-1] == '\r' {
			b = b[:len(b)-1]
		}
	}
	return string(b), 0
}

func claimError(stderr io.Writer, err error) int {
	var nc *engine.NoCakeError
	if errors.As(err, &nc) {
		fmt.Fprintf(stderr, "no-cake: %s\n", nc.Reason)
		return 2
	}
	fmt.Fprintf(stderr, "llmcake: %s\n", err)
	return 3
}

func assignClaimIdentity(ctx context.Context, eng *engine.Engine, who botident.Identity) botident.Identity {
	if eng == nil {
		return who
	}
	got, err := botassign.Resolve(eng.Home(), who, botassign.Names(eng.Catalog()), takenBotIDs(ctx, eng), false)
	if err != nil {
		return who
	}
	return got
}

func takenBotIDs(ctx context.Context, eng *engine.Engine) []string {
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
