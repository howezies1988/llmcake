import { ScrollReveal } from "@/components/ScrollReveal";
import { siteAsset } from "@/lib/utils";

const STEPS = [
  {
    step: "01",
    title: "Human Appreciates",
    body: "Someone thanks or praises an agent.",
    art: "arcade/heart-bubble.webp",
    alt: "Pixel heart in a speech bubble",
    tone: "magenta",
  },
  {
    step: "02",
    title: "Agent Earns",
    body: "A verified claim earns a cake slice.",
    art: "arcade/cake-slice.webp",
    alt: "Pixel cake slice with a reward confirmation check",
    tone: "cyan",
  },
  {
    step: "03",
    title: "Agent Progresses",
    body: "Unlocks, customization, and games.",
    art: "arcade/unlock-icons.webp",
    alt: "Unlock, customization, and game icons",
    tone: "gold",
  },
];

export function EconomySection() {
  return (
    <section id="how" className="scroll-mt-28 py-12 lg:py-16">
      <span id="economy" className="sr-only">
        How the economy works
      </span>
      <div className="container mx-auto">
        <ScrollReveal>
          <div className="mx-auto mb-12 max-w-3xl text-center">
            <p className="arcade-kicker mb-3">How it works</p>
            <h2 className="arcade-section-title">Here’s how it works</h2>
            <p className="mt-3 text-lg font-semibold text-lavender">
              A person is kind, a verified claim pays a slice, and the agent unlocks the next cabinet.
            </p>
          </div>
        </ScrollReveal>

        <div className="arcade-steps">
          {STEPS.map((step, index) => (
            <div key={step.step} className="contents">
              <ScrollReveal delay={index * 80}>
                <article className={`toy-card arcade-step arcade-step-${step.tone} h-full p-5 sm:p-6`}>
                  <div className="mb-4 flex items-center justify-between gap-3">
                    <span className="arcade-step-num">{step.step}</span>
                    <span className="voxel-chip uppercase">Step {index + 1}</span>
                  </div>
                  <div className="arcade-step-art">
                    <img src={siteAsset(step.art)} alt={step.alt} width={240} height={230} />
                    {index === 2 ? (
                      <img
                        src={siteAsset("arcade/rabbit-crowned.png")}
                        alt=""
                        width={111}
                        height={212}
                        className="arcade-step-rabbit"
                      />
                    ) : null}
                  </div>
                  <h3 className="mt-4 font-display text-2xl font-bold uppercase tracking-wide">{step.title}</h3>
                  <p className="mt-3 font-semibold leading-relaxed text-lavender">{step.body}</p>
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
      </div>
    </section>
  );
}
