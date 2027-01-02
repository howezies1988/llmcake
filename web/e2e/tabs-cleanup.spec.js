import { test, expect } from '@playwright/test'
import { startPage } from './home-server.js'

import { BAKERY_SECTIONS } from '../../shared/bakerySections.js'

const TABS = BAKERY_SECTIONS
const READY = {
  avatar: '[data-testid="shared-live-avatar"]',
  wardrobe: '[data-testid="wardrobe-preview"]',
  bakery: '[data-testid="bakery-shop-panel"]',
  stats: '[data-testid="sync-hub-card"]',
  leaderboard: '[data-testid="registry-leaderboard-page"]',
  setup: '[data-testid="cake-link-onboarding"]',
  arcade: '[data-testid="cartridge-arcade"]',
}
let ctx
test.beforeEach(async () => { ctx = await startPage() })
test.afterEach(async () => { if (ctx) await ctx.stop(); ctx = null })

async function expectTopRight(header, logo, button) {
  await expect(button).toBeVisible()
  const [h, l, b] = await Promise.all([header.boundingBox(), logo.boundingBox(), button.boundingBox()])
  expect(h).not.toBeNull()
  expect(l).not.toBeNull()
  expect(b).not.toBeNull()
  expect(b.x).toBeGreaterThan(l.x + l.width)
  expect(h.x + h.width - (b.x + b.width)).toBeLessThanOrEqual(160)
  expect(b.x + b.width / 2).toBeGreaterThan(h.x + h.width * 0.75)
  expect(b.y).toBeGreaterThanOrEqual(h.y - 1)
  expect(b.y + b.height).toBeLessThanOrEqual(h.y + h.height + 1)
  expect(b.y).toBeLessThan(l.y + l.height)
  expect(b.y + b.height).toBeGreaterThan(l.y)
}

async function checkClean(page, tab, label) {
  await expect(page.locator(READY[tab]).first()).toBeVisible()
  await expect(page.getByTestId('bakery-tab-' + tab)).toHaveAttribute('aria-selected', 'true')
  const logos = () => page.evaluate(() => {
    let count = 0
    const walk = (root) => {
      for (const el of root.querySelectorAll('*')) {
        if (el.tagName === 'IMG' && /logo|arcade-logo/i.test((el.getAttribute('src') || '') + ' ' + (el.parentElement?.className || ''))) count++
        if (el.shadowRoot) walk(el.shadowRoot)
      }
    }
    walk(globalThis.document)
    return count
  })
  await expect.poll(logos).toBe(1)
  await expect(page.locator('.brand-logo')).toHaveCount(1)
  const back = /Bakery Bench|Back to (the )?Bakery|Bakery Home|Claim bench/i
  await expect(page.getByRole('button', { name: back })).toHaveCount(0)
  await expect(page.getByRole('link', { name: back })).toHaveCount(0)
  await expect(page.getByText(back)).toHaveCount(0)
  await expect(page.getByTestId('bakery-current-section')).toHaveText(label)

  const header = page.locator('.bench-main > header.intro')
  const toggle = page.getByTestId('bakery-menu-toggle')
  await expectTopRight(header, header.locator('.brand-logo img'), toggle)
  const box = await toggle.boundingBox()
  const bot = await page.getByTestId('active-bot-switcher').boundingBox()
  expect(bot.y).toBeGreaterThanOrEqual(box.y + box.height)
  expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth - globalThis.window.innerWidth)).toBeLessThanOrEqual(1)
}

for (const [device, viewport] of [['desktop', { width: 1440, height: 900 }], ['mobile', { width: 390, height: 844 }]]) {
  test('every app tab has one logo and a top-right menu on ' + device, async ({ page }) => {
    test.setTimeout(90000)
    await page.setViewportSize(viewport)
    for (const [tab, label] of TABS) {
      await page.goto(ctx.origin + '/app/#/?tab=' + tab)
      await checkClean(page, tab, label)
      const toggle = page.getByTestId('bakery-menu-toggle')
      await toggle.click()
      const items = page.locator('#bakery-menu-list a, #bakery-menu-list button')
      await expect(items.first()).toHaveText('< Home')
      await expect(page.locator('#bakery-menu-list [aria-selected="true"]')).toHaveText(label)
      await expect(page.locator('#bakery-menu-list [aria-selected="true"]')).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(toggle).toHaveAttribute('aria-expanded', 'false')
    }

    await page.goto(ctx.origin + '/app/#/?tab=setup')
    await expect(page.getByTestId('setup-storage-note')).toHaveText('Free, with no account.')
    for (const tab of ['setup', 'stats']) {
      await page.goto(ctx.origin + '/app/#/?tab=' + tab)
      await expect(page.getByText(/only your owner key and preferences|clearing site data only removes/i)).toHaveCount(0)
    }
  })

  test('old direct routes open their tabs on ' + device, async ({ page }) => {
    await page.setViewportSize(viewport)
    for (const [route, tab, label] of [
      ['/app/#/setup', 'setup', 'Setup'],
      ['/app/#/onboarding', 'setup', 'Setup'],
      ['/app/#/leaderboard', 'leaderboard', 'Leaderboard'],
      ['/app/#/arcade', 'arcade', 'Arcade'],
      ['/app/#/stats', 'stats', 'Stats'],
      ['/app/#/closet', 'wardrobe', 'Wardrobe'],
      ['/app/#/shop', 'bakery', 'Bakery'],
      ['/app/avatar', 'avatar', 'Avatar'],
    ]) {
      await page.goto('about:blank')
      await page.goto(ctx.origin + route)
      await checkClean(page, tab, label)
    }
  })

  test('homepage menu is top right and opens Bakery on ' + device, async ({ page }) => {
    await page.setViewportSize(viewport)
    const header = page.locator('header.arcade-nav')
    const toggle = header.getByRole('button', { name: /^(Open|Close) menu$/ })
    await page.goto(ctx.origin + '/')
    await expectTopRight(header, header.locator('.arcade-logo img'), toggle)
    await toggle.click()
    const nav = page.getByRole('navigation', { name: 'Menu' })
    await expect(nav.getByRole('link', { name: 'Bakery', exact: true })).toHaveAttribute('href', '/app/#/?tab=bakery')
    await expect(nav.getByRole('link', { name: 'Wardrobe', exact: true })).toHaveAttribute('href', '/app/#/?tab=wardrobe')

    await page.goto('about:blank')
    await page.goto(ctx.origin + '/?bot_id=test-bot')
    await toggle.click()
    const bakery = nav.getByRole('link', { name: 'Bakery', exact: true })
    await expect(bakery).toHaveAttribute('href', '/app/#/?tab=bakery&bot=test-bot')
    await bakery.click()
    await expect(page.getByTestId('bakery-tab-bakery')).toHaveAttribute('aria-selected', 'true')

    await page.goto('about:blank')
    await page.goto(ctx.origin + '/')
    await page.getByRole('button', { name: 'Open menu' }).click()
    await nav.getByRole('link', { name: 'Bakery', exact: true }).click()
    await expect(page.getByTestId('bakery-tab-bakery')).toHaveAttribute('aria-selected', 'true')
  })
}
