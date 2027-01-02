export function canonicalStoreId(id: unknown, aliases?: Record<string, string>): string

export function pickWishlistTarget<T extends { id?: string; owned?: boolean }>(
  items: readonly T[] | null | undefined,
  wishlistId: unknown,
  options?: {
    aliases?: Record<string, string>
    storeIds?: readonly string[] | null
  },
): { item: T | null; pinned: boolean }
