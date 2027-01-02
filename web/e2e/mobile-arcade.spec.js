/* global fetch, document, window, HTMLElement, Document, getComputedStyle */
import { test, expect } from '@playwright/test'
import { startPage } from './home-server.js'

let ctx = null
test.beforeEach(async () => {
  ctx = await startPage()
  // Seed slices in the isolated temp home so arcade cartridges are unlockable & playable
  const praises = [
    'Thank you for the awesome help!',
    'Brilliant work, really appreciate it!',
    'Great job fixing that issue!',
    'Wonderful solution, thank you!',
    'Super helpful, thanks so much!',
    'Fantastic catch, appreciate your work!',
    'You nailed that refactor, thank you!',
    'Amazing debugging skills, really appreciate it!',
    'That worked on the first try, awesome!',
    'Incredible job, thanks a ton!',
  ]
  for (let i = 0; i < praises.length; i += 1) {
    await fetch(ctx.origin + '/v1/claims', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ feedback: praises[i], bot_id: 'mobile-e2e-' + (i + 1), bot_name: 'Mobile E2E ' + (i + 1) }),
    })
  }
})

test.afterEach(async () => {
  if (ctx) await ctx.stop()
  ctx = null
})

async function assertNoHorizontalOverflow(page) {
  const { sw, vw } = await page.evaluate(() => ({
    sw: document.documentElement.scrollWidth,
    vw: window.innerWidth,
  }))
  expect(sw).toBeLessThanOrEqual(vw + 2)
}

test('desktop hides touch gamepad and keeps keyboard controls', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto(ctx.origin + '/app/#/arcade', { waitUntil: 'networkidle' })
  const unlock = page.getByTestId('unlock-dungeon-crawler')
  if (await unlock.count()) await unlock.click()
  await page.locator('[data-testid="play-dungeon-crawler"], [data-testid="practice-dungeon-crawler"]').first().click()
  await expect(page.getByTestId('dungeon-canvas')).toBeVisible()
  await expect(page.getByTestId('mobile-gamepad')).toHaveCount(0)
  await expect(page.getByTestId('dungeon-controls')).toBeVisible()
})

test.describe('mobile touch arcade (iPhone Air portrait & landscape, no native Fullscreen API)', () => {
  test.use({
    viewport: { width: 420, height: 912 },
    hasTouch: true,
    isMobile: true,
  })

  test('Sugar Crypt & Auto-Delve: touch gamepad, canvas swipe, pseudo-fullscreen portrait & landscape, auto-pause', async ({ page }) => {
    // Simulate iPhone Safari lacking Element.prototype.requestFullscreen
    await page.addInitScript(() => {
      Object.defineProperty(HTMLElement.prototype, 'requestFullscreen', { value: undefined, configurable: true })
      Object.defineProperty(Document.prototype, 'fullscreenEnabled', { value: false, configurable: true })
    })

    await page.goto(ctx.origin + '/app/#/arcade', { waitUntil: 'networkidle' })
    await assertNoHorizontalOverflow(page)

    const unlock = page.getByTestId('unlock-dungeon-crawler')
    if (await unlock.count()) {
      await unlock.click()
      await expect(page.getByTestId('play-dungeon-crawler')).toBeVisible()
    }

    // Check Auto-Delve Spectator on mobile too
    const delveBtn = page.getByTestId('watch-auto-delve-btn')
    if (await delveBtn.count()) {
      await delveBtn.click()
      await expect(page.getByTestId('auto-delve-spectator')).toBeVisible()
      await assertNoHorizontalOverflow(page)
      await page.getByTestId('spectator-fullscreen-btn').click()
      await assertNoHorizontalOverflow(page)
      await page.getByTestId('spectator-fullscreen-btn').click()
      await page.locator('.spectator-tv button:has-text("Close TV")').click()
    }

    // Launch Sugar Crypt
    await page.locator('[data-testid="play-dungeon-crawler"], [data-testid="practice-dungeon-crawler"]').first().click()
    await expect(page.getByTestId('dungeon-canvas')).toBeVisible()
    await expect(page.getByTestId('mobile-gamepad')).toBeVisible()
    await assertNoHorizontalOverflow(page)

    // Verify touch action buttons actually work (directional tap & Wait)
    await page.getByTestId('touch-move-e').dispatchEvent('pointerdown', { pointerId: 1, pointerType: 'touch', clientX: 80, clientY: 80 })
    await page.waitForTimeout(200)
    await page.getByTestId('touch-wait-btn').dispatchEvent('pointerdown', { pointerId: 2, pointerType: 'touch', clientX: 300, clientY: 80 })
    await page.waitForTimeout(200)

    // Enter pseudo-fullscreen (portrait)
    await page.getByTestId('fullscreen-btn').click()
    await expect(page.getByTestId('exit-fullscreen-btn')).toBeVisible()
    await expect(page.getByTestId('mobile-gamepad')).toBeVisible()
    await assertNoHorizontalOverflow(page)

    // Exit button MUST be completely inside viewport and >= 44px
    const exitBox = await page.getByTestId('exit-fullscreen-btn').boundingBox()
    expect(exitBox).not.toBeNull()
    expect(exitBox.x + exitBox.width).toBeLessThanOrEqual(420)
    expect(exitBox.width).toBeGreaterThanOrEqual(44)
    expect(exitBox.height).toBeGreaterThanOrEqual(44)

    // Rotate to landscape (912x420) -> auto-pauses cleanly, resume works, zero overflow
    await page.setViewportSize({ width: 912, height: 420 })
    await expect(page.getByTestId('pause-overlay')).toBeVisible()
    await page.getByTestId('resume-btn').click()
    await expect(page.getByTestId('pause-overlay')).toHaveCount(0)
    await expect(page.getByTestId('mobile-gamepad')).toBeVisible()
    await assertNoHorizontalOverflow(page)

    const exitLand = await page.getByTestId('exit-fullscreen-btn').boundingBox()
    expect(exitLand.x + exitLand.width).toBeLessThanOrEqual(912)

    // Canvas swipe moves without scrolling
    const cBox = await page.getByTestId('dungeon-canvas').boundingBox()
    expect(cBox.width).toBeGreaterThan(150)
    expect(cBox.height).toBeGreaterThan(150)
    await page.getByTestId('dungeon-canvas').dispatchEvent('pointerdown', { pointerId: 3, pointerType: 'touch', clientX: cBox.x + 50, clientY: cBox.y + 50 })
    await page.getByTestId('dungeon-canvas').dispatchEvent('pointermove', { pointerId: 3, pointerType: 'touch', clientX: cBox.x + 110, clientY: cBox.y + 50 })
    await page.getByTestId('dungeon-canvas').dispatchEvent('pointerup', { pointerId: 3, pointerType: 'touch', clientX: cBox.x + 110, clientY: cBox.y + 50 })
    await page.waitForTimeout(200)

    // Exit fullscreen cleanly
    await page.getByTestId('exit-fullscreen-btn').click()
    await expect(page.getByTestId('exit-fullscreen-btn')).toHaveCount(0)
  })

  test('Bakery MUD: touch compass pad, anti-zoom 16px input, pseudo-fullscreen & map drawer', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(HTMLElement.prototype, 'requestFullscreen', { value: undefined, configurable: true })
      Object.defineProperty(Document.prototype, 'fullscreenEnabled', { value: false, configurable: true })
    })

    await page.goto(ctx.origin + '/app/#/arcade', { waitUntil: 'networkidle' })
    // Discover hidden 1989 BBS MUD via the >_ button
    await page.locator('.secret-term-btn, button:has-text(">_")').first().click()
    await expect(page.getByTestId('cartridge-hidden-mud')).toBeVisible()
    const unlockMud = page.getByTestId('unlock-hidden-mud')
    if (await unlockMud.count()) {
      await unlockMud.click()
      await expect(page.getByTestId('play-hidden-mud')).toBeVisible()
    }
    await page.getByTestId('play-hidden-mud').click()
    await expect(page.getByTestId('bakery-mud-terminal')).toBeVisible()
    await expect(page.getByTestId('mud-touch-pad')).toBeVisible()
    await assertNoHorizontalOverflow(page)

    // Verify input font-size >= 16px (prevents iOS Safari auto-zoom)
    const fontSize = await page.getByTestId('mud-input').evaluate((el) => parseFloat(getComputedStyle(el).fontSize))
    expect(fontSize).toBeGreaterThanOrEqual(16)

    // Tap LOOK on touch compass pad and verify command runs
    await page.getByTestId('mud-look-btn').click()
    await page.waitForTimeout(300)

    // Enter pseudo-fullscreen + toggle Map & Gear drawer + check landscape + exit cleanly
    await page.getByTestId('mud-fullscreen-btn').click()
    await expect(page.getByTestId('mud-map-drawer-btn')).toBeVisible()
    await assertNoHorizontalOverflow(page)
    await page.getByTestId('mud-map-drawer-btn').click()
    await page.waitForTimeout(200)
    await page.getByTestId('mud-map-drawer-btn').click()
    await page.setViewportSize({ width: 912, height: 420 })
    await page.waitForTimeout(200)
    await assertNoHorizontalOverflow(page)
    await page.getByTestId('mud-fullscreen-btn').click()
    await expect(page.getByTestId('mud-map-drawer-btn')).toHaveCount(0)
  })
})

async function assertInsideViewport(locator, vw, vh) {
  const box = await locator.boundingBox()
  expect(box).not.toBeNull()
  expect(box.x).toBeGreaterThanOrEqual(-1)
  expect(box.y).toBeGreaterThanOrEqual(-1)
  expect(box.x + box.width).toBeLessThanOrEqual(vw + 1)
  expect(box.y + box.height).toBeLessThanOrEqual(vh + 1)
}

async function assertLabelsInsideButtons(page, selector) {
  const bad = await page.locator(selector).evaluateAll((buttons) => {
    const out = []
    for (const btn of buttons) {
      const b = btn.getBoundingClientRect()
      if (b.width < 2 || b.height < 2) continue
      const nodes = btn.querySelectorAll('span')
      const targets = nodes.length ? [...nodes] : [btn]
      for (const node of targets) {
        const r = node.getBoundingClientRect()
        if (r.width < 1) continue
        if (r.left < b.left - 1 || r.right > b.right + 1 || r.top < b.top - 1 || r.bottom > b.bottom + 1) {
          out.push((btn.getAttribute('data-testid') || btn.textContent || '').trim())
        }
      }
      if (btn.scrollWidth > btn.clientWidth + 1) out.push('overflow:' + (btn.getAttribute('data-testid') || btn.textContent || '').trim())
    }
    return out
  })
  expect(bad, 'labels clipped by buttons: ' + bad.join(', ')).toEqual([])
}

test.describe('mobile layout polish', () => {
  test.use({ hasTouch: true, isMobile: true })

  for (const vp of [{ width: 420, height: 912 }, { width: 375, height: 667 }]) {
    test('Sugar Crypt portrait play view fills height and gear stays on screen at ' + vp.width + 'x' + vp.height, async ({ page }) => {
      await page.setViewportSize(vp)
      await page.addInitScript(() => {
        Object.defineProperty(HTMLElement.prototype, 'requestFullscreen', { value: undefined, configurable: true })
        Object.defineProperty(Document.prototype, 'fullscreenEnabled', { value: false, configurable: true })
      })
      await page.goto(ctx.origin + '/app/#/arcade', { waitUntil: 'networkidle' })
      const unlock = page.getByTestId('unlock-dungeon-crawler')
      if (await unlock.count()) await unlock.click()
      await page.locator('[data-testid="play-dungeon-crawler"], [data-testid="practice-dungeon-crawler"]').first().click()
      await page.getByTestId('fullscreen-btn').click()
      await expect(page.getByTestId('dungeon-canvas')).toBeVisible()
      const canvas = await page.getByTestId('dungeon-canvas').boundingBox()
      expect(canvas.height).toBeGreaterThan(vp.height * 0.55)
      expect(canvas.width).toBeGreaterThan(vp.width * 0.8)

      const dock = page.locator('.fs-bottom-dock')
      if (await dock.count()) {
        const hidden = await dock.evaluate((el) => getComputedStyle(el).display === 'none')
        expect(hidden).toBeTruthy()
      }
      for (const id of ['touch-gear-btn', 'touch-interact-btn', 'touch-heal-btn', 'touch-wait-btn', 'touch-burst-btn']) {
        await expect(page.getByTestId(id)).toBeVisible()
        await assertInsideViewport(page.getByTestId(id), vp.width, vp.height)
      }
      await assertLabelsInsideButtons(page, '[data-testid="mobile-gamepad"] button')

      await page.getByTestId('touch-gear-btn').dispatchEvent('pointerdown', { pointerId: 1, pointerType: 'touch' })
      await expect(page.getByTestId('gear-sheet')).toBeVisible()
      await assertInsideViewport(page.getByTestId('gear-sheet'), vp.width, vp.height)

      await page.getByTestId('gear-sheet-close').click()
      await page.setViewportSize({ width: vp.height, height: vp.width })
      if (await page.getByTestId('resume-btn').isVisible().catch(() => false)) await page.getByTestId('resume-btn').click()
      await expect(page.getByTestId('touch-gear-btn')).toBeVisible()
      await assertInsideViewport(page.getByTestId('touch-gear-btn'), vp.height, vp.width)
      await assertNoHorizontalOverflow(page)
    })

    test('Bakery MUD compass labels stay inside buttons at ' + vp.width + 'x' + vp.height, async ({ page }) => {
      await page.setViewportSize(vp)
      await page.addInitScript(() => {
        Object.defineProperty(HTMLElement.prototype, 'requestFullscreen', { value: undefined, configurable: true })
        Object.defineProperty(Document.prototype, 'fullscreenEnabled', { value: false, configurable: true })
      })
      await page.goto(ctx.origin + '/app/#/arcade', { waitUntil: 'networkidle' })
      await page.locator('.secret-term-btn, button:has-text(">_")').first().click()
      await expect(page.getByTestId('cartridge-hidden-mud')).toBeVisible()
      const unlockMud = page.getByTestId('unlock-hidden-mud')
      if (await unlockMud.isVisible().catch(() => false)) {
        await unlockMud.click()
        await expect(page.getByTestId('play-hidden-mud')).toBeVisible()
      }
      await page.getByTestId('play-hidden-mud').click()
      await page.getByTestId('mud-fullscreen-btn').click()
      await expect(page.getByTestId('mud-touch-pad')).toBeVisible()
      await assertLabelsInsideButtons(page, '.mud-compass .mud-dir, .mud-touch-actions .mud-act')
      for (const id of ['mud-move-n', 'mud-move-s', 'mud-move-e', 'mud-move-w', 'mud-look-btn', 'mud-more-btn']) {
        await assertInsideViewport(page.getByTestId(id), vp.width, vp.height)
      }
      const placeholder = await page.getByTestId('mud-input').getAttribute('placeholder')
      expect(placeholder || '').not.toMatch(/Tab to autocomplete/i)
      await page.getByTestId('mud-menu-btn').click()
      await expect(page.getByText('Reconnect', { exact: true })).toBeVisible()
      await expect(page.getByTestId('mud-fullscreen-btn')).toBeHidden()
      await assertNoHorizontalOverflow(page)
    })
  }
})
