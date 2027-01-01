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
  test.setTimeout(180000)
  await openRoom(page, { width: 390, height: 844 })
  await expect(page.getByTestId('bakery-tabs')).toBeVisible()
  const canvas = page.getByTestId('bedroom-3d-canvas')
  await expect(canvas).toHaveAttribute('data-character-id', 'pickle_001')
  const ink = await canvasInk(page)
  expect(ink.lit).toBeGreaterThan(ink.total * 0.08)

  await page.getByTestId('customize-toggle').click()
  await expect(page.getByTestId('customize-panel')).toBeVisible()
  await page.getByTestId('accessory-baseball_cap').click()
  await expect(page.getByTestId('accessory-reject')).toContainText('cap')
  await expect(canvas).not.toHaveAttribute('data-accessories', /baseball_cap/)
  await page.getByTestId('accessory-utility_vest').click()
  await expect(page.getByTestId('accessory-reject')).toContainText('vest')
  await expect(canvas).not.toHaveAttribute('data-accessories', /utility_vest/)
  await page.getByTestId('accessory-sunglasses').click()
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
  await expect(page.getByTestId('bedroom-3d-canvas')).toHaveAttribute('data-cc0-ready', '1', { timeout: 30000 })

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
  }, { timeout: 30000 }).toBeGreaterThan(0.12)
})

test('slime can wear sunglasses on a phone-sized room', async ({ page }) => {
  test.setTimeout(60000)
  await openRoom(page, { width: 390, height: 844 })
  await expect(page.getByTestId('character-pickle_001')).toHaveText('Slime')
  await expect(page.getByTestId('bedroom-3d-canvas')).toHaveAttribute('data-cc0-ready', '1', { timeout: 30000 })
  await page.getByTestId('character-pickle_001').click()
  await page.getByTestId('customize-toggle').click()
  await page.getByTestId('accessory-baseball_cap').click()
  await expect(page.getByTestId('accessory-reject')).toContainText('cap')
  await page.getByTestId('accessory-utility_vest').click()
  await expect(page.getByTestId('accessory-reject')).toContainText('vest')
  await page.getByTestId('accessory-sunglasses').click()
  await expect(page.getByTestId('bedroom-3d-canvas')).toHaveAttribute('data-character-id', 'pickle_001')
  await expect(page.getByTestId('bedroom-3d-canvas')).toHaveAttribute('data-accessories', 'sunglasses')
  const slime = await page.evaluate(() => {
    const root = globalThis.__llmcakeRoom.scene.getObjectByName('pickle_001')
    let skinned = false
    root.traverse((node) => { if (node.isSkinnedMesh) skinned = true })
    return {
      slime: Boolean(root && root.userData.slime),
      skinned,
      head: Boolean(root.getObjectByName('socket_head')),
      face: Boolean(root.getObjectByName('socket_face')),
    }
  })
  expect(slime.slime).toBe(true)
  expect(slime.skinned).toBe(true)
  expect(slime.head).toBe(true)
  expect(slime.face).toBe(true)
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
      if (node.isSkinnedMesh) {
        node.skeleton.update()
        node.computeBoundingBox()
      } else {
        node.geometry.computeBoundingBox()
      }
      const box = node.boundingBox
        ? node.boundingBox.clone().applyMatrix4(node.matrixWorld)
        : node.geometry.boundingBox.clone().applyMatrix4(node.matrixWorld)
      minY = Math.min(minY, box.min.y)
    })
    return minY
  }, objectName)
}

async function headphoneFit(page, objectName) {
  return page.evaluate((name) => {
    const room = globalThis.__llmcakeRoom
    room.renderOnce({ time: 0.8, paused: true })
    const root = room.scene.getObjectByName(name)
    const phones = root && root.getObjectByName('headphones')
    if (!root || !phones) return null
    root.updateMatrixWorld(true)
    const head = root.getObjectByName('head') || root.getObjectByName('socket_head')
    const box = { minY: Infinity, maxY: -Infinity, minX: Infinity, maxX: -Infinity }
    phones.updateMatrixWorld(true)
    phones.traverse((node) => {
      if (!node.isMesh || !node.geometry) return
      node.geometry.computeBoundingBox()
      const world = node.geometry.boundingBox.clone().applyMatrix4(node.matrixWorld)
      box.minY = Math.min(box.minY, world.min.y)
      box.maxY = Math.max(box.maxY, world.max.y)
      box.minX = Math.min(box.minX, world.min.x)
      box.maxX = Math.max(box.maxX, world.max.x)
    })
    const headPos = head.getWorldPosition(root.position.clone())
    return {
      phoneMinY: box.minY,
      phoneMaxY: box.maxY,
      headY: headPos.y,
      width: box.maxX - box.minX,
      earHidden: name !== 'alien_001' || ['earL', 'earR'].every((earName) => {
        const ear = root.getObjectByName(earName)
        return ear && ear.visible === false
      }),
      antennaVisible: name !== 'alien_001' || Boolean(root.getObjectByName('builtinAntenna')?.visible),
    }
  }, objectName)
}

test('headphones sit on the Slime and Alien without floating', async ({ page }) => {
  test.setTimeout(90000)
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto(`${ctx.origin}/app/#/room?fixture=1&freeze=1&view=close`)
  await expect(page.getByTestId('bedroom-3d-canvas')).toHaveAttribute('data-ready', '1', { timeout: 30000 })
  await expect(page.getByTestId('bedroom-3d-canvas')).toHaveAttribute('data-cc0-ready', '1')
  await page.getByTestId('customize-toggle').click()
  await page.getByTestId('accessory-headphones').click()
  await expect(page.getByTestId('bedroom-3d-canvas')).toHaveAttribute('data-accessories', /headphones/)
  const pickle = await headphoneFit(page, 'pickle_001')
  expect(pickle).toBeTruthy()
  expect(pickle.width).toBeGreaterThan(0.25)
  expect(pickle.phoneMinY).toBeGreaterThan(pickle.headY - 0.28)
  expect(pickle.phoneMaxY).toBeLessThan(pickle.headY + 0.42)
  expect(pickle.phoneMaxY).toBeGreaterThan(pickle.headY)

  await page.getByTestId('character-alien_001').click()
  await expect(page.getByTestId('bedroom-3d-canvas')).toHaveAttribute('data-character-id', 'alien_001')
  const alienAccessories = await page.getByTestId('bedroom-3d-canvas').getAttribute('data-accessories')
  if (!/headphones/.test(alienAccessories || '')) await page.getByTestId('accessory-headphones').click()
  await expect(page.getByTestId('bedroom-3d-canvas')).toHaveAttribute('data-accessories', /headphones/)
  const alien = await headphoneFit(page, 'alien_001')
  expect(alien).toBeTruthy()
  expect(alien.width).toBeGreaterThan(0.28)
  expect(alien.phoneMinY).toBeGreaterThan(alien.headY - 0.32)
  expect(alien.phoneMaxY).toBeLessThan(alien.headY + 0.4)
  expect(alien.earHidden).toBe(true)
  expect(alien.antennaVisible).toBe(true)

  await page.getByTestId('save-look').click()
  await expect(page.getByTestId('look-saved')).toBeVisible()
  await page.reload()
  await expect(page.getByTestId('bedroom-3d-canvas')).toHaveAttribute('data-ready', '1', { timeout: 30000 })
  await expect(page.getByTestId('bedroom-3d-canvas')).toHaveAttribute('data-character-id', 'alien_001')
  await expect(page.getByTestId('bedroom-3d-canvas')).toHaveAttribute('data-accessories', /headphones/)
})

test('frozen bedroom loads the CC0 props', async ({ page }) => {
  test.setTimeout(60000)
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto(`${ctx.origin}/app/#/room?fixture=1&freeze=1`)
  const canvas = page.getByTestId('bedroom-3d-canvas')
  await expect(canvas).toHaveAttribute('data-ready', '1', { timeout: 30000 })
  await expect(canvas).toHaveAttribute('data-cc0-ready', '1')
  const loaded = await page.evaluate(() => {
    const room = globalThis.__llmcakeRoom
    const names = []
    room.scene.traverse((node) => {
      if (node.userData && node.userData.cc0Prop) names.push(node.userData.cc0Prop)
    })
    return {
      names,
      autoUpdate: room.renderer.shadowMap.autoUpdate,
      shadowsFrozen: document.querySelector('[data-testid="bedroom-3d-canvas"]').dataset.shadowsFrozen,
    }
  })
  expect(loaded.autoUpdate).toBe(false)
  expect(loaded.shadowsFrozen).toBe('1')
  for (const id of [
    'alarm_clock_01',
    'desk_lamp_arm_01',
    'camera_01',
    'strawberry_chocolate_cake',
    'antique_ceramic_vase_01',
    'binoculars',
    'ukulele_01',
    'potted_plant_02',
    'mid_century_lounge_chair',
    'old_iron_bed',
    'retro_tv',
    'boombox',
    'cassette_player',
    'wooden_crate_01',
    'filmstrip_projector_8mm',
  ]) {
    expect(loaded.names).toContain(id)
  }
  const bed = await page.evaluate(() => {
    const room = globalThis.__llmcakeRoom
    const node = room.scene.getObjectByName('bed')
    return {
      cc0: node && node.userData.cc0Bed,
      procedural: Boolean(node && node.userData.proceduralBed),
    }
  })
  expect(bed.cc0).toBe('old_iron_bed')
  expect(bed.procedural).toBe(false)
})

test('slime and alien boots stay on the floor', async ({ page }) => {
  test.setTimeout(60000)
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto(`${ctx.origin}/app/#/room?fixture=1&freeze=1`)
  await expect(page.getByTestId('bedroom-3d-canvas')).toHaveAttribute('data-ready', '1', { timeout: 20000 })
  await expect(page.getByTestId('bedroom-3d-canvas')).toHaveAttribute('data-cc0-ready', '1')
  const pickleFeet = await lowestMeshY(page, 'pickle_001')
  expect(pickleFeet).toBeGreaterThan(-0.03)
  expect(pickleFeet).toBeLessThan(0.06)

  await page.getByTestId('character-alien_001').click()
  await expect(page.getByTestId('bedroom-3d-canvas')).toHaveAttribute('data-character-id', 'alien_001')
  const alienFeet = await lowestMeshY(page, 'alien_001')
  expect(alienFeet).toBeGreaterThan(-0.03)
  expect(alienFeet).toBeLessThan(0.06)
})
