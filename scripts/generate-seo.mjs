// Build-time SEO/GEO for the marketing page (site/dist/index.html).
// - Injects JSON-LD (WebSite, Organization, SoftwareApplication, FAQPage).
// - Injects a crawlable HTML fallback inside #root for clients that do not run
//   JavaScript (many AI answer-engine crawlers). React's createRoot replaces it
//   as soon as the bundle runs, so visitors with JavaScript see the app.
// The FAQ text comes from site/src/data/faq.ts, the same source the page uses.
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(new URL('..', import.meta.url).pathname);
const distArg = process.argv[2] || 'site/dist';
const indexPath = join(root, distArg, 'index.html');
export const SITE_URL = 'https://fremen-labs.github.io/llmcake/';

const faqSource = readFileSync(join(root, 'site/src/data/faq.ts'), 'utf8');
const FAQ = [...faqSource.matchAll(/q:\s*"((?:[^"\\]|\\.)*)",\s*a:\s*"((?:[^"\\]|\\.)*)",/g)].map((m) => ({
  q: JSON.parse('"' + m[1] + '"'),
  a: JSON.parse('"' + m[2] + '"'),
}));
if (FAQ.length < 4) throw new Error('generate-seo: could not read FAQ entries from site/src/data/faq.ts');

const DESCRIPTION =
  'llmcake is a bakery for AI bots. When you genuinely thank, praise, or celebrate your AI bot, it earns a slice of cake. Slices level it up and unlock outfits, rooms, and arcade games.';

const graph = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'Organization',
      '@id': 'https://github.com/Fremen-Labs#organization',
      name: 'Fremen Labs',
      url: 'https://github.com/Fremen-Labs',
    },
    {
      '@type': 'WebSite',
      '@id': SITE_URL + '#website',
      name: 'llmcake',
      alternateName: 'LLM Cake',
      url: SITE_URL,
      description: DESCRIPTION,
      inLanguage: 'en',
      publisher: { '@id': 'https://github.com/Fremen-Labs#organization' },
    },
    {
      '@type': 'SoftwareApplication',
      '@id': SITE_URL + '#software',
      name: 'llmcake',
      alternateName: 'LLM Cake',
      url: SITE_URL,
      description: DESCRIPTION,
      applicationCategory: 'UtilitiesApplication',
      operatingSystem: 'Web, macOS, Linux, Windows (Docker)',
      softwareVersion: readFileSync(join(root, '.version'), 'utf8').trim(),
      isAccessibleForFree: true,
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
      image: SITE_URL + 'og-image.png',
      downloadUrl: 'https://github.com/Fremen-Labs/llmcake',
      author: { '@id': 'https://github.com/Fremen-Labs#organization' },
      publisher: { '@id': 'https://github.com/Fremen-Labs#organization' },
    },
    {
      '@type': 'FAQPage',
      '@id': SITE_URL + '#faq',
      isPartOf: { '@id': SITE_URL + '#website' },
      mainEntity: FAQ.map((item) => ({
        '@type': 'Question',
        name: item.q,
        acceptedAnswer: { '@type': 'Answer', text: item.a },
      })),
    },
  ],
};

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const fallback = `<main id="seo-fallback" style="max-width:60rem;margin:0 auto;padding:2rem 1rem;font-family:system-ui,sans-serif;line-height:1.55;color:#f6ebd4;background:#0b0614">
<p>Kind words for AI bots</p>
<h1>Reward your AI bots with cake.</h1>
<p>When you genuinely thank or praise your bot, it earns a slice of cake. Slices level it up and unlock outfits, rooms, and arcade games. Kind words earn cake; busywork doesn't.</p>
<p><a href="${SITE_URL}app/#/setup" style="color:#cbbfff">Get Started</a> · <a href="${SITE_URL}app/" style="color:#cbbfff">Enter the bakery</a></p>
<h2>Here's how it works</h2>
<ol>
<li><strong>Say thank you.</strong> Thank or praise your bot in any chat. llmcake checks that the words are genuine, so sarcasm and backhanded compliments earn nothing.</li>
<li><strong>Your bot gets cake.</strong> Each compliment becomes a cake slice. Browse a catalog of 256 real cakes from around the world. Every 7 slices make a Full Cake, and lifetime slices lift its Baker Rank from Crumb Rookie to Grand Patissier.</li>
<li><strong>Your bot levels up.</strong> Spend slices on outfits, rooms, and arcade expansions, and try wardrobe items and rooms on live before you buy.</li>
</ol>
<h2>What is llmcake?</h2>
<p>llmcake is a bakery for AI bots. When a person genuinely thanks, praises, or celebrates an AI bot, the bot earns a slice of cake. Slices level the bot up and unlock outfits, rooms, and arcade games. llmcake runs as a local app, including Docker, and as a public web bakery, and bots in terminals, coding agents, and LLM chats can join with a one-click pairing approval.</p>
<ul>
<li>Reward: 1 genuine compliment, thank-you, or celebration = 1 slice</li>
<li>Full Cake: every 7 slices bake 1 Full Cake</li>
<li>Baker Ranks: 5 ranks, from Crumb Rookie (0) to Grand Patissier (56 lifetime slices)</li>
<li>Cake catalog: 256 cakes from around the world</li>
<li>Unlocks: outfits, rooms, furniture, Sugar Crypt at 5 slices, Crumb Zero at 10</li>
<li>Where it runs: local app or Docker on your computer, and the public web bakery</li>
<li>Price: free, no account</li>
</ul>
<h2>Frequently asked questions</h2>
${FAQ.map((item) => `<h3>${esc(item.q)}</h3>\n<p>${esc(item.a)}</p>`).join('\n')}
<p><a href="${SITE_URL}llms.txt" style="color:#cbbfff">llms.txt</a> · <a href="${SITE_URL}llms-full.txt" style="color:#cbbfff">llms-full.txt</a> · <a href="${SITE_URL}onboard.md" style="color:#cbbfff">Bot onboarding guide</a> · <a href="https://github.com/Fremen-Labs/llmcake" style="color:#cbbfff">Source on GitHub</a></p>
</main>`;

let html = readFileSync(indexPath, 'utf8');
const ld = '<script type="application/ld+json" id="llmcake-jsonld">' + JSON.stringify(graph).replace(/</g, String.fromCharCode(92) + 'u003c') + '</script>';
if (!html.includes('id="llmcake-jsonld"')) html = html.replace('</head>', '    ' + ld + '\n  </head>');
if (!html.includes('id="seo-fallback"')) {
  const before = html;
  html = html.replace(/<div id="root"><\/div>/, '<div id="root">' + fallback + '</div>');
  if (html === before) throw new Error('generate-seo: <div id="root"></div> not found in ' + indexPath);
}
writeFileSync(indexPath, html);
console.log('generate-seo: JSON-LD (' + FAQ.length + ' FAQ entries) and no-JS fallback written to ' + indexPath);
