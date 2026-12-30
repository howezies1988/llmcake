import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import type { FurniturePiece, GearItem } from "@/adapters/api";
import { overlaysFromManifest } from "@/assets/gear/catalog";
import { AgentAvatar } from "@/components/AgentAvatar";
import { RoomFurniture } from "@/components/RoomFurniture";
import { StageLighting } from "@/components/StageLighting";
import { StageViewport } from "@/components/StageViewport";
import { TodSwitcher } from "@/components/TodSwitcher";
import { ThemedSelect } from "@/components/ThemedSelect";
import { VoxelGlyph } from "@/components/VoxelGlyph";
import { useCake } from "@/context/CakeContext";
import { avatarLibraryPath, bakeryPath, isStaticSite } from "@/lib/utils";
import { equippedFurniture, furnitureFitsRoom, stageAvatarStyle, stageSrc } from "@/domain/rooms";
import { stageFocus } from "@/domain/stageView";
import { lightsFromLayout, todLabel, visibleStageLights } from "@/domain/timeOfDay";
import { useTimeOfDay } from "@/domain/useTimeOfDay";

const SELECT_CLASS =
  "voxel-press w-full rounded-[14px] border-[2.5px] border-cocoa bg-white px-2 py-1 shadow-toy-sm";

const WARDROBE_CATEGORIES = [
  { id: "outfits_hats", label: "Hats" },
  { id: "desk_objects", label: "Right hand" },
  { id: "hobbies", label: "Left hand" },
] as const;

function pickExclusive(
  catalog: GearItem[],
  nextId: string,
  current: GearItem | undefined,
  toggleItem: (item: { id: string }) => Promise<void>,
) {
  if (!nextId) {
    return current ? toggleItem(current) : Promise.resolve();
  }
  const next = catalog.find((item) => item.id === nextId);
  if (next && !next.equipped) return toggleItem(next);
  return Promise.resolve();
}

function FurnitureMenu({
  label,
  items,
  onToggle,
}: {
  label: string;
  items: GearItem[];
  onToggle: (item: GearItem) => void;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const equippedCount = items.filter((item) => item.equipped).length;

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: MouseEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    window.addEventListener("mousedown", onPointer);
    return () => window.removeEventListener("mousedown", onPointer);
  }, [open]);

  return (
    <div className="relative flex flex-col gap-1 text-sm font-bold" ref={root}>
      <span>{label}</span>
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="listbox"
        className={`${SELECT_CLASS} text-left`}
        data-testid="avatar-furniture-pick"
        onClick={() => setOpen((current) => !current)}
      >
        {equippedCount ? `${equippedCount} equipped` : "None"}
      </button>
      {open ? (
        <ul
          className="absolute left-0 right-0 top-full z-10 mt-1 max-h-56 overflow-auto rounded-[14px] border-[2.5px] border-cocoa bg-white p-1 shadow-toy-sm"
          role="listbox"
        >
          {items.length === 0 ? (
            <li className="px-2 py-1 text-cocoa/60">No objects owned</li>
          ) : (
            items.map((item) => (
              <li key={item.id}>
                <label className="flex cursor-pointer items-center gap-2 rounded-[10px] px-2 py-1 hover:bg-cream">
                  <input
                    checked={item.equipped}
                    className="peer sr-only"
                    data-testid={`avatar-furniture-${item.id}`}
                    type="checkbox"
                    onChange={() => onToggle(item)}
                  />
                  <span
                    aria-hidden="true"
                    className={`grid h-5 w-5 shrink-0 place-items-center rounded-[6px] border-[2.5px] border-cocoa shadow-toy-sm peer-focus-visible:outline peer-focus-visible:outline-[3px] peer-focus-visible:outline-offset-2 peer-focus-visible:outline-arcade ${
                      item.equipped ? "bg-frosting text-white" : "bg-cream"
                    }`}
                  >
                    {item.equipped ? (
                      <svg className="h-3 w-3" fill="none" viewBox="0 0 12 12">
                        <path
                          d="M2 6.2 4.7 9 10 3"
                          stroke="currentColor"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth="2.2"
                        />
                      </svg>
                    ) : null}
                  </span>
                  {item.name}
                </label>
              </li>
            ))
          )}
        </ul>
      ) : null}
    </div>
  );
}

function roomObjects(
  catalog: GearItem[],
  furniture: FurniturePiece[],
  room: string,
): GearItem[] {
  return catalog.filter((item) => {
    if (item.category !== "furniture" || !item.owned) return false;
    return furnitureFitsRoom(
      furniture.find((row) => row.id === item.id),
      room,
    );
  });
}

export function AgentPreview() {
  const { equipped, balanceInfo, items, gearManifest, wishlistId, pinWishlist, toggleItem, online, avatarKey, avatarCharacters, avatarCharacter, avatarStage, avatarFurniture, avatarLayouts, pickCharacter, confettiKey, treatIds, setLook, toggleSetAura } = useCake();
  const currentAvatar = avatarCharacters.find((row) => row.id === avatarCharacter);
  const catalog = items;
  const unowned = catalog.filter((it) => !it.owned);
  const target = (wishlistId ? unowned.find((it) => it.id === wishlistId) : undefined) ?? unowned[0] ?? null;
  const pct = target && target.price > 0 ? Math.min(100, Math.round((balanceInfo.balance / target.price) * 100)) : 100;
  const remaining = target ? Math.max(0, target.price - balanceInfo.balance) : 0;
  const slots = Array.from({ length: balanceInfo.slices_per_cake || 7 }, (_, i) => i < balanceInfo.cake_progress);
  const equippedIds = [...equipped];
  const gearItems = overlaysFromManifest(equippedIds, gearManifest);
  const plateSrc = stageSrc(avatarStage);
  const roomPieces = equippedFurniture(items, avatarFurniture, avatarStage);
  const ownedRooms = useMemo(
    () => catalog.filter((item) => item.category === "rooms" && item.owned),
    [catalog],
  );
  const currentRoom = ownedRooms.find((item) => item.equipped);
  const roomName = currentRoom?.name ?? "Room";
  const furnitureChoices = useMemo(
    () => roomObjects(catalog, avatarFurniture, avatarStage),
    [avatarFurniture, avatarStage, catalog],
  );
  const { band: todBand, override: todOverride, instant: todInstant, pick: pickTod } = useTimeOfDay();
  const stageLights = visibleStageLights(lightsFromLayout(avatarLayouts[avatarStage]), roomPieces);
  const todCaption = todLabel(todBand, avatarStage, stageLights);
  const [pendingPicks, setPendingPicks] = useState<Record<string, string>>({});
  const [fullscreen, setFullscreen] = useState(false);
  const exitRef = useRef<HTMLButtonElement>(null);
  const previewRef = useRef<HTMLElement>(null);
  const shownPick = (key: string, actual: string) =>
    Object.prototype.hasOwnProperty.call(pendingPicks, key) ? pendingPicks[key] : actual;
  const choose = (key: string, nextId: string, current: GearItem | undefined, empty = "") => {
    setPendingPicks((picks) => ({ ...picks, [key]: nextId || empty }));
    void pickExclusive(catalog, nextId, current, toggleItem).finally(() => {
      setPendingPicks((picks) => {
        const next = { ...picks };
        delete next[key];
        return next;
      });
    });
  };

  useStageFullscreen(fullscreen, () => setFullscreen(false), exitRef, previewRef);

  return (
    <aside className="toy-card w-full overflow-visible bg-cream p-5 sm:p-6" ref={previewRef}>
      <div className="mb-3">
        <p className="font-display text-xs font-bold uppercase tracking-wide text-frosting">
          Live avatar
        </p>
        <h3 className="font-display text-2xl font-bold">
          {currentAvatar?.display_name ?? "Bakery Stage"}
        </h3>
      </div>

      <div className="avatar-stage-hud mb-3 flex flex-wrap gap-3">
        <button type="button" className="voxel-chip bg-frosting text-white" data-testid="front-set-badge" onClick={toggleSetAura}>
          Rank {balanceInfo.baker_rank} · {balanceInfo.baker_rank_title}
          {setLook.badge ? ` · ${setLook.badge}` : ""}
        </button>
        {setLook.roomVibe ? (
          <span className="set-vibe-pill" data-testid="front-set-vibe">
            {setLook.roomVibe}
          </span>
        ) : null}
        <span className="voxel-chip bg-white">
          <VoxelGlyph id="slice" className="h-4 w-4" />
          {balanceInfo.balance} slices
        </span>
        <span className="voxel-chip bg-tile">
          <VoxelGlyph id="cake" className="h-4 w-4" />
          {balanceInfo.full_cakes} {balanceInfo.full_cakes === 1 ? "cake" : "cakes"}
        </span>
      </div>

      {fullscreen ? (
        <div className="stage-fullscreen-bar" data-testid="stage-fullscreen-bar">
          <span className="stage-fullscreen-title">{currentAvatar?.display_name ?? "Live avatar"}</span>
          <button
            type="button"
            className="stage-fullscreen-exit"
            data-testid="stage-fullscreen-exit"
            ref={exitRef}
            onClick={() => setFullscreen(false)}
          >
            ✕ Exit full screen
          </button>
          <p className="stage-fullscreen-hint" data-testid="stage-fullscreen-hint">
            Turn your phone sideways for a bigger stage. Drag to pan, + / − to zoom.
          </p>
        </div>
      ) : null}
      <div
        aria-label={fullscreen ? "Live avatar stage, full screen" : undefined}
        aria-modal={fullscreen ? true : undefined}
        role={fullscreen ? "dialog" : undefined}
        className={`avatar-stage mb-4${fullscreen ? " stage-fullscreen" : ""}${plateSrc ? " staged" : ""}${avatarStage === "bedroom" ? " bedroom" : ""}${avatarStage === "bathroom" ? " bathroom" : ""}${avatarStage === "kitchen" ? " kitchen" : ""}${avatarStage === "living_room" ? " living-room" : ""}`}
        data-tod={plateSrc ? todBand : undefined}
        data-tod-instant={plateSrc && todInstant ? "1" : undefined}
        style={stageAvatarStyle(avatarLayouts[avatarStage], avatarStage)}
      >
        <StageViewport
          active={Boolean(plateSrc)}
          focusX={stageFocus(avatarLayouts[avatarStage]).x}
          focusY={stageFocus(avatarLayouts[avatarStage]).y}
          resetKey={avatarStage}
          fullscreen={fullscreen}
          onFullscreenToggle={() => setFullscreen((open) => !open)}
        >
          {plateSrc ? (
            <img alt="" className="avatar-stage-plate" data-testid="avatar-stage-plate" src={plateSrc} />
          ) : null}
          {plateSrc ? <RoomFurniture pieces={roomPieces} room={avatarStage} /> : null}
          {plateSrc ? <StageLighting layout={avatarLayouts[avatarStage]} pieces={roomPieces} /> : null}
          {plateSrc ? null : <div className="voxel-contact" aria-hidden="true" />}
          {online && avatarCharacter ? (
            <AgentAvatar
              anchorOffsets={currentAvatar?.anchor_offsets}
              animations={currentAvatar?.animations}
              bounds={currentAvatar?.bounds}
              boundsSource={currentAvatar?.bounds_source}
              cacheKey={avatarKey}
              celebrateToken={confettiKey}
              character={avatarCharacter}
              className="agent-avatar-sprite mx-auto h-72 w-72 sm:h-80 sm:w-80"
              equippedIds={equippedIds}
              gearItems={gearItems}
              treatIds={treatIds}
              setAura={setLook.activeAura}
              setFx={setLook.activeFx}
              setShape={setLook.activeShape}
              roomVibe={Boolean(setLook.roomVibe)}
              walkEnabled={Boolean(plateSrc)}
              walkFurniture={roomPieces}
              walkLayout={avatarLayouts[avatarStage]}
              walkRoom={avatarStage}
            />
          ) : (
            <p className="relative z-[1] mb-6 font-display text-sm font-bold">Avatar offline</p>
          )}
        </StageViewport>
      </div>
      {plateSrc ? (
        <TodSwitcher band={todBand} override={todOverride} label={todCaption} onPick={pickTod} />
      ) : null}

      {online ? (
        <div className="mb-4">
          {avatarCharacters.length ? (
            <label className="flex flex-col gap-1 text-sm font-bold">
              Character
              <ThemedSelect
                testId="avatar-character"
                value={avatarCharacter}
                options={avatarCharacters.map((row) => ({ value: row.id, label: row.display_name }))}
                onChange={(next) => pickCharacter(next)}
              />
            </label>
          ) : null}
          <a
            className="mt-3 inline-block text-sm font-bold underline"
            data-testid="avatar-library-link"
            href={avatarLibraryPath}
          >
            Browse avatar library
          </a>
          <a
            className="mt-2 block text-sm font-bold underline"
            data-testid="live-avatar-link"
            href={isStaticSite ? bakeryPath : "/app/avatar"}
          >
            Open live avatar
          </a>
        </div>
      ) : null}

      <div className="mb-4 rounded-[14px] border-[2.5px] border-cocoa bg-white p-3.5 shadow-toy-sm">
        <div className="mb-2 flex items-center justify-between text-xs font-bold uppercase">
          <span className="inline-flex items-center gap-1.5 font-display text-frosting">
            <VoxelGlyph id="bowl" className="h-5 w-5" />
            Mixing Bowl · Next Full Cake
          </span>
          <span className="font-display">{balanceInfo.cake_progress}/{balanceInfo.slices_per_cake} slices</span>
        </div>
        <div className="grid grid-cols-7 gap-1.5">
          {slots.map((filled, idx) => (
            <span
              key={idx}
              className={`grid h-8 place-items-center rounded-[8px] border-[2.5px] border-cocoa font-display text-xs font-bold ${
                filled ? "bg-frosting text-white" : "bg-cream text-cocoa/50"
              }`}
            >
              {filled ? <VoxelGlyph id="slice" className="h-5 w-5" /> : idx + 1}
            </span>
          ))}
        </div>
      </div>

      {target && (
        <div className="mb-4 rounded-[14px] border-[2.5px] border-cocoa bg-white p-3.5 shadow-toy-sm">
          <div className="mb-1 flex items-center justify-between gap-2">
            <span className="font-display text-xs font-bold uppercase text-frosting">Pinned Wishlist</span>
            {wishlistId && (
              <button
                type="button"
                onClick={() => pinWishlist("")}
                className="font-display text-xs font-bold underline"
              >
                Unpin
              </button>
            )}
          </div>
          <div className="mb-2 flex items-center gap-2">
            <VoxelGlyph id={target.id} className="h-10 w-10 rounded-[8px] border-[2.5px] border-cocoa" title={target.name} />
            <div>
              <p className="font-display text-base font-bold">{target.name}</p>
              <p className="text-xs font-semibold text-cocoa/75">
                {Math.min(balanceInfo.balance, target.price)}/{target.price} slices
                {remaining > 0 ? ` — ${remaining} left` : balanceInfo.baker_rank < target.min_rank ? ` — Needs Rank ${target.min_rank}` : " — Ready!"}
              </p>
            </div>
          </div>
          <div className="h-4 overflow-hidden rounded-[8px] border-[2.5px] border-cocoa bg-cream">
            <div
              className="h-full bg-candle"
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>
      )}

      <div className="grid gap-2 sm:grid-cols-2">
        {WARDROBE_CATEGORIES.map((category) => {
          const choices = catalog.filter((item) => item.category === category.id && item.owned);
          const current = choices.find((item) => item.equipped);
          return (
            <label key={category.id} className="flex flex-col gap-1 text-sm font-bold">
              {category.label}
              <ThemedSelect
                testId={`avatar-${category.id}-pick`}
                value={shownPick(category.id, current?.id ?? "")}
                options={[{ value: "", label: "None" }, ...choices.map((item) => ({ value: item.id, label: item.name }))]}
                onChange={(next) => choose(category.id, next, current)}
              />
            </label>
          );
        })}
        <label className="flex flex-col gap-1 text-sm font-bold">
          Room
          <ThemedSelect
            testId="avatar-stage-pick"
            value={shownPick("rooms", currentRoom?.id ?? "none")}
            options={[{ value: "none", label: "Plain" }, ...ownedRooms.map((item) => ({ value: item.id, label: item.name }))]}
            onChange={(next) => choose("rooms", next === "none" ? "" : next, currentRoom, "none")}
          />
        </label>
        {avatarStage && avatarStage !== "none" ? (
          <FurnitureMenu
            items={furnitureChoices}
            label={`${roomName} objects`}
            onToggle={toggleItem}
          />
        ) : null}
      </div>
    </aside>
  );
}

// Full screen for the live avatar stage. iPhone Safari has no Fullscreen API
// for elements, so the stage fills the viewport with CSS everywhere instead:
// lock page scroll, close on Escape, and move focus to the exit button and
// back to the toggle.
function useStageFullscreen(
  open: boolean,
  close: () => void,
  exitRef: RefObject<HTMLButtonElement | null>,
  previewRef: RefObject<HTMLElement | null>,
) {
  const closeRef = useRef(close);
  closeRef.current = close;
  useEffect(() => {
    if (!open) return;
    const preview = previewRef.current;
    const html = document.documentElement;
    const body = document.body;
    const scrollY = window.scrollY;
    const saved = {
      htmlOverflow: html.style.overflow,
      bodyOverflow: body.style.overflow,
      bodyPosition: body.style.position,
      bodyTop: body.style.top,
      bodyWidth: body.style.width,
    };
    html.style.overflow = "hidden";
    body.style.overflow = "hidden";
    // position: fixed keeps iOS Safari from scrolling the page behind the stage.
    body.style.position = "fixed";
    body.style.top = `-${scrollY}px`;
    body.style.width = "100%";
    body.classList.add("stage-fullscreen-open");
    exitRef.current?.focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeRef.current();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      body.classList.remove("stage-fullscreen-open");
      html.style.overflow = saved.htmlOverflow;
      body.style.overflow = saved.bodyOverflow;
      body.style.position = saved.bodyPosition;
      body.style.top = saved.bodyTop;
      body.style.width = saved.bodyWidth;
      // "instant" so a smooth-scroll page style does not animate the restore.
      window.scrollTo({ top: scrollY, left: 0, behavior: "instant" });
      const toggle = preview?.querySelector<HTMLButtonElement>('[data-testid="stage-fullscreen"]');
      if (toggle) {
        // After a rotation the old offset can point elsewhere; bring the stage back.
        const rect = toggle.getBoundingClientRect();
        if (rect.bottom < 0 || rect.top > window.innerHeight) toggle.scrollIntoView({ block: "center", behavior: "instant" });
        toggle.focus({ preventScroll: true });
      }
    };
  }, [open, exitRef, previewRef]);
}
