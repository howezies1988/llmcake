import { defineConfig, devices } from '@playwright/test'
import { randomUUID } from 'node:crypto'

// Workers share builds created during one Playwright run.
process.env.LLMCAKE_E2E_RUN ||= randomUUID()

// Chromium only. Each test starts llmcake serve on its own temporary home.
export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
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
