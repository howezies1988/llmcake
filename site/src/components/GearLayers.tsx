import { gearOverlays, overlayStyle, type AnchorNudge, type AvatarFit } from "@/assets/gear/catalog";
import { canonicalGearId } from "@/domain/gearAliases";

function Glyph({ id }: { id: string }) {
  switch (canonicalGearId(id)) {
    case "snowflake-beanie":
      return (
        <>
          <rect x="3" y="3" width="10" height="6" fill="#f8ecd0" stroke="#201c28" strokeWidth="1" />
          <rect x="2" y="6" width="2" height="3" fill="#f8ecd0" stroke="#201c28" strokeWidth="1" />
          <rect x="12" y="6" width="2" height="3" fill="#f8ecd0" stroke="#201c28" strokeWidth="1" />
          <rect x="3" y="9" width="10" height="3" fill="#e4d4b4" stroke="#201c28" strokeWidth="1" />
        </>
      );
    case "golden-whisk":
      return (
        <>
          <rect x="7" y="2" width="2" height="8" fill="#ffc82c" stroke="#2a1b2e" strokeWidth="1" />
          <rect x="4" y="3" width="8" height="1" fill="#ffc82c" />
          <rect x="5" y="10" width="6" height="4" fill="#ffc82c" stroke="#2a1b2e" strokeWidth="1" />
        </>
      );
    case "skateboard":
      return (
        <>
          <rect x="1" y="6" width="14" height="3" fill="#2ec4ff" stroke="#2a1b2e" strokeWidth="1" />
          <rect x="3" y="10" width="2" height="2" fill="#ffc82c" stroke="#2a1b2e" strokeWidth="1" />
          <rect x="11" y="10" width="2" height="2" fill="#ffc82c" stroke="#2a1b2e" strokeWidth="1" />
        </>
      );
    case "arcade-cabinet":
      return (
        <>
          <rect x="4" y="1" width="8" height="14" fill="#ff4d8d" stroke="#2a1b2e" strokeWidth="1" />
          <rect x="5" y="3" width="6" height="4" fill="#2ec4ff" stroke="#2a1b2e" strokeWidth="1" />
        </>
      );
    case "bonsai-kit":
      return (
        <>
          <rect x="7" y="6" width="2" height="5" fill="#6b4423" />
          <rect x="4" y="2" width="8" height="5" fill="#2ec4ff" stroke="#2a1b2e" strokeWidth="1" />
          <rect x="4" y="11" width="8" height="3" fill="#2ec4ff" stroke="#2a1b2e" strokeWidth="1" />
        </>
      );
    case "electric-guitar":
      return (
        <>
          <rect x="7" y="1" width="2" height="7" fill="#ffc82c" stroke="#2a1b2e" strokeWidth="1" />
          <rect x="4" y="8" width="8" height="6" fill="#ff4d8d" stroke="#2a1b2e" strokeWidth="1" />
        </>
      );
    case "baseball-cap":
      return (
        <>
          <rect x="4" y="4" width="8" height="5" fill="#3868b0" stroke="#201c28" strokeWidth="1" />
          <rect x="2" y="9" width="12" height="3" fill="#7c5838" stroke="#201c28" strokeWidth="1" />
          <rect x="7" y="3" width="2" height="2" fill="#f8ecd0" stroke="#201c28" strokeWidth="1" />
        </>
      );
    case "round-glasses":
      return (
        <>
          <rect x="1" y="6" width="6" height="5" fill="#3868b0" stroke="#201c28" strokeWidth="1" />
          <rect x="9" y="6" width="6" height="5" fill="#3868b0" stroke="#201c28" strokeWidth="1" />
          <rect x="7" y="8" width="2" height="1" fill="#201c28" />
        </>
      );
    case "cowboy-hat":
      return (
        <>
          <rect x="4" y="4" width="8" height="5" fill="#f8ecd0" stroke="#201c28" strokeWidth="1" />
          <rect x="2" y="9" width="12" height="3" fill="#7c5838" stroke="#201c28" strokeWidth="1" />
        </>
      );
    case "rainbow-cap":
      return (
        <>
          <rect x="2" y="8" width="12" height="3" fill="#3868b0" stroke="#201c28" strokeWidth="1" />
        </>
      );
    case "candy-stripe-top-hat":
      return (
        <>
          <rect x="3" y="6" width="10" height="5" fill="#4070b8" stroke="#201c28" strokeWidth="1" />
          <rect x="12" y="7" width="2" height="3" fill="#7c5838" stroke="#201c28" strokeWidth="1" />
        </>
      );
    case "trapper-hat":
      return (
        <>
          <rect x="4" y="3" width="8" height="6" fill="#f8ecd0" stroke="#201c28" strokeWidth="1" />
          <rect x="3" y="9" width="10" height="2" fill="#d4a840" stroke="#201c28" strokeWidth="1" />
        </>
      );
    case "elf-hat":
      return (
        <>
          <rect x="3" y="5" width="10" height="5" fill="#28447c" stroke="#201c28" strokeWidth="1" />
          <rect x="7" y="3" width="2" height="2" fill="#7c5838" stroke="#201c28" strokeWidth="1" />
        </>
      );
    case "jester-hat":
      return (
        <>
          <rect x="2" y="3" width="3" height="4" fill="#e8d098" stroke="#201c28" strokeWidth="1" />
          <rect x="11" y="3" width="3" height="4" fill="#e8d098" stroke="#201c28" strokeWidth="1" />
          <rect x="4" y="7" width="8" height="2" fill="#f8ecd0" stroke="#201c28" strokeWidth="1" />
        </>
      );
    case "rainbow-hat":
      return (
        <>
          <rect x="6" y="2" width="4" height="10" fill="#d4a840" stroke="#201c28" strokeWidth="1" />
          <rect x="7" y="5" width="1" height="1" fill="#4070b8" />
        </>
      );
    case "top-hat":
      return (
        <>
          <rect x="3" y="5" width="10" height="6" fill="#f8ecd0" stroke="#201c28" strokeWidth="1" />
          <rect x="7" y="3" width="2" height="2" fill="#d4a840" stroke="#201c28" strokeWidth="1" />
        </>
      );
    case "crown":
      return (
        <>
          <rect x="2" y="6" width="12" height="5" fill="#d4a840" stroke="#201c28" strokeWidth="1" />
          <rect x="3" y="3" width="2" height="4" fill="#d4a840" stroke="#201c28" strokeWidth="1" />
          <rect x="7" y="2" width="2" height="5" fill="#d4a840" stroke="#201c28" strokeWidth="1" />
          <rect x="11" y="3" width="2" height="4" fill="#d4a840" stroke="#201c28" strokeWidth="1" />
        </>
      );
    case "nap-mask":
      return (
        <>
          <rect x="2" y="6" width="12" height="4" fill="#f8ecd0" stroke="#201c28" strokeWidth="1" />
          <rect x="4" y="7" width="3" height="2" fill="#201c28" />
          <rect x="9" y="7" width="3" height="2" fill="#201c28" />
        </>
      );
    case "pixel-shades":
      return (
        <>
          <rect x="1" y="6" width="6" height="4" fill="#201c28" stroke="#201c28" strokeWidth="1" />
          <rect x="9" y="6" width="6" height="4" fill="#201c28" stroke="#201c28" strokeWidth="1" />
        </>
      );
    case "safety-goggles":
      return (
        <>
          <rect x="2" y="6" width="5" height="4" fill="#d4a840" stroke="#201c28" strokeWidth="1" />
          <rect x="9" y="6" width="5" height="4" fill="#d4a840" stroke="#201c28" strokeWidth="1" />
        </>
      );
    case "arcade-visor-lens":
      return (
        <>
          <rect x="1" y="6" width="14" height="4" fill="#3868b0" stroke="#201c28" strokeWidth="1" />
        </>
      );
    case "heart-frames":
      return (
        <>
          <rect x="1" y="6" width="6" height="4" fill="#4070b8" stroke="#201c28" strokeWidth="1" />
          <rect x="9" y="6" width="6" height="4" fill="#4070b8" stroke="#201c28" strokeWidth="1" />
        </>
      );
    case "gold-monocle":
      return (
        <>
          <rect x="8" y="5" width="5" height="5" fill="#d4a840" stroke="#201c28" strokeWidth="1" />
        </>
      );
    case "diner-aviators":
      return (
        <>
          <rect x="1" y="6" width="6" height="4" fill="#d4a840" stroke="#201c28" strokeWidth="1" />
          <rect x="9" y="6" width="6" height="4" fill="#d4a840" stroke="#201c28" strokeWidth="1" />
        </>
      );
    case "recipe-book":
      return (
        <>
          <rect x="4" y="2" width="8" height="12" fill="#6b4423" stroke="#2a1b2e" strokeWidth="1" />
          <rect x="5" y="3" width="6" height="10" fill="#fff7ea" />
        </>
      );
    case "rolling-pin":
      return (
        <>
          <rect x="2" y="7" width="12" height="3" fill="#fff7ea" stroke="#2a1b2e" strokeWidth="1" />
          <rect x="2" y="7" width="2" height="3" fill="#6b4423" stroke="#2a1b2e" strokeWidth="1" />
          <rect x="12" y="7" width="2" height="3" fill="#6b4423" stroke="#2a1b2e" strokeWidth="1" />
        </>
      );
    case "timer-egg":
      return (
        <>
          <rect x="5" y="3" width="6" height="10" fill="#7ec8b0" stroke="#2a1b2e" strokeWidth="1" />
          <rect x="6" y="6" width="4" height="3" fill="#fff7ea" />
        </>
      );
    case "piping-bag":
      return (
        <>
          <rect x="5" y="2" width="6" height="8" fill="#ff4d8d" stroke="#2a1b2e" strokeWidth="1" />
          <rect x="6" y="10" width="4" height="4" fill="#ffc82c" stroke="#2a1b2e" strokeWidth="1" />
        </>
      );
    case "cartridge":
      return (
        <>
          <rect x="4" y="2" width="8" height="12" fill="#8c8c94" stroke="#2a1b2e" strokeWidth="1" />
          <rect x="5" y="4" width="6" height="3" fill="#fff7ea" />
        </>
      );
    case "desk-lamp":
      return (
        <>
          <rect x="3" y="2" width="10" height="4" fill="#2ec4ff" stroke="#2a1b2e" strokeWidth="1" />
          <rect x="7" y="6" width="2" height="6" fill="#6b4423" stroke="#2a1b2e" strokeWidth="1" />
        </>
      );
    case "mug-warmer":
      return (
        <>
          <rect x="3" y="6" width="10" height="5" fill="#ffc82c" stroke="#2a1b2e" strokeWidth="1" />
        </>
      );
    case "floppy-disk":
      return (
        <>
          <rect x="4" y="2" width="8" height="12" fill="#2ec4ff" stroke="#2a1b2e" strokeWidth="1" />
          <rect x="5" y="3" width="6" height="3" fill="#fff7ea" />
        </>
      );
    case "donut-box":
      return (
        <>
          <rect x="3" y="5" width="10" height="8" fill="#ff4d8d" stroke="#2a1b2e" strokeWidth="1" />
          <rect x="7" y="2" width="2" height="3" fill="#ffc82c" stroke="#2a1b2e" strokeWidth="1" />
        </>
      );
    case "yarn-ball":
      return (
        <>
          <rect x="4" y="3" width="8" height="8" fill="#ff4d8d" stroke="#2a1b2e" strokeWidth="1" />
          <rect x="11" y="9" width="3" height="4" fill="#ff8cb4" />
        </>
      );
    case "jump-rope":
      return (
        <>
          <rect x="3" y="10" width="2" height="3" fill="#ffc82c" stroke="#2a1b2e" strokeWidth="1" />
          <rect x="11" y="10" width="2" height="3" fill="#ffc82c" stroke="#2a1b2e" strokeWidth="1" />
          <rect x="4" y="4" width="8" height="2" fill="#ff4d8d" stroke="#2a1b2e" strokeWidth="1" />
        </>
      );
    case "stylus-pen":
      return (
        <>
          <rect x="7" y="2" width="2" height="10" fill="#2ec4ff" stroke="#2a1b2e" strokeWidth="1" />
          <rect x="7" y="12" width="2" height="2" fill="#ffc82c" stroke="#2a1b2e" strokeWidth="1" />
        </>
      );
    case "handheld-console":
      return (
        <>
          <rect x="4" y="2" width="8" height="12" fill="#2ec4ff" stroke="#2a1b2e" strokeWidth="1" />
          <rect x="5" y="3" width="6" height="4" fill="#6b4423" />
        </>
      );
    case "paint-palette":
      return (
        <>
          <rect x="3" y="4" width="10" height="8" fill="#6b4423" stroke="#2a1b2e" strokeWidth="1" />
          <rect x="5" y="6" width="2" height="2" fill="#ff4d8d" />
          <rect x="9" y="6" width="2" height="2" fill="#2ec4ff" />
        </>
      );
    case "ukulele":
      return (
        <>
          <rect x="7" y="1" width="2" height="6" fill="#6b4423" stroke="#2a1b2e" strokeWidth="1" />
          <rect x="5" y="7" width="6" height="6" fill="#fff7ea" stroke="#2a1b2e" strokeWidth="1" />
        </>
      );
    case "fishing-rod":
      return (
        <>
          <rect x="4" y="12" width="2" height="3" fill="#6b4423" stroke="#2a1b2e" strokeWidth="1" />
          <rect x="5" y="3" width="2" height="10" fill="#6b4423" stroke="#2a1b2e" strokeWidth="1" />
          <rect x="7" y="3" width="6" height="1" fill="#2ec4ff" />
        </>
      );
    case "keytar":
      return (
        <>
          <rect x="2" y="6" width="12" height="5" fill="#b42846" stroke="#2a1b2e" strokeWidth="1" />
          <rect x="3" y="7" width="10" height="2" fill="#fff7ea" />
        </>
      );
    case "trophy-cup":
      return (
        <>
          <rect x="4" y="3" width="8" height="6" fill="#ffc82c" stroke="#2a1b2e" strokeWidth="1" />
          <rect x="6" y="9" width="4" height="3" fill="#6b4423" stroke="#2a1b2e" strokeWidth="1" />
        </>
      );
    default:
      return null;
  }
}

export function GearLayers({
  equippedIds,
  treatIds,
  clip,
  offsets,
  fit,
  baseline,
  skipIds = [],
  setAura = "",
  setFx = "",
  setShape = "",
  roomVibe = false,
}: {
  equippedIds: string[];
  treatIds: string[];
  clip: string;
  offsets?: Record<string, AnchorNudge> | null;
  fit?: AvatarFit | null;
  baseline?: AvatarFit | null;
  skipIds?: string[];
  setAura?: string;
  setFx?: string;
  setShape?: string;
  roomVibe?: boolean;
}) {
  const showFx = clip === "celebrate" || clip === "victory" || treatIds.length > 0;
  const fxKind = setFx || (roomVibe ? "room" : "");
  return (
    <>
      {setAura ? (
        <div className="gear-layer set-layer-aura" data-aura={setAura} aria-hidden="true">
          <div className={`set-aura set-aura-${setAura}`} data-aura={setAura} data-shape={setShape || "ring"} />
        </div>
      ) : null}
      <div className="gear-layer gear-layer-aura" aria-hidden="true">
        {treatIds.length ? (
          <div className={`gear-aura${treatIds.includes("frosting-refill") ? " shimmer" : ""}${treatIds.includes("hobby-club") ? " notes" : ""}`} />
        ) : null}
      </div>
      <div className="gear-layer gear-layer-back" aria-hidden="true">
        {equippedIds.map((id) => {
          if (id !== "cape" || skipIds.includes(id)) return null;
          const meta = gearOverlays[id];
          const style = overlayStyle(id, offsets, fit, baseline);
          if (!meta || !style) return null;
          return (
            <svg
              key={id}
              className="gear-item"
              data-sku={id}
              data-slot={meta.slot}
              style={style}
              viewBox="0 0 16 16"
              shapeRendering="crispEdges"
            >
              <Glyph id={id} />
            </svg>
          );
        })}
      </div>
      <div className="gear-layer gear-layer-body" aria-hidden="true">
        {equippedIds.map((id) => {
          if (id === "cape" || skipIds.includes(id)) return null;
          const meta = gearOverlays[id];
          const style = overlayStyle(id, offsets, fit, baseline);
          if (!meta || !style) return null;
          return (
            <svg
              key={id}
              className="gear-item"
              data-sku={id}
              data-slot={meta.slot}
              style={style}
              viewBox="0 0 16 16"
              shapeRendering="crispEdges"
            >
              <Glyph id={id} />
            </svg>
          );
        })}
      </div>
      {showFx ? (
        <div className="gear-layer gear-layer-fx" aria-hidden="true">
          <span className="gear-spark gear-spark-a" />
          <span className="gear-spark gear-spark-b" />
          <span className="gear-spark gear-spark-c" />
        </div>
      ) : null}
      {fxKind ? (
        <div className="gear-layer set-layer-fx" data-fx={setFx || "room_vibe"} aria-hidden="true">
          <span className={`set-fx-pixel set-fx-a set-fx-${fxKind}`} data-fx={setFx || "room_vibe"} />
          <span className={`set-fx-pixel set-fx-b set-fx-${fxKind}`} data-fx={setFx || "room_vibe"} />
          <span className={`set-fx-pixel set-fx-c set-fx-${fxKind}`} data-fx={setFx || "room_vibe"} />
          <span className="set-fx-pixel set-fx-mote set-fx-d" data-fx={setFx || "room_vibe"} />
          <span className="set-fx-pixel set-fx-mote set-fx-e" data-fx={setFx || "room_vibe"} />
          <span className="set-fx-pixel set-fx-mote set-fx-f" data-fx={setFx || "room_vibe"} />
          <span className="set-fx-pixel set-fx-mote set-fx-g" data-fx={setFx || "room_vibe"} />
        </div>
      ) : null}
    </>
  );
}
