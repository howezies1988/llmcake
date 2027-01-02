import { useEffect, useRef, type RefObject } from "react";
import { CakeMascot } from "@/components/CakeMascot";
import { useCake } from "@/context/CakeContext";
import { bakeryPath, siteAsset } from "@/lib/utils";

const SCENE_PROPS = [
  { id: "logo", src: "arcade/hero/logo.webp", src2x: "arcade/hero/logo-2x.webp", w: 320, h: 251, delay: 0, parallax: 0 },
  { id: "soda", src: "arcade/hero/soda.webp", src2x: "arcade/hero/soda-2x.webp", w: 187, h: 256, delay: 0.02, parallax: -7 },
  { id: "crayon", src: "arcade/hero/crayon.webp", src2x: "arcade/hero/crayon-2x.webp", w: 158, h: 256, delay: 0.1, parallax: 6 },
  { id: "stick", src: "arcade/hero/stick.webp", src2x: "arcade/hero/stick-2x.webp", w: 190, h: 256, delay: 0, parallax: -9 },
  { id: "bunny", src: "arcade/hero/bunny.webp", w: 151, h: 256, delay: 0.06, parallax: -5 },
  { id: "candle", src: "arcade/hero/candle.webp", src2x: "arcade/hero/candle-2x.webp", w: 150, h: 256, delay: 0.12, parallax: 5 },
  { id: "cloud", src: "arcade/hero/cloud.webp", src2x: "arcade/hero/cloud-2x.webp", w: 246, h: 256, delay: 0.16, parallax: 8 },
  { id: "slice", src: "arcade/hero/slice.webp", w: 204, h: 241, delay: 0.04, parallax: -4 },
  { id: "cupcake", src: "arcade/hero/cupcake.webp", w: 189, h: 256, delay: 0.14, parallax: 4 },
] as const;

const CUBES = [
  { id: "a", delay: 0.08, parallax: -6 },
  { id: "b", delay: 0.12, parallax: 5 },
  { id: "c", delay: 0.18, parallax: 7 },
  { id: "d", delay: 0.05, parallax: -8 },
] as const;

function clamp(value: number, min = 0, max = 1) {
  return Math.min(max, Math.max(min, value));
}

function easeOutBack(t: number) {
  const c1 = 1.42;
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

    const placeOrigins = () => {
      const cx = scene.clientWidth * 0.5;
      const cy = scene.clientHeight * 0.48;
      for (const item of items) {
        const ox = item.offsetLeft + item.offsetWidth / 2;
        const oy = item.offsetTop + item.offsetHeight / 2;
        item.style.setProperty("--from-x", `${(cx - ox).toFixed(1)}px`);
        item.style.setProperty("--from-y", `${(cy - oy).toFixed(1)}px`);
      }
    };

    const apply = (progress: number, parallax: number) => {
      scene.style.setProperty("--hero-burst", progress.toFixed(4));
      scene.dataset.heroBurst = progress <= 0.08 ? "tucked" : progress >= 0.92 ? "open" : "mid";
      for (const item of items) {
        const delay = Number(item.dataset.heroDelay || "0");
        const local = clamp((progress - delay) / Math.max(0.001, 1 - delay));
        const eased = local <= 0 ? 0 : local >= 1 ? 1 : easeOutBack(local);
        const depth = Number(item.dataset.heroParallax || "0");
        item.style.setProperty("--hero-item", eased.toFixed(4));
        item.style.setProperty("--hero-parallax", `${(parallax * depth).toFixed(2)}px`);
      }
    };

    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    let raf = 0;

    const readProgress = () => {
      const rect = scene.getBoundingClientRect();
      const view = window.innerHeight;
      const start = view * 1.02;
      const end = view * 0.22;
      const sceneProgress = clamp((start - rect.top) / Math.max(1, start - end));
      const scrollProgress = clamp(window.scrollY / Math.max(140, view * 0.24));
      // Desktop already shows the scene at the top of the page, so a short
      // scroll still has to happen before the cast finishes jumping out.
      const progress = rect.top < view * 0.72 && window.scrollY < view * 0.24
        ? Math.min(sceneProgress, Math.max(scrollProgress, 0.03))
        : sceneProgress;
      apply(progress, clamp(window.scrollY / Math.max(180, view * 0.5)));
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
        apply(1, 0);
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
                <span className="hero-burst" />
                {SCENE_PROPS.map((prop) => (
                  <img
                    key={prop.id}
                    src={siteAsset(prop.src)}
                    srcSet={"src2x" in prop && prop.src2x ? `${siteAsset(prop.src)} ${prop.w}w, ${siteAsset(prop.src2x)} ${prop.w * 2}w` : undefined}
                    sizes={"src2x" in prop && prop.src2x ? (prop.id === "logo" ? "(min-width: 1280px) 220px, 140px" : "(min-width: 1280px) 96px, 56px") : undefined}
                    alt=""
                    width={prop.w}
                    height={prop.h}
                    data-hero-prop={prop.id}
                    data-hero-burst={prop.id === "logo" ? undefined : ""}
                    data-hero-delay={prop.id === "logo" ? undefined : String(prop.delay)}
                    data-hero-parallax={prop.id === "logo" ? undefined : String(prop.parallax)}
                    className={"hero-prop hero-prop-" + prop.id}
                  />
                ))}
                {CUBES.map((cube) => (
                  <span
                    key={cube.id}
                    className={"hero-cube hero-cube-" + cube.id}
                    data-hero-burst=""
                    data-hero-delay={String(cube.delay)}
                    data-hero-parallax={String(cube.parallax)}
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
