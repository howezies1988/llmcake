export const WALK_STEP_PX = 2;
export const END_PAUSE_MIN_MS = 1500;
export const END_PAUSE_MAX_MS = 4000;
export const MID_IDLE_AFTER_MIN_MS = 3000;
export const MID_IDLE_AFTER_MAX_MS = 10000;
export const MID_IDLE_HOLD_MIN_MS = 1500;
export const MID_IDLE_HOLD_MAX_MS = 5000;
export const LOOK_AROUND_PCT = 45;
export const TURN_AFTER_IDLE_PCT = 35;
export const LOOK_AROUND_MS = 420;
export const IDLE_POSE_BEAT_MS = 360;

export type WalkLayout = {
  datums?: {
    floor_y?: number;
    floor_bottom_y?: number;
  };
  avatar?: {
    left?: number;
    bottom_y?: number;
  };
};

export type WalkFurniture = {
  id?: string;
  slots?: Record<string, {
    left: number;
    top: number;
    width: number;
    height: number;
    bottom_y?: number;
    anchor: string;
    z: number;
  }>;
};

export type WalkRange = {
  min: number;
  max: number;
  home: number;
  standY: number;
};

export type WalkPace = {
  stepPx: number;
  stepMs: number;
  startDir: number;
  startDelayMs: number;
};

export type WalkState = {
  pace: WalkPace;
  rng: number;
  x: number;
  min: number;
  max: number;
  home: number;
  dir: number;
  face: number;
  idleFace: number;
  nextAt: number;
  pauseUntil: number;
  pauseStartedAt: number;
  pauseKind: string;
  pendingTurn: boolean;
  turnAfterIdle: boolean;
  lookAround: boolean;
  lookAt: number;
  lookUntil: number;
  walking: boolean;
  walkedMs: number;
  nextIdleAfterMs: number;
  stride: number;
  pose: string;
  lastNow: number;
};

export function hashSeed(text: string) {
  const s = String(text || "baker");
  let h = 2166136261;
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function walkPace(seed: string): WalkPace {
  const h = hashSeed(seed);
  return {
    stepPx: WALK_STEP_PX,
    stepMs: 96 + (h % 7) * 12,
    startDir: (h & 1) === 0 ? 1 : -1,
    startDelayMs: (h >>> 8) % 480,
  };
}

function nextRng(rng: number) {
  let t = (rng + 0x6d2b79f5) >>> 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return { rng: t >>> 0, unit: ((t ^ (t >>> 14)) >>> 0) / 4294967296 };
}

function randMs(rng: number, min: number, max: number) {
  const next = nextRng(rng);
  const span = Math.max(0, max - min);
  return { rng: next.rng, value: min + Math.min(span, Math.floor(next.unit * (span + 1))) };
}

function chance(rng: number, pct: number) {
  const next = nextRng(rng);
  return { rng: next.rng, hit: next.unit * 100 < pct };
}

function idlePose(state: WalkState, now: number) {
  if (state.lookUntil && now < state.lookUntil) return "glance";
  const started = state.pauseStartedAt || 0;
  const beat = Math.floor(Math.max(0, now - started) / IDLE_POSE_BEAT_MS) % 3;
  if (beat === 1) return "breathe";
  if (beat === 2) return "glance";
  return "idle";
}

function pauseFace(state: WalkState, now: number) {
  const rest = state.idleFace < 0 ? -1 : 1;
  if (state.lookUntil && now < state.lookUntil && now >= (state.lookAt || 0)) return -rest;
  return rest;
}

function finite(n: number) {
  return Number.isFinite(n);
}

function slotBox(piece: WalkFurniture | undefined, room: string) {
  const slot = piece && piece.slots && room ? piece.slots[room] : null;
  if (!slot) return null;
  const width = Number(slot.width);
  const height = Number(slot.height);
  const left = Number(slot.left);
  if (!(width > 0) || !(height > 0) || !finite(left)) return null;
  const bottomY = Number(slot.bottom_y);
  const top = slot.anchor === "bottom" && finite(bottomY) ? bottomY - height : Number(slot.top);
  if (!finite(top)) return null;
  const z = Number(slot.z);
  return {
    left,
    right: left + width,
    top,
    bottom: top + height,
    z: finite(z) ? z : 0,
  };
}

function mergeRanges(ranges: number[][]) {
  const rows = ranges.slice().sort((a, b) => a[0] - b[0]);
  const out: number[][] = [];
  for (const row of rows) {
    const last = out[out.length - 1];
    if (!last || row[0] > last[1]) out.push([row[0], row[1]]);
    else last[1] = Math.max(last[1], row[1]);
  }
  return out;
}

export function walkableRange(
  layout: WalkLayout | undefined,
  furniture: WalkFurniture[] | undefined,
  room: string,
  avatarHalfPct = 8,
): WalkRange {
  const home = Number(layout?.avatar?.left);
  const homeLeft = finite(home) ? home : (room === "kitchen" ? 70 : 50);
  const stand = Number(layout?.avatar?.bottom_y);
  const standY = finite(stand) ? stand : 84;
  const floorY = Number(layout?.datums?.floor_y);
  const floorBottom = Number(layout?.datums?.floor_bottom_y);
  const floorTop = finite(floorY) ? floorY * 100 : 40;
  const floorEnd = finite(floorBottom) ? floorBottom * 100 : 100;
  const half = Math.max(4, Number(avatarHalfPct) || 8);
  const plateMin = half + 1.5;
  const plateMax = 100 - half - 1.5;
  const bandTop = Math.max(floorTop, standY - 12);
  const bandBottom = Math.min(floorEnd, standY + 3);

  const blockers: number[][] = [];
  for (const piece of furniture || []) {
    const box = slotBox(piece, room);
    if (!box || box.z < 0) continue;
    const arcade = String(piece.id || "").startsWith("arcade-machine");
    // Arcade cabinets sit on the back wall, above the stand line, but the
    // character still walks through their footprint. Block that x span.
    if (!arcade && (box.bottom < bandTop || box.top > bandBottom)) continue;
    const gap = arcade ? 2 : 0;
    blockers.push([box.left - half - gap, box.right + half + gap]);
  }

  const merged = mergeRanges(blockers);
  const open: { min: number; max: number }[] = [];
  let cursor = plateMin;
  for (const [a, b] of merged) {
    const left = Math.max(plateMin, a);
    const right = Math.min(plateMax, b);
    if (right <= cursor) continue;
    if (left > cursor) open.push({ min: cursor, max: Math.min(plateMax, left) });
    cursor = Math.max(cursor, right);
  }
  if (cursor < plateMax) open.push({ min: cursor, max: plateMax });

  const usable = open.filter((seg) => seg.max - seg.min >= 6);
  let chosen = usable.find((seg) => homeLeft >= seg.min && homeLeft <= seg.max);
  if (!chosen) {
    chosen = usable.slice().sort((a, b) => (b.max - b.min) - (a.max - a.min))[0];
  }
  if (!chosen) {
    return { min: homeLeft, max: homeLeft, home: homeLeft, standY };
  }
  const min = Math.max(chosen.min, plateMin);
  const max = Math.min(chosen.max, plateMax);
  return {
    min,
    max,
    home: Math.min(max, Math.max(min, homeLeft)),
    standY,
  };
}

export function snapPx(value: number, step = WALK_STEP_PX) {
  const n = Number(value) || 0;
  const s = step > 0 ? step : 1;
  return Math.round(n / s) * s;
}

export function pctToPx(pct: number, stageW: number) {
  return (Number(pct) / 100) * stageW;
}

export function createWalkState({
  seed,
  range,
  stageW,
  now = 0,
}: {
  seed: string;
  range: WalkRange;
  stageW: number;
  now?: number;
}): WalkState {
  const pace = walkPace(seed);
  const width = Math.max(1, Number(stageW) || 512);
  const homePx = snapPx(pctToPx(range.home, width));
  const minPx = snapPx(pctToPx(range.min, width));
  const maxPx = snapPx(pctToPx(range.max, width));
  const idleAfter = randMs(hashSeed(seed) ^ 0x9e3779b9, MID_IDLE_AFTER_MIN_MS, MID_IDLE_AFTER_MAX_MS);
  const face = pace.startDir < 0 ? -1 : 1;
  return {
    pace,
    rng: idleAfter.rng,
    x: homePx,
    min: Math.min(minPx, maxPx),
    max: Math.max(minPx, maxPx),
    home: homePx,
    dir: pace.startDir,
    face,
    idleFace: face,
    nextAt: now + pace.startDelayMs,
    pauseUntil: now + pace.startDelayMs,
    pauseStartedAt: now,
    pauseKind: pace.startDelayMs > 0 ? "start" : "",
    pendingTurn: false,
    turnAfterIdle: false,
    lookAround: false,
    lookAt: 0,
    lookUntil: 0,
    walking: false,
    walkedMs: 0,
    nextIdleAfterMs: idleAfter.value,
    stride: 0,
    pose: "idle",
    lastNow: now,
  };
}

function beginPause(state: WalkState, now: number, kind: string, holdMs: number, rng: number): WalkState {
  const face = state.face < 0 ? -1 : 1;
  let nextRngState = rng;
  let lookAround = false;
  let turnAfterIdle = false;
  let lookAt = 0;
  let lookUntil = 0;
  if (kind === "idle") {
    const look = chance(nextRngState, LOOK_AROUND_PCT);
    nextRngState = look.rng;
    lookAround = look.hit;
    const turn = chance(nextRngState, TURN_AFTER_IDLE_PCT);
    nextRngState = turn.rng;
    turnAfterIdle = turn.hit;
    if (lookAround) {
      lookAt = now + Math.max(LOOK_AROUND_MS, Math.floor(holdMs * 0.28));
      lookUntil = Math.min(now + holdMs - 80, lookAt + LOOK_AROUND_MS);
      if (lookUntil <= lookAt) {
        lookAround = false;
        lookAt = 0;
        lookUntil = 0;
      }
    }
  }
  return {
    ...state,
    rng: nextRngState,
    walking: false,
    pendingTurn: kind === "end",
    turnAfterIdle,
    lookAround,
    lookAt,
    lookUntil,
    idleFace: face,
    pauseKind: kind,
    pauseStartedAt: now,
    pauseUntil: now + holdMs,
    pose: kind === "end" ? "anticipate" : "idle",
    nextAt: now + state.pace.stepMs,
    lastNow: now,
  };
}

function resumeFromPause(state: WalkState, now: number): WalkState {
  let dir = state.dir;
  let rng = state.rng;
  let nextIdleAfterMs = state.nextIdleAfterMs;
  let walkedMs = state.walkedMs;
  if (state.pendingTurn || state.turnAfterIdle) dir = -dir;
  if (state.pauseKind === "idle" || state.pauseKind === "end") {
    const idleAfter = randMs(rng, MID_IDLE_AFTER_MIN_MS, MID_IDLE_AFTER_MAX_MS);
    rng = idleAfter.rng;
    nextIdleAfterMs = idleAfter.value;
    walkedMs = 0;
  }
  const face = dir < 0 ? -1 : 1;
  return {
    ...state,
    rng,
    dir,
    face,
    idleFace: face,
    pendingTurn: false,
    turnAfterIdle: false,
    lookAround: false,
    lookAt: 0,
    lookUntil: 0,
    pauseKind: "",
    walking: true,
    walkedMs,
    nextIdleAfterMs,
    stride: 0,
    pose: "walk",
    nextAt: now + state.pace.stepMs,
    lastNow: now,
  };
}

export function advanceWalk(state: WalkState, now: number, paused: boolean): WalkState {
  if (paused || state.max - state.min < state.pace.stepPx) {
    const dt = Number.isFinite(state.lastNow) ? Math.max(0, now - state.lastNow) : 0;
    return {
      ...state,
      walking: false,
      pose: "idle",
      pauseUntil: state.pauseUntil + dt,
      nextAt: state.nextAt + dt,
      pauseStartedAt: (state.pauseStartedAt || 0) + dt,
      lookAt: state.lookAt ? state.lookAt + dt : 0,
      lookUntil: state.lookUntil ? state.lookUntil + dt : 0,
      lastNow: now,
    };
  }
  if (now < state.pauseUntil) {
    return {
      ...state,
      walking: false,
      face: pauseFace(state, now),
      pose: state.pauseKind === "start" ? "idle" : idlePose(state, now),
      lastNow: now,
    };
  }
  if (state.pendingTurn || state.pauseKind === "idle" || state.pauseKind === "start") {
    return resumeFromPause(state, now);
  }
  if (now < state.nextAt) return { ...state, lastNow: now };
  let x = state.x + state.dir * state.pace.stepPx;
  const stride = ((state.stride || 0) + 1) % 4;
  if (x <= state.min || x >= state.max) {
    x = Math.min(state.max, Math.max(state.min, x));
    const hold = randMs(state.rng, END_PAUSE_MIN_MS, END_PAUSE_MAX_MS);
    return beginPause({ ...state, x, stride }, now, "end", hold.value, hold.rng);
  }
  const walkedMs = (state.walkedMs || 0) + state.pace.stepMs;
  if (walkedMs >= (state.nextIdleAfterMs || MID_IDLE_AFTER_MIN_MS)) {
    const hold = randMs(state.rng, MID_IDLE_HOLD_MIN_MS, MID_IDLE_HOLD_MAX_MS);
    return beginPause({ ...state, x, stride, walkedMs }, now, "idle", hold.value, hold.rng);
  }
  return {
    ...state,
    x,
    walking: true,
    stride,
    pose: "walk",
    walkedMs,
    nextAt: now + state.pace.stepMs,
    lastNow: now,
  };
}

export function walkShiftPx(state: WalkState | null) {
  if (!state) return 0;
  return state.x - state.home;
}

export function walkFace(state: WalkState | null) {
  return state && state.face < 0 ? -1 : 1;
}
