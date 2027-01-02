import { useEffect, useMemo, useRef, useState } from "react";
import {
  lookupRevealItem,
  markRevealSeen,
  purchaseItemId,
  purchaseRowId,
  readSeenReveals,
  revealAssetBase,
  revealCopy,
  unseenBotPurchases,
} from "../../../shared/purchaseReveal.js";
import { siteBase } from "@/lib/utils";

type PurchaseRow = Record<string, unknown>;

type Props = {
  botId: string;
  botName: string;
  purchases: PurchaseRow[];
  items: Array<{ id?: string; item_id?: string; name?: string; label?: string; url?: string }>;
};

function reducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function PurchaseReveal({ botId, botName, purchases, items }: Props) {
  const [seenTick, setSeenTick] = useState(0);
  const [phase, setPhase] = useState<"closed" | "open" | "pop" | "reveal">("closed");
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const okRef = useRef<HTMLButtonElement | null>(null);
  const previousFocus = useRef<HTMLElement | null>(null);

  const queue = useMemo(() => {
    void seenTick;
    if (!botId) return [];
    return unseenBotPurchases(purchases, readSeenReveals(window.localStorage, botId));
  }, [botId, purchases, seenTick]);

  const current = queue[0] || null;
  const currentId = current ? purchaseRowId(current) : "";
  const meta = current && current.metadata && typeof current.metadata === "object"
    ? current.metadata as { item_name?: string }
    : {};
  const item = lookupRevealItem(
    items,
    current ? purchaseItemId(current) : "",
    meta.item_name || String(current?.summary || current?.name || ""),
  );
  const assetBase = revealAssetBase(siteBase);

  useEffect(() => {
    if (!currentId) return;
    previousFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const timers: number[] = [];
    if (reducedMotion()) {
      setPhase("reveal");
    } else {
      setPhase("closed");
      timers.push(window.setTimeout(() => setPhase("open"), 780));
      timers.push(window.setTimeout(() => setPhase("pop"), 980));
      timers.push(window.setTimeout(() => setPhase("reveal"), 1500));
    }
    const focus = window.setTimeout(() => okRef.current?.focus(), 0);
    return () => {
      timers.forEach((id) => window.clearTimeout(id));
      window.clearTimeout(focus);
    };
  }, [currentId]);

  useEffect(() => {
    if (!currentId) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        dismiss();
        return;
      }
      if (event.key !== "Tab" || !dialogRef.current) return;
      const nodes = [...dialogRef.current.querySelectorAll("button")];
      if (!nodes.length) return;
      const first = nodes[0];
      const last = nodes[nodes.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
    // dismiss closes the open purchase; the handler is recreated with that id.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentId, botId]);

  function dismiss() {
    if (!currentId) return;
    markRevealSeen(window.localStorage, botId, currentId);
    setSeenTick((n) => n + 1);
    previousFocus.current?.focus();
  }

  if (!current) return null;

  return (
    <div className="purchase-reveal-backdrop" data-testid="purchase-reveal" onClick={(event) => {
      if (event.target === event.currentTarget) dismiss();
    }}>
      <div
        ref={dialogRef}
        className="purchase-reveal-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="purchase-reveal-title"
        data-phase={phase}
      >
        <div className="purchase-reveal-stage" data-phase={phase}>
          <img
            className={"purchase-reveal-box purchase-reveal-box-closed" + (phase === "closed" ? "" : " is-hidden")}
            data-testid="purchase-reveal-closed"
            alt=""
            src={assetBase + "box-closed.webp"}
            srcSet={assetBase + "box-closed.webp 320w, " + assetBase + "box-closed-2x.webp 640w"}
            width={320}
            height={258}
          />
          <img
            className={"purchase-reveal-box purchase-reveal-box-open" + (phase === "closed" ? " is-hidden" : "")}
            data-testid="purchase-reveal-open"
            alt=""
            src={assetBase + "box-open.webp"}
            srcSet={assetBase + "box-open.webp 320w, " + assetBase + "box-open-2x.webp 640w"}
            width={320}
            height={258}
          />
          {item.url ? (
            <img className="purchase-reveal-item" data-testid="purchase-reveal-item" alt="" src={item.url} />
          ) : null}
        </div>
        <p
          id="purchase-reveal-title"
          className={"purchase-reveal-copy" + (phase === "reveal" ? "" : " is-pending")}
          data-testid="purchase-reveal-copy"
        >
          {revealCopy(botName, item.name)}
        </p>
        <button ref={okRef} className="purchase-reveal-ok" type="button" data-testid="purchase-reveal-ok" onClick={dismiss}>
          {queue.length > 1 ? "Next" : "OK"}
        </button>
      </div>
    </div>
  );
}
