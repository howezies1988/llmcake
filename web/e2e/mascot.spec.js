import { test, expect } from '@playwright/test'
import { openBakeryTab } from './nav.js'
import { URL } from 'node:url'
import { startPage } from './home-server.js'

let ctx = null

test.beforeEach(async () => {
  ctx = await startPage()
})

test.afterEach(async () => {
  if (ctx) await ctx.stop()
  ctx = null
})

function collectErrors(page) {
  const errors = []
  page.on('pageerror', (err) => {
    errors.push(`pageerror: ${err.message}`)
  })
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`)
  })
  return errors
}

async function expectVisibleMascot(page, selector) {
  const svg = page.locator(selector).first()
  await expect(svg).toBeVisible()
  const box = await svg.boundingBox()
  expect(box, 'mascot SVG should have a layout box').not.toBeNull()
  expect(box.width).toBeGreaterThan(0)
  expect(box.height).toBeGreaterThan(0)
}

test('/app/ renders the avatar preview with no runtime errors and hover try-on works', async ({ page }) => {
  const errors = collectErrors(page)
  const gear = page.waitForResponse((res) => new URL(res.url()).pathname === '/v1/gear' && res.ok())
  await page.goto(`${ctx.origin}/app/#/?tab=wardrobe`)
  await gear

  await expect(page.locator('.hero-stage img.mascot-img')).toHaveCount(0)
  await expect(page.getByTestId('wardrobe-preview').getByTestId('agent-avatar')).toBeVisible()
  await expect(page.getByTestId('wardrobe-preview').getByTestId('agent-avatar')).toHaveAttribute('data-clip', 'idle')
  await expect(page.getByTestId('avatar-character')).toBeVisible()
  const appOptions = await page.request.get(`${ctx.origin}/v1/avatar/options`)
  const appCatalog = await appOptions.json()
  await page.getByTestId('avatar-character').click()
  await expect(page.getByTestId('avatar-character-listbox')).toBeVisible()
  await expect(page.getByTestId('avatar-character-option')).toHaveCount(appCatalog.characters.length)
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('avatar-character-listbox')).toHaveCount(0)

  await openBakeryTab(page, 'bakery')
  const card = page.locator('.shop-card').filter({
    has: page.getByRole('heading', { name: 'Baseball Cap', exact: true }),
  })
  await expect(card).toHaveCount(1)
  await card.scrollIntoViewIfNeeded()

  // The bakery bench previews the hovered gear directly on its avatar.
  const heroCap = page.locator('.hero-stage img.agent-avatar-gear[src*="ball-cap"]')
  await expect(heroCap).toHaveCount(0)
  await card.hover()
  await expect(heroCap).toHaveCount(1)

  // The shop sits below the hero, so a floating dock keeps the try-on in view.
  const dock = page.getByTestId('tryon-dock')
  await expect(dock).toBeVisible()
  await expect(dock).toBeInViewport()
  await expect(dock.locator('.tryon-pill')).toHaveText('Try-On: Baseball Cap')
  await expect(dock.getByTestId('agent-avatar')).toBeVisible()
  await expect(dock.locator('img.agent-avatar-gear[src*="ball-cap"]')).toBeVisible()

  // Leaving the card clears the live preview.
  await page.mouse.move(0, 0)
  await expect(dock).toHaveCount(0)
  await expect(heroCap).toHaveCount(0)
  await expect(page.locator('.tryon-pill')).toHaveCount(0)

  await openBakeryTab(page, 'bakery')
  const dex = page.getByTestId('cake-dex')
  await dex.scrollIntoViewIfNeeded()
  await expect(dex).toBeVisible()
  await expect(dex.locator('.dex-card').first()).toBeVisible()

  expect(errors).toEqual([])
})

test('/ renders the landing pixel mascot with no runtime errors', async ({ page }) => {
  const errors = collectErrors(page)
  await page.goto(`${ctx.origin}/`)
  await expectVisibleMascot(page, 'img[alt^="Pixel rabbit mascot"]')
  await expect(page.locator('img[alt^="Pixel cake slice"]').first()).toBeVisible()
  await expect(page.getByTestId('agent-avatar')).toBeVisible()
  await expect(page.getByTestId('agent-avatar')).toHaveAttribute('data-clip', 'idle')
  const siteOptions = await page.request.get(`${ctx.origin}/v1/avatar/options`)
  const siteCatalog = await siteOptions.json()
  await page.getByTestId('avatar-character').click()
  await expect(page.getByTestId('avatar-character-option')).toHaveCount(siteCatalog.characters.length)
  await page.keyboard.press('Escape')
  await page.waitForLoadState('networkidle')
  expect(errors).toEqual([])
})

test('/ clicking the cake mascot shows a quip', async ({ page }) => {
  const errors = collectErrors(page)
  await page.goto(`${ctx.origin}/`)
  const cake = page.getByRole('button', { name: 'Poke the cake mascot for a quip' })
  await expect(cake).toBeVisible()
  await expect(cake.locator('img')).toHaveAttribute('src', '/cake-mascot.gif')
  await expect(page.getByText('Select the cake for a quip.')).toBeVisible()
  await cake.click()
  await expect(page.locator('#top').getByRole('status')).toHaveText('Shipped clean, earned cream.')
  expect(errors).toEqual([])
})

test('/app/avatar shows the live stage and updates after a claim', async ({ page }) => {
  const errors = collectErrors(page)
  await page.goto(ctx.origin + '/app/avatar')
  const live = page.getByTestId('shared-live-avatar')
  await expect(live).toBeVisible()
  await expect(live).toHaveAttribute('data-status', 'ready')
  await expect(page.getByTestId('bakery-tab-avatar')).toHaveAttribute('aria-selected', 'true')
  await expect(live.getByTestId('agent-avatar')).toBeVisible()
  const stats = page.getByTestId('bot-switch')
  const before = await stats.innerText()
  await page.mouse.move(0, 0)

  const claim = await page.request.post(ctx.origin + '/v1/claims', {
    headers: { 'Content-Type': 'application/json' },
    data: { feedback: 'thank you' },
  })
  expect(claim.ok()).toBeTruthy()
  await expect(stats).not.toHaveText(before)

  await openBakeryTab(page, 'wardrobe')
  const picker = page.getByTestId('avatar-character')
  const current = await picker.getAttribute('data-value')
  const next = current === 'jimmy' ? 'zombie' : 'jimmy'
  await picker.click()
  await page.locator('[data-testid="avatar-character-option"][data-value="' + next + '"]').click()
  await expect(picker).toHaveAttribute('data-value', next)
  // The wardrobe only offers rooms the bot owns; unowned rooms remain in the Bakery.
  await page.getByTestId('avatar-stage-pick').click()
  const roomOptions = page.getByTestId('avatar-stage-pick-option')
  await expect(roomOptions).toHaveText(['Plain'])
  await expect(page.locator('select')).toHaveCount(0)
  await page.keyboard.press('Escape')

  await openBakeryTab(page, 'avatar')
  await expect(live).toHaveAttribute('data-character', next)
  await expect(live.getByTestId('avatar-stage-plate')).toHaveCount(0)
  await expect(live.locator('.avatar-stage')).toHaveClass(/plain/)
  await openBakeryTab(page, 'bakery')
  await page.getByTestId('bakery-shop-panel').getByRole('tab', { name: 'Rooms' }).click()
  const kitchen = page.locator('.shop-card').filter({
    has: page.getByRole('heading', { name: 'Kitchen', exact: true }),
  })
  await expect(kitchen).toHaveCount(1)
  await expect(kitchen.locator('.shop-price')).toHaveText('7 slices')
  await expect(kitchen.getByRole('button', { name: /Bot decides|Need 6 more|Buy · 7 slices/ })).toBeVisible()
  await page.getByTestId('bakery-shop-panel').getByRole('tab', { name: 'Furniture' }).click()
  const sofa = page.locator('.shop-card').filter({
    has: page.getByRole('heading', { name: 'Sofa', exact: true }),
  })
  await expect(sofa).toHaveCount(1)
  await expect(sofa.locator('.shop-price')).toHaveText('36 slices')
  expect(errors).toEqual([])
})

test('/avatars and /app/avatars show the portrait library', async ({ page }) => {
  const errors = collectErrors(page)
  await page.goto(`${ctx.origin}/avatars`)
  await expect(page.getByTestId('avatar-library')).toBeVisible()
  await expect(page.getByTestId('avatar-library-jimmy')).toBeVisible()
  await expect(page.getByTestId('avatar-library-zombie')).toBeVisible()
  await expect(page.getByTestId('avatar-library-aesthetica')).toBeVisible()
  await expect(page.getByTestId('avatar-library-anchor')).toBeVisible()
  await page.goto(`${ctx.origin}/app/avatars`)
  await expect(page.getByTestId('avatar-library')).toBeVisible()
  await expect(page.getByTestId('avatar-library-jimmy')).toBeVisible()
  await expect(page.getByTestId('avatar-library-zombie')).toBeVisible()
  expect(errors).toEqual([])
})
