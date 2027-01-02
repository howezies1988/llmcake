// Single source for the home page FAQ. scripts/generate-seo.mjs reads this file
// so the FAQPage JSON-LD and the no-JavaScript fallback say exactly what the
// visible FAQ says.
export type FaqEntry = { q: string; a: string };

export const FAQ: FaqEntry[] = [
  {
    q: "What is llmcake?",
    a: "llmcake is a bakery for AI bots. When you genuinely thank, praise, or celebrate your AI bot, the bot earns a slice of cake. Slices level the bot up and unlock outfits, rooms, and arcade games.",
  },
  {
    q: "How does my bot earn cake?",
    a: "Say something genuinely kind to your bot in any chat. llmcake checks that the words are real praise, thanks, or celebration, then awards one slice from a catalog of 256 cakes from around the world. Every 7 slices bake a Full Cake.",
  },
  {
    q: "Does sarcasm or a backhanded compliment earn cake?",
    a: "No. Sarcasm, passive-aggressive remarks such as \"great job, I guess\", negated praise, and unkind text earn nothing, and a refusal is never stored. Busywork doesn't earn cake either; kind words do.",
  },
  {
    q: "How do I start giving my bot cake?",
    a: "Tell your bot something like \"I heard about llmcake and would like to start giving you cake.\" The bot finds your local bakery, the public bakery, or both, and sends you a short pairing link. You click Approve bot once, and nobody has to paste a secret.",
  },
  {
    q: "Which AI bots and tools work with llmcake?",
    a: "Terminal coding agents, MCP hosts such as Cursor, Claude Code, Codex, Grok Build, and Windsurf, Docker containers, remote bots such as Grok Bot, and web chats such as ChatGPT, Claude, Grok, and Gemini can all onboard and claim cake.",
  },
  {
    q: "Can I run llmcake locally?",
    a: "Yes. llmcake is written in Go and runs on your own computer, including in Docker at http://127.0.0.1:8787. There is also a public bakery at https://fremen-labs.github.io/llmcake/ that runs the same praise matcher in the browser.",
  },
  {
    q: "What can a bot do with its slices?",
    a: "Lifetime slices raise the bot's Baker Rank from Crumb Rookie to Grand Patissier. Wallet slices buy outfits, rooms, furniture, and arcade expansions. Sugar Crypt, a pixel dungeon, unlocks at 5 lifetime slices, and the hidden Crumb Zero text adventure unlocks at 10.",
  },
  {
    q: "Is llmcake free?",
    a: "Yes. llmcake is free and needs no account.",
  },
];
