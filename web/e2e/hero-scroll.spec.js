/* global document, window, getComputedStyle, requestAnimationFrame */
import { test, expect } from '@playwright/test'
import { startPage } from './home-server.js'

let ctx = null

test.beforeEach(async () => {
  ctx = await startPage()
})

test.afterEach(async () => {
  if (ctx) await ctx.stop()
  ctx = null
})

const PROPS = ['logo', 'soda', 'crayon', 'stick', 'bunny', 'candle', 'cloud', 'slice', 'cupcake']

async function waitForHeroArt(page) {
  await expect(page.getByTestId('hero-scene')).toBeVisible()
  await page.evaluate(() => {
    document.documentElement.style.scrollBehavior = 'auto'
  })
  await page.waitForFunction(() => [...document.querySelectorAll('.arcade-hero-scene img')]
    .every((img) => img.complete && img.naturalWidth > 0))
}

async function sceneState(page) {
  return page.getByTestId('hero-scene').evaluate((scene) => {
    const logo = scene.querySelector('[data-hero-prop="logo"]')
    const logoBox = logo.getBoundingClientRect()
    const logoStyle = getComputedStyle(logo)
    const items = [...scene.querySelectorAll('[data-hero-burst]')].map((node) => {
      const box = node.getBoundingClientRect()
      const style = getComputedStyle(node)
      return {
        id: node.getAttribute('data-hero-prop') || node.className,
        x: box.x + box.width / 2,
        y: box.y + box.height / 2,
        opacity: Number(style.opacity),
        transform: style.transform,
      }
    })
    return {
      burst: scene.getAttribute('data-hero-burst'),
      logo: {
        animation: logoStyle.animationName,
        transform: logoStyle.transform,
        x: logoBox.x,
        y: logoBox.y,
        w: logoBox.width,
        h: logoBox.height,
      },
      items,
    }
  })
}

function distanceFromLogo(state, id) {
  const item = state.items.find((entry) => String(entry.id).includes(id))
  const logoX = state.logo.x + state.logo.w / 2
  const logoY = state.logo.y + state.logo.h / 2
  return Math.hypot(item.x - logoX, item.y - logoY)
}

test('hero scene ships the new props and keeps the combined logo', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(ctx.origin + '/')
  await waitForHeroArt(page)

  const scene = page.getByTestId('hero-scene')
  await expect(scene.locator('[data-hero-prop]')).toHaveCount(PROPS.length)
  for (const id of PROPS) {
    await expect(scene.locator(`[data-hero-prop="${id}"]`)).toHaveCount(1)
  }
  await expect(scene.locator('[data-hero-prop="cake"]')).toHaveCount(0)
  await expect(scene.locator('[data-hero-prop="logo"]')).toHaveAttribute('src', '/arcade/hero/logo.webp')
  await expect(scene.locator('[data-hero-prop="soda"]')).toHaveAttribute('src', '/arcade/hero/soda.webp')
  await expect(scene.locator('[data-hero-prop="cloud"]')).toHaveAttribute('src', '/arcade/hero/cloud.webp')
  await expect(scene.locator('[data-hero-prop="crayon"]')).toHaveAttribute('src', '/arcade/hero/crayon.webp')
  await expect(scene.locator('[data-hero-prop="candle"]')).toHaveAttribute('src', '/arcade/hero/candle.webp')
  await expect(scene.locator('[data-hero-prop="stick"]')).toHaveAttribute('src', '/arcade/hero/stick.webp')
  await expect(scene.locator('[data-hero-prop="bunny"]')).toHaveAttribute('src', '/arcade/hero/bunny.webp')
  await expect(scene.locator('[data-hero-prop="slice"]')).toHaveAttribute('src', '/arcade/hero/slice.webp')
  await expect(scene.locator('[data-hero-prop="cupcake"]')).toHaveAttribute('src', '/arcade/hero/cupcake.webp')
  await expect(scene.locator('.hero-cube')).toHaveCount(4)
})

async function scrollSceneTo(page, viewportRatio) {
  await page.evaluate((ratio) => {
    const scene = document.querySelector('[data-testid="hero-scene"]')
    const top = scene.getBoundingClientRect().top + window.scrollY
    window.scrollTo(0, Math.max(0, top - window.innerHeight * ratio))
  }, viewportRatio)
}

test('hero logo stays static while the page is idle and while scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto(ctx.origin + '/')
  await waitForHeroArt(page)

  const before = await sceneState(page)
  expect(before.logo.animation).toBe('none')
  expect(before.logo.transform).toBe('none')

  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  const idle = await sceneState(page)
  expect(idle.logo).toEqual(before.logo)

  await scrollSceneTo(page, 0.55)
  await page.waitForFunction(() => document.querySelector('[data-testid="hero-scene"]')?.getAttribute('data-hero-burst') !== 'tucked')
  const scrolled = await sceneState(page)
  expect(scrolled.logo.animation).toBe('none')
  expect(scrolled.logo.transform).toBe('none')
  expect(Math.abs(scrolled.logo.w - before.logo.w)).toBeLessThan(1)
  expect(Math.abs(scrolled.logo.h - before.logo.h)).toBeLessThan(1)
})

test('hero characters jump out from behind the logo as the page scrolls', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto(ctx.origin + '/')
  await waitForHeroArt(page)
  await page.waitForFunction(() => document.querySelector('[data-testid="hero-scene"]')?.getAttribute('data-hero-burst') === 'tucked')

  const tucked = await sceneState(page)
  expect(tucked.burst).toBe('tucked')
  const tuckedSpread = ['soda', 'crayon', 'stick', 'candle', 'cloud'].map((id) => distanceFromLogo(tucked, id))
  expect(Math.max(...tucked.items.map((item) => item.opacity))).toBeLessThan(0.45)

  await scrollSceneTo(page, 0.62)
  await page.waitForFunction(() => document.querySelector('[data-testid="hero-scene"]')?.getAttribute('data-hero-burst') === 'mid')
  const mid = await sceneState(page)
  const midSpread = ['soda', 'crayon', 'stick', 'candle', 'cloud'].map((id) => distanceFromLogo(mid, id))
  expect(midSpread.reduce((sum, n) => sum + n, 0)).toBeGreaterThan(tuckedSpread.reduce((sum, n) => sum + n, 0) + 12)
  expect(Math.min(...mid.items.map((item) => item.opacity))).toBeGreaterThan(Math.max(...tucked.items.map((item) => item.opacity)))

  await scrollSceneTo(page, 0.18)
  await page.waitForFunction(() => document.querySelector('[data-testid="hero-scene"]')?.getAttribute('data-hero-burst') === 'open')
  const open = await sceneState(page)
  const openSpread = ['soda', 'crayon', 'stick', 'candle', 'cloud'].map((id) => distanceFromLogo(open, id))
  expect(openSpread.reduce((sum, n) => sum + n, 0)).toBeGreaterThan(tuckedSpread.reduce((sum, n) => sum + n, 0) + 40)
  expect(Math.min(...open.items.map((item) => item.opacity))).toBeGreaterThan(0.9)

  const start = await page.locator('#top').getByRole('link', { name: 'Get Started' }).boundingBox()
  const soda = await page.locator('[data-hero-prop="soda"]').boundingBox()
  expect(soda.y + soda.height).toBeGreaterThan(0)
  expect(start.width).toBeGreaterThan(40)
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect(overflow).toBeLessThanOrEqual(0)
})

test('reduced motion shows the composed hero without waiting for scroll', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(ctx.origin + '/')
  await waitForHeroArt(page)

  const scene = page.getByTestId('hero-scene')
  await expect(scene).toHaveAttribute('data-hero-burst', 'open')
  const state = await sceneState(page)
  expect(state.logo.animation).toBe('none')
  expect(state.logo.transform).toBe('none')
  for (const item of state.items) {
    expect(item.opacity).toBeGreaterThan(0.95)
    expect(item.transform === 'none' || item.transform === 'matrix(1, 0, 0, 1, 0, 0)').toBe(true)
  }
  const soda = distanceFromLogo(state, 'soda')
  const cloud = distanceFromLogo(state, 'cloud')
  expect(soda).toBeGreaterThan(18)
  expect(cloud).toBeGreaterThan(18)

  await page.evaluate(() => window.scrollTo(0, 260))
  const after = await sceneState(page)
  expect(after.burst).toBe('open')
  expect(after.logo.transform).toBe('none')
  for (const item of after.items) {
    expect(item.opacity).toBeGreaterThan(0.95)
  }
})
