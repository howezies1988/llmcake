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

  const shadowEpoch = await canvas.getAttribute('data-shadow-epoch')
  await page.getByTestId('character-alien_001').click()
  await expect(canvas).toHaveAttribute('data-character-id', 'alien_001')
  await expect(canvas).not.toHaveAttribute('data-shadow-epoch', shadowEpoch || '')
  const shadowsFrozen = await page.evaluate(() => {
    const room = globalThis.__llmcakeRoom
    return room.renderer.shadowMap.autoUpdate === false
  })
  expect(shadowsFrozen).toBe(true)
  await expect(canvas).toHaveAttribute('data-accessories', /sunglasses/)
  const alienEpoch = await canvas.getAttribute('data-shadow-epoch')
  await page.getByTestId('accessory-alien_antenna').click()
  await expect(canvas).toHaveAttribute('data-accessories', /alien_antenna/)
  await expect(canvas).toHaveAttribute('data-accessories', /sunglasses/)
  await expect(canvas).not.toHaveAttribute('data-shadow-epoch', alienEpoch || '')
  const builtinHidden = await page.evaluate(() => {
    const root = globalThis.__llmcakeRoom.scene.getObjectByName('alien_001')
    const builtin = root && root.getObjectByName('builtinAntenna')
    return Boolean(builtin) && builtin.visible === false
  })
  expect(builtinHidden).toBe(true)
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
  await page.getByTestId('accessory-utility_vest').click()
  await expect(page.getByTestId('bedroom-3d-canvas')).toHaveAttribute('data-character-id', 'pickle_001')
  await expect(page.getByTestId('bedroom-3d-canvas')).toHaveAttribute('data-accessories', 'baseball_cap,sunglasses,utility_vest')
})

async function lowestMeshY(page, objectName) {
  return page.evaluate((name) => {
    const room = globalThis.__llmcakeRoom
    room.renderOnce({ time: 0.8, paused: true })
    const root = room.scene.getObjectByName(name)
    root.updateMatrixWorld(true)
    let minY = Infinity
    root.traverse((node) => {
      if (!node.isMesh || !node.geometry || node.userData.contact) return
      node.geometry.computeBoundingBox()
      const box = node.geometry.boundingBox.clone().applyMatrix4(node.matrixWorld)
      minY = Math.min(minY, box.min.y)
    })
    return minY
  }, objectName)
}

test('pickle sneakers and alien boots stay on the floor', async ({ page }) => {
  test.setTimeout(60000)
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto(`${ctx.origin}/app/#/room?fixture=1&freeze=1`)
  await expect(page.getByTestId('bedroom-3d-canvas')).toHaveAttribute('data-ready', '1', { timeout: 20000 })
  const pickleFeet = await lowestMeshY(page, 'pickle_001')
  expect(pickleFeet).toBeGreaterThan(-0.03)
  expect(pickleFeet).toBeLessThan(0.06)

  await page.getByTestId('character-alien_001').click()
  await expect(page.getByTestId('bedroom-3d-canvas')).toHaveAttribute('data-character-id', 'alien_001')
  const alienFeet = await lowestMeshY(page, 'alien_001')
  expect(alienFeet).toBeGreaterThan(-0.03)
  expect(alienFeet).toBeLessThan(0.06)
})
