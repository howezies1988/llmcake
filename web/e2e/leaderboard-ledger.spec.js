import { test, expect } from '@playwright/test'
import { openBakeryTab } from './nav.js'
import { writeFile } from 'node:fs/promises'
import path from 'node:path'
import { claimThankYou, startPage } from './home-server.js'

// The arcade's Multi-Bot Bakery Leaderboard shows slices earned and slices spent.

let ctx = null

test.beforeEach(async () => {
  ctx = await startPage()
})

test.afterEach(async () => {
  if (ctx) await ctx.stop()
  ctx = null
})

async function openBotRow(page) {
  await page.goto(ctx.origin + '/app/')
  await openBakeryTab(page, 'arcade')
  const row = page.getByTestId('arcade-bot-row-default')
  await expect(row).toBeVisible()
  return row
}

test('multi-bot leaderboard shows slices earned and spent', async ({ page }) => {
  await claimThankYou(ctx.home)

  let row = await openBotRow(page)
  await expect(row.getByTestId('bot-slices-earned')).toHaveText('🍰 1 slice earned')
  await expect(row.getByTestId('bot-slices-spent')).toHaveText('🛒 0 spent')

  // A recorded wardrobe purchase counts as spent without changing slices earned.
  // (Claim cooldowns make earning enough to buy through the API too slow here.)
  await writeFile(
    path.join(ctx.home, 'gear.json'),
    JSON.stringify({ v: 1, buys: [{ id: 'baseball-cap', price: 2, equipped: false }] }) + '\n',
  )
  row = await openBotRow(page)
  await expect(row.getByTestId('bot-slices-earned')).toHaveText('🍰 1 slice earned')
  await expect(row.getByTestId('bot-slices-spent')).toHaveText('🛒 2 spent')
})
