// Browser smoke suite (e2e/): the main paths of the app in Chromium, on the production build, at the size of a phone.
// Run it with `npm run test:e2e`: that builds first, so the suite never tests a stale dist/, and Playwright then serves
// dist/ with `vite preview` for the time of the run.
import { defineConfig, devices } from '@playwright/test'

// The build lives under the base path of GitHub Pages and `vite preview` serves it there: this must match BASE in vite.config.ts.
const BASE_PATH = '/workout-app/'
// a port of its own, so a `npm run preview` left running (4173) is never mistaken for the server of the suite
const PORT = 4190
const BASE_URL = `http://127.0.0.1:${PORT}${BASE_PATH}`
const CI = !!process.env.CI

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: CI,
  // the deploy workflow stops on a failure: one retry there tells a flaky run (reported as flaky) from a broken app
  retries: CI ? 1 : 0,
  workers: CI ? 1 : undefined,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [[CI ? 'github' : 'list'], ['html', { open: 'never' }]],
  use: {
    // Chrome on an Android phone (touch, mobile layout, a scrollbar that takes no width), at 390 x 844
    ...devices['Pixel 7'],
    browserName: 'chromium',
    viewport: { width: 390, height: 844 },
    baseURL: BASE_URL,
    locale: 'sk-SK',
    // the zone of the phone; a CI machine runs in UTC (the unit tests set the same zone in vite.config.ts)
    timezoneId: 'Europe/Bratislava',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: `npm run preview -- --host 127.0.0.1 --port ${PORT} --strictPort`,
    url: BASE_URL,
    reuseExistingServer: false,
  },
})
