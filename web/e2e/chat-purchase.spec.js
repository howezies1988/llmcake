import { test, expect } from '@playwright/test'
import { startStaticSite, mockBakery, encode, BOT } from './ui-static-server.js'

let srv
test.beforeAll(async () => {
  test.setTimeout(120000)
  srv = await startStaticSite()
})
test.afterAll(async () => {
  if (srv) await srv.stop()
})

// The mock catalog only lists owned items, so add the unowned Nap Mask (2 slices).
async function addNapMask(page) {
  await page.route((url) => url.pathname === '/api/catalog', async (route) => {
    await route.fulfill({
      status: 200,
      headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,OPTIONS' },
      contentType: 'application/json',
      body: JSON.stringify({ ok: true, items: [{ item_id: 'nap-mask', name: 'Nap Mask', category: 'outfits_hats', slot: 'eyewear', price: 2, min_rank: 1 }], metadata: {} }),
    })
  })
}

// Record a successful mock purchase in the bot so the follow-up read shows the item.
async function recordBuys(page, bot) {
  await page.route((url) => url.pathname === '/api/buy', async (route) => {
    const body = route.request().postDataJSON()
    if (body.item_id === 'nap-mask' && !bot.owned_items.some((i) => i.item_id === 'nap-mask')) {
      const nap = { item_id: 'nap-mask', id: 'nap-mask', name: 'Nap Mask', category: 'outfits_hats', slot: 'eyewear', price: 2, acquired_at: 9 }
      bot.owned_items.push(nap)
      bot.unplaced_items.push(nap)
      bot.balance -= 2
    }
    await route.fallback()
  })
}

async function ownBot(page, id = BOT) {
  await page.addInitScript((botId) => {
    globalThis.localStorage.setItem('llmcake.registryState.v1', JSON.stringify({
      v: 1, published: {}, owner_keys: { [botId]: 'test-owner-key-0123456789' },
    }))
  }, id)
}

const buyWrites = (writes) => writes.filter((p) => p === '/api/buy')

test('chat purchase link shows the request and buys nothing until the owner confirms', async ({ page }) => {
  const { writes, bot } = await mockBakery(page, { placed: [] })
  await recordBuys(page, bot)
  await addNapMask(page)
  await ownBot(page)
  await page.goto(srv.origin + '/app/#/buy?bot=' + BOT + '&item=nap-mask')
  await expect(page.getByTestId('purchase-confirm')).toHaveAttribute('data-state', 'ready')
  await expect(page.getByTestId('purchase-request-cost')).toHaveText('2 slices')
  await expect(page.getByTestId('purchase-request-balance')).toHaveText('5 slices')
  await expect(page.getByTestId('purchase-request-expected')).toHaveText('3 slices')
  await page.reload()
  await expect(page.getByTestId('purchase-confirm')).toHaveAttribute('data-state', 'ready')
  expect(buyWrites(writes)).toHaveLength(0)

  await page.getByTestId('purchase-request-confirm').click()
  await expect(page.getByTestId('purchase-confirm')).toHaveAttribute('data-state', 'purchased')
  expect(buyWrites(writes)).toHaveLength(1)
})

test('chat purchase link in a browser without the owner key cannot buy', async ({ page }) => {
  const { writes, bot } = await mockBakery(page, { placed: [] })
  await recordBuys(page, bot)
  await addNapMask(page)
  await page.goto(srv.origin + '/app/#/buy?bot=' + BOT + '&item=nap-mask')
  await expect(page.getByTestId('purchase-confirm')).toHaveAttribute('data-state', 'ready')
  await expect(page.getByTestId('purchase-request-not-owner')).toBeVisible()
  await expect(page.getByTestId('purchase-request-confirm')).toBeDisabled()
  expect(buyWrites(writes)).toHaveLength(0)
})

test('older bot action buy links wait for confirmation too', async ({ page }) => {
  const { writes, bot } = await mockBakery(page, { placed: [] })
  await recordBuys(page, bot)
  await addNapMask(page)
  await ownBot(page)
  const d = encode({ bot_id: BOT, action: 'buy', item_id: 'nap-mask', action_id: 'chat-act-buy-1', ts: Date.now() })
  await page.goto(srv.origin + '/app/#/act?d=' + d)
  await expect(page.getByTestId('purchase-confirm')).toHaveAttribute('data-state', 'ready')
  expect(buyWrites(writes)).toHaveLength(0)
  await page.getByTestId('purchase-request-confirm').click()
  await expect(page.getByTestId('purchase-confirm')).toHaveAttribute('data-state', 'purchased')
  expect(buyWrites(writes)).toHaveLength(1)
})

test('chat purchase link with a bad item id is refused without writes', async ({ page }) => {
  const { writes, bot } = await mockBakery(page, { placed: [] })
  await recordBuys(page, bot)
  await addNapMask(page)
  await page.goto(srv.origin + '/app/#/buy?bot=' + BOT + '&item=%3Cscript%3E')
  await expect(page.getByTestId('purchase-confirm')).toHaveAttribute('data-state', 'invalid')
  expect(writes).toHaveLength(0)
})
