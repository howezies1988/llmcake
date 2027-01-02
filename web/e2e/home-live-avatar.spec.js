/* global setTimeout, sessionStorage */
import { test, expect } from '@playwright/test'
import http from 'node:http'
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const webDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const root = path.resolve(webDir, '..')
const siteDir = path.join(webDir, 'dist-home-live-e2e')
const API = 'https://cake-api.mock.test'
const types = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2', '.ttf': 'font/ttf',
}
let server
let origin

test.beforeAll(async () => {
  test.setTimeout(120000)
  const lockDir = siteDir + '.lock'
  while (true) {
    try {
      mkdirSync(lockDir)
      break
    } catch (error) {
      if (error.code !== 'EEXIST') throw error
      await new Promise((resolve) => setTimeout(resolve, 200))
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
      const appDir = path.join(siteDir, 'app')
      execFileSync('npx', ['vite', 'build', '--bypass-lock', '--outDir', appDir, '--emptyOutDir'], {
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
  } finally {
    rmSync(lockDir, { recursive: true, force: true })
  }
  server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://127.0.0.1')
      let file = path.join(siteDir, decodeURIComponent(url.pathname))
      if (url.pathname.endsWith('/')) file = path.join(file, 'index.html')
      const body = await readFile(file)
      res.writeHead(200, { 'content-type': types[path.extname(file)] || 'application/octet-stream' })
      res.end(body)
    } catch {
      res.writeHead(404)
      res.end()
    }
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  origin = 'http://127.0.0.1:' + server.address().port
})

test.afterAll(async () => {
  if (server) await new Promise((resolve) => server.close(resolve))
})

async function mock(page) {
  const requests = []
  const writes = []
  const item = (item_id, category, slot) => ({ item_id, id: item_id, name: item_id, category, slot, acquired_at: 1 })
  const kitchen = item('room-kitchen', 'rooms', 'room')
  const fridge = item('fridge', 'furniture', 'furniture:fridge')
  const hat = item('cowboy-hat', 'outfits_hats', 'hair')
  const glasses = item('round-glasses', 'outfits_hats', 'eyewear')
  const bots = {
    'chatgpt-3kwuyb': {
      bot_id: 'chatgpt-3kwuyb', bot_name: "Flobert's ChatGPT", display_name: "Flobert's ChatGPT",
      avatar_config: { character: 'robothead', stage: 'none', equipped_items: {} },
      balance: 4, total_earned: 6, owned_items: [hat, glasses],
      placed_items: [glasses], unplaced_items: [hat], recent_ledger: [],
    },
    'other-bot': {
      bot_id: 'other-bot', bot_name: 'Other Bot', display_name: 'Other Bot',
      avatar_config: { character: 'cool-cone', stage: 'none', equipped_items: {} },
      balance: 0, total_earned: 0, owned_items: [hat, kitchen], placed_items: [], unplaced_items: [hat, kitchen], recent_ledger: [],
    },
    'new-bot': {
      bot_id: 'new-bot', bot_name: 'New Bot', display_name: 'New Bot',
      // Stale avatar settings and unpurchased placements must not decorate a chosen bot.
      avatar_config: { character: '', stage: 'kitchen', equipped_items: { hair: 'cowboy-hat' } },
      balance: 3, total_earned: 3, owned_items: [hat, glasses],
      placed_items: [kitchen, fridge], unplaced_items: [hat, glasses], recent_ledger: [],
    },
    'glasses-bot': {
      bot_id: 'glasses-bot', bot_name: 'Glasses Bot', display_name: 'Glasses Bot',
      avatar_config: { character: '', stage: 'kitchen', equipped_items: {} },
      balance: 3, total_earned: 4, owned_items: [hat, glasses, kitchen, fridge],
      placed_items: [glasses], unplaced_items: [hat, kitchen, fridge], recent_ledger: [],
    },
    'kitchen-bot': {
      bot_id: 'kitchen-bot', bot_name: 'Kitchen Bot', display_name: 'Kitchen Bot',
      avatar_config: { character: 'robothead', stage: 'kitchen', equipped_items: {} },
      balance: 1, total_earned: 1, owned_items: [kitchen, fridge], placed_items: [kitchen, fridge], unplaced_items: [], recent_ledger: [],
    },
  }
  await page.route((url) => url.origin === API || url.hostname.endsWith('workers.dev'), async (route) => {
    const req = route.request()
    const url = new URL(req.url())
    const headers = {
      'access-control-allow-origin': '*',
      'access-control-allow-headers': 'content-type,authorization,x-owner-key',
      'access-control-allow-methods': 'GET,POST,PATCH,OPTIONS',
    }
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers })
    if (req.method() !== 'GET') {
      writes.push(url.pathname)
      return route.fulfill({ status: 400, headers, body: '{}' })
    }
    if (url.pathname.startsWith('/api/bot/')) {
      const id = decodeURIComponent(url.pathname.slice('/api/bot/'.length))
      requests.push(id)
      return route.fulfill({
        status: bots[id] ? 200 : 404, headers, contentType: 'application/json',
        body: JSON.stringify(bots[id] ? { ok: true, ...bots[id] } : { ok: false }),
      })
    }
    if (url.pathname === '/api/leaderboard') {
      return route.fulfill({
        status: 200, headers, contentType: 'application/json',
        body: JSON.stringify({ ok: true, entries: Object.values(bots) }),
      })
    }
    if (url.pathname === '/api/catalog') {
      return route.fulfill({
        status: 200, headers, contentType: 'application/json',
        body: JSON.stringify({
          ok: true,
          items: [
            { item_id: 'nap-mask', name: 'Nap Mask', price: 2, category: 'outfits_hats', slot: 'eyewear', min_rank: 1, active: true },
            { item_id: 'snowflake-beanie', name: 'Snowflake Beanie', price: 3, category: 'outfits_hats', slot: 'head', min_rank: 1, active: true },
            { item_id: 'cowboy-hat', name: 'Cowboy Hat', price: 3, category: 'outfits_hats', slot: 'head', min_rank: 1, active: true },
            { item_id: 'round-glasses', name: 'Round Glasses', price: 2, category: 'outfits_hats', slot: 'eyewear', min_rank: 1, active: true },
            { item_id: 'kitchen', name: 'Kitchen', price: 7, category: 'rooms', slot: 'room', min_rank: 1, active: true },
          ],
        }),
      })
    }
    return route.fulfill({ status: 200, headers, contentType: 'application/json', body: JSON.stringify({ ok: true, entries: [], items: [] }) })
  })
  return { requests, writes, bots }
}

async function expectOriginalHero(page) {
  const hero = page.locator('#top .arcade-stage')
  await expect(hero.locator('.arcade-stage-player')).toHaveText('PLAYER 1')
  await expect(hero.locator('.arcade-stage-caption')).toHaveText('BAKERY RABBIT')
  await expect(hero.locator('.arcade-stage-cast img.arcade-hero-rabbit')).toHaveAttribute('src', '/arcade/rabbit-hero.png')
  await expect(hero.getByTestId('hero-scene')).toBeVisible()
  await expect(hero.locator('[data-hero-prop]')).toHaveCount(5)
  await expect(page.locator('.arcade-banner')).toHaveCount(0)
  await expect(hero.getByTestId('shared-live-avatar')).toHaveCount(0)
  await expect(hero.getByRole('combobox')).toHaveCount(0)
}

async function chooseBot(page, live, id) {
  await live.getByTestId('live-bot-switch').click()
  await live.locator('[data-testid="live-bot-switch-option"][data-value="' + id + '"]').click()
}

async function expectPlain(live, glasses = false) {
  await expect(live).toHaveAttribute('data-status', 'ready')
  const id = await live.getAttribute('data-bot-id')
  const kitchen = id !== 'chatgpt-3kwuyb' && id !== 'new-bot'
  await expect(live).toHaveAttribute('data-stage', kitchen ? 'kitchen' : 'none')
  const plate = live.getByTestId('avatar-stage-plate')
  if (kitchen) {
    await expect(plate).toBeVisible()
    await expect(plate).toHaveAttribute('src', /stages\/kitchen\.png$/)
    await expect.poll(() => plate.evaluate((el) => el.complete && el.naturalWidth)).toBeGreaterThan(0)
  } else {
    await expect(plate).toHaveCount(0)
    await expect(live.locator('.avatar-stage')).toHaveClass(/plain/)
    await expect(live.locator('.avatar-stage-plate')).toHaveCount(0)
  }
  // Furniture that the bot does not own is never added.
  await expect(live.locator('.room-furniture')).toHaveCount(0)
  await expect(live.getByTestId('avatar-outfits_hats-pick')).toHaveAttribute('data-value', 'cowboy-hat')
  await expect(live.getByTestId('avatar-outfits_hats-pick')).toHaveText('Cowboy Hat')
  await expect(live.getByTestId('avatar-eyewear-pick')).toHaveAttribute('data-value', glasses ? 'round-glasses' : '')
  await expect(live.getByTestId('avatar-desk_objects-pick')).toHaveAttribute('data-value', '')
  await expect(live.getByTestId('avatar-hobbies-pick')).toHaveAttribute('data-value', '')
  await expect(live.getByTestId('avatar-stage-pick')).toHaveAttribute('data-value', kitchen ? 'room-kitchen' : 'none')
  await expect(live.getByTestId('agent-avatar')).not.toHaveAttribute('data-custom-src', /.+/ )
  await expect(live.locator('.agent-avatar-gear')).toHaveCount(glasses ? 2 : 1)
  await expect(live.locator('.agent-avatar-gear[src$="bucket-hat.png"]')).toHaveCount(1)
  if (glasses) await expect(live.locator('.agent-avatar-gear[src$="round-glasses.png"]')).toHaveCount(1)
  for (const slot of ['desk_objects', 'hobbies']) {
    await expect(live.getByTestId('avatar-' + slot + '-pick')).toHaveText('None')
  }
  await expect(live.getByTestId('avatar-eyewear-pick')).toHaveText(glasses ? 'Round Glasses' : 'None')
}

async function expectDemoEconomy(live) {
  await expect(live.getByTestId('live-avatar-slices')).toHaveText('12 slices available')
  await expect(live.getByTestId('live-avatar-cakes')).toHaveText('1 cake')
  await expect(live.getByTestId('front-set-badge')).toHaveText('Rank 2 · Sous Whisk')
  const bowl = live.getByTestId('live-avatar-bowl')
  await expect(bowl).toContainText('5/7 slices')
  const pips = bowl.locator('.grid > span')
  await expect(pips).toHaveCount(7)
  await expect(bowl.locator('.grid > span.bg-frosting')).toHaveCount(5)
  await expect(bowl.locator('.grid > span.bg-cream')).toHaveText(['6', '7'])
  const wish = live.getByTestId('live-avatar-wishlist')
  await expect(wish).toContainText('Suggested Next Unlock')
  await expect(wish).toContainText('Nap Mask')
  await expect(wish).toContainText('2/2 slices — Ready!')
  await expect(wish.locator('.bg-candle')).toHaveAttribute('style', /width: 100%/)
}

test('first visit shows the Bakery Rabbit walking in the kitchen live view with every kitchen object', async ({ page }, testInfo) => {
  const calls = await mock(page)
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto(origin + '/')
  const live = page.locator('#shop').getByTestId('shared-live-avatar')
  await expect(live).toHaveAttribute('data-status', 'ready')
  await expect(live).toHaveAttribute('data-character', 'cool-bunny')
  await expect(live.getByText('Live avatar', { exact: true })).toBeVisible()
  await expect(live.locator('h3')).toHaveText('Bakery Rabbit')
  await expectDemoEconomy(live)
  expect(calls.requests).toEqual([])
  await expect(live.getByTestId('avatar-stage-plate')).toHaveAttribute('src', /stages\/kitchen\.png$/)
  const avatar = live.locator('.avatar-stage').getByTestId('agent-avatar')
  await expect(avatar).toHaveCount(1)
  await expect(avatar).toHaveClass(/agent-avatar-sprite/)
  await expect(avatar).toHaveAttribute('aria-label', 'Bot avatar')
  await expect(live.locator('.agent-avatar-strip')).toHaveCSS('background-image', /\/static-assets\/avatars\/cool-bunny\.png/)
  await expect(avatar.locator('canvas.agent-avatar-walk')).toHaveCount(1)
  await expect(avatar.locator('canvas.agent-avatar-walk')).toBeVisible()
  await expect(live.locator('.avatar-stage [data-custom-src], .avatar-stage .arcade-hero-rabbit, .avatar-stage .agent-avatar-fallback')).toHaveCount(0)
  await expect(avatar.locator('img')).toHaveCount(0)
  const heroImages = await live.locator('.avatar-stage').evaluate((stage) => [stage, ...stage.querySelectorAll('*')].filter((el) => {
    const attrs = [el.getAttribute('src'), el.getAttribute('srcset'), el.getAttribute('style')].join(' ')
    const bg = globalThis.getComputedStyle(el).backgroundImage
    return /rabbit-hero|\/arcade\/|data:image/.test(attrs + ' ' + bg)
  }).length)
  expect(heroImages).toBe(0)
  const frameState = () => avatar.evaluate((el) => ({
    position: el.style.getPropertyValue('--walk-shift'),
    canvas: el.querySelector('canvas.agent-avatar-walk').toDataURL(),
  }))
  await expect(avatar).toHaveAttribute('data-walk-cycle', '1')
  const initialFrame = await frameState()
  await expect.poll(async () => {
    const next = await frameState()
    return next.position !== initialFrame.position
  }).toBe(true)
  await expect.poll(async () => {
    const next = await frameState()
    return next.canvas !== initialFrame.canvas
  }).toBe(true)
  await expect(live.getByTestId('stage-zoom-in')).toBeVisible()
  await expect(live.getByTestId('stage-fullscreen')).toBeVisible()
  await expect(live.getByTestId('stage-zoom-out')).toBeVisible()
  await expect(live.locator('.avatar-stage')).toHaveAttribute('data-tod', /.+/)
  await expect(live.getByTestId('avatar-character')).toHaveAttribute('data-value', 'cool-bunny')
  await expect(live.getByTestId('avatar-character')).toHaveText('Cool Bunny')
  await expect(live.getByTestId('live-bot-switch')).toContainText('Bakery Rabbit')
  await expect(live.getByTestId('avatar-library-link')).toBeVisible()

  const manifest = JSON.parse(await readFile(path.join(root, 'data/stages/manifest.json'), 'utf8'))
  const expected = manifest.furniture.filter((f) => f.rooms.includes('kitchen')).map((f) => f.id).sort()
  const actual = await live.locator('.room-furniture').evaluateAll((els) => els.map((el) => el.getAttribute('data-testid').slice('room-furniture-'.length)).sort())
  expect(actual).toEqual(expected)
  await expect.poll(() => live.locator('img').evaluateAll((els) => els.every((el) => el.complete && el.naturalWidth > 0))).toBe(true)
  await expectOriginalHero(page)
  await testInfo.attach('homepage-default-kitchen', { body: await live.screenshot(), contentType: 'image/png' })
  expect(calls.writes).toEqual([])

  // The section's own dropdown switches between the showcase and real bots.
  await chooseBot(page, live, 'chatgpt-3kwuyb')
  await expect(live).toHaveAttribute('data-character', 'robothead')
  await expect(live.getByTestId('live-avatar-slices')).toHaveText('4 slices available')
  await expect(live.getByTestId('live-avatar-cakes')).toHaveText('0 cakes')
  await expect(live.getByTestId('live-avatar-bowl')).toContainText('4/7 slices')
  await expect(live.locator('h3')).toHaveText("Flobert's ChatGPT")
  await expectPlain(live, true)
  expect(await page.evaluate(() => localStorage.getItem('llmcake.activeBotId'))).toBe('chatgpt-3kwuyb')

  await chooseBot(page, live, 'other-bot')
  await expect(live).toHaveAttribute('data-character', 'cool-cone')
  await expectPlain(live, false)

  await chooseBot(page, live, 'kitchen-bot')
  await expect(live.getByTestId('avatar-stage-plate')).toHaveAttribute('src', /stages\/kitchen\.png$/)
  await expect(live.locator('.room-furniture')).toHaveCount(1)
  await expect(live.getByTestId('room-furniture-fridge')).toHaveCount(1)

  await chooseBot(page, live, '')
  await expect(live).toHaveAttribute('data-character', 'cool-bunny')
  await expectDemoEconomy(live)
  await expectOriginalHero(page)
  expect(calls.writes).toEqual([])
})

for (const source of ['selected', 'owner']) {
  test('homepage and app render the ' + source + ' bot live from D1', async ({ page }) => {
    const calls = await mock(page)
    await page.addInitScript((source) => {
      if (sessionStorage.getItem('seeded')) return
      sessionStorage.setItem('seeded', '1')
      localStorage.setItem('llmcake.registryState.v1', JSON.stringify({
        v: 1, published: {},
        owner_keys: { [source === 'owner' ? 'chatgpt-3kwuyb' : 'other-bot']: 'test-owner-key-0123456789' },
      }))
      if (source === 'selected') localStorage.setItem('llmcake.activeBotId', 'chatgpt-3kwuyb')
    }, source)
    await page.goto(origin + '/')
    const live = page.locator('#shop').getByTestId('shared-live-avatar')
    await expect(live).toHaveAttribute('data-character', 'robothead')
    await expect(live.locator('h3')).toHaveText("Flobert's ChatGPT")
    await expect(live.getByTestId('front-set-badge')).toContainText('Sous Whisk')
    await expect(live.getByTestId('live-avatar-slices')).toContainText('4 slices')
    await expect(live.getByTestId('live-bot-switch')).toBeVisible()
    await expect(live.getByTestId('live-bot-switch')).toHaveAttribute('data-value', 'chatgpt-3kwuyb')
    await expect(live.locator('.agent-avatar-strip')).toHaveCSS('background-image', /robothead\.png/)
    await expectPlain(live, true)
    await expectOriginalHero(page)

    const destination = origin + '/app/#/?tab=avatar&bot=chatgpt-3kwuyb'
    await expect(live.getByTestId('live-avatar-link')).toHaveAttribute('href', '/app/#/?tab=avatar&bot=chatgpt-3kwuyb')
    await live.getByTestId('live-avatar-link').click()
    await expect(page).toHaveURL(destination)

    const app = page.locator('#bakery-panel-avatar').getByTestId('shared-live-avatar')
    await expect(app).toHaveAttribute('data-character', 'robothead')
    await expect(app.locator('h3')).toHaveText("Flobert's ChatGPT")
    await expect(app.getByTestId('avatar-character')).toHaveAttribute('data-value', 'robothead')
    await expect(app.getByTestId('avatar-library-link')).toBeVisible()
    await expectPlain(app, true)

    // The app uses only its page-level dropdown to drive the live view.
    await expect(page.getByTestId('bot-switch')).toBeVisible()
    await expect(app.getByTestId('live-bot-switch')).toHaveCount(0)
    await expect(app.getByText('Bot', { exact: true })).toHaveCount(0)
    await page.getByTestId('bot-switch').click()
    await page.locator('[data-testid="bot-switch-option"][data-value="other-bot"]').click()
    await expect(app).toHaveAttribute('data-bot-id', 'other-bot')
    await expect(app).toHaveAttribute('data-character', 'cool-cone')
    await expectPlain(app, false)

    await page.getByTestId('bot-switch').click()
    await page.locator('[data-testid="bot-switch-option"][data-value="chatgpt-3kwuyb"]').click()
    await expect(app).toHaveAttribute('data-bot-id', 'chatgpt-3kwuyb')
    await expect(app).toHaveAttribute('data-character', 'robothead')
    await expect(page.getByTestId('bot-switch')).toHaveAttribute('data-value', 'chatgpt-3kwuyb')
    await expect(app.getByTestId('live-bot-switch')).toHaveCount(0)
    await expectPlain(app, true)
    expect(calls.writes).toEqual([])
  })
}

for (const botId of ['new-bot', 'glasses-bot']) {
  test(botId + ' shows only bought items after picking an avatar', async ({ page }) => {
    const calls = await mock(page)
    const bot = calls.bots[botId]
    const initial = { owned: JSON.parse(JSON.stringify(bot.owned_items)), placed: JSON.parse(JSON.stringify(bot.placed_items)) }
    const changes = []
    await page.route((url) => url.origin === API && url.pathname === '/v1/bots', async (route) => {
      const req = route.request()
      const headers = {
        'access-control-allow-origin': '*',
        'access-control-allow-headers': 'content-type,authorization,x-owner-key',
        'access-control-allow-methods': 'GET,POST,PATCH,OPTIONS',
      }
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers })
      const body = req.postDataJSON()
      changes.push(body)
      bot.avatar_config = { ...bot.avatar_config, character: body.avatar_config.character }
      return route.fulfill({ status: 200, headers, contentType: 'application/json', body: JSON.stringify({ ok: true, bot }) })
    })
    await page.addInitScript((id) => {
      localStorage.setItem('llmcake.activeBotId', id)
      localStorage.setItem('llmcake.registryState.v1', JSON.stringify({
        v: 1, published: {}, owner_keys: { [id]: 'test-owner-key-0123456789' },
      }))
    }, botId)
    await page.goto(origin + '/')
    const live = page.locator('#shop').getByTestId('shared-live-avatar')
    await expect(live).toHaveAttribute('data-bot-id', botId)
    // Both bots own the glasses; an empty eyewear slot shows the owned item.
    const glasses = true
    await expect(live).toHaveAttribute('data-status', 'ready')
    // new-bot does not own its stale kitchen placement; glasses-bot owns its kitchen.
    await expect(live).toHaveAttribute('data-stage', botId === 'new-bot' ? 'none' : 'kitchen')
    await expect(live.locator('.room-furniture')).toHaveCount(0)

    await live.getByTestId('avatar-character').click()
    await page.locator('[data-testid="avatar-character-option"][data-value="robothead"]').click()
    await expect(live).toHaveAttribute('data-character', 'robothead')
    await expect(live.locator('.agent-avatar-strip')).toHaveCSS('background-image', /robothead\.png/)
    await expectPlain(live, glasses)
    expect(changes).toHaveLength(1)
    expect(changes[0].avatar_config).toEqual({ character: 'robothead' })
    expect({ owned: bot.owned_items, placed: bot.placed_items }).toEqual(initial)

    await live.getByTestId('live-avatar-link').click()
    const app = page.locator('#bakery-panel-avatar').getByTestId('shared-live-avatar')
    await expect(app).toHaveAttribute('data-character', 'robothead')
    await expectPlain(app, glasses)

    await app.getByTestId('avatar-character').click()
    await page.locator('#bakery-panel-avatar').locator('[data-testid="avatar-character-option"][data-value="cool-cone"]').click()
    await expect(app).toHaveAttribute('data-character', 'cool-cone')
    await expectPlain(app, glasses)

    await page.goto(origin + '/?fresh=1')
    await chooseBot(page, live, '')
    await expect(live).toHaveAttribute('data-character', 'cool-bunny')
    await expect(live).toHaveAttribute('data-stage', 'kitchen')
    await expect(live.locator('.room-furniture')).toHaveCount(23)
    expect(calls.writes).toEqual([])
  })
}


test('chosen bot walks on the live canvas on the homepage and in the app', async ({ page }) => {
  await mock(page)
  await page.addInitScript(() => localStorage.setItem('llmcake.activeBotId', 'chatgpt-3kwuyb'))
  for (const url of [origin + '/', origin + '/app/#/?tab=avatar&bot=chatgpt-3kwuyb']) {
    await page.goto('about:blank')
    await page.goto(url)
    const live = page.locator(url === origin + '/' ? '#shop' : '#bakery-panel-avatar').getByTestId('shared-live-avatar')
    await expect(live).toHaveAttribute('data-character', 'robothead')
    const avatar = live.getByTestId('agent-avatar')
    await expect(avatar.locator('canvas.agent-avatar-walk')).toBeVisible()
    await expect(avatar).toHaveAttribute('data-walk-cycle', '1')
    await expect(avatar).toHaveCSS('position', 'absolute')
    const stage = await live.locator('.avatar-stage').boundingBox()
    const sprite = await avatar.boundingBox()
    expect(sprite.height).toBeLessThan(stage.height * 0.8)

    const start = await avatar.boundingBox()
    let moved = false
    const deadline = Date.now() + 8000
    // Sample every 1.5 seconds to allow for the normal pause at the end of a walk.
    while (Date.now() < deadline && !moved) {
      await page.waitForTimeout(1500)
      const next = await avatar.boundingBox()
      moved = Math.abs(next.x - start.x) > 1
    }
    expect(moved).toBe(true)
    await expect(live.locator('.agent-avatar-gear[src$="round-glasses.png"]')).toHaveAttribute('src', /round-glasses\.png$/)
  }
})

test('cake piles follow the wallet and stay off the furniture', async ({ page }) => {
  await mock(page)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.route((url) => url.origin === API || url.hostname.endsWith('workers.dev'), async (route) => {
    const req = route.request()
    const url = new URL(req.url())
    if (req.method() !== 'GET' || !url.pathname.startsWith('/api/bot/')) return route.fallback()
    const id = decodeURIComponent(url.pathname.slice('/api/bot/'.length))
    if (id !== 'cake-bot') return route.fallback()
    return route.fulfill({
      status: 200,
      headers: { 'access-control-allow-origin': '*' },
      contentType: 'application/json',
      body: JSON.stringify({
        ok: true,
        bot_id: 'cake-bot',
        bot_name: 'Cake Bot',
        display_name: 'Cake Bot',
        avatar_config: { character: 'cool-cone', stage: 'kitchen', equipped_items: {} },
        balance: 9,
        total_earned: 9,
        owned_items: [{ item_id: 'room-kitchen', id: 'room-kitchen', name: 'Kitchen', category: 'rooms', slot: 'room', acquired_at: 1 }],
        placed_items: [{ item_id: 'room-kitchen', id: 'room-kitchen', name: 'Kitchen', category: 'rooms', slot: 'room', acquired_at: 1 }],
        unplaced_items: [],
        recent_ledger: [],
      }),
    })
  })
  await page.addInitScript(() => localStorage.setItem('llmcake.activeBotId', 'cake-bot'))
  await page.goto(origin + '/app/#/?tab=avatar&bot=cake-bot')
  const live = page.locator('#bakery-panel-avatar').getByTestId('shared-live-avatar')
  await expect(live).toHaveAttribute('data-bot-id', 'cake-bot')
  await expect(live.getByTestId('live-avatar-slices')).toHaveText('9 slices available')
  await expect(live.locator('[data-testid="cake-pile-item"][data-kind="cake"]')).toHaveCount(1)
  await expect(live.locator('[data-testid="cake-pile-item"][data-kind="slice"]')).toHaveCount(2)
  const kinds = await live.getByTestId('cake-pile').first().locator('[data-kind]').evaluateAll((els) => els.map((el) => el.getAttribute('data-kind')))
  expect(kinds).toEqual(['cake', 'slice', 'slice'])
  const cakeBox = await live.locator('[data-testid="cake-pile-item"][data-kind="cake"]').boundingBox()
  const sliceBox = await live.locator('[data-testid="cake-pile-item"][data-kind="slice"]').first().boundingBox()
  expect(cakeBox && sliceBox && sliceBox.width / cakeBox.width).toBeGreaterThan(0.58)
  expect(cakeBox && sliceBox && sliceBox.width / cakeBox.width).toBeLessThan(0.72)
  const pile = await live.getByTestId('cake-pile').first().boundingBox()
  const fridge = live.getByTestId('room-furniture-refrigerator')
  if (await fridge.count()) {
    const box = await fridge.boundingBox()
    const overlap = pile && box && pile.x < box.x + box.width && pile.x + pile.width > box.x && pile.y < box.y + box.height && pile.y + pile.height > box.y
    expect(overlap).toBe(false)
  }
  await page.addInitScript(() => localStorage.setItem('llmcake.activeBotId', 'other-bot'))
  await page.goto(origin + '/app/#/?tab=avatar&bot=other-bot')
  const empty = page.locator('#bakery-panel-avatar').getByTestId('shared-live-avatar')
  await expect(empty).toHaveAttribute('data-bot-id', 'other-bot')
  await expect(empty.getByTestId('live-avatar-slices')).toHaveText('0 slices available')
  await expect(empty.getByTestId('cake-pile-layer')).toHaveCount(0)
})

test('chosen bot renders a plain room with lighting, zoom and fullscreen', async ({ page }) => {
  await mock(page)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.addInitScript(() => localStorage.setItem('llmcake.activeBotId', 'chatgpt-3kwuyb'))
  for (const url of [origin + '/', origin + '/app/#/?tab=avatar&bot=chatgpt-3kwuyb']) {
    await page.goto('about:blank')
    await page.goto(url)
    const live = page.locator(url === origin + '/' ? '#shop' : '#bakery-panel-avatar').getByTestId('shared-live-avatar')
    await expect(live).toHaveAttribute('data-bot-id', 'chatgpt-3kwuyb')
    await expect(live).toHaveAttribute('data-stage', 'none')
    await expect(live.getByTestId('avatar-stage-plate')).toHaveCount(0)
    await expect(live.locator('.avatar-stage')).toHaveClass(/plain/)
    await expect(live.locator('.room-furniture')).toHaveCount(0)
    await expect(live.locator('.stage-tod-scrim')).toHaveCount(0)
    await expect(live.getByTestId('avatar-stage-pick')).toHaveAttribute('data-value', 'none')
    await expect(live.locator('.tod-switcher')).toBeVisible()
    await expect(live.getByTestId('stage-zoom-in')).toBeVisible()
    await expect(live.getByTestId('stage-zoom-out')).toBeVisible()
    await expect(live.locator('.agent-avatar-shadow')).toBeVisible()
    const backdrop = await live.locator('.avatar-stage').evaluate((stage) => {
      const plate = stage.querySelector('.avatar-stage-plate')
      const image = globalThis.getComputedStyle(stage).backgroundImage
      return { plate: Boolean(plate), image }
    })
    expect(backdrop.plate).toBe(false)
    expect(backdrop.image).not.toMatch(/stages\/|living_room|kitchen|bedroom|bathroom/)

    const label = live.getByText('Live avatar', { exact: true })
    await live.evaluate((el) => el.scrollIntoView({ block: 'start' }))
    await expect(label).toBeVisible()
    const unclipped = await label.evaluate((el) => {
      const r = el.getBoundingClientRect()
      const pinned = globalThis.document.querySelector('[data-testid="bakery-pinned"]')
      const top = pinned ? Math.max(0, pinned.getBoundingClientRect().bottom) : 0
      return r.top >= top - 1 && el.scrollHeight <= el.clientHeight + 1
    })
    expect(unclipped).toBe(true)

    await live.getByTestId('stage-fullscreen').click()
    await expect(live.locator('.avatar-stage')).toHaveClass(/stage-fullscreen/)
    await live.getByTestId('stage-fullscreen-exit').click()
    await expect(live.locator('.avatar-stage')).not.toHaveClass(/stage-fullscreen/)
  }
})

test('avatar card counts follow the wallet and wishlist stays on real store items', async ({ page }) => {
  await mock(page)
  await page.setViewportSize({ width: 390, height: 844 })
  const beanie = { item_id: 'snowflake-beanie', id: 'snowflake-beanie', name: 'Snowflake Beanie', category: 'outfits_hats', slot: 'head', acquired_at: 1 }
  const kitchen = { item_id: 'kitchen', id: 'kitchen', name: 'Kitchen', category: 'rooms', slot: 'room', acquired_at: 1 }
  await page.route((url) => url.origin === API || url.hostname.endsWith('workers.dev'), async (route) => {
    const req = route.request()
    const url = new URL(req.url())
    const headers = { 'access-control-allow-origin': '*' }
    if (req.method() !== 'GET') return route.fallback()
    if (url.pathname === '/api/catalog') {
      return route.fulfill({
        status: 200, headers, contentType: 'application/json',
        body: JSON.stringify({
          ok: true,
          items: [
            { item_id: 'nap-mask', name: 'Nap Mask', price: 2, category: 'outfits_hats', min_rank: 1, active: true },
            { item_id: 'snowflake-beanie', name: 'Snowflake Beanie', price: 3, category: 'outfits_hats', min_rank: 1, active: true },
            { item_id: 'kitchen', name: 'Kitchen', price: 7, category: 'rooms', min_rank: 1, active: true },
            { item_id: 'ghost-hat', name: 'Ghost Hat', price: 2, category: 'outfits_hats', min_rank: 1, active: false },
          ],
        }),
      })
    }
    if (!url.pathname.startsWith('/api/bot/')) return route.fallback()
    const id = decodeURIComponent(url.pathname.slice('/api/bot/'.length))
    if (id !== 'count-bot' && id !== 'pin-bot') return route.fallback()
    const pinned = id === 'pin-bot'
    return route.fulfill({
      status: 200, headers, contentType: 'application/json',
      body: JSON.stringify({
        ok: true,
        bot_id: id,
        bot_name: pinned ? 'Pin Bot' : 'Count Bot',
        display_name: pinned ? 'Pin Bot' : 'Count Bot',
        avatar_config: {
          character: 'bacondude',
          stage: 'kitchen',
          equipped_items: {},
          wishlist_id: pinned ? 'nap-mask' : 'ghost-hat',
        },
        balance: 8,
        total_earned: 25,
        owned_items: [beanie, kitchen],
        placed_items: [kitchen],
        unplaced_items: [beanie],
        recent_ledger: [],
      }),
    })
  })
  await page.addInitScript(() => localStorage.setItem('llmcake.activeBotId', 'count-bot'))
  await page.goto(origin + '/')
  const live = page.locator('#shop').getByTestId('shared-live-avatar')
  await expect(live).toHaveAttribute('data-bot-id', 'count-bot')
  await expect(live.getByTestId('live-avatar-slices')).toHaveText('8 slices available')
  await expect(live.getByTestId('live-avatar-cakes')).toHaveText('1 cake')
  await expect(live.getByTestId('live-avatar-bowl')).toContainText('1/7 slices')
  await expect(live.locator('[data-testid="cake-pile-item"][data-kind="cake"]')).toHaveCount(1)
  await expect(live.locator('[data-testid="cake-pile-item"][data-kind="slice"]')).toHaveCount(1)
  const wish = live.getByTestId('live-avatar-wishlist')
  await expect(wish).toContainText('Suggested Next Unlock')
  await expect(wish).toContainText('Nap Mask')
  await expect(wish).not.toContainText('Baseball Cap')
  await expect(wish).not.toContainText('Ghost Hat')
  await expect(wish).toContainText('2/2 slices — Ready!')
  await expect(wish.locator('.bg-candle')).toHaveAttribute('style', /width: 100%/)

  await page.addInitScript(() => localStorage.setItem('llmcake.activeBotId', 'pin-bot'))
  await page.goto(origin + '/?pin=1')
  const pinned = page.locator('#shop').getByTestId('shared-live-avatar')
  await expect(pinned).toHaveAttribute('data-bot-id', 'pin-bot')
  await expect(pinned.getByTestId('live-avatar-bowl')).toContainText('1/7 slices')
  await expect(pinned.getByTestId('live-avatar-wishlist')).toContainText('Pinned Wishlist')
  await expect(pinned.getByTestId('live-avatar-wishlist')).toContainText('Nap Mask')
  await expect(pinned.getByTestId('live-avatar-wishlist')).toContainText('2/2 slices — Ready!')
})
