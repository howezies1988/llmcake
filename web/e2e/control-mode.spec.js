import { test, expect } from '@playwright/test'
import { writeFile } from 'node:fs/promises'
import path from 'node:path'
import { claimThankYou, startPage } from './home-server.js'

// Agent-Led is the default. Human Override unlocks Buy Now. The ledger shows decidedBy.

let ctx = null

test.beforeEach(async () => {
  ctx = await startPage()
})

test.afterEach(async () => {
  if (ctx) await ctx.stop()
  ctx = null
})

test('wardrobe defaults to Agent-Led and Human Override unlocks buying', async ({ page }) => {
  await page.goto(ctx.origin + '/app/#/?tab=bakery')
  const toggle = page.getByTestId('control-mode-toggle')
  await expect(toggle).toBeVisible()
  await expect(page.getByTestId('mode-agent-led')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByTestId('control-mode-copy')).toContainText('Your bot buys store items it can afford right away with no extra tap.')
  await expect(page.getByTestId('mode-ask-before-buying')).toBeVisible()
  await expect(page.getByTestId('prompt-agent-decide')).toBeVisible()

  const buy = page.locator('.wardrobe-primary-btn').filter({ hasText: 'Bot decides' }).first()
  await expect(buy).toBeVisible()
  await expect(buy).toBeDisabled()

  await page.getByTestId('mode-human-override').click()
  await expect(page.getByTestId('mode-human-override')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByTestId('control-mode-copy')).toContainText('You choose what to buy and what your bot wears.')
  await expect(page.locator('.wardrobe-primary-btn').filter({ hasText: 'Bot decides' })).toHaveCount(0)
  await expect(page.locator('.wardrobe-primary-btn').filter({ hasText: /Need \d+ more|Buy & Equip/ }).first()).toBeVisible()
})

test('purchase ledger shows decidedBy tags', async ({ page }) => {
  await claimThankYou(ctx.home)
  await writeFile(
    path.join(ctx.home, 'gear.json'),
    JSON.stringify({
      v: 2,
      bots: {
        default: {
          control_mode: 'human_override',
          buys: [
            { id: 'baseball-cap', price: 2, equipped: false, decided_by: 'human', purchase_id: 'p-human', ts: 1 },
            { id: 'round-glasses', price: 2, equipped: false, decided_by: 'agent', purchase_id: 'p-agent', ts: 2 },
          ],
        },
      },
    }) + '\n',
  )
  await page.goto(ctx.origin + '/app/#/?tab=bakery')
  const reveal = page.getByTestId('purchase-reveal')
  if (await reveal.count()) await page.getByTestId('purchase-reveal-ok').click()
  const ledger = page.getByTestId('purchase-ledger')
  await expect(ledger).toBeVisible()
  await expect(ledger).toContainText('You chose')
  await expect(ledger).toContainText('Bot chose')
  await expect(page.locator('[data-testid="purchase-ledger-row"][data-decided-by="human"]')).toHaveCount(1)
  await expect(page.locator('[data-testid="purchase-ledger-row"][data-decided-by="agent"]')).toHaveCount(1)
})
