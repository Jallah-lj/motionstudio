import { defineConfig } from '@playwright/test'

/** Drives the real Electron app. Needs `npm run desktop:build` first. */
export default defineConfig({
  testDir: './tests/desktop',
  outputDir: './test-results/desktop',
  forbidOnly: !!process.env.CI,
  reporter: 'list',
  workers: 2,
  fullyParallel: true,
})
