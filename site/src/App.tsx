import { useEffect, useState } from "react";
import { AboutFaqSection } from "@/components/AboutFaqSection";
import { AvatarLibrary } from "@/components/AvatarLibrary";
import { DocsApiSection } from "@/components/DocsApiSection";
import { EconomySection } from "@/components/EconomySection";
import { Footer } from "@/components/Footer";
import { Header } from "@/components/Header";
import { HeroSection } from "@/components/HeroSection";
import { LeaderboardPreview } from "@/components/LeaderboardPreview";
import { RewardsSection } from "@/components/RewardsSection";
import { ShopSection } from "@/components/ShopSection";
import { Toast } from "@/components/Toast";
import { CakeProvider, useCake } from "@/context/CakeContext";
import { bakeryPath, siteBase } from "@/lib/utils";

function isLibraryPath() {
  const path = window.location.pathname.replace(/\/$/, "");
  const base = siteBase.replace(/\/$/, "");
  return path === "/avatars" || path === `${base}/avatars` || window.location.hash.startsWith("#/avatars");
}

function ApiNotice() {
  const { error } = useCake();
  if (!error) return null;
  return (
    <p className="container mx-auto pt-24 font-display text-lg font-bold text-cream" role="status">
      {error}
    </p>
  );
}

export default function App() {
  const [, setHashTick] = useState(0);
  useEffect(() => {
    const onHash = () => setHashTick((n) => n + 1);
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  if (typeof window !== 'undefined' && (window.location.hash.startsWith('#/claim') || window.location.hash.startsWith('#/setup') || window.location.hash.startsWith('#/onboarding'))) {
    window.location.replace(bakeryPath + window.location.hash);
    return null;
  }
  if (isLibraryPath()) {
    return (
      <CakeProvider>
        <AvatarLibrary />
        <Toast />
      </CakeProvider>
    );
  }
  return (
    <CakeProvider>
      <div className="arcade-shell bakery-grid min-h-screen overflow-x-hidden text-cream">
        <a className="skip-link" href="#main">
          Skip to content
        </a>
        <Header />
        <ApiNotice />
        <main id="main">
          <HeroSection />
          <EconomySection />
          <ShopSection />
          <RewardsSection />
          <LeaderboardPreview />
          <DocsApiSection />
          <AboutFaqSection />
        </main>
        <Footer />
        <Toast />
      </div>
    </CakeProvider>
  );
}
