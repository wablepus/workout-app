// Offline: after its first load the app must open without a network (the gym has no signal). The service worker of
// vite-plugin-pwa stores the whole build; this test reloads the page with the network off and opens a screen it never loaded.
import { completeOnboarding, expect, test } from './fixtures'

test('the app opens without a network after its first load', async ({ page, context }) => {
  await completeOnboarding(page)

  // the build is stored while the service worker installs, so an active worker means everything is in its cache
  await page.evaluate(async () => { await navigator.serviceWorker.ready })
  await context.setOffline(true)
  await page.reload()

  // Dnes, not the first-run setup: the app started from the cache and the database kept the setup
  await expect(page.getByRole('heading', { level: 1, name: 'Dnes', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Navrhni mi tréning', exact: true })).toBeEnabled()
  // the network is really off: a request that the cache cannot answer fails
  expect(await page.evaluate(() => fetch('not-in-the-cache').then(() => 'answered', () => 'failed'))).toBe('failed')

  // a screen whose code is loaded on its first opening comes from the cache too
  await page.getByRole('button', { name: 'Trend a história', exact: true }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Hmotnosť', exact: true })).toBeVisible()
})
