import http from 'node:http'
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const webDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const root = path.resolve(webDir, '..')
// Share the build with home-live-avatar.spec.js.
const siteDir = path.join(webDir, 'dist-home-live-e2e')
export const API = 'https://cake-api.mock.test'
export const BOT = 'chatgpt-3kwuyb'
const types = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2', '.ttf': 'font/ttf',
}

export const encode = (value) => Buffer.from(JSON.stringify({ v: 1, ...value })).toString('base64url')

export async function startStaticSite() {
  const lockDir = siteDir + '.lock'
  while (true) {
    try { mkdirSync(lockDir); break } catch (error) {
      if (error.code !== 'EEXIST') throw error
      await new Promise((resolve) => globalThis.setTimeout(resolve, 200))
    }
  }
  try {
    const marker = path.join(siteDir, '.build-complete')
    const run = process.env.LLMCAKE_E2E_RUN || String(process.ppid)
    if (!existsSync(marker) || readFileSync(marker, 'utf8') !== run) {
      execFileSync('npx', ['vite', 'build', '--outDir', siteDir], {
        cwd: path.join(root, 'site'),
        env: { ...process.env, PAGES_BASE: '/', VITE_CAKE_API_BASE: API, VITE_REGISTRY_URL: API },
        stdio: 'pipe',
      })
      execFileSync('npx', ['vite', 'build', '--bypass-lock', '--outDir', path.join(siteDir, 'app'), '--emptyOutDir'], {
        cwd: webDir,
        env: { ...process.env, PAGES_BASE: '/', VITE_STATIC_MODE: '1', VITE_CAKE_API_BASE: API, VITE_REGISTRY_URL: API },
        stdio: 'pipe',
      })
      execFileSync(process.execPath, [path.join(root, 'scripts/generate-static-catalog.mjs')], {
        cwd: root,
        env: { ...process.env, STATIC_ASSETS_OUT: path.join(siteDir, 'app', 'static-assets') },
        stdio: 'pipe',
      })
      await writeFile(marker, run)
    }
    execFileSync(process.execPath, [path.join(root, 'scripts/generate-404.mjs'), siteDir], { cwd: root, env: { ...process.env, PAGES_BASE: '/' } })
  } finally {
    rmSync(lockDir, { recursive: true, force: true })
  }
  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://127.0.0.1')
      let pathname = decodeURIComponent(url.pathname)
      if (['/app/avatars', '/app/avatar'].includes(pathname)) pathname = '/app/index.html'
      if (pathname === '/avatars') pathname = '/index.html'
      if (pathname.endsWith('/')) pathname += 'index.html'
      const file = path.join(siteDir, pathname)
      const body = await readFile(file)
      res.writeHead(200, { 'content-type': types[path.extname(file)] || 'application/octet-stream' })
      res.end(body)
    } catch {
      const body = await readFile(path.join(siteDir, '404.html'))
      res.writeHead(404, { 'content-type': 'text/html' })
      res.end(body)
    }
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  return {
    origin: 'http://127.0.0.1:' + server.address().port,
    stop: () => new Promise((resolve) => server.close(resolve)),
  }
}

export async function mockBakery(page, options = {}) {
  const item = (item_id, name, category, slot, acquired_at = 1) => ({ item_id, id: item_id, name, category, slot, price: 2, acquired_at })
  const cap = item('baseball-cap', 'Baseball Cap', 'outfits_hats', 'head', 3)
  const cowboy = item('cowboy-hat', 'Cowboy Hat', 'outfits_hats', 'head', 2)
  const glasses = item('round-glasses', 'Round Glasses', 'outfits_hats', 'eyewear', 1)
  const boba = item('coffee-boba', 'Coffee Boba', 'desk_objects', 'hand', 1)
  const cake = item('cheesecake', 'Cheesecake', 'hobbies', 'hand', 1)
  const kitchen = item('kitchen', 'Kitchen', 'rooms', 'room', 1)
  const owned = [cap, cowboy, glasses, boba, cake, kitchen]
  const placed = options.placed || [
    { ...cowboy, slot: 'head' }, glasses, boba, { ...cake, slot: 'hand_left' }, kitchen,
  ]
  const bot = {
    ok: true, bot_id: BOT, bot_name: "Flobert's ChatGPT", display_name: "Flobert's ChatGPT",
    assistant_kind: options.kind || 'chatgpt',
    avatar_config: { character: 'robothead', stage: 'none', equipped_items: {} },
    balance: 5, total_earned: 9, rank: 2, rank_title: 'Sous Whisk', leaderboard_position: 1,
    mode: 'agent_led', room_locked: Boolean(options.locked),
    owned_items: owned, placed_items: placed,
    unplaced_items: owned.filter((i) => !placed.some((p) => p.item_id === i.item_id)),
    recent_ledger: [], config: { theme: 'classic-bakery', season: 'winter', cadence: 'seasonal' },
  }
  const writes = []
  await page.addInitScript((id) => globalThis.localStorage.setItem('llmcake.activeBotId', id), BOT)
  await page.route((url) => url.origin === API || url.hostname.endsWith('workers.dev'), async (route) => {
    const req = route.request()
    const url = new URL(req.url())
    const headers = {
      'access-control-allow-origin': '*',
      'access-control-allow-headers': '*',
      'access-control-allow-methods': 'GET,POST,PATCH,DELETE,OPTIONS',
    }
    const reply = (data, status = 200) => route.fulfill({ status, headers, contentType: 'application/json', body: JSON.stringify(data) })
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers })
    if (req.method() !== 'GET') {
      writes.push(url.pathname)
      if (url.pathname === '/api/claim') {
        const body = req.postDataJSON()
        return reply({ ...bot, ok: true, duplicate: false, claim_id: body.claim_id || 'clm_1', receipt_id: 'rcpt_1', slices_added: 1, catalog_preview: [], decision_prompt: 'Choose an item.' }, 201)
      }
      if (url.pathname === '/api/buy') {
        return reply({ ok: true, status: 'purchased', item: cap, balance: bot.balance, placed: bot.placed_items.includes(cap) }, 201)
      }
      return reply({ ok: false, error: 'Unexpected mock write' }, 400)
    }
    if (url.pathname === '/api/catalog') {
      return reply({ ok: true, items: owned.map(({ item_id, name, category, slot, price }) => ({ item_id, name, category, slot, price, min_rank: 1 })), metadata: bot.config })
    }
    if (url.pathname.startsWith('/api/bot/')) {
      const id = decodeURIComponent(url.pathname.slice('/api/bot/'.length))
      return id === BOT ? reply(bot) : reply({ ok: false, error: 'Bot not found.' }, 404)
    }
    if (url.pathname === '/api/leaderboard') return reply({ ok: true, entries: [bot] })
    return reply({ ok: true, entries: [], items: [], bots: [] })
  })
  return { bot, writes, cap }
}
