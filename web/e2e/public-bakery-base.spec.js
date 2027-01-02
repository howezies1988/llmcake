/* global document, fetch */
import { test, expect } from '@playwright/test'
import http from 'node:http'
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, mkdtempSync, rmSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { API, mockBakery } from './ui-static-server.js'

const webDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const root = path.resolve(webDir, '..')
const catalogData = JSON.parse(readFileSync(path.join(root, 'data/cakes.json'), 'utf8')).cakes
const types = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.png': 'image/png', '.gif': 'image/gif',
  '.webp': 'image/webp', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.webmanifest': 'application/manifest+json',
}

test.use({ serviceWorkers: 'block' })
test.describe.configure({ mode: 'serial' })

let temp = ''
let server = null
let origin = ''

test.beforeAll(async () => {
  test.setTimeout(120000)
  temp = mkdtempSync(path.join(os.tmpdir(), 'llmcake-pages-'))
  if (!existsSync(path.join(webDir, 'public/wasm/llmcake.wasm')) || !existsSync(path.join(webDir, 'public/wasm/wasm_exec.js'))) {
    execFileSync('sh', ['scripts/build-wasm.sh'], { cwd: root, stdio: 'pipe' })
  }
  const dist = path.join(temp, 'app')
  const env = { ...process.env, PAGES_BASE: '/llmcake/', VITE_STATIC_MODE: '1', VITE_CAKE_API_BASE: API, VITE_REGISTRY_URL: API }
  execFileSync(process.execPath, [path.join(webDir, 'node_modules/vite/bin/vite.js'), 'build', '--bypass-lock', '--outDir', dist, '--emptyOutDir'], {
    cwd: webDir, env, stdio: 'pipe',
  })
  execFileSync(process.execPath, [path.join(root, 'scripts/generate-static-catalog.mjs')], {
    cwd: root, env: { ...env, STATIC_ASSETS_OUT: path.join(dist, 'static-assets') }, stdio: 'pipe',
  })
  server = http.createServer(async (req, res) => {
    try {
      let pathname = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname)
      if (!pathname.startsWith('/llmcake/')) throw new Error('outside base')
      pathname = pathname.slice('/llmcake/'.length)
      if (pathname.endsWith('/')) pathname += 'index.html'
      const file = path.resolve(temp, pathname)
      if (!file.startsWith(temp + path.sep)) throw new Error('outside root')
      const body = await readFile(file)
      res.writeHead(200, { 'content-type': types[path.extname(file)] || 'application/octet-stream' })
      res.end(body)
    } catch {
      res.writeHead(404)
      res.end('not found')
    }
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  origin = 'http://127.0.0.1:' + server.address().port
})

test.afterAll(async () => {
  if (server) {
    server.closeAllConnections()
    await new Promise((resolve) => server.close(resolve))
  }
  if (temp) rmSync(temp, { recursive: true, force: true })
})

test('public Bakery renders Cake-Dex and catalog under the GitHub Pages base path', async ({ page }) => {
  test.setTimeout(60000)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.route(/^https?:/, async (route) => {
    const url = new URL(route.request().url())
    if (url.origin === origin) return route.fallback()
    return route.abort()
  })
  await mockBakery(page)
  const bad = []
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('request', (req) => {
    const url = new URL(req.url())
    if (url.origin === origin && !url.pathname.startsWith('/llmcake/')) bad.push(url.pathname)
    if (url.pathname.startsWith('/v1/')) bad.push(req.url())
  })
  page.on('response', (res) => {
    if (res.url().startsWith(origin) && res.status() >= 400) bad.push(res.status() + ' ' + res.url())
  })

  await page.goto(origin + '/llmcake/app/#/?tab=bakery')
  const panel = page.locator('#bakery-panel-bakery')
  const dex = panel.getByTestId('cake-dex')
  const catalog = panel.getByTestId('cake-catalog')
  const cards = catalog.getByTestId('cake-card')
  await expect(dex.getByText('Showing 24 of 256 cakes')).toBeVisible()
  await expect(catalog.getByText('Showing 24 of 256 cakes')).toBeVisible()
  await expect(cards).toHaveCount(24)

  for (const section of [dex, catalog]) {
    const images = section.locator(section === dex ? '.dex-art img' : '.catalog-art-frame img')
    await expect(images).toHaveCount(24)
    await images.first().scrollIntoViewIfNeeded()
    await images.evaluateAll((els) => els.forEach((el) => { el.loading = 'eager' }))
    await expect.poll(() => images.evaluateAll((els) => els.filter((el) => !el.complete || el.naturalWidth === 0).length)).toBe(0)
    const paths = await images.evaluateAll((els) => els.map((el) => new globalThis.URL(el.src).pathname))
    for (const p of paths) expect(p).toMatch(/^\/llmcake\/app\/static-assets\/cakes\/[a-z0-9-]+\.svg$/)
  }

  const missing = await page.evaluate(async (ids) => {
    const failed = []
    for (const id of ids) {
      const res = await fetch('/llmcake/app/static-assets/cakes/' + id + '.svg')
      if (!res.ok || !(res.headers.get('content-type') || '').includes('image/svg+xml')) failed.push(id)
    }
    return failed
  }, catalogData.map((cake) => cake.id))
  expect(missing).toEqual([])

  const search = catalog.getByLabel('Search cakes')
  await search.fill('Sachertorte')
  const sachertorte = catalog.locator('[data-testid="cake-card"][data-cake-id="sachertorte"]')
  await expect(sachertorte).toBeVisible()
  const href = await sachertorte.locator('h3 a').getAttribute('href')
  expect(new URL(href, page.url()).pathname).toBe('/llmcake/app/')
  await search.fill('')

  const filter = catalog.locator('fieldset').filter({ hasText: 'Region' }).getByRole('button', { name: /^(✓ )?Oceania$/ })
  await filter.click()
  await expect(filter).toHaveAttribute('aria-pressed', 'true')
  await expect.poll(() => cards.count()).toBe(catalogData.filter((cake) => cake.region === 'oceania').length > 24 ? 24 : catalogData.filter((cake) => cake.region === 'oceania').length)
  expect(await cards.count()).toBeGreaterThan(0)

  await page.goto(origin + '/llmcake/app/?cake=sachertorte')
  await expect(page.locator('#bakery-panel-bakery [data-testid="cake-card"][data-cake-id="sachertorte"]')).toBeVisible()

  expect(await page.evaluate(() => document.documentElement.scrollWidth - globalThis.innerWidth)).toBeLessThanOrEqual(0)
  expect(bad).toEqual([])
  expect(errors).toEqual([])
})
