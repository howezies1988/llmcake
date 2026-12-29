export type ComboReward = {
  badge: string;
  aura: string;
  fx: string;
  color?: string;
  shape?: string;
  motion?: string;
};

export type ComboRequire = {
  hat?: string[];
  eyewear?: string[];
  eyewear_any?: boolean;
  hand?: string[];
};

export type ComboGroup = {
  any: string[];
  count: number;
};

export type GearCombo = {
  id: string;
  name: string;
  kind: string;
  items?: string[];
  count?: number;
  groups?: ComboGroup[];
  require?: ComboRequire;
  room_affinity?: string;
  reward: ComboReward;
};

export type ComboProgress = GearCombo & {
  owned: number;
  total: number;
  complete: boolean;
  missing: string[];
};

export type ComboPresentation = {
  completedCombos: string[];
  activeCombo: string;
  badge: string;
  activeAura: string;
  activeFx: string;
  activeShape: string;
  roomVibe: string;
};

import { canonicalGearId } from "./gearAliases";

const COMBO_KEY = "llmcake.activeCombo";
const AURA_KEY = "llmcake.comboAuraOn";

function idSet(ids: string[] | undefined) {
  const have: Record<string, boolean> = {};
  for (const id of ids || []) {
    const canon = canonicalGearId(id);
    if (canon) have[canon] = true;
  }
  return have;
}

export function comboItems(combo: GearCombo) {
  const seen: Record<string, boolean> = {};
  const out: string[] = [];
  const add = (ids?: string[]) => {
    for (const id of ids || []) {
      if (!id || seen[id]) continue;
      seen[id] = true;
      out.push(id);
    }
  };
  add(combo.items);
  add(combo.require?.hat);
  add(combo.require?.eyewear);
  add(combo.require?.hand);
  for (const group of combo.groups || []) add(group.any);
  return out;
}

export function comboComplete(
  combo: GearCombo,
  ownedIDs: string[],
  equippedIDs: string[],
  room: string,
  slotById: Record<string, string>,
) {
  const owned = idSet(ownedIDs);
  const worn = idSet(equippedIDs);
  if (combo.kind === "outfit") {
    const req = combo.require || {};
    const hat = (req.hat || []).some((id) => worn[id]);
    const eye = req.eyewear_any
      ? equippedIDs.some((id) => (slotById[id] || slotById[canonicalGearId(id)]) === "eyewear")
      : (req.eyewear || []).some((id) => worn[id]);
    const hand = (req.hand || []).some((id) => worn[id]);
    return Boolean(hat && eye && hand);
  }
  if (combo.kind === "owned") {
    if (combo.groups && combo.groups.length) {
      return combo.groups.every((group) => group.any.filter((id) => owned[id]).length >= (group.count || 1));
    }
    const need = combo.count || (combo.items || []).length;
    return (combo.items || []).filter((id) => owned[id]).length >= need && need > 0;
  }
  if (combo.kind === "room") {
    return Boolean(room && room === combo.room_affinity && (combo.items || []).some((id) => worn[id]));
  }
  return false;
}

export function progressCombos(
  combos: GearCombo[],
  ownedIDs: string[],
  equippedIDs: string[],
  room: string,
  slotById: Record<string, string>,
): ComboProgress[] {
  const owned = idSet(ownedIDs);
  return (combos || []).map((combo) => {
    const items = comboItems(combo);
    const missing = items.filter((id) => !owned[id]);
    const have = items.length - missing.length;
    const complete = comboComplete(combo, ownedIDs, equippedIDs, room, slotById);
    let total = combo.count || items.length || 1;
    let ownedCount = have;
    if (combo.kind === "outfit") {
      total = 3;
      ownedCount = complete ? 3 : Math.min(2, have);
    }
    if (combo.kind === "owned" && combo.groups && combo.groups.length) {
      total = combo.groups.length;
      ownedCount = combo.groups.filter((group) => group.any.filter((id) => owned[id]).length >= (group.count || 1)).length;
    }
    if (combo.kind === "owned" && combo.count) {
      total = combo.count;
      ownedCount = Math.min(have, combo.count);
    }
    if (combo.kind === "room") {
      total = 1;
      ownedCount = complete ? 1 : 0;
    }
    return { ...combo, items, owned: ownedCount, total, complete, missing };
  });
}

export type ComboChipRow = {
  id: string;
  name: string;
  owned: number;
  total: number;
  complete: boolean;
  ratio: number;
  label: string;
};

export type ComboChip = ComboChipRow & {
  extra: number;
  rows: ComboChipRow[];
};

export function comboProgressLabel(row: { name: string; owned: number; total: number }) {
  return `${row.name} · ${row.owned}/${row.total}`;
}

export function comboChipsForItem(
  combos: GearCombo[],
  ownedIDs: string[],
  equippedIDs: string[],
  room: string,
  slotById: Record<string, string>,
  itemId: string,
): ComboChipRow[] {
  return progressCombos(combos, ownedIDs, equippedIDs, room, slotById)
    .filter((row) => (row.items || []).includes(canonicalGearId(itemId)))
    .map((row) => ({
      id: row.id,
      name: row.name,
      owned: row.owned,
      total: row.total,
      complete: row.complete,
      ratio: row.total > 0 ? row.owned / row.total : 0,
      label: comboProgressLabel(row),
    }));
}

export function comboChipForItem(
  combos: GearCombo[],
  ownedIDs: string[],
  itemId: string,
  equippedIDs: string[] = [],
  room = "",
  slotById: Record<string, string> = {},
): ComboChip | null {
  const rows = comboChipsForItem(combos, ownedIDs, equippedIDs, room, slotById, itemId);
  if (!rows.length) return null;
  const incomplete = rows.filter((row) => !row.complete);
  const pool = incomplete.length ? incomplete : rows;
  let best = pool[0];
  for (const row of pool) {
    if (row.ratio > best.ratio) best = row;
  }
  const extra = rows.length - 1;
  return {
    ...best,
    extra,
    rows,
    label: extra > 0 ? `${best.label} +${extra}` : best.label,
  };
}

export function roomVibeLabel(room: string) {
  if (room === "kitchen") return "Kitchen vibe +";
  if (room === "bathroom") return "Bathroom vibe +";
  if (room === "living_room") return "Living room vibe +";
  if (room === "bedroom") return "Bedroom vibe +";
  return "";
}

export function presentCombos(
  combos: GearCombo[],
  ownedIDs: string[],
  equippedIDs: string[],
  room: string,
  selectedID: string,
  auraOn: boolean,
  slotById: Record<string, string>,
): ComboPresentation {
  const completed = (combos || []).filter((combo) => comboComplete(combo, ownedIDs, equippedIDs, room, slotById));
  const out: ComboPresentation = {
    completedCombos: completed.map((combo) => combo.id),
    activeCombo: "",
    badge: "",
    activeAura: "",
    activeFx: "",
    activeShape: "",
    roomVibe: "",
  };
  if (!completed.length) return out;
  const active = completed.find((combo) => combo.id === selectedID) || completed[0];
  out.activeCombo = active.id;
  out.badge = active.reward?.badge || "";
  if (auraOn) {
    out.activeAura = active.reward?.aura || "";
    out.activeFx = active.reward?.fx || "";
    out.activeShape = active.reward?.shape || "";
  }
  if (room && active.room_affinity === room) out.roomVibe = roomVibeLabel(room);
  return out;
}

export function readActiveCombo() {
  try {
    return window.localStorage.getItem(COMBO_KEY) || "";
  } catch {
    return "";
  }
}

export function writeActiveCombo(comboId: string) {
  try {
    if (comboId) window.localStorage.setItem(COMBO_KEY, comboId);
    else window.localStorage.removeItem(COMBO_KEY);
  } catch {
    // Private mode keeps the in-memory selection only.
  }
}

export function readAuraOn() {
  try {
    return window.localStorage.getItem(AURA_KEY) !== "0";
  } catch {
    return true;
  }
}

export function writeAuraOn(on: boolean) {
  try {
    window.localStorage.setItem(AURA_KEY, on ? "1" : "0");
  } catch {
    // Private mode keeps the in-memory toggle only.
  }
}
