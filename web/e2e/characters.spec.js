/* global document */
import { test, expect } from '@playwright/test'
import { startPage } from './home-server.js'

test.use({
  launchOptions: {
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'],
  },
})

let ctx = null

test.beforeEach(async () => {
  ctx = await startPage()
})

test.afterEach(async () => {
  if (ctx) await ctx.stop()
  ctx = null
})

async function openRoom(page, viewport) {
  if (viewport) await page.setViewportSize(viewport)
  await page.goto(`${ctx.origin}/app/#/room?fixture=1`)
  await expect(page.getByTestId('bedroom-3d-canvas')).toHaveAttribute('data-ready', '1', { timeout: 20000 })
}

async function canvasInk(page) {
  return page.evaluate(() => {
    const canvas = document.querySelector('[data-testid="bedroom-3d-canvas"]')
    const copy = document.createElement('canvas')
    copy.width = canvas.width
    copy.height = canvas.height
    const ctx2d = copy.getContext('2d')
    ctx2d.drawImage(canvas, 0, 0)
    const data = ctx2d.getImageData(0, 0, copy.width, copy.height).data
    let lit = 0
    let total = 0
    for (let i = 0; i < data.length; i += 16) {
      total += 1
      if (data[i] > 18 || data[i + 1] > 18 || data[i + 2] > 18) lit += 1
    }
    return { lit, total }
  })
}

test('characters switch, dress, reject bad accessories, persist, and wander', async ({ page }) => {
  test.setTimeout(90000)
  await openRoom(page, { width: 390, height: 844 })
  await expect(page.getByTestId('bakery-tabs')).toBeVisible()
  const canvas = page.getByTestId('bedroom-3d-canvas')
  await expect(canvas).toHaveAttribute('data-character-id', 'pickle_001')
  const ink = await canvasInk(page)
  expect(ink.lit).toBeGreaterThan(ink.total * 0.08)

  await page.getByTestId('customize-toggle').click()
  await expect(page.getByTestId('customize-panel')).toBeVisible()
  await page.getByTestId('accessory-baseball_cap').click()
  await page.getByTestId('accessory-sunglasses').click()
  await expect(canvas).toHaveAttribute('data-accessories', /baseball_cap/)
  await expect(canvas).toHaveAttribute('data-accessories', /sunglasses/)

  await page.getByTestId('accessory-alien_antenna').click()
  await expect(page.getByTestId('accessory-reject')).toContainText('antenna')
  await expect(canvas).not.toHaveAttribute('data-accessories', /alien_antenna/)

  await page.getByTestId('character-alien_001').click()
  await expect(canvas).toHaveAttribute('data-character-id', 'alien_001')
  await expect(canvas).toHaveAttribute('data-accessories', /sunglasses/)
  await page.getByTestId('accessory-alien_antenna').click()
  await expect(canvas).toHaveAttribute('data-accessories', /alien_antenna/)
  await expect(canvas).toHaveAttribute('data-accessories', /sunglasses/)
  await page.getByTestId('accessory-baseball_cap').click()
  await expect(page.getByTestId('accessory-reject')).toContainText('cap')

  await page.getByTestId('save-look').click()
  await expect(page.getByTestId('look-saved')).toBeVisible()
  await page.reload()
  await expect(page.getByTestId('bedroom-3d-canvas')).toHaveAttribute('data-ready', '1', { timeout: 20000 })
  await expect(page.getByTestId('bedroom-3d-canvas')).toHaveAttribute('data-character-id', 'alien_001')
  await expect(page.getByTestId('bedroom-3d-canvas')).toHaveAttribute('data-accessories', /alien_antenna/)
  await expect(page.getByTestId('bedroom-3d-canvas')).toHaveAttribute('data-accessories', /sunglasses/)

  const start = await page.getByTestId('bedroom-3d-canvas').evaluate((el) => ({
    x: Number(el.dataset.characterX),
    z: Number(el.dataset.characterZ),
  }))
  await expect.poll(async () => {
    const now = await page.getByTestId('bedroom-3d-canvas').evaluate((el) => ({
      x: Number(el.dataset.characterX),
      z: Number(el.dataset.characterZ),
    }))
    return Math.hypot(now.x - start.x, now.z - start.z)
  }, { timeout: 8000 }).toBeGreaterThan(0.12)
})

test('pickle can wear the cap and sunglasses on a phone-sized room', async ({ page }) => {
  test.setTimeout(60000)
  await openRoom(page, { width: 390, height: 844 })
  await page.getByTestId('character-pickle_001').click()
  await page.getByTestId('customize-toggle').click()
  await page.getByTestId('accessory-baseball_cap').click()
  await page.getByTestId('accessory-sunglasses').click()
  await expect(page.getByTestId('bedroom-3d-canvas')).toHaveAttribute('data-character-id', 'pickle_001')
  await expect(page.getByTestId('bedroom-3d-canvas')).toHaveAttribute('data-accessories', 'baseball_cap,sunglasses')
})
