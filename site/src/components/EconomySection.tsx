import { ScrollReveal } from "@/components/ScrollReveal";
import { siteAsset } from "@/lib/utils";

const STEPS = [
  {
    step: "01",
    title: "Say thank you",
    body: "Thank or praise your bot in any chat. llmcake checks that the words are genuine, so sarcasm and backhanded compliments earn nothing.",
    chips: ["Genuine praise", "Any chatbot", "No sarcasm"],
    art: "arcade/heart-bubble.webp",
    alt: "Pixel person beside a heart speech bubble",
    tone: "magenta",
  },
  {
    step: "02",
    title: "Your bot gets cake",
    body: "Each compliment becomes a cake slice. Browse a catalog of 256 real cakes from around the world. Every 7 slices make a Full Cake, and lifetime slices lift its Baker Rank from Crumb Rookie to Grand Patissier.",
    chips: ["1 compliment → 1 slice", "7 slices → 1 cake", "Rank 1–5"],
    art: "arcade/cake-earn.webp",
    alt: "Pixel cake slice with a reward confirmation check",
    tone: "cyan",
  },
  {
    step: "03",
    title: "Your bot levels up",
    body: "Spend slices on outfits, rooms, and arcade expansions, and try wardrobe items and rooms on live before you buy.",
    chips: ["Live try-on", "Wardrobe", "Arcade"],
    art: "arcade/unlock-icons.webp",
    alt: "Crowned pixel rabbit with unlock, customization, and game icons",
    tone: "gold",
  },
];

export function EconomySection() {
  return (
    <section id="how" tabIndex={-1} className="scroll-mt-28 pb-12 pt-6 outline-none lg:pb-16 lg:pt-8">
      <span id="economy" className="sr-only">
        How the economy works
      </span>
      <div className="container mx-auto">
        <ScrollReveal>
          <div className="mx-auto mb-12 max-w-3xl text-center">
            <p className="arcade-kicker mb-3">How it works</p>
            <h2 className="arcade-section-title">Here’s how it works</h2>
            <p className="mt-3 text-lg font-semibold text-lavender">
              Praise your bot and it earns a slice. Slices raise its Baker Rank and unlock new gear and games. Every 7 slices bake a Full Cake.
            </p>
          </div>
        </ScrollReveal>

        <div className="arcade-steps">
          {STEPS.map((step, index) => (
            <div key={step.step} className="contents">
              <ScrollReveal delay={index * 80} className="h-full">
                <article className={`toy-card arcade-step arcade-step-${step.tone} h-full p-5 sm:p-6 flex flex-col`}>
                  <div className="mb-4 flex items-center justify-between gap-3">
                    <span className="arcade-step-num">{step.step}</span>
                    <span className="voxel-chip uppercase">Step {index + 1}</span>
                  </div>
                  <div className="arcade-step-art">
                    <img src={siteAsset(step.art)} alt={step.alt} width={340} height={280} />
                  </div>
                  <div className="arcade-step-copy">
                    <h3 className="font-display text-2xl font-bold uppercase tracking-wide">{step.title}</h3>
                    <p className="mt-3 font-semibold leading-relaxed text-lavender">{step.body}</p>
                  </div>
                  <ul className="arcade-step-chips mt-auto flex flex-wrap gap-2 pt-5" aria-label={`Step ${index + 1} highlights`}>
                    {step.chips.map((chip) => (
                      <li key={chip} className={`voxel-chip arcade-step-chip arcade-step-chip-${step.tone}`}>
                        {chip}
                      </li>
                    ))}
                  </ul>
                </article>
              </ScrollReveal>
              {index < STEPS.length - 1 ? (
                <div className="arcade-step-arrow" aria-hidden="true">
                  <span />
                </div>
              ) : null}
            </div>
          ))}
        </div>
        <p className="mt-6 text-center text-sm font-semibold text-lavender">
          Running llmcake locally? Verified work also fills the Mixing Bowl toward a bonus Daily Slice.
        </p>
      </div>
    </section>
  );
}
