import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import type { AvatarAnimations, AvatarClip } from "@/adapters/api";
import { boundsOK, groundShiftPct, handSideForSku, measureAvatarFit, measureSpriteFits, pngOverlayStyle, portraitSrc, spriteFrameIndex, spriteSrc, type AnchorNudge, type AvatarFit, type GearOverlayItem, type SilhouetteBounds } from "@/assets/gear/catalog";
import { GearLayers } from "@/components/GearLayers";
import { advanceWalk, createWalkState, walkFace, walkShiftPx, walkableRange, type WalkFurniture, type WalkLayout, type WalkState } from "@/domain/walk";
import { handSwing } from "@/domain/walkCycle";
import { isStaticLive as isStaticSite } from "@/lib/utils";
import { buildWalkSprites, drawWalkSprite, type WalkSpritePack } from "@/domain/walkSprite";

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
  if (row && row.frames && row.duration_ms) return row;
  // Static Pages ships portrait stills, not sprite strips.
  if (isStaticSite) return { frames: 1, frame_width: 256, frame_height: 256, duration_ms: 1, loop: false };
  return null;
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
  walkEnabled = false,
  walkRoom = "",
  walkLayout = null,
  walkFurniture = [],
  botId = "",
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
  walkEnabled?: boolean;
  walkRoom?: string;
  walkLayout?: WalkLayout | null;
  walkFurniture?: WalkFurniture[];
  botId?: string;
}) {
  const [clip, setClip] = useState<ClipName>("idle");
  const [playKey, setPlayKey] = useState(0);
  const [idleRest, setIdleRest] = useState(true);
  const [fit, setFit] = useState<AvatarFit | null>(null);
  const [baseline, setBaseline] = useState<AvatarFit | null>(null);
  const [failedGear, setFailedGear] = useState<Record<string, boolean>>({});
  const [walkShift, setWalkShift] = useState(0);
  const [walkFacing, setWalkFacing] = useState(1);
  const [walkMoving, setWalkMoving] = useState(false);
  const [walkPose, setWalkPose] = useState("idle");
  const [walkStride, setWalkStride] = useState(0);
  const [walkCycleOn, setWalkCycleOn] = useState(false);
  const walkCanvas = useRef<HTMLCanvasElement>(null);
  const walkPack = useRef<WalkSpritePack | null>(null);
  const rootEl = useRef<HTMLDivElement>(null);
  const walkState = useRef<WalkState | null>(null);
  const walkRaf = useRef<number | null>(null);
  const walkHeld = useRef(false);
  const walkHidden = useRef(false);
  const walkEnabledRef = useRef(walkEnabled);
  walkEnabledRef.current = walkEnabled;
  const walkRoomRef = useRef(walkRoom);
  walkRoomRef.current = walkRoom;
  const walkLayoutRef = useRef(walkLayout);
  walkLayoutRef.current = walkLayout;
  const walkFurnitureRef = useRef(walkFurniture);
  walkFurnitureRef.current = walkFurniture;
  const botIdRef = useRef(botId);
  botIdRef.current = botId;
  const characterRef = useRef(character);
  characterRef.current = character;
  const walkFurnitureKey = walkFurniture.map((row) => row.id || "").join(",");
  const walkLayoutKey = `${walkLayout?.avatar?.left ?? ""}:${walkLayout?.avatar?.bottom_y ?? ""}:${walkLayout?.datums?.floor_y ?? ""}`;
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
  const groundStyle = {
    "--ground-shift": `${groundShiftPct(planted)}%`,
    "--sil-h": String(sil > 0.2 ? sil : 0.7),
    "--walk-shift": `${walkShift}px`,
    "--walk-face": String(walkFacing),
    "--walk-hand-l-x": `${(walkCycleOn && walkPose === "walk" ? handSwing(walkStride, walkFacing).left.x : 0)}px`,
    "--walk-hand-l-y": `${(walkCycleOn && walkPose === "walk" ? handSwing(walkStride, walkFacing).left.y : 0)}px`,
    "--walk-hand-r-x": `${(walkCycleOn && walkPose === "walk" ? handSwing(walkStride, walkFacing).right.x : 0)}px`,
    "--walk-hand-r-y": `${(walkCycleOn && walkPose === "walk" ? handSwing(walkStride, walkFacing).right.y : 0)}px`,
  } as CSSProperties;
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

  useEffect(() => {
    const paused = () => reducedMotion()
      || walkHidden.current
      || walkHeld.current
      || hovering.current
      || clipRef.current !== "idle"
      || !walkEnabledRef.current;

    const measure = () => {
      const el = rootEl.current;
      const stage = el?.closest(".stage-world") || el?.closest(".stage-viewport");
      const stageW = stage instanceof HTMLElement && stage.clientWidth ? stage.clientWidth : 512;
      const avatarW = el?.offsetWidth || stageW * 0.16;
      return { stageW, halfPct: Math.max(4, (avatarW / 2 / stageW) * 100) };
    };

    const reset = () => {
      setWalkShift(0);
      setWalkFacing(1);
      setWalkMoving(false);
      if (!walkEnabledRef.current || !walkRoomRef.current || walkRoomRef.current === "none") {
        walkState.current = null;
        return;
      }
      const box = measure();
      const range = walkableRange(walkLayoutRef.current || undefined, walkFurnitureRef.current, walkRoomRef.current, box.halfPct);
      walkState.current = createWalkState({
        seed: `${botIdRef.current || "default"}:${characterRef.current || "avatar"}:${walkRoomRef.current}`,
        range,
        stageW: box.stageW,
        now: performance.now(),
      });
    };

    let lastShift = 0;
    let lastFace = 1;
    let lastMoving = false;
    let lastPose = "idle";
    let lastStride = 0;
    let lastCycle = false;
    const paint = () => {
      const shift = walkShiftPx(walkState.current);
      const face = walkFace(walkState.current);
      const moving = Boolean(walkState.current?.walking && !paused());
      const pose = walkState.current?.pose || "idle";
      const stride = walkState.current?.stride || 0;
      const cycle = Boolean(walkEnabledRef.current && !reducedMotion() && walkPack.current && clipRef.current === "idle" && pose !== "idle");
      if (shift !== lastShift) {
        lastShift = shift;
        setWalkShift(shift);
      }
      if (face !== lastFace) {
        lastFace = face;
        setWalkFacing(face);
      }
      if (moving !== lastMoving) {
        lastMoving = moving;
        setWalkMoving(moving);
      }
      if (pose !== lastPose) {
        lastPose = pose;
        setWalkPose(pose);
      }
      if (stride !== lastStride) {
        lastStride = stride;
        setWalkStride(stride);
      }
      if (cycle !== lastCycle) {
        lastCycle = cycle;
        setWalkCycleOn(cycle);
      }
      if (cycle) drawWalkSprite(walkCanvas.current, walkPack.current, pose, stride);
    };

    const tick = (now: number) => {
      walkRaf.current = null;
      if (!walkEnabledRef.current) {
        paint();
        return;
      }
      if (!walkState.current) reset();
      if (walkState.current) walkState.current = advanceWalk(walkState.current, now, paused());
      paint();
      walkRaf.current = window.requestAnimationFrame(tick);
    };

    const onDown = () => {
      walkHeld.current = true;
      setWalkMoving(false);
    };
    const onUp = () => {
      walkHeld.current = false;
    };
    const onVis = () => {
      walkHidden.current = document.hidden;
      if (document.hidden) setWalkMoving(false);
    };
    const onMotion = () => {
      if (!reducedMotion()) return;
      setWalkShift(0);
      setWalkFacing(1);
      setWalkMoving(false);
      if (walkState.current) walkState.current = { ...walkState.current, x: walkState.current.home, face: 1, walking: false };
    };

    reset();
    const stage = rootEl.current?.closest(".stage-viewport");
    stage?.addEventListener("pointerdown", onDown);
    stage?.addEventListener("pointerup", onUp);
    stage?.addEventListener("pointercancel", onUp);
    document.addEventListener("visibilitychange", onVis);
    onVis();
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    motion.addEventListener("change", onMotion);
    if (walkEnabled) walkRaf.current = window.requestAnimationFrame(tick);

    return () => {
      if (walkRaf.current !== null) window.cancelAnimationFrame(walkRaf.current);
      walkRaf.current = null;
      stage?.removeEventListener("pointerdown", onDown);
      stage?.removeEventListener("pointerup", onUp);
      stage?.removeEventListener("pointercancel", onUp);
      document.removeEventListener("visibilitychange", onVis);
      motion.removeEventListener("change", onMotion);
    };
  }, [walkEnabled, walkRoom, botId, character]);

  useEffect(() => {
    let alive = true;
    if (!walkEnabled || !character) {
      walkPack.current = null;
      setWalkCycleOn(false);
      return;
    }
    const src = isStaticSite
      ? portraitSrc(character, cacheKey)
      : `/v1/avatar/sprites/${character}/idle.png?v=${cacheKey}`;
    void buildWalkSprites(src).then((pack) => {
      if (!alive) return;
      walkPack.current = pack;
    });
    return () => {
      alive = false;
    };
  }, [walkEnabled, character, cacheKey]);

  useEffect(() => {
    if (!walkEnabled || !walkState.current) return;
    const el = rootEl.current;
    const stage = el?.closest(".stage-world") || el?.closest(".stage-viewport");
    const stageW = stage instanceof HTMLElement && stage.clientWidth ? stage.clientWidth : 512;
    const avatarW = el?.offsetWidth || stageW * 0.16;
    const halfPct = Math.max(4, (avatarW / 2 / stageW) * 100);
    const range = walkableRange(walkLayout || undefined, walkFurniture, walkRoom, halfPct);
    const next = createWalkState({
      seed: `${botId || "default"}:${character || "avatar"}:${walkRoom}`,
      range,
      stageW,
      now: performance.now(),
    });
    const x = Math.min(next.max, Math.max(next.min, walkState.current.x));
    walkState.current = { ...walkState.current, min: next.min, max: next.max, home: next.home, x };
    setWalkShift(walkShiftPx(walkState.current));
    // Furniture and layout objects are rebuilt by parents; key them so walking is not reset every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [walkEnabled, walkLayoutKey, walkFurnitureKey, walkRoom, botId, character]);

  const stripStyle = useMemo<CSSProperties>(() => {
    if (!spec || !character) return {};
    const frames = spec.frames;
    const sheet = isStaticSite ? portraitSrc(character, cacheKey) : spriteSrc(character, spriteClip, cacheKey);
    const src = `url(${sheet})`;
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
        ref={rootEl}
        className={`agent-avatar ${className}`}
        data-clip="idle"
        data-walk-face={walkFacing < 0 ? "left" : "right"}
        data-walking={walkMoving ? "1" : "0"}
        data-walk-cycle={walkCycleOn ? "1" : "0"}
        data-walk-pose={walkPose}
        data-walk-stride={String(walkStride)}
        data-testid="agent-avatar"
        style={groundStyle}
      >
        <div className="agent-avatar-motion">
      <div className="agent-avatar-ground">
          <GearLayers clip="idle" equippedIds={equippedIds} fit={fit} baseline={baseline} offsets={anchorOffsets} skipIds={pngSkipIds} treatIds={treatIds} setAura={setAura} setFx={setFx} setShape={setShape} roomVibe={roomVibe} face={walkFacing} />
          <div className="gear-layer gear-layer-hands">
            {pngGear.filter((row) => (row.anchor || row.slot) === "hand" || (row.anchor || row.slot) === "hand_left").map((row) => (
              <img
                key={row.url}
                alt=""
                className={`agent-avatar-gear agent-avatar-gear-${row.anchor || row.slot}`}
                data-hand={(row.anchor || row.slot) === "hand_left" || handSideForSku(row.sku || "") === "left" ? "left" : "right"}
                src={row.url}
                style={pngOverlayStyle(row, anchorOffsets, fit, baseline, walkFacing)}
                onError={() => setFailedGear((cur) => ({ ...cur, [row.url as string]: true }))}
              />
            ))}
          </div>
          {pngGear.filter((row) => (row.anchor || row.slot) !== "hand" && (row.anchor || row.slot) !== "hand_left").map((row) => (
            <img
              key={row.url}
              alt=""
              className={`agent-avatar-gear agent-avatar-gear-${row.anchor || row.slot}${row.sku === "cape" ? " agent-avatar-gear-behind" : ""}`}
              src={row.url}
              style={pngOverlayStyle(row, anchorOffsets, fit, baseline, walkFacing)}
              onError={() => setFailedGear((cur) => ({ ...cur, [row.url as string]: true }))}
            />
          ))}
          <img
            alt="Bot avatar"
            className="agent-avatar-fallback [image-rendering:pixelated]"
            src={portraitSrc(character, cacheKey)}
          />
        </div>
      </div>
      </div>
    );
  }

  return (
    <div
      ref={rootEl}
      aria-label="Bot avatar"
      className={`agent-avatar ${className}`}
      data-clip={clip}
      data-idle-rest={idleHolding ? "1" : "0"}
      data-walk-face={walkFacing < 0 ? "left" : "right"}
      data-walking={walkMoving ? "1" : "0"}
      data-walk-cycle={walkCycleOn ? "1" : "0"}
      data-walk-pose={walkPose}
      data-walk-stride={String(walkStride)}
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
        <GearLayers clip={clip} equippedIds={equippedIds} fit={fit} baseline={baseline} offsets={anchorOffsets} skipIds={pngSkipIds} treatIds={treatIds} setAura={setAura} setFx={setFx} setShape={setShape} roomVibe={roomVibe} face={walkFacing} />
        <div className="gear-layer gear-layer-hands">
          {pngGear.filter((row) => (row.anchor || row.slot) === "hand" || (row.anchor || row.slot) === "hand_left").map((row) => (
            <img
              key={row.url}
              alt=""
              className={`agent-avatar-gear agent-avatar-gear-${row.anchor || row.slot}`}
              data-hand={(row.anchor || row.slot) === "hand_left" || handSideForSku(row.sku || "") === "left" ? "left" : "right"}
              src={row.url}
              style={pngOverlayStyle(row, anchorOffsets, fit, baseline, walkFacing)}
              onError={() => setFailedGear((cur) => ({ ...cur, [row.url as string]: true }))}
            />
          ))}
        </div>
        {pngGear.filter((row) => (row.anchor || row.slot) !== "hand" && (row.anchor || row.slot) !== "hand_left").map((row) => (
          <img
            key={row.url}
            alt=""
            className={`agent-avatar-gear agent-avatar-gear-${row.anchor || row.slot}${row.sku === "cape" ? " agent-avatar-gear-behind" : ""}`}
            src={row.url}
            style={pngOverlayStyle(row, anchorOffsets, fit, baseline, walkFacing)}
            onError={() => setFailedGear((cur) => ({ ...cur, [row.url as string]: true }))}
          />
        ))}
        <canvas ref={walkCanvas} className="agent-avatar-walk" aria-hidden="true" />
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
