export const SLICES_PER_CAKE: number
export const PILE_CAP: number
export const MAX_PILES: number
export const MAX_SLICES_ON_CAKE: number
export const CAKE_FLAVORS: string[]

export type CakePileItem = {
  kind: 'cake' | 'slice'
  flavor: string
  index: number
  jitter: number
}

export type CakePile = {
  items: CakePileItem[]
  left: number
  bottom: number
}

export function hashSeed(text: string): number
export function ownedPileCounts(balance: number, slicesPerCake?: number): {
  wallet: number
  cakes: number
  slices: number
  slicesPerCake: number
}
export function flavorFor(botId: string, index: number): string
export function itemJitter(botId: string, index: number): number
export function choosePileSpots(
  botId: string,
  room: string,
  furniture: unknown,
  layout: unknown,
  count: number,
  heights?: number[],
  occupied?: unknown,
): { left: number; bottom: number }[]
export function buildCakePiles(input?: {
  balance?: number
  slicesPerCake?: number
  botId?: string
  room?: string
  furniture?: unknown
  layout?: unknown
  occupied?: unknown
}): CakePile[]
