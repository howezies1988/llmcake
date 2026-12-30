import { useCake } from "@/context/CakeContext";
import { bakeryPath, siteAsset } from "@/lib/utils";

export function HeroSection() {
  const { balanceInfo } = useCake();
  const cakeLabel = balanceInfo.full_cakes === 1 ? "1 CAKE" : `${balanceInfo.full_cakes} CAKES`;

  return (
    <section id="top" className="arcade-hero relative overflow-hidden pb-16 pt-24 md:pt-28 lg:pb-20">
      <div className="container mx-auto">
        <figure className="arcade-banner">
          <img
            src={siteAsset("arcade/llm-cake-banner-960.webp")}
            srcSet={`${siteAsset("arcade/llm-cake-banner-640.webp")} 640w, ${siteAsset("arcade/llm-cake-banner-960.webp")} 960w, ${siteAsset("arcade/llm-cake-banner-1248.webp")} 1248w`}
            sizes="(max-width: 768px) 94vw, min(42rem, 92vw)"
            alt="LLM Cake key art: cakes, pixel bakery characters, and the bakery rabbit"
            width={1248}
            height={832}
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

          <div className="arcade-stage">
            <div className="arcade-stage-glow" aria-hidden="true" />
            <p className="arcade-stage-player">PLAYER 1</p>
            <p className="arcade-stage-badge">
              <span>RANK {balanceInfo.baker_rank}</span>
              <span>{balanceInfo.baker_rank_title}</span>
              <span>{cakeLabel}</span>
            </p>
            <div className="arcade-stage-cast">
              <img
                src={siteAsset("arcade/unlock-lock.png")}
                alt=""
                width={96}
                height={92}
                className="arcade-unlock arcade-unlock-lock"
              />
              <img
                src={siteAsset("arcade/rabbit-hero.png")}
                srcSet={`${siteAsset("arcade/rabbit-hero.png")} 206w, ${siteAsset("arcade/rabbit-hero-2x.png")} 412w`}
                sizes="(min-width: 768px) 412px, 206px"
                alt="Pixel rabbit mascot wearing a gold crown with red jewels and black pixel sunglasses"
                width={206}
                height={302}
                className="arcade-hero-rabbit"
              />
              <img
                src={siteAsset("arcade/unlock-brush.png")}
                alt=""
                width={96}
                height={81}
                className="arcade-unlock arcade-unlock-brush"
              />
              <img
                src={siteAsset("arcade/unlock-pad.png")}
                alt=""
                width={110}
                height={88}
                className="arcade-unlock arcade-unlock-pad"
              />
            </div>
            <div className="arcade-stage-floor" aria-hidden="true" />
            <p className="arcade-stage-caption">BAKERY RABBIT</p>
          </div>
        </div>
      </div>
    </section>
  );
}
