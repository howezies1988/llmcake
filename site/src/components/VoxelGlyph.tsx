import { canonicalGearId } from "@/domain/gearAliases";

type Cell = [number, number, number, number, string];

const INK = "#2a1b2e";

function cells(rows: Cell[]) {
  return rows.map(([x, y, w, h, fill], i) => (
    <rect key={i} x={x} y={y} width={w} height={h} fill={fill} />
  ));
}

const GLYPHS: Record<string, Cell[]> = {
  slice: [
    [3, 4, 10, 9, "#ffe0a3"],
    [3, 4, 10, 2, "#ff4d8d"],
    [5, 8, 1, 1, "#2a1b2e"],
    [9, 8, 1, 1, "#2a1b2e"],
    [6, 10, 4, 1, "#2a1b2e"],
    [2, 13, 12, 1, INK],
  ],
  cake: [
    [7, 1, 2, 2, "#ffc82c"],
    [7, 3, 2, 3, "#fff7ea"],
    [5, 6, 6, 3, "#ffe0a3"],
    [5, 6, 6, 1, "#ff4d8d"],
    [3, 9, 10, 4, "#ffe0a3"],
    [3, 9, 10, 1, "#ff4d8d"],
    [2, 13, 12, 1, "#ffc82c"],
    [1, 14, 14, 1, INK],
  ],
  oven: [
    [2, 3, 12, 11, "#f3e6d3"],
    [3, 5, 10, 6, "#2a1b2e"],
    [4, 6, 8, 4, "#ffc82c"],
    [4, 12, 2, 1, "#ff4d8d"],
    [7, 12, 2, 1, "#2ec4ff"],
    [10, 12, 2, 1, "#ffc82c"],
  ],
  bowl: [
    [3, 5, 10, 2, "#fff7ea"],
    [2, 7, 12, 5, "#f3e6d3"],
    [4, 8, 2, 2, "#ffc82c"],
    [7, 8, 2, 2, "#ff4d8d"],
    [10, 8, 2, 2, "#2ec4ff"],
    [3, 12, 10, 1, INK],
  ],
  "snowflake-beanie": [
    [4, 3, 8, 5, "#f8ecd0"],
    [3, 5, 2, 3, "#f8ecd0"],
    [11, 5, 2, 3, "#f8ecd0"],
    [4, 8, 8, 2, "#e4d4b4"],
    [4, 10, 8, 2, "#e8d098"],
  ],
  "golden-whisk": [
    [7, 2, 2, 8, "#ffc82c"],
    [5, 3, 6, 1, "#ffc82c"],
    [4, 5, 8, 1, "#ffc82c"],
    [5, 7, 6, 1, "#ffc82c"],
    [6, 10, 4, 3, "#ffc82c"],
  ],
  skateboard: [
    [2, 6, 12, 3, "#2ec4ff"],
    [3, 7, 10, 1, "#ff4d8d"],
    [3, 10, 2, 2, "#ffc82c"],
    [11, 10, 2, 2, "#ffc82c"],
  ],
  "arcade-cabinet": [
    [4, 2, 8, 12, "#ff4d8d"],
    [5, 3, 6, 2, "#ffc82c"],
    [5, 6, 6, 4, "#2ec4ff"],
    [6, 11, 1, 1, "#ffc82c"],
    [9, 11, 1, 1, "#fff7ea"],
  ],
  "bonsai-kit": [
    [7, 3, 2, 6, "#6b4423"],
    [4, 3, 4, 3, "#2ec4ff"],
    [8, 2, 4, 3, "#7adfff"],
    [4, 10, 8, 3, "#2ec4ff"],
    [5, 13, 6, 1, INK],
  ],
  "electric-guitar": [
    [7, 1, 2, 7, "#ffc82c"],
    [6, 1, 4, 2, "#2a1b2e"],
    [4, 8, 8, 5, "#ff4d8d"],
    [6, 10, 4, 2, "#fff7ea"],
    [11, 9, 1, 1, "#ffc82c"],
  ],
  "baseball-cap": [
    [4, 4, 8, 5, "#3868b0"],
    [2, 9, 12, 3, "#7c5838"],
    [7, 3, 2, 2, "#f8ecd0"],
  ],
  "round-glasses": [
    [1, 6, 6, 5, "#3868b0"],
    [9, 6, 6, 5, "#3868b0"],
    [7, 8, 2, 1, "#201c28"],
  ],
  "cowboy-hat": [
    [4, 4, 8, 5, "#f8ecd0"],
    [2, 9, 12, 3, "#7c5838"],
  ],
  "rainbow-cap": [
    [2, 8, 12, 3, "#3868b0"],
  ],
  "candy-stripe-top-hat": [
    [3, 6, 10, 5, "#4070b8"],
    [12, 7, 2, 3, "#7c5838"],
  ],
  "trapper-hat": [
    [4, 3, 8, 6, "#f8ecd0"],
    [3, 9, 10, 2, "#d4a840"],
  ],
  "elf-hat": [
    [3, 5, 10, 5, "#28447c"],
    [7, 3, 2, 2, "#7c5838"],
  ],
  "jester-hat": [
    [2, 3, 3, 4, "#e8d098"],
    [11, 3, 3, 4, "#e8d098"],
    [4, 7, 8, 2, "#f8ecd0"],
  ],
  "rainbow-hat": [
    [6, 2, 4, 10, "#d4a840"],
    [7, 5, 1, 1, "#4070b8"],
  ],
  "top-hat": [
    [3, 5, 10, 6, "#f8ecd0"],
    [7, 3, 2, 2, "#d4a840"],
  ],
  "crown": [
    [2, 6, 12, 5, "#d4a840"],
    [3, 3, 2, 4, "#d4a840"],
    [7, 2, 2, 5, "#d4a840"],
    [11, 3, 2, 4, "#d4a840"],
  ],
  "nap-mask": [
    [2, 6, 12, 4, "#f8ecd0"],
    [4, 7, 3, 2, "#201c28"],
    [9, 7, 3, 2, "#201c28"],
  ],
  "pixel-shades": [
    [1, 6, 6, 4, "#201c28"],
    [9, 6, 6, 4, "#201c28"],
  ],
  "safety-goggles": [
    [2, 6, 5, 4, "#d4a840"],
    [9, 6, 5, 4, "#d4a840"],
  ],
  "arcade-visor-lens": [
    [1, 6, 14, 4, "#3868b0"],
  ],
  "heart-frames": [
    [1, 6, 6, 4, "#4070b8"],
    [9, 6, 6, 4, "#4070b8"],
  ],
  "gold-monocle": [
    [8, 5, 5, 5, "#d4a840"],
  ],
  "diner-aviators": [
    [1, 6, 6, 4, "#d4a840"],
    [9, 6, 6, 4, "#d4a840"],
  ],
  "recipe-book": [
    [4, 2, 8, 12, "#6b4423"],
    [5, 3, 6, 10, "#fff7ea"],
  ],
  "rolling-pin": [
    [2, 7, 12, 3, "#fff7ea"],
    [2, 7, 2, 3, "#6b4423"],
    [12, 7, 2, 3, "#6b4423"],
  ],
  "timer-egg": [
    [5, 3, 6, 10, "#7ec8b0"],
    [6, 6, 4, 3, "#fff7ea"],
  ],
  "piping-bag": [
    [5, 2, 6, 8, "#ff4d8d"],
    [6, 10, 4, 4, "#ffc82c"],
  ],
  "cartridge": [
    [4, 2, 8, 12, "#8c8c94"],
    [5, 4, 6, 3, "#fff7ea"],
  ],
  "desk-lamp": [
    [3, 2, 10, 4, "#2ec4ff"],
    [7, 6, 2, 6, "#6b4423"],
  ],
  "mug-warmer": [
    [3, 6, 10, 5, "#ffc82c"],
  ],
  "floppy-disk": [
    [4, 2, 8, 12, "#2ec4ff"],
    [5, 3, 6, 3, "#fff7ea"],
  ],
  "donut-box": [
    [3, 5, 10, 8, "#ff4d8d"],
    [7, 2, 2, 3, "#ffc82c"],
  ],
  "yarn-ball": [
    [4, 3, 8, 8, "#ff4d8d"],
    [11, 9, 3, 4, "#ff8cb4"],
  ],
  "jump-rope": [
    [3, 10, 2, 3, "#ffc82c"],
    [11, 10, 2, 3, "#ffc82c"],
    [4, 4, 8, 2, "#ff4d8d"],
  ],
  "stylus-pen": [
    [7, 2, 2, 10, "#2ec4ff"],
    [7, 12, 2, 2, "#ffc82c"],
  ],
  "handheld-console": [
    [4, 2, 8, 12, "#2ec4ff"],
    [5, 3, 6, 4, "#6b4423"],
  ],
  "paint-palette": [
    [3, 4, 10, 8, "#6b4423"],
    [5, 6, 2, 2, "#ff4d8d"],
    [9, 6, 2, 2, "#2ec4ff"],
  ],
  "ukulele": [
    [7, 1, 2, 6, "#6b4423"],
    [5, 7, 6, 6, "#fff7ea"],
  ],
  "fishing-rod": [
    [4, 12, 2, 3, "#6b4423"],
    [5, 3, 2, 10, "#6b4423"],
    [7, 3, 6, 1, "#2ec4ff"],
  ],
  "keytar": [
    [2, 6, 12, 5, "#b42846"],
    [3, 7, 10, 2, "#fff7ea"],
  ],
  "trophy-cup": [
    [4, 3, 8, 6, "#ffc82c"],
    [6, 9, 4, 3, "#6b4423"],
  ],
};

export function VoxelGlyph({
  id,
  className = "h-10 w-10",
  title,
}: {
  id: string;
  className?: string;
  title?: string;
}) {
  const rows = GLYPHS[canonicalGearId(id)] ?? GLYPHS.slice;
  return (
    <svg
      viewBox="0 0 16 16"
      className={`${className} [image-rendering:pixelated]`}
      shapeRendering="crispEdges"
      role={title ? "img" : "presentation"}
      aria-hidden={title ? undefined : true}
      aria-label={title}
    >
      {title ? <title>{title}</title> : null}
      <rect x="0" y="0" width="16" height="16" fill="#fff7ea" />
      {cells(rows)}
    </svg>
  );
}
