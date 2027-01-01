import { defineConfig, devices } from '@playwright/test'
import { randomUUID } from 'node:crypto'

// Workers share builds created during one Playwright run.
process.env.LLMCAKE_E2E_RUN ||= randomUUID()

// Chromium only. Each test starts llmcake serve on its own temporary home.
export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  // Two SwiftShader rooms on a small runner stall each other's frames and
  // context setup. One worker keeps the Chromium suite deterministic.
  workers: 1,
  forbidOnly: true,
  retries: 0,
  reporter: 'list',
  timeout: 30000,
  expect: { timeout: 10000 },
  use: {
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
})
