import { bakeryStaticAsset, isStaticLive as isStaticSite } from "@/lib/utils";
import type { FurniturePiece, GearItem } from "@/adapters/api";

export type StageLayout = {
  datums?: {
    wall_top_y?: number;
    wainscot_top_y?: number;
    floor_y?: number;
    floor_bottom_y?: number;
  };
  avatar?: {
    left?: number;
    bottom_y?: number;
  };
  lights?: {
    id?: string;
    x: number;
    y: number;
    radius: number;
    kind: string;
  }[];
};

export function furnitureFitsRoom(row: FurniturePiece | undefined, room: string): boolean {
  if (!row || !room || room === "none" || !Array.isArray(row.rooms) || !row.rooms.includes(room)) return false;
  if (room === "living_room" || room === "bedroom" || room === "bathroom" || room === "kitchen") {
    return Boolean(row.slots && row.slots[room]);
  }
  return true;
}

const STAGE_PX: Record<string, [number, number]> = {
  living_room: [512, 290],
  kitchen: [512, 290],
  bedroom: [512, 290],
  bathroom: [512, 290],
};

export function stagePixels(stage: string, catalog?: { id?: string; width?: number; height?: number }[]): { width: number; height: number } | null {
  const row = catalog?.find((item) => item && item.id === stage);
  const width = Number(row?.width);
  const height = Number(row?.height);
  if (width > 0 && height > 0) return { width, height };
  const pair = STAGE_PX[stage];
  return pair ? { width: pair[0], height: pair[1] } : null;
}

export function stageAvatarStyle(
  layout: StageLayout | undefined,
  stage = "",
  catalog?: { id?: string; width?: number; height?: number }[],
): Record<string, string> | undefined {
  const style: Record<string, string> = {};
  const px = stagePixels(stage, catalog);
  if (px) {
    style["--stage-w"] = String(px.width);
    style["--stage-h"] = String(px.height);
  }
  const left = Number(layout?.avatar?.left);
  const bottomY = Number(layout?.avatar?.bottom_y);
  if (Number.isFinite(left) && Number.isFinite(bottomY)) {
    style["--stage-avatar-left"] = `${left}%`;
    style["--stage-avatar-bottom"] = `${100 - bottomY}%`;
  }
  return Object.keys(style).length ? style : undefined;
}

export function equippedFurniture(items: GearItem[], catalog: FurniturePiece[], room: string): FurniturePiece[] {
  const ids = new Set(
    items.filter((item) => item.equipped && item.category === "furniture").map((item) => item.id),
  );
  return catalog.filter((row) => (ids.has(row.id) || row.fixture) && furnitureFitsRoom(row, room));
}

export function stageSrc(stage: string): string {
  if (!stage || stage === "none") return "";
  return isStaticSite ? bakeryStaticAsset(`stages/${stage}.png`) : `/v1/stages/${stage}.png`;
}
