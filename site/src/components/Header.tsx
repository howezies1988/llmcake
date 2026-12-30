import { useEffect, useState } from "react";
import { Menu, X } from "lucide-react";
import { useCake } from "@/context/CakeContext";
import { avatarLibraryPath, bakeryPath, siteAsset } from "@/lib/utils";

const NAV_LINKS = [
  { href: "#how", label: "How It Works" },
  { href: "#rewards", label: "Rewards" },
  { href: "#leaderboard", label: "Leaderboard" },
  { href: "#shop", label: "Wardrobe" },
  { href: avatarLibraryPath, label: "Avatars" },
];

export function Header() {
  const { balanceLabel } = useCake();
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 16);
    window.addEventListener("scroll", onScroll);
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <header className={`arcade-nav fixed inset-x-0 top-0 z-50 ${scrolled || open ? "is-scrolled" : ""}`}>
      <div className="container mx-auto flex h-16 items-center justify-between gap-4 lg:h-[4.5rem]">
        <a href="#top" className="arcade-logo flex items-center gap-3">
          <img
            src={siteAsset("arcade/rabbit-crowned.png")}
            alt=""
            width={111}
            height={212}
            className="arcade-logo-sprite"
          />
          <span className="arcade-logo-word">LLM CAKE</span>
        </a>

        <nav className="hidden items-center gap-5 lg:flex" aria-label="Primary">
          {NAV_LINKS.map((link) => (
            <a key={link.href} href={link.href} className="arcade-nav-link">
              {link.label}
            </a>
          ))}
        </nav>

        <div className="hidden items-center gap-3 lg:flex">
          <span className="voxel-chip whitespace-nowrap">{balanceLabel}</span>
          <a href={bakeryPath} className="toy-btn arcade-btn-gold py-2 text-sm">
            Get Started
          </a>
        </div>

        <button
          type="button"
          className="voxel-press arcade-menu-btn grid h-11 w-11 place-items-center lg:hidden"
          aria-expanded={open}
          aria-controls="mobile-nav"
          aria-label={open ? "Close menu" : "Open menu"}
          onClick={() => setOpen((value) => !value)}
        >
          {open ? <X /> : <Menu />}
        </button>
      </div>

      {open && (
        <div id="mobile-nav" className="arcade-mobile-nav lg:hidden">
          <nav className="container mx-auto flex flex-col gap-3 py-4" aria-label="Mobile">
            {NAV_LINKS.map((link) => (
              <a
                key={link.href}
                href={link.href}
                className="arcade-nav-link"
                onClick={() => setOpen(false)}
              >
                {link.label}
              </a>
            ))}
            <a href="#docs" className="arcade-nav-link" onClick={() => setOpen(false)}>
              Docs
            </a>
            <a href={bakeryPath} className="toy-btn arcade-btn-gold" onClick={() => setOpen(false)}>
              Get Started
            </a>
          </nav>
        </div>
      )}
    </header>
  );
}
