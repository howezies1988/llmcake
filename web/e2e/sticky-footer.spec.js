/* global document, window, getComputedStyle */
import { test, expect } from '@playwright/test'
import { startPage } from './home-server.js'

// Short pages keep the footer at the bottom of the viewport. Long pages let it
// follow the content. The footer is never position:fixed.

let ctx = null

test.beforeEach(async () => {
  ctx = await startPage()
})

test.afterEach(async () => {
  if (ctx) await ctx.stop()
  ctx = null
})

async function footerBox(page) {
  const footer = page.locator('footer.site-footer, footer.arcade-footer').first()
  await expect(footer).toBeVisible()
  return footer.evaluate((el) => {
    const rect = el.getBoundingClientRect()
    const style = getComputedStyle(el)
    return {
      bottom: rect.bottom,
      top: rect.top,
      position: style.position,
      viewport: window.innerHeight,
      scrollHeight: document.documentElement.scrollHeight,
    }
  })
}

for (const [name, viewport] of [['desktop', { width: 1440, height: 900 }], ['mobile', { width: 375, height: 812 }]]) {
  test('leaderboard footer anchors to the viewport bottom on ' + name, async ({ page }) => {
    await page.setViewportSize(viewport)
    await page.goto(ctx.origin + '/app/#/leaderboard')
    await expect(page.getByTestId('registry-leaderboard-page')).toBeVisible()
    const box = await footerBox(page)
    expect(box.position).not.toBe('fixed')
    if (box.scrollHeight <= box.viewport + 2) {
      expect(Math.abs(box.bottom - box.viewport)).toBeLessThan(3)
    } else {
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
      const after = await footerBox(page)
      expect(Math.abs(after.bottom - after.viewport)).toBeLessThan(3)
    }
  })

  test('landing footer anchors on a short viewport and follows long content on ' + name, async ({ page }) => {
    await page.setViewportSize(viewport)
    await page.goto(ctx.origin + '/')
    const short = await footerBox(page)
    expect(short.position).not.toBe('fixed')
    if (short.scrollHeight <= short.viewport + 2) {
      expect(Math.abs(short.bottom - short.viewport)).toBeLessThan(3)
    }
    await page.locator('footer.arcade-footer').scrollIntoViewIfNeeded()
    const after = await footerBox(page)
    expect(after.position).not.toBe('fixed')
    expect(after.bottom).toBeLessThanOrEqual(after.viewport + 2)
    expect(after.top).toBeLessThan(after.viewport)
  })
}
