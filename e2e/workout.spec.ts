// The main path on an empty database: the first-run setup, a workout proposed by Dnes, one logged set, finishing the workout,
// taking it back into progress from its summary and finishing it again.
// On an empty database Dnes proposes the whole body at home, and with the home equipment of the setup (dumbbells) that plan starts
// with a dumbbell exercise of several sets that is not part of a superset. The steps below rely on it: the first tap asks for a
// weight, the logged set stays on screen, and the reopened workout continues with the same exercise.
import { completeOnboarding, expect, test } from './fixtures'

test('first run, a proposed workout, one set, finish, reopen and finish again', async ({ page }) => {
  // the fixed bottom panel of the workout screen: the main button, which logs the set
  const panel = page.getByRole('region', { name: 'Zápis série' })
  const logSet = panel.getByRole('button', { name: /^Séria hotová/ })
  // a logged set is a row of the set table that opens its correction
  const doneSets = page.getByRole('button', { name: /^Upraviť sériu/ })
  const set = (n: number) => page.getByRole('button', { name: new RegExp(`^Upraviť sériu ${n}:`) })
  const result = page.getByRole('region', { name: 'Výsledok' })

  async function finishWorkout(): Promise<void> {
    await page.getByRole('button', { name: 'Ukončiť', exact: true }).click()
    await page.getByRole('dialog', { name: 'Ukončiť tréning' }).getByRole('button', { name: 'Ukončiť a uložiť', exact: true }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Tréning je hotový', exact: true })).toBeVisible()
  }

  await test.step('first-run setup', async () => {
    await completeOnboarding(page)
    await expect(page.getByRole('heading', { name: 'Všetko je nastavené', exact: true })).toBeVisible()
  })

  await test.step('Dnes proposes a workout and its preview starts it', async () => {
    await page.getByRole('button', { name: 'Navrhni mi tréning', exact: true }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Návrh tréningu', exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'Začať tréning', exact: true }).click()
    await expect(page).toHaveURL(/#\/workout\/[^/]+$/)
  })

  let weight = ''
  await test.step('choose a weight and log one set', async () => {
    // nothing is known about the weight of a first exercise: the main button asks for it and logs nothing
    await panel.getByRole('button', { name: 'Vyber váhu', exact: true }).click()
    const picker = page.getByRole('dialog', { name: /^Vyber váhu/ })
    const lightest = picker.getByRole('button', { name: /\d kg/ }).first()
    weight = (await lightest.innerText()).match(/^[\d,]+\skg/)?.[0] ?? ''
    expect(weight, 'the weight written on the first option of the picker').not.toBe('')
    await lightest.click()
    await expect(picker).toBeHidden()
    await expect(doneSets).toHaveCount(0)

    await logSet.click()
    await expect(set(1)).toBeVisible()
    await expect(set(1)).toContainText(weight) // the chosen weight is the logged one
  })

  await test.step('finish the workout', async () => {
    await finishWorkout()
    await expect(result).toContainText('1 séria')
  })

  await test.step('take it back into progress from its summary', async () => {
    await page.getByRole('button', { name: 'Pokračovať v tréningu', exact: true }).click()
    await expect(page).toHaveURL(/#\/workout\/[^/]+$/)
    await expect(set(1)).toBeVisible() // the logged set stayed
    await expect(set(1)).toContainText(weight)
    await logSet.click()
    await expect(set(2)).toBeVisible()
  })

  await test.step('finish it again', async () => {
    await finishWorkout()
    await expect(result).toContainText('2 série')
    await page.getByRole('button', { name: 'Hotovo', exact: true }).click()

    await expect(page.getByRole('heading', { level: 1, name: 'Dnes', exact: true })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Dnešný tréning je hotový', exact: true })).toBeVisible()
    await expect(page.getByRole('region', { name: 'Dnešný tréning je hotový' })).toContainText('2 série')
  })
})
