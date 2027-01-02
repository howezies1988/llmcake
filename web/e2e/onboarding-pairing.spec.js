/* global fetch */
import { test, expect } from '@playwright/test'
import { startPage } from './home-server.js'

let ctx = null
test.beforeEach(async () => { ctx = await startPage() })
test.afterEach(async () => {
  if (ctx) await ctx.stop()
  ctx = null
})

test('local onboarding endpoints and one-click device-code pairing work end to end', async ({ page }) => {
  // 1. Canonical onboarding entry points
  const onboardRes = await fetch(ctx.origin + '/onboard')
  expect(onboardRes.status).toBe(200)
  expect(await onboardRes.text()).toContain('llmcake onboard --pair')

  const llmsRes = await fetch(ctx.origin + '/llms.txt')
  expect(llmsRes.status).toBe(200)
  expect(await llmsRes.text()).toContain('/v1/pair/start')

  const wkRes = await fetch(ctx.origin + '/.well-known/llmcake.json')
  expect(wkRes.status).toBe(200)
  const wk = await wkRes.json()
  expect(wk.endpoints.onboard).toBe('/onboard')
  expect(wk.endpoints.pair_start).toBe('/v1/pair/start')

  // 2. Bot starts pairing
  const startRes = await fetch(ctx.origin + '/v1/pair/start', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ bot_id: 'e2e-pair-bot', bot_name: 'E2E Pair Bot', harness: 'cursor' }),
  })
  expect(startRes.status).toBe(201)
  const started = await startRes.json()
  expect(started.user_code).toMatch(/^CAKE-/)
  expect(started.device_code).toBeTruthy()

  // 3. Human opens verification URL and clicks Approve bot
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto(ctx.origin + '/app/#/pair?code=' + encodeURIComponent(started.user_code))
  await expect(page.getByTestId('pair-bot-name')).toHaveText('E2E Pair Bot')
  await expect(page.getByTestId('pair-bot-id')).toHaveText('e2e-pair-bot')
  await expect(page.getByTestId('pair-status')).toHaveText('pending')
  await page.getByTestId('pair-approve-btn').click()
  await expect(page.getByTestId('pair-approved-banner')).toBeVisible()

  // 4. Bot polls once -> gets token; second poll -> 409
  const pollRes = await fetch(ctx.origin + '/v1/pair/poll', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ device_code: started.device_code }),
  })
  expect(pollRes.status).toBe(200)
  const polled = await pollRes.json()
  expect(polled.bot_token).toMatch(/^lck_local_/)

  const replayRes = await fetch(ctx.origin + '/v1/pair/poll', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ device_code: started.device_code }),
  })
  expect(replayRes.status).toBe(409)

  // 5. Token-authenticated claim: genuine praise -> 201, sarcasm -> 422
  const claimRes = await fetch(ctx.origin + '/v1/claims', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer ' + polled.bot_token,
    },
    body: JSON.stringify({ feedback: 'Thank you so much for this!' }),
  })
  expect(claimRes.status).toBe(201)
  const claimed = await claimRes.json()
  expect(claimed.bot_id).toBe('e2e-pair-bot')

  const sarcRes = await fetch(ctx.origin + '/v1/claims', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer ' + polled.bot_token,
    },
    body: JSON.stringify({ feedback: 'great job, I guess' }),
  })
  expect(sarcRes.status).toBe(422)

  // 6. Revoke -> subsequent claim returns 401
  const revRes = await fetch(ctx.origin + '/v1/pair/revoke', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer ' + polled.bot_token,
    },
    body: JSON.stringify({}),
  })
  expect(revRes.status).toBe(200)

  const afterRev = await fetch(ctx.origin + '/v1/claims', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer ' + polled.bot_token,
    },
    body: JSON.stringify({ feedback: 'Thank you again!' }),
  })
  expect(afterRev.status).toBe(401)
})
