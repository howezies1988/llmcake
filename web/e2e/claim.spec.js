import { test, expect } from '@playwright/test'
import { URL } from 'node:url'
import { claimThankYou, startPage } from './home-server.js'

const REFUSAL = 'That does not read as thanks, celebration, or congratulations.'
const NOT_POSITIVE = 'The cupboard stays shut.'

let ctx = null

function isClaimsGet(response) {
  const url = new URL(response.url())
  return url.pathname === '/v1/claims' && response.request().method() === 'GET' && response.ok()
}

test.beforeEach(async () => {
  ctx = await startPage()
})

test.afterEach(async () => {
  if (ctx) await ctx.stop()
  ctx = null
})

test('CLI thank you shows that cake card and the cake name in the log', async ({ page }) => {
  const { cakeId, cakeName } = await claimThankYou(ctx.home)
  await page.goto(`${ctx.origin}/app/?cake=${encodeURIComponent(cakeId)}`)
  await expect(
    page.getByTestId('cake-card').and(page.locator(`[data-cake-id="${cakeId}"]`)),
  ).toBeVisible()
  await expect(
    page.locator('#bakery-panel-bakery').getByTestId('cake-card').and(page.locator('[data-cake-id="' + cakeId + '"]')),
  ).toBeVisible()
  await page.goto(ctx.origin + '/app/#/?tab=stats')
  await expect(page.getByTestId('claim-log')).toContainText(cakeName)
})

test('a non-positive sentence is refused and the log gains no row', async ({ page }) => {
  const claims = page.waitForResponse(isClaimsGet)
  await page.goto(`${ctx.origin}/app/#/?tab=stats`)
  await claims
  const log = page.getByTestId('claim-log')
  await expect(log).toBeVisible()
  const before = await log.innerText()

  const posted = page.waitForResponse((response) => {
    const url = new URL(response.url())
    return url.pathname === '/v1/claims' && response.request().method() === 'POST'
  })
  await page.getByTestId('claim-input').fill(NOT_POSITIVE)
  await expect(page.getByTestId('claim-submit')).toBeEnabled()
  await page.getByTestId('claim-submit').click()
  const response = await posted
  expect(response.status()).toBe(422)
  const payload = await response.json()
  expect(payload.error).toBe('no-cake')
  expect(payload.reason).toBe('no-positive-phrase')

  await expect(page.getByTestId('claim-result')).toContainText(REFUSAL)
  expect(await log.innerText()).toBe(before)
  expect(before.includes(NOT_POSITIVE)).toBe(false)
  expect((await log.innerText()).includes(NOT_POSITIVE)).toBe(false)
})

test('an empty field keeps Give cake disabled', async ({ page }) => {
  await page.goto(`${ctx.origin}/app/#/?tab=stats`)
  const submit = page.getByTestId('claim-submit')
  await expect(submit).toBeVisible()
  await expect(submit).toHaveText('Give cake')
  await expect(submit).toBeDisabled()
  await page.getByTestId('claim-input').fill(' \t ')
  await expect(submit).toBeDisabled()
  await page.getByTestId('claim-input').fill('thank you')
  await expect(submit).toBeEnabled()
})

test('an unrecognized base says the filter is not recognized', async ({ page }) => {
  await page.goto(`${ctx.origin}/app/?base=not-a-base`)
  await expect(page.locator('body')).toContainText(/filter is not recognized/i)
  await expect(page.getByTestId('search')).toBeVisible()
  await expect(page.getByTestId('cake-card')).toHaveCount(0)
})
