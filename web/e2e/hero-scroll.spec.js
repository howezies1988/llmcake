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

const PROPS = ['logo', 'soda', 'stick', 'cloud', 'candle']
const CAST = ['soda', 'stick', 'cloud', 'candle']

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
        z: Number(style.zIndex),
      }
    })
    return {
      burst: scene.getAttribute('data-hero-burst'),
      logo: {
        animation: logoStyle.animationName,
        transform: logoStyle.transform,
        z: Number(logoStyle.zIndex),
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

async function scrollSceneTo(page, viewportRatio) {
  await page.evaluate((ratio) => {
    const scene = document.querySelector('[data-testid="hero-scene"]')
    const top = scene.getBoundingClientRect().top + window.scrollY
    window.scrollTo(0, Math.max(0, top - window.innerHeight * ratio))
  }, viewportRatio)
}

test('hero scene ships the reference cast and keeps the combined logo', async ({ page }) => {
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
  await expect(scene.locator('[data-hero-prop="crayon"]')).toHaveCount(0)
  await expect(scene.locator('[data-hero-prop="slice"]')).toHaveCount(0)
  await expect(scene.locator('[data-hero-prop="cupcake"]')).toHaveCount(0)
  await expect(scene.locator('[data-hero-prop="bunny"]')).toHaveCount(0)
  await expect(scene.locator('.hero-cube, .hero-burst')).toHaveCount(0)
  await expect(scene.locator('[data-hero-prop="logo"]')).toHaveAttribute('src', '/arcade/hero/logo.webp')
  await expect(scene.locator('[data-hero-prop="soda"]')).toHaveAttribute('src', '/arcade/hero/soda.webp')
  await expect(scene.locator('[data-hero-prop="cloud"]')).toHaveAttribute('src', '/arcade/hero/cloud.webp')
  await expect(scene.locator('[data-hero-prop="candle"]')).toHaveAttribute('src', '/arcade/hero/candle.webp')
  await expect(scene.locator('[data-hero-prop="stick"]')).toHaveAttribute('src', '/arcade/hero/stick.webp')
})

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

test('hero characters rise from behind the logo as the page scrolls', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto(ctx.origin + '/')
  await waitForHeroArt(page)
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.waitForFunction(() => document.querySelector('[data-testid="hero-scene"]')?.getAttribute('data-hero-burst') === 'tucked')

  const tucked = await sceneState(page)
  expect(tucked.burst).toBe('tucked')
  expect(Math.max(...tucked.items.map((item) => item.opacity))).toBeLessThan(0.05)
  expect(tucked.items.every((item) => item.z < tucked.logo.z)).toBe(true)
  const tuckedSpread = CAST.map((id) => distanceFromLogo(tucked, id))

  await scrollSceneTo(page, 0.62)
  await page.waitForFunction(() => document.querySelector('[data-testid="hero-scene"]')?.getAttribute('data-hero-burst') === 'mid')
  const mid = await sceneState(page)
  const midSpread = CAST.map((id) => distanceFromLogo(mid, id))
  expect(midSpread.reduce((sum, n) => sum + n, 0)).toBeGreaterThan(tuckedSpread.reduce((sum, n) => sum + n, 0) + 12)
  expect(Math.min(...mid.items.map((item) => item.opacity))).toBeGreaterThan(Math.max(...tucked.items.map((item) => item.opacity)))

  await scrollSceneTo(page, 0.16)
  await page.waitForFunction(() => document.querySelector('[data-testid="hero-scene"]')?.getAttribute('data-hero-burst') === 'open')
  const open = await sceneState(page)
  const openSpread = CAST.map((id) => distanceFromLogo(open, id))
  expect(openSpread.reduce((sum, n) => sum + n, 0)).toBeGreaterThan(tuckedSpread.reduce((sum, n) => sum + n, 0) + 40)
  expect(Math.min(...open.items.map((item) => item.opacity))).toBeGreaterThan(0.9)
  expect(open.items.every((item) => item.z < open.logo.z)).toBe(true)

  const logo = await page.locator('[data-hero-prop="logo"]').boundingBox()
  for (const id of CAST) {
    const box = await page.locator(`[data-hero-prop="${id}"]`).boundingBox()
    expect(box.height).toBeGreaterThan(logo.height * 0.32)
  }
  const start = await page.locator('#top').getByRole('link', { name: 'Get Started' }).boundingBox()
  expect(start.width).toBeGreaterThan(40)
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect(overflow).toBeLessThanOrEqual(0)
})

test('open hero tucks the cast behind the large static logo', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(ctx.origin + '/')
  await waitForHeroArt(page)
  await page.locator('.arcade-stage').scrollIntoViewIfNeeded()

  const layout = await page.evaluate(() => {
    const box = (selector) => {
      const node = document.querySelector(selector)
      const rect = node.getBoundingClientRect()
      return { x: rect.x, y: rect.y, w: rect.width, h: rect.height, right: rect.right, bottom: rect.bottom }
    }
    const overlap = (a, b) => {
      const x = Math.min(a.right, b.right) - Math.max(a.x, b.x)
      const y = Math.min(a.bottom, b.bottom) - Math.max(a.y, b.y)
      return x > 0 && y > 0 ? x * y : 0
    }
    const logo = box('[data-hero-prop="logo"]')
    const rabbit = box('.arcade-hero-rabbit')
    const scene = box('[data-testid="hero-scene"]')
    const start = box('#top a.arcade-btn-gold')
    const headline = box('#top h1')
    const cast = ['soda', 'stick', 'cloud', 'candle'].map((id) => {
      const item = box(`[data-hero-prop="${id}"]`)
      return { id, ...item, overlap: overlap(item, logo), cx: item.x + item.w / 2, cy: item.y + item.h / 2 }
    })
    return { logo, rabbit, scene, start, headline, cast, overflow: document.documentElement.scrollWidth - window.innerWidth }
  })

  expect(layout.logo.w).toBeGreaterThan(layout.scene.w * 0.68)
  expect(layout.cast.find((item) => item.id === 'soda').cx).toBeLessThan(layout.logo.x + layout.logo.w * 0.35)
  expect(layout.cast.find((item) => item.id === 'stick').cy).toBeLessThan(layout.logo.y + layout.logo.h * 0.28)
  expect(layout.cast.find((item) => item.id === 'cloud').cy).toBeLessThan(layout.logo.y + layout.logo.h * 0.28)
  expect(layout.cast.find((item) => item.id === 'cloud').cx).toBeGreaterThan(layout.logo.x + layout.logo.w * 0.5)
  expect(layout.cast.find((item) => item.id === 'candle').cx).toBeGreaterThan(layout.logo.x + layout.logo.w * 0.62)
  for (const item of layout.cast) {
    expect(item.overlap).toBeGreaterThan(item.w * item.h * 0.06)
    expect(item.h).toBeGreaterThan(layout.logo.h * 0.28)
  }
  expect(layout.rabbit.x + layout.rabbit.w).toBeLessThanOrEqual(layout.scene.x + 8)
  expect(layout.overflow).toBeLessThanOrEqual(0)
})

for (const [name, viewport] of [
  ['mobile', { width: 390, height: 844 }],
  ['desktop', { width: 1440, height: 900 }],
]) {
  test('homepage hero buttons share the pink primary style on ' + name, async ({ page }) => {
    await page.setViewportSize(viewport)
    await page.goto(ctx.origin + '/')
    const start = page.locator('#top').getByRole('link', { name: 'Get Started' })
    const how = page.locator('#top').getByRole('link', { name: 'See How It Works' })
    await expect(start).toBeVisible()
    await expect(how).toBeVisible()
    const styleOf = (locator) => locator.evaluate((el) => {
      const style = getComputedStyle(el)
      return {
        background: style.backgroundColor,
        color: style.color,
        shadow: style.boxShadow,
        width: el.getBoundingClientRect().width,
        height: el.getBoundingClientRect().height,
      }
    })
    const startStyle = await styleOf(start)
    const howStyle = await styleOf(how)
    expect(howStyle.background).toBe(startStyle.background)
    expect(howStyle.color).toBe(startStyle.color)
    expect(howStyle.shadow).toBe(startStyle.shadow)
    expect(Math.abs(howStyle.height - startStyle.height)).toBeLessThanOrEqual(1)
    if (name === 'mobile') {
      expect(Math.abs(howStyle.width - startStyle.width)).toBeLessThanOrEqual(1)
    }
    expect(startStyle.background).toBe('rgb(255, 77, 141)')
  })
}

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
  }
  expect(distanceFromLogo(state, 'soda')).toBeGreaterThan(18)
  expect(distanceFromLogo(state, 'cloud')).toBeGreaterThan(18)

  await page.evaluate(() => window.scrollTo(0, 260))
  const after = await sceneState(page)
  expect(after.burst).toBe('open')
  expect(after.logo.transform).toBe('none')
  for (const item of after.items) {
    expect(item.opacity).toBeGreaterThan(0.95)
  }
})
