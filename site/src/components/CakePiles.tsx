import { buildCakePiles } from "../../../shared/cakePiles.js";
import { siteAsset } from "@/lib/utils";

type PilePiece = {
  fixture?: boolean;
  width?: number;
  height?: number;
  slots?: Record<string, { left: number; top: number; width: number; height: number; bottom_y?: number; anchor?: string }>;
};

export function CakePiles({
  balance,
  slicesPerCake,
  botId,
  room,
  furniture,
  layout,
}: {
  balance: number;
  slicesPerCake: number;
  botId: string;
  room: string;
  furniture: PilePiece[];
  layout?: { avatar?: { left?: number; bottom_y?: number } };
}) {
  const piles = buildCakePiles({
    balance,
    slicesPerCake,
    botId,
    room: room || "none",
    furniture,
    layout,
  });
  if (!piles.length) return null;
  return (
    <div className="cake-pile-layer" data-testid="cake-pile-layer" aria-hidden="true">
      {piles.map((pile, pileIndex) => (
        <div
          key={pileIndex}
          className="cake-pile"
          data-testid="cake-pile"
          style={{ left: `${pile.left}%`, bottom: `${100 - pile.bottom}%` }}
        >
          {pile.items.map((item) => (
            <img
              key={item.index}
              alt=""
              className={item.kind === "cake" ? "cake-pile-cake" : "cake-pile-slice"}
              data-testid="cake-pile-item"
              data-kind={item.kind}
              data-flavor={item.flavor}
              src={siteAsset(`/cake-sprites/${item.flavor}_${item.kind === "cake" ? "whole-cake" : "slice"}.png`)}
            />
          ))}
        </div>
      ))}
    </div>
  );
}
