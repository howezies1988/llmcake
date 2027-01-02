import { useEffect, useRef, useState } from "react";
import { siteAsset } from "@/lib/utils";

const QUIPS = [
  "Shipped clean, earned cream.",
  "Sarcasm detected. Oven stays closed.",
  "Still zero free cake (ADR-0003).",
  "0 loops detected. Candle stays gold.",
  "Hover any wardrobe item to try it on!",
];

export function CakeMascot() {
  const [quip, setQuip] = useState("");
  const [reduceMotion, setReduceMotion] = useState(
    () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  const quipIndex = useRef(0);

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReduceMotion(media.matches);
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);

  const handlePoke = () => {
    setQuip(QUIPS[quipIndex.current % QUIPS.length]);
    quipIndex.current += 1;
  };

  return (
    <div className="hero-cake">
      <button
        type="button"
        className="hero-cake-button"
        onClick={handlePoke}
        aria-label="Poke the cake mascot for a quip"
      >
        <span className="voxel-chip hero-cake-badge" aria-hidden="true">
          +1 SLICE
        </span>
        <img
          src={siteAsset(reduceMotion ? "voxel-cake-still.png" : "voxel-cake-bounce.gif")}
          alt=""
          width={439}
          height={390}
          className={reduceMotion ? "hero-cake-image" : "hero-cake-image hero-cake-image-animated"}
          draggable={false}
        />
      </button>
      <div className="hero-cake-message">
        {!quip && <p className="hero-cake-hint">Select the cake for a quip.</p>}
        <p role="status" aria-live="polite" aria-atomic="true" className={quip ? "voxel-chip hero-cake-quip" : "sr-only"}>
          {quip}
        </p>
      </div>
    </div>
  );
}
