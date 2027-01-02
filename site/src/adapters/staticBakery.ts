// Static-hosting data source for the landing page (GitHub Pages).
// Mirrors the Vue bakery's browser-local ledger and wardrobe so the public
// landing page shows the visitor's own cake without any server.
import type {
  AvatarCharacter,
  Balance,
  Claim,
  FurniturePiece,
  GearItem,
  GearManifestItem,
  GearResponse,
} from "@/adapters/api";
import { bakeryStaticAsset, staticCatalogUrl } from "@/lib/utils";

const LEDGER_KEY = "llmcake.publicLedger.v1";
import { canonicalGearId } from "@/domain/gearAliases";
import { canonicalAvatarId } from "@/domain/avatarAliases";

const WARDROBE_KEY = "llmcake.publicWardrobe.v1";
const SLICES_PER_CAKE = 7;

const RANKS = [
  { rank: 1, title: "Crumb Rookie", min: 0 },
  { rank: 2, title: "Batter Apprentice", min: 5 },
  { rank: 3, title: "Frosting Artisan", min: 15 },
  { rank: 4, title: "Pastry Architect", min: 35 },
  { rank: 5, title: "Master Patissier", min: 75 },
  { rank: 6, title: "Grand Cake Visionary", min: 150 },
];

const ROOM_ITEM_TO_STAGE: Record<string, string> = {
  "room-living": "living_room",
  "room-kitchen": "kitchen",
  "room-bedroom": "bedroom",
  "room-bathroom": "bathroom",
};

type LedgerClaim = {
  id?: string;
  seq?: number;
  created_unix_ms?: number;
  cake_name?: string;
  size_label?: string;
  bot_id?: string;
  bot_name?: string;
};

type WardrobeBot = {
  owned?: string[];
  equipped?: string[];
  spent?: number;
  wishlist?: string;
  character?: string;
  stage?: string;
  mode?: string;
  purchases?: Array<{ id: string; itemId: string; summary?: string; cost: number; decidedBy: string; ts: number }>;
};

type Catalog = {
  characters?: Array<AvatarCharacter & { name?: string; portrait_url?: string }>;
  stages?: Array<{ id: string; label: string; url?: string }>;
  furniture?: FurniturePiece[];
  layouts?: Record<string, { avatar?: { left?: number; bottom_y?: number } }>;
  manifest?: GearManifestItem[];
  shop_items?: Array<GearItem & { stage_id?: string; wardrobe_slot?: string }>;
  combos?: GearResponse["combos"];
};

let catalogPromise: Promise<Catalog> | null = null;

function loadCatalog(): Promise<Catalog> {
  if (!catalogPromise) {
    catalogPromise = fetch(bakeryStaticAsset("wardrobe-catalog.json"), { headers: { Accept: "application/json" } })
      .then((r) => (r.ok ? (r.json() as Promise<Catalog>) : {}))
      .catch(() => ({}));
  }
  return catalogPromise;
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as T;
    return parsed && typeof parsed === "object" ? parsed : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage may be unavailable (private mode); the page still renders.
  }
}

function ledgerClaims(): LedgerClaim[] {
  const doc = readJson<{ claims?: LedgerClaim[] }>(LEDGER_KEY, {});
  return Array.isArray(doc.claims) ? doc.claims : [];
}

function wardrobeDoc(): { v: number; bots: Record<string, WardrobeBot> } {
  const doc = readJson<{ v: number; bots: Record<string, WardrobeBot> }>(WARDROBE_KEY, { v: 1, bots: {} });
  if (!doc.bots || typeof doc.bots !== "object") doc.bots = {};
  // Saved public wardrobes may still hold legacy gear ids (renamed SKUs) and
  // legacy avatar ids (the old -voxel names). Map them onto the current ids.
  for (const bot of Object.values(doc.bots)) {
    if (!bot || typeof bot !== "object") continue;
    if (Array.isArray(bot.owned)) bot.owned = Array.from(new Set(bot.owned.map((id) => canonicalGearId(id))));
    if (Array.isArray(bot.equipped)) bot.equipped = Array.from(new Set(bot.equipped.map((id) => canonicalGearId(id))));
    if (typeof bot.wishlist === "string" && bot.wishlist) bot.wishlist = canonicalGearId(bot.wishlist);
    if (typeof bot.character === "string" && bot.character) bot.character = canonicalAvatarId(bot.character);
  }
  return doc;
}

function normalizeBotId(botId: string | undefined) {
  const cleaned = String(botId || "").trim().toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "");
  return cleaned || "default";
}

function defaultCharForBot(botId: string, characters: Array<{ id: string }>) {
  if (!characters.length) return "bacondude";
  let hash = 0;
  for (let i = 0; i < botId.length; i += 1) hash = (hash * 31 + botId.charCodeAt(i)) >>> 0;
  return characters[hash % characters.length].id;
}

/** The landing page previews the bot with the most slices in this browser. */
function featuredBotId(): string {
  const counts = new Map<string, number>();
  for (const c of ledgerClaims()) {
    const id = normalizeBotId(c.bot_id);
    counts.set(id, (counts.get(id) || 0) + 1);
  }
  let best = "default";
  let bestN = -1;
  for (const [id, n] of counts) {
    if (n > bestN || (n === bestN && id < best)) {
      best = id;
      bestN = n;
    }
  }
  return best;
}

function botWardrobe(doc: { bots: Record<string, WardrobeBot> }, botId: string, characters: Array<{ id: string }>) {
  if (!doc.bots[botId]) {
    doc.bots[botId] = {
      owned: [],
      equipped: [],
      spent: 0,
      wishlist: "",
      character: defaultCharForBot(botId, characters),
      stage: "none",
      mode: "agent_led",
      purchases: [],
    };
  }
  const bot = doc.bots[botId];
  if (bot.mode !== "human_override") bot.mode = "agent_led";
  if (!Array.isArray(bot.purchases) || bot.purchases.length === 0) {
    const owned = Array.isArray(bot.owned) ? bot.owned : [];
    bot.purchases = owned.map((id, i) => ({
      id: `legacy-${id}-${i}`,
      itemId: id,
      cost: i === 0 ? Number(bot.spent) || 0 : 0,
      decidedBy: "human",
      ts: 0,
    }));
  }
  return bot;
}

function computeRank(slices: number) {
  let current = RANKS[0];
  let nextMin = RANKS[1].min;
  for (let i = 0; i < RANKS.length; i += 1) {
    if (slices >= RANKS[i].min) {
      current = RANKS[i];
      nextMin = i + 1 < RANKS.length ? RANKS[i + 1].min : RANKS[i].min;
    }
  }
  return { rank: current.rank, title: current.title, nextMin };
}

export async function staticBalance(): Promise<Balance> {
  const claims = ledgerClaims();
  const doc = wardrobeDoc();
  let spent = 0;
  for (const bot of Object.values(doc.bots)) spent += Number(bot.spent) || 0;
  const slices = claims.length;
  const { rank, title, nextMin } = computeRank(slices);
  return {
    slices,
    spent,
    balance: Math.max(0, slices - spent),
    slices_per_cake: SLICES_PER_CAKE,
    full_cakes: Math.floor(slices / SLICES_PER_CAKE),
    cake_progress: slices % SLICES_PER_CAKE,
    baker_rank: rank,
    baker_rank_title: title,
    next_rank_slices: nextMin,
  };
}

export async function staticGear(): Promise<GearResponse> {
  const cat = await loadCatalog();
  const doc = wardrobeDoc();
  const bot = botWardrobe(doc, featuredBotId(), cat.characters || []);
  const owned = new Set(bot.owned || []);
  const equipped = new Set(bot.equipped || []);
  const items = (cat.shop_items || []).map((it) => ({
    ...it,
    url: staticCatalogUrl(it.url),
    owned: owned.has(it.id),
    equipped: equipped.has(it.id),
  }));
  return {
    items,
    wishlist_id: bot.wishlist || "",
    treats: [],
    combos: Array.isArray(cat.combos) ? cat.combos : [],
    control_mode: bot.mode === "human_override" ? "human_override" : "agent_led",
    purchases: bot.purchases || [],
  };
}

export async function staticGearManifest(): Promise<GearManifestItem[]> {
  const cat = await loadCatalog();
  return (cat.manifest || []).map((row) => ({ ...row, url: staticCatalogUrl(row.url) }));
}

export async function staticAvatarOptions(): Promise<{
  avatar: Record<string, unknown>;
  characters: AvatarCharacter[];
  furniture: FurniturePiece[];
  layouts: Record<string, { avatar?: { left?: number; bottom_y?: number } }>;
}> {
  const cat = await loadCatalog();
  const doc = wardrobeDoc();
  const characters = cat.characters || [];
  const bot = botWardrobe(doc, featuredBotId(), characters);
  const owned = new Set(bot.owned || []);
  const equipped = new Set(bot.equipped || []);
  const shop = new Map((cat.shop_items || []).map((it) => [it.id, it]));
  const equippedItems: Record<string, string> = {
    hair: "",
    eyewear: "",
    neck_tattoo: "",
    clothing: "",
    held_prop: "",
    held_prop_left: "",
    bottoms: "",
  };
  for (const id of equipped) {
    const it = shop.get(id);
    if (it && it.wardrobe_slot && Object.prototype.hasOwnProperty.call(equippedItems, it.wardrobe_slot)) {
      equippedItems[it.wardrobe_slot] = id;
    }
  }
  let stage = bot.stage && bot.stage !== "none" ? bot.stage : "none";
  if (stage !== "none") {
    const roomItem = Object.entries(ROOM_ITEM_TO_STAGE).find(([, s]) => s === stage)?.[0];
    if (roomItem && !owned.has(roomItem)) stage = "none";
  }
  // Showcase: visitors who have not unlocked a room still see a furnished
  // Bakery Stage example instead of an empty grid.
  if (stage === "none") stage = "living_room";
  return {
    avatar: {
      character: bot.character || defaultCharForBot(featuredBotId(), characters),
      stage,
      equipped_items: equippedItems,
    },
    characters: characters.map((c) => ({ ...c, display_name: c.display_name || c.name || c.id })),
    furniture: (cat.furniture || []).map((f) => ({ ...f, url: staticCatalogUrl(f.url) })),
    layouts: cat.layouts || {},
  };
}

export async function staticFeed(): Promise<Claim[]> {
  const claims = [...ledgerClaims()].sort(
    (a, b) => (Number(b.seq) || 0) - (Number(a.seq) || 0) || (Number(b.created_unix_ms) || 0) - (Number(a.created_unix_ms) || 0),
  );
  return claims.slice(0, 8).map((c, i) => ({
    id: c.id || String(c.seq ?? i),
    cake_name: c.cake_name || "cake",
    size_label: c.size_label || "A slice",
    created_unix_ms: Number(c.created_unix_ms) || 0,
    bot_name: c.bot_name || c.bot_id || "",
  })) as Claim[];
}

export async function staticPostGear(id: string, equip: boolean) {
  id = canonicalGearId(id);
  const cat = await loadCatalog();
  const shopItems = cat.shop_items || [];
  const item = shopItems.find((it) => it.id === id);
  if (!item) return { ok: false, insufficient: false, rankLocked: false, reason: "" };
  const bal = await staticBalance();
  const doc = wardrobeDoc();
  const botId = featuredBotId();
  const bot = botWardrobe(doc, botId, cat.characters || []);
  const owned = new Set(bot.owned || []);
  const eq = new Set(bot.equipped || []);
  if (!owned.has(id)) {
    if (bot.mode !== "human_override") {
      return { ok: false, insufficient: false, rankLocked: false, reason: "Ask your bot to choose an item, or switch to picking items yourself." };
    }
    const price = Number(item.price) || 0;
    if ((item.min_rank || 1) > bal.baker_rank) {
      return { ok: false, insufficient: false, rankLocked: true, reason: `Baker Rank ${item.min_rank} required` };
    }
    if (bal.balance < price) return { ok: false, insufficient: true, rankLocked: false, reason: "" };
    owned.add(id);
    bot.spent = (Number(bot.spent) || 0) + price;
    bot.owned = Array.from(owned);
    bot.purchases = [...(bot.purchases || []), { id: id + "-" + Date.now(), itemId: id, summary: item.name || id, cost: price, decidedBy: "human", ts: Date.now() }];
  }
  if (item.stage_id) {
    bot.stage = equip ? item.stage_id : "none";
    if (equip) eq.add(id);
    else eq.delete(id);
    for (const other of shopItems) {
      if (other.stage_id && other.id !== id) eq.delete(other.id);
    }
  } else if (equip) {
    for (const existing of Array.from(eq)) {
      const other = shopItems.find((it) => it.id === existing);
      if (other && other.wardrobe_slot && other.wardrobe_slot === item.wardrobe_slot) eq.delete(existing);
    }
    eq.add(id);
  } else {
    eq.delete(id);
  }
  bot.equipped = Array.from(eq);
  writeJson(WARDROBE_KEY, doc);
  return { ok: true, insufficient: false, rankLocked: false, reason: "" };
}

export async function staticPatchAvatar(patch: Record<string, unknown>) {
  const cat = await loadCatalog();
  const doc = wardrobeDoc();
  const bot = botWardrobe(doc, featuredBotId(), cat.characters || []);
  if (typeof patch.character === "string" && patch.character.trim()) bot.character = patch.character.trim();
  if (typeof patch.stage === "string") bot.stage = patch.stage;
  writeJson(WARDROBE_KEY, doc);
  return true;
}

export async function staticPostWishlist(itemId: string) {
  const cat = await loadCatalog();
  const doc = wardrobeDoc();
  const bot = botWardrobe(doc, featuredBotId(), cat.characters || []);
  bot.wishlist = bot.wishlist === itemId ? "" : String(itemId || "");
  writeJson(WARDROBE_KEY, doc);
  return { ok: true, wishlist_id: bot.wishlist };
}

export function staticSetControlMode(mode: string) {
  const doc = wardrobeDoc();
  const bot = botWardrobe(doc, featuredBotId(), []);
  bot.mode = mode === "human_override" ? "human_override" : "agent_led";
  writeJson(WARDROBE_KEY, doc);
  return { ok: true, control_mode: bot.mode };
}

