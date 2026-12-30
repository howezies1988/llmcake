import { useState } from "react";
import { useCake } from "@/context/CakeContext";
import { bakeryPath, homePath, siteAsset } from "@/lib/utils";
import { portraitSrc } from "@/assets/gear/catalog";
import { AgentAvatar } from "@/components/AgentAvatar";
import { Footer } from "@/components/Footer";

export function AvatarLibrary() {
  const { avatarCharacters, avatarCharacter, pickCharacter, online } = useCake();
  const [previewId, setPreviewId] = useState("");

  return (
    <div className="arcade-shell bakery-grid min-h-screen overflow-x-hidden text-cream">
      <header className="arcade-nav is-scrolled">
        <div className="container mx-auto flex h-16 items-center justify-between gap-4 md:h-20">
          <a href={homePath} className="arcade-logo">
            <img
              src={siteAsset("arcade/llm-cake-logo.webp")}
              alt="LLM Cake"
              width={256}
              height={144}
            />
          </a>
          <nav className="flex items-center gap-4">
            <a href={`${homePath}#shop`} className="arcade-nav-link">
              Wardrobe
            </a>
            <a href={bakeryPath} className="toy-btn arcade-btn-gold py-2 text-base">
              Get Started
            </a>
          </nav>
        </div>
      </header>
      <main className="container mx-auto py-12" data-testid="avatar-library">
        <p className="arcade-kicker mb-3">
          Avatar library
        </p>
        <h1 className="arcade-section-title">Choose a portrait</h1>
        <p className="mt-3 text-lg font-semibold text-lavender">
          {online ? `${avatarCharacters.length} vendored CC0 characters. Hover to preview, then click one to wear it.` : "The bakery API is not reachable."}
        </p>
        <ul className="mt-8 grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
          {avatarCharacters.map((row) => (
            <li key={row.id}>
              <button
                type="button"
                data-testid={`avatar-library-${row.id}`}
                onClick={() => pickCharacter(row.id)}
                onMouseEnter={() => setPreviewId(row.id)}
                onMouseLeave={() => setPreviewId("")}
                onFocus={() => setPreviewId(row.id)}
                onBlur={() => setPreviewId("")}
                className={`voxel-press flex w-full flex-col gap-2 overflow-hidden rounded-[10px] border-[2.5px] border-cocoa bg-white p-3 text-left shadow-toy-sm ${
                  row.id === avatarCharacter ? "outline outline-4 outline-arcade" : ""
                }`}
              >
                {previewId === row.id && row.animations ? (
                  <AgentAvatar
                    animations={row.animations}
                    anchorOffsets={row.anchor_offsets}
                    bounds={row.bounds}
                    boundsSource={row.bounds_source}
                    cacheKey={0}
                    celebrateToken={0}
                    character={row.id}
                    className="agent-avatar-sprite aspect-square w-full"
                  />
                ) : (
                  <img
                    alt={row.display_name}
                    className="aspect-square w-full object-contain [image-rendering:pixelated]"
                    src={portraitSrc(row.id, 0)}
                  />
                )}
                <span className="font-display text-sm font-bold">{row.display_name}</span>
              </button>
            </li>
          ))}
        </ul>
      </main>
      <Footer />
    </div>
  );
}
