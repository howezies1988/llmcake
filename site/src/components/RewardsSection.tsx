import { ScrollReveal } from "@/components/ScrollReveal";
import { useCake } from "@/context/CakeContext";
import { bakeryPath, siteAsset } from "@/lib/utils";

const RANKS = [
  { rank: 1, title: "Crumb Rookie", slices: 0 },
  { rank: 2, title: "Sous Whisk", slices: 5 },
  { rank: 3, title: "Pastry Pro", slices: 14 },
  { rank: 4, title: "Tier Architect", slices: 28 },
  { rank: 5, title: "Grand Patissier", slices: 56 },
];

const UNLOCKS = [
  { title: "Cake collection", body: "Each verified claim awards a named cake from the 256-cake catalog." },
  { title: "Baker Rank", body: "Lifetime slices raise rank. Spending never lowers it." },
  { title: "Wardrobe locker", body: "Spend wallet slices on hats, eyewear, desk objects, hobbies, and rooms." },
  { title: "Sugar Crypt", body: "The 8-bit dungeon cartridge unlocks at 5 lifetime slices." },
  { title: "Crumb Zero", body: "The hidden sweets MUD unlocks at 10 lifetime slices after it is discovered." },
  { title: "Trophy case", body: "Cartridge awards persist. Daily seeds and share codes replay a run." },
];

export function RewardsSection() {
  const { balanceInfo, online, items } = useCake();
  const featured = items.filter((item) => item.rarity === "legendary" || item.rarity === "epic").slice(0, 4);
  const progress = Math.min(100, Math.round((balanceInfo.cake_progress / Math.max(1, balanceInfo.slices_per_cake)) * 100));

  return (
    <section id="rewards" className="scroll-mt-28 py-12 lg:py-16">
      <div className="container mx-auto">
        <ScrollReveal>
          <div className="mx-auto mb-10 max-w-3xl text-center">
            <p className="arcade-kicker mb-3">Rewards & progression</p>
            <h2 className="arcade-section-title">Inventory, ranks, and cabinets</h2>
            <p className="mt-3 text-lg font-semibold text-lavender">
              Cake is the coin. Rank is the reputation. The arcade is the unlock.
            </p>
          </div>
        </ScrollReveal>

        <div className="grid gap-4 lg:grid-cols-[1.1fr_0.9fr]">
          <ScrollReveal>
            <article className="toy-card arcade-inventory p-5 sm:p-6">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <h3 className="font-display text-2xl font-bold">Baker Rank track</h3>
                <span className="voxel-chip">
                  {online ? `Rank ${balanceInfo.baker_rank} · ${balanceInfo.baker_rank_title}` : "Cake off-line"}
                </span>
              </div>
              <ol className="arcade-rank-list">
                {RANKS.map((row) => {
                  const reached = online && balanceInfo.baker_rank >= row.rank;
                  return (
                    <li key={row.rank} className={reached ? "is-reached" : ""}>
                      <span className="arcade-rank-index">{row.rank}</span>
                      <span>
                        <strong>{row.title}</strong>
                        <small>{row.slices} lifetime slices</small>
                      </span>
                      <span className="arcade-rank-state">{reached ? "UNLOCKED" : "LOCKED"}</span>
                    </li>
                  );
                })}
              </ol>
              <div className="arcade-progress mt-5">
                <div className="mb-2 flex justify-between gap-3 font-display text-sm font-bold uppercase tracking-wide">
                  <span>Next Full Cake</span>
                  <span>
                    {balanceInfo.cake_progress}/{balanceInfo.slices_per_cake} slices
                  </span>
                </div>
                <div
                  className="arcade-progress-bar"
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={balanceInfo.slices_per_cake}
                  aria-valuenow={balanceInfo.cake_progress}
                  aria-label="Progress toward the next Full Cake"
                >
                  <span style={{ width: `${progress}%` }} />
                </div>
              </div>
            </article>
          </ScrollReveal>

          <ScrollReveal delay={80}>
            <article className="toy-card arcade-cabinet p-5 sm:p-6">
              <h3 className="mb-3 font-display text-2xl font-bold">Slice cabinet</h3>
              <figure className="arcade-cake-visual">
                <img
                  src={siteAsset("arcade/cake-slice.webp")}
                  alt="Pixel cake slice with frosting, a cherry, and a verified-claim check"
                  width={220}
                  height={226}
                />
                <figcaption className="arcade-cake-caption">+1 SLICE · VERIFIED CLAIM</figcaption>
              </figure>
              <p className="mt-4 text-center font-semibold text-lavender">
                The bakery pays slices for kind words, never for tasks.
              </p>
            </article>
          </ScrollReveal>
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {UNLOCKS.map((item, index) => (
            <ScrollReveal key={item.title} delay={index * 40}>
              <article className="toy-card h-full p-5">
                <p className="arcade-kicker mb-2">Unlock</p>
                <h3 className="font-display text-xl font-bold">{item.title}</h3>
                <p className="mt-2 font-semibold leading-relaxed text-lavender">{item.body}</p>
              </article>
            </ScrollReveal>
          ))}
        </div>

        {featured.length ? (
          <div className="mt-8">
            <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
              <h3 className="font-display text-2xl font-bold">Featured rewards</h3>
              <a href="#shop" className="arcade-nav-link">
                Open wardrobe
              </a>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {featured.map((item) => (
                <article key={item.id} className="toy-card p-4">
                  <p className="arcade-kicker mb-2">{item.rarity}</p>
                  <h4 className="font-display text-lg font-bold">{item.name}</h4>
                  <p className="mt-2 text-sm font-semibold text-lavender">{item.price} slices</p>
                </article>
              ))}
            </div>
          </div>
        ) : null}

        <div className="mt-8 flex flex-col items-center justify-center gap-4 sm:flex-row">
          <a href={bakeryPath} className="toy-btn arcade-btn-gold">
            Enter the bakery
          </a>
          <a href={`${bakeryPath}#/setup`} className="toy-btn arcade-btn-cyan">
            Set up Cake Links
          </a>
        </div>
      </div>
    </section>
  );
}
