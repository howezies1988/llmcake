import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import type { AvatarAnimations, AvatarClip } from "@/adapters/api";
import { boundsOK, groundShiftPct, measureAvatarFit, measureSpriteFits, pngOverlayStyle, portraitSrc, spriteFrameIndex, spriteSrc, type AnchorNudge, type AvatarFit, type GearOverlayItem, type SilhouetteBounds } from "@/assets/gear/catalog";
import { GearLayers } from "@/components/GearLayers";

type SpriteClip = "idle" | "celebrate" | "floss" | "shuffle" | "victory";
type MoveClip = "hop" | "bounce" | "sway" | "nod" | "dance" | "wiggle" | "squash" | "floss" | "shuffle" | "victory";
type ClipName = SpriteClip | MoveClip;

const MOVES: Record<MoveClip, number> = {
  hop: 800,
  bounce: 1000,
  sway: 1100,
  nod: 900,
  dance: 1200,
  wiggle: 800,
  squash: 700,
  floss: 1280,
  shuffle: 960,
  victory: 1100,
};
const HOVER_ORDER: ClipName[] = ["floss", "hop", "shuffle", "celebrate", "victory", "sway", "dance", "nod", "bounce", "wiggle", "squash", "idle"];
const SHADOW_CLIPS: Partial<Record<ClipName, boolean>> = { hop: true, bounce: true, dance: true, victory: true };
const IDLE_REST_MS = 4000;

function hasSprite(animations: AvatarAnimations | undefined, clip: string) {
  const row = animations?.[clip as keyof AvatarAnimations];
  return Boolean(row && row.frames && row.duration_ms);
}

function isCssMove(animations: AvatarAnimations | undefined, clip: ClipName): clip is MoveClip {
  return clip in MOVES && !hasSprite(animations, clip);
}

function clipSpec(animations: AvatarAnimations | undefined, clip: ClipName): AvatarClip | null {
  const sprite = hasSprite(animations, clip) ? clip : "idle";
  const row = animations?.[sprite as keyof AvatarAnimations];
  if (!row || !row.frames || !row.duration_ms) return null;
  return row;
}

function clipDuration(animations: AvatarAnimations | undefined, clip: ClipName) {
  if (hasSprite(animations, clip)) return animations?.[clip as keyof AvatarAnimations]?.duration_ms || 900;
  return MOVES[clip as MoveClip] || clipSpec(animations, clip)?.duration_ms || 900;
}

function reducedMotion() {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function AgentAvatar({
  character,
  animations,
  celebrateToken,
  cacheKey,
  className = "agent-avatar-sprite mx-auto h-44 w-40",
  equippedIds = [],
  treatIds = [],
  anchorOffsets = null,
  bounds = null,
  boundsSource = "",
  gearItems = [],
  setAura = "",
  setFx = "",
  setShape = "",
  roomVibe = false,
}: {
  character: string;
  animations?: AvatarAnimations;
  celebrateToken: number;
  cacheKey: number;
  className?: string;
  equippedIds?: string[];
  treatIds?: string[];
  anchorOffsets?: Record<string, AnchorNudge> | null;
  bounds?: SilhouetteBounds | null;
  boundsSource?: string;
  gearItems?: GearOverlayItem[];
  setAura?: string;
  setFx?: string;
  setShape?: string;
  roomVibe?: boolean;
}) {
  const [clip, setClip] = useState<ClipName>("idle");
  const [playKey, setPlayKey] = useState(0);
  const [idleRest, setIdleRest] = useState(true);
  const [fit, setFit] = useState<AvatarFit | null>(null);
  const [baseline, setBaseline] = useState<AvatarFit | null>(null);
  const [failedGear, setFailedGear] = useState<Record<string, boolean>>({});
  const pngGear = gearItems.filter((row) => row && row.url && (row.anchor || row.slot) && !failedGear[row.url]);
  const pngSkipIds = pngGear.map((row) => row.sku).filter((sku): sku is string => Boolean(sku));
  const playRef = useRef(playKey);
  playRef.current = playKey;
  const clipRef = useRef(clip);
  clipRef.current = clip;
  const hovering = useRef(false);
  const hoverTimer = useRef<number | null>(null);
  const moveTimer = useRef<number | null>(null);
  const idleRestTimer = useRef<number | null>(null);
  const idleRestRef = useRef(true);
  idleRestRef.current = idleRest;
  const hoverIndex = useRef(0);
  const frameFits = useRef<(AvatarFit | null)[] | null>(null);
  const fitRaf = useRef<number | null>(null);
  const fitStarted = useRef(0);
  const spec = clipSpec(animations, clip);
  const spriteClip: SpriteClip = hasSprite(animations, clip) ? (clip as SpriteClip) : "idle";
  const planted = clip === "idle" ? (fit || baseline || bounds) : (baseline || bounds);
  const sil = boundsOK(planted) ? Number(planted.height_ratio) : 0.7;
  const groundStyle = { "--ground-shift": `${groundShiftPct(planted)}%`, "--sil-h": String(sil > 0.2 ? sil : 0.7) } as CSSProperties;
  const idleHolding = clip === "idle" && idleRest && !hovering.current;

  function stopHover() {
    if (hoverTimer.current !== null) {
      window.clearTimeout(hoverTimer.current);
      hoverTimer.current = null;
    }
  }

  function stopMove() {
    if (moveTimer.current !== null) {
      window.clearTimeout(moveTimer.current);
      moveTimer.current = null;
    }
  }

  function stopIdleRest() {
    if (idleRestTimer.current !== null) {
      window.clearTimeout(idleRestTimer.current);
      idleRestTimer.current = null;
    }
  }

  function enterIdleRest() {
    stopIdleRest();
    idleRestRef.current = true;
    setIdleRest(true);
    setClip("idle");
    setPlayKey((n) => n + 1);
    if (reducedMotion() || hovering.current) return;
    idleRestTimer.current = window.setTimeout(() => {
      idleRestTimer.current = null;
      if (hovering.current || clipRef.current !== "idle" || !idleRestRef.current) return;
      idleRestRef.current = false;
      setIdleRest(false);
      setPlayKey((n) => n + 1);
    }, IDLE_REST_MS);
  }

  function play(name: ClipName) {
    if (hasSprite(animations, name)) {
      if (reducedMotion() && name !== "idle") return;
    } else if (name in MOVES) {
      if (reducedMotion() || !hasSprite(animations, "idle")) return;
    } else {
      return;
    }
    stopMove();
    stopIdleRest();
    if (name === "idle" && !hovering.current) {
      enterIdleRest();
      return;
    }
    idleRestRef.current = false;
    setIdleRest(false);
    setClip(name);
    setPlayKey((n) => n + 1);
    if (hovering.current) return;
    moveTimer.current = window.setTimeout(() => {
      moveTimer.current = null;
      if (hovering.current) return;
      enterIdleRest();
    }, clipDuration(animations, name));
  }

  function playCelebrate() {
    if (hasSprite(animations, "victory") || "victory" in MOVES) {
      play("victory");
      return;
    }
    play("celebrate");
  }

  function nextHoverClip() {
    const next = HOVER_ORDER[hoverIndex.current];
    hoverIndex.current = (hoverIndex.current + 1) % HOVER_ORDER.length;
    play(next);
    return next;
  }

  useEffect(() => {
    enterIdleRest();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [character]);

  useEffect(() => {
    let alive = true;
    void measureAvatarFit(portraitSrc(character, cacheKey)).then((next) => {
      if (!alive) return;
      if (next) {
        const fallback = { ...next, bounds_source: "runtime-frame0" };
        setBaseline(fallback);
        setFit((cur) => (cur && cur.head ? cur : fallback));
        return;
      }
      if (boundsOK(bounds)) {
        const fallback = { ...bounds, bounds_source: boundsSource || "idle-median" };
        setBaseline(fallback);
        setFit((cur) => cur || fallback);
      }
    });
    return () => {
      alive = false;
    };
  }, [character, cacheKey, bounds, boundsSource]);

  useEffect(() => {
    let alive = true;
    const frames = spec?.frames || 0;
    const src = spriteSrc(character, spriteClip, cacheKey);
    if (!src || !frames) {
      frameFits.current = null;
      return;
    }
    void measureSpriteFits(src, frames).then((next) => {
      if (!alive || !next || !next.length) return;
      frameFits.current = next;
      fitStarted.current = performance.now();
      if (next[0]) {
        setBaseline({ ...next[0], bounds_source: "runtime-frame0" });
        setFit(next[0]);
      }
    });
    return () => {
      alive = false;
    };
  }, [character, cacheKey, spriteClip, spec?.frames]);

  useEffect(() => {
    fitStarted.current = performance.now();
    if (reducedMotion()) {
      const still = frameFits.current && frameFits.current[0];
      if (still) setFit(still);
      else if (baseline) setFit(baseline);
      return;
    }
    const tick = (now: number) => {
      fitRaf.current = null;
      const fits = frameFits.current;
      if (fits && fits.length) {
        if (reducedMotion()) {
          setFit((cur) => fits[0] || baseline || cur);
          return;
        }
        const frames = spec?.frames || fits.length;
        const duration = spec?.duration_ms || 900;
        const holding = clip === "idle" && idleRestRef.current && !hovering.current;
        if (holding) {
          const still = fits[0] || baseline;
          if (still) setFit((cur) => (cur === still ? cur : still));
          return;
        }
        const loop = Boolean(spec && ((hovering.current && hasSprite(animations, clip)) || (clip !== "idle" && spec.loop)));
        const i = spriteFrameIndex(now - fitStarted.current, duration, frames, loop);
        const next = fits[i] || fits[0];
        if (next) setFit((cur) => (cur === next ? cur : next));
      }
      if (!reducedMotion() && !(clip === "idle" && idleRestRef.current && !hovering.current)) {
        fitRaf.current = window.requestAnimationFrame(tick);
      }
    };
    if (reducedMotion() || (clip === "idle" && idleRest && !hovering.current)) {
      const still = frameFits.current && frameFits.current[0];
      if (still) setFit(still);
      else if (baseline) setFit(baseline);
    } else if (!reducedMotion()) {
      fitRaf.current = window.requestAnimationFrame(tick);
    }
    return () => {
      if (fitRaf.current !== null) {
        window.cancelAnimationFrame(fitRaf.current);
        fitRaf.current = null;
      }
    };
  }, [playKey, clip, spec, animations, baseline, idleRest]);

  useEffect(() => {
    if (!celebrateToken) return;
    playCelebrate();
    // playCelebrate closes over the current animations map.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [celebrateToken, animations]);

  useEffect(() => () => {
    stopHover();
    stopMove();
    stopIdleRest();
  }, []);

  const stripStyle = useMemo<CSSProperties>(() => {
    if (!spec || !character) return {};
    const frames = spec.frames;
    const src = `url(/v1/avatar/sprites/${character}/${spriteClip}.png?v=${cacheKey})`;
    if (idleHolding || reducedMotion() || frames < 2) {
      return {
        width: `${frames * 100}%`,
        backgroundImage: src,
        animation: "none",
        ["--sprite-frames" as string]: String(frames),
      };
    }
    const loop = hovering.current && hasSprite(animations, clip)
      ? "infinite"
      : (clip !== "idle" && spec.loop ? "infinite" : "1");
    return {
      width: `${frames * 100}%`,
      backgroundImage: src,
      animation: `agent-avatar-play ${spec.duration_ms}ms steps(${frames}, jump-none) ${loop} both`,
      ["--sprite-frames" as string]: String(frames),
    };
  }, [spec, character, spriteClip, cacheKey, animations, clip, idleHolding]);

  if (!spec) {
    return (
      <div
        className={className}
        data-clip="idle"
        data-testid="agent-avatar"
      >
        <div className="agent-avatar-motion">
          <GearLayers clip="idle" equippedIds={equippedIds} fit={fit} baseline={baseline} offsets={anchorOffsets} skipIds={pngSkipIds} treatIds={treatIds} setAura={setAura} setFx={setFx} setShape={setShape} roomVibe={roomVibe} />
          {pngGear.map((row) => (
            <img
              key={row.url}
              alt=""
              className={`agent-avatar-gear agent-avatar-gear-${row.anchor || row.slot}${row.sku === "cape" ? " agent-avatar-gear-behind" : ""}`}
              src={row.url}
              style={pngOverlayStyle(row, anchorOffsets, fit, baseline)}
              onError={() => setFailedGear((cur) => ({ ...cur, [row.url as string]: true }))}
            />
          ))}
          <img
            alt="Agent avatar"
            className="agent-avatar-fallback [image-rendering:pixelated]"
            src={`/v1/avatar.png?v=${cacheKey}`}
          />
        </div>
      </div>
    );
  }

  return (
    <div
      aria-label="Agent avatar"
      className={className}
      data-clip={clip}
      data-idle-rest={idleHolding ? "1" : "0"}
      data-testid="agent-avatar"
      role="img"
      style={groundStyle}
      onClick={() => {
        nextHoverClip();
      }}
    >
      <div className={`agent-avatar-shadow${SHADOW_CLIPS[clip] ? " pulse" : ""}`} />
      <div
        key={isCssMove(animations, clip) ? `${character}-${clip}-${playKey}` : `${character}-${clip}`}
        className={`agent-avatar-motion${isCssMove(animations, clip) ? ` agent-avatar-move-${clip}` : ""}`}
      >
        <div className="agent-avatar-ground">
        <GearLayers clip={clip} equippedIds={equippedIds} fit={fit} baseline={baseline} offsets={anchorOffsets} skipIds={pngSkipIds} treatIds={treatIds} setAura={setAura} setFx={setFx} setShape={setShape} roomVibe={roomVibe} />
        {pngGear.map((row) => (
          <img
            key={row.url}
            alt=""
            className={`agent-avatar-gear agent-avatar-gear-${row.anchor || row.slot}${row.sku === "cape" ? " agent-avatar-gear-behind" : ""}`}
            src={row.url}
            style={pngOverlayStyle(row, anchorOffsets, fit, baseline)}
            onError={() => setFailedGear((cur) => ({ ...cur, [row.url as string]: true }))}
          />
        ))}
        <div className="agent-avatar-viewport">
          <div
            className="agent-avatar-strip"
            data-play={playKey}
            style={stripStyle}
            onAnimationEnd={(event) => {
              if (isCssMove(animations, clip)) return;
              if (event.currentTarget.dataset.play !== String(playRef.current)) return;
              if (hovering.current) return;
              if (clip === "idle") {
                if (idleRestRef.current) return;
                enterIdleRest();
                return;
              }
              if (spec.loop) return;
              enterIdleRest();
            }}
          />
        </div>
        </div>
      </div>
    </div>
  );
}
