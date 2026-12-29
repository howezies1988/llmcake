import { useMemo, useState } from "react";
import { AgentPreview } from "@/components/AgentPreview";
import { ScrollReveal } from "@/components/ScrollReveal";
import { VoxelGlyph } from "@/components/VoxelGlyph";
import { useCake } from "@/context/CakeContext";
import {
  RARITY_STYLES,
  SHOP_CATEGORIES,
  rarityLabel,
  type Rarity,
  type ShopCategorySlug,
} from "@/data/shop";
import { cn } from "@/lib/utils";
import { progressCombos, comboChipForItem } from "@/domain/combos";

export function ShopSection() {
  const { toggleItem, pinWishlist, owned, equipped, wishlistId, balanceInfo, items: apiItems, sets, highlightSetId, huntSet, selectSet, avatarStage, gearManifest } = useCake();
  const [category, setCategory] = useState<ShopCategorySlug>("all");
  const [setsOpen, setSetsOpen] = useState(false);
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

  const items = useMemo(
    () => (category === "all" ? apiItems : apiItems.filter((item) => item.category === category)),
    [category, apiItems],
  );

  return (
    <section id="shop" className="scroll-mt-28 py-12 lg:py-16">
      <div className="container mx-auto">
        <ScrollReveal>
          <div className="mx-auto mb-10 max-w-3xl text-center">
            <p className="mb-3 font-display text-sm font-semibold uppercase tracking-wide text-frosting">
              Agent Wardrobe &amp; Shop
            </p>
            <h2 className="font-display text-3xl font-bold sm:text-4xl">Dress Up Your Agent</h2>
            <p className="mt-3 text-lg font-semibold text-cocoa/80">
              Equip one item per category simultaneously — hat, a right-hand desk object, and a left-hand hobby.
            </p>
          </div>
        </ScrollReveal>

        <div className="mb-6 flex flex-wrap justify-center gap-2">
          {SHOP_CATEGORIES.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setCategory(tab.id)}
              className={cn(
                "voxel-press rounded-[14px] border-[2.5px] border-cocoa px-4 py-2 font-display text-sm font-bold shadow-toy-sm",
                category === tab.id ? "bg-frosting text-white" : "bg-white",
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="mb-8">
          <AgentPreview />
        </div>

        {setRows.length ? (
          <div className="sets-strip mb-6" data-testid="front-sets-strip">
            <button
              type="button"
              className="sets-strip-toggle"
              data-testid="front-sets-strip-toggle"
              aria-expanded={setsOpen}
              onClick={() => setSetsOpen((open) => !open)}
            >
              Combos: {completedSetCount} / {setRows.length}
            </button>
            {setsOpen ? (
              <div className="sets-strip-grid" data-testid="front-sets-strip-grid">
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
          </div>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {items.map((item) => {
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
                        {item.url ? (
                          <img alt="" className="h-10 w-10 [image-rendering:pixelated]" src={item.url} />
                        ) : (
                          <VoxelGlyph id={item.id} className="h-10 w-10" title={item.name} />
                        )}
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
                    <p className="mt-1 text-sm font-semibold text-cocoa/75">{item.blurb}</p>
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
                        {isEquipped ? "Equipped" : isOwned ? "Equip" : isLocked ? `Rank ${item.min_rank}` : "Buy"}
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
        </div>
      </div>
    </section>
  );
}
