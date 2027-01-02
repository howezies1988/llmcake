/* global Node */
import { test, expect } from '@playwright/test'
import { createHash } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { claimThankYou, startPage } from './home-server.js'

let ctx = null

test.beforeEach(async () => {
  ctx = await startPage()
})

test.afterEach(async () => {
  if (ctx) await ctx.stop()
  ctx = null
})

function claimId(installHex, seq, createdUnixMs, feedback) {
  const install = Buffer.from(installHex, 'hex')
  const feedbackBytes = Buffer.from(feedback)
  const pre = Buffer.alloc(42 + feedbackBytes.length)
  pre.write('LLMCAKE1', 0, 'ascii')
  install.copy(pre, 8)
  pre.writeBigUInt64BE(BigInt(seq), 24)
  pre.writeBigUInt64BE(BigInt(createdUnixMs), 32)
  pre.writeUInt16BE(feedbackBytes.length, 40)
  feedbackBytes.copy(pre, 42)
  return createHash('sha256').update(pre).digest('hex')
}

async function seedSlices(home, count) {
  await claimThankYou(home)
  const ledgerPath = path.join(home, 'ledger.jsonl')
  const lines = (await readFile(ledgerPath, 'utf8')).trim().split('\n')
  const first = JSON.parse(lines[0])
  const extra = []
  for (let seq = 2; seq <= count; seq += 1) {
    const created = first.created_unix_ms + seq * 60000
    const feedback = `Excellent work completing the arcade unlock fixture ${seq} cleanly, thank you!`
    extra.push(JSON.stringify({
      v: 1,
      id: claimId(first.install_id, seq, created, feedback),
      install_id: first.install_id,
      seq,
      created_unix_ms: created,
      feedback,
      cake_id: first.cake_id,
      cake_name: first.cake_name,
      size: first.size,
      catalog_sha256: first.catalog_sha256,
    }))
  }
  if (extra.length) await writeFile(ledgerPath, lines.concat(extra).join('\n') + '\n')
}

async function unlockCartridge(request, origin, id) {
  const res = await request.post(origin + '/v1/cartridges/' + id + '/unlock', {
    headers: { 'Content-Type': 'application/json' },
    data: {},
  })
  expect(res.status(), await res.text()).toBe(200)
}

async function equipRoom(request, home, origin, room) {
  await writeFile(
    path.join(home, 'gear.json'),
    JSON.stringify({ v: 1, buys: [{ id: room, price: 0, equipped: true }] }) + '\n',
  )
  const res = await request.patch(origin + '/v1/avatar', { data: { stage: room } })
  expect(res.status(), await res.text()).toBe(200)
}

async function openLive(page) {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(ctx.origin + '/app/avatar')
  const live = page.getByTestId('shared-live-avatar')
  await expect(live).toHaveAttribute('data-status', 'ready')
  await live.evaluate((el) => el.scrollIntoView({ block: 'start' }))
  return live
}

test('locked bakery shows no arcade machine in the live room', async ({ page }) => {
  await equipRoom(page.request, ctx.home, ctx.origin, 'kitchen')
  const live = await openLive(page)
  await expect(live.getByTestId('avatar-stage-plate')).toBeVisible()
  await expect(live.getByTestId('arcade-machine-1')).toHaveCount(0)
})

test('unlocking Sugar Crypt places one arcade machine on a free back-wall spot', async ({ page }) => {
  await seedSlices(ctx.home, 5)
  await unlockCartridge(page.request, ctx.origin, 'dungeon-crawler')
  await equipRoom(page.request, ctx.home, ctx.origin, 'kitchen')
  const live = await openLive(page)
  const machine = live.getByTestId('arcade-machine-1')
  await expect(machine).toBeVisible()
  await expect(machine).toHaveAttribute('data-spot', /kitchen-spot-/)
  await expect(live.getByTestId('arcade-machine-2')).toHaveCount(0)
  const overlap = await live.locator('.avatar-stage').evaluate((stage) => {
    const cab = stage.querySelector('[data-testid="arcade-machine-1"]')
    const furniture = [...stage.querySelectorAll('.room-furniture')]
    if (!cab) return 'missing'
    const a = cab.getBoundingClientRect()
    return furniture.some((el) => {
      const b = el.getBoundingClientRect()
      return !(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top)
    }) ? 'overlap' : 'clear'
  })
  expect(overlap).toBe('clear')
})

test('plain room walk never overlaps two unlocked arcade machines', async ({ page }) => {
  await seedSlices(ctx.home, 12)
  await unlockCartridge(page.request, ctx.origin, 'dungeon-crawler')
  await unlockCartridge(page.request, ctx.origin, 'hidden-mud')
  const live = await openLive(page)
  await expect(live.locator('.avatar-stage')).toHaveClass(/plain/)
  await expect(live.getByTestId('arcade-machine-1')).toBeVisible()
  await expect(live.getByTestId('arcade-machine-2')).toBeVisible()
  const stage = live.locator('.avatar-stage')
  let hits = 0
  for (let i = 0; i < 40; i += 1) {
    const overlap = await stage.evaluate((node) => {
      const avatar = node.querySelector('[data-testid="agent-avatar"]')
      const machines = [...node.querySelectorAll('[data-testid="arcade-machine-1"], [data-testid="arcade-machine-2"]')]
      if (!avatar || machines.length < 2) return true
      const a = avatar.getBoundingClientRect()
      return machines.some((machine) => {
        const b = machine.getBoundingClientRect()
        return !(a.right <= b.left || b.right <= a.left)
      })
    })
    if (overlap) hits += 1
    await page.waitForTimeout(250)
  }
  expect(hits).toBe(0)
})

test('plain room keeps the unlocked machine on the floor line behind the character', async ({ page }) => {
  await seedSlices(ctx.home, 5)
  await unlockCartridge(page.request, ctx.origin, 'dungeon-crawler')
  const live = await openLive(page)
  await expect(live.locator('.avatar-stage')).toHaveClass(/plain/)
  await expect(live.getByTestId('arcade-machine-1')).toBeVisible()
  const order = await live.locator('.avatar-stage').evaluate((stage) => {
    const machine = stage.querySelector('[data-testid="arcade-machine-1"]')
    const avatar = stage.querySelector('[data-testid="agent-avatar"]')
    if (!machine || !avatar) return false
    return Boolean(machine.compareDocumentPosition(avatar) & Node.DOCUMENT_POSITION_FOLLOWING)
  })
  expect(order).toBe(true)
})
