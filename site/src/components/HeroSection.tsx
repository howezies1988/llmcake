import { useEffect, useRef, type RefObject } from "react";
import { CakeMascot } from "@/components/CakeMascot";
import { useCake } from "@/context/CakeContext";
import { bakeryPath, siteAsset } from "@/lib/utils";

const SCENE_PROPS = [
  { id: "logo", src: "arcade/hero/logo.webp", src2x: "arcade/hero/logo-2x.webp", w: 320, h: 251, delay: 0 },
  { id: "soda", src: "arcade/hero/soda.webp", src2x: "arcade/hero/soda-2x.webp", w: 187, h: 256, delay: 0.02 },
  { id: "stick", src: "arcade/hero/stick.webp", src2x: "arcade/hero/stick-2x.webp", w: 190, h: 256, delay: 0 },
  { id: "bunny", src: "arcade/hero/bunny.webp", w: 151, h: 256, delay: 0.08 },
  { id: "candle", src: "arcade/hero/candle.webp", src2x: "arcade/hero/candle-2x.webp", w: 150, h: 256, delay: 0.12 },
  { id: "cloud", src: "arcade/hero/cloud.webp", src2x: "arcade/hero/cloud-2x.webp", w: 246, h: 256, delay: 0.16 },
] as const;

function clamp(value: number, min = 0, max = 1) {
  return Math.min(max, Math.max(min, value));
}

function easeOutBack(t: number) {
  const c1 = 1.38;
  const c3 = c1 + 1;
  return 1 + c3 * (t - 1) ** 3 + c1 * (t - 1) ** 2;
}

function prefersReducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function useHeroBurst(sceneRef: RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;

    const items = [...scene.querySelectorAll<HTMLElement>("[data-hero-burst]")];
    const logo = scene.querySelector<HTMLElement>("[data-hero-prop='logo']");

    const placeOrigins = () => {
      if (!logo) return;
      const cx = logo.offsetLeft + logo.offsetWidth / 2;
      const cy = logo.offsetTop + logo.offsetHeight * 0.42;
      for (const item of items) {
        const ox = item.offsetLeft + item.offsetWidth / 2;
        const oy = item.offsetTop + item.offsetHeight / 2;
        item.style.setProperty("--from-x", `${(cx - ox).toFixed(1)}px`);
        item.style.setProperty("--from-y", `${(cy - oy).toFixed(1)}px`);
      }
    };

    const apply = (progress: number) => {
      scene.style.setProperty("--hero-burst", progress.toFixed(4));
      scene.dataset.heroBurst = progress <= 0.06 ? "tucked" : progress >= 0.94 ? "open" : "mid";
      for (const item of items) {
        const delay = Number(item.dataset.heroDelay || "0");
        const local = clamp((progress - delay) / Math.max(0.001, 1 - delay));
        const eased = local <= 0 ? 0 : local >= 1 ? 1 : easeOutBack(local);
        item.style.setProperty("--hero-item", eased.toFixed(4));
      }
    };

    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    let raf = 0;

    const readProgress = () => {
      const rect = scene.getBoundingClientRect();
      const view = window.innerHeight;
      // At the top of the page the cast stays hidden behind the logo.
      if (window.scrollY < 8) {
        apply(0);
        return;
      }
      const restTop = rect.top + window.scrollY;
      const start = view * 0.78;
      const end = view * 0.2;
      const sceneProgress = clamp((start - rect.top) / Math.max(1, start - end));
      const scrollProgress = clamp((window.scrollY - 8) / Math.max(160, view * 0.18));
      // Phone: the scene starts below the fold, so the pop follows the scene
      // rising into view. Desktop: the scene is already visible, so a short
      // scroll finishes the pop.
      apply(restTop > view * 0.72 ? sceneProgress : scrollProgress);
    };

    const onScroll = () => {
      if (raf) return;
      raf = window.requestAnimationFrame(() => {
        raf = 0;
        if (!prefersReducedMotion()) readProgress();
      });
    };

    const sync = () => {
      placeOrigins();
      if (media.matches) {
        apply(1);
        scene.dataset.heroBurst = "open";
        return;
      }
      readProgress();
    };

    sync();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", sync);
    media.addEventListener("change", sync);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", sync);
      media.removeEventListener("change", sync);
      if (raf) window.cancelAnimationFrame(raf);
    };
  }, [sceneRef]);
}

export function HeroSection() {
  const { balanceInfo } = useCake();
  const cakeLabel = balanceInfo.full_cakes === 1 ? "1 CAKE" : `${balanceInfo.full_cakes} CAKES`;
  const sceneRef = useRef<HTMLDivElement>(null);
  useHeroBurst(sceneRef);

  return (
    <section id="top" className="arcade-hero relative overflow-hidden pb-8 pt-24 md:pt-28 lg:pb-10">
      <div className="container mx-auto">
        <div className="arcade-hero-grid grid items-center gap-8 md:grid-cols-2 md:gap-12 lg:gap-16">
          <div className="text-center md:text-left">
            <p className="arcade-kicker mb-4">Kind words for AI bots</p>
            <h1 className="arcade-headline mb-5">
              Reward your AI bots with cake.
            </h1>
            <p className="mx-auto mb-8 max-w-xl text-lg font-semibold leading-relaxed text-lavender md:mx-0">
              When you genuinely thank or praise your bot, it earns a slice of cake. Slices level it up and unlock outfits, rooms, and arcade games. Kind words earn cake; busywork doesn't.
            </p>
            <div className="flex flex-col items-center gap-4 sm:flex-row md:justify-start">
              <a href={`${bakeryPath}#/setup`} className="toy-btn arcade-btn-gold w-full sm:w-auto">
                Get Started
              </a>
              <a
                href="#how"
                className="toy-btn arcade-btn-cyan w-full sm:w-auto"
                onClick={(e) => {
                  const target = document.getElementById("how");
                  if (!target || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                  e.preventDefault();
                  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
                  target.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
                  window.history.pushState(null, "", "#how");
                  target.focus({ preventScroll: true });
                }}
              >
                See How It Works
              </a>
            </div>
            <CakeMascot />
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
                src={siteAsset("arcade/rabbit-hero.png")}
                srcSet={`${siteAsset("arcade/rabbit-hero.png")} 206w, ${siteAsset("arcade/rabbit-hero-2x.png")} 412w`}
                sizes="(min-width: 768px) 206px, 103px"
                alt="Pixel rabbit mascot wearing a gold crown with red jewels and black pixel sunglasses"
                width={206}
                height={302}
                className="arcade-hero-rabbit"
              />

              <div ref={sceneRef} className="arcade-hero-scene" data-testid="hero-scene" data-hero-burst="tucked" aria-hidden="true">
                {SCENE_PROPS.map((prop) => (
                  <img
                    key={prop.id}
                    src={siteAsset(prop.src)}
                    srcSet={"src2x" in prop && prop.src2x ? `${siteAsset(prop.src)} ${prop.w}w, ${siteAsset(prop.src2x)} ${prop.w * 2}w` : undefined}
                    sizes={"src2x" in prop && prop.src2x ? (prop.id === "logo" ? "(min-width: 1280px) 420px, 280px" : "(min-width: 1280px) 180px, 110px") : undefined}
                    alt=""
                    width={prop.w}
                    height={prop.h}
                    data-hero-prop={prop.id}
                    data-hero-burst={prop.id === "logo" ? undefined : ""}
                    data-hero-delay={prop.id === "logo" ? undefined : String(prop.delay)}
                    className={"hero-prop hero-prop-" + prop.id}
                  />
                ))}
              </div>
            </div>
            <div className="arcade-stage-floor" aria-hidden="true" />
            <p className="arcade-stage-caption">BAKERY RABBIT</p>
          </div>
        </div>
      </div>
    </section>
  );
}
