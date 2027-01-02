export const ARCADE_SPRITE: { width: number; height: number };
export const STAGE_ASPECT: number;
export const SUGAR_CRYPT_SLICES: number;
export const CRUMB_ZERO_SLICES: number;

export type ArcadeBox = {
  id?: string;
  left: number;
  top: number;
  width: number;
  height: number;
  bottom?: number;
  spot?: string;
};

export function unlockedCountFromCartridges(cartridges: { unlocked?: boolean }[] | null | undefined): number;
export function unlockedCountFromLifetime(slices: unknown): number;
export function machineSize(room: string): { width: number; height: number };
export function floorLine(room: string, layout?: { datums?: { floor_y?: number } } | null): number;
export function pieceBox(piece: unknown, room: string): ArcadeBox | null;
export function characterStandBox(room: string, layout?: { avatar?: { left?: number; bottom_y?: number } } | null): ArcadeBox;
export function stageControlBox(): ArcadeBox;
export function occupiedBoxes(room: string, layout: unknown, pieces: unknown[], extraBoxes?: ArcadeBox[]): ArcadeBox[];
export function candidateSpots(room: string, layout?: unknown): ArcadeBox[];
export function spotIsFree(spot: ArcadeBox, occupied: ArcadeBox[]): boolean;
export function placeArcadeMachines(opts?: {
  room?: string;
  layout?: unknown;
  pieces?: unknown[];
  unlockedCount?: number;
  extraBoxes?: ArcadeBox[];
}): ArcadeBox[];
export function arcadeWalkPieces(machines: ArcadeBox[], room: string): unknown[];
