import { useEffect, useMemo, useRef, useState } from "react";
import { AgentPreview } from "@/components/AgentPreview";
import { ScrollReveal } from "@/components/ScrollReveal";
import { VoxelGlyph } from "@/components/VoxelGlyph";
import { useCake } from "@/context/CakeContext";
import {
  RARITY_STYLES,
  rarityLabel,
  type Rarity,
} from "@/data/shop";
import { bakeryPath, cn } from "@/lib/utils";
import type { GearItem } from "@/adapters/api";
import { canonicalGearId } from "@/domain/gearAliases";
import { SHOP_PREVIEW_COUNT, hasShopArt, shuffledShopIds } from "@/domain/shopPreview";
import { progressCombos, comboChipForItem } from "@/domain/combos";

export function ShopSection() {
  const { toggleItem, pinWishlist, owned, equipped, wishlistId, balanceInfo, items: apiItems, sets, highlightSetId, huntSet, selectSet, avatarStage, gearManifest, controlMode, setControlMode, purchases } = useCake();
  const [items, setItems] = useState<GearItem[]>([]);
  const [shuffle] = useState(() => ({ order: [] as string[], failed: new Set<string>() }));
  // Combos start collapsed; the shop item list starts expanded.
  const [setsOpen, setSetsOpen] = useState(false);
  const [itemsOpen, setItemsOpen] = useState(true);
  const [openChipId, setOpenChipId] = useState("");
  const [pinnedChipId, setPinnedChipId] = useState("");
  const ownedIds = useMemo(() => [...owned], [owned]);
  const slotById = useMemo(() => {
    const out: Record<string, string> = {};
    for (const row of gearManifest) {
      if (row.sku) out[row.sku] = row.slot === "eyewear" ? "eyewear" : row.slot;
    }
    return out;
  }, [gearManifest]);
  const equippedIds = useMemo(() => [...equipped], [equipped]);
  const setRows = useMemo(() => progressCombos(sets, ownedIds, equippedIds, avatarStage, slotById), [sets, ownedIds, equippedIds, avatarStage, slotById]);
  const completedSetCount = setRows.filter((row) => row.complete).length;

  const eligibleKey = JSON.stringify(
    apiItems.filter((item) => hasShopArt(item, gearManifest)).map((item) => [item.id, item.url]),
  );
  const latestItems = useRef(apiItems);
  latestItems.current = apiItems;
  const latestManifest = useRef(gearManifest);
  latestManifest.current = gearManifest;

  // Choose once per page load and verify that each image actually loads.
  useEffect(() => {
    let cancelled = false;
    const candidates = latestItems.current.filter((item) => hasShopArt(item, latestManifest.current));
    const fresh = shuffledShopIds(candidates);
    const previous = new Set(shuffle.order);
    shuffle.order = [...shuffle.order, ...fresh.filter((id) => !previous.has(id))];
    const byId = new Map<string, GearItem>();
    for (const item of candidates) {
      const id = canonicalGearId(item.id);
      if (!byId.has(id)) byId.set(id, item);
    }
    const load = (url: string) => new Promise<boolean>((resolve) => {
      const img = new Image();
      const timer = window.setTimeout(() => resolve(false), 5000);
      img.onload = () => { window.clearTimeout(timer); resolve(img.naturalWidth > 0); };
      img.onerror = () => { window.clearTimeout(timer); resolve(false); };
      img.src = url;
    });
    void (async () => {
      const picked: GearItem[] = [];
      let cursor = 0;
      while (picked.length < SHOP_PREVIEW_COUNT && cursor < shuffle.order.length) {
        const batch: { id: string; item: GearItem }[] = [];
        while (batch.length < SHOP_PREVIEW_COUNT - picked.length && cursor < shuffle.order.length) {
          const id = shuffle.order[cursor++];
          const item = byId.get(id);
          if (item && !shuffle.failed.has(id)) batch.push({ id, item });
        }
        const loaded = await Promise.all(batch.map(({ item }) => load(item.url || "")));
        if (cancelled) return;
        batch.forEach(({ id, item }, index) => {
          if (loaded[index]) picked.push(item);
          else shuffle.failed.add(id);
        });
      }
      if (!cancelled) setItems(picked);
    })();
    return () => { cancelled = true; };
  }, [eligibleKey, shuffle]);

  const previewItems = useMemo(() => items.map((selected) =>
    apiItems.find((item) => canonicalGearId(item.id) === canonicalGearId(selected.id)) || selected,
  ), [items, apiItems]);

  // "Pin Missing Pieces" highlights items in the list, so make sure it is open.
  useEffect(() => {
    if (highlightSetId) setItemsOpen(true);
  }, [highlightSetId]);

  return (
    <section id="shop" className="scroll-mt-28 py-12 lg:py-16">
      <div className="container mx-auto">
        <ScrollReveal>
          <div className="mx-auto mb-10 max-w-3xl text-center">
            <p className="arcade-kicker mb-3">
              Bot Wardrobe &amp; Shop
            </p>
            <h2 className="arcade-section-title">Your LLM Avatar</h2>
            <p className="mt-3 text-lg font-semibold text-lavender">
              Your bot chooses items unless you choose to pick them yourself.
            </p>
          </div>
        </ScrollReveal>

        <div className="mb-8">
          <AgentPreview />
        </div>

        <div className="mb-6 flex flex-wrap items-center justify-center gap-2" data-testid="landing-control-mode" role="group" aria-label="Who chooses items">
          <button
            type="button"
            data-testid="landing-mode-agent-led"
            aria-pressed={controlMode !== "human_override"}
            className={cn("voxel-press rounded-[10px] border-[2.5px] border-cocoa px-3 py-1 font-display text-xs font-bold shadow-toy-sm", controlMode !== "human_override" ? "bg-frosting text-white" : "bg-cream")}
            onClick={() => void setControlMode("agent_led")}
          >
            Let my bot pick items
          </button>
          <button
            type="button"
            data-testid="landing-mode-human-override"
            aria-pressed={controlMode === "human_override"}
            className={cn("voxel-press rounded-[10px] border-[2.5px] border-cocoa px-3 py-1 font-display text-xs font-bold shadow-toy-sm", controlMode === "human_override" ? "bg-frosting text-white" : "bg-cream")}
            onClick={() => void setControlMode("human_override")}
          >
            I'll pick items myself
          </button>
        </div>
        {purchases.length ? (
          <ol className="mb-6 text-sm font-semibold text-lavender" data-testid="landing-purchase-ledger">
            {purchases.map((row) => (
              <li key={row.id} data-decided-by={row.decidedBy || row.decided_by || "human"}>
                {(row.summary || row.itemId || row.item_id)} · {row.cost} · {(row.decidedBy || row.decided_by) === "agent" ? "Bot chose" : "You chose"}
              </li>
            ))}
          </ol>
        ) : null}

        {setRows.length ? (
          <section className="shop-panel sets-strip mb-6" data-testid="front-sets-strip" aria-labelledby="shop-combos-heading">
            <h3 id="shop-combos-heading" className="shop-panel-heading">
              <button
                type="button"
                className="shop-panel-toggle sets-strip-toggle"
                data-testid="front-sets-strip-toggle"
                aria-expanded={setsOpen}
                aria-controls="shop-combos-panel"
                onClick={() => setSetsOpen((open) => !open)}
              >
                <span className="shop-panel-title">Combos</span>
                <span className="shop-panel-count" data-testid="front-sets-count">
                  {completedSetCount} / {setRows.length}
                </span>
                <span className="shop-panel-chevron" aria-hidden="true" />
              </button>
            </h3>
            {setsOpen ? (
              <div className="sets-strip-grid" id="shop-combos-panel" data-testid="front-sets-strip-grid">
                {setRows.map((row) => (
                  <article key={row.id} className="set-card" data-testid={`front-set-card-${row.id}`}>
                    <h3 className="font-display text-sm font-bold">
                      {row.name} · {row.owned}/{row.total}
                    </h3>
                    <div className="set-silhouettes">
                      {(row.items || []).map((id) => {
                        const piece = apiItems.find((item) => item.id === id);
                        return (
                          <span
                            key={id}
                            className={`set-silhouette${row.missing.includes(id) ? " missing" : " owned"}`}
                            title={piece?.name || id}
                          >
                            {piece?.url ? <img alt="" src={piece.url} /> : null}
                          </span>
                        );
                      })}
                    </div>
                    {row.complete ? (
                      <button type="button" className="sets-pin-btn" onClick={() => selectSet(row.id)}>
                        Wear {row.reward.badge}
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="sets-pin-btn"
                        data-testid={`front-set-pin-${row.id}`}
                        onClick={() => huntSet(row.id, row.missing[0] || "")}
                      >
                        Pin Missing Pieces
                      </button>
                    )}
                  </article>
                ))}
              </div>
            ) : null}
          </section>
        ) : null}

        <section className="shop-panel" data-testid="shop-items-panel" aria-labelledby="shop-items-heading">
          <h3 id="shop-items-heading" className="shop-panel-heading">
            <button
              type="button"
              className="shop-panel-toggle"
              data-testid="shop-items-toggle"
              aria-expanded={itemsOpen}
              aria-controls="shop-items-panel"
              onClick={() => setItemsOpen((open) => !open)}
            >
              <span className="shop-panel-title">Shop items</span>
              <span className="shop-panel-count" data-testid="shop-items-count">
                {items.length} {items.length === 1 ? "item" : "items"}
              </span>
              <span className="shop-panel-chevron" aria-hidden="true" />
            </button>
          </h3>
          {itemsOpen ? (
          <div id="shop-items-panel" className="shop-panel-body">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {previewItems.map((item) => {
              const isEquipped = equipped.has(item.id);
              const isOwned = owned.has(item.id);
              const isPinned = wishlistId === item.id;
              const isLocked = !isOwned && balanceInfo.baker_rank < (item.min_rank ?? 1);
              const rarityKey = item.rarity.toLowerCase() as Rarity;
              const chip = comboChipForItem(sets, ownedIds, item.id, equippedIds, avatarStage, slotById);
              const missing = Boolean(highlightSetId && setRows.find((row) => row.id === highlightSetId)?.missing.includes(item.id));
              return (
                <article
                  key={item.id}
                  data-testid={`shop-card-${item.id}`}
                  className={cn(
                    "toy-card voxel-press flex flex-col justify-between p-4 text-left",
                    isEquipped ? "bg-candle" : "bg-white",
                    isLocked && "opacity-85",
                    missing && "set-missing",
                  )}
                >
                  <div>
                    <div className="mb-3 flex items-start gap-3">
                      <span className="grid h-14 w-14 shrink-0 place-items-center rounded-[10px] border-[2.5px] border-cocoa bg-cream shadow-toy-sm">
                        <img alt="" className="h-10 w-10 object-contain [image-rendering:pixelated]" src={item.url} />
                      </span>
                      <div className="min-w-0">
                        <div className="mb-2 flex flex-wrap items-center gap-2">
                          <span
                            className={cn(
                              "voxel-chip uppercase",
                              RARITY_STYLES[rarityKey] ?? RARITY_STYLES.common,
                            )}
                          >
                            {rarityLabel(item.rarity)}
                          </span>
                          {(item.min_rank ?? 1) > 1 && (
                            <span className="voxel-chip bg-cream">
                              Rank {item.min_rank}+
                            </span>
                          )}
                          {chip ? (
                            <span
                              className="set-chip-wrap"
                              onMouseEnter={() => setOpenChipId(item.id)}
                              onMouseLeave={() => {
                                if (pinnedChipId !== item.id) setOpenChipId("");
                              }}
                            >
                              <button
                                type="button"
                                className="set-chip"
                                data-testid={`front-set-chip-${item.id}`}
                                aria-expanded={openChipId === item.id}
                                onClick={(event) => {
                                  event.stopPropagation();
                                  setPinnedChipId((cur) => {
                                    const next = cur === item.id ? "" : item.id;
                                    setOpenChipId(next);
                                    return next;
                                  });
                                }}
                              >
                                {chip.label}
                              </button>
                              {openChipId === item.id ? (
                                <span className="set-chip-list" data-testid={`front-set-chip-list-${item.id}`}>
                                  {chip.rows.map((row) => (
                                    <span key={row.id} className="set-chip">
                                      {row.label}
                                    </span>
                                  ))}
                                </span>
                              ) : null}
                            </span>
                          ) : null}
                        </div>
                        <h3 className="font-display text-xl font-bold">{item.name}</h3>
                      </div>
                    </div>
                    <p className="mt-1 text-sm font-semibold text-lavender">{item.blurb}</p>
                  </div>

                  <div className="mt-4 flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-display text-base font-bold">
                      <VoxelGlyph id="slice" className="h-5 w-5" />
                      {item.price} {item.price === 1 ? "Slice" : "Slices"}
                    </span>
                    <div className="flex items-center gap-1.5">
                      {!isOwned && (
                        <button
                          type="button"
                          onClick={() => pinWishlist(isPinned ? "" : item.id)}
                          className={cn(
                            "voxel-press rounded-[10px] border-[2.5px] border-cocoa px-2.5 py-1 font-display text-xs font-bold shadow-toy-sm",
                            isPinned ? "bg-candle" : "bg-cream",
                          )}
                        >
                          {isPinned ? "Pinned ★" : "Pin"}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => toggleItem(item)}
                        className={cn(
                          "voxel-press rounded-[10px] border-[2.5px] border-cocoa px-3 py-1 font-display text-xs font-bold shadow-toy-sm",
                          isEquipped
                            ? "bg-white"
                            : isOwned
                              ? "bg-arcade"
                              : isLocked
                                ? "bg-tile"
                                : "bg-frosting text-white",
                        )}
                      >
                        {isEquipped ? "Equipped" : isOwned ? "Equip" : isLocked ? `Rank ${item.min_rank}` : controlMode !== "human_override" ? "Bot decides" : "Buy Now"}
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
        </div>
          </div>
          ) : null}
          <div className="flex justify-center p-4">
            <a
              href={bakeryPath + "#/?tab=bakery"}
              className="toy-btn btn-primary arcade-btn-gold w-full text-center sm:w-auto"
              data-testid="shop-see-all"
            >
              See all in the Bakery
            </a>
          </div>
        </section>
      </div>
    </section>
  );
}
