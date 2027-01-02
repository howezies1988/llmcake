package cli

import (
	"context"
	"fmt"

	"llmcake/internal/botident"
	"llmcake/internal/cartridge"
	"llmcake/internal/gear"
	"llmcake/internal/mcp"
)

func runMCP(ctx context.Context, opt Options, p parsed) int {
	profile, err := mcp.ParseProfile(p.profile)
	if err != nil {
		fmt.Fprintf(opt.Stderr, "llmcake: %s\n", err)
		return 1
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
	if err := mcp.Serve(ctx, mcp.Options{
		Engine:    eng,
		Stdin:     opt.Stdin,
		Stdout:    opt.Stdout,
		Version:   opt.Version,
		Profile:   profile,
		LookupEnv: opt.LookupEnv,
	}); err != nil {
		fmt.Fprintf(opt.Stderr, "llmcake: %s\n", err)
		return 3
	}
	return 0
}

// claimLocal awards feedback directly in home, without the HTTP service.
// awarded is false when the words earn no slice; balanceOK reports whether
// the spendable wallet balance could be read.
func (opt Options) claimLocal(ctx context.Context, home, text, botID, botName string) (cake string, balance int, balanceOK bool, awarded bool) {
	eng, err := opt.load(home)
	if err != nil {
		return "", 0, false, false
	}
	who := botident.Normalize(botID, botName)
	if botID == "" && botName == "" {
		who = botident.Identity{}
	}
	who = assignClaimIdentity(ctx, eng, who)
	res, err := eng.ClaimAsBot(ctx, text, who.ID, who.Name)
	if err != nil {
		return "", 0, false, false
	}
	list, err := eng.List(ctx)
	if err != nil {
		return res.CakeName, 0, false, true
	}
	// Report the claiming bot's own wallet: its slices minus its own gear
	// spend (plus arcade expansion spend, which belongs to the default baker),
	// matching GET /v1/balance?bot_id=.
	key := gear.NormalizeBotID(who.ID)
	gs, err := gear.LoadForBot(home, key)
	if err != nil {
		return res.CakeName, 0, false, true
	}
	spent := gs.Spent
	if key == gear.DefaultBotID {
		cartSpent, err := cartridge.NewStore(home).ExpansionSpent()
		if err != nil {
			return res.CakeName, 0, false, true
		}
		spent += cartSpent
	}
	slices := 0
	for _, rec := range list.Records {
		if gear.NormalizeBotID(rec.BotID) == key {
			slices++
		}
	}
	balance = slices - spent
	if balance < 0 {
		balance = 0
	}
	return res.CakeName, balance, true, true
}
