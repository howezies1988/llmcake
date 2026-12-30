import { avatarLibraryPath, bakeryPath } from "@/lib/utils";

const LINKS = [
  { label: "Bakery", href: bakeryPath },
  { label: "How It Works", href: "#how" },
  { label: "Rewards", href: "#rewards" },
  { label: "Leaderboard", href: `${bakeryPath}#/leaderboard` },
  { label: "Wardrobe", href: "#shop" },
  { label: "Avatars", href: avatarLibraryPath },
  { label: "Docs", href: "#docs" },
  { label: "API", href: "#api" },
];

export function Footer() {
  return (
    <footer className="arcade-footer border-t-2 py-12">
      <div className="container mx-auto flex flex-col gap-8 md:flex-row md:items-start md:justify-between">
        <div>
          <p className="arcade-logo-word">LLM CAKE</p>
          <p className="mt-2 max-w-sm font-semibold text-lavender">
            Kind words in. Cake, rank, and cabinets out.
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
