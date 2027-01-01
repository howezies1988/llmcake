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

test('frozen renderOnce frames match pixel for pixel', async ({ page }) => {
  test.setTimeout(90000)
  await page.goto(`${ctx.origin}/app/#/room?fixture=1&freeze=1`)
  const canvas = page.getByTestId('bedroom-3d-canvas')
  await expect(canvas).toHaveAttribute('data-ready', '1', { timeout: 20000 })
  const shot = async () => page.evaluate(() => {
    const room = globalThis.__llmcakeRoom
    room.renderOnce({ time: 0.8, paused: true })
    room.faceCamera()
    const source = document.querySelector('[data-testid="bedroom-3d-canvas"]')
    const copy = document.createElement('canvas')
    copy.width = source.width
    copy.height = source.height
    const ctx2d = copy.getContext('2d')
    ctx2d.drawImage(source, 0, 0)
    return Array.from(ctx2d.getImageData(0, 0, copy.width, copy.height).data)
  })
  const first = await shot()
  const second = await shot()
  expect(second.length).toBe(first.length)
  let changed = 0
  let maxDelta = 0
  for (let i = 0; i < first.length; i += 1) {
    const delta = Math.abs(first[i] - second[i])
    if (delta) changed += 1
    if (delta > maxDelta) maxDelta = delta
  }
  expect(maxDelta).toBeLessThanOrEqual(1)
  expect(changed).toBeLessThan(first.length * 0.001)
  await expect(canvas).toHaveAttribute('data-paused', '1')
})

test('lighting presets switch without growing renderer resources', async ({ page }) => {
  test.setTimeout(90000)
  await page.goto(`${ctx.origin}/app/#/room?fixture=1&freeze=1&lighting=neutral_interior`)
  const canvas = page.getByTestId('bedroom-3d-canvas')
  await expect(canvas).toHaveAttribute('data-ready', '1', { timeout: 30000 })
  await expect(canvas).toHaveAttribute('data-lighting', 'neutral_interior')
  const switched = await page.evaluate(() => {
    const room = globalThis.__llmcakeRoom
    room.renderOnce({ time: 0.8, paused: true })
    const before = room.rendererInfo()
    for (let i = 0; i < 4; i += 1) {
      room.setLightingPreset(i % 2 === 0 ? 'cozy_bedroom' : 'neutral_interior')
      room.renderOnce({ time: 0.8, paused: true })
    }
    room.setLightingPreset('cozy_bedroom')
    room.renderOnce({ time: 0.8, paused: true })
    const after = room.rendererInfo()
    const lights = []
    room.scene.traverse((node) => {
      if (node.isLight) lights.push(node.type)
    })
    return {
      before,
      after,
      preset: room.scene.getObjectByName('lighting-sun') ? 'ready' : 'missing',
      lights,
      shadowCasters: lights.filter((type) => type === 'DirectionalLight').length,
    }
  })
  expect(switched.preset).toBe('ready')
  expect(switched.lights.filter((type) => type === 'PointLight').length).toBe(2)
  expect(switched.shadowCasters).toBe(1)
  expect(switched.after.programs).toBe(switched.before.programs)
  expect(switched.after.geometries).toBe(switched.before.geometries)
  expect(switched.after.textures).toBe(switched.before.textures)
  await expect(canvas).toHaveAttribute('data-lighting', 'cozy_bedroom')
})

test('mobile viewport does not fetch the desktop AO chunk', { timeout: 60000 }, async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const urls = []
  page.on('request', (request) => {
    urls.push(request.url())
  })
  await page.goto(`${ctx.origin}/app/#/room?fixture=1&freeze=1`)
  const canvas = page.getByTestId('bedroom-3d-canvas')
  await expect(canvas).toHaveAttribute('data-ready', '1', { timeout: 20000 })
  await expect(canvas).toHaveAttribute('data-render-path', 'direct-webgl')
  const fetched = urls.join('\n')
  expect(fetched).not.toMatch(/desktopComposer/)
  expect(fetched).not.toMatch(/SSAOPass|EffectComposer|OutputPass/)
})
