// Food: a daily goal from the setup, one food from the search, and the day on Strava counts it against the goal.
// The numbers are read from the screens that announce them (the result of the setup, the preview of the amount), so the test
// does not repeat the food database or the formulas.
import { completeOnboarding, expect, test } from './fixtures'

/** Text as the screen wrote it, with plain spaces (the app separates thousands with a non-breaking space). */
const plain = (text: string): string => text.replace(/\s+/g, ' ').trim()

test('a nutrition goal, one food from the search and the totals of the day', async ({ page }) => {
  // the dark top bar of Strava: the intake of the day against the goal (one sentence for a screen reader, the numerals beside it)
  const board = page.getByRole('banner')
  const next = page.getByRole('button', { name: 'Pokračovať', exact: true })

  await completeOnboarding(page)

  const goal = await test.step('set a goal', async () => {
    await page.getByRole('navigation', { name: 'Hlavná navigácia' }).getByRole('button', { name: 'Strava', exact: true }).click()
    await page.getByRole('button', { name: /^Nastaviť cieľ/ }).click()
    await expect(page).toHaveURL(/#\/strava\/nastavenie$/)

    await expect(page.getByRole('heading', { level: 1, name: 'Najprv pár otázok', exact: true })).toBeVisible()
    await next.click()
    await expect(page.getByRole('heading', { level: 1, name: 'Čo chceš dosiahnuť?', exact: true })).toBeVisible()
    await page.getByRole('radio', { name: /^Udržať hmotnosť/ }).click()
    await next.click()
    await expect(page.getByRole('heading', { level: 1, name: 'Tvoj denný cieľ', exact: true })).toBeVisible()

    // "Jedz približne 2 650 kcal a 150 g bielkovín denne."
    const sentence = plain(await page.getByText(/^Jedz približne/).innerText())
    const numbers = sentence.match(/(\d[\d ]*) kcal a (\d[\d ]*) g bielkovín/)
    expect(numbers, `the daily goal in "${sentence}"`).not.toBeNull()
    await page.getByRole('button', { name: 'Uložiť cieľ', exact: true }).click()
    await expect(page).toHaveURL(/#\/strava$/)
    return { kcal: numbers![1], protein: numbers![2] }
  })

  await test.step('the day starts empty, against the goal', async () => {
    // the walkthrough of the module opens by itself after the first goal
    await page.getByRole('dialog').filter({ hasText: 'Ako funguje strava' }).getByRole('button', { name: 'Preskočiť', exact: true }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Strava', exact: true })).toBeVisible()
    await expect(board).toContainText('Kalórie: 0 z') // "z" or "zo", by the number that follows
    await expect(board).toContainText(`${goal.kcal} kcal`)
    await expect(board).toContainText('Bielkoviny: 0 z')
    await expect(board).toContainText(`${goal.protein} g`)
  })

  const eaten = await test.step('add one food from the search', async () => {
    await page.getByRole('button', { name: 'Jedlo', exact: true }).click()
    const sheet = page.getByRole('dialog', { name: 'Pridať jedlo' })
    await sheet.getByRole('radio', { name: 'Hľadať', exact: true }).click()
    await sheet.getByRole('searchbox', { name: 'Hľadať potravinu' }).fill('banán')
    const hit = sheet.getByRole('list', { name: 'Výsledky hľadania' }).getByRole('button').first()
    const name = plain((await hit.innerText()).split('\n')[0])
    await hit.click()

    // the amount is prefilled; its preview says what will be logged: "101 g · 90 kcal · 1,1 g bielkovín ..."
    const add = sheet.getByRole('button', { name: 'Pridať', exact: true })
    await expect(add).toBeVisible()
    const preview = plain(await sheet.getByText(/\d kcal · [\d,]+ g bielkovín/).innerText())
    const numbers = preview.match(/(\d[\d ]*) kcal · ([\d,]+) g bielkovín/)
    expect(numbers, `energy and protein in "${preview}"`).not.toBeNull()
    await add.click()

    await expect(sheet.getByText(/^V tomto jedle: 1 položka/)).toBeVisible()
    await sheet.getByRole('button', { name: 'Hotovo', exact: true }).click()
    await expect(sheet).toBeHidden()
    // the day shows protein in whole grams
    return { name, kcal: numbers![1], protein: String(Math.round(Number(numbers![2].replace(',', '.')))) }
  })

  await test.step('the day on Strava counts it', async () => {
    await expect(page).toHaveURL(/#\/strava$/)
    await expect(board).toContainText(`Kalórie: ${eaten.kcal} z`)
    await expect(board).toContainText(`Bielkoviny: ${eaten.protein} z`)
    const meals = page.getByRole('region', { name: 'Jedlá', exact: true })
    await expect(meals).toContainText(eaten.name)
    await expect(meals).toContainText(`${eaten.kcal} kcal`)
  })
})
