import type { GearItem, GearManifestItem } from "@/adapters/api";
import { canonicalGearId } from "@/domain/gearAliases";

export const SHOP_PREVIEW_COUNT = 5;

function realUrl(url: string | undefined): url is string {
  return Boolean(url && url.trim() && !/fallback|placeholder|missing/i.test(url));
}

// Only items with artwork that renders both on the card and on the avatar.
export function hasShopArt(item: GearItem, manifest: GearManifestItem[]): boolean {
  if (!item || !item.id || !realUrl(item.url)) return false;
  const id = canonicalGearId(item.id);
  if (item.category === "rooms" || item.category === "furniture") {
    return /\/stages\//.test(item.url);
  }
  return manifest.some((row) => realUrl(row.url) && (row.sku === item.id || canonicalGearId(row.sku) === id));
}

export function shuffledShopIds(items: GearItem[], random: () => number = Math.random): string[] {
  const ids = [...new Set(items.map((item) => canonicalGearId(item.id)))];
  for (let i = ids.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [ids[i], ids[j]] = [ids[j], ids[i]];
  }
  return ids;
}
