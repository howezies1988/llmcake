/* global document, window */
import { test, expect } from '@playwright/test'
import { startPage } from './home-server.js'

// The landing shop has two collapsible sections: combos (collapsed by default)
// and shop items (expanded by default).

let ctx = null

test.beforeEach(async () => {
  ctx = await startPage()
})

test.afterEach(async () => {
  if (ctx) await ctx.stop()
  ctx = null
})

for (const [name, viewport] of [['desktop', { width: 1440, height: 900 }], ['mobile', { width: 375, height: 812 }]]) {
  test('shop combos and shop items are separate collapsible sections on ' + name, async ({ page }) => {
    await page.setViewportSize(viewport)
    await page.goto(ctx.origin + '/')

    // Combos: collapsed by default, count visible in the header.
    const combos = page.getByTestId('front-sets-strip-toggle')
    await expect(combos).toHaveAttribute('aria-expanded', 'false')
    await expect(combos).toHaveAttribute('aria-controls', 'shop-combos-panel')
    await expect(page.getByTestId('front-sets-count')).toHaveText(/^\d+ \/ \d+$/)
    await expect(page.getByTestId('front-sets-strip-grid')).toHaveCount(0)
    await combos.click()
    await expect(combos).toHaveAttribute('aria-expanded', 'true')
    await expect(page.locator('#shop-combos-panel [data-testid^="front-set-card-"]').first()).toBeVisible()

    // Shop items: expanded by default, independent of the combos toggle.
    const itemsToggle = page.getByTestId('shop-items-toggle')
    await expect(itemsToggle).toHaveAttribute('aria-expanded', 'true')
    await expect(page.getByTestId('shop-items-count')).toHaveText(/^\d+ items?$/)
    const firstCard = page.locator('#shop-items-panel [data-testid^="shop-card-"]').first()
    await expect(firstCard).toBeVisible()
    await itemsToggle.click()
    await expect(itemsToggle).toHaveAttribute('aria-expanded', 'false')
    await expect(page.locator('#shop-items-panel')).toHaveCount(0)
    await expect(combos).toHaveAttribute('aria-expanded', 'true')

    // Keyboard toggles too.
    await itemsToggle.focus()
    await page.keyboard.press('Enter')
    await expect(itemsToggle).toHaveAttribute('aria-expanded', 'true')
    await expect(firstCard).toBeVisible()
    await combos.focus()
    await page.keyboard.press('Space')
    await expect(combos).toHaveAttribute('aria-expanded', 'false')
    await expect(page.getByTestId('front-sets-strip-grid')).toHaveCount(0)

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    expect(overflow).toBeLessThanOrEqual(0)
  })
}

for (const [name, viewport] of [['desktop', { width: 1440, height: 900 }], ['mobile', { width: 375, height: 812 }]]) {
  test('shop previews exactly five unique items with artwork and opens the Bakery on ' + name, async ({ page }) => {
    await page.setViewportSize(viewport)
    await page.goto(ctx.origin + '/')
    const cards = page.locator('#shop-items-panel [data-testid^="shop-card-"]')
    await expect(cards).toHaveCount(5)
    await expect(page.getByTestId('shop-items-count')).toHaveText('5 items')
    const ids = await cards.evaluateAll((els) => els.map((el) => el.getAttribute('data-testid')))
    expect(new Set(ids).size).toBe(5)
    for (let i = 0; i < 5; i += 1) {
      const image = cards.nth(i).locator('img').first()
      await expect(image).toBeAttached()
      await expect.poll(() => image.evaluate((el) => el.complete && el.naturalWidth > 0)).toBe(true)
      expect(await image.getAttribute('src')).not.toMatch(/fallback|placeholder|missing/i)
    }
    const toggle = page.getByTestId('shop-items-toggle')
    await toggle.click()
    await toggle.click()
    await expect(cards).toHaveCount(5)
    expect(await cards.evaluateAll((els) => els.map((el) => el.getAttribute('data-testid')))).toEqual(ids)

    const link = page.getByTestId('shop-see-all')
    await expect(link).toHaveText('See all in the Bakery')
    await expect(link).toHaveAttribute('href', '/app/#/?tab=bakery')
    await link.click()
    await expect(page).toHaveURL(ctx.origin + '/app/#/?tab=bakery')
    await expect(page.locator('#bakery-panel-bakery')).toBeVisible()
  })
}

test('shop preview changes on a new page load', async ({ page }) => {
  await page.addInitScript(() => {
    const fixed = globalThis.sessionStorage.getItem('test-random')
    if (fixed !== null) Math.random = () => Number(fixed)
  })
  const selections = []
  for (const value of ['0', '0.999']) {
    await page.goto(ctx.origin + '/')
    await page.evaluate((v) => globalThis.sessionStorage.setItem('test-random', v), value)
    await page.reload()
    const cards = page.locator('#shop-items-panel [data-testid^="shop-card-"]')
    await expect(cards).toHaveCount(5)
    selections.push(await cards.evaluateAll((els) => els.map((el) => el.getAttribute('data-testid'))))
  }
  expect(selections[0]).not.toEqual(selections[1])
})
