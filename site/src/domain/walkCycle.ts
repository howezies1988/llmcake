export const WALK_FRAME = 256;
export const WALK_STRIDE_FRAMES = 4;
const ALPHA = 24;

export type LimbMode = "limbs" | "partial" | "fallback";

export type WalkLimbAnalysis = {
  mode: LimbMode;
  hasLegs: boolean;
  hasArms: boolean;
  box: { minX: number; minY: number; maxX: number; maxY: number; w: number; h: number } | null;
  cx?: number;
  core?: { left: number; right: number };
  legTop?: number;
  shoulderY?: number;
  armBot?: number;
  parts: Uint8Array | null;
};

type RowInfo = { y: number; runs: [number, number][]; width: number };

function opaque(data: Uint8ClampedArray | Uint8Array, w: number, h: number, x: number, y: number) {
  if (x < 0 || y < 0 || x >= w || y >= h) return false;
  return data[(y * w + x) * 4 + 3] >= ALPHA;
}

function bboxOf(data: Uint8ClampedArray | Uint8Array, w: number, h: number) {
  let minX = w;
  let minY = h;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      if (!opaque(data, w, h, x, y)) continue;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  if (maxY < 0) return null;
  return { minX, minY, maxX, maxY, w: maxX - minX + 1, h: maxY - minY + 1 };
}

function rowInfo(data: Uint8ClampedArray | Uint8Array, w: number, h: number, box: { minX: number; maxX: number }): RowInfo[] {
  const rows: RowInfo[] = [];
  for (let y = 0; y < h; y += 1) {
    const runs: [number, number][] = [];
    let start = -1;
    for (let x = box.minX; x <= box.maxX + 1; x += 1) {
      const on = x <= box.maxX && opaque(data, w, h, x, y);
      if (on && start < 0) start = x;
      if (!on && start >= 0) {
        runs.push([start, x - 1]);
        start = -1;
      }
    }
    const width = runs.reduce((n, run) => n + (run[1] - run[0] + 1), 0);
    rows.push({ y, runs, width });
  }
  return rows;
}

function splitLegs(row: RowInfo, cx: number) {
  if (row.runs.length < 2) return false;
  for (let i = 0; i < row.runs.length - 1; i += 1) {
    const gapL = row.runs[i][1] + 1;
    const gapR = row.runs[i + 1][0] - 1;
    if (gapL <= cx + 1 && gapR >= cx - 1 && gapR - gapL + 1 >= 1) return true;
  }
  return false;
}

function closestLegRuns(row: RowInfo, cx: number) {
  if (!splitLegs(row, cx)) return null;
  let left: [number, number] | null = null;
  let right: [number, number] | null = null;
  for (const run of row.runs) {
    if (run[1] < cx) {
      if (!left || run[1] > left[1]) left = run;
    } else if (run[0] > cx) {
      if (!right || run[0] < right[0]) right = run;
    } else {
      return null;
    }
  }
  if (!left || !right) return null;
  return { left, right };
}

function stanceCenter(
  rows: RowInfo[],
  box: { minX: number; maxX: number; minY: number; h: number },
  footY: number,
) {
  const span = Math.max(10, Math.round(box.h * 0.16));
  const y0 = Math.max(box.minY, footY - span);
  let minX = box.maxX;
  let maxX = box.minX;
  for (let y = y0; y <= footY; y += 1) {
    for (const run of rows[y].runs) {
      if (run[0] < minX) minX = run[0];
      if (run[1] > maxX) maxX = run[1];
    }
  }
  if (maxX < minX) return Math.round((box.minX + box.maxX) / 2);
  return Math.round((minX + maxX) / 2);
}

function torsoCore(rows: RowInfo[], cx: number, top: number, bot: number) {
  const cores: { left: number; right: number }[] = [];
  for (let yy = top; yy <= bot; yy += 1) {
    const run = rows[yy].runs.find(([a, b]) => a <= cx + 1 && b >= cx - 1);
    if (run) cores.push({ left: run[0], right: run[1] });
  }
  cores.sort((a, b) => (a.right - a.left) - (b.right - b.left));
  return cores[Math.floor(cores.length / 2)] || { left: cx - 8, right: cx + 8 };
}

function rowBodySpan(row: RowInfo, cx: number) {
  const runs = row.runs;
  if (!runs.length) return null;
  const centralIdx = runs.findIndex(([a, b]) => a <= cx + 1 && b >= cx - 1);
  if (centralIdx >= 0) {
    return {
      left: runs[centralIdx][0],
      right: runs[centralIdx][1],
      separated: centralIdx > 0 || centralIdx < runs.length - 1,
    };
  }
  const leftRuns = runs.filter((run) => run[1] < cx);
  const rightRuns = runs.filter((run) => run[0] > cx);
  if (!leftRuns.length || !rightRuns.length) {
    return { left: runs[0][0], right: runs[runs.length - 1][1], separated: false };
  }
  const leftBody = leftRuns.length > 1 ? leftRuns[leftRuns.length - 1] : leftRuns[0];
  const rightBody = rightRuns.length > 1 ? rightRuns[0] : rightRuns[rightRuns.length - 1];
  return {
    left: leftBody[0],
    right: rightBody[1],
    separated: leftRuns.length > 1 || rightRuns.length > 1,
  };
}

function percentile(values: number[], p: number) {
  if (!values.length) return 0;
  const sorted = values.slice().sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * p))];
}

function armBodyCore(rows: RowInfo[], cx: number, top: number, bot: number) {
  const separated: number[] = [];
  const all: number[] = [];
  for (let yy = top; yy <= bot; yy += 1) {
    const span = rowBodySpan(rows[yy], cx);
    if (!span) continue;
    const width = span.right - span.left + 1;
    all.push(width);
    if (span.separated) separated.push(width);
  }
  const bodyW = Math.max(8, separated.length >= 4 ? percentile(separated, 0.9) : percentile(all, 0.85));
  return { left: cx - Math.floor(bodyW / 2), right: cx + Math.ceil(bodyW / 2) };
}

function armSide(rows: RowInfo[], cx: number, core: { left: number; right: number }, x: number, yy: number) {
  const span = rowBodySpan(rows[yy], cx);
  if (!span) return 0;
  if (span.separated) {
    if (x < span.left && x < core.left) return 4;
    if (x > span.right && x > core.right) return 5;
    return 0;
  }
  if (x < core.left && x >= span.left) return 4;
  if (x > core.right && x <= span.right) return 5;
  return 0;
}

export function analyzeWalkLimbs(data: Uint8ClampedArray | Uint8Array, w = WALK_FRAME, h = WALK_FRAME): WalkLimbAnalysis {
  const box = bboxOf(data, w, h);
  if (!box) {
    return { mode: "fallback", hasLegs: false, hasArms: false, box: null, parts: null };
  }
  const rows = rowInfo(data, w, h, box);

  let footY = box.maxY;
  while (footY > box.minY && rows[footY].width === 0) footY -= 1;
  const cx = stanceCenter(rows, box, footY);
  let legBottom = footY;
  let legTop = footY;
  let splitCount = 0;
  const minLegY = box.minY + Math.round(box.h * 0.45);
  let y = footY;
  while (y >= minLegY && rows[y].width && !splitLegs(rows[y], cx) && footY - y < 6) y -= 1;
  if (y >= minLegY && splitLegs(rows[y], cx)) {
    legBottom = footY;
    legTop = y;
    splitCount = 1;
    for (let yy = y - 1; yy >= minLegY; yy -= 1) {
      if (!rows[yy].width) break;
      if (!splitLegs(rows[yy], cx)) break;
      legTop = yy;
      splitCount += 1;
    }
  }

  const shinRows: { left: [number, number]; right: [number, number] }[] = [];
  for (let yy = legTop; yy <= legBottom; yy += 1) {
    const pair = closestLegRuns(rows[yy], cx);
    if (pair) shinRows.push(pair);
  }
  const midShin = shinRows.slice(Math.floor(shinRows.length * 0.25), Math.max(1, Math.floor(shinRows.length * 0.75)));
  const sample = midShin.length ? midShin : shinRows;
  let leftMin = cx;
  let leftMax = 0;
  let rightMin = w;
  let rightMax = 0;
  for (const pair of sample) {
    leftMin = Math.min(leftMin, pair.left[0]);
    leftMax = Math.max(leftMax, pair.left[1]);
    rightMin = Math.min(rightMin, pair.right[0]);
    rightMax = Math.max(rightMax, pair.right[1]);
  }
  const pad = 3;
  leftMin -= pad;
  leftMax += pad;
  rightMin -= pad;
  rightMax += pad;

  const isLegPixel = (x: number, yy: number) => {
    if (yy < legTop || yy > legBottom) return 0;
    const pair = closestLegRuns(rows[yy], cx);
    if (pair) {
      if (x >= pair.left[0] && x <= pair.left[1]) return 2;
      if (x >= pair.right[0] && x <= pair.right[1]) return 3;
      return 0;
    }
    if (x >= leftMin && x <= leftMax && x < cx) return 2;
    if (x >= rightMin && x <= rightMax && x > cx) return 3;
    return 0;
  };

  let leftLeg = 0;
  let rightLeg = 0;
  for (let yy = legTop; yy <= legBottom; yy += 1) {
    for (const [a, b] of rows[yy].runs) {
      for (let x = a; x <= b; x += 1) {
        const side = isLegPixel(x, yy);
        if (side === 2) leftLeg += 1;
        else if (side === 3) rightLeg += 1;
      }
    }
  }
  const hasLegs = splitCount >= 6 && leftLeg > 8 && rightLeg > 8;

  let headPeak = 0;
  let headPeakY = box.minY;
  const headScanEnd = box.minY + Math.round(box.h * 0.42);
  for (let yy = box.minY; yy <= headScanEnd; yy += 1) {
    if (rows[yy].width > headPeak) {
      headPeak = rows[yy].width;
      headPeakY = yy;
    }
  }
  let neckY = box.minY + Math.round(box.h * 0.34);
  let neckW = rows[neckY] ? rows[neckY].width : headPeak;
  for (let yy = headPeakY + 1; yy <= box.minY + Math.round(box.h * 0.55); yy += 1) {
    if (rows[yy].width && rows[yy].width < neckW) {
      neckW = rows[yy].width;
      neckY = yy;
    }
  }
  const pinched = headPeak >= 8 && neckW <= headPeak * 0.78;
  let shoulderY = pinched ? Math.min(box.maxY, neckY + 2) : box.minY + Math.round(box.h * 0.36);
  const hipY = hasLegs ? legTop : box.minY + Math.round(box.h * 0.72);
  let armBot = Math.max(shoulderY + 4, hipY - 1);

  const midTop = box.minY + Math.round(box.h * 0.42);
  const midBot = Math.min(hipY, box.minY + Math.round(box.h * 0.7));
  let core = torsoCore(rows, cx, midTop, Math.max(midTop, midBot));
  const torsoW = Math.max(1, core.right - core.left + 1);
  let canopyBot = box.minY - 1;
  const canopyLimit = Math.min(box.maxY, box.minY + Math.round(box.h * 0.34));
  for (let yy = box.minY; yy <= canopyLimit; yy += 1) {
    let far = false;
    for (const run of rows[yy].runs) {
      if (run[1] < core.left - 6 || run[0] > core.right + 6) far = true;
    }
    if (far || rows[yy].width >= torsoW * 2.2) canopyBot = yy;
  }
  if (canopyBot >= shoulderY) {
    shoulderY = Math.min(box.maxY, canopyBot + 2);
    armBot = Math.max(shoulderY + 4, hipY - 1);
  }

  core = armBodyCore(rows, cx, shoulderY, armBot);

  let armL = 0;
  let armR = 0;
  let armMinX = w;
  let armMaxX = -1;
  let armMinY = h;
  let armMaxY = -1;
  for (let yy = shoulderY; yy <= armBot; yy += 1) {
    for (const [a, b] of rows[yy].runs) {
      for (let x = a; x <= b; x += 1) {
        const side = armSide(rows, cx, core, x, yy);
        if (!side) continue;
        if (side === 4) armL += 1;
        else armR += 1;
        if (x < armMinX) armMinX = x;
        if (x > armMaxX) armMaxX = x;
        if (yy < armMinY) armMinY = yy;
        if (yy > armMaxY) armMaxY = yy;
      }
    }
  }
  let hasArms = armL >= 10 && armR >= 10;
  if (hasArms) {
    const armSpan = armMaxX - armMinX + 1;
    const armH = Math.max(1, armMaxY - armMinY + 1);
    const torsoW = Math.max(1, core.right - core.left + 1);
    const nearTop = shoulderY <= box.minY + Math.round(box.h * 0.22);
    if (nearTop && armSpan > torsoW * 2.4 && armH < box.h * 0.28) hasArms = false;
  }

  const parts = new Uint8Array(w * h);
  for (let yy = 0; yy < h; yy += 1) {
    for (let x = 0; x < w; x += 1) {
      if (!opaque(data, w, h, x, yy)) continue;
      let part = 1;
      const leg = hasLegs ? isLegPixel(x, yy) : 0;
      if (leg) part = leg;
      else if (hasArms && yy >= shoulderY && yy <= armBot + 1) {
        const side = armSide(rows, cx, core, x, yy);
        if (side) part = side;
      }
      parts[yy * w + x] = part;
    }
  }
  return {
    mode: hasLegs || hasArms ? (hasLegs && hasArms ? "limbs" : "partial") : "fallback",
    hasLegs,
    hasArms,
    box,
    cx,
    core,
    legTop,
    shoulderY,
    armBot,
    parts,
  };
}

function strideOffset(part: number, stride: number, mode: string) {
  if (mode === "fallback") {
    if (stride === 1 || stride === 3) return { x: 0, y: 1 };
    return { x: 1, y: 0 };
  }
  if (stride === 1 || stride === 3) return { x: 0, y: 0 };
  const swing = stride === 0 ? 1 : -1;
  if (part === 2) return { x: 2 * swing, y: 0 };
  if (part === 3) return { x: -2 * swing, y: 0 };
  if (part === 4) return { x: -2 * swing, y: swing > 0 ? 1 : -1 };
  if (part === 5) return { x: 2 * swing, y: swing > 0 ? -1 : 1 };
  return { x: 0, y: 0 };
}

function isJoint(parts: Uint8Array, w: number, h: number, x: number, y: number) {
  for (let dy = -3; dy <= 3; dy += 1) {
    for (let dx = -3; dx <= 3; dx += 1) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      if (parts[ny * w + nx] === 1) return true;
    }
  }
  return false;
}

export function paintWalkFrame(
  src: Uint8ClampedArray | Uint8Array,
  analysis: WalkLimbAnalysis | null,
  stride: number,
  dest: Uint8ClampedArray,
) {
  const w = WALK_FRAME;
  const h = WALK_FRAME;
  dest.fill(0);
  const mode = analysis?.mode || "fallback";
  const parts = analysis?.parts;
  const put = (x: number, y: number, i: number) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    const di = (y * w + x) * 4;
    dest[di] = src[i];
    dest[di + 1] = src[i + 1];
    dest[di + 2] = src[i + 2];
    dest[di + 3] = src[i + 3];
  };
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const i = (y * w + x) * 4;
      if (src[i + 3] < ALPHA) continue;
      const part = parts ? parts[y * w + x] : 1;
      if ((part || 1) !== 1) continue;
      const off = strideOffset(1, stride, mode === "limbs" || mode === "partial" ? mode : "fallback");
      put(x + off.x, y + off.y, i);
    }
  }
  const limbMode = mode === "limbs" || mode === "partial" ? mode : "fallback";
  for (const want of [2, 3, 4, 5]) {
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const i = (y * w + x) * 4;
        if (src[i + 3] < ALPHA) continue;
        const part = parts ? parts[y * w + x] : 1;
        if (part !== want) continue;
        const off = strideOffset(want, stride, limbMode);
        put(x + off.x, y + off.y, i);
        if (parts && limbMode !== "fallback" && isJoint(parts, w, h, x, y)) {
          put(x, y, i);
          put(x + Math.round(off.x / 2), y + Math.round(off.y / 2), i);
        }
      }
    }
  }
  return dest;
}

export function paintEndPose(
  src: Uint8ClampedArray | Uint8Array,
  analysis: WalkLimbAnalysis | null,
  kind: "breathe" | "glance" | "anticipate",
  dest: Uint8ClampedArray,
) {
  const w = WALK_FRAME;
  const h = WALK_FRAME;
  dest.fill(0);
  const box = analysis?.box;
  const headCut = box ? box.minY + Math.round(box.h * 0.34) : 90;
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const i = (y * w + x) * 4;
      if (src[i + 3] < ALPHA) continue;
      let nx = x;
      let ny = y;
      if (kind === "breathe" && box && y > box.minY + 2) ny = y - 1;
      if (kind === "glance" && y <= headCut) nx = x + 1;
      if (kind === "anticipate") nx = x - 1;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const di = (ny * w + nx) * 4;
      dest[di] = src[i];
      dest[di + 1] = src[i + 1];
      dest[di + 2] = src[i + 2];
      dest[di + 3] = src[i + 3];
    }
  }
  return dest;
}

export function handSwing(stride: number, face: number) {
  void face;
  if (stride === 1 || stride === 3) {
    return { left: { x: 0, y: 0 }, right: { x: 0, y: 0 } };
  }
  const swing = stride === 0 ? 1 : -1;
  return {
    left: { x: -2 * swing, y: swing > 0 ? 1 : -1 },
    right: { x: 2 * swing, y: swing > 0 ? -1 : 1 },
  };
}

export function handArtCounterFlip(face: number) {
  void face;
  return 1;
}

export function visualHandSide(anchorLeftPct: number, face: number) {
  return face < 0 ? 100 - anchorLeftPct : anchorLeftPct;
}
