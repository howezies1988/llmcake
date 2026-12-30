import { test, expect } from '@playwright/test'
import http from 'node:http'
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

// Public static bakery (#/claim cake links) against a MOCKED registry.
// Nothing here talks to the live registry.

const webDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
// The static app build (VITE_STATIC_MODE=1), served at /app/ regardless of the assembled dist.
const distDir = path.join(webDir, 'dist-attrib-static')
const MOCK = 'https://registry.mock.test'

const TYPES = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.gif': 'image/gif',
  '.webmanifest': 'application/manifest+json',
}

function startStatic() {
  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://127.0.0.1')
      let file = path.join(distDir, decodeURIComponent(url.pathname).replace(/^\/app\/?/, '/'))
      if (url.pathname.endsWith('/')) file = path.join(file, 'index.html')
      const body = await readFile(file)
      res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' })
      res.end(body)
    } catch {
      res.writeHead(404)
      res.end('not found')
    }
  })
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      resolve({ origin: 'http://127.0.0.1:' + server.address().port, close: () => new Promise((r) => server.close(r)) })
    })
  })
}

// In-memory stand-in for the Cloudflare registry: first owner key wins a bot id.
function createMockRegistry() {
  const bots = new Map()
  const slices = []
  const cors = {
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'GET,POST,DELETE,OPTIONS',
    'access-control-allow-headers': 'content-type,x-owner-key',
  }
  async function install(context) {
    await context.route(MOCK + '/**', async (route) => {
      const req = route.request()
      const url = new URL(req.url())
      const method = req.method()
      const reply = (status, data) => route.fulfill({ status, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify(data) })
      if (method === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
      const key = req.headers()['x-owner-key'] || ''
      if (method === 'POST' && url.pathname === '/v1/bots') {
        const body = req.postDataJSON()
        const existing = bots.get(body.bot_id)
        if (existing && existing.key !== key) return reply(403, { ok: false, reason: 'forbidden', error: 'Invalid owner key for this bot_id.' })
        bots.set(body.bot_id, { key, name: body.display_name })
        return reply(200, { ok: true, bot: { bot_id: body.bot_id, display_name: body.display_name, slice_count: 0 } })
      }
      if (method === 'POST' && url.pathname === '/v1/slices') {
        const body = req.postDataJSON()
        const existing = bots.get(body.bot_id)
        if (!existing) return reply(404, { ok: false, error: 'Unknown bot.' })
        if (existing.key !== key) return reply(403, { ok: false, reason: 'forbidden' })
        slices.push(body)
        return reply(200, { ok: true })
      }
      if (method === 'GET' && url.pathname === '/v1/leaderboard') {
        const rows = [...bots.entries()].map(([id, b]) => ({ bot_id: id, display_name: b.name, slice_count: slices.filter((s) => s.bot_id === id).length }))
        return reply(200, { ok: true, period: 'all', entries: rows, leaderboard: rows })
      }
      if (method === 'GET') return reply(200, { ok: true, bots: [], entries: [] })
      return reply(404, { ok: false })
    })
  }
  return { bots, slices, install }
}

function cakeLink(origin, payload) {
  const json = JSON.stringify({ v: 1, ...payload })
  const d = Buffer.from(json, 'utf8').toString('base64url')
  return origin + '/app/#/claim?d=' + d
}

async function newBrowserContext(browser, registry, init = null) {
  const context = await browser.newContext({ serviceWorkers: 'block' })
  await registry.install(context)
  await context.addInitScript((seed) => {
    localStorage.setItem('llmcake.registryUrlOverride', seed.mock)
    if (seed.bots) localStorage.setItem('llmcake.myBots.v1', JSON.stringify(seed.bots))
  }, { mock: MOCK, bots: init })
  return context
}

async function ledger(page) {
  return page.evaluate(() => JSON.parse(localStorage.getItem('llmcake.publicLedger.v1') || 'null'))
}

let site
test.beforeAll(async () => {
  // Build the public static app into its own folder so the suite does not depend on
  // whichever build (normal or static) currently sits in dist-app.
  execFileSync('npm', ['run', 'build'], {
    cwd: webDir,
    env: { ...process.env, VITE_STATIC_MODE: '1', VITE_REGISTRY_URL: 'https://registry.mock.test' },
    stdio: 'ignore',
  })
  cpSync(path.join(webDir, 'dist-app'), distDir, { recursive: true })
  const wasm = path.join(webDir, 'public', 'wasm')
  if (existsSync(wasm)) cpSync(wasm, path.join(distDir, 'wasm'), { recursive: true })
  site = await startStatic()
})
test.describe.configure({ mode: 'serial' })
test.afterAll(async () => { if (site) await site.close() })

test('two browsers opening grok-bot cake links each get their own cake-named Grok', async ({ browser }) => {
  const registry = createMockRegistry()
  registry.bots.set('grok-bot', { key: 'lk_someone_else', name: 'Grok Bot' })
  const ids = []
  for (const praise of ['Excellent work!', 'Awesome work!']) {
    const ctx = await newBrowserContext(browser, registry)
    const page = await ctx.newPage()
    await page.goto(cakeLink(site.origin, { bot_id: 'grok-bot', bot_name: 'Grok Bot', praise, ts: 1000 + ids.length }))
    await expect(page.getByTestId('cake-link-awarded')).toBeVisible()
    const bot = page.getByTestId('cake-link-bot')
    await expect(bot).not.toContainText('(grok-bot)')
    await expect(bot).toContainText(/\(grok-[a-z0-9-]+-[0-9a-z]{3}\)/)
    await expect(bot).toContainText(/ Grok \(/)
    const assigned = page.getByTestId('cake-link-assigned-name')
    await expect(assigned).toContainText('Your Grok is now')
    await expect(assigned).toContainText('(rename)')
    const led = await ledger(page)
    ids.push(led.claims[0].bot_id)
    expect(led.claims[0].remapped_from).toBe('grok-bot')

    // Same browser, reopening the link keeps the same cake-named bot.
    await page.reload()
    await expect(page.getByTestId('cake-link-awarded')).toBeVisible()
    expect((await ledger(page)).claims.map((c) => c.bot_id)).toEqual([ids[ids.length - 1]])
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('llmcake.myBots.v1')))
    expect(stored.map((b) => b.bot_id)).toEqual([ids[ids.length - 1]])

    await page.getByTestId('publish-bot-btn').click()
    await expect(page.getByTestId('registry-publish-notice')).toBeVisible()
    await expect(bot).toContainText('(' + ids[ids.length - 1] + ')')

    // The bench shows the assigned name too.
    await page.getByTestId('cake-link-open-bench').click()
    await expect(page.getByTestId('assigned-bot-note')).toContainText('Your Grok is now')
    await ctx.close()
  }
  expect(ids[0]).not.toBe(ids[1])
  expect(registry.slices.map((s) => s.bot_id).sort()).toEqual([...ids].sort())
})

test('older slices saved under grok-bot move to this browser\'s cake-named bot on publish, and the page shows it', async ({ browser }) => {
  const registry = createMockRegistry()
  registry.bots.set('grok-bot', { key: 'lk_someone_else', name: 'Grok Bot' })
  const ctx = await newBrowserContext(browser, registry)
  const page = await ctx.newPage()
  const link = cakeLink(site.origin, { bot_id: 'grok-bot', bot_name: 'Grok Bot', praise: 'Excellent work!', ts: 4001 })
  await page.goto(link)
  await expect(page.getByTestId('cake-link-awarded')).toBeVisible()
  // Simulate a slice claimed before this fix: stored under the shared id.
  await page.evaluate(() => {
    const ledger = JSON.parse(localStorage.getItem('llmcake.publicLedger.v1'))
    for (const c of ledger.claims) { c.bot_id = 'grok-bot'; c.bot_name = 'Grok Bot'; delete c.remapped_from }
    for (const row of Object.values(ledger.seen_links)) row.bot_id = 'grok-bot'
    localStorage.setItem('llmcake.publicLedger.v1', JSON.stringify(ledger))
    localStorage.removeItem('llmcake.myBots.v1')
  })
  await page.reload()
  await expect(page.getByTestId('cake-link-awarded')).toBeVisible()
  await expect(page.getByTestId('cake-link-bot')).toContainText('(grok-bot)')
  await page.getByTestId('publish-bot-btn').click()
  await expect(page.getByTestId('cake-link-bot')).toContainText(/\(grok-[a-z0-9-]+-[0-9a-z]{3}\)/)
  await expect(page.getByTestId('cake-link-bot')).not.toContainText('(grok-bot)')
  const moved = (await ledger(page)).claims[0]
  await expect(page.getByTestId('cake-link-bot')).toContainText(moved.bot_name)
  await expect(page.getByTestId('cake-link-assigned-name')).toContainText('Your Grok is now ' + moved.bot_name)
  expect(registry.slices.map((s) => s.bot_id)).toEqual([moved.bot_id])
  await expect(page.getByTestId('registry-publish-error')).toHaveCount(0)
  await ctx.close()
})

test('a cake link for a shared id is credited to this browser\'s named bot', async ({ browser }) => {
  const registry = createMockRegistry()
  registry.bots.set('grok-bot', { key: 'lk_someone_else', name: 'Grok Bot' })
  const ctx = await newBrowserContext(browser, registry, [
    { bot_id: 'grok-abc123', bot_name: "Jo's Grok", kind: 'grok', nickname: 'Jo', created_at: 1 },
  ])
  const page = await ctx.newPage()
  await page.goto(cakeLink(site.origin, { bot_id: 'grok-bot', bot_name: 'Grok Bot', praise: 'Excellent work!', ts: 2001 }))
  await expect(page.getByTestId('cake-link-awarded')).toBeVisible()
  await expect(page.getByTestId('cake-link-bot')).toContainText("Jo's Grok")
  await expect(page.getByTestId('cake-link-bot')).toContainText('(grok-abc123)')
  const led = await ledger(page)
  expect(led.claims[0].bot_id).toBe('grok-abc123')
  expect(led.claims[0].remapped_from).toBe('grok-bot')

  await page.getByTestId('publish-bot-btn').click()
  await expect(page.getByTestId('registry-publish-notice')).toBeVisible()
  expect(registry.slices.map((s) => s.bot_id)).toEqual(['grok-abc123'])
  await ctx.close()
})

test('reopening a redeemed cake link still shows the slice and its publish button', async ({ browser }) => {
  const registry = createMockRegistry()
  const ctx = await newBrowserContext(browser, registry)
  const page = await ctx.newPage()
  const link = cakeLink(site.origin, { bot_id: 'helper-bot', bot_name: 'Helper Bot', praise: 'Excellent work!', ts: 3001 })
  await page.goto(link)
  await expect(page.getByTestId('cake-link-awarded')).toBeVisible()
  await expect(page.getByTestId('publish-bot-btn')).toBeVisible()

  await page.reload()
  await expect(page.getByTestId('cake-link-awarded')).toBeVisible()
  await expect(page.getByTestId('cake-link-refused')).toHaveCount(0)
  await expect(page.getByTestId('publish-bot-btn')).toBeVisible()
  await expect(page.getByTestId('cake-link-bot')).toContainText('(helper-bot)')
  expect((await ledger(page)).claims).toHaveLength(1)

  // Navigate away and back to the same link.
  await page.goto(site.origin + '/app/#/')
  await page.goto(link)
  await expect(page.getByTestId('cake-link-awarded')).toBeVisible()
  await expect(page.getByTestId('publish-bot-btn')).toBeVisible()

  await page.getByTestId('publish-bot-btn').click()
  await expect(page.getByTestId('registry-publish-notice')).toBeVisible()
  expect(registry.slices.map((s) => s.bot_id)).toEqual(['helper-bot'])
  await ctx.close()
})

test('public leaderboard shows slices earned and explains that spending is not published', async ({ browser }) => {
  const registry = createMockRegistry()
  const ctx = await newBrowserContext(browser, registry)
  let spentField = false
  await ctx.route(MOCK + '/v1/leaderboard**', (route) => {
    const rows = [
      { rank: 1, bot_id: 'top-bot', display_name: 'Top Bot', assistant_kind: 'grok', slice_count: 9, full_cakes: 1 },
      { rank: 2, bot_id: 'one-bot', display_name: 'One Bot', assistant_kind: 'claude', slice_count: 1, full_cakes: 0 },
    ]
    if (spentField) rows[0].slices_spent = 4
    return route.fulfill({
      status: 200,
      headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json' },
      body: JSON.stringify({ ok: true, period: 'week', entries: rows }),
    })
  })
  const page = await ctx.newPage()
  await page.goto(site.origin + '/app/#/leaderboard')
  const top = page.getByTestId('leaderboard-row-top-bot')
  await expect(top.getByTestId('leaderboard-slices-earned')).toHaveText('9 slices earned')
  await expect(page.getByTestId('leaderboard-row-one-bot').getByTestId('leaderboard-slices-earned')).toHaveText('1 slice earned')
  await expect(page.getByTestId('leaderboard-slices-spent')).toHaveCount(0)
  await expect(page.getByTestId('leaderboard-spent-note')).toBeVisible()
  // Ranking order from the registry is kept.
  await expect(page.locator('[data-testid^="leaderboard-row-"]').first()).toHaveAttribute('data-testid', 'leaderboard-row-top-bot')

  // A registry that reports spending shows it and drops the note.
  spentField = true
  await page.getByTestId('leaderboard-tab-all').click()
  await expect(top.getByTestId('leaderboard-slices-spent')).toHaveText('4 spent')
  await expect(page.getByTestId('leaderboard-spent-note')).toHaveCount(0)
  await ctx.close()
})

