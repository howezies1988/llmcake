/* global document, window, getComputedStyle */
import { test, expect } from '@playwright/test'
import { writeFile } from 'node:fs/promises'
import path from 'node:path'
import { startPage } from './home-server.js'

// The landing page live avatar stage has a full screen toggle next to the zoom
// buttons. It fills the viewport with CSS (iPhone has no element Fullscreen
// API), locks page scroll, keeps zoom and pan, and exits with the exit button
// or Escape.

let ctx = null

test.beforeEach(async () => {
  ctx = await startPage()
})

test.afterEach(async () => {
  if (ctx) await ctx.stop()
  ctx = null
})

const stage = (page) => page.locator('.avatar-stage')
const worldTransform = (page) => page.locator('.avatar-stage .stage-world').evaluate((el) => el.style.transform)

// Zoom controls (and the full screen toggle) show on a room stage, so own and
// pick the kitchen. Claim cooldowns make buying it through the API too slow.
async function useKitchen(request) {
  await writeFile(
    path.join(ctx.home, 'gear.json'),
    JSON.stringify({ v: 1, buys: [{ id: 'kitchen', price: 0, equipped: true }] }) + '\n',
  )
  const res = await request.patch(ctx.origin + '/v1/avatar', { data: { stage: 'kitchen' } })
  expect(res.status(), await res.text()).toBe(200)
}

async function openStage(page) {
  await useKitchen(page.request)
  await page.goto(ctx.origin + '/')
  const toggle = page.getByTestId('stage-fullscreen')
  await toggle.scrollIntoViewIfNeeded()
  await expect(toggle).toHaveAccessibleName('Full screen')
  await controlsAreSmall(page)
  return toggle
}

// The stage controls are drawn at about 28-30px so they don't cover the avatar,
// with a slightly larger hit area that doesn't overlap the next button's.
async function controlsAreSmall(page) {
  const boxes = await page.locator('.avatar-stage .stage-zoom .stage-zoom-btn').evaluateAll((els) => els.map((el) => {
    const r = el.getBoundingClientRect()
    const pad = -parseFloat(getComputedStyle(el, '::before').top) || 0
    return { left: r.left, right: r.right, w: r.width, h: r.height, hitLeft: r.left - pad, hitRight: r.right + pad, hit: r.width + 2 * pad }
  }))
  expect(boxes.length).toBeGreaterThanOrEqual(2)
  for (const b of boxes) {
    expect(b.w).toBeGreaterThanOrEqual(26)
    expect(b.w).toBeLessThanOrEqual(31)
    expect(b.h).toBeGreaterThanOrEqual(26)
    expect(b.h).toBeLessThanOrEqual(31)
    expect(b.hit).toBeGreaterThan(b.w)
  }
  for (let i = 1; i < boxes.length; i++) expect(boxes[i].hitLeft).toBeGreaterThanOrEqual(boxes[i - 1].hitRight - 0.5)
}

test('phone: full screen fills the viewport in portrait and landscape, keeps zoom and pan, locks scroll', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
  const page = await context.newPage()
  const toggle = await openStage(page)
  const scrollBefore = await page.evaluate(() => window.scrollY)
  expect(scrollBefore).toBeGreaterThan(0)

  await toggle.click()
  await expect(stage(page)).toHaveClass(/stage-fullscreen/)
  await expect(stage(page)).toHaveAttribute('role', 'dialog')
  const exit = page.getByTestId('stage-fullscreen-exit')
  await expect(exit).toBeVisible()
  await expect(exit).toBeFocused()
  // Only the top "Exit full screen" button (and Escape) close it; the toggle hides.
  await expect(page.getByTestId('stage-fullscreen')).toHaveCount(0)
  await controlsAreSmall(page)

  const fits = async (w, h) => {
    const box = await stage(page).boundingBox()
    const bar = await page.getByTestId('stage-fullscreen-bar').boundingBox()
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width).toBeLessThanOrEqual(w + 0.5)
    expect(box.y).toBeGreaterThanOrEqual(bar.y + bar.height - 0.5)
    expect(box.y + box.height).toBeLessThanOrEqual(h + 0.5)
    return box
  }
  // Portrait: the stage spans the width.
  const portrait = await fits(390, 844)
  expect(portrait.width).toBeGreaterThan(390 - 24)

  // Page behind does not scroll.
  expect(await page.evaluate(() => document.body.style.position)).toBe('fixed')
  await page.mouse.wheel(0, 600)
  expect(await page.evaluate(() => document.body.getBoundingClientRect().top)).toBe(-scrollBefore)

  // Zoom and pan still work inside the full screen stage.
  const t0 = await worldTransform(page)
  await page.locator('.avatar-stage').getByTestId('stage-zoom-in').click()
  await page.locator('.avatar-stage').getByTestId('stage-zoom-in').click()
  const t1 = await worldTransform(page)
  expect(t1).not.toBe(t0)
  expect(t1).toMatch(/scale\(1\.5\)/)
  const vp = await page.locator('.avatar-stage').getByTestId('stage-viewport').boundingBox()
  const cx = vp.x + vp.width / 2
  const cy = vp.y + vp.height / 2
  await page.mouse.move(cx, cy)
  await page.mouse.down()
  await page.mouse.move(cx + 40, cy + 20, { steps: 5 })
  await page.mouse.up()
  expect(await worldTransform(page)).not.toBe(t1)

  // Landscape: the stage uses the height below the exit bar.
  await page.setViewportSize({ width: 844, height: 390 })
  const landscape = await fits(844, 390)
  expect(landscape.height).toBeGreaterThan(390 - 3.5 * 16 - 40)
  expect(await worldTransform(page)).toMatch(/scale\(1\.5\)/)

  await exit.click()
  await expect(stage(page)).not.toHaveClass(/stage-fullscreen/)
  await expect(page.getByTestId('stage-fullscreen-exit')).toHaveCount(0)
  expect(await page.evaluate(() => document.body.style.position)).toBe('')
  // Rotated while open, so check the stage is back in view rather than an exact offset.
  await expect(page.getByTestId('stage-fullscreen')).toBeInViewport()
  await context.close()
})

test('desktop: Escape exits full screen and returns focus to the toggle', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const toggle = await openStage(page)
  const scrollBefore = await page.evaluate(() => window.scrollY)
  await toggle.click()
  await expect(stage(page)).toHaveClass(/stage-fullscreen/)
  const box = await stage(page).boundingBox()
  expect(box.height).toBeGreaterThan(900 - 3.5 * 16 - 40)
  expect(box.x + box.width).toBeLessThanOrEqual(1440)
  await page.keyboard.press('Escape')
  await expect(stage(page)).not.toHaveClass(/stage-fullscreen/)
  await expect(page.getByTestId('stage-fullscreen')).toBeFocused()
  expect(await page.evaluate(() => window.scrollY)).toBe(scrollBefore)
})
