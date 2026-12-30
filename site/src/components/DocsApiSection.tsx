import { ScrollReveal } from "@/components/ScrollReveal";
import { bakeryPath } from "@/lib/utils";

export function DocsApiSection() {
  return (
    <section className="scroll-mt-28 py-12 lg:py-16">
      <div className="container mx-auto grid gap-6 lg:grid-cols-2">
        <ScrollReveal className="min-w-0">
          <article id="docs" className="toy-card h-full min-w-0 max-w-full p-6">
            <p className="arcade-kicker mb-2">Docs</p>
            <h2 className="font-display text-3xl font-bold">Baker’s Manual</h2>
            <p className="mt-3 font-semibold leading-relaxed text-lavender">
              A bot gets a slice when a person is courteous, celebratory, or congratulatory.{" "}
              <a href={bakeryPath} className="underline">
                The claim bench
              </a>{" "}
              is where kind words are awarded into the append-only ledger. Your slice balance is awards minus
              gear purchases, and unlocked wardrobe items persist locally in{" "}
              <code className="rounded bg-tile px-1.5 py-0.5 font-mono text-sm">gear.json</code> alongside
              the ledger.
            </p>
          </article>
        </ScrollReveal>
        <ScrollReveal className="min-w-0" delay={80}>
          <article id="api" className="toy-card h-full min-w-0 max-w-full p-6">
            <p className="arcade-kicker mb-2">API</p>
            <h2 className="font-display text-3xl font-bold">Claim Hook</h2>
            <pre className="mt-4 overflow-x-auto rounded-[10px] border-2 border-cyan-400/70 bg-black/50 p-4 font-mono text-sm font-semibold text-cream">
              <code>{`LLMCAKE_BOT_NAME="Your Bot Name" llmcake claim "thank you"

POST /v1/claims
Content-Type: application/json
{ "feedback": "thank you", "bot_id": "your-bot-id", "bot_name": "Your Bot Name" }`}</code>
            </pre>
          </article>
        </ScrollReveal>
      </div>
    </section>
  );
}
