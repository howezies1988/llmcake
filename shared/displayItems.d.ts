export type DisplayItem = {
  id: string;
  name: string;
  category: string;
  slot?: string;
  anchor?: string;
  owned?: boolean;
  equipped?: boolean;
  acquired_at?: number;
  stage_id?: string | null;
};
export const DISPLAY_SLOTS: string[];
export function displaySlotOf(item: Partial<DisplayItem> | null | undefined): string;
export function chooseDisplayItem<T>(items: readonly T[]): T | null;
export function resolveDisplayItems<T extends object>(items: readonly T[], cleared?: Record<string, boolean>): Record<string, T>;
export function displayItemStatus(bot: unknown, itemId: string): string;
export function displayItemCopy(status: string, item: { category?: string; name?: string; id?: string; item_id?: string } | null | undefined, botName?: string, locked?: boolean): string;
