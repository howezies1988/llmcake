import { test, expect } from '@playwright/test'
import { openBakeryTab } from './nav.js'
import http from 'node:http'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, rmSync } from 'node:fs'
import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const webDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const distDir = path.join(webDir, 'dist-cake-api-e2e')
const MOCK_API = 'https://cake-api.mock.test'

const TYPES = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.gif': 'image/gif',
  '.webmanifest': 'application/manifest+json',
}

function startStatic() {
  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://127.0.0.1')
      const pathname = decodeURIComponent(url.pathname)
      const siteFile = path.join(distDir, '.live-site', pathname)
      let file = !pathname.startsWith('/app/') && (pathname === '/live-avatar-manifest.json' || pathname.startsWith('/assets/') || pathname.startsWith('/arcade/'))
        ? siteFile
        : path.join(distDir, pathname.replace(/^\/app\/?/, '/'))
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

let srv

test.beforeAll(async () => {
  test.setTimeout(120000)
  const lockDir = distDir + '.lock'
  // Parallel workers share this bundle; only one may build it, and none may serve a partial build.
  while (true) {
    try {
      mkdirSync(lockDir)
      break
    } catch (err) {
      if (err.code !== 'EEXIST') throw err
      await new Promise((resolve) => globalThis.setTimeout(resolve, 200))
    }
  }
  try {
    const run = process.env.LLMCAKE_E2E_RUN || String(process.ppid)
    const marker = path.join(distDir, '.build-run')
    if (!existsSync(marker) || (await readFile(marker, 'utf8')) !== run) {
      rmSync(distDir, { recursive: true, force: true })
    }
    if (!existsSync(path.join(distDir, 'index.html'))) {
      execFileSync('npx', ['vite', 'build', '--bypass-lock', '--base', './', '--outDir', distDir], {
        cwd: webDir,
        env: { ...process.env, VITE_STATIC_MODE: '1', VITE_CAKE_API_BASE: MOCK_API, VITE_REGISTRY_URL: MOCK_API },
        stdio: 'pipe',
      })
    }
    if (!existsSync(path.join(distDir, '.live-site', 'live-avatar-manifest.json'))) {
      const repoRoot = path.resolve(webDir, '..')
      execFileSync('npx', ['vite', 'build', '--outDir', path.join(distDir, '.live-site'), '--emptyOutDir'], {
        cwd: path.join(repoRoot, 'site'),
        env: { ...process.env, PAGES_BASE: '/', VITE_STATIC_MODE: '1', VITE_CAKE_API_BASE: MOCK_API, VITE_REGISTRY_URL: MOCK_API },
        stdio: 'pipe',
      })
    }
    if (!existsSync(path.join(distDir, 'static-assets', 'wardrobe-catalog.json'))) {
      const repoRoot = path.resolve(webDir, '..')
      execFileSync(process.execPath, [path.join(repoRoot, 'scripts/generate-static-catalog.mjs')], {
        cwd: repoRoot,
        env: { ...process.env, STATIC_ASSETS_OUT: path.join(distDir, 'static-assets') },
        stdio: 'pipe',
      })
    }
    await writeFile(marker, run)
  } finally {
    rmSync(lockDir, { recursive: true, force: true })
  }
  srv = await startStatic()
})

test.afterAll(async () => {
  if (srv) await srv.close()
})

test('D1-backed API flow clears legacy localStorage keys and never writes publicLedger/publicWardrobe', async ({ page }) => {
  const cors = {
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'GET,POST,PATCH,DELETE,OPTIONS',
    'access-control-allow-headers': 'content-type,authorization,x-owner-key',
  }
  let botState = {
    bot_id: 'grok-bot',
    bot_name: 'Grok Bot',
    display_name: 'Grok Bot',
    assistant_kind: 'grok',
    avatar_config: { character: 'bacondude', stage: 'none', equipped_items: {} },
    balance: 2,
    total_earned: 2,
    rank: 1,
    rank_title: 'Crumb Rookie',
    mode: 'agent_led',
    room_locked: false,
    owned_items: [],
    placed_items: [],
    unplaced_items: [],
    recent_ledger: [],
    config: { theme: 'classic-bakery', season: 'winter', cadence: 'seasonal' },
  }

  await page.route(MOCK_API + '/**', async (route) => {
    const req = route.request()
    const url = new URL(req.url())
    const method = req.method()
    const reply = (status, data) => route.fulfill({ status, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify(data) })
    if (method === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
    if (method === 'GET' && url.pathname === '/api/catalog') {
      return reply(200, { ok: true, items: [{ item_id: 'baseball-cap', name: 'Baseball Cap', price: 2, category: 'outfits_hats', slot: 'head', featured: true }], metadata: botState.config })
    }
    if (method === 'GET' && url.pathname === '/api/leaderboard') {
      return reply(200, { ok: true, entries: [{ rank: 1, bot_id: 'grok-bot', bot_name: 'Grok Bot', total_earned: botState.total_earned, balance: botState.balance }] })
    }
    if (method === 'GET' && url.pathname.startsWith('/api/bot/')) {
      return reply(200, { ok: true, ...botState })
    }
    if (method === 'POST' && url.pathname === '/api/claim') {
      botState.balance += 1
      botState.total_earned += 1
      return reply(201, {
        ok: true, duplicate: false, claim_id: 'clm_e2e_1', receipt_id: 'rcpt_e2e_1',
        slices_added: 1, ...botState, catalog_preview: [], decision_prompt: 'Balance updated.',
      })
    }
    if (method === 'GET' && url.pathname === '/v1/leaderboard') {
      return reply(200, { ok: true, period: 'all', entries: [] })
    }
    return reply(200, { ok: true })
  })

  // Seed legacy localStorage keys BEFORE opening the app
  await page.addInitScript(() => {
    globalThis.localStorage.setItem('llmcake.publicLedger.v1', JSON.stringify({ v: 1, claims: [] }))
    globalThis.localStorage.setItem('llmcake.publicWardrobe.v1', JSON.stringify({ v: 1, bots: { default: { balance: 999 } } }))
  })

  await page.goto(srv.origin + '/app/')
  await page.waitForTimeout(800)

  const remaining = await page.evaluate(() => ({
    ledger: globalThis.localStorage.getItem('llmcake.publicLedger.v1'),
    wardrobe: globalThis.localStorage.getItem('llmcake.publicWardrobe.v1'),
  }))
  expect(remaining.ledger).toBeNull()
  expect(remaining.wardrobe).toBeNull()
})

async function mockSetupApi(page, botId, botName) {
  const cors = {
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'GET,POST,PATCH,DELETE,OPTIONS',
    'access-control-allow-headers': 'content-type,authorization,x-owner-key',
  }
  const claims = []
  await page.route(MOCK_API + '/**', async (route) => {
    const req = route.request()
    const url = new URL(req.url())
    const reply = (status, data) => route.fulfill({ status, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify(data) })
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
    const state = {
      bot_id: botId, bot_name: botName, display_name: botName, avatar_config: {},
      balance: claims.length, total_earned: claims.length, rank: 1, rank_title: 'Crumb Rookie',
      mode: 'agent_led', room_locked: false, owned_items: [], placed_items: [], unplaced_items: [],
      recent_ledger: [], config: {},
    }
    if (req.method() === 'POST' && url.pathname === '/api/claim') {
      claims.push(req.postDataJSON())
      return reply(201, {
        ok: true, duplicate: false, claim_id: 'clm_praise_1', receipt_id: 'rcpt_praise_1',
        slices_added: 1, ...state, balance: claims.length, total_earned: claims.length,
        catalog_preview: [], decision_prompt: '',
      })
    }
    if (url.pathname.startsWith('/api/bot/')) return reply(200, { ok: true, ...state })
    if (url.pathname === '/api/catalog') return reply(200, { ok: true, items: [], metadata: {} })
    if (url.pathname === '/api/leaderboard' || url.pathname === '/v1/leaderboard') return reply(200, { ok: true, entries: [] })
    return reply(200, { ok: true })
  })
  return claims
}

test('setup page shows and copies one universal prompt for the selected bot', async ({ page }) => {
  await mockSetupApi(page, 'unused-bot', 'Unused')
  await page.addInitScript(() => {
    Object.defineProperty(globalThis.navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async (value) => { globalThis.__copiedPrompt = value } },
    })
  })
  await page.goto(srv.origin + '/app/#/setup')
  const snippet = page.getByTestId('instructions-snippet')
  await expect(snippet).toContainText('Your bot_id is <your-lowercase-slug>')

  await page.getByTestId('ai-nickname').fill('Flobert')
  await page.getByTestId('create-bot-btn').click()
  const id = (await page.getByTestId('my-bot-id').first().textContent()).trim()
  await expect(snippet).toContainText('Your bot_id is ' + id + ' and your bot name is Flobert\'s ChatGPT')
  const text = await snippet.textContent()
  expect(text).toContain('Register yourself once')
  expect(text).toContain("open https://api.llmcake.workers.dev/leaderboard and follow your own bot's link")
  expect(text).toContain('pick an avatar id from https://api.llmcake.workers.dev/avatars')
  expect(text).toContain('🍰 <a cake line> [🍰 Claim the cake slice](https://fremen-labs.github.io/llmcake/app/#/claim?d=<payload>)')
  expect(text).not.toContain('Tap to serve it:')
  expect(text).not.toContain('[🍰 Serve the cake]')
  expect(text).toContain('https://fremen-labs.github.io/llmcake/app/#/act?d=')
  expect(text).toContain("After any action, check that your bot page shows exactly what you chose. If it differs, tell me and don't continue.")
  expect(text).toContain('Add a cake link ONLY when my latest message itself praises, thanks, or celebrates you.')
  expect(text).toContain("Never add one to replies about checking stats, buying, avatars, or when you couldn't complete something.")
  expect(text).not.toContain('Only add a cake link for genuine praise')
  expect(text).not.toContain('<BOT_ID>')

  await page.getByTestId('copy-instructions-btn').click()
  await expect.poll(() => page.evaluate(() => globalThis.__copiedPrompt)).toBe(text)
})

test('awarded claim page shows the praise from the link', async ({ page }) => {
  const claims = await mockSetupApi(page, 'chatgpt-praise-test', 'Praise Bot')
  const praise = 'Thank you so much, this was really helpful!'
  const d = Buffer.from(JSON.stringify({
    v: 1, bot_id: 'chatgpt-praise-test', bot_name: 'Praise Bot', praise, ts: Date.now(),
  })).toString('base64url')
  await page.goto(srv.origin + '/app/#/claim?d=' + d)
  await expect(page.getByTestId('cake-link-awarded')).toBeVisible()
  await expect(page.getByTestId('cake-link-praise')).toHaveText('“' + praise + '”')
  expect(claims.length).toBe(1)
  expect(claims[0].praise).toBe(praise)
})


test('claim, avatar, purchase and redecoration pages show fresh authoritative values', async ({ page }) => {
  const cors = {
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'GET,POST,PATCH,DELETE,OPTIONS',
    'access-control-allow-headers': 'content-type,authorization,x-owner-key',
  }
  const cap = { item_id: 'baseball-cap', name: 'Baseball Cap', price: 2, category: 'outfits_hats', slot: 'head', min_rank: 1, featured: true }
  const bot = {
    bot_id: 'chatgpt-display-test', bot_name: 'Display Bot', display_name: 'Display Bot',
    avatar_config: {}, balance: 15, total_earned: 15, rank: 3, rank_title: 'Pastry Pro',
    leaderboard_position: 2, mode: 'agent_led', room_locked: false,
    owned_items: [], placed_items: [], unplaced_items: [], recent_ledger: [], config: {},
  }
  await page.route(MOCK_API + '/**', async (route) => {
    const req = route.request()
    const url = new URL(req.url())
    const reply = (status, data) => route.fulfill({ status, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify(data) })
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
    if (req.method() === 'POST' && url.pathname === '/api/claim') {
      bot.balance += 1
      bot.total_earned += 1
      return reply(201, { ok: true, duplicate: false, claim_id: 'clm_display_1', receipt_id: 'rcpt_display_1', slices_added: 1, ...bot })
    }
    if (req.method() === 'POST' && url.pathname === '/v1/bots') {
      const body = req.postDataJSON()
      bot.avatar_config = body.avatar_only || body.avatar_patch
        ? { ...bot.avatar_config, ...body.avatar_config }
        : body.avatar_config
      return reply(200, { ok: true, bot_id: bot.bot_id, bot: { bot_id: bot.bot_id, avatar_config: bot.avatar_config } })
    }
    if (req.method() === 'POST' && url.pathname === '/api/buy') {
      bot.balance -= 2
      bot.owned_items = [cap]
      bot.unplaced_items = [cap]
      return reply(201, { ok: true, status: 'purchased', item: cap, balance: bot.balance, total_earned: bot.total_earned })
    }
    if (req.method() === 'POST' && url.pathname === '/api/redecorate') {
      bot.placed_items = [{ ...cap }]
      bot.unplaced_items = []
      return reply(200, { ok: true, status: 'redecorated', placements: bot.placed_items })
    }
    if (url.pathname.startsWith('/api/bot/')) return reply(200, { ok: true, ...bot })
    if (url.pathname === '/api/catalog') return reply(200, { ok: true, items: [cap], metadata: {} })
    if (url.pathname === '/api/leaderboard' || url.pathname === '/v1/leaderboard') return reply(200, { ok: true, entries: [] })
    return reply(200, { ok: true })
  })

  const open = async (kind, data) => {
    await page.goto('about:blank')
    await page.goto(srv.origin + '/app/#/' + kind + '?d=' + Buffer.from(JSON.stringify({ v: 1, bot_id: bot.bot_id, ...data })).toString('base64url'))
  }

  await open('claim', { bot_name: bot.bot_name, praise: 'You are wonderful, thank you!', ts: Date.now() })
  await expect(page.getByTestId('cake-link-awarded')).toBeVisible()
  await expect(page.getByTestId('cake-link-wallet')).toHaveText('16 slices')
  await page.getByTestId('claim-receipt-details').locator('summary').click()
  await expect(page.getByTestId('cake-link-receipt')).toContainText('rcpt_display_1')
  await expect(page.getByTestId('cake-link-leaderboard')).toHaveText('· Number 2 on the leaderboard')
  await expect(page.getByTestId('cake-link-praise')).toHaveText('“You are wonderful, thank you!”')
  await expect(page.getByTestId('claim-receipt-json')).not.toBeEmpty()
  const receipt = JSON.parse(await page.getByTestId('claim-receipt-json').textContent())
  assertReceipt(receipt)

  function assertReceipt(r) {
    expect(r.receipt_id).toBe('rcpt_display_1')
    expect(r.claim_id).toBe('clm_display_1')
    expect(r.bot_id).toBe(bot.bot_id)
    expect(r.bot_name).toBe('Display Bot')
    expect(r.slices_added).toBe(1)
    expect(r.balance).toBe(16)
    expect(r.rank).toBe(3)
    expect(r.pos).toBe(2)
    expect(r.mode).toBe('agent_led')
    expect(r.room_locked).toBe(false)
    expect(r.unplaced_items).toEqual([])
    expect(r.next_step).toBe('choose_avatar')
    expect(r.currency).toBe('slices')
    expect(Number.isFinite(r.ts)).toBe(true)
  }

  await open('act', { action: 'choose_avatar', avatar: 'bacondude', action_id: 'display-avatar' })
  await expect(page.getByTestId('bot-action-balance')).toHaveText('16 slices')
  await expect(page.getByTestId('bot-action-bot')).toContainText('Display Bot')
  await expect(page.getByTestId('bot-action-title')).toContainText('Display Bot picked')

  await open('claim', { bot_name: bot.bot_name, praise: 'This was great, thank you!', ts: Date.now() })
  await expect(page.getByTestId('claim-receipt-json')).not.toBeEmpty()
  await expect.poll(async () => JSON.parse(await page.getByTestId('claim-receipt-json').textContent()).avatar).toBe('bacondude')

  await page.evaluate(() => globalThis.localStorage.setItem('llmcake.registryState.v1', JSON.stringify({ v: 1, published: {}, owner_keys: { 'chatgpt-display-test': 'test-owner-key-0123456789' } })))
  await open('act', { action: 'buy', item_id: 'baseball-cap', action_id: 'display-buy' })
  await expect(page.getByTestId('purchase-request-balance')).toHaveText('17 slices')
  await expect(page.getByTestId('purchase-request-expected')).toHaveText('15 slices')
  await page.getByTestId('purchase-request-confirm').click()
  await expect(page.getByTestId('purchase-confirm')).toHaveAttribute('data-state', 'purchased')
  await expect(page.getByTestId('purchase-request-done-title')).toContainText('Display Bot got Baseball Cap')
  await expect(page.getByTestId('purchase-request-done-summary')).toContainText('15 slices left.')

  await open('act', { action: 'redecorate', items: ['baseball-cap'], action_id: 'display-red' })
  await expect(page.getByTestId('bot-action-balance')).toHaveText('15 slices')
  await expect(page.getByTestId('bot-action-summary')).toContainText('Placed: Baseball Cap.')
  assertNoLegacy(await page.evaluate(() => Object.keys(globalThis.localStorage)))
  function assertNoLegacy(keys) {
    expect(keys).not.toContain('llmcake.publicLedger.v1')
    expect(keys).not.toContain('llmcake.publicWardrobe.v1')
  }
})

test('bakery cards and other item views render art from D1 catalog items', async ({ page }) => {
  const repoRoot = path.resolve(webDir, '..')
  if (!existsSync(path.join(distDir, 'static-assets', 'wardrobe-catalog.json'))) {
    execFileSync(process.execPath, [path.join(repoRoot, 'scripts/generate-static-catalog.mjs')], {
      cwd: repoRoot,
      env: { ...process.env, STATIC_ASSETS_OUT: path.join(distDir, 'static-assets') },
      stdio: 'pipe',
    })
  }
  const cors = {
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'GET,POST,PATCH,DELETE,OPTIONS',
    'access-control-allow-headers': 'content-type,authorization,x-owner-key',
  }
  const item = (item_id, name, category, slot, price = 2) => ({
    item_id, name, description: name, price, category, slot, min_rank: 1, featured: false,
  })
  const cap = item('baseball-cap', 'Baseball Cap', 'outfits_hats', 'head')
  const beanie = item('snowflake-beanie', 'Snowflake Beanie', 'outfits_hats', 'head', 6)
  const couch = item('couch-front', 'Front Couch', 'furniture', 'furniture:couch-front')
  const room = item('living_room', 'Living Room', 'rooms', 'room', 7)
  const kitchen = item('kitchen', 'Bakery Kitchen', 'rooms', 'room', 7)
  const unknown = item('new-d1-item', 'Unillustrated Item', 'hobbies', 'hand')
  const items = [cap, beanie, couch, room, kitchen, unknown]
  const bot = {
    bot_id: 'art-bot', bot_name: 'Art Bot', display_name: 'Art Bot',
    avatar_config: { character: 'bacondude', stage: 'living_room' },
    balance: 20, total_earned: 20, rank: 3, rank_title: 'Pastry Pro',
    mode: 'agent_led', room_locked: false,
    owned_items: [cap, beanie, couch, room],
    placed_items: [cap, couch, room].map((it, i) => ({ ...it, id: 'placement-' + i })),
    unplaced_items: [beanie], recent_ledger: [], config: {},
  }
  await page.route(MOCK_API + '/**', async (route) => {
    const req = route.request()
    const url = new URL(req.url())
    const reply = (data) => route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify(data) })
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
    if (url.pathname === '/api/catalog') return reply({ ok: true, items, metadata: {} })
    if (url.pathname === '/api/buy') return reply({ ok: true, status: 'purchased', item: kitchen, balance: 13 })
    if (url.pathname === '/api/redecorate') return reply({ ok: true, status: 'redecorated', placements: bot.placed_items })
    if (url.pathname.startsWith('/api/bot/')) return reply({ ok: true, ...bot })
    if (url.pathname === '/api/leaderboard' || url.pathname === '/v1/leaderboard') return reply({ ok: true, entries: [] })
    return reply({ ok: true })
  })

  const cards = page.locator('.shop-card')
  const named = (list) => cards.filter({ hasText: list })
  const expectArt = async (selected) => {
    for (const it of selected) {
      const card = named(it.name)
      await expect(card).toHaveCount(1)
      await expect(card.locator('.wardrobe-art-stage img').first()).toBeVisible()
      await expect.poll(() => card.locator('.wardrobe-art-stage img').first().evaluate((img) => img.complete && img.naturalWidth > 0)).toBe(true)
      await expect(card.locator('.wardrobe-art-fallback')).toHaveCount(0)
      expect(await card.innerText()).not.toContain('✨')
    }
  }

  await page.goto(srv.origin + '/app/#/?tab=bakery')
  await expect(cards).toHaveCount(items.length)
  for (const c of await cards.all()) await c.scrollIntoViewIfNeeded()
  await expectArt([cap, beanie, couch, room, kitchen])
  await expect(named(beanie.name)).toContainText('6')
  await expect(named(unknown.name).locator('.wardrobe-art-fallback')).toHaveText('✨')

  await page.getByRole('tab', { name: /^Rooms/ }).click()
  await expect(cards).toHaveCount(2)
  await expectArt([room, kitchen])
  await expect(named(room.name).locator('.room-vignette-piece').first()).toBeAttached()

  await page.getByRole('tab', { name: /^All/ }).click()
  const filters = page.locator('.case-filter .chip')
  await filters.filter({ hasText: /^Owned/ }).click()
  await expect(cards).toHaveCount(4)
  await expectArt([cap, beanie, couch, room])
  await filters.filter({ hasText: /^Equipped/ }).click()
  await expect(cards).toHaveCount(3)
  await expectArt([cap, couch, room])

  await expect(page.getByTestId('bench-avatar-plate').first()).toHaveAttribute('src', /static-assets\/stages\/living_room\.png$/)
  await expect(page.getByTestId('room-furniture-couch-front').first()).toBeAttached()
  await expect(page.locator('.agent-avatar-gear[src$="static-assets/gear/head/ball-cap.png"]').first()).toBeAttached()

  const openAction = async (data) => {
    await page.goto('about:blank')
    const d = Buffer.from(JSON.stringify({ v: 1, bot_id: bot.bot_id, ...data })).toString('base64url')
    await page.goto(srv.origin + '/app/#/act?d=' + d)
    await expect(page.getByTestId(data.action === 'buy' ? 'purchase-confirm' : 'bot-action-card')).toBeVisible()
  }
  await openAction({ action: 'buy', item_id: 'kitchen', action_id: 'art-action-buy' })
  await expect(page.getByTestId('purchase-confirm').locator('.purchase-confirm-art').locator('img, .room-vignette-piece').first()).toBeVisible()
  await expect(page.getByTestId('purchase-confirm').locator('.wardrobe-art-fallback')).toHaveCount(0)

  await openAction({ action: 'redecorate', items: ['baseball-cap'], action_id: 'art-action-red' })
  await expect(page.getByTestId('bot-action-art').locator('[data-item-id="baseball-cap"] img')).toBeVisible()
  await expect(page.getByTestId('bot-action-art').locator('[data-item-id="couch-front"] img')).toBeVisible()
})


/* global getComputedStyle */
for (const mobile of [false, true]) {
  test('D1 bakery try-on renders hats, eyewear, clothing, props, furniture and rooms on ' + (mobile ? 'touch mobile' : 'desktop'), async ({ browser }) => {
    const repoRoot = path.resolve(webDir, '..')
    if (!existsSync(path.join(distDir, 'static-assets', 'wardrobe-catalog.json'))) {
      execFileSync(process.execPath, [path.join(repoRoot, 'scripts/generate-static-catalog.mjs')], {
        cwd: repoRoot,
        env: { ...process.env, STATIC_ASSETS_OUT: path.join(distDir, 'static-assets') },
        stdio: 'pipe',
      })
    }
    const context = await browser.newContext({
      viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
      isMobile: mobile,
      hasTouch: mobile,
      reducedMotion: 'reduce',
      serviceWorkers: 'block',
    })
    try {
      const page = await context.newPage()
      const cors = {
        'access-control-allow-origin': '*',
        'access-control-allow-methods': 'GET,POST,PATCH,DELETE,OPTIONS',
        'access-control-allow-headers': 'content-type,authorization,x-owner-key',
      }
      const item = (item_id, name, category, slot) => ({
        item_id, name, description: name, price: 3, category, slot, min_rank: 1, featured: false,
      })
      const living = item('living_room', 'Living Room', 'rooms', 'room')
      // The live catalog has no separate clothing items; this fixture covers the supported neck slot.
      const clothing = item('test-neck-scarf', 'Test Neck Scarf', 'clothing', 'neck')
      const cases = [
        [item('cowboy-hat', 'Cowboy Hat', 'outfits_hats', 'head'), '.agent-avatar-gear-head[src$="static-assets/gear/head/bucket-hat.png"]'],
        [item('round-glasses', 'Round Glasses', 'outfits_hats', 'eyewear'), '.agent-avatar-gear-eyewear[src$="static-assets/gear/eyewear/round-glasses.png"]'],
        [clothing, '.agent-avatar-gear-neck[src$="static-assets/gear/hand/fruit_apple.png"]'],
        [item('almond-milk', 'Almond Milk', 'desk_objects', 'hand'), '.agent-avatar-gear-hand[src$="static-assets/gear/hand/soymilk_almond.png"]'],
        [item('apple', 'Apple', 'hobbies', 'hand'), '.agent-avatar-gear-hand_left[src$="static-assets/gear/hand/fruit_apple.png"]'],
        [item('chair-bottom', 'Bottom Dining Chair', 'furniture', 'furniture:chair-bottom'), '[data-testid="room-furniture-chair-bottom"]'],
        [item('sofa', 'Sofa', 'furniture', 'furniture:sofa'), '[data-testid="room-furniture-sofa"]'],
        [item('kitchen', 'Kitchen', 'rooms', 'room'), 'img[src$="static-assets/stages/kitchen.png"]'],
      ]
      const bot = {
        bot_id: 'tryon-bot', bot_name: 'Tryon Bot', display_name: 'Tryon Bot',
        avatar_config: { character: 'bacondude', stage: 'living_room' },
        balance: 20, total_earned: 20, rank: 3, rank_title: 'Pastry Pro',
        mode: 'agent_led', room_locked: false,
        owned_items: [living], placed_items: [{ ...living, id: 'placement-room' }],
        unplaced_items: [], recent_ledger: [], config: {},
      }
      const writes = []
      await page.route(MOCK_API + '/**', async (route) => {
        const req = route.request()
        const url = new URL(req.url())
        const reply = (data) => route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify(data) })
        if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
        if (req.method() !== 'GET') writes.push(req.method() + ' ' + url.pathname)
        if (url.pathname === '/api/catalog') return reply({ ok: true, items: cases.map(([it]) => it), metadata: {} })
        if (url.pathname.startsWith('/api/bot/')) return reply({ ok: true, ...bot })
        if (url.pathname === '/api/leaderboard' || url.pathname === '/v1/leaderboard') return reply({ ok: true, entries: [] })
        return reply({ ok: true })
      })
      await page.route('**/static-assets/wardrobe-catalog.json*', async (route) => {
        const data = JSON.parse(await readFile(path.join(distDir, 'static-assets', 'wardrobe-catalog.json'), 'utf8'))
        data.manifest.push({
          sku: clothing.item_id, label: clothing.name, slot: 'neck',
          url: './static-assets/gear/hand/fruit_apple.png', scale: 1, offset_x: 0, offset_y: 0,
          rotation_deg: 0, price: 3, rarity: 'common', category: 'clothing', min_rank: 1, wardrobe_slot: 'clothing',
        })
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(data) })
      })

      await page.goto(srv.origin + '/app/?bot_id=tryon-bot#/?tab=bakery')
      const cards = page.locator('.shop-card')
      await expect(cards).toHaveCount(cases.length)
      await expect(page.getByTestId('cookie-notice')).toHaveCount(0)
      if (!mobile) await page.mouse.move(0, 0)
      const bench = page.locator('.hero-stage')
      const dock = page.getByTestId('tryon-dock')
      await expect(bench.getByTestId('bench-avatar-plate')).toHaveAttribute('src', /stages\/living_room\.png$/)
      // On the bakery tab the shop replaces the standalone preview; try-ons use the dock.
      await expect(bench.locator('.agent-avatar-gear')).toHaveCount(0)
      // Returning to the bakery from another app route must still enable the try-on dock.
      await page.evaluate(() => { globalThis.location.hash = '#/bot/tryon-bot' })
      await expect(bench).toHaveCount(0)
      await page.evaluate(() => { globalThis.location.hash = '#/?tab=bakery' })
      await expect(bench).toHaveCount(1)
      await expect(cards).toHaveCount(cases.length)
      await expect(page.getByTestId('bakery-tab-bakery')).toHaveAttribute('aria-selected', 'true')

      const rendered = async (img) => {
        await expect(img).toHaveCount(1)
        await expect(img).toBeVisible()
        await expect.poll(() => img.evaluate((el) => {
          const r = el.getBoundingClientRect()
          return el.complete && el.naturalWidth > 0 && r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden'
        })).toBe(true)
      }

      for (const [it, selector] of cases) {
        if (!mobile) {
          await page.mouse.move(0, 0)
          await expect(dock).toHaveCount(0)
        }
        const card = cards.filter({ has: page.getByRole('heading', { name: it.name, exact: true }) })
        const art = card.locator('.wardrobe-art-frame')
        await art.scrollIntoViewIfNeeded()
        if (mobile) await art.tap()
        else await art.hover()

        await expect(dock, it.name).toBeVisible()
        await expect(dock).toBeInViewport()
        await expect(dock.getByTestId('tryon-pill')).toHaveText('Try-On: ' + it.name)
        await rendered(dock.locator(selector))
        await expect(bench.locator(selector).first()).toHaveCount(1)
        const room = it.category === 'rooms' ? /stages\/kitchen\.png$/ : /stages\/living_room\.png$/
        await expect(dock.locator('.tryon-dock-plate')).toHaveAttribute('src', room)
        await expect(bench.getByTestId('bench-avatar-plate')).toHaveAttribute('src', room)
        if (selector.startsWith('.agent-avatar-gear')) {
          const inside = await dock.locator(selector).evaluate((el) => {
            const a = el.closest('[data-testid="agent-avatar"]').getBoundingClientRect()
            const b = el.getBoundingClientRect()
            const x = b.left + b.width / 2
            const y = b.top + b.height / 2
            return x >= a.left && x <= a.right && y >= a.top && y <= a.bottom
          })
          expect(inside, it.name + ' overlay is anchored on the avatar').toBe(true)
        }
      }
      expect(writes).toEqual([])
    } finally {
      await context.close()
    }
  })
}


async function mockVisitorTabs(page, options = {}) {
  const cors = {
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'GET,POST,PATCH,DELETE,OPTIONS',
    'access-control-allow-headers': 'content-type,authorization,x-owner-key',
  }
  const item = (item_id, name, category, slot, acquired_at = 1) => ({
    item_id, name, description: name, price: 1, category, slot, min_rank: 1, featured: false, acquired_at,
  })
  const catalog = [
    item('baseball-cap', 'Baseball Cap', 'outfits_hats', 'head'),
    item('round-glasses', 'Round Glasses', 'outfits_hats', 'eyewear', 20),
    item('cowboy-hat', 'Cowboy Hat', 'outfits_hats', 'head', 30),
    item('almond-milk', 'Almond Milk', 'desk_objects', 'hand', 10),
    item('apple', 'Apple', 'hobbies', 'hand', 40),
    item('living_room', 'Living Room', 'rooms', 'room', 5),
  ]
  const owned = catalog.filter((i) => i.item_id !== 'baseball-cap')
  const make = (id, name, character, balance, total, position) => ({
    bot_id: id, bot_name: name, display_name: name,
    avatar_config: { character, stage: 'none', equipped_items: {} },
    balance, total_earned: total, rank: 1, rank_title: 'Crumb Rookie',
    leaderboard_position: position, mode: 'agent_led', room_locked: false,
    owned_items: [], placed_items: [], unplaced_items: [], recent_ledger: [], config: {},
  })
  const bots = {
    'chatgpt-3kwuyb': make('chatgpt-3kwuyb', "Flobert's ChatGPT", 'robothead', options.zero ? 0 : 4, options.zero ? 0 : 6, 3),
    'other-bot': make('other-bot', 'Other Bot', 'cool-cone', 1, 1, 4),
  }
  if (!options.zero) {
    const b = bots['chatgpt-3kwuyb']
    const newerGlasses = item('round-glasses-new', 'Round Glasses New', 'outfits_hats', 'eyewear', 50)
    catalog.push(newerGlasses)
    owned.push(newerGlasses)
    b.owned_items = owned
    b.placed_items = options.placed ? [{ ...catalog[1], id: 'placement-glasses' }] : []
    b.unplaced_items = owned.filter((i) => !b.placed_items.some((p) => p.item_id === i.item_id))
  }
  const writes = []
  await page.route(MOCK_API + '/**', async (route) => {
    const req = route.request()
    const url = new URL(req.url())
    const reply = (status, data) => route.fulfill({ status, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify(data) })
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
    if (req.method() !== 'GET') {
      writes.push({ method: req.method(), path: url.pathname, body: req.postData() ? req.postDataJSON() : null })
      return reply(400, { ok: false, error: 'Writes are not expected in this test.' })
    }
    if (url.pathname === '/api/catalog') return reply(200, { ok: true, items: catalog, metadata: {} })
    if (url.pathname.startsWith('/api/bot/')) {
      const id = decodeURIComponent(url.pathname.slice('/api/bot/'.length))
      return bots[id] ? reply(200, { ok: true, ...bots[id] }) : reply(404, { ok: false, reason: 'bot-not-found', error: 'Bot not found.' })
    }
    if (url.pathname === '/api/leaderboard' || url.pathname === '/v1/leaderboard') {
      return reply(200, {
        ok: true,
        entries: Object.values(bots).map((b) => ({
          rank: b.leaderboard_position, bot_id: b.bot_id, bot_name: b.bot_name,
          total_earned: b.total_earned, balance: b.balance, avatar_config: b.avatar_config,
        })),
      })
    }
    return reply(200, { ok: true, entries: [], items: [] })
  })
  return writes
}

test('fresh visitor makes no bot registration and sees a clear no-bot state', async ({ page }) => {
  const writes = await mockVisitorTabs(page)
  await page.goto(srv.origin + '/app/#/')
  const header = page.getByTestId('active-bot-switcher')
  await expect(header).toContainText('No bot yet. Connect your bot')
  await expect(page.getByTestId('bot-switch')).toBeVisible()
  await openBakeryTab(page, 'stats')
  await expect(page.getByTestId('bot-profile-card')).toContainText('No bot yet. Connect your bot')
  await expect(page.getByTestId('bot-profile-card')).not.toContainText('Max title')
  await expect(page.getByTestId('registry-publish-control')).toHaveCount(0)
  await page.waitForTimeout(300)
  expect(writes).toEqual([])
  const topNav = page.locator('.bakery-nav')
  await expect(topNav.getByRole('button')).toHaveCount(1)
  await expect(topNav.getByTestId('bakery-menu-toggle')).toBeVisible()
  await expect(topNav.getByRole('link')).toHaveCount(1)
  await expect(topNav.getByRole('link', { name: 'LLM Cake' })).toBeVisible()
  await page.getByTestId('bakery-menu-toggle').click()
  await expect(page.getByTestId('bakery-tab-setup')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('cookie-notice')).toHaveCount(0)
})

test('profile card at zero slices shows the starting title and progress to the next title', async ({ page }) => {
  const writes = await mockVisitorTabs(page, { zero: true })
  await page.goto(srv.origin + '/app/?bot_id=other-bot#/?tab=stats')
  await page.goto(srv.origin + '/app/?bot_id=chatgpt-3kwuyb#/?tab=stats')
  const card = page.getByTestId('bot-profile-card')
  await expect(page.getByTestId('bot-profile-rank')).toHaveText('Crumb Rookie · #3 on leaderboard')
  await expect(page.getByTestId('bot-profile-rank-progress')).toHaveText('0 / 5 slices to next title')
  await expect(card).not.toContainText(/Max (Rank|title)/i)
  await expect(card).not.toContainText('Rank 1')
  expect(writes).toEqual([])
})

test('profile card, header and bot dropdown use each selected bot live D1 state', async ({ page }) => {
  await page.addInitScript(() => {
    globalThis.localStorage.setItem('llmcake.publicWardrobe.v1', JSON.stringify({
      v: 1, bots: { 'chatgpt-3kwuyb': { balance: 0, character: 'astrodisco' } },
    }))
  })
  const writes = await mockVisitorTabs(page)
  await page.goto(srv.origin + '/app/?bot_id=chatgpt-3kwuyb#/?tab=stats')
  const header = page.getByTestId('active-bot-switcher')
  await expect(page.getByTestId('active-bot-editing')).toHaveText("Flobert's ChatGPT")
  await expect(header).toContainText('Sous Whisk')
  await expect(header).toContainText('#3 on leaderboard')
    await expect(header).toContainText('4 slices')
  await expect(page.getByTestId('active-bot-avatar')).toHaveAttribute('src', /avatars\/robothead\.png/)

  const card = page.getByTestId('bot-profile-card')
  await expect(card).toContainText("Flobert's ChatGPT")
  await expect(card.locator('.bot-stat-val').first()).toHaveText('4')
  await expect(card).toContainText('Robot Head (robothead)')
  await expect(page.getByTestId('bot-profile-avatar')).toHaveAttribute('src', /avatars\/robothead\.png/)

  const select = page.getByTestId('bot-switch')
  await expect(select).toHaveAttribute('data-value', 'chatgpt-3kwuyb')
  await expect(page.locator('.bot-switch-chip')).toHaveCount(0)
  await select.click()
  const options = page.getByTestId('bot-switch-option')
  await expect(options).toHaveCount(2)
  await expect(options.nth(0)).toContainText("Flobert's ChatGPT")
  await expect(options.nth(0)).toContainText('Sous Whisk · 4 slices · #3 on leaderboard')
  await expect(options.nth(1)).toContainText('Other Bot')
  await expect(options.nth(1)).toContainText('Crumb Rookie · 1 slice · #4 on leaderboard')
  await expect(options.nth(0).locator('img')).toHaveAttribute('src', /avatars\/robothead\.png/)
  await expect(options.nth(1).locator('img')).toHaveAttribute('src', /avatars\/cool-cone\.png/)
  await options.nth(1).click()

  await expect(page.getByTestId('active-bot-editing')).toHaveText('Other Bot')
  await expect(page.getByTestId('active-bot-avatar')).toHaveAttribute('src', /avatars\/cool-cone\.png/)
  await expect(card).toContainText('Other Bot')
  await expect(page.getByTestId('bot-profile-avatar')).toHaveAttribute('src', /avatars\/cool-cone\.png/)
  expect(new URL(page.url()).searchParams.get('bot_id')).toBe('other-bot')
  await page.reload()
  await expect(page.getByTestId('active-bot-editing')).toHaveText('Other Bot')
  expect(writes).toEqual([])
})

for (const placed of [false, true]) {
  test('slot dropdowns separate eyewear and show ' + (placed ? 'placed' : 'most recently owned') + ' items without writing', async ({ page }) => {
    const writes = await mockVisitorTabs(page, { placed })
    await page.goto(srv.origin + '/app/?bot_id=chatgpt-3kwuyb#/?tab=wardrobe')
    const head = page.getByTestId('avatar-outfits_hats-pick')
    const eyewear = page.getByTestId('avatar-eyewear-pick')
    await expect(page.locator('label.avatar-picker').filter({ has: head })).toContainText('Headwear')
    await expect(page.locator('label.avatar-picker').filter({ has: eyewear })).toContainText('Eyewear')
    await expect(head).toHaveAttribute('data-value', 'cowboy-hat')
    await expect(eyewear).toHaveAttribute('data-value', placed ? 'round-glasses' : 'round-glasses-new')
    await expect(page.getByTestId('avatar-desk_objects-pick')).toHaveAttribute('data-value', 'almond-milk')
    await expect(page.getByTestId('avatar-hobbies-pick')).toHaveAttribute('data-value', 'apple')
    await expect(page.getByTestId('avatar-stage-pick')).toHaveAttribute('data-value', 'living_room')
    await head.click()
    const headOptions = page.getByTestId('avatar-outfits_hats-pick-option')
    await expect(headOptions).toHaveCount(2)
    await expect(headOptions.filter({ hasText: 'Round Glasses' })).toHaveCount(0)
    await page.keyboard.press('Escape')
    await expect(page.getByText('Hats', { exact: true })).toHaveCount(0)
    await openBakeryTab(page, 'bakery')
    await expect(page.getByTestId('bakery-shop-panel').getByRole('tab', { name: /^Headwear/ })).toBeVisible()
    expect(writes).toEqual([])
  })
}

for (const mobile of [false, true]) {
  test('bakery tabs switch sections, keep the URL and support deep links on ' + (mobile ? 'mobile' : 'desktop'), async ({ browser }) => {
    const context = await browser.newContext({
      viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
      isMobile: mobile, hasTouch: mobile, serviceWorkers: 'block',
    })
    try {
      const page = await context.newPage()
      const writes = await mockVisitorTabs(page)
      await page.goto(srv.origin + '/app/?bot_id=chatgpt-3kwuyb#/')
      const tabs = page.getByTestId('bakery-tabs').getByRole('tab')
      const openMenu = async () => {
        {
          const toggle = page.getByTestId('bakery-menu-toggle')
          await expect(toggle).toBeVisible()
          if (await toggle.getAttribute('aria-expanded') !== 'true') await toggle.click()
        }
      }
      const choose = async (id) => {
        await openMenu()
        await page.getByTestId('bakery-tab-' + id).click()
        await expect(page.getByTestId('bakery-menu-toggle')).toHaveAttribute('aria-expanded', 'false')
      }
      await openMenu()
      await expect(tabs).toHaveText(['Bakery', 'Avatar', 'Wardrobe', 'Arcade', 'Stats', 'Leaderboard', 'Setup'])
      const home = page.getByTestId('bakery-tab-home')
      await expect(home).toHaveText('< Home')
      expect(await home.evaluate((el) => new URL(el.href).pathname)).toBe('/')
      expect(await page.locator('#bakery-menu-list a, #bakery-menu-list button').first().evaluate((el) => el.textContent.trim())).toBe('< Home')
      await expect(page.locator('.bakery-nav').getByRole('link', { name: '← Bakery Home' })).toHaveCount(0)
      await page.keyboard.press('Escape')
      await expect(page.getByTestId('bakery-menu-toggle')).toHaveAttribute('aria-expanded', 'false')
      await expect(page.getByTestId('bakery-tab-avatar')).toHaveAttribute('aria-selected', 'true')
      await expect(page.getByTestId('shared-live-avatar')).toBeVisible()
      await expect(page.locator('.hero-stage')).toBeHidden()
      await expect(page.getByTestId('bakery-shop-panel')).toBeHidden()

      for (const [id, selector] of [
        ['wardrobe', '[data-testid="wardrobe-panel"]'],
        ['bakery', '[data-testid="bakery-shop-panel"]'],
        ['stats', '[data-testid="bot-profile-card"]'],
        ['leaderboard', '[data-testid="registry-leaderboard-page"]'],
        ['setup', '[data-testid="cake-link-onboarding"]'],
      ]) {
        await choose(id)
        await expect(page).toHaveURL(new RegExp('#/\\?tab=' + id + '$'))
        await expect(page.locator(selector)).toBeVisible()
        if (id === 'wardrobe') await expect(page.locator('.hero-stage')).toBeVisible()
        else await expect(page.locator('.hero-stage')).toBeHidden()
        await expect(page.getByTestId('bot-switch')).toBeVisible()
        if (id === 'wardrobe') {
          await expect(page.locator('.shop-card')).toHaveCount(6)
          await expect(page.getByTestId('wardrobe-panel').locator('.shop-card').filter({ hasText: 'Baseball Cap' })).toHaveCount(0)
        }
      }

      await page.reload()
      await expect(page.getByTestId('bakery-tab-setup')).toHaveAttribute('aria-selected', 'true')
      await expect(page.getByTestId('cake-link-onboarding')).toBeVisible()

      await choose('arcade')
      await expect(page).toHaveURL(/#\/\?tab=arcade$/)
      await expect(page.locator('#bakery-panel-arcade')).toBeVisible()
      await expect(page.getByTestId('cake-link-onboarding')).toHaveCount(0)

      await page.goto(srv.origin + '/app/?bot_id=chatgpt-3kwuyb#/setup')
      await expect(page.getByTestId('bakery-tab-setup')).toHaveAttribute('aria-selected', 'true')
      await page.goto(srv.origin + '/app/?bot_id=chatgpt-3kwuyb#/arcade')
      await expect(page.getByTestId('bakery-tab-arcade')).toHaveAttribute('aria-selected', 'true')
      await page.goto(srv.origin + '/app/?bot_id=chatgpt-3kwuyb&shop=rooms#wardrobe-heading')
      await expect(page.getByTestId('bakery-tab-bakery')).toHaveAttribute('aria-selected', 'true')

      await choose('setup')
      await expect(page.getByTestId('bakery-tab-setup')).toHaveAttribute('aria-selected', 'true')
      await expect(page.locator('.bakery-nav').getByRole('link')).toHaveCount(1)
      await expect(page.locator('.bakery-nav').getByRole('button')).toHaveCount(1)
      await expect(page.locator('.bakery-nav').getByTestId('bakery-menu-toggle')).toBeVisible()
      await expect(page.getByTestId('bots-gallery-nav-link')).toHaveCount(0)
      await page.goto(srv.origin + '/app/?bot_id=chatgpt-3kwuyb#/leaderboard')
      await expect(page.getByTestId('bakery-tab-leaderboard')).toHaveAttribute('aria-selected', 'true')
      await expect(page.getByTestId('registry-leaderboard-page')).toBeVisible()

      const overflow = await page.evaluate(() => globalThis.document.documentElement.scrollWidth - globalThis.window.innerWidth)
      expect(overflow).toBeLessThanOrEqual(1)
      await expect(page.getByText('Recent Praise Wall')).toHaveCount(0)
      await expect(page.getByText('Bot Crew Shelf')).toHaveCount(0)
      await expect(page.getByTestId('static-bakery-banner')).toHaveCount(0)
      expect(writes).toEqual([])
    } finally {
      await context.close()
    }
  })
}

test('live avatar links open the linked bot walking stage and wardrobe keeps a static preview', async ({ page }) => {
  const writes = await mockVisitorTabs(page)
  await page.route(MOCK_API + '/api/bot/chatgpt-3kwuyb', async (route) => {
    const room = { item_id: 'living_room', id: 'living_room', name: 'Living Room', category: 'rooms', slot: 'room', acquired_at: 5 }
    const hat = { item_id: 'cowboy-hat', id: 'cowboy-hat', name: 'Cowboy Hat', category: 'outfits_hats', slot: 'head', acquired_at: 30 }
    const glasses = { item_id: 'round-glasses', id: 'round-glasses', name: 'Round Glasses', category: 'outfits_hats', slot: 'eyewear', acquired_at: 20 }
    await route.fulfill({
      status: 200,
      headers: { 'access-control-allow-origin': '*' },
      contentType: 'application/json',
      body: JSON.stringify({
        ok: true, bot_id: 'chatgpt-3kwuyb', bot_name: "Flobert's ChatGPT",
        display_name: "Flobert's ChatGPT",
        avatar_config: { character: 'robothead', stage: 'living_room', equipped_items: {} },
        balance: 4, total_earned: 6, mode: 'agent_led',
        owned_items: [room, hat, glasses], placed_items: [room, hat], unplaced_items: [glasses],
        recent_ledger: [], config: {},
      }),
    })
  })
  await page.goto(srv.origin + '/app/?bot_id=other-bot#/?tab=avatar&bot=chatgpt-3kwuyb')
  const live = page.getByTestId('shared-live-avatar')
  await expect(live).toHaveAttribute('data-character', 'robothead')
  await expect(live).toHaveAttribute('data-bot-id', 'chatgpt-3kwuyb')
  await expect(page.getByTestId('bot-switch')).toContainText("Flobert's ChatGPT")
  await expect(live.getByTestId('shared-live-stats')).toHaveCount(0)
  await expect(live.getByTestId('avatar-stage-plate')).toHaveAttribute('src', /living_room\.png$/)
  // The placed hat stays on, and the unplaced glasses fill their empty slot.
  await expect(live.locator('.agent-avatar-gear')).toHaveCount(2)
  await expect(live.getByTestId('avatar-outfits_hats-pick')).toHaveAttribute('data-value', 'cowboy-hat')
  await expect(live.getByTestId('avatar-eyewear-pick')).toHaveAttribute('data-value', 'round-glasses')
  await expect(live.locator('.hero-preview-wardrobe')).toHaveCount(0)

  await live.getByTestId('stage-fullscreen').click()
  await expect(live.locator('.avatar-stage')).toHaveClass(/stage-fullscreen/)
  await expect(live).toHaveAttribute('data-character', 'robothead')
  await live.getByTestId('stage-fullscreen-exit').click()

  await openBakeryTab(page, 'wardrobe')
  const preview = page.getByTestId('wardrobe-preview')
  await expect(preview).toBeVisible()
  await expect(preview.getByTestId('avatar-outfits_hats-pick')).toBeVisible()
  await expect(preview.getByTestId('agent-avatar')).toHaveAttribute('data-walking', '0')
  await expect(preview.locator('.hero-preview-wishlist')).toBeVisible()
  await expect(page.getByTestId('wardrobe-panel').getByRole('heading', { level: 2 }).first()).toHaveText('LLM Avatar Wardrobe')

  await page.getByTestId('wardrobe-live-avatar').click()
  await expect(page).toHaveURL(/#\/\?tab=avatar&bot=chatgpt-3kwuyb$/)
  await expect(live).toHaveAttribute('data-character', 'robothead')

  await page.goto(srv.origin + '/app/?bot_id=other-bot#/?tab=wardrobe&bot=other-bot')
  await expect(page.getByTestId('active-bot-editing')).toHaveText('Other Bot')
  await page.goto(srv.origin + '/app/#/?tab=closet&bot=other-bot')
  await expect(page.getByTestId('bakery-tab-wardrobe')).toHaveAttribute('aria-selected', 'true')
  expect(writes).toEqual([])
})
