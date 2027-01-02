import { test, expect } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { readFileSync, existsSync, readdirSync, mkdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

// SEO/GEO checks against a GitHub Pages style build (base /llmcake/).
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const out = path.join(root, 'web', 'dist-seo-e2e')
const SITE = 'https://fremen-labs.github.io/llmcake/'

test.describe.configure({ mode: 'serial' })

// Build into a private folder so parallel specs keep their own web/dist.
test.beforeAll(() => {
  execFileSync('rm', ['-rf', out])
  execFileSync('npx', ['vite', 'build', '--outDir', out, '--emptyOutDir'], {
    cwd: path.join(root, 'site'),
    env: { ...process.env, PAGES_BASE: '/llmcake/' },
    stdio: 'pipe',
  })
  execFileSync(process.execPath, ['scripts/generate-seo.mjs', path.relative(root, out)], { cwd: root, stdio: 'pipe' })
  mkdirSync(path.join(out, 'app'), { recursive: true })
  execFileSync('npx', ['vite', 'build', '--outDir', path.join(out, 'app'), '--emptyOutDir'], {
    cwd: path.join(root, 'web'),
    env: { ...process.env, PAGES_BASE: '/llmcake/', VITE_STATIC_MODE: '1' },
    stdio: 'pipe',
  })
  execFileSync(process.execPath, ['scripts/generate-404.mjs', out], {
    cwd: root,
    env: { ...process.env, PAGES_BASE: '/llmcake/' },
    stdio: 'pipe',
  })
})

const read = (rel) => readFileSync(path.join(out, rel), 'utf8')

test('home page has canonical, description, social cards, and a real OG image', () => {
  const html = read('index.html')
  expect(html).toContain('<html lang="en">')
  expect(html.split('</head>')[0]).toContain('<meta name="google-site-verification" content="ZUdG7lvHqcFYYOtZMFNId13lliMs5gThSj9AMEsu2YY" />')
  expect(html).toMatch(/<title>LLM Cake — Reward your AI bots with cake<\/title>/)
  expect(html).toMatch(/<meta\s+name="description"\s+content="llmcake is a bakery for AI bots\./)
  expect(html).toContain(`<link rel="canonical" href="${SITE}" />`)
  for (const prop of ['og:title', 'og:description', 'og:url', 'og:image', 'og:type']) {
    expect(html).toContain(`property="${prop}"`)
  }
  expect(html).toContain(`content="${SITE}og-image.png"`)
  expect(html).toContain('name="twitter:card" content="summary_large_image"')
  expect(html).toContain('rel="manifest"')
  const png = readFileSync(path.join(out, 'og-image.png'))
  expect(png.readUInt32BE(16)).toBe(1200)
  expect(png.readUInt32BE(20)).toBe(630)
})

test('JSON-LD is valid and includes the FAQ shown on the page', () => {
  const html = read('index.html')
  const m = html.match(/<script type="application\/ld\+json" id="llmcake-jsonld">([\s\S]*?)<\/script>/)
  expect(m).not.toBeNull()
  const data = JSON.parse(m[1])
  const types = data['@graph'].map((n) => n['@type'])
  expect(types).toEqual(expect.arrayContaining(['WebSite', 'Organization', 'SoftwareApplication', 'FAQPage']))
  const faq = data['@graph'].find((n) => n['@type'] === 'FAQPage')
  expect(faq.mainEntity.length).toBeGreaterThanOrEqual(4)
  for (const q of faq.mainEntity) {
    expect(q['@type']).toBe('Question')
    expect(q.acceptedAnswer.text.length).toBeGreaterThan(10)
    expect(html).toContain(q.name.replace(/"/g, '&quot;'))
  }
  const org = data['@graph'].find((n) => n['@type'] === 'Organization')
  expect(org.name).toBe('Fremen Labs')
})

test('home page content is readable without JavaScript and keeps one h1', () => {
  const html = read('index.html')
  const root = html.slice(html.indexOf('<div id="root">'))
  expect(root).toContain('id="seo-fallback"')
  expect(root).toContain('Reward your AI bots with cake.')
  expect(root).toContain('Kind words for AI bots')
  expect(root).toContain('llmcake is a bakery for AI bots.')
  expect((root.match(/<h1[ >]/g) || []).length).toBe(1)
})

test('robots, sitemap, llms files, manifest, and IndexNow key ship with the site', () => {
  const robots = read('robots.txt')
  expect(robots).toContain(`Sitemap: ${SITE}sitemap.xml`)
  const sitemap = read('sitemap.xml')
  expect(sitemap).toContain(`<loc>${SITE}</loc>`)
  expect(sitemap).not.toContain('#')
  expect(read('llms.txt')).toContain('llmcake is a bakery for AI bots.')
  expect(read('llms.txt')).toContain('/v1/pair/start')
  expect(read('llms-full.txt')).toContain('## Frequently asked questions')
  expect(JSON.parse(read('site.webmanifest')).short_name).toBe('llmcake')
  const key = readdirSync(out).find((f) => /^[0-9a-f]{32}\.txt$/.test(f))
  expect(key).toBeTruthy()
  expect(read(key).trim()).toBe(key.replace(/\.txt$/, ''))
  expect(existsSync(path.join(out, 'onboard.md'))).toBe(true)
})

test('bakery app and 404 page are noindex', () => {
  expect(read('app/index.html')).toContain('name="robots" content="noindex, follow"')
  expect(read('404.html')).toContain('name="robots" content="noindex"')
})

test('rendered home page shows the About and FAQ section', async ({ page }) => {
  const { startPage } = await import('./home-server.js')
  const ctx = await startPage()
  try {
    await page.goto(ctx.origin + '/')
    await expect(page.locator('#seo-fallback')).toHaveCount(0)
    await expect(page.locator('h1')).toHaveCount(1)
    await expect(page.locator('#faq').getByRole('heading', { name: 'What is llmcake?' })).toBeVisible()
    await expect(page.getByTestId('llmcake-definition')).toContainText('llmcake is a bakery for AI bots.')
    await expect(page.locator('#faq details')).toHaveCount(8)
  } finally {
    await ctx.stop()
  }
})
