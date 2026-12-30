import { test, expect } from '@playwright/test'
import { startPage } from './home-server.js'

let ctx = null

test.beforeEach(async () => {
  ctx = await startPage()
})

test.afterEach(async () => {
  if (ctx) await ctx.stop()
  ctx = null
})

function collectErrors(page) {
  const errors = []
  page.on('pageerror', (err) => errors.push('pageerror: ' + err.message))
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push('console.error: ' + msg.text())
  })
  return errors
}

async function openAndCheckMenu(page, testId) {
  const trigger = page.getByTestId(testId)
  await trigger.scrollIntoViewIfNeeded()
  await trigger.click()
  const menu = page.getByTestId(testId + '-listbox')
  await expect(menu).toBeVisible()
  await expect(trigger).toHaveAttribute('aria-expanded', 'true')
  await expect(menu).toHaveAttribute('role', 'listbox')
  const box = await menu.boundingBox()
  const viewport = page.viewportSize()
  expect(box).not.toBeNull()
  expect(box.x).toBeGreaterThanOrEqual(0)
  expect(box.y).toBeGreaterThanOrEqual(0)
  expect(box.x + box.width).toBeLessThanOrEqual(viewport.width + 1)
  expect(box.y + box.height).toBeLessThanOrEqual(viewport.height + 1)
  // Not clipped: the menu is portalled to <body> and its centre hits the menu itself.
  const hit = await menu.evaluate((el) => {
    const r = el.getBoundingClientRect()
    const top = globalThis.document.elementFromPoint(r.left + r.width / 2, r.top + Math.min(r.height / 2, 20))
    return { parent: el.parentElement === globalThis.document.body, inside: Boolean(top && el.contains(top)) }
  })
  expect(hit).toEqual({ parent: true, inside: true })
  const styles = await menu.evaluate((el) => {
    const cs = globalThis.getComputedStyle(el)
    return { bg: cs.backgroundColor, border: cs.borderTopWidth, radius: cs.borderTopLeftRadius, shadow: cs.boxShadow }
  })
  expect(parseFloat(styles.border)).toBeGreaterThanOrEqual(2)
  expect(parseFloat(styles.radius)).toBeGreaterThan(6)
  expect(styles.shadow).not.toBe('none')
  return { trigger, menu, styles }
}

for (const scheme of ['light', 'dark']) {
  test('themed dropdowns open, pick by click and keyboard, and match the ' + scheme + ' theme', async ({ page }) => {
    const errors = collectErrors(page)
    await page.emulateMedia({ colorScheme: scheme })
    // The Cakes Given controls (case-sort) render only once the ledger has claims.
    const seeded = await page.request.post(ctx.origin + '/v1/claims', {
      headers: { 'Content-Type': 'application/json' },
      data: { feedback: 'thank you' },
    })
    expect(seeded.ok()).toBeTruthy()
    await page.goto(ctx.origin + '/app/')
    await expect(page.locator('select')).toHaveCount(0)

    const sort = page.getByTestId('case-sort')
    await expect(sort).toHaveAttribute('role', 'combobox')
    const { menu, styles } = await openAndCheckMenu(page, 'case-sort')
    const options = page.getByTestId('case-sort-option')
    await expect(options).toHaveCount(5)
    await expect(options.first()).toHaveAttribute('aria-selected', 'true')
    // Click selection.
    await options.filter({ hasText: 'Biggest portion' }).click()
    await expect(menu).toHaveCount(0)
    await expect(sort).toContainText('Biggest portion')
    await expect(sort).toHaveAttribute('aria-expanded', 'false')

    // Keyboard: open with ArrowDown, move, Home/End, Enter, Escape.
    await sort.focus()
    await page.keyboard.press('ArrowDown')
    await expect(page.getByTestId('case-sort-listbox')).toBeVisible()
    await page.keyboard.press('Home')
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    await expect(page.getByTestId('case-sort-listbox')).toHaveCount(0)
    await expect(sort).toContainText('Oldest first')
    await expect(sort).toBeFocused()
    await page.keyboard.press('End')
    await expect(page.getByTestId('case-sort-listbox')).toBeVisible()
    await page.keyboard.press('Enter')
    await expect(sort).toContainText('Origin (A–Z)')
    await page.keyboard.press(' ')
    await expect(page.getByTestId('case-sort-listbox')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('case-sort-listbox')).toHaveCount(0)
    await expect(sort).toContainText('Origin (A–Z)')
    // Typeahead while closed selects directly.
    await sort.focus()
    await page.keyboard.press('n')
    await expect(sort).toContainText('Newest first')
    // Outside click dismisses.
    await sort.click()
    await expect(page.getByTestId('case-sort-listbox')).toBeVisible()
    await page.mouse.click(2, 2)
    await expect(page.getByTestId('case-sort-listbox')).toHaveCount(0)

    // Other dropdowns on the bench.
    for (const id of ['dex-sort', 'dex-origin', 'catalog-sort', 'avatar-character', 'avatar-stage-pick']) {
      if ((await page.getByTestId(id).count()) === 0) continue
      const opened = await openAndCheckMenu(page, id)
      expect(opened.styles.bg).toBe(styles.bg)
      await page.keyboard.press('Escape')
      await expect(page.getByTestId(id + '-listbox')).toHaveCount(0)
    }

    // Bakery menus stay on the arcade panel color in both OS schemes.
    expect(styles.bg).toBe('rgb(22, 16, 34)')

    // Live stage dropdowns, including the controls drawer.
    await page.goto(ctx.origin + '/app/avatar')
    await expect(page.getByTestId('live-avatar-stage')).toBeVisible()
    await expect(page.locator('select')).toHaveCount(0)
    for (const id of ['live-bot-select', 'live-avatar-stage-pick']) {
      if ((await page.getByTestId(id).count()) === 0) continue
      await openAndCheckMenu(page, id)
      await page.keyboard.press('Escape')
    }
    await page.locator('.live-avatar-drawer summary').click()
    const character = await openAndCheckMenu(page, 'live-avatar-character')
    expect(character.styles.bg).toBe(styles.bg)
    const before = await character.trigger.getAttribute('data-value')
    const target = before === 'jimmy' ? 'zombie' : 'jimmy'
    await page.getByTestId('live-avatar-character-option').locator('[data-value="' + target + '"]').count()
    await page.locator('[data-testid="live-avatar-character-option"][data-value="' + target + '"]').click()
    await expect(character.trigger).toHaveAttribute('data-value', target)

    // Landing page (React) dropdowns.
    await page.goto(ctx.origin + '/')
    await expect(page.getByTestId('agent-avatar')).toBeVisible()
    await expect(page.locator('select')).toHaveCount(0)
    const siteTriggers = page.locator('[role="combobox"]')
    const count = await siteTriggers.count()
    expect(count).toBeGreaterThan(0)
    for (let i = 0; i < count; i += 1) {
      const trigger = siteTriggers.nth(i)
      await trigger.scrollIntoViewIfNeeded()
      await trigger.click()
      const listbox = page.locator('[role="listbox"]').last()
      await expect(listbox).toBeVisible()
      const box = await listbox.boundingBox()
      const viewport = page.viewportSize()
      expect(box.y).toBeGreaterThanOrEqual(0)
      expect(box.y + box.height).toBeLessThanOrEqual(viewport.height + 1)
      await page.keyboard.press('Escape')
      await expect(trigger).toHaveAttribute('aria-expanded', 'false')
    }
    expect(errors).toEqual([])
  })
}
