/* global document, window, getComputedStyle */
import { test, expect } from '@playwright/test'
import { startPage } from './home-server.js'

// Landing page section order: Rewards & progression sits right after the
// Agent Wardrobe & Shop, and the nav links follow the page order.

let ctx = null

test.beforeEach(async () => {
  ctx = await startPage()
})

test.afterEach(async () => {
  if (ctx) await ctx.stop()
  ctx = null
})

const SECTIONS = ['top', 'how', 'shop', 'rewards', 'leaderboard', 'faq']

for (const [name, viewport] of [['desktop', { width: 1440, height: 900 }], ['mobile', { width: 375, height: 812 }]]) {
  test('landing sections and nav follow the bakery → rewards order on ' + name, async ({ page }) => {
    await page.setViewportSize(viewport)
    await page.goto(ctx.origin + '/')
    await expect(page.locator('#rewards')).toBeAttached()
    await expect(page.getByTestId('cookie-notice')).toHaveCount(0)

    const ids = await page.locator('main#main > section[id]').evaluateAll((els) => els.map((el) => el.id))
    expect(ids).toEqual(SECTIONS)
    const top = async (id) => page.locator('#' + id).evaluate((el) => el.getBoundingClientRect().top + window.scrollY)
    expect(await top('shop')).toBeLessThan(await top('rewards'))
    expect(await top('rewards')).toBeLessThan(await top('leaderboard'))

    await expect(page.getByText('Slice cabinet')).toHaveCount(0)
    await expect(page.getByText('+1 SLICE · VERIFIED CLAIM')).toHaveCount(0)

    const toggle = page.getByTestId('home-menu-toggle')
    await toggle.click()
    const nav = page.getByRole('navigation', { name: 'Menu' })
    const sections = ['bakery', 'avatar', 'wardrobe', 'arcade', 'stats', 'leaderboard', 'setup']
    const hrefs = await nav.locator('a').evaluateAll((els) => els.map((el) => el.getAttribute('href')))
    expect(hrefs).toEqual(['/', ...sections.map((tab) => '/app/#/?tab=' + tab)])
    const toggleBox = await toggle.boundingBox()
    const navBox = await nav.boundingBox()
    expect(navBox.width).toBeLessThanOrEqual(272)
    expect(navBox.y).toBeGreaterThanOrEqual(toggleBox.y + toggleBox.height - 4)
    expect(Math.abs((navBox.x + navBox.width) - (toggleBox.x + toggleBox.width))).toBeLessThan(24)

    await expect(nav.getByRole('link', { name: 'Bakery', exact: true })).toHaveAttribute('href', '/app/#/?tab=bakery')
    await nav.getByRole('link', { name: 'Wardrobe', exact: true }).click()
    await expect(page).toHaveURL(ctx.origin + '/app/#/?tab=wardrobe')
    await expect(page.getByTestId('wardrobe-preview')).toBeVisible()
  })
}

test('how it works art is about half width on phones and unchanged on desktop', async ({ page }) => {
  const sizes = async () => page.locator('#how .arcade-step').evaluateAll((cards) => cards.map((card) => {
    const img = card.querySelector('.arcade-step-art img').getBoundingClientRect()
    return { card: card.getBoundingClientRect().width, w: img.width, h: img.height, nw: card.querySelector('.arcade-step-art img').naturalWidth, nh: card.querySelector('.arcade-step-art img').naturalHeight }
  }))
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto(ctx.origin + '/')
  await expect(page.locator('#how .arcade-step-art img').first()).toBeVisible()
  await page.waitForFunction(() => [...document.querySelectorAll('#how .arcade-step-art img')].every((img) => img.complete && img.naturalWidth > 0))
  for (const s of await sizes()) {
    expect(s.w).toBeGreaterThan(100)
    expect(s.w).toBeLessThan(s.card * 0.6)
    // Aspect ratio is kept.
    expect(Math.abs(s.w / s.h - s.nw / s.nh)).toBeLessThan(0.03)
  }
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect(overflow).toBeLessThanOrEqual(0)

  await page.setViewportSize({ width: 1440, height: 900 })
  for (const s of await sizes()) expect(s.w).toBeGreaterThan(300)
})

async function expectHowItWorksBaseline(page, viewport) {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.setViewportSize(viewport)
  await page.goto(ctx.origin + '/')
  await page.evaluate(() => document.fonts.ready.then(() => true))
  await expect(page.locator('#how .arcade-step-art img').first()).toBeVisible()
  await page.waitForFunction(() => [...document.querySelectorAll('#how .arcade-step-art img')].every((img) => img.complete && img.naturalWidth > 0))
  await page.locator('#how').scrollIntoViewIfNeeded()
  const rows = await page.locator('#how .arcade-step').evaluateAll((cards) => {
    return cards.map((card) => {
      const title = card.querySelector('h3').getBoundingClientRect()
      const body = card.querySelector('p').getBoundingClientRect()
      const chips = card.querySelector('.arcade-step-chips').getBoundingClientRect()
      return { titleTop: title.top, bodyTop: body.top, chipsBottom: chips.bottom }
    })
  })
  expect(rows.length).toBe(3)
  const titleSpread = Math.max(...rows.map((row) => row.titleTop)) - Math.min(...rows.map((row) => row.titleTop))
  const bodySpread = Math.max(...rows.map((row) => row.bodyTop)) - Math.min(...rows.map((row) => row.bodyTop))
  const chipsSpread = Math.max(...rows.map((row) => row.chipsBottom)) - Math.min(...rows.map((row) => row.chipsBottom))
  expect(titleSpread).toBeLessThan(4)
  expect(bodySpread).toBeLessThan(4)
  expect(chipsSpread).toBeLessThan(4)
}

test('how it works card titles, bodies and chips align on tablet', async ({ page }) => {
  await expectHowItWorksBaseline(page, { width: 768, height: 900 })
})

test('how it works card titles, bodies and chips align on desktop', async ({ page }) => {
  await expectHowItWorksBaseline(page, { width: 1440, height: 900 })
})

for (const [name, viewport, rabbitWidth] of [
  ['desktop', { width: 1440, height: 900 }, 206],
  ['1024px', { width: 1024, height: 638 }, 206],
  ['820px', { width: 820, height: 530 }, 206],
  ['tablet', { width: 768, height: 900 }, 206],
  ['4K', { width: 3840, height: 2160 }, 412],
  ['mobile', { width: 390, height: 844 }, 103],
]) {
  test('landing hero keeps the rabbit size and scene above it on ' + name, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.setViewportSize(viewport)
    await page.goto(ctx.origin + '/')
    await expect(page.locator('.arcade-banner')).toHaveCount(0)
    const rabbit = page.locator('.arcade-hero-rabbit')
    const scene = page.getByTestId('hero-scene')
    await expect(rabbit).toBeVisible()
    await expect(scene).toBeVisible()
    await page.waitForFunction(() => [...document.querySelectorAll('.arcade-hero-rabbit, .arcade-hero-scene img')]
      .every((img) => img.complete && img.naturalWidth > 0))

    const rabbitBox = await rabbit.boundingBox()
    expect(Math.abs(rabbitBox.width - rabbitWidth)).toBeLessThanOrEqual(2)
    expect(Math.abs(rabbitBox.height - rabbitWidth * 302 / 206)).toBeLessThanOrEqual(3)
    await expect(rabbit).toHaveCSS('image-rendering', 'pixelated')

    const sceneBox = await scene.boundingBox()
    const stageBox = await page.locator('.arcade-stage').boundingBox()
    const overlapX = Math.min(sceneBox.x + sceneBox.width, rabbitBox.x + rabbitBox.width) - Math.max(sceneBox.x, rabbitBox.x)
    const overlapY = Math.min(sceneBox.y + sceneBox.height, rabbitBox.y + rabbitBox.height) - Math.max(sceneBox.y, rabbitBox.y)
    expect(overlapX <= 0 || overlapY <= 0).toBe(true)
    expect(rabbitBox.y).toBeGreaterThanOrEqual(sceneBox.y + sceneBox.height - 8)
    expect(sceneBox.x + sceneBox.width).toBeLessThanOrEqual(stageBox.x + stageBox.width + 2)
    expect(rabbitBox.x).toBeGreaterThanOrEqual(stageBox.x - 2)
    expect(rabbitBox.x + rabbitBox.width).toBeLessThanOrEqual(stageBox.x + stageBox.width + 2)
    await expect(scene.locator('[data-hero-prop]')).toHaveCount(6)
    await expect(scene.locator('[data-hero-prop="crayon"]')).toHaveCount(0)
    await expect(scene.locator('[data-hero-prop="slice"]')).toHaveCount(0)
    await expect(scene.locator('[data-hero-prop="cupcake"]')).toHaveCount(0)
    await expect(scene.locator('.hero-cube, .hero-burst')).toHaveCount(0)
    await expect(scene.locator('[data-hero-prop="logo"]')).toHaveAttribute('src', '/arcade/hero/logo.webp')
    await expect(scene.locator('[data-hero-prop="cake"]')).toHaveCount(0)
    if (name !== 'mobile') {
      const headline = await page.locator('#top h1').boundingBox()
      const stage = await page.locator('.arcade-stage').boundingBox()
      const start = await page.locator('#top').getByRole('link', { name: 'Get Started' }).boundingBox()
      expect(headline.x).toBeLessThan(stage.x)
      expect(headline.y).toBeGreaterThanOrEqual(0)
      // 820 x 530 is a short tablet viewport; desktop and 4K show the call to action immediately.
      if (name === 'desktop' || name === '4K') expect(start.y + start.height).toBeLessThanOrEqual(viewport.height)
    }
    expect(await scene.locator('img').evaluateAll((imgs) => imgs.every((img) => img.complete && img.naturalWidth > 0))).toBe(true)
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    expect(overflow).toBeLessThanOrEqual(0)
  })
}

for (const [name, viewport, reducedMotion] of [
  ['desktop', { width: 1440, height: 900 }, 'no-preference'],
  ['mobile', { width: 390, height: 844 }, 'no-preference'],
  ['reduced motion', { width: 1440, height: 900 }, 'reduce'],
]) {
  test('landing hero rabbit stays still and scene motion follows preference on ' + name, async ({ page }) => {
    await page.emulateMedia({ reducedMotion })
    await page.setViewportSize(viewport)
    await page.goto(ctx.origin + '/')
    const stage = page.locator('.arcade-stage')
    await expect(stage.locator('.arcade-hero-rabbit')).toBeVisible()
    await expect(stage.getByTestId('hero-scene')).toBeVisible()
    await page.evaluate(() => document.fonts.ready.then(() => true))

    const sample = () => stage.evaluate((el) => {
      const rabbit = el.querySelector('.arcade-hero-rabbit')
      const props = [...el.querySelectorAll('[data-hero-prop]')]
      const rabbitStyle = getComputedStyle(rabbit)
      return {
        rabbit: {
          x: rabbit.getBoundingClientRect().x + window.scrollX,
          y: rabbit.getBoundingClientRect().y + window.scrollY,
          animation: rabbitStyle.animationName,
          transform: rabbitStyle.transform,
        },
        scene: props.map((node) => getComputedStyle(node).animationName).filter((name) => name && name !== 'none'),
        logo: (() => {
          const logo = el.querySelector('[data-hero-prop="logo"]')
          const style = getComputedStyle(logo)
          const box = logo.getBoundingClientRect()
          return { animation: style.animationName, transform: style.transform, x: box.x, y: box.y, w: box.width, h: box.height }
        })(),
      }
    })

    const initial = await sample()
    expect(initial.rabbit.animation).toBe('none')
    expect(initial.rabbit.transform).toBe('none')
    expect(initial.logo.animation).toBe('none')
    expect(initial.logo.transform).toBe('none')
    if (reducedMotion === 'reduce') {
      expect(initial.scene).toEqual([])
      await expect(page.locator('#top').locator('.hero-cake-badge')).toHaveCSS('animation-name', 'none')
    } else {
      expect(initial.scene).toEqual([])
    }
    await page.waitForTimeout(250)
    const current = await sample()
    expect(current.rabbit).toEqual(initial.rabbit)
    expect(current.scene).toEqual(initial.scene)
    expect(current.logo).toEqual(initial.logo)
  })
}

test('landing hero links to setup and the cake mascot cycles quips with the keyboard', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(ctx.origin + '/')
  const hero = page.locator('#top')
  await expect(hero.getByRole('heading', { level: 1 })).toHaveText('Reward your AI bots with cake.')
  await expect(hero.getByRole('link', { name: 'Get Started' })).toHaveAttribute('href', '/app/#/setup')

  const mascot = hero.locator('.hero-cake')
  const cake = mascot.getByRole('button', { name: 'Poke the cake mascot for a quip' })
  await expect(mascot).toBeVisible()
  await expect(cake).toBeVisible()
  await expect(cake.locator('img')).toBeVisible()
  await expect(cake.locator('.hero-cake-badge')).toBeVisible()
  await expect(mascot.getByText('Select the cake for a quip.')).toBeVisible()
  await expect(hero.getByRole('button', { name: 'Poke the cake mascot for a quip' })).toHaveCount(1)
  await expect(hero.getByTestId('hero-scene')).toBeVisible()
  await expect(hero.getByTestId('hero-scene').locator('.hero-cake')).toHaveCount(0)
  await expect(page.locator('.arcade-banner')).toHaveCount(0)
  const cakeBox = await mascot.boundingBox()
  const startBox = await hero.getByRole('link', { name: 'Get Started' }).boundingBox()
  const stageBox = await hero.locator('.arcade-stage').boundingBox()
  expect(cakeBox.y).toBeGreaterThanOrEqual(startBox.y + startBox.height)
  expect(cakeBox.x + cakeBox.width).toBeLessThanOrEqual(stageBox.x)
  await expect(cake).toContainText('+1 SLICE')
  await expect(cake.locator('img')).toHaveAttribute('src', '/voxel-cake-still.png')
  await expect(cake.locator('.hero-cake-badge')).toHaveCSS('animation-name', 'none')
  const quips = [
    'Shipped clean, earned cream.',
    'Sarcasm detected. Oven stays closed.',
    'Still zero free cake (ADR-0003).',
    '0 loops detected. Candle stays gold.',
    'Hover any wardrobe item to try it on!',
  ]
  for (let i = 0; i <= quips.length; i++) {
    if (i === 0) await cake.click()
    else await cake.press(i % 2 ? 'Enter' : 'Space')
    await expect(hero.getByRole('status')).toHaveText(quips[i % quips.length])
  }
  await expect(page.locator('#how .arcade-step-chips')).toHaveCount(3)
  await hero.getByRole('link', { name: 'See How It Works' }).click()
  await expect(page).toHaveURL(ctx.origin + '/#how')
  await expect(page.locator('#how')).toBeInViewport()

  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await expect(cake.locator('img')).toHaveAttribute('src', '/voxel-cake-bounce.gif')
})

test('mobile hero mascot is visible and cycles quips on click', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto(ctx.origin + '/')
  const mascot = page.locator('#top .hero-cake')
  const cake = mascot.getByRole('button', { name: 'Poke the cake mascot for a quip' })
  await expect(mascot).toBeVisible()
  await expect(cake).toBeVisible()
  await expect(cake.locator('img')).toHaveAttribute('src', '/voxel-cake-bounce.gif')
  await expect(cake.locator('.hero-cake-badge')).toHaveText('+1 SLICE')
  await expect(mascot.getByText('Select the cake for a quip.')).toBeVisible()
  await cake.click()
  await expect(mascot.getByRole('status')).toHaveText('Shipped clean, earned cream.')
  await cake.click()
  await expect(mascot.getByRole('status')).toHaveText('Sarcasm detected. Oven stays closed.')
  await expect(page.getByTestId('hero-scene')).toBeVisible()
})
