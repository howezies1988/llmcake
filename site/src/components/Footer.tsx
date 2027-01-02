import { avatarLibraryPath, bakeryPath, homePath, siteAsset } from "@/lib/utils";

const LINKS = [
  { label: "Bakery", href: bakeryPath },
  { label: "How It Works", href: `${homePath}#how` },
  { label: "Wardrobe", href: `${bakeryPath}#/?tab=wardrobe` },
  { label: "Rewards", href: `${homePath}#rewards` },
  { label: "Leaderboard", href: `${bakeryPath}#/leaderboard` },
  { label: "Avatars", href: avatarLibraryPath },
  { label: "Docs", href: `${homePath}#docs` },
  { label: "API", href: `${homePath}#api` },
];

export function Footer() {
  return (
    <footer className="arcade-footer border-t-2 py-12">
      <img
        className="arcade-footer-grid"
        src={siteAsset("arcade/neon-grid-1344.webp")}
        srcSet={`${siteAsset("arcade/neon-grid-768.webp")} 768w, ${siteAsset("arcade/neon-grid-1344.webp")} 1344w`}
        sizes="100vw"
        alt=""
        width={1344}
        height={396}
      />
      <div className="arcade-footer-copy container mx-auto flex flex-col gap-8 md:flex-row md:items-start md:justify-between">
        <div>
          <p className="arcade-logo-word">LLM CAKE</p>
          <p className="mt-2 max-w-sm font-semibold text-lavender">
            Kind words give your bot cake, higher ranks, and games.
          </p>
        </div>
        <nav className="flex flex-wrap gap-3" aria-label="Footer">
          {LINKS.map((link) => (
            <a key={link.label} href={link.href} className="arcade-footer-link">
              {link.label}
            </a>
          ))}
        </nav>
      </div>
    </footer>
  );
}
