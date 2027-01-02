/* global document, window */
import { test, expect } from '@playwright/test'
import { startPage } from './home-server.js'

let ctx = null
test.beforeEach(async () => { ctx = await startPage() })
test.afterEach(async () => {
  if (ctx) await ctx.stop()
  ctx = null
})

for (const [name, width, height] of [['mobile', 390, 844], ['desktop', 1440, 900], ['4K', 3840, 2160]]) {
  test('Bakery ends with the searchable cake catalog on ' + name, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto(ctx.origin + '/app/#/?tab=bakery')
    const panel = page.locator('#bakery-panel-bakery')
    const catalog = panel.getByTestId('cake-catalog')
    const cards = catalog.getByTestId('cake-card')
    await expect(catalog).toBeVisible()
    await catalog.scrollIntoViewIfNeeded()
    await expect(catalog.getByText('Showing 24 of 256 cakes')).toBeVisible()
    await expect(cards).toHaveCount(24)

    const dex = panel.getByTestId('cake-dex')
    await expect(dex).toBeVisible()
    await expect(dex.getByTestId('dex-search')).toBeVisible()
    const shop = await panel.getByTestId('bakery-shop-panel').boundingBox()
    const dexBox = await dex.boundingBox()
    expect(dexBox.y).toBeGreaterThanOrEqual(shop.y + shop.height - 1)
    const box = await catalog.boundingBox()
    expect(box.y).toBeGreaterThanOrEqual(shop.y + shop.height - 1)
    expect(box.y).toBeGreaterThanOrEqual(dexBox.y + dexBox.height - 1)
    expect(await catalog.evaluate((el) => {
      const main = document.querySelector('main')
      return [...main.querySelectorAll('.bakery-panel')].every((other) => {
        if (other.contains(el) || other.getClientRects().length === 0) return true
        return other.getBoundingClientRect().bottom <= el.getBoundingClientRect().top + 1
      })
    })).toBe(true)

    const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    expect(await overflow()).toBeLessThanOrEqual(0)

    const search = catalog.getByLabel('Search cakes')
    await expect(search).toBeVisible()
    await search.fill('Sachertorte')
    await expect(catalog.locator('[data-testid="cake-card"][data-cake-id="sachertorte"]')).toBeVisible()
    await expect.poll(() => cards.count()).toBeLessThan(24)
    expect(await cards.count()).toBeGreaterThan(0)
    await search.fill('')
    await expect(catalog.getByText('Showing 24 of 256 cakes')).toBeVisible()

    const filter = catalog.locator('fieldset').filter({ hasText: 'Region' }).getByRole('button', { name: /^(✓ )?Oceania$/ })
    await filter.click()
    await expect(filter).toHaveAttribute('aria-pressed', 'true')
    await expect(catalog.locator('.catalog-status')).not.toContainText('of 256 cakes')
    await expect.poll(() => cards.count()).toBeGreaterThan(0)
    expect(await catalog.locator('.catalog-status').innerText()).toMatch(/Showing \d+ of \d+ cakes?/)
    await filter.click()
    await expect(catalog.getByText('Showing 24 of 256 cakes')).toBeVisible()

    const base = catalog.locator('fieldset').filter({ hasText: 'Base' }).getByRole('button', { name: /^(✓ )?Meringue$/ })
    await base.click()
    await expect(base).toHaveAttribute('aria-pressed', 'true')
    await expect(catalog.locator('.catalog-status')).not.toContainText('of 256 cakes')
    await expect.poll(() => cards.count()).toBeGreaterThan(0)
    await base.click()

    await catalog.getByRole('button', { name: 'Show all 256' }).click()
    await expect(cards).toHaveCount(256)
    expect(await overflow()).toBeLessThanOrEqual(0)
  })
}
