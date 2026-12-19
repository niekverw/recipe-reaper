import { defineConfig, devices } from '@playwright/test'
import os from 'node:os'
import path from 'node:path'

// Service-worker/offline tests: builds into a separate outDir (never frontend/dist) and
// serves it with e2e/serve-static.mjs. Override with OFFLINE_OUT=/some/dir.
const PORT = Number(process.env.OFFLINE_PORT ?? 4195)
const OUT = process.env.OFFLINE_OUT ?? path.join(os.tmpdir(), 'recipeapp-offline-dist')

export default defineConfig({
  testDir: 'e2e',
  testMatch: /offline\.spec\.ts/,
  outputDir: 'test-results-offline',
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${PORT}`,
    serviceWorkers: 'allow',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'offline-chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 900 } } }],
  webServer: {
    // The real SW can't see Playwright's page.route mocks, so ship a real image file for it to cache.
    command:
      `npx vite build --outDir ${OUT} --emptyOutDir && ` +
      `mkdir -p ${OUT}/uploads && ` +
      `printf '<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="8" height="8" fill="#9ca3af"/></svg>' > ${OUT}/uploads/mock.svg && ` +
      `node e2e/serve-static.mjs ${OUT} ${PORT}`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
    timeout: 240_000,
  },
})
