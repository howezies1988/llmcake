/* global document, getComputedStyle */
import { test, expect } from '@playwright/test'
import { startStaticSite, mockBakery, BOT } from './ui-static-server.js'

let srv
test.beforeAll(async () => {
  test.setTimeout(120000)
  srv = await startStaticSite()
})
test.afterAll(async () => {
  if (srv) await srv.stop()
})

const MODES = ['auto', 'morning', 'day', 'evening', 'night']

for (const width of [360, 390, 430, 1280]) {
  test('time-of-day controls stay in place in every mode at ' + width + 'px', async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await mockBakery(page)
    await page.clock.install({ time: new Date('2026-12-31T08:00:00-07:00') })
    const urls = ['/?fresh=1', '/app/#/?tab=avatar']
    for (const url of urls) {
      await page.goto('about:blank')
      await page.goto(srv.origin + url)
      const live = page.locator(url.startsWith('/app') ? '#bakery-panel-avatar' : '#shop').getByTestId('shared-live-avatar')
      await expect(live).toBeVisible()
      if (url.startsWith('/?')) {
        await live.getByTestId('live-bot-switch').click()
        await live.locator('[data-testid="live-bot-switch-option"][data-value=""]').click()
      }
      const switcher = live.getByTestId('tod-switcher')
      await expect(async () => { await switcher.scrollIntoViewIfNeeded() }).toPass()
      await expect(switcher).toBeVisible()
      await page.evaluate(() => document.fonts.ready)

      const measure = () => switcher.evaluate((el) => {
        const root = el.getBoundingClientRect()
        const rect = (node) => {
          const b = node.getBoundingClientRect()
          return {
            x: Number((b.x).toFixed(2)),
            y: Number((b.y - root.y).toFixed(2)),
            width: Number(b.width.toFixed(2)),
            height: Number(b.height.toFixed(2)),
          }
        }
        const row = el.querySelector('.tod-switcher-dots')
        const abs = row.getBoundingClientRect()
        return {
          row: rect(row),
          height: root.height,
          label: rect(el.querySelector('[data-testid="tod-label"]')),
          alignment: getComputedStyle(el.querySelector('[data-testid="tod-label"]')).textAlign,
          buttons: [...row.querySelectorAll('button')].map(rect),
          overflow: [...row.querySelectorAll('button')].some((b) => b.scrollWidth > b.clientWidth + 1),
          left: abs.left,
          right: abs.right,
        }
      })

      let baseline
      for (const mode of MODES) {
        await switcher.getByTestId('tod-' + mode).click()
        const current = await measure()
        if (!baseline) baseline = current
        expect(current.row, url + ' ' + mode).toEqual(baseline.row)
        expect(current.buttons, url + ' ' + mode).toEqual(baseline.buttons)
        expect(current.label, url + ' ' + mode).toEqual(baseline.label)
        expect(current.height, url + ' ' + mode).toBe(baseline.height)
        expect(current.label.y + current.label.height).toBeLessThanOrEqual(current.row.y + 0.5)
        expect(current.alignment).toBe('center')
        expect(current.buttons).toHaveLength(5)
        for (const button of current.buttons) {
          expect(Math.abs(button.width - current.buttons[0].width)).toBeLessThan(1)
          expect(Math.abs(button.y - current.buttons[0].y)).toBeLessThan(0.5)
        }
        expect(current.overflow).toBe(false)
        expect(current.left).toBeGreaterThanOrEqual(0)
        expect(current.right).toBeLessThanOrEqual(width)
      }

      await switcher.getByTestId('tod-auto').click()
      await page.clock.setSystemTime(new Date('2026-12-31T22:00:00-07:00'))
      await page.clock.runFor(61000)
      const automatic = await measure()
      expect(automatic.row).toEqual(baseline.row)
      expect(automatic.height).toBe(baseline.height)
    }
  })
}

const fs = await import('node:fs')
const kitchen = JSON.parse(fs.readFileSync(new URL('../../data/stages/kitchen/manifest.json', import.meta.url), 'utf8'))
const extraKitchen = ['window', 'kitchen-cabinet', 'fridge', 'potted-tree', 'doorway', 'wooden-door']
const kitchenCatalog = JSON.parse(fs.readFileSync(new URL('../../data/stages/manifest.json', import.meta.url), 'utf8')).furniture.filter((f) => f.rooms.includes('kitchen'))

const defaultKitchen = kitchenCatalog.filter((f) => !extraKitchen.includes(f.id))

async function snapshot(live, expected = defaultKitchen) {
  await expect(live.locator('.room-furniture')).toHaveCount(expected.length)
  await live.locator('.room-furniture').evaluateAll((els) => Promise.all(els.map((el) => el.decode().catch(() => {}))))
  return live.locator('.avatar-stage').evaluate((stage) => {
    const base = stage.querySelector('.room-furniture-layer').getBoundingClientRect()
    const rel = (el) => {
      const b = el.getBoundingClientRect()
      return {
        left: (b.left - base.left) / base.width * 100,
        top: (b.top - base.top) / base.height * 100,
        right: (b.right - base.left) / base.width * 100,
        bottom: (b.bottom - base.top) / base.height * 100,
      }
    }
    return {
      pieces: [...stage.querySelectorAll('.room-furniture')].map((el) => ({
        id: el.getAttribute('data-testid').replace('room-furniture-', ''),
        z: Number(getComputedStyle(el).zIndex),
        ...rel(el),
      })),
      controls: [...stage.querySelectorAll('.stage-zoom-btn')].map(rel),
    }
  })
}

function intersects(a, b) {
  const tolerance = 0.15
  return Math.min(a.right, b.right) - Math.max(a.left, b.left) > tolerance &&
    Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > tolerance
}

function assertKitchen(data, label, expected = defaultKitchen) {
  expect(data.pieces.map((p) => p.id).sort(), label).toEqual(expected.map((f) => f.id).sort())
  expect(data.controls.length, label).toBeGreaterThanOrEqual(2)
  for (let i = 0; i < data.pieces.length; i += 1) {
    const a = data.pieces[i]
    expect(a.left, label + ' ' + a.id).toBeGreaterThanOrEqual(-0.2)
    expect(a.top, label + ' ' + a.id).toBeGreaterThanOrEqual(-0.2)
    expect(a.right, label + ' ' + a.id).toBeLessThanOrEqual(100.2)
    // The small bottom-left fridge is intentionally cropped by the room's bottom edge.
    expect(a.bottom, label + ' ' + a.id).toBeLessThanOrEqual(a.id === 'fridge-white' ? 103 : 100.2)
    for (const control of data.controls) {
      expect(intersects(a, control), label + ': ' + a.id + ' is under a zoom control').toBe(false)
    }
    for (let j = i + 1; j < data.pieces.length; j += 1) {
      const b = data.pieces[j]
      // Only the flat walking rug may sit beneath objects on a higher layer.
      const rug = [a, b].find((p) => p.id === 'rug-kitchen' && p.z < 0)
      const other = rug === a ? b : a
      if (rug && other.z > rug.z) continue
      expect(intersects(a, b), label + ': ' + a.id + ' overlaps ' + b.id).toBe(false)
    }
  }
  const rug = data.pieces.find((p) => p.id === 'rug-kitchen')
  // The rug is on the right-center floor, as in the reference layout.
  const rugCenter = (rug.left + rug.right) / 2
  expect(rugCenter).toBeGreaterThan(60)
  expect(rugCenter).toBeLessThan(80)
  // The central walking area remains clear, including the rug itself.
  for (const p of data.pieces) {
    if (p.id !== 'rug-kitchen') expect(intersects(p, rug), label + ': ' + p.id + ' covers the rug').toBe(false)
  }
}

for (const width of [360, 390, 1280]) {
  test('kitchen furniture does not overlap on mobile or desktop at ' + width + 'px', async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    const kitchenRoom = { item_id: 'room-kitchen', id: 'room-kitchen', name: 'Bakery Kitchen', category: 'rooms', slot: 'room' }
    const furniture = kitchenCatalog.map((f) => ({ item_id: f.id, id: f.id, name: f.label, category: 'furniture', slot: 'furniture:' + f.id }))
    const calls = await mockBakery(page, { placed: [kitchenRoom, ...furniture] })
    calls.bot.owned_items = [kitchenRoom, ...furniture]
    calls.bot.unplaced_items = []

    await page.goto(srv.origin + '/?fresh=1')
    const home = page.locator('#shop').getByTestId('shared-live-avatar')
    await home.getByTestId('live-bot-switch').click()
    await home.locator('[data-testid="live-bot-switch-option"][data-value=""]').click()
    await expect(home).toHaveAttribute('data-stage', 'kitchen')

    const showcase = await snapshot(home)
    expect(showcase.pieces).toHaveLength(17)
    expect(showcase.pieces.some((p) => extraKitchen.includes(p.id))).toBe(false)
    assertKitchen(showcase, 'showcase')
    await home.getByTestId('stage-fullscreen').click()
    await expect(home.locator('.avatar-stage')).toHaveClass(/stage-fullscreen/)
    assertKitchen(await snapshot(home), 'showcase full screen')
    await home.getByTestId('stage-fullscreen-exit').click()

    await home.getByTestId('live-bot-switch').click()
    await home.locator('[data-testid="live-bot-switch-option"][data-value="' + BOT + '"]').click()
    await expect(home).toHaveAttribute('data-bot-id', BOT)
    const owned = await snapshot(home, kitchenCatalog)
    assertKitchen(owned, 'owned', kitchenCatalog)

    await page.goto('about:blank')
    await page.goto(srv.origin + '/app/#/?tab=avatar&bot=' + BOT)
    const app = page.locator('#bakery-panel-avatar').getByTestId('shared-live-avatar')
    await expect(app).toHaveAttribute('data-stage', 'kitchen')
    const appOwned = await snapshot(app, kitchenCatalog)
    assertKitchen(appOwned, 'app owned', kitchenCatalog)

    for (const actual of [owned, appOwned]) {
      for (const expected of showcase.pieces) {
        const found = actual.pieces.find((p) => p.id === expected.id)
        for (const key of ['left', 'top', 'right', 'bottom']) {
          expect(Math.abs(found[key] - expected[key]), expected.id + ' ' + key).toBeLessThan(0.6)
        }
      }
    }
    for (const p of showcase.pieces) {
      const slot = kitchen.objects.find((o) => o.id === p.id)
      expect(slot, p.id).toBeTruthy()
      expect(Math.abs((p.left + p.right) / 2 - (slot.left + slot.width / 2)), p.id).toBeLessThan(0.6)
      expect(Math.abs(p.top - slot.top), p.id).toBeLessThan(0.6)
    }
  })
}

const allStages = JSON.parse(fs.readFileSync(new URL('../../data/stages/manifest.json', import.meta.url), 'utf8'))
const roomItemIds = { living_room: 'room-living', kitchen: 'room-kitchen', bedroom: 'room-bedroom' }
const typicalCombos = {
  living_room: ['fireplace', 'stove-pipe', 'painting-landscape', 'console-table', 'couch-side', 'sofa', 'coffee-table', 'rug-lounge-large', 'houseplant', 'floor-lamp'],
  kitchen: ['stairs-left', 'refrigerator', 'sink-cabinet', 'stove-oven', 'counter-drawers', 'window-double-left', 'dining-table-kitchen', 'chair-left', 'chair-right', 'rug-kitchen', 'plant-grey-pot'],
  bedroom: ['wardrobe', 'bed', 'nightstand-left', 'lamp-left', 'rug-center', 'string-lights'],
  none: ['window-double', 'sofa', 'coffee-table', 'rug-lounge-large', 'pizza-oven', 'plant-corner-bl', 'floor-lamp', 'bookshelf'],
}
const rugUnderlays = {
  'rug-dining': ['dining-table', 'chair-top', 'chair-bottom', 'chairs-left', 'chairs-right'],
  'rug-lounge-large': ['coffee-table', 'sofa', 'couch-front', 'couch-side'],
}

function assertRoomLayout(data, label, expected) {
  expect(data.pieces.map((p) => p.id).sort(), label).toEqual(expected.map((f) => f.id).sort())
  expect(data.controls.length, label).toBeGreaterThanOrEqual(2)
  for (let i = 0; i < data.pieces.length; i += 1) {
    const a = data.pieces[i]
    expect(a.left, label + ' ' + a.id).toBeGreaterThanOrEqual(-0.2)
    expect(a.top, label + ' ' + a.id).toBeGreaterThanOrEqual(-0.2)
    expect(a.right, label + ' ' + a.id).toBeLessThanOrEqual(100.2)
    expect(a.bottom, label + ' ' + a.id).toBeLessThanOrEqual(a.id === 'fridge-white' ? 103 : 100.2)
    for (const control of data.controls) {
      expect(intersects(a, control), label + ': ' + a.id + ' is under a zoom control').toBe(false)
    }
    for (let j = i + 1; j < data.pieces.length; j += 1) {
      const b = data.pieces[j]
      // Flat rugs may lie beneath the furniture that belongs to their group.
      const underlay = (a.z < b.z && rugUnderlays[a.id]?.includes(b.id)) ||
        (b.z < a.z && rugUnderlays[b.id]?.includes(a.id))
      if (underlay) continue
      expect.soft(intersects(a, b), label + ': ' + a.id + ' overlaps ' + b.id).toBe(false)
    }
  }
}

for (const width of [360, 1280]) {
  for (const stage of allStages.stages.filter((s) => s.id !== 'bathroom')) {
    test('Room layouts do not overlap in ' + stage.id + ' at ' + width + 'px', async ({ browser }) => {
      test.setTimeout(60000)
      const context = await browser.newContext({
        viewport: { width, height: 900 },
        ...(width < 600 ? { isMobile: true, hasTouch: true } : {}),
      })
      try {
        const page = await context.newPage()
        const source = stage.id === 'none' ? 'living_room' : stage.id
        const full = allStages.furniture.filter((f) => f.rooms.includes(source))
        const combo = full.filter((f) => typicalCombos[stage.id].includes(f.id))
        expect(combo.length).toBe(typicalCombos[stage.id].length)
        const calls = await mockBakery(page, { placed: [] })

        for (const [name, expected] of [['full set', full], ['typical combo', combo]]) {
          const furniture = full.map((f) => ({ item_id: f.id, id: f.id, name: f.label, category: 'furniture', slot: 'furniture:' + f.id }))
          const room = stage.id === 'none' ? [] : [{
            item_id: roomItemIds[stage.id], id: roomItemIds[stage.id], name: stage.label, category: 'rooms', slot: 'room',
          }]
          const placedIds = new Set(expected.map((f) => f.id))
          calls.bot.owned_items = [...room, ...furniture]
          calls.bot.placed_items = [...room, ...furniture.filter((f) => placedIds.has(f.id))]
          calls.bot.unplaced_items = furniture.filter((f) => !placedIds.has(f.id))

          await page.goto('about:blank')
          await page.goto(srv.origin + '/app/#/?tab=avatar&bot=' + BOT)
          const live = page.locator('#bakery-panel-avatar').getByTestId('shared-live-avatar')
          await expect(live).toHaveAttribute('data-stage', stage.id)
          const label = stage.id + ' ' + name + ' ' + width + 'px'
          assertRoomLayout(await snapshot(live, expected), label, expected)
          await live.getByTestId('stage-fullscreen').click()
          await expect(live.locator('.avatar-stage')).toHaveClass(/stage-fullscreen/)
          assertRoomLayout(await snapshot(live, expected), label + ' full screen', expected)
        }
      } finally {
        await context.close()
      }
    })
  }
}
