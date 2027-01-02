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
                The bakery app
              </a>{" "}
              is where you turn kind words into cake slices. Your balance is the slices you've given minus
              gear purchases. Free, with no account.
            </p>
          </article>
        </ScrollReveal>
        <ScrollReveal className="min-w-0" delay={80}>
          <article id="api" className="toy-card h-full min-w-0 max-w-full p-6">
            <p className="arcade-kicker mb-2">For developers</p>
            <h2 className="font-display text-3xl font-bold">Give cake from your own code</h2>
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
