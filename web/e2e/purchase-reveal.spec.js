import { test, expect } from '@playwright/test'
import http from 'node:http'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, rmSync } from 'node:fs'
import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const webDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const root = path.resolve(webDir, '..')
const distDir = path.join(webDir, 'dist-purchase-reveal-e2e')
const MOCK_API = 'https://cake-api.mock.test'
const TYPES = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2',
}

let server
let origin

test.beforeAll(async () => {
  test.setTimeout(120000)
  const lockDir = distDir + '.lock'
  while (true) {
    try {
      mkdirSync(lockDir)
      break
    } catch (error) {
      if (error.code !== 'EEXIST') throw error
      await new Promise((resolve) => globalThis.setTimeout(resolve, 200))
    }
  }
  try {
    const marker = path.join(distDir, '.build-run')
    const run = process.env.LLMCAKE_E2E_RUN || String(process.ppid)
    if (!existsSync(marker) || (await readFile(marker, 'utf8')) !== run) {
      rmSync(distDir, { recursive: true, force: true })
      execFileSync('npx', ['vite', 'build', '--outDir', path.join(distDir, 'site'), '--emptyOutDir'], {
        cwd: path.join(root, 'site'),
        env: { ...process.env, PAGES_BASE: '/', VITE_CAKE_API_BASE: MOCK_API, VITE_REGISTRY_URL: MOCK_API },
        stdio: 'pipe',
      })
      execFileSync('npx', ['vite', 'build', '--bypass-lock', '--outDir', path.join(distDir, 'site', 'app'), '--emptyOutDir'], {
        cwd: webDir,
        env: { ...process.env, PAGES_BASE: '/', VITE_STATIC_MODE: '1', VITE_CAKE_API_BASE: MOCK_API, VITE_REGISTRY_URL: MOCK_API },
        stdio: 'pipe',
      })
      execFileSync(process.execPath, [path.join(root, 'scripts/generate-static-catalog.mjs')], {
        cwd: root,
        env: { ...process.env, STATIC_ASSETS_OUT: path.join(distDir, 'site', 'app', 'static-assets') },
        stdio: 'pipe',
      })
      await writeFile(marker, run)
    }
  } finally {
    rmSync(lockDir, { recursive: true, force: true })
  }

  server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://127.0.0.1')
      let file = path.join(distDir, 'site', decodeURIComponent(url.pathname))
      if (url.pathname.endsWith('/')) file = path.join(file, 'index.html')
      const body = await readFile(file)
      res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' })
      res.end(body)
    } catch {
      res.writeHead(404)
      res.end('not found')
    }
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  origin = 'http://127.0.0.1:' + server.address().port
})

test.afterAll(async () => {
  if (server) await new Promise((resolve) => server.close(resolve))
})

function botState() {
  const hat = {
    item_id: 'cowboy-hat', id: 'cowboy-hat', name: 'Cowboy Hat', category: 'outfits_hats', slot: 'hair', acquired_at: 20,
  }
  return {
    bot_id: 'reveal-bot',
    bot_name: 'Reveal Bot',
    display_name: 'Reveal Bot',
    avatar_config: { character: 'robothead', stage: 'none', equipped_items: {} },
    balance: 4,
    total_earned: 8,
    rank: 1,
    rank_title: 'Crumb Rookie',
    mode: 'agent_led',
    room_locked: false,
    owned_items: [hat],
    placed_items: [hat],
    unplaced_items: [],
    recent_ledger: [{
      id: 'ldg-reveal-1',
      bot_id: 'reveal-bot',
      event_type: 'buy',
      item_id: 'cowboy-hat',
      cost: 3,
      decided_by: 'agent',
      ts: 20,
      metadata: { item_name: 'Cowboy Hat' },
    }],
    config: {},
  }
}

async function mockApi(page) {
  const bot = botState()
  await page.route((url) => url.origin === MOCK_API || url.hostname.endsWith('workers.dev'), async (route) => {
    const req = route.request()
    const url = new URL(req.url())
    const headers = {
      'access-control-allow-origin': '*',
      'access-control-allow-headers': 'content-type,authorization,x-owner-key',
      'access-control-allow-methods': 'GET,POST,PATCH,OPTIONS',
    }
    const reply = (status, data) => route.fulfill({ status, headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify(data) })
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers })
    if (req.method() !== 'GET') return reply(400, { ok: false })
    if (url.pathname === '/api/catalog') {
      return reply(200, { ok: true, items: [{ item_id: 'cowboy-hat', name: 'Cowboy Hat', price: 3, category: 'outfits_hats', slot: 'hair' }], metadata: {} })
    }
    if (url.pathname === '/api/leaderboard') {
      return reply(200, { ok: true, entries: [{ rank: 1, bot_id: bot.bot_id, bot_name: bot.bot_name, total_earned: bot.total_earned, balance: bot.balance }] })
    }
    if (url.pathname.startsWith('/api/bot/')) return reply(200, { ok: true, ...bot })
    if (url.pathname === '/api/bots') return reply(200, { ok: true, bots: [{ bot_id: bot.bot_id, bot_name: bot.bot_name }] })
    return reply(404, { ok: false, error: 'missing' })
  })
}

async function boxSize(page, testId) {
  // Layout size, not the bounce transform on the closed frame.
  return page.getByTestId(testId).evaluate((node) => ({
    width: node.offsetWidth,
    height: node.offsetHeight,
  }))
}

test('bakery reveals an unseen bot purchase once, with matching box frames', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await mockApi(page)
  await page.goto(origin + '/app/?bot_id=reveal-bot#/?tab=avatar')

  const dialog = page.getByTestId('purchase-reveal')
  await expect(dialog).toBeVisible()
  await expect(page.getByTestId('purchase-reveal-closed')).toBeVisible()
  const closed = await boxSize(page, 'purchase-reveal-closed')
  expect(closed.width).toBeGreaterThan(120)
  expect(closed.height).toBeGreaterThan(80)

  await expect(page.getByTestId('purchase-reveal-copy')).toHaveText('Reveal Bot bought Cowboy Hat from the bakery!')
  const open = await boxSize(page, 'purchase-reveal-open')
  expect(open).toEqual(closed)
  const closedRect = await page.getByTestId('purchase-reveal-closed').evaluate((node) => {
    const rect = node.getBoundingClientRect()
    return { width: Math.round(rect.width), height: Math.round(rect.height) }
  })
  const openRect = await page.getByTestId('purchase-reveal-open').evaluate((node) => {
    const rect = node.getBoundingClientRect()
    return { width: Math.round(rect.width), height: Math.round(rect.height) }
  })
  expect(openRect).toEqual(closedRect)

  await page.getByTestId('purchase-reveal-ok').click()
  await expect(dialog).toHaveCount(0)

  await page.reload()
  await expect(page.getByTestId('purchase-reveal')).toHaveCount(0)
  await expect(page.getByTestId('shared-live-avatar')).toBeVisible()
})

test('homepage live avatar reveals an unseen bot purchase', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await mockApi(page)
  await page.addInitScript(() => {
    localStorage.setItem('llmcake.activeBotId', 'reveal-bot')
  })
  await page.goto(origin + '/?bot_id=reveal-bot')
  const dialog = page.getByTestId('purchase-reveal')
  await expect(dialog).toBeVisible()
  await expect(page.getByTestId('purchase-reveal-copy')).toHaveText('Reveal Bot bought Cowboy Hat from the bakery!')
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
})
