import {
  type AvatarCharacter, type Balance, type FurniturePiece, type FurnitureSlot,
  type GearCombo, type GearItem, type GearManifestItem,
} from "@/adapters/api";
import { bakeryPath, isStaticLive as isStaticSite } from "@/lib/utils";
import { canonicalGearId, GEAR_ALIASES } from "@/domain/gearAliases";
import { bakeryStoreItems } from "../../../shared/bakeryStore.js";
import { canonicalAvatarId } from "@/domain/avatarAliases";
import { readHomeBotCandidates } from "../../../shared/homeBot.js";

// API responses are normalized by this adapter before rendering.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Row = Record<string, any>;

export type LiveData = {
  botId: string;
  name: string;
  showcase: boolean;
  character: string;
  characters: AvatarCharacter[];
  stage: string;
  items: GearItem[];
  manifest: GearManifestItem[];
  furniture: FurniturePiece[];
  pieces: FurniturePiece[];
  layouts: Row;
  balance: Balance;
  combos: GearCombo[];
  placed: Row[];
  wishlistId: string;
  storeIds: string[];
  storeItems: GearItem[];
  locked: boolean;
};

export type BotOption = {
  id: string;
  name: string;
  character: string;
  balance: number | null;
  total: number | null;
  position: number | null;
  image?: string;
};

const RANKS = [
  { title: "Crumb Rookie", min: 0 },
  { title: "Sous Whisk", min: 5 },
  { title: "Pastry Pro", min: 14 },
  { title: "Tier Architect", min: 28 },
  { title: "Grand Patissier", min: 56 },
];

export function count(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

export function rankIndex(total: unknown): number {
  let index = 0;
  RANKS.forEach((r, i) => { if (count(total) >= r.min) index = i; });
  return index;
}

export function rankTitle(total: unknown): string {
  return RANKS[rankIndex(total)].title;
}

function balanceOf(balance: number, total: number): Balance {
  const i = rankIndex(total);
  return {
    slices: total,
    spent: Math.max(0, total - balance),
    balance,
    slices_per_cake: 7,
    full_cakes: Math.floor(total / 7),
    cake_progress: total % 7,
    baker_rank: i + 1,
    baker_rank_title: RANKS[i].title,
    next_rank_slices: RANKS[i + 1]?.min || 0,
  };
}

export function ownerKey(id: string): string {
  try {
    const state = JSON.parse(window.localStorage.getItem("llmcake.registryState.v1") || "{}");
    const key = state?.owner_keys?.[id];
    return typeof key === "string" ? key : "";
  } catch {
    return "";
  }
}

export function apiBase(): string {
  try {
    const override = window.localStorage.getItem("llmcake.cakeApiBaseOverride");
    if (override && override.trim()) return override.trim().replace(/\/+$/, "");
  } catch {
    // Use the configured API.
  }
  return String(import.meta.env.VITE_CAKE_API_BASE || "https://api.llmcake.workers.dev").replace(/\/+$/, "");
}

export class MissingBot extends Error {}

export async function cloud(path: string, id = "", body?: unknown): Promise<Row> {
  const headers: Record<string, string> = { Accept: "application/json" };
  const key = id ? ownerKey(id) : "";
  if (key) headers["X-Owner-Key"] = key;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const response = await fetch(apiBase() + path, {
    method: body === undefined ? "GET" : "POST",
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  let data: Row = {};
  try { data = await response.json(); } catch { /* handled below */ }
  if (response.status === 404 && body === undefined) throw new MissingBot("Bot not found");
  if (!response.ok) {
    throw new Error(String(data.error || data.reason || "Can't reach the bakery right now."));
  }
  return data;
}

async function local(path: string, id = "", method = "GET", body?: unknown): Promise<Row> {
  const query = id && method === "GET" ? (path.includes("?") ? "&" : "?") + "bot_id=" + encodeURIComponent(id) : "";
  const response = await fetch(path + query, {
    method,
    headers: { Accept: "application/json", ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  let data: Row = {};
  try { data = await response.json(); } catch { /* handled below */ }
  if (!response.ok) throw new Error(String(data.reason || data.error || "Can't reach the bakery right now."));
  return data;
}

export function asset(url: string | undefined): string {
  if (!url) return "";
  if (url.startsWith("./static-assets/")) return bakeryPath + url.slice(2);
  if (url.startsWith("static-assets/")) return bakeryPath + url;
  return url;
}

let catalogPromise: Promise<Row> | null = null;
function catalog(): Promise<Row> {
  if (!catalogPromise) {
    catalogPromise = local(bakeryPath + "static-assets/wardrobe-catalog.json").catch((error) => {
      catalogPromise = null;
      throw error;
    });
  }
  return catalogPromise;
}

// Spread repeated wall and floor objects out so every kitchen option is visible.
const SHOWCASE_LAYOUT: Record<string, [number, number, number]> = {
  "window": [2, 25, 22],
  "painting-city": [24, 18, 13],
  "window-double-left": [40, 24, 20],
  "window-double-right": [59, 24, 20],
  "doorway": [80, 48, 44],
  "wooden-door": [11, 49, 32],
  "stairs-left": [0, 63, 38],
  "kitchen-cabinet": [20, 59, 34],
  "fridge": [32, 62, 39],
  "refrigerator": [41, 63, 39],
  "sink-cabinet": [51, 60, 31],
  "stove-oven": [63, 61, 29],
  "counter-drawers": [73, 74, 28],
  "plant-yellow-pot": [8, 78, 22],
  "rug-kitchen": [40, 96, 17],
  "dining-table-kitchen": [23, 84, 20],
  "chair-top-kitchen": [27, 69, 13],
  "chair-left": [17, 86, 21],
  "chair-right": [35, 86, 21],
  "chair-front": [26, 98, 17],
  "potted-tree": [90, 88, 28],
  "plant-grey-pot": [82, 96, 18],
  "fridge-white": [1, 99, 30],
};

function legacySlot(f: FurniturePiece): FurnitureSlot {
  const height = Math.min(100, (Number(f.height) || 96) / 512 * 0.82 * 100);
  return {
    left: Math.max(0, Math.min(Number(f.x) || 0, 90)),
    top: Math.max(0, Math.min(Number(f.y) || 0, 100 - height)),
    width: Math.min(100, height * ((Number(f.width) || 96) / (Number(f.height) || 96)) / (512 / 290)),
    height,
    anchor: "center",
    z: 0,
  };
}

function withRoom(f: FurniturePiece, room: string): FurniturePiece {
  if (f.slots?.[room]) return f;
  return { ...f, fixture: false, slots: { ...f.slots, [room]: legacySlot(f) } };
}

export async function loadShowcase(): Promise<LiveData> {
  let cat: Row;
  let furniture: FurniturePiece[];
  let items: GearItem[];
  let manifest: GearManifestItem[];
  if (isStaticSite) {
    cat = await catalog();
    furniture = (cat.furniture || []).map((f: FurniturePiece) => ({ ...f, url: asset(f.url) }));
    items = (cat.shop_items || []).map((it: GearItem) => ({ ...it, id: canonicalGearId(it.id), url: asset(it.url), owned: false, equipped: false }));
    manifest = [];
  } else {
    const [options, gear] = await Promise.all([local("/v1/avatar/options"), local("/v1/gear")]);
    cat = { ...options, characters: options.characters || [] };
    furniture = options.furniture || [];
    items = (gear.items || []).map((it: GearItem) => ({ ...it, id: canonicalGearId(it.id), owned: false, equipped: false }));
    manifest = [];
  }
  const pieces = furniture
    .filter((f) => Array.isArray(f.rooms) && f.rooms.includes("kitchen"))
    .map((f) => {
      const pos = SHOWCASE_LAYOUT[f.id];
      if (!pos) return withRoom(f, "kitchen");
      const [left, bottom, height] = pos;
      const width = height * (f.width / f.height) / (512 / 290);
      return {
        ...f,
        slots: {
          ...f.slots,
          kitchen: {
            left, top: bottom - height, width, height, anchor: "center",
            z: f.id === "rug-kitchen" ? -1 : Math.round(bottom / 10),
          },
        },
      };
    });
  const kitchen: GearItem = {
    ...(items.find((it) => it.category === "rooms" && ((it as Row).stage_id === "kitchen" || ["kitchen", "room-kitchen"].includes(it.id))) || {
      id: "room-kitchen", name: "Bakery Kitchen", price: 7, rarity: "common", category: "rooms", min_rank: 1, blurb: "",
    }),
    owned: true,
    equipped: true,
  };
  const storeItems = storeItemsFromCatalog(await loadStoreCatalog().catch(() => []), new Set(), null);
  return {
    botId: "",
    name: "Bakery Rabbit",
    showcase: true,
    character: "cool-bunny",
    characters: (cat.characters || []).map((c: Row) => ({ ...c, display_name: c.display_name || c.name || c.id })),
    stage: "kitchen",
    items: [...items.filter((it) => it.id !== kitchen.id), kitchen],
    manifest,
    furniture,
    pieces,
    layouts: cat.layouts || {},
    // Display-only demo balance for the no-bot showcase.
    balance: balanceOf(12, 12),
    combos: [],
    placed: [],
    wishlistId: "",
    storeItems,
    storeIds: storeItems.map((it) => it.id),
    locked: false,
  };
}

function parseConfig(value: unknown): Row {
  if (typeof value === "string") {
    try { return JSON.parse(value) || {}; } catch { return {}; }
  }
  return value && typeof value === "object" ? value as Row : {};
}

function rowId(row: Row): string {
  return canonicalGearId(String(row.item_id || row.id || ""));
}

function wishlistFrom(config: Row, bot?: Row): string {
  const raw = (config && (config.wishlist_id || config.wishlist_item_id))
    || (bot && (bot.wishlist_id || bot.wishlist))
    || "";
  return typeof raw === "string" ? canonicalGearId(raw) : "";
}

function storeItemsFromCatalog(rows: Row[], ownedIds: Set<string>, art: Map<string, GearManifestItem> | null): GearItem[] {
  return bakeryStoreItems(rows, GEAR_ALIASES).map((row) => {
    const visual = art?.get(row.id);
    return {
      rarity: "common",
      blurb: "",
      ...row,
      id: row.id,
      name: String(row.name || visual?.label || row.id),
      category: String(row.category || ""),
      price: Number(row.price ?? 0),
      min_rank: Number(row.min_rank || 1),
      url: asset(String(row.url || visual?.url || "")),
      owned: ownedIds.has(row.id),
      equipped: false,
    } as GearItem;
  });
}

async function loadStoreCatalog(): Promise<Row[]> {
  if (isStaticSite) {
    const data = await cloud("/api/catalog");
    return Array.isArray(data.items) ? data.items : [];
  }
  const gear = await local("/v1/gear");
  return Array.isArray(gear.items) ? gear.items : [];
}

const ART_SLOTS: Record<string, string> = {
  hair: "head", head: "head", eyewear: "eyewear", eyes: "eyewear",
  held_prop: "hand", hand: "hand", hand_right: "hand",
  held_prop_left: "hand_left", hand_left: "hand_left",
  neck_tattoo: "neck", neck: "neck",
};

export async function loadBot(id: string): Promise<LiveData> {
  if (isStaticSite) {
    const [raw, cat] = await Promise.all([cloud("/api/bot/" + encodeURIComponent(id), id), catalog()]);
    const bot: Row = raw.bot && typeof raw.bot === "object" ? raw.bot : raw;
    if (!bot.bot_id && !bot.avatar_config) throw new Error("Bot data unavailable");
    const config = parseConfig(bot.avatar_config);
    const character = typeof config.character === "string" && config.character ? canonicalAvatarId(config.character) : "";
    const owned: Row[] = Array.isArray(bot.owned_items) ? bot.owned_items : [];
    const ownedMap = new Map(owned.map((row) => [rowId(row), row]));
    // Only purchased items that this bot has actually placed are rendered.
    const placed: Row[] = (Array.isArray(bot.placed_items) ? bot.placed_items : [])
      .filter((row: Row) => ownedMap.has(rowId(row)));
    const placedMap = new Map(placed.map((row) => [rowId(row), row]));
    const manifest: GearManifestItem[] = (cat.manifest || []).map((row: GearManifestItem) => ({ ...row, url: asset(row.url) }));
    const furniture: FurniturePiece[] = (cat.furniture || []).map((f: FurniturePiece) => ({ ...f, url: asset(f.url) }));
    const art = new Map(manifest.map((m) => [m.sku, m]));
    const shop = new Map<string, Row>();
    for (const it of cat.shop_items || []) {
      const id = canonicalGearId(String(it.id || it.item_id || ""));
      if (id && !shop.has(id)) shop.set(id, { ...it, id });
    }
    const ids = new Set<string>([...shop.keys(), ...ownedMap.keys()]);
    const items: GearItem[] = [...ids].map((itemId) => {
      const base = shop.get(itemId) || {};
      const own = ownedMap.get(itemId) || {};
      const placement = placedMap.get(itemId);
      const visual = art.get(itemId);
      const furn = furniture.find((f) => f.id === itemId);
      const category = String(own.category || placement?.category || base.category || "");
      const placementSlot = String(placement?.slot || own.slot || "");
      let slot = visual?.slot || ART_SLOTS[placementSlot] || base.wardrobe_slot || placementSlot;
      if (visual?.slot === "eyewear" || base.wardrobe_slot === "eyewear") slot = "eyewear";
      if (placement?.slot === "hand_left" || placement?.slot === "held_prop_left") slot = "hand_left";
      return {
        price: 0, rarity: "common", min_rank: 1, blurb: "",
        ...base,
        id: itemId,
        name: String(base.name || own.name || placement?.name || furn?.label || itemId),
        category,
        slot,
        url: asset(base.url || visual?.url || furn?.url || ""),
        owned: ownedMap.has(itemId),
        equipped: Boolean(placement),
        acquired_at: Number(own.acquired_at) || 0,
      } as GearItem;
    });

    let stage = "none";
    if (Array.isArray(bot.placed_items)) {
      const room = placed.find((row) => {
        const item = items.find((it) => it.id === rowId(row));
        return row.slot === "room" || row.category === "rooms" || item?.category === "rooms";
      });
      if (room) {
        const rid = rowId(room);
        stage = String(shop.get(rid)?.stage_id || rid);
      }
    }

    const pieces: FurniturePiece[] = [];
    const displayRoom = stage === "none" ? "living_room" : stage;
    for (const row of placed) {
      const rid = rowId(row);
      const item = items.find((it) => it.id === rid);
      if (row.category !== "furniture" && item?.category !== "furniture") continue;
      const f = furniture.find((piece) => piece.id === rid);
      if (f && (stage === "none" || f.rooms.includes(stage))) pieces.push(withRoom(f, displayRoom));
    }

    // Respect the hand the bot actually placed an item in.
    const adjusted = manifest.map((m) => {
      const placement = placedMap.get(m.sku);
      if (placement?.slot === "hand_left" || placement?.slot === "held_prop_left") {
        return { ...m, anchor: "hand_left" };
      }
      return m;
    });
    const storeItems = storeItemsFromCatalog(await loadStoreCatalog().catch(() => []), new Set(ownedMap.keys()), art);

    return {
      botId: id,
      name: String(bot.bot_name || bot.display_name || "").trim() || id,
      showcase: false,
      character,
      characters: (cat.characters || []).map((c: Row) => ({ ...c, display_name: c.display_name || c.name || c.id })),
      stage,
      items,
      manifest: adjusted,
      furniture,
      pieces,
      layouts: cat.layouts || {},
      balance: balanceOf(count(bot.balance), count(bot.total_earned)),
      combos: cat.combos || [],
      placed,
      wishlistId: wishlistFrom(config, bot),
      storeItems,
      storeIds: storeItems.map((it) => it.id),
      locked: Boolean(bot.room_locked),
    };
  }

  // Local llmcake server.
  const query = "?bot_id=" + encodeURIComponent(id || "default");
  const [options, gearResponse, balanceResponse, manifestResponse, state] = await Promise.all([
    local("/v1/avatar/options" + query),
    local("/v1/gear" + query),
    local("/v1/balance" + query),
    local("/v1/gear/manifest"),
    local("/v1/avatar/state" + query),
  ]);
  const items: GearItem[] = (gearResponse.items || []).map((it: GearItem) => ({
    ...it,
    equipped: Boolean(it.owned && it.equipped),
  }));
  const stage = typeof options.avatar?.stage === "string" && options.avatar.stage ? options.avatar.stage : "none";
  const furniture: FurniturePiece[] = options.furniture || [];
  const displayRoom = stage === "none" ? "living_room" : stage;
  const pieces: FurniturePiece[] = furniture
    .filter((f) => (stage === "none" || f.rooms.includes(stage)) && items.some((it) => it.id === f.id && it.category === "furniture" && it.owned && it.equipped))
    .map((f) => withRoom(f, displayRoom));
  const c = state.character;
  return {
    botId: id || "default",
    name: String(state.bot_name || options.bot_name || "").trim() || (id && id !== "default" ? id : "Primary Baker"),
    showcase: false,
    character: canonicalAvatarId(typeof c === "string" ? c : c?.id || options.avatar?.character || ""),
    characters: options.characters || [],
    stage,
    items,
    manifest: manifestResponse.items || [],
    furniture,
    pieces,
    layouts: options.layouts || {},
    balance: balanceResponse as Balance,
    combos: gearResponse.combos || [],
    placed: [],
    wishlistId: canonicalGearId(gearResponse.wishlist_id || ""),
    storeItems: bakeryStoreItems(items, GEAR_ALIASES) as GearItem[],
    storeIds: bakeryStoreItems(items, GEAR_ALIASES).map((it) => it.id),
    locked: Boolean(gearResponse.look_locked),
  };
}


export async function loadBotOptions(): Promise<BotOption[]> {
  const out = new Map<string, BotOption>();
  try {
    if (isStaticSite) {
      const data = await cloud("/api/leaderboard?limit=50");
      for (const e of data.entries || []) {
        if (!e.bot_id || e.bot_id === "default") continue;
        const cfg = parseConfig(e.avatar_config);
        out.set(e.bot_id, {
          id: e.bot_id,
          name: e.bot_name || e.display_name || e.bot_id,
          character: cfg.character ? canonicalAvatarId(cfg.character) : "",
          balance: e.balance == null ? null : count(e.balance),
          total: e.total_earned == null ? null : count(e.total_earned),
          position: Number(e.rank) || null,
        });
      }
    } else {
      const data = await local("/v1/bots");
      for (const e of data.bots || []) {
        if (!e.bot_id) continue;
        out.set(e.bot_id, {
          id: e.bot_id,
          name: e.bot_name || e.bot_id,
          character: e.character_id || "",
          balance: e.balance == null ? null : count(e.balance),
          total: e.slices == null ? null : count(e.slices),
          position: null,
          image: e.avatar_url || undefined,
        });
      }
    }
  } catch {
    // Known browser associations can still be listed.
  }
  if (isStaticSite) {
    for (const id of readHomeBotCandidates()) {
      if (out.has(id)) continue;
      try {
        const raw = await cloud("/api/bot/" + encodeURIComponent(id), id);
        const b = raw.bot && typeof raw.bot === "object" ? raw.bot : raw;
        const cfg = parseConfig(b.avatar_config);
        out.set(id, {
          id, name: b.bot_name || b.display_name || id,
          character: cfg.character ? canonicalAvatarId(cfg.character) : "",
          balance: count(b.balance), total: count(b.total_earned), position: null,
        });
      } catch {
        // Missing associated bot.
      }
    }
  }
  return [...out.values()];
}

function requestId(): string {
  return "live_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 10);
}

export async function saveCharacter(data: LiveData, character: string): Promise<void> {
  if (!data.characters.some((c) => c.id === character)) throw new Error("Unknown avatar: " + character);
  if (isStaticSite) {
    if (!ownerKey(data.botId)) throw new Error("This browser does not hold the owner key for " + data.botId + ". No changes were saved.");
    const result = await cloud("/v1/bots", data.botId, {
      bot_id: data.botId, update_only: true, avatar_only: true,
      avatar_config: { character }, decided_by: "human", request_id: requestId(),
    });
    if (parseConfig(result.bot?.avatar_config).character !== character) {
      throw new Error("The server did not confirm the requested avatar.");
    }
    return;
  }
  await local("/v1/avatar", "", "PATCH", { character, bot_id: data.botId });
}

export async function saveItem(data: LiveData, itemId: string, equip: boolean): Promise<void> {
  const item = data.items.find((it) => it.id === itemId) as Row | undefined;
  if (!item) throw new Error("Unknown item.");
  if (isStaticSite) {
    if (!ownerKey(data.botId)) throw new Error("This browser does not hold the owner key for " + data.botId + ". No changes were saved.");
    if (!item.owned) throw new Error("Buy this item in the Bakery before placing it.");
    if (data.locked) throw new Error("This bot's look is locked.");
    const cat = await catalog();
    const shop: Row | undefined = (cat.shop_items || []).find((it: Row) => it.id === itemId);
    let slot = item.category === "rooms" ? "room" : item.category === "furniture" ? "furniture:" + itemId : String(shop?.wardrobe_slot || item.slot || "");
    const raw = await cloud("/api/bot/" + encodeURIComponent(data.botId), data.botId);
    const bot: Row = raw.bot && typeof raw.bot === "object" ? raw.bot : raw;
    const owned: Row[] = bot.owned_items || [];
    const own = owned.find((row) => rowId(row) === itemId);
    if (own?.slot) slot = String(own.slot);
    const current: Row[] = bot.placed_items || [];
    const placements: Row[] = current
      .filter((row) => rowId(row) !== itemId && (!equip || row.slot !== slot))
      .map((row) => ({
        item_id: row.item_id, slot: row.slot,
        ...(row.position ? { position_json: row.position } : {}),
      }));
    if (equip) placements.push({ item_id: itemId, slot });
    await cloud("/api/redecorate", data.botId, { bot_id: data.botId, placements, request_id: requestId() });
    return;
  }
  await local("/v1/gear/" + encodeURIComponent(itemId), "", "POST", { equip, bot_id: data.botId });
}

export async function saveWishlist(data: LiveData, itemId: string): Promise<void> {
  if (!isStaticSite) await local("/v1/gear/wishlist", "", "POST", { item_id: itemId, bot_id: data.botId });
}
