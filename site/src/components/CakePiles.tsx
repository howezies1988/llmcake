import { useLayoutEffect, useRef } from "react";
import { buildCakePiles } from "../../../shared/cakePiles.js";
import { siteAsset } from "@/lib/utils";

const CONTROL_MARGIN = 10;

function clearControls(layer: HTMLElement) {
  const viewport = layer.closest(".stage-viewport");
  const zoom = viewport?.querySelector(".stage-zoom");
  const world = viewport?.querySelector(".stage-world");
  if (!zoom || !world) return;
  const zoomBox = zoom.getBoundingClientRect();
  const scale = world.clientWidth > 0 ? world.getBoundingClientRect().width / world.clientWidth : 1;
  for (const pile of layer.querySelectorAll<HTMLElement>(".cake-pile")) {
    pile.style.setProperty("--cake-clear", "0px");
    const box = pile.getBoundingClientRect();
    const hits = box.right > zoomBox.left - CONTROL_MARGIN
      && box.left < zoomBox.right
      && box.bottom > zoomBox.top - CONTROL_MARGIN
      && box.top < zoomBox.bottom;
    if (!hits || !(scale > 0)) continue;
    const shift = (box.right - (zoomBox.left - CONTROL_MARGIN)) / scale;
    pile.style.setProperty("--cake-clear", `${-shift}px`);
  }
}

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
  occupied,
}: {
  balance: number;
  slicesPerCake: number;
  botId: string;
  room: string;
  furniture: PilePiece[];
  layout?: { avatar?: { left?: number; bottom_y?: number } };
  occupied?: { left: number; top: number; width: number; height: number; bottom?: number }[];
}) {
  const piles = buildCakePiles({
    balance,
    slicesPerCake,
    botId,
    room: room || "none",
    furniture,
    layout,
    occupied,
  });
  const layerRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const layer = layerRef.current;
    if (!layer) return;
    const viewport = layer.closest(".stage-viewport");
    const world = viewport?.querySelector(".stage-world");
    const sync = () => clearControls(layer);
    sync();
    const frame = requestAnimationFrame(sync);
    const timers = [40, 160, 400].map((ms) => window.setTimeout(sync, ms));
    const observer = new MutationObserver(sync);
    if (world) observer.observe(world, { attributes: true, attributeFilter: ["style"] });
    const resize = viewport ? new ResizeObserver(sync) : null;
    if (viewport && resize) resize.observe(viewport);
    window.addEventListener("resize", sync);
    viewport?.addEventListener("pointerup", sync);
    return () => {
      cancelAnimationFrame(frame);
      timers.forEach((id) => window.clearTimeout(id));
      observer.disconnect();
      resize?.disconnect();
      window.removeEventListener("resize", sync);
      viewport?.removeEventListener("pointerup", sync);
    };
  }, [balance, botId, room, piles.length]);
  if (!piles.length) return null;
  return (
    <div ref={layerRef} className="cake-pile-layer" data-testid="cake-pile-layer" aria-hidden="true">
      {piles.map((pile, pileIndex) => (
        <div
          key={pileIndex}
          className="cake-pile"
          data-testid="cake-pile"
          style={{ left: `${pile.left}%`, bottom: `${100 - pile.bottom}%` }}
        >
          <span className="cake-pile-shadow" />
          {pile.items.map((item, itemIndex) => (
            <img
              key={item.index}
              alt=""
              className={item.kind === "cake" ? "cake-pile-cake" : "cake-pile-slice"}
              data-testid="cake-pile-item"
              data-kind={item.kind}
              data-flavor={item.flavor}
              data-jitter={item.jitter}
              src={siteAsset(`/cake-sprites/${item.flavor}_${item.kind === "cake" ? "whole-cake" : "slice"}.png`)}
              style={{
                zIndex: itemIndex + 1,
                ["--cake-jitter" as string]: `${item.jitter}px`,
              }}
            />
          ))}
        </div>
      ))}
    </div>
  );
}
