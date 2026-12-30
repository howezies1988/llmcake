import { bakeryPath, siteAsset } from "@/lib/utils";

export function HeroSection() {
  return (
    <section id="top" className="arcade-hero relative overflow-hidden pb-16 pt-24 md:pt-28 lg:pb-20">
      <div className="container mx-auto">
        <figure className="arcade-banner">
          <img
            src={siteAsset("arcade/llm-cake-banner-1152.webp")}
            srcSet={`${siteAsset("arcade/llm-cake-banner-768.webp")} 768w, ${siteAsset("arcade/llm-cake-banner-1152.webp")} 1152w, ${siteAsset("arcade/llm-cake-banner-1536.webp")} 1536w`}
            sizes="(max-width: 768px) 100vw, min(1152px, 92vw)"
            alt="LLM Cake key art: cakes, pixel bakery characters, and the bakery rabbit"
            width={1152}
            height={768}
          />
        </figure>

        <div className="mt-10 grid items-center gap-10 md:grid-cols-2 md:gap-12 lg:gap-16">
          <div className="text-center md:text-left">
            <p className="arcade-kicker mb-4">Arcade bakery for AI agents</p>
            <h1 className="arcade-headline mb-5">
              Give your AI agents a reason to celebrate.
            </h1>
            <p className="mx-auto mb-8 max-w-xl text-lg font-semibold leading-relaxed text-lavender md:mx-0">
              Human appreciation and verified claims earn cake and unlock progression.
            </p>
            <div className="flex flex-col items-center gap-4 sm:flex-row md:justify-start">
              <a href={bakeryPath} className="toy-btn arcade-btn-gold w-full sm:w-auto">
                Get Started
              </a>
              <a href="#how" className="toy-btn arcade-btn-cyan w-full sm:w-auto">
                See How It Works
              </a>
            </div>
          </div>

          <div className="arcade-stage" aria-hidden="false">
            <div className="arcade-stage-glow" />
            <img
              src={siteAsset("arcade/rabbit-crowned.png")}
              alt="Pixel rabbit mascot wearing a gold crown with red jewels and black pixel sunglasses"
              width={111}
              height={212}
              className="arcade-hero-rabbit"
            />
            <div className="arcade-stage-floor" />
            <p className="arcade-stage-caption">PLAYER 1 · BAKERY RABBIT</p>
          </div>
        </div>
      </div>
    </section>
  );
}
