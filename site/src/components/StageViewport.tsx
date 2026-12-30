import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import {
  STAGE_ZOOM_DEFAULT,
  STAGE_ZOOM_MAX,
  STAGE_ZOOM_MIN,
  STAGE_ZOOM_STEP,
  clampStageView,
  focusedStageView,
  zoomStageView,
  type StageView,
} from "@/domain/stageView";

export function StageViewport({
  active = true,
  resetKey = "",
  focusX = 50,
  focusY = 68,
  fullscreen = false,
  onFullscreenToggle,
  children,
}: {
  active?: boolean;
  resetKey?: string;
  focusX?: number;
  focusY?: number;
  fullscreen?: boolean;
  onFullscreenToggle?: () => void;
  children: ReactNode;
}) {
  const viewport = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<StageView>({ zoom: STAGE_ZOOM_DEFAULT, x: 0, y: 0 });
  const [panning, setPanning] = useState(false);
  const drag = useRef<{ id: number; x: number; y: number; viewX: number; viewY: number } | null>(null);
  const dragged = useRef(false);
  const ready = useRef(false);

  const size = () => {
    const el = viewport.current;
    return { w: el?.clientWidth ?? 0, h: el?.clientHeight ?? 0 };
  };

  const applyView = (next: StageView) => {
    const { w, h } = size();
    if (!(w > 0 && h > 0)) return;
    setView(clampStageView(next, w, h));
  };

  const zoomBy = (direction: number, originX?: number, originY?: number) => {
    if (!active) return;
    const { w, h } = size();
    if (!(w > 0 && h > 0)) return;
    const ox = Number.isFinite(originX) ? Number(originX) : w / 2;
    const oy = Number.isFinite(originY) ? Number(originY) : h / 2;
    setView((current) => zoomStageView(current, w, h, current.zoom + direction * STAGE_ZOOM_STEP, ox, oy));
  };

  useEffect(() => {
    const resetView = () => {
      const el = viewport.current;
      const w = el?.clientWidth ?? 0;
      const h = el?.clientHeight ?? 0;
      if (!(w > 0 && h > 0)) return;
      ready.current = true;
      setView(focusedStageView(w, h, { x: focusX, y: focusY }));
    };
    resetView();
    const el = viewport.current;
    if (!el) return;
    const onWheel = (event: WheelEvent) => {
      if (!active) return;
      event.preventDefault();
      const rect = el.getBoundingClientRect();
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (!(w > 0 && h > 0)) return;
      const direction = event.deltaY < 0 ? 1 : -1;
      setView((current) => zoomStageView(
        current,
        w,
        h,
        current.zoom + direction * STAGE_ZOOM_STEP,
        event.clientX - rect.left,
        event.clientY - rect.top,
      ));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    const observer = typeof globalThis.ResizeObserver === "function"
      ? new globalThis.ResizeObserver(() => {
        const w = el.clientWidth;
        const h = el.clientHeight;
        if (!(w > 0 && h > 0)) return;
        if (!ready.current) {
          resetView();
          lastW = w;
          return;
        }
        // Keep the same part of the room in view when the stage resizes
        // (for example entering or leaving full screen).
        const ratio = lastW > 0 ? w / lastW : 1;
        lastW = w;
        setView((current) => clampStageView({ zoom: current.zoom, x: current.x * ratio, y: current.y * ratio }, w, h));
      })
      : null;
    let lastW = el.clientWidth;
    observer?.observe(el);
    return () => {
      el.removeEventListener("wheel", onWheel);
      observer?.disconnect();
    };
  }, [active, resetKey, focusX, focusY]);

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (!active || event.button !== 0) return;
    if ((event.target as HTMLElement | null)?.closest?.(".stage-zoom")) return;
    dragged.current = false;
    drag.current = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      viewX: view.x,
      viewY: view.y,
    };
    globalThis.getSelection()?.removeAllRanges();
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const current = drag.current;
    if (!current || event.pointerId !== current.id) return;
    const dx = event.clientX - current.x;
    const dy = event.clientY - current.y;
    // Clicks often jitter a few pixels; capture only after a real pan so the avatar still gets the click.
    if (!dragged.current && Math.hypot(dx, dy) < 8) return;
    if (!dragged.current) event.currentTarget.setPointerCapture(event.pointerId);
    dragged.current = true;
    setPanning(true);
    applyView({ zoom: view.zoom, x: current.viewX + dx, y: current.viewY + dy });
  };

  const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    const current = drag.current;
    if (!current || event.pointerId !== current.id) return;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    drag.current = null;
    setPanning(false);
  };

  return (
    <div
      ref={viewport}
      className={`stage-viewport${active ? " active" : ""}${panning ? " panning" : ""}`}
      data-testid="stage-viewport"
      onClickCapture={(event) => {
        if (!dragged.current) return;
        event.preventDefault();
        event.stopPropagation();
        dragged.current = false;
      }}
      onPointerCancel={onPointerUp}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
    >
      <div
        className="stage-world"
        style={active ? { transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom})` } : undefined}
      >
        {children}
      </div>
      {active ? (
        <div className="stage-zoom">
          <button
            aria-label="Zoom in"
            className="stage-zoom-btn"
            data-testid="stage-zoom-in"
            type="button"
            disabled={view.zoom >= STAGE_ZOOM_MAX}
            onClick={() => zoomBy(1)}
          >
            +
          </button>
          <button
            aria-label="Zoom out"
            className="stage-zoom-btn"
            data-testid="stage-zoom-out"
            type="button"
            disabled={view.zoom <= STAGE_ZOOM_MIN}
            onClick={() => zoomBy(-1)}
          >
            −
          </button>
          {onFullscreenToggle && !fullscreen ? (
            <button
              aria-label="Full screen"
              className="stage-zoom-btn stage-fullscreen-btn"
              data-testid="stage-fullscreen"
              title="Full screen"
              type="button"
              onClick={onFullscreenToggle}
            >
              <span aria-hidden="true">⛶</span>
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
