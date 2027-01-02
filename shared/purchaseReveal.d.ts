export const SEEN_REVEAL_PREFIX: string;
export function seenRevealKey(botId: string): string;
export function purchaseRowId(row: unknown): string;
export function purchaseItemId(row: unknown): string;
export function purchaseDecidedBy(row: unknown): string;
export function isBotPurchase(row: unknown): boolean;
export function readSeenReveals(storage: Pick<Storage, "getItem">, botId: string): string[];
export function writeSeenReveals(storage: Pick<Storage, "setItem">, botId: string, ids: string[]): void;
export function markRevealSeen(storage: Pick<Storage, "getItem" | "setItem">, botId: string, purchaseId: string): string[];
export function unseenBotPurchases(purchases: unknown[], seenIds: string[]): Array<Record<string, unknown>>;
export function purchasesFromLedger(ledger: unknown[]): Array<Record<string, unknown>>;
export function revealCopy(botName: string, itemName: string): string;
export function lookupRevealItem(
  items: unknown[],
  itemId: string,
  fallbackName?: string,
): { id: string; name: string; url: string };
export function revealAssetBase(baseUrl: string): string;
