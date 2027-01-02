export function bakeryStoreId(
  item: { id?: string; item_id?: string } | null | undefined,
  aliases?: Record<string, string>,
): string

export function isBakeryStoreItem(
  item: { id?: string; item_id?: string; active?: boolean | number } | null | undefined,
): boolean

export function bakeryStoreItems<T extends { id?: string; item_id?: string; name?: string; label?: string; price?: number; cost?: number; min_rank?: number; active?: boolean | number }>(
  rows: readonly T[] | null | undefined,
  aliases?: Record<string, string>,
): Array<T & { id: string; item_id: string; name: string; price: number; cost: number; min_rank: number }>
