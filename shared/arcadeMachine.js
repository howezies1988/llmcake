// Place unlocked arcade cabinets on a free back-wall spot in the live-avatar room.
// Display only: callers pass the unlock count already exposed by the bakery.

export const ARCADE_SPRITE = { width: 186, height: 354 };
export const STAGE_ASPECT = 512 / 290;
export const SUGAR_CRYPT_SLICES = 5;
export const CRUMB_ZERO_SLICES = 10;

const MACHINE_HEIGHT = {
  kitchen: 22,
  living_room: 22,
  bedroom: 24,
  bathroom: 22,
  none: 28,
};

// Candidate left edges, tried in order. Bases sit on the wall/floor line.
const CANDIDATE_LEFT = {
  kitchen: [33.4, 19.2, 4.2, 87.6, 40.8],
  living_room: [50.2, 40.2, 88.6, 3.2, 62.8],
  bedroom: [28.4, 65.2, 3.2, 87.2, 40.2],
  bathroom: [25.6, 55.4, 3.2, 88.4, 39.6],
  // Plain room: keep both cabinets on the left edge, off the character's walk.
  none: [4.2, 13.4, 78.6, 70.2],
};

export function unlockedCountFromCartridges(cartridges) {
  return (Array.isArray(cartridges) ? cartridges : []).filter((row) => row && row.unlocked).length;
}

export function unlockedCountFromLifetime(slices) {
  const n = Number(slices);
  if (!Number.isFinite(n) || n < SUGAR_CRYPT_SLICES) return 0;
  if (n < CRUMB_ZERO_SLICES) return 1;
  return 2;
}

export function machineSize(room) {
  const height = MACHINE_HEIGHT[room] || MACHINE_HEIGHT.none;
  const width = height * (ARCADE_SPRITE.width / ARCADE_SPRITE.height) / STAGE_ASPECT;
  return { width, height };
}

export function floorLine(room, layout) {
  if (room === "none" || !room) return 84;
  const floor = Number(layout && layout.datums && layout.datums.floor_y);
  if (Number.isFinite(floor) && floor > 0 && floor < 1) return floor * 100;
  if (room === "kitchen") return 39.5;
  if (room === "living_room") return 43.5;
  if (room === "bedroom") return 34;
  if (room === "bathroom") return 42.5;
  return 84;
}

function finite(n) {
  return Number.isFinite(n);
}

export function pieceBox(piece, room) {
  const slot = piece && piece.slots && room ? piece.slots[room] : null;
  if (slot && Number(slot.width) > 0 && Number(slot.height) > 0 && finite(Number(slot.left))) {
    const height = Number(slot.height);
    const bottomY = Number(slot.bottom_y);
    const top = slot.anchor === "bottom" && finite(bottomY) ? bottomY - height : Number(slot.top);
    if (!finite(top)) return null;
    return {
      id: piece.id || "",
      left: Number(slot.left),
      top,
      width: Number(slot.width),
      height,
    };
  }
  if (piece && finite(Number(piece.left)) && finite(Number(piece.top)) && Number(piece.width) > 0 && Number(piece.height) > 0) {
    return {
      id: piece.id || "",
      left: Number(piece.left),
      top: Number(piece.top),
      width: Number(piece.width),
      height: Number(piece.height),
    };
  }
  return null;
}

export function characterStandBox(room, layout) {
  const left = Number(layout && layout.avatar && layout.avatar.left);
  const bottom = Number(layout && layout.avatar && layout.avatar.bottom_y);
  const standLeft = finite(left) ? left : room === "kitchen" ? 70 : 50;
  const standBottom = finite(bottom) ? bottom : room === "none" || !room ? 84 : 84;
  return {
    id: "character-stand",
    left: standLeft - 12,
    top: standBottom - 30,
    width: 24,
    height: 30,
  };
}

export function stageControlBox() {
  return { id: "stage-controls", left: 76, top: 82, width: 24, height: 18 };
}

function overlaps(a, b, pad = 0.4) {
  return !(
    a.left + a.width + pad <= b.left ||
    b.left + b.width + pad <= a.left ||
    a.top + a.height + pad <= b.top ||
    b.top + b.height + pad <= a.top
  );
}

function candidateBox(room, layout, left) {
  const size = machineSize(room);
  const floor = floorLine(room, layout);
  // Base sits on the wall/floor line, with the feet a little onto the floor.
  const lift = room === "bathroom" ? 2 : room === "none" || !room ? 4 : 5.5;
  const bottom = Math.min(room === "none" || !room ? 88 : 92, floor + lift);
  return {
    left,
    top: bottom - size.height,
    width: size.width,
    height: size.height,
    bottom,
  };
}

export function occupiedBoxes(room, layout, pieces, extraBoxes) {
  const boxes = [];
  for (const piece of pieces || []) {
    const box = pieceBox(piece, room === "none" ? "living_room" : room);
    if (box) boxes.push(box);
  }
  boxes.push(characterStandBox(room, layout));
  boxes.push(stageControlBox());
  for (const extra of extraBoxes || []) {
    if (extra && Number(extra.width) > 0 && Number(extra.height) > 0) boxes.push(extra);
  }
  return boxes;
}

export function candidateSpots(room, layout) {
  const key = room && CANDIDATE_LEFT[room] ? room : "none";
  return (CANDIDATE_LEFT[key] || CANDIDATE_LEFT.none).map((left, index) => ({
    id: key + "-spot-" + index,
    ...candidateBox(key, layout, left),
  }));
}

export function spotIsFree(spot, occupied) {
  if (spot.left < 1 || spot.left + spot.width > 99) return false;
  if (spot.top < 1 || spot.bottom > 98) return false;
  return !(occupied || []).some((box) => overlaps(spot, box));
}

export function placeArcadeMachines({
  room = "none",
  layout = null,
  pieces = [],
  unlockedCount = 0,
  extraBoxes = [],
} = {}) {
  const want = Math.max(0, Math.min(2, Math.floor(Number(unlockedCount) || 0)));
  if (want < 1) return [];
  const occupied = occupiedBoxes(room, layout, pieces, extraBoxes);
  const placed = [];
  for (const spot of candidateSpots(room, layout)) {
    if (placed.length >= want) break;
    if (!spotIsFree(spot, occupied.concat(placed))) continue;
    placed.push({
      id: "arcade-machine-" + (placed.length + 1),
      left: spot.left,
      top: spot.top,
      width: spot.width,
      height: spot.height,
      bottom: spot.bottom,
      spot: spot.id,
    });
  }
  return placed;
}

export function arcadeWalkPieces(machines, room) {
  const key = room && room !== "none" ? room : "living_room";
  return (machines || []).map((machine) => ({
    id: machine.id,
    rooms: [key],
    slots: {
      [key]: {
        left: machine.left,
        top: machine.top,
        width: machine.width,
        height: machine.height,
        bottom_y: machine.bottom,
        anchor: "bottom",
        z: 0,
      },
    },
  }));
}
