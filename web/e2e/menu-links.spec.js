/* global document, window */
import { test, expect } from '@playwright/test'
import { startPage } from './home-server.js'

let ctx = null
test.beforeEach(async () => { ctx = await startPage() })
test.afterEach(async () => {
  if (ctx) await ctx.stop()
  ctx = null
})

const LINKS = [
  ['Bakery', 'bakery'], ['Avatar', 'avatar'], ['Wardrobe', 'wardrobe'],
  ['Arcade', 'arcade'], ['Stats', 'stats'], ['Leaderboard', 'leaderboard'], ['Setup', 'setup'],
]

for (const [name, width, height] of [['mobile', 390, 844], ['desktop', 1440, 900], ['4K', 3840, 2160]]) {
  test('every home menu link opens its destination on ' + name, async ({ page }) => {
    test.setTimeout(60000)
    await page.setViewportSize({ width, height })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    const toggle = page.getByTestId('home-menu-toggle')
    const nav = page.getByRole('navigation', { name: 'Menu' })

    await page.goto(ctx.origin + '/')
    await toggle.click()
    await expect(nav).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(nav).toHaveCount(0)
    await toggle.click()
    await page.locator('#top .arcade-kicker').click({ position: { x: 5, y: 5 } })
    await expect(nav).toHaveCount(0)

    for (const [label, id] of LINKS) {
      await page.goto(ctx.origin + '/')
      await toggle.click()
      const box = await page.locator('#mobile-nav').boundingBox()
      expect(box.x).toBeGreaterThanOrEqual(0)
      expect(box.x + box.width).toBeLessThanOrEqual(width)
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
      await nav.getByRole('link', { name: label, exact: true }).click()
      await expect(page).toHaveURL(ctx.origin + '/app/#/?tab=' + id)
      await expect(page.getByTestId('bakery-tab-' + id)).toHaveAttribute('aria-selected', 'true')
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
    }

    await page.getByTestId('bakery-menu-toggle').click()
    await expect(page.locator('#bakery-menu-list [role="tab"]')).toHaveText(LINKS.map(([label]) => label))
    await page.getByTestId('bakery-tab-bakery').click()
    await expect(page.getByTestId('bakery-shop-panel')).toBeVisible()
    await expect(page.locator('#bakery-panel-bakery').getByTestId('cake-catalog')).toBeVisible()

    await page.getByTestId('bakery-menu-toggle').click()
    await page.getByTestId('bakery-tab-home').click()
    await expect(page.locator('#top h1')).toHaveText('Reward your AI bots with cake.')

    await toggle.click()
    await nav.getByRole('link', { name: '< Home', exact: true }).click()
    await expect(page).toHaveURL(ctx.origin + '/')
    await expect(page.locator('#top h1')).toBeVisible()
  })
}
