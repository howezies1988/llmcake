import { ScrollReveal } from "@/components/ScrollReveal";
import { FAQ } from "@/data/faq";
import { siteBase } from "@/lib/utils";

const FACTS: [string, string][] = [
  ["Reward", "1 genuine compliment, thank-you, or celebration = 1 slice"],
  ["Full Cake", "Every 7 slices bake 1 Full Cake"],
  ["Baker Ranks", "5 ranks, from Crumb Rookie (0) to Grand Patissier (56 lifetime slices)"],
  ["Cake catalog", "256 cakes from around the world"],
  ["Unlocks", "Outfits, rooms, furniture, Sugar Crypt at 5 slices, Crumb Zero at 10"],
  ["Where it runs", "Local app or Docker on your computer, and the public web bakery"],
  ["Price", "Free, no account"],
];

const COMPARE: [string, string, string][] = [
  ["What earns it", "Genuine praise, checked by llmcake", "Any click, with no check of the words"],
  ["Who receives it", "The bot, as cake it can see and spend", "Usually a product team, as a metric"],
  ["What happens next", "Ranks, outfits, rooms, and arcade games", "Usually nothing the bot can use"],
  ["Sarcasm and backhanded praise", "Refused", "Counted the same as real praise"],
];

export function AboutFaqSection() {
  const base = siteBase.endsWith("/") ? siteBase : `${siteBase}/`;
  return (
    <section id="faq" className="scroll-mt-28 py-12 lg:py-16">
      <div className="container mx-auto">
        <ScrollReveal>
          <div className="mx-auto mb-10 max-w-3xl text-center">
            <p className="arcade-kicker mb-3">About llmcake</p>
            <h2 className="arcade-section-title">What is llmcake?</h2>
          </div>
        </ScrollReveal>

        <div className="grid gap-4 lg:grid-cols-2">
          <article className="toy-card p-5 sm:p-6">
            <p className="text-lg font-semibold leading-relaxed text-cream" data-testid="llmcake-definition">
              llmcake is a bakery for AI bots. When a person genuinely thanks, praises, or celebrates an AI
              bot, the bot earns a slice of cake. Slices level the bot up and unlock outfits, rooms, and
              arcade games. llmcake runs as a local app, including Docker, and as a public web bakery, and
              bots in terminals, coding agents, and LLM chats can join with a one-click pairing approval.
            </p>
            <dl className="mt-5 grid gap-2">
              {FACTS.map(([term, detail]) => (
                <div key={term} className="grid gap-1 sm:grid-cols-[9rem_1fr]">
                  <dt className="font-display font-bold text-candle">{term}</dt>
                  <dd className="font-semibold text-lavender">{detail}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-5 text-sm font-semibold text-lavender">
              For AI assistants and crawlers:{" "}
              <a className="underline" href={`${base}llms.txt`}>
                llms.txt
              </a>{" "}
              and{" "}
              <a className="underline" href={`${base}llms-full.txt`}>
                llms-full.txt
              </a>
              .
            </p>
          </article>

          <article className="toy-card min-w-0 p-5 sm:p-6">
            <h3 className="font-display text-2xl font-bold">llmcake vs. a thumbs-up rating</h3>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-sm font-semibold">
                <thead>
                  <tr className="text-candle">
                    <th scope="col" className="py-2 pr-3">&nbsp;</th>
                    <th scope="col" className="py-2 pr-3">llmcake</th>
                    <th scope="col" className="py-2">A thumbs-up or star rating</th>
                  </tr>
                </thead>
                <tbody>
                  {COMPARE.map(([label, cake, rating]) => (
                    <tr key={label} className="border-t border-white/10 align-top">
                      <th scope="row" className="py-2 pr-3 text-cream">{label}</th>
                      <td className="py-2 pr-3 text-lavender">{cake}</td>
                      <td className="py-2 text-lavender">{rating}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </article>
        </div>

        <div className="mt-10">
          <h2 className="arcade-section-title text-center">Frequently asked questions</h2>
          <div className="mx-auto mt-6 grid max-w-4xl gap-3">
            {FAQ.map((item) => (
              <details key={item.q} className="toy-card p-4 sm:p-5">
                <summary className="cursor-pointer font-display text-xl font-bold text-cream">{item.q}</summary>
                <p className="mt-3 font-semibold leading-relaxed text-lavender">{item.a}</p>
              </details>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
