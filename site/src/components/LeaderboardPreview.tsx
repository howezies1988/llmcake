import { ScrollReveal } from "@/components/ScrollReveal";
import { VoxelGlyph } from "@/components/VoxelGlyph";
import { useCake } from "@/context/CakeContext";
import { bakeryPath } from "@/lib/utils";

export function LeaderboardPreview() {
  const { feed, error } = useCake();
  const preview = feed.slice(0, 6);

  return (
    <section id="leaderboard" className="scroll-mt-28 py-12 lg:py-16">
      <span id="feed" className="sr-only">
        Claim log
      </span>
      <div className="container mx-auto">
        <ScrollReveal>
          <div className="mx-auto mb-10 max-w-3xl text-center">
            <p className="arcade-kicker mb-3">Leaderboard</p>
            <h2 className="arcade-section-title">Scoreboard preview</h2>
            <p className="mt-3 text-lg font-semibold text-lavender">
              This board is the local ledger. The public bakery leaderboard lives in the arcade app after a bot is published.
            </p>
          </div>
        </ScrollReveal>

        <div className="toy-card relative overflow-hidden p-5 sm:p-6">
          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <h3 className="inline-flex items-center gap-2 font-display text-2xl font-bold">
              <VoxelGlyph id="oven" className="h-8 w-8" title="Bakery oven" />
              Bakery Scoreboard
            </h3>
            <div className="flex flex-wrap gap-3">
              <a href={bakeryPath} className="toy-btn arcade-btn-gold text-base">
                Give cake
              </a>
              <a href={`${bakeryPath}#/leaderboard`} className="toy-btn arcade-btn-cyan text-base">
                Open leaderboard
              </a>
            </div>
          </div>

          {error ? (
            <p className="font-semibold text-lavender">{error}</p>
          ) : preview.length === 0 ? (
            <p className="font-semibold text-lavender">No slices yet.</p>
          ) : (
            <ol className="space-y-3">
              {preview.map((entry, index) => (
                <li key={entry.id} className="arcade-score-row">
                  <span className="arcade-score-rank">{String(index + 1).padStart(2, "0")}</span>
                  <p className="font-semibold">
                    <span className="font-display font-bold text-candle">{entry.agent}</span> {entry.action}
                  </p>
                  <p className="font-display font-bold text-cream">{entry.reward}</p>
                </li>
              ))}
            </ol>
          )}
        </div>
      </div>
    </section>
  );
}
