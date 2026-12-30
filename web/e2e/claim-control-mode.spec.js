import { test, expect } from '@playwright/test'
import http from 'node:http'
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync } from 'node:fs'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

// Cake Link claim flow in Agent-Led and Human Override. Payload stays v1.

const webDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
let distDir = ''
const TYPES = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png',
}

function startStatic() {
  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://127.0.0.1')
      let file = path.join(distDir, decodeURIComponent(url.pathname).replace(/^\/app\/?/, '/'))
      if (url.pathname.endsWith('/')) file = path.join(file, 'index.html')
      const body = await readFile(file)
      res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' })
      res.end(body)
    } catch {
      res.writeHead(404)
      res.end('not found')
    }
  })
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      resolve({ origin: 'http://127.0.0.1:' + server.address().port, close: () => new Promise((r) => server.close(r)) })
    })
  })
}

function cakeLink(origin, extra = {}) {
  const payload = { v: 1, bot_id: 'helper-bot', bot_name: 'Helper', praise: 'thank you', ts: Date.now(), ...extra }
  return origin + '/app/#/claim?d=' + Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url')
}

let site
test.describe.configure({ mode: 'serial' })
test.beforeAll(async () => {
  test.setTimeout(120000)
  distDir = await mkdtemp(path.join(tmpdir(), 'llmcake-claim-mode-'))
  const require = createRequire(path.join(webDir, 'package.json'))
  const vite = await import(pathToFileURL(require.resolve('vite')).href)
  const vue = (await import(pathToFileURL(require.resolve('@vitejs/plugin-vue')).href)).default
  await vite.build({
    root: webDir,
    configFile: false,
    base: '/app/',
    logLevel: 'error',
    plugins: [vue()],
    define: { 'import.meta.env.VITE_STATIC_MODE': JSON.stringify('1') },
    build: { outDir: distDir, emptyOutDir: true },
  })
  execFileSync(process.execPath, ['scripts/generate-static-catalog.mjs'], {
    cwd: path.join(webDir, '..'),
    env: { ...process.env, STATIC_ASSETS_OUT: path.join(distDir, 'static-assets') },
    stdio: 'ignore',
  })
  const wasm = path.join(webDir, 'public', 'wasm')
  if (existsSync(wasm)) cpSync(wasm, path.join(distDir, 'wasm'), { recursive: true })
  site = await startStatic()
})
test.afterAll(async () => {
  if (site) await site.close()
  if (distDir) await rm(distDir, { recursive: true, force: true })
})

test('legacy cake link without optional fields still awards in Agent-Led mode', async ({ page }) => {
  const payload = { bot_id: 'legacy-bot', bot_name: 'Legacy', praise: 'thank you' }
  const url = site.origin + '/app/#/claim?d=' + Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url')
  await page.goto(url)
  await expect(page.getByTestId('cake-link-awarded')).toBeVisible()
  await expect(page.getByTestId('mode-agent-led')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByTestId('prompt-agent-decide')).toBeVisible()
  await expect(page.getByTestId('agent-decision-prompt')).toContainText(/hold/i)
  await expect(page.getByTestId('agent-decision-prompt')).toContainText(/redecorate/i)
  await expect(page.getByTestId('human-override-actions')).toHaveCount(0)
})

test('Human Override claim flow unlocks Buy Now', async ({ page }) => {
  await page.goto(cakeLink(site.origin, { bot_id: 'override-bot', bot_name: 'Override', praise: 'thanks, great work' }))
  await expect(page.getByTestId('cake-link-awarded')).toBeVisible()
  await page.getByTestId('mode-human-override').click()
  await expect(page.getByTestId('human-override-actions')).toBeVisible()
  await expect(page.getByTestId('prompt-agent-decide')).toHaveCount(0)
})
