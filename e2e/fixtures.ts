// Shared by the smoke tests. Every test gets a new browser profile, so it starts on an empty database and goes through the
// first-run setup (one helper). The page of every test is closed to the outside world, and an uncaught error in it or an error
// message left on the screen fails the test.
// Elements are found the way a person finds them: by role and by the Slovak name on the screen.
import { test as base, expect, type Page } from '@playwright/test'

export { expect }

export const test = base.extend<{ guard: void }>({
  guard: [async ({ context, page, baseURL }, use) => {
    // nothing leaves the machine: the exercise photos are links to GitHub, and the suite must not depend on them
    const origin = new URL(baseURL!).origin
    await context.route((url) => url.protocol.startsWith('http') && url.origin !== origin, (route) => route.abort())
    // an uncaught exception or an unhandled rejection fails the test, whatever the test itself was looking at
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    await use()
    expect(errors, 'uncaught errors in the page').toEqual([])
    // nor may a test end with an error message on the screen: the app shows a failed write as an alert, also one no screen waited for
    expect(await page.getByRole('alert').allInnerTexts(), 'error messages on the screen at the end of the test').toEqual([])
  }, { auto: true }],
})

const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name, exact: true })

/**
 * The first-run setup on an empty database, with the home equipment the app proposes (dumbbells), up to Dnes.
 * The profile values are made up.
 */
export async function completeOnboarding(page: Page): Promise<void> {
  const next = page.getByRole('button', { name: 'Pokračovať', exact: true })
  await page.goto('./')

  await expect(heading(page, 'Nastavenie: Vitaj')).toBeVisible()
  await expect(next).toBeDisabled() // not before the consent
  await page.getByRole('switch', { name: 'Rozumiem a súhlasím' }).click()
  await next.click()

  await expect(heading(page, 'Nastavenie: Profil')).toBeVisible()
  await expect(next).toBeDisabled() // not before the profile is filled in
  await page.getByRole('radio', { name: 'Muž', exact: true }).click()
  await page.getByRole('textbox', { name: 'Vek', exact: true }).fill('35')
  await page.getByRole('textbox', { name: 'Výška v cm', exact: true }).fill('180')
  await page.getByRole('textbox', { name: 'Hmotnosť v kg', exact: true }).fill('80')
  await next.click()

  await expect(heading(page, 'Nastavenie: Obmedzenia')).toBeVisible()
  await next.click()

  await expect(heading(page, 'Nastavenie: Vybavenie doma')).toBeVisible()
  await page.getByRole('button', { name: 'Dokončiť', exact: true }).click()

  await expect(heading(page, 'Dnes')).toBeVisible()
}
