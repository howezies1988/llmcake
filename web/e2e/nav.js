export async function openBakeryTab(page, tab) {
  const toggle = page.getByTestId('bakery-menu-toggle')
  await toggle.waitFor({ state: 'visible' })
  if (await toggle.getAttribute('aria-expanded') !== 'true') await toggle.click()
  await page.getByTestId('bakery-tab-' + tab).click()
}
