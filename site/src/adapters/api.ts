import type { GearCombo } from "@/domain/combos";

export type Balance = {
  slices: number;
  spent: number;
  balance: number;
  slices_per_cake: number;
  full_cakes: number;
  cake_progress: number;
  baker_rank: number;
  baker_rank_title: string;
  next_rank_slices: number;
};

export type GearItem = {
  id: string;
  name: string;
  price: number;
  cost?: number;
  rarity: string;
  category: string;
  min_rank: number;
  blurb: string;
  url?: string;
  owned: boolean;
  equipped: boolean;
};

export type Treat = {
  id: string;
  name: string;
  active: boolean;
  expires_unix_ms?: number;
};

export type { GearCombo };

export type GearResponse = {
  items: GearItem[];
  wishlist_id: string;
  treats: Treat[];
  combos: GearCombo[];
};

export type Claim = {
  id: string;
  cake_name: string;
  size_label: string;
  created_unix_ms: number;
};

export type Feed = {
  claims: Claim[];
};

async function readJson(response: Response) {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

export async function getBalance(): Promise<Balance> {
  const response = await fetch("/v1/balance", { headers: { Accept: "application/json" } });
  if (!response.ok) throw new Error("balance");
  const body = await readJson(response);
  if (!body || typeof body.balance !== "number") throw new Error("balance");
  return body as Balance;
}

export type GearCatalog = {
  items: Array<GearItem & { slot?: string }>;
  slots: string[];
  palette: { skin: string[]; hair: string[]; bg: string[] };
  slot_items: Record<string, string[]>;
};

export async function getGearCatalog(): Promise<GearCatalog> {
  const response = await fetch("/v1/gear/catalog", { headers: { Accept: "application/json" } });
  if (!response.ok) throw new Error("catalog");
  const body = await readJson(response);
  if (!body || !Array.isArray(body.items)) throw new Error("catalog");
  return body as GearCatalog;
}

export type GearManifestItem = {
  sku: string;
  label: string;
  slot: string;
  url: string;
  scale: number;
  offset_x: number;
  offset_y: number;
  rotation_deg: number;
};

export async function getGearManifest(): Promise<{ version: number; items: GearManifestItem[] }> {
  const response = await fetch("/v1/gear/manifest", { headers: { Accept: "application/json" } });
  if (!response.ok) throw new Error("manifest");
  const body = await readJson(response);
  if (!body || !Array.isArray(body.items)) throw new Error("manifest");
  return body as { version: number; items: GearManifestItem[] };
}

export async function getGear(): Promise<GearResponse> {
  const response = await fetch("/v1/gear", { headers: { Accept: "application/json" } });
  if (!response.ok) throw new Error("gear");
  const body = await readJson(response);
  if (!body || !Array.isArray(body.items)) throw new Error("gear");
  return {
    items: body.items as GearItem[],
    wishlist_id: typeof body.wishlist_id === "string" ? body.wishlist_id : "",
    treats: Array.isArray(body.treats) ? (body.treats as Treat[]) : [],
    combos: Array.isArray(body.combos) ? (body.combos as GearCombo[]) : [],
  };
}

export async function postGear(
  id: string,
  equip: boolean,
): Promise<{ ok: boolean; insufficient: boolean; rankLocked: boolean; reason: string }> {
  const response = await fetch(`/v1/gear/${encodeURIComponent(id)}`, {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({ equip }),
  });
  if (response.status === 409) {
    const body = await readJson(response);
    return {
      ok: false,
      insufficient: false,
      rankLocked: true,
      reason: body && typeof body.reason === "string" ? body.reason : "Baker Rank too low",
    };
  }
  if (response.status === 422) {
    const body = await readJson(response);
    return {
      ok: false,
      insufficient: Boolean(body && body.error === "insufficient"),
      rankLocked: false,
      reason: "",
    };
  }
  if (!response.ok) return { ok: false, insufficient: false, rankLocked: false, reason: "" };
  return { ok: true, insufficient: false, rankLocked: false, reason: "" };
}

export async function postWishlist(itemId: string): Promise<{ ok: boolean; wishlist_id: string }> {
  const response = await fetch("/v1/gear/wishlist", {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({ item_id: itemId }),
  });
  if (!response.ok) return { ok: false, wishlist_id: "" };
  const body = await readJson(response);
  return {
    ok: true,
    wishlist_id: body && typeof body.wishlist_id === "string" ? body.wishlist_id : "",
  };
}

export type AvatarClip = {
  frames: number;
  frame_width: number;
  frame_height: number;
  duration_ms: number;
  loop: boolean;
};

export type AvatarAnimations = {
  idle?: AvatarClip;
  celebrate?: AvatarClip;
  floss?: AvatarClip;
  shuffle?: AvatarClip;
  victory?: AvatarClip;
};

export type AvatarAnchorNudge = {
  dx?: number;
  dy?: number;
  scale?: number;
  x?: number;
  y?: number;
};

export type AvatarBounds = {
  min_x: number;
  max_x: number;
  min_y: number;
  max_y: number;
  width_ratio: number;
  height_ratio: number;
  center_x: number;
};

export type AvatarCharacter = {
  id: string;
  display_name: string;
  animations?: AvatarAnimations;
  anchor_offsets?: Record<string, AvatarAnchorNudge>;
  bounds?: AvatarBounds;
  bounds_source?: string;
};

export type FurnitureSlot = {
  left: number;
  top: number;
  width: number;
  height: number;
  bottom_y?: number;
  anchor: string;
  z: number;
};

export type FurniturePiece = {
  id: string;
  label?: string;
  url: string;
  width: number;
  height: number;
  rooms: string[];
  x: number;
  y: number;
  fixture?: boolean;
  slots?: Record<string, FurnitureSlot>;
};

export async function getAvatarOptions(): Promise<{
  avatar: Record<string, unknown>;
  characters: AvatarCharacter[];
  furniture: FurniturePiece[];
  layouts: Record<string, { avatar?: { left?: number; bottom_y?: number } }>;
}> {
  const response = await fetch("/v1/avatar/options", { headers: { Accept: "application/json" } });
  if (!response.ok) throw new Error("avatar");
  const body = await readJson(response);
  if (!body || typeof body.avatar !== "object" || body.avatar === null) throw new Error("avatar");
  const characters = Array.isArray(body.characters) ? (body.characters as AvatarCharacter[]) : [];
  const furniture = Array.isArray(body.furniture) ? (body.furniture as FurniturePiece[]) : [];
  const layouts = body.layouts && typeof body.layouts === "object" ? (body.layouts as Record<string, { avatar?: { left?: number; bottom_y?: number } }>) : {};
  return { avatar: body.avatar as Record<string, unknown>, characters, furniture, layouts };
}

export async function patchAvatar(avatar: Record<string, unknown>): Promise<boolean> {
  const response = await fetch("/v1/avatar", {
    method: "PATCH",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify(avatar),
  });
  return response.ok;
}

export async function getFeed(): Promise<Claim[]> {
  const response = await fetch("/v1/feed?limit=8&order=desc", { headers: { Accept: "application/json" } });
  if (!response.ok) throw new Error("feed");
  const body = await readJson(response);
  if (!body || !Array.isArray(body.claims)) throw new Error("feed");
  return body.claims as Claim[];
}
