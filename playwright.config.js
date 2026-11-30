// @ts-check
const { defineConfig, devices } = require('@playwright/test');

const PORT = process.env.PORT || 4173;

/*
 * Real-browser tests. They load the built dist/ files, the same files
 * published to npm, so run `npm run build.dist` first (`npm test` does).
 *
 * Chromium only: these tests check widget behavior, not cross-browser
 * compatibility.
 */
module.exports = defineConfig({
  testDir: './test/e2e',
  timeout: 30_000,
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: {
    command: 'node test/e2e/server.js',
    url: `http://localhost:${PORT}/test/e2e/fixture.html`,
    reuseExistingServer: !process.env.CI,
    env: { PORT: String(PORT) },
  },
});
