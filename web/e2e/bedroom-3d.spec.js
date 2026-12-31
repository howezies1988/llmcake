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

async function canvasInk(page) {
  return page.evaluate(() => {
    const canvas = document.querySelector('[data-testid="bedroom-3d-canvas"]')
    if (!canvas) return { ready: false, lit: 0, total: 0 }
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
    return { ready: canvas.dataset.ready === '1', lit, total, width: canvas.width, height: canvas.height }
  })
}

test('3D bedroom fixture renders a non-blank canvas', async ({ page }) => {
  test.setTimeout(60000)
  await page.goto(`${ctx.origin}/app/#/room?fixture=1`)
  await expect(page.getByTestId('bedroom-3d-page')).toBeVisible()
  await expect(page.getByTestId('bakery-tabs')).toBeVisible()
  const canvas = page.getByTestId('bedroom-3d-canvas')
  await expect(canvas).toBeVisible()
  await expect(page.getByTestId('bedroom-3d-title')).toContainText('Fixture Baker')
  await expect(canvas).toHaveAttribute('data-ready', '1', { timeout: 20000 })
  await expect.poll(async () => (await canvasInk(page)).lit, { timeout: 10000 }).toBeGreaterThan(20)
  const ink = await canvasInk(page)
  expect(ink.ready).toBe(true)
  expect(ink.width).toBeGreaterThan(40)
  expect(ink.height).toBeGreaterThan(40)
  expect(ink.lit).toBeGreaterThan(ink.total * 0.08)
})
