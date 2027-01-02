/* global document, window, getComputedStyle, navigator */
import { test, expect } from '@playwright/test'
import { startStaticSite, mockBakery, encode, BOT } from './ui-static-server.js'
import { encodePurchasePayload } from '../src/adapters/purchaseLinks.js'

let srv
test.beforeAll(async () => {
  test.setTimeout(120000)
  srv = await startStaticSite()
})
test.afterAll(async () => {
  if (srv) await srv.stop()
})

const claimPath = () => '/app/#/claim?d=' + encode({ bot_id: BOT, bot_name: "Flobert's ChatGPT", praise: 'Thank you so much, that was really helpful!', ts: Date.now() })
const actPath = () => '/app/#/act?d=' + encode({ bot_id: BOT, action: 'buy', item_id: 'baseball-cap', action_id: 'ui-buy-1', ts: Date.now() })

function luminance(color) {
  const values = color.match(/[\d.]+/g).slice(0, 3).map(Number).map((v) => {
    const c = v / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return values[0] * 0.2126 + values[1] * 0.7152 + values[2] * 0.0722
}
function contrast(a, b) {
  const x = luminance(a), y = luminance(b)
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}

for (const [name, route] of [
  ['homepage', '/?bot=' + BOT],
  ['avatar', '/app/#/?tab=avatar&bot=' + BOT],
  ['wardrobe', '/app/#/?tab=wardrobe&bot=' + BOT],
]) {
  test(name + ': dropdowns match worn items and selected and hovered options are readable', async ({ page }) => {
    const { writes } = await mockBakery(page)
    await page.goto(srv.origin + route)
    const scope = name === 'homepage' ? page.locator('#shop').getByTestId('shared-live-avatar')
      : name === 'wardrobe' ? page.getByTestId('wardrobe-preview')
        : page.locator('#bakery-panel-avatar')
    const expected = {
      outfits_hats: ['cowboy-hat', 'Cowboy Hat'],
      eyewear: ['round-glasses', 'Round Glasses'],
      desk_objects: ['coffee-boba', 'Coffee Boba'],
      hobbies: ['cheesecake', 'Cheesecake'],
    }
    for (const [slot, [id, label]] of Object.entries(expected)) {
      const pick = scope.getByTestId('avatar-' + slot + '-pick')
      await expect(pick).toHaveAttribute('data-value', id)
      await expect(pick).toHaveText(label)
    }
    await expect(scope.locator('.agent-avatar-gear[src*="bucket-hat.png"]').first()).toBeAttached()
    await expect(scope.locator('.agent-avatar-gear[src*="ball-cap.png"]')).toHaveCount(0)

    const pick = scope.getByTestId('avatar-outfits_hats-pick')
    await pick.click()
    const options = page.locator('[role="listbox"] [role="option"]')
    const selected = page.locator('[role="listbox"] [role="option"][aria-selected="true"]')
    await expect(selected).toContainText('Cowboy Hat')
    await selected.hover()
    for (const option of [selected, options.filter({ hasText: 'Baseball Cap' })]) {
      await option.hover()
      const samples = await option.evaluate((el) => {
        const all = [el, ...el.querySelectorAll('*')]
        return all.filter((node) => node === el || [...node.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim())).map((node) => {
          let bg = node
          let background = getComputedStyle(bg).backgroundColor
          while (bg.parentElement && (background === 'transparent' || background === 'rgba(0, 0, 0, 0)')) {
            bg = bg.parentElement
            background = getComputedStyle(bg).backgroundColor
          }
          return { fg: getComputedStyle(node).color, bg: background }
        })
      })
      for (const sample of samples) expect(contrast(sample.fg, sample.bg), JSON.stringify(sample)).toBeGreaterThanOrEqual(4.5)
    }
    await page.keyboard.press('Escape')
    expect(writes).toEqual([])
  })
}

test('unplaced purchases show consistently, while locked looks stay unchanged', async ({ page, browser }) => {
  await mockBakery(page, { placed: [] })
  await page.goto(srv.origin + '/app/#/?tab=avatar&bot=' + BOT)
  const live = page.locator('#bakery-panel-avatar').getByTestId('shared-live-avatar')
  await expect(live.getByTestId('avatar-outfits_hats-pick')).toHaveAttribute('data-value', 'baseball-cap')
  await expect(live.locator('.agent-avatar-gear[src*="ball-cap.png"]')).toHaveCount(1)

  const context = await browser.newContext()
  const lockedPage = await context.newPage()
  await mockBakery(lockedPage, { placed: [], locked: true })
  await lockedPage.goto(srv.origin + '/app/#/?tab=avatar&bot=' + BOT)
  const locked = lockedPage.locator('#bakery-panel-avatar').getByTestId('shared-live-avatar')
  await expect(locked).toHaveAttribute('data-status', 'ready')
  await expect(locked.getByTestId('avatar-outfits_hats-pick')).toHaveAttribute('data-value', '')
  await expect(locked.locator('.agent-avatar-gear')).toHaveCount(0)
  await lockedPage.addInitScript((id) => globalThis.localStorage.setItem('llmcake.registryState.v1', JSON.stringify({ v: 1, published: {}, owner_keys: { [id]: 'test-owner-key-0123456789' } })), BOT)
  await lockedPage.goto(srv.origin + actPath())
  // Baseball Cap is already owned, so the buy link reports that and charges nothing.
  await expect(lockedPage.getByTestId('purchase-confirm')).toHaveAttribute('data-state', 'already_owned')
  await expect(lockedPage.getByTestId('purchase-request-blocked-title')).toContainText('already owns Baseball Cap')
  await context.close()
})

test('surprise receipt describes the item the bot is wearing', async ({ page }) => {
  const { bot, cap } = await mockBakery(page, { placed: [] })
  bot.placed_items.push(cap)
  bot.unplaced_items = bot.unplaced_items.filter((i) => i.item_id !== cap.item_id)
  await page.addInitScript((id) => globalThis.localStorage.setItem('llmcake.registryState.v1', JSON.stringify({ v: 1, published: {}, owner_keys: { [id]: 'test-owner-key-0123456789' } })), BOT)
  await page.goto(srv.origin + actPath())
  // Baseball Cap is already owned, so the buy link reports that and charges nothing.
  await expect(page.getByTestId('purchase-confirm')).toHaveAttribute('data-state', 'already_owned')
  await expect(page.getByTestId('purchase-request-blocked-title')).toContainText('already owns Baseball Cap')
})

test('equipped overlays share the mirrored avatar layer', async ({ page }) => {
  await mockBakery(page, { placed: [{ item_id: 'baseball-cap', name: 'Baseball Cap', category: 'outfits_hats', slot: 'head' }, { item_id: 'room', slot: 'x' }] })
  await page.goto(srv.origin + '/?bot=' + BOT)
  const live = page.locator('#shop').getByTestId('shared-live-avatar')
  const cap = live.locator('.agent-avatar-gear[src*="ball-cap.png"]')
  await expect(cap).toHaveCount(1)
  const result = await cap.evaluate((el) => ({
    insideGround: Boolean(el.closest('.agent-avatar-ground')),
    transform: el.style.transform,
  }))
  expect(result.insideGround).toBe(true)
  expect(result.transform).toContain('scaleX(-1)')
})

for (const viewport of [{ width: 375, height: 812 }, { width: 1280, height: 800 }]) {
  test('every page has the same header and a working top-right menu at ' + viewport.width + 'px', async ({ page }) => {
    test.setTimeout(120000)
    await page.setViewportSize(viewport)
    await mockBakery(page)
    const purchase = encodePurchasePayload({ bot_id: BOT, bot_name: "Flobert's ChatGPT", item_id: 'baseball-cap', item_name: 'Baseball Cap', cost: 2, balance: 5 })
    const routes = [
      '/', '/#/avatars', '/avatars',
      ...['avatar', 'wardrobe', 'bakery', 'stats', 'leaderboard', 'setup', 'arcade'].map((tab) => '/app/#/?tab=' + tab + '&bot=' + BOT),
      '/app/#/setup', '/app/#/onboarding', '/app/#/arcade', '/app/#/leaderboard',
      '/app/#/bots', '/app/#/gallery', '/app/#/bot/' + BOT, '/app/#/bot/missing-bot',
      '/app/#/sync', '/app/#/claim', claimPath(), '/app/#/act', actPath(),
      '/app/#/purchase', '/app/#/purchase?d=' + purchase,
      '/app/avatars', '/app/avatar', '/app/#/unknown-page', '/unknown-page',
    ]
    for (const route of routes) {
      await test.step(route, async () => {
        await page.goto('about:blank')
        await page.goto(srv.origin + route)
        const menus = page.locator('[data-testid="bakery-menu-toggle"], [data-testid="home-menu-toggle"], [data-testid="not-found-menu-toggle"]')
        const menu = menus.first()
        await expect(menu, route).toBeVisible()
        await expect(menus, route).toHaveCount(1)
        const header = page.locator('header').filter({ has: menu })
        const logo = header.locator('img[alt="LLM Cake"]')
        await expect(logo, route).toBeVisible()
        const m = await menu.boundingBox()
        const l = await logo.boundingBox()
        expect(m.x, route).toBeGreaterThan(viewport.width / 2)
        expect(m.x + m.width, route).toBeGreaterThan(viewport.width - 100)
        expect(m.x + m.width, route).toBeLessThanOrEqual(viewport.width + 1)
        expect(m.y, route).toBeLessThan(100)
        expect(l.x, route).toBeLessThan(viewport.width / 2)
        await menu.click()
        await expect(header.locator('a, button, [role="tab"]').filter({ hasText: /^\s*Arcade\s*$/ }).first(), route).toBeVisible()
        await menu.click()
      })
    }

    await page.goto(srv.origin + '/?bot=' + BOT)
    const live = page.locator('#shop').getByTestId('shared-live-avatar')
    await live.getByTestId('stage-fullscreen').click()
    const overlay = page.getByTestId('fullscreen-menu-toggle')
    await expect(overlay).toBeVisible()
    const box = await overlay.boundingBox()
    expect(box.x + box.width).toBeGreaterThan(viewport.width - 100)
    await overlay.click()
    await expect(page.getByTestId('fullscreen-site-menu').getByRole('link', { name: 'Wardrobe' })).toBeVisible()
  })
}

test('claim page shows the award and three steps, keeps JSON hidden, and copies the original receipt', async ({ page, context }) => {
  await mockBakery(page)
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: srv.origin })
  await page.goto(srv.origin + claimPath())
  const award = page.getByTestId('cake-link-awarded')
  await expect(award).toContainText("+1 slice for Flobert's ChatGPT")
  await expect(award.getByTestId('cake-link-wallet')).toHaveText('5 slices')
  await expect(award.getByTestId('cake-link-leaderboard')).toContainText('Number 1 on the leaderboard')
  const steps = page.locator('main h2').filter({ hasText: /Copy your receipt|Paste it into your AI chat|Choose who decides/ })
  await expect(steps).toHaveText(['Copy your receipt', 'Paste it into your AI chat', 'Choose who decides'])
  const details = page.getByTestId('claim-receipt-details')
  await expect(details).not.toHaveAttribute('open', '')
  await expect(page.getByTestId('claim-receipt-json')).toBeHidden()
  await expect(page.getByTestId('claim-open-chatgpt')).toHaveAttribute('href', /chatgpt\.com/)

  await page.getByTestId('copy-claim-receipt').click()
  await expect(page.getByTestId('claim-receipt-copy-status')).toHaveText('Receipt copied.')
  const copied = await page.evaluate(() => navigator.clipboard.readText())
  const lines = copied.split('\n')
  expect(lines).toHaveLength(2)
  expect(lines[0]).toMatch(/^🍰 Receipt: \+1 slice served! Balance: 5 \(Baker Rank \d+, Leaderboard #1\)\. Mode: agent_led\. Unplaced items: \d+\./)
  const payload = JSON.parse(lines[1])
  expect(payload.bot_id).toBe(BOT)
  expect(payload.receipt_id).toBe('rcpt_1')
  expect(payload.slices_added).toBe(1)
  await details.locator('summary').click()
  await expect(page.getByTestId('claim-receipt-json')).toBeVisible()
  expect(await page.getByTestId('claim-receipt-json').textContent()).toBe(lines[1])
})

test('claim page does not offer ChatGPT for another kind of bot', async ({ page }) => {
  const { bot } = await mockBakery(page, { kind: 'claude' })
  bot.bot_name = 'Claude Helper'
  await page.goto(srv.origin + claimPath())
  await expect(page.getByTestId('cake-link-awarded')).toBeVisible()
  await expect(page.getByTestId('claim-open-chatgpt')).toHaveCount(0)
})

test('app and homepage use quiet surfaces while primary buttons, focus and Player 1 stay distinct', async ({ page }) => {
  await mockBakery(page)
  await page.goto(srv.origin + '/')
  const hero = page.locator('.arcade-stage')
  await expect(hero).toHaveCSS('border-top-color', 'rgb(60, 224, 255)')
  await expect(hero).toHaveCSS('box-shadow', /rgb\(255, 61, 181\)/)
  await expect(page.getByTestId('shop-items-panel')).toHaveCSS('box-shadow', 'none')
  await expect(page.getByTestId('shop-items-panel')).toHaveCSS('border-top-color', 'rgba(255, 255, 255, 0.1)')

  await page.goto(srv.origin + '/app/#/?tab=setup&bot=' + BOT)
  const card = page.locator('#bakery-panel-setup .arcade-card').first()
  await expect(card).toBeVisible()
  await expect(card).toHaveCSS('border-top-color', 'rgba(255, 255, 255, 0.1)')
  await expect(card).toHaveCSS('box-shadow', 'none')
  const primary = page.locator('#bakery-panel-setup .btn-primary:not(:disabled)').first()
  await expect(primary).not.toHaveCSS('box-shadow', 'none')
  await page.keyboard.press('Tab')
  const menu = page.getByTestId('bakery-menu-toggle')
  await menu.focus()
  expect(await menu.evaluate((el) => getComputedStyle(el).outlineStyle)).not.toBe('none')
  expect(['rgba(255, 255, 255, 0.1)', '#ffffff1a']).toContain(await page.evaluate(() => window.getComputedStyle(document.documentElement).getPropertyValue('--ui-border').trim()))
})
