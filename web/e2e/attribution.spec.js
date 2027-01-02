import { test, expect } from '@playwright/test'
import http from 'node:http'
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

// Public static bakery (#/claim cake links) against a MOCKED Worker API.
// Authoritative state lives in the API (D1), never in browser localStorage.

const webDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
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

function createMockRegistry() {
  const bots = new Map()
  const slices = []
  const cors = {
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'GET,POST,PATCH,DELETE,OPTIONS',
    'access-control-allow-headers': 'content-type,authorization,x-owner-key',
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
      if (method === 'GET' && url.pathname === '/api/catalog') {
        return reply(200, { ok: true, items: [], metadata: { theme: 'classic-bakery', season: 'winter', cadence: 'seasonal' } })
      }
      if (method === 'GET' && url.pathname.startsWith('/api/bot/')) {
        const botId = decodeURIComponent(url.pathname.slice('/api/bot/'.length))
        const existing = bots.get(botId)
        if (!existing) return reply(404, { ok: false, error: 'Bot not found.' })
        const count = slices.filter((s) => s.bot_id === botId).length
        return reply(200, {
          ok: true, bot_id: botId, bot_name: existing.name, display_name: existing.name,
          balance: count, total_earned: count, rank: 1, rank_title: 'Crumb Rookie',
          mode: 'agent_led', room_locked: false, owned_items: [], placed_items: [], unplaced_items: [],
          recent_ledger: [], config: { theme: 'classic-bakery', season: 'winter', cadence: 'seasonal' },
        })
      }
      if (method === 'POST' && url.pathname === '/api/claim') {
        const body = req.postDataJSON()
        const existing = bots.get(body.bot_id)
        if (!existing) bots.set(body.bot_id, { key, name: body.bot_name || body.bot_id })
        const dup = slices.some((s) => s.id === body.claim_id)
        if (!dup) slices.push({ bot_id: body.bot_id, id: body.claim_id || 'clm_' + Date.now() })
        const count = slices.filter((s) => s.bot_id === body.bot_id).length
        return reply(dup ? 200 : 201, {
          ok: true, duplicate: dup, claim_id: body.claim_id || 'clm_1', receipt_id: 'rcpt_1',
          slices_added: dup ? 0 : 1, bot_id: body.bot_id, bot_name: body.bot_name || body.bot_id,
          balance: count, total_earned: count, rank: 1, rank_title: 'Crumb Rookie',
          mode: 'agent_led', room_locked: false, owned_items: [], placed_items: [], unplaced_items: [],
          catalog_preview: [], config: { theme: 'classic-bakery', season: 'winter', cadence: 'seasonal' },
          decision_prompt: 'Hold or buy.',
        })
      }
      if (method === 'GET' && url.pathname === '/v1/leaderboard') {
        const counts = new Map()
        for (const s of slices) counts.set(s.bot_id, (counts.get(s.bot_id) || 0) + 1)
        const entries = [...bots.entries()]
          .map(([bot_id, info]) => ({ bot_id, display_name: info.name, slice_count: counts.get(bot_id) || 0, full_cakes: Math.floor((counts.get(bot_id) || 0) / 7) }))
          .sort((a, b) => b.slice_count - a.slice_count)
          .map((e, i) => ({ rank: i + 1, ...e }))
        return reply(200, { ok: true, period: 'all', entries })
      }
      return reply(200, { ok: true })
    })
  }
  return { bots, slices, install }
}

function cakeLink(origin, payload) {
  const d = Buffer.from(JSON.stringify({ v: 1, ...payload })).toString('base64url')
  return `${origin}/app/#/claim?d=${d}`
}

let srv

test.beforeAll(async () => {
  if (!existsSync(path.join(distDir, 'index.html'))) {
    execFileSync('npx', ['vite', 'build', '--bypass-lock', '--base', './', '--outDir', distDir], {
      cwd: webDir,
      env: { ...process.env, VITE_STATIC_MODE: '1', VITE_REGISTRY_URL: MOCK, VITE_CAKE_API_BASE: MOCK },
      stdio: 'pipe',
    })
  }
  if (!existsSync(path.join(distDir, 'wasm_exec.js')) && existsSync(path.join(webDir, 'public', 'wasm_exec.js'))) {
    cpSync(path.join(webDir, 'public', 'wasm_exec.js'), path.join(distDir, 'wasm_exec.js'))
  }
  srv = await startStatic()
})

test.afterAll(async () => {
  if (srv) await srv.close()
})

test('two browsers opening grok-bot cake links each get their own cake-named Grok via the API without writing publicLedger', async ({ browser }) => {
  const reg = createMockRegistry()
  const ids = []
  for (let i = 0; i < 2; i += 1) {
    const context = await browser.newContext()
    await reg.install(context)
    const page = await context.newPage()
    const url = cakeLink(srv.origin, { bot_id: 'grok-bot', bot_name: 'Grok Bot', praise: 'Thank you so much!', ts: Date.now() + i })
    await page.goto(url)
    const bot = page.getByTestId('cake-link-bot')
    await expect(bot).toContainText(/for .*Grok/)
    const assigned = page.getByTestId('cake-link-assigned-name')
    await expect(assigned).toContainText('Your Grok is now')
    await page.getByTestId('claim-receipt-details').locator('summary').click()
    const details = page.getByTestId('cake-link-receipt')
    await expect(details).toContainText(/Bot: grok-[a-z0-9-]+-[0-9a-z]{3}/)
    const receipt = JSON.parse(await page.getByTestId('claim-receipt-json').textContent())
    expect(receipt.bot_id).not.toBe('grok-bot')
    expect(receipt.bot_name).toContain('Grok')
    await expect(details).toContainText('Bot: ' + receipt.bot_id)
    ids.push(receipt.bot_id)

    const legacy = await page.evaluate(() => globalThis.localStorage.getItem('llmcake.publicLedger.v1'))
    expect(legacy).toBeNull()
    await context.close()
  }
  expect(ids[0]).not.toBe(ids[1])
  expect(reg.bots.has(ids[0])).toBe(true)
  expect(reg.bots.has(ids[1])).toBe(true)
})
