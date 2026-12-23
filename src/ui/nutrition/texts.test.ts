import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import rulesJson from '../../../data/rules.json'
import { setLang } from '../../core/i18n'
import { computeTarget } from '../../core/nutrition/targets'
import type { BodyInput, NutritionRules } from '../../core/nutrition/types'
import { NOT_FOUND_ERROR } from '../errors'
import {
  belowFloorText, breakdownLines, eatSentence, fmtDayMonth, fmtDayMonthYear, fmtAvgWeight, fmtSignedPct, fmtWeight, goalSentence, goalSummary,
  historyLine, loseBlockedText, macroLine, noRateText, perDayText, profileSentence, rateLine,
  amountPreview, copiedMealsText, dayIntakeText, dayMacroLine, dayTitle, energyProteinText, entryAmountText, errorText, foodDetailText, itemsLine, mealSummaryText, per100Text, sumSnapshots, weekAverageNote, weekAverageText,
  per100Short, SAVED_NAME_MAX, savedMealLine, savedNameFor, shorten, usedText,
  FITS_TEXT, fitsState, POST_WORKOUT_LOGGED, POST_WORKOUT_NOTE, postWorkoutText, PRE_WORKOUT_TEXT, proteinSpreadText,
  blockedTargetText, deficitWarningText, firstStepLabel, goalRowLabel, hiddenWeightText, INCOMPLETE_DAY, listValueText, loggedDaysText, manualRangeText, moreStepsText, targetBelowFloorText,
  deleteMealQuestion, energyProteinParts, itemBarText, UNDONE, undoneText,
} from './texts'

const r = (rulesJson as unknown as { nutrition: NutritionRules }).nutrition
const NB = '\u00a0'
const body: BodyInput = { sex: 'male', ageYears: 26, heightCm: 198, activityLevel: 'default', weightKg: 95 }
const DASHES = /[\u2013\u2014]/

describe('nutrition texts', () => {
  it('formats days, weights and percents', () => {
    expect(fmtDayMonth('2026-12-20')).toBe('20. 12.')
    expect(fmtDayMonthYear('2027-01-03')).toBe('3. 1. 2027')
    // every body weight with one decimal: a weigh-in and an average read the same
    expect(fmtWeight(95)).toBe('95,0 kg')
    expect(fmtWeight(81.8)).toBe('81,8 kg')
    expect(fmtWeight(95.24)).toBe('95,2 kg')
    expect(fmtAvgWeight(94.97)).toBe('95,0 kg')
    expect(fmtAvgWeight(95.24)).toBe('95,2 kg')
    expect(fmtAvgWeight(82)).toBe(fmtWeight(82))
    expect(fmtSignedPct(0.25)).toBe('+0,25')
    expect(fmtSignedPct(0.5)).toBe('+0,5')
    expect(fmtSignedPct(-0.75)).toBe('-0,75')
    expect(fmtSignedPct(0)).toBe('0')
  })

  it('describes the profile in one sentence with the activity in lower case', () => {
    expect(profileSentence({ sex: 'male', ageYears: 26, heightCm: 198, weightKg: 95, activityLabel: 'Sedavá práca, bežný pohyb a 2 až 4 tréningy' }))
      .toBe('Aplikácia počíta s týmito údajmi: muž, 26 rokov, 198 cm, 95,0 kg, sedavá práca, bežný pohyb a 2 až 4 tréningy.')
    expect(profileSentence({ sex: 'male', ageYears: 26, heightCm: 198, weightKg: 94.97, activityLabel: 'Veľmi aktívny', weightIsAverage: true })).toContain('198 cm, 95,0 kg,')
    expect(profileSentence({ sex: 'female', ageYears: 22, heightCm: 168, weightKg: 61.25, activityLabel: 'Veľmi aktívny' })).toContain('žena, 22 rokov, 168 cm, 61,3 kg, veľmi aktívny.')
  })

  it('writes the target of the sample profile with thousands separated', () => {
    const res = computeTarget(body, 'gain', r)
    if (!res.ok) throw new Error('expected a target')
    expect(perDayText(res.numbers, false)).toBe(`3${NB}500 kcal · 190 g bielkovín`)
    expect(macroLine(res.numbers)).toBe('Tuky asi 97 g · sacharidy asi 467 g · vláknina aspoň 25 g')
    expect(eatSentence(res.numbers, false)).toBe(`Jedz približne 3${NB}500 kcal a 190 g bielkovín denne. Netreba to trafiť presne, dôležitý je priemer za týždeň.`)
    expect(breakdownLines({ numbers: res.numbers, basis: res.basis, proteinGPerKg: res.proteinGPerKg, rules: r })).toEqual([
      `Pokojový výdaj (telo v pokoji): 2${NB}063 kcal`,
      `Denný výdaj s tvojou aktivitou (× 1,55): 3${NB}197 kcal`,
      `Úprava podľa cieľa (× 1,10): 3${NB}500 kcal po zaokrúhlení`,
      'Bielkoviny: 2,0 g na kg × 95,0 kg = 190 g',
      'Tuky: 25 % kalórií, sacharidy: zvyšok',
    ])
    expect(goalSummary({ goal: 'gain', ...res.numbers }, false)).toBe(`Naberať svaly · 3${NB}500 kcal · 190 g bielkovín`)
  })

  it('never shows a kcal number when the calories are hidden', () => {
    const n = { kcal: 3500, proteinG: 190 }
    for (const s of [perDayText(n, true), eatSentence(n, true), goalSummary({ goal: 'gain', ...n }, true), belowFloorText('lose', 1500, true),
      historyLine({ validFrom: '2026-12-20', goal: 'gain', kcal: 3500, proteinG: 190, reason: 'initial' }, true)]) {
      expect(s).not.toMatch(/kcal/)
      expect(s).not.toMatch(/3.500/)
    }
    expect(perDayText(n, true)).toBe('190 g bielkovín')
  })

  it('writes the pace of each goal in the person\'s kilograms', () => {
    expect(goalSentence('gain', 0.285, false)).toBe('Ješ o niečo viac, než spáliš. Hmotnosť ide pomaly hore, asi 0,3 kg týždenne.')
    expect(goalSentence('lose', -0.475, false)).toContain('asi 0,5 kg týždenne')
    expect(goalSentence('maintain', 0, false)).toBe('Ješ približne toľko, koľko spáliš. Hmotnosť ostáva, zlepšuješ sa tréningom.')
    expect(loseBlockedText('bmi', 18.5)).toBe('Nedostupné: hmotnosť je na tvoju výšku nízka (BMI pod 18,5). Poraď sa s lekárom.')
    // the eating disorder answer: the reason without naming the disorder
    expect(loseBlockedText('ed', 18.5)).toBe('Nedostupné podľa tvojej odpovede v prvom kroku.')
    expect(belowFloorText('lose', 1500, false)).toBe(`Pre chudnutie by cieľ vyšiel pod 1${NB}500 kcal. Taký cieľ aplikácia nenavrhuje. Zvoľ udržiavanie alebo sa poraď s odborníkom na výživu.`)
  })

  it('writes the rate in kg first and the target rate in the person\'s kilograms, the percent second', () => {
    expect(rateLine({ kgPerWeek: 0.2, pctPerWeek: 0.21, spanDays: 21 }, [0.25, 0.5], 95)).toBe('Tempo za posledné 3 týždne: +0,2 kg týždenne (+0,21 %). Cieľ je asi +0,2 až +0,5 kg týždenne (+0,25 až +0,5 %).')
    expect(rateLine({ kgPerWeek: -0.3, pctPerWeek: -0.32, spanDays: 35 }, null, 95)).toBe('Tempo za posledných 5 týždňov: -0,3 kg týždenne (-0,32 %).')
    expect(rateLine({ kgPerWeek: 0, pctPerWeek: 0, spanDays: 28 }, [-0.25, 0.25], 95)).toContain('Cieľ je asi -0,2 až +0,2 kg týždenne (-0,25 až +0,25 %).')
    expect(rateLine({ kgPerWeek: -0.5, pctPerWeek: -0.5, spanDays: 21 }, [-0.75, -0.25], 95)).toContain('Cieľ je asi -0,7 až -0,2 kg týždenne (-0,75 až -0,25 %).')
    expect(noRateText(21)).toBe('Tempo aplikácia ukáže, keď budeš mať váženia aspoň z 3 týždňov.')
  })

  it('writes the history of targets', () => {
    expect(historyLine({ validFrom: '2026-12-20', goal: 'gain', kcal: 3500, proteinG: 190, reason: 'initial' }, false)).toBe(`20. 12. 2026 · Naberať svaly · 3${NB}500 kcal · 190 g bielk. · výpočet`)
    expect(historyLine({ validFrom: '2026-12-20', goal: 'gain', kcal: 3500, proteinG: 190, reason: 'initial' }, true)).toBe('20. 12. 2026 · Naberať svaly · 190 g bielk. · výpočet')
    expect(historyLine({ validFrom: '2026-12-21', goal: 'lose', kcal: 2700, proteinG: 209, reason: 'manual' }, false)).toContain('ručná úprava')
  })
  it('a lose target whose numbers may not be shown (blocked lose goal) has no numbers in the history', () => {
    const lose = { validFrom: '2026-12-21', goal: 'lose' as const, kcal: 2700, proteinG: 209, reason: 'manual' as const }
    expect(historyLine(lose, false, true)).toBe('21. 12. 2026 · Schudnúť tuk · ručná úprava')
    expect(historyLine(lose, true, true)).toBe('21. 12. 2026 · Schudnúť tuk · ručná úprava')
  })

  it('the goal row of the day: the goal as the label, the numbers as the value', () => {
    expect(goalRowLabel('gain')).toBe('Cieľ: Naberať svaly')
  })

  it('the switch of an incomplete day is worded as an action, so it reads right while it is off', () => {
    expect(INCOMPLETE_DAY).toEqual({ label: 'Označiť deň ako neúplný', hint: 'Neúplný deň sa nepočíta do priemerov.' })
  })

  it('the blocked goal card names the reason of the BMI; the eating disorder answer is not repeated', () => {
    expect(blockedTargetText('bmi', 18.5)).toBe('Cieľ chudnutie už nie je dostupný. Hmotnosť je na tvoju výšku už nízka (BMI pod 18,5). Poraď sa s lekárom. Vyber udržiavanie alebo naberanie.')
    expect(blockedTargetText('ed', 18.5)).toBe('Cieľ chudnutie už nie je dostupný. Vyber udržiavanie alebo naberanie.')
  })

  it('a stored target under the safety floor: a warning, without numbers when the calories are hidden', () => {
    expect(targetBelowFloorText(false)).toBe('Cieľ je pod bezpečnou hranicou pre tvoj súčasný výdaj. Prepočítaj ho.')
    expect(targetBelowFloorText(true)).toBe('Cieľ treba prepočítať podľa aktuálneho profilu.')
  })

  it('the deficit warning keeps the fact and its sourced reason', () => {
    expect(deficitWarningText(20)).toBe('Cieľ je viac než 20 % pod tvojím denným výdajom. Pri veľkom deficite sa svaly udržia ťažšie.')
  })

  it('the range of the manual edit from the real range; the protein range with hidden calories', () => {
    expect(manualRangeText({ min: 3200, max: 3850 }, [1.6, 2.2], false)).toBe(`Kalórie môžeš meniť od 3${NB}200 do 3${NB}850 kcal.`)
    expect(manualRangeText({ min: 3200, max: 3850 }, [1.6, 2.2], true)).toBe('Bielkoviny môžeš meniť od 1,6 do 2,2 g na kg telesnej hmotnosti.')
  })

  it('uses no en dash or em dash', () => {
    const all = [goalSentence('gain', 0.3, false), goalSentence('lose', -0.5, true), goalSentence('maintain', 0, false), loseBlockedText('bmi', 18.5), loseBlockedText('ed', 18.5),
      belowFloorText('maintain', 1200, false), rateLine({ kgPerWeek: -1, pctPerWeek: -1, spanDays: 21 }, [-0.75, -0.25], 90), noRateText(21), blockedTargetText('bmi', 18.5),
      targetBelowFloorText(false), deficitWarningText(20), manualRangeText({ min: 1, max: 2 }, [1, 2], false), hiddenWeightText(false)]
    for (const s of all) expect(s).not.toMatch(DASHES)
  })
})

describe('nutrition texts with hidden weight', () => {
  it('leaves out the body weight', () => {
    expect(profileSentence({ sex: 'male', ageYears: 26, heightCm: 198, weightKg: 95, activityLabel: 'Veľmi aktívny', hideWeight: true }))
      .toBe('Aplikácia počíta s týmito údajmi: muž, 26 rokov, 198 cm, aktuálna hmotnosť, veľmi aktívny.')
    const res = computeTarget(body, 'gain', r)
    if (!res.ok) throw new Error('expected a target')
    const lines = breakdownLines({ numbers: res.numbers, basis: res.basis, proteinGPerKg: res.proteinGPerKg, rules: r, hideWeight: true })
    expect(lines.join(' ')).not.toMatch(/95(,0)? kg/)
    expect(lines[3]).toBe('Bielkoviny: 2,0 g na kg telesnej hmotnosti = 190 g')
  })
  it('the goals of the setup say the direction without kilograms', () => {
    expect(goalSentence('gain', 0.285, true)).toBe('Ješ o niečo viac, než spáliš. Hmotnosť ide pomaly hore.')
    expect(goalSentence('lose', -0.475, true)).toBe('Ješ o niečo menej, než spáliš. Hmotnosť ide pomaly dole. Vyššie bielkoviny pomáhajú udržať svaly.')
    expect(goalSentence('maintain', 0, true)).toBe('Ješ približne toľko, koľko spáliš. Hmotnosť ostáva, zlepšuješ sa tréningom.')
  })
  it('the hidden weight: after the eating disorder answer only the fact, no invitation to show it', () => {
    expect(hiddenWeightText(false)).toBe('Hmotnosť je skrytá. Zobraziť ju môžeš vo Viac > Strava a cieľ.')
    expect(hiddenWeightText(true)).toBe('Hmotnosť je skrytá.')
  })
})

describe('food logging texts', () => {
  const snap = (kcal: number | null, protein: number) => ({ name: 'x', kcal, protein })
  it('names the day', () => {
    expect(dayTitle('2026-12-20', '2026-12-20')).toBe('Dnes')
    expect(dayTitle('2026-12-19', '2026-12-20')).toBe('Sobota 19. 12.')
    expect(dayTitle('2026-12-14', '2026-12-20')).toBe('Pondelok 14. 12.')
  })
  it('shows energy and protein, an unknown energy and hidden calories; next to the calories the grams say they are protein', () => {
    expect(energyProteinText({ kcal: 1240, protein: 38.04 }, false)).toBe(`1${NB}240 kcal · 38 g bielk.`)
    expect(energyProteinText({ kcal: 548, protein: 24.2 }, false)).toBe('548 kcal · 24,2 g bielk.')
    expect(energyProteinText({ kcal: null, protein: 30.55 }, false)).toBe('kcal neznáme · 30,6 g bielk.')
    expect(energyProteinText({ kcal: 520, protein: 38 }, true)).toBe('38 g bielkovín')
    expect(sumSnapshots([snap(520, 38), snap(200, 6.25)])).toEqual({ kcal: 720, protein: 44.3 })
    expect(sumSnapshots([snap(520, 38), snap(null, 20)])).toEqual({ kcal: null, protein: 58 })
    expect(sumSnapshots([])).toEqual({ kcal: 0, protein: 0 })
  })
  it('gives the same values apart for the column of a meal row: the calories first, the protein second', () => {
    expect(energyProteinParts({ kcal: 1240, protein: 38.04 }, false)).toEqual([`1${NB}240 kcal`, '38 g bielk.'])
    expect(energyProteinParts({ kcal: null, protein: 30.55 }, false)).toEqual(['kcal neznáme', '30,6 g bielk.'])
    // hidden calories: one line, and no kcal in it
    expect(energyProteinParts({ kcal: 520, protein: 38 }, true)).toEqual(['38 g bielkovín'])
    for (const v of [{ kcal: 548, protein: 24.2 }, { kcal: null, protein: 3 }]) {
      for (const hide of [false, true]) expect(energyProteinParts(v, hide).join(' · ')).toBe(energyProteinText(v, hide))
    }
  })
  it('names an item in the undo bar by its name and the amount in grams or millilitres, without the text of the portion', () => {
    const banana = { name: 'Banán, čerstvý (bez šupky)', kcal: 90, protein: 1.1 }
    expect(itemBarText({ snapshot: banana, amount: { grams: 101, portionLabel: '1 ks (malý, dĺžka 15 - 17,5 cm, 101 g)', portionCount: 1 } })).toBe('Banán, čerstvý (bez šupky) 101 g')
    expect(itemBarText({ snapshot: banana, amount: { grams: 202, portionLabel: '1 ks (malý, dĺžka 15 - 17,5 cm, 101 g)', portionCount: 2 } })).toBe('Banán, čerstvý (bez šupky) 202 g')
    expect(itemBarText({ snapshot: { name: 'Tvaroh' }, amount: { grams: 250 } })).toBe('Tvaroh 250 g')
    expect(itemBarText({ snapshot: { name: 'Mlieko' }, amount: { grams: 330.5, unit: 'ml' } })).toBe('Mlieko 330,5 ml')
    // a quick estimate has no amount
    expect(itemBarText({ snapshot: { name: 'Obed v jedálni' } })).toBe('Obed v jedálni')
  })
  it('says what an undo took back', () => {
    expect(undoneText('Banán')).toBe('Vrátené: Banán')
    expect(undoneText('zmena cieľa')).toBe('Vrátené: zmena cieľa')
    expect(UNDONE).toBe('Vrátené.')
  })
  it('the question before a meal is deleted names the meal and counts its items in the right form', () => {
    expect(deleteMealQuestion('Raňajky', 3)).toBe('Zmazať jedlo Raňajky s 3 položkami?')
    expect(deleteMealQuestion('Obed', 1)).toBe('Zmazať jedlo Obed s 1 položkou?')
    expect(deleteMealQuestion('Večera', 2)).toBe('Zmazať jedlo Večera s 2 položkami?')
    expect(deleteMealQuestion('Večera', 5)).toBe('Zmazať jedlo Večera s 5 položkami?')
    // "so" before a number spoken with s or š at its start (štyrmi, šiestimi, siedmimi, štrnástimi)
    for (const n of [4, 6, 7, 14, 16, 17]) expect(deleteMealQuestion('Obed', n)).toBe(`Zmazať jedlo Obed so ${n} položkami?`)
    for (const n of [8, 9, 10, 11, 12, 13, 15, 18, 19, 20]) expect(deleteMealQuestion('Obed', n)).toBe(`Zmazať jedlo Obed s ${n} položkami?`)
    // a meal without items (it should not exist): the question still names it
    expect(deleteMealQuestion('Desiata', 0)).toBe('Zmazať jedlo Desiata?')
  })
  it('lists the items of a meal with their amounts in grams or millilitres', () => {
    expect(entryAmountText({ grams: 330, unit: 'ml' })).toBe('330 ml')
    expect(entryAmountText(undefined)).toBe('')
    expect(itemsLine([
      { snapshot: { name: 'Ovsené vločky', kcal: 300, protein: 10 }, amount: { grams: 80 } },
      { snapshot: { name: 'Mlieko', kcal: 150, protein: 10 }, amount: { grams: 250, unit: 'ml' } },
      { snapshot: { name: 'Rýchly odhad', kcal: null, protein: 30 } },
    ])).toBe('Ovsené vločky 80 g · Mlieko 250 ml · Rýchly odhad')
  })
  it('in the one-line list a multi-portion item shows only its total amount (no ", spolu" inside the list)', () => {
    const s = (name: string) => ({ name, kcal: 100, protein: 5 })
    expect(itemsLine([
      { snapshot: s('Jogurt'), amount: { grams: 500, portionLabel: '1 balenie (250 g)', portionCount: 2 } },
      { snapshot: s('Rožok'), amount: { grams: 120, portionLabel: '1 ks', portionCount: 2 } },
      { snapshot: s('Banán'), amount: { grams: 120, portionLabel: '1 ks', portionCount: 1 } },
      { snapshot: s('Kefír'), amount: { grams: 1000, portionLabel: 'fľaša 500 ml', portionCount: 2, unit: 'ml' } },
      { snapshot: s('Chlieb'), amount: { grams: 25, portionLabel: '1 krajec', portionCount: 0.5 } },
    ])).toBe('Jogurt 500 g · Rožok 120 g · Banán 1 ks (120 g) · Kefír 1000 ml · Chlieb 25 g')
    // the meal sheet keeps the full text of the amount
    expect(entryAmountText({ grams: 500, portionLabel: '1 balenie (250 g)', portionCount: 2 })).toBe('2 × 1 balenie (250 g), spolu 500 g')
    expect(dayMacroLine({ fat: 41.2, carbs: 150.4, fiber: 12 })).toBe('Tuky 41 g · sacharidy 150 g · vláknina 12 g')
  })
  it('writes the 7-day average against the target and the logged days on their own line', () => {
    const s = { loggedDays: 5, avgKcal: 3120.4, avgProtein: 171.6, kcalDays: 4, proteinDays: 5 }
    const t = { kcal: 3500, proteinG: 190 }
    // "zo 190": the number is spoken "stodeväťdesiat" (fromCount)
    expect(weekAverageText(s, t, false)).toBe(`Priemer za 7 dní: 3${NB}120 z 3${NB}500 kcal · 172 zo 190 g bielkovín`)
    expect(weekAverageText(s, t, true)).toBe('Priemer za 7 dní: 172 zo 190 g bielkovín')
    expect(weekAverageText({ ...s, avgKcal: null }, t, false)).toBe('Priemer za 7 dní: kcal neznáme · 172 zo 190 g bielkovín')
    expect(weekAverageText(s, { kcal: 2700, proteinG: 209 }, false)).toBe(`Priemer za 7 dní: 3${NB}120 z 2${NB}700 kcal · 172 z 209 g bielkovín`)
    expect(weekAverageText(s, { kcal: 4000, proteinG: 170 }, false)).toBe(`Priemer za 7 dní: 3${NB}120 zo 4${NB}000 kcal · 172 zo 170 g bielkovín`)
    expect(loggedDaysText(s)).toBe('Zapísané 5 zo 7 dní')
    expect(loggedDaysText({ ...s, loggedDays: 1 })).toBe('Zapísané 1 zo 7 dní')
  })
  it('an empty window says when the average comes and that today does not count', () => {
    const empty = { loggedDays: 0, avgKcal: null, avgProtein: null, kcalDays: 0, proteinDays: 0 }
    const t = { kcal: 3500, proteinG: 190 }
    expect(weekAverageText(empty, t, false)).toBe('Priemer za 7 dní aplikácia ukáže od zajtra, dnešok sa do neho nepočíta.')
    expect(weekAverageText(empty, t, true)).toBe('Priemer za 7 dní aplikácia ukáže od zajtra, dnešok sa do neho nepočíta.')
    // logged days that are all marked as not logged whole: no average yet, and the reason
    expect(weekAverageText({ ...empty, loggedDays: 2 }, t, false)).toBe('Priemer za 7 dní aplikácia ukáže po prvom celom zapísanom dni, dnešok sa do neho nepočíta.')
  })
  it('explains the goal of logged days in a separate line only while fewer are logged (the 4 of 7 is practice, no promise of reliability)', () => {
    const s = (loggedDays: number) => ({ loggedDays, avgKcal: 3000, avgProtein: 170, kcalDays: loggedDays, proteinDays: loggedDays })
    expect(weekAverageNote(s(3), 4)).toBe('Cieľ sú aspoň 4 zapísané dni zo 7, nie všetkých 7.')
    expect(weekAverageNote(s(1), 5)).toBe('Cieľ je aspoň 5 zapísaných dní zo 7, nie všetkých 7.')
    expect(weekAverageNote(s(4), 4)).toBeNull()
    expect(weekAverageNote(s(7), 4)).toBeNull()
    expect(weekAverageNote({ loggedDays: 0, avgKcal: null, avgProtein: null, kcalDays: 0, proteinDays: 0 }, 4)).toBeNull() // the empty sentence says enough
  })
  it('sums a day without a target to compare with', () => {
    const t = { kcal: 1240.4, kcalUnknown: false, protein: 82.04, carbs: 0, fat: 0, fiber: 0, entries: 2 }
    expect(dayIntakeText(t, false)).toBe(`Zapísané: 1${NB}240 kcal · 82 g bielkovín`)
    expect(dayIntakeText({ ...t, kcalUnknown: true }, false)).toBe(`Zapísané: 1${NB}240 kcal · chýbajú kcal · 82 g bielkovín`)
    // only entries without calories: never "0 kcal"
    expect(dayIntakeText({ ...t, kcal: 0, kcalUnknown: true }, false)).toBe('Zapísané: kcal neznáme · 82 g bielkovín')
    expect(dayIntakeText(t, true)).toBe('Zapísané: 82 g bielkovín')
  })
  it('the values of a row in the add sheet: calories and protein with its name', () => {
    expect(listValueText({ kcal: 168.4, protein: 30 }, false)).toBe('168 kcal · 30 g bielkovín')
    expect(listValueText({ kcal: null, protein: 30.55 }, false)).toBe('kcal neznáme · 30,6 g bielkovín')
    expect(listValueText({ kcal: 168, protein: 30 }, true)).toBe('30 g bielkovín')
  })
  it('turns errors of the database into Slovak sentences', () => {
    const coded = (code: string, message: string) => Object.assign(new Error(message), { code })
    expect(errorText(coded('not_found', 'Meal m1 does not exist'))).toBe(NOT_FOUND_ERROR) // the shared sentence; its wording is tested in src/ui/errors.test.ts
    expect(errorText(coded('duplicate_name', 'Jedlo s týmto názvom už máš.'))).toBe('Jedlo s týmto názvom už máš.')
    expect(errorText(new Error('Transaction aborted'))).toBe('Zápis sa nepodaril. Skús to znova.')
    expect(errorText('boom')).toBe('Zápis sa nepodaril. Skús to znova.')
    expect(errorText(null)).toBe('Zápis sa nepodaril. Skús to znova.')
  })
  it('describes foods and amounts without NaN or null', () => {
    const rice = { name: 'Omeleta', unit: 'g' as const, state: 'cooked' as const, per100: { kcal: 130, protein: 2.69, carbs: null, fat: 0.28, fiber: null } }
    expect(per100Text(rice, false)).toBe('na 100 g: 130 kcal · 2,7 g bielkovín')
    expect(per100Text({ ...rice, unit: 'ml' }, true)).toBe('na 100 ml: 2,7 g bielkovín')
    expect(foodDetailText(rice, false)).toBe('tepelne upravené · na 100 g: 130 kcal · 2,7 g bielkovín')
    expect(foodDetailText({ ...rice, name: 'Ryža, varená' }, false)).toBe('na 100 g: 130 kcal · 2,7 g bielkovín') // the name says the state
    expect(foodDetailText({ ...rice, state: 'as_sold' }, false)).toBe('na 100 g: 130 kcal · 2,7 g bielkovín')
    expect(amountPreview({ name: 'r', kcal: 325, protein: 6.7, carbs: 69.4, fat: 0.7 }, false, true)).toBe('325 kcal · 6,7 g bielkovín · tuky 0,7 g · sacharidy 69,4 g')
    expect(amountPreview({ name: 'r', kcal: 325, protein: 6.7, fat: 0.7 }, false, true)).toBe('325 kcal · 6,7 g bielkovín · tuky 0,7 g')
    expect(amountPreview({ name: 'r', kcal: 325, protein: 6.7, carbs: 69.4, fat: 0.7 }, true, false)).toBe('6,7 g bielkovín')
    expect(mealSummaryText(2, { kcal: 845, protein: 51 }, false)).toBe('V tomto jedle: 2 položky · 845 kcal · 51 g bielk.')
    expect(mealSummaryText(1, { kcal: 845, protein: 51 }, true)).toBe('V tomto jedle: 1 položka · 51 g bielkovín')
    // the add sheet before its first item: the summary has its place from the start and shows no zeros
    expect(mealSummaryText(0, { kcal: 0, protein: 0 }, false)).toBe('V tomto jedle zatiaľ nič nie je.')
    expect(mealSummaryText(0, { kcal: 0, protein: 0 }, true)).toBe('V tomto jedle zatiaľ nič nie je.')
    expect(copiedMealsText(1)).toBe('Skopírované 1 jedlo')
    expect(copiedMealsText(3)).toBe('Skopírované 3 jedlá')
    expect(copiedMealsText(5)).toBe('Skopírovaných 5 jedál')
  })
  it('never uses an en or em dash', () => {
    const s = { loggedDays: 1, avgKcal: 1, avgProtein: 1, kcalDays: 1, proteinDays: 1 }
    for (const t of [dayTitle('2026-12-19', '2026-12-20'), weekAverageText(s, { kcal: 1, proteinG: 1 }, false), weekAverageNote(s, 4) ?? '', energyProteinText({ kcal: null, protein: 1 }, false), errorText(null)]) expect(t).not.toMatch(DASHES)
  })
  it('describes saved meals and own foods in the settings lists', () => {
    const meal = { items: [{ snapshot: { name: 'a', kcal: 420, protein: 30 } }, { snapshot: { name: 'b', kcal: 300, protein: 14 } }], useCount: 7 }
    expect(savedMealLine(meal, false)).toBe('720 kcal · 44 g bielk. · použité 7 ráz')
    expect(savedMealLine(meal, true)).toBe('44 g bielkovín · použité 7 ráz')
    expect(savedMealLine({ ...meal, useCount: 1 }, false)).toBe('720 kcal · 44 g bielk. · použité 1 raz')
    expect(savedMealLine({ items: [{ snapshot: { name: 'q', kcal: null, protein: 35 } }], useCount: 0 }, false)).toBe('kcal neznáme · 35 g bielk. · zatiaľ nepoužité')
    expect(usedText(3)).toBe('použité 3 razy')
    const food = { unit: 'g' as const, per100: { kcal: 130, protein: 2.69, carbs: 28, fat: 0.3, fiber: null } }
    expect(per100Short(food, false)).toBe('na 100 g: 130 kcal · 2,7 g bielk.')
    expect(per100Short(food, true)).toBe('na 100 g: 2,7 g bielkovín')
  })
  it('prefills the name of a saved meal from the label or the first two items, at most 40 characters', () => {
    expect(savedNameFor('Raňajky', ['Ovsené vločky', 'Tvaroh'])).toBe('Raňajky')
    expect(savedNameFor(undefined, ['Ovsené vločky', 'Tvaroh', 'Banán'])).toBe('Ovsené vločky, Tvaroh')
    expect(savedNameFor('  ', ['Banán'])).toBe('Banán')
    expect(savedNameFor(undefined, [])).toBe('')
    const long = savedNameFor(undefined, ['Kuracie prsia bez kože, pečené na grile', 'Ryža basmati, varená'])
    expect(long.length).toBeLessThanOrEqual(SAVED_NAME_MAX)
    expect(long).toBe('Kuracie prsia bez kože, pečené na grile')
    expect(shorten('Ovsené vločky jemné, Tvaroh polotučný z mlieka', 40)).toBe('Ovsené vločky jemné, Tvaroh polotučný z')
    expect(shorten('abcdefghij', 4)).toBe('abcd')
    expect(shorten('Kuracie prsia, Ryža', 14)).toBe('Kuracie prsia')
  })
})

describe('training and feedback texts (N3)', () => {
  const tm = r.trainingMeals
  it('the advice after a workout, in the form of the person; without a known sex it fixes no gender', () => {
    expect(postWorkoutText({ kind: 'eat', proteinG: 38 }, tm, 'male')).toBe('Ideálne sa najedz do 1 až 2 hodín, napríklad jedlo s približne 38 g bielkovín.')
    expect(postWorkoutText({ kind: 'no_rush' }, tm, 'male')).toBe('S jedlom sa neponáhľaj, bielkoviny si mal pred tréningom.')
    expect(postWorkoutText({ kind: 'no_rush' }, tm, 'female')).toBe('S jedlom sa neponáhľaj, bielkoviny si mala pred tréningom.')
    expect(postWorkoutText({ kind: 'no_rush' }, tm, null)).toBe('S jedlom sa neponáhľaj, bielkoviny máš z jedla pred tréningom.')
    expect(POST_WORKOUT_NOTE).toBe('Je to bežná porcia, nie dávka navyše.')
    expect(POST_WORKOUT_LOGGED).toBe('Jedlo po tréningu zapísané.')
    expect(PRE_WORKOUT_TEXT).toBe('Jedlo so sacharidmi 1 až 3 hodiny vopred môže pomôcť výkonu.')
  })
  it('the hint to spread protein', () => {
    expect(proteinSpreadText(3, 24)).toBe('Bielkoviny ľahšie doplníš, keď ich rozložíš aspoň do 3 jedál, v každom aspoň 24 g.')
  })
  it('what still fits: the list, or why it is empty', () => {
    expect(fitsState({ protein: 60, kcal: 800 }, 2, 5)).toBe('list')
    expect(fitsState({ protein: 60, kcal: 800 }, 0, 0)).toBe('no_history')
    expect(fitsState({ protein: 60, kcal: 800 }, 0, 4)).toBe('none_fit')
    expect(fitsState({ protein: 0, kcal: 0 }, 0, 4)).toBe('met')
    expect(fitsState({ protein: -5, kcal: -100 }, 0, 4)).toBe('met')
    expect(fitsState({ protein: -5, kcal: 600 }, 0, 4)).toBe('protein_met')
    expect(fitsState({ protein: 30, kcal: -50 }, 0, 4)).toBe('energy_met')
    expect(fitsState({ protein: 30, kcal: null }, 0, 4)).toBe('energy_unknown')
    expect(fitsState({ protein: -5, kcal: null }, 0, 4)).toBe('energy_unknown')
    expect(FITS_TEXT.no_history).toBe('Aplikácia zatiaľ nemá z čoho vyberať. Návrhy sa objavia, keď budeš mať zapísaných pár jedál.')
    expect(FITS_TEXT.met).toBe('Dnešný cieľ máš splnený.')
    expect(FITS_TEXT.energy_unknown).toBe('Niektorá položka dnes nemá kalórie, preto aplikácia nevie, čo sa ešte zmestí.')
    // one word for the calories everywhere the person reads it
    for (const s of Object.values(FITS_TEXT)) expect(s).not.toMatch(/nergi/)
  })
  it('the first steps: the open step with its count, and the line to the rest', () => {
    expect(firstStepLabel({ id: 'weigh_3_days', done: false, have: 1, need: 3 })).toBe('Odvážiť sa 3 dni v týždni (1 z 3)') // "z troch" (fromCount)
    expect(firstStepLabel({ id: 'weigh_3_days', done: false, have: 1, need: 4 })).toBe('Odvážiť sa 4 dni v týždni (1 zo 4)')
    expect(firstStepLabel({ id: 'weigh_3_days', done: false, have: 5, need: 3 })).toBe('Odvážiť sa 3 dni v týždni (3 z 3)')
    expect(firstStepLabel({ id: 'weigh_today', done: false })).toBe('Zapísať dnešnú hmotnosť')
    expect(moreStepsText(2, 6)).toBe('Ďalšie kroky (2 zo 6)')
    expect(moreStepsText(1, 4)).toBe('Ďalšie kroky (1 zo 4)')
  })
  it('never uses an en or em dash', () => {
    const all = [postWorkoutText({ kind: 'eat', proteinG: 38 }, tm, 'male'), postWorkoutText({ kind: 'no_rush' }, tm, 'female'), postWorkoutText({ kind: 'no_rush' }, tm, null), POST_WORKOUT_NOTE, POST_WORKOUT_LOGGED, PRE_WORKOUT_TEXT, proteinSpreadText(3, 24), ...Object.values(FITS_TEXT)]
    for (const s of all) expect(s).not.toMatch(DASHES)
  })
})

describe('the voice of the nutrition texts', () => {
  it('the app is "aplikácia" in the third person, never a verb in the first person', () => {
    const FIRST_PERSON = /(?<!\p{L})(ukážem|ukážeme|neviem|nemám|viem|počítam|potrebujem|navrhnem|navrhujem|doplním|doplníme)(?!\p{L})/iu
    const empty = { loggedDays: 0, avgKcal: null, avgProtein: null, kcalDays: 0, proteinDays: 0 }
    const t = { kcal: 3500, proteinG: 190 }
    const profile = profileSentence({ sex: 'female', ageYears: 30, heightCm: 170, weightKg: 65, activityLabel: 'Veľmi aktívny' })
    const all = [profile, noRateText(21), weekAverageText(empty, t, false), weekAverageText({ ...empty, loggedDays: 2 }, t, true), ...Object.values(FITS_TEXT),
      belowFloorText('lose', 1500, false), belowFloorText('gain', 1500, true), undoneText('Banán'), deleteMealQuestion('Obed', 2)]
    for (const s of all) expect(s).not.toMatch(FIRST_PERSON)
    expect(profile).toMatch(/^Aplikácia počíta s týmito údajmi: /)
    expect(noRateText(21)).toContain('aplikácia ukáže')
    expect(FITS_TEXT.energy_unknown).toContain('aplikácia nevie')
  })
})

describe('nutrition texts in English', () => {
  beforeEach(() => setLang('en'))
  afterEach(() => setLang('sk'))
  const tm = r.trainingMeals
  it('days, weights and percents', () => {
    expect(fmtDayMonth('2026-12-20')).toBe('20 Dec')
    expect(fmtDayMonthYear('2027-01-03')).toBe('3 Jan 2027')
    expect(dayTitle('2026-12-20', '2026-12-20')).toBe('Today')
    expect(dayTitle('2026-12-19', '2026-12-20')).toBe('Saturday 19 Dec')
    expect(fmtWeight(81.8)).toBe('81.8 kg')
    expect([0.25, 0.5, -0.75, 1, 0].map(fmtSignedPct)).toEqual(['+0.25', '+0.5', '-0.75', '+1', '0'])
  })
  it('the profile, the target and its calculation', () => {
    const p = { ageYears: 26, heightCm: 198, weightKg: 95, activityLabel: 'Desk job, normal movement and 2 to 4 workouts' }
    expect(profileSentence({ ...p, sex: 'male' })).toBe('The app calculates with this data: male, 26 years old, 198 cm, 95.0 kg, desk job, normal movement and 2 to 4 workouts.')
    expect(profileSentence({ ...p, sex: 'female', hideWeight: true })).toContain('female, 26 years old, 198 cm, current weight, desk job')
    const res = computeTarget(body, 'gain', r)
    if (!res.ok) throw new Error('expected a target')
    expect(perDayText(res.numbers, false)).toBe('3,500 kcal · 190 g protein')
    expect(perDayText(res.numbers, true)).toBe('190 g protein')
    expect(macroLine(res.numbers)).toBe('Fat about 97 g · carbs about 467 g · fibre at least 25 g')
    expect(eatSentence(res.numbers, false)).toBe('Eat about 3,500 kcal and 190 g protein a day. There is no need to hit it exactly, the average over the week is what matters.')
    expect(eatSentence(res.numbers, true)).toMatch(/^Eat about 190 g protein a day\./)
    const b = { numbers: res.numbers, basis: res.basis, proteinGPerKg: res.proteinGPerKg, rules: r }
    expect(breakdownLines(b)).toEqual([
      'Resting expenditure (body at rest): 2,063 kcal', 'Daily expenditure with your activity (× 1.55): 3,197 kcal', 'Adjustment for the goal (× 1.10): 3,500 kcal after rounding',
      'Protein: 2.0 g per kg × 95.0 kg = 190 g', 'Fat: 25% of calories, carbs: the rest',
    ])
    expect(breakdownLines({ ...b, hideWeight: true })[3]).toBe('Protein: 2.0 g per kg of body weight = 190 g')
    expect(goalSummary({ goal: 'gain', ...res.numbers }, false)).toBe('Build muscle · 3,500 kcal · 190 g protein')
    expect(goalRowLabel('maintain')).toBe('Goal: Maintain weight and firm up')
  })
  it('the goals and why one is not available', () => {
    expect(goalSentence('gain', 0.285, false)).toBe('You eat slightly more than you burn. Your weight goes up slowly, by about 0.3 kg a week.')
    expect(goalSentence('lose', -0.475, true)).toBe('You eat slightly less than you burn. Your weight goes down slowly. Higher protein helps to keep muscle.')
    expect(goalSentence('maintain', 0, false)).toBe('You eat about as much as you burn. Your weight stays, you improve through training.')
    expect(loseBlockedText('bmi', 18.5)).toBe('Not available: your weight is low for your height (BMI under 18.5). Talk to a doctor.')
    expect(loseBlockedText('ed', 18.5)).toBe('Not available because of your answer in the first step.')
    expect(blockedTargetText('bmi', 18.5)).toBe('Fat loss is no longer available as a goal. Your weight is already low for your height (BMI under 18.5). Talk to a doctor. Choose maintenance or muscle gain.')
    expect(blockedTargetText('ed', 18.5)).toBe('Fat loss is no longer available as a goal. Choose maintenance or muscle gain.')
    expect(belowFloorText('lose', 1500, false)).toBe('For fat loss the target would come out under 1,500 kcal. The app does not suggest such a target. Choose maintenance or talk to a nutrition professional.')
    expect(belowFloorText('gain', 1500, true)).toBe('For this goal the target would come out too low. The app does not suggest such a target. Talk to a nutrition professional.')
  })
  it('the warnings and ranges of the target', () => {
    expect(targetBelowFloorText(false)).toBe('The target is below the safe limit for your current expenditure. Recalculate it.')
    expect(targetBelowFloorText(true)).toBe('The target needs to be recalculated for your current profile.')
    expect(deficitWarningText(20)).toBe('The target is more than 20% below your daily expenditure. In a large deficit, muscle is harder to keep.')
    expect(manualRangeText({ min: 3200, max: 3850 }, [1.6, 2.2], false)).toBe('You can set calories from 3,200 to 3,850 kcal.')
    expect(manualRangeText({ min: 3200, max: 3850 }, [1.6, 2.2], true)).toBe('You can set protein from 1.6 to 2.2 g per kg of body weight.')
    expect(hiddenWeightText(false)).toBe('Weight is hidden. You can show it in More > Food and goal.')
    expect(hiddenWeightText(true)).toBe('Weight is hidden.')
  })
  it('the rate and the history of targets', () => {
    expect(rateLine({ kgPerWeek: 0.2, pctPerWeek: 0.21, spanDays: 21 }, [0.25, 0.5], 95)).toBe('Pace over the last 3 weeks: +0.2 kg a week (+0.21%). The target is about +0.2 to +0.5 kg a week (+0.25 to +0.5%).')
    expect(rateLine({ kgPerWeek: -0.3, pctPerWeek: -0.32, spanDays: 7 }, null, 95)).toBe('Pace over the last week: -0.3 kg a week (-0.32%).')
    expect(noRateText(21)).toBe('The app will show the pace once your weigh-ins cover at least 3 weeks.')
    const t = { validFrom: '2026-12-20', goal: 'gain' as const, kcal: 3500, proteinG: 190 }
    expect(historyLine({ ...t, reason: 'initial' }, false)).toBe('20 Dec 2026 · Build muscle · 3,500 kcal · 190 g protein · calculation')
    expect(historyLine({ ...t, reason: 'manual' }, true)).toBe('20 Dec 2026 · Build muscle · 190 g protein · manual change')
    expect(historyLine({ ...t, goal: 'lose', reason: 'checkin' }, false, true)).toBe('20 Dec 2026 · Lose fat · weekly check-in')
  })
  it('meals and items', () => {
    expect(energyProteinParts({ kcal: 1240, protein: 38.04 }, false)).toEqual(['1,240 kcal', '38 g protein'])
    expect(energyProteinText({ kcal: null, protein: 24.2 }, false)).toBe('kcal unknown · 24.2 g protein')
    expect(energyProteinText({ kcal: 520, protein: 38 }, true)).toBe('38 g protein')
    expect(listValueText({ kcal: null, protein: 30.55 }, false)).toBe('kcal unknown · 30.6 g protein')
    expect(undoneText('Banana')).toBe('Restored: Banana')
    expect(deleteMealQuestion('Breakfast', 3)).toBe('Delete the meal Breakfast with 3 items?')
    expect(deleteMealQuestion('Lunch', 1)).toBe('Delete the meal Lunch with 1 item?')
    expect(deleteMealQuestion('Lunch', 0)).toBe('Delete the meal Lunch?')
    expect(mealSummaryText(2, { kcal: 845, protein: 51 }, false)).toBe('In this meal: 2 items · 845 kcal · 51 g protein')
    expect(mealSummaryText(1, { kcal: 845, protein: 51 }, true)).toBe('In this meal: 1 item · 51 g protein')
    expect(mealSummaryText(0, { kcal: 0, protein: 0 }, false)).toBe('Nothing in this meal yet.')
    expect(copiedMealsText(1)).toBe('Copied 1 meal')
    expect(copiedMealsText(5)).toBe('Copied 5 meals')
    expect([0, 1, 7].map(usedText)).toEqual(['not used yet', 'used once', 'used 7 times'])
    expect(savedMealLine({ items: [{ snapshot: { name: 'a', kcal: 720, protein: 44 } }], useCount: 7 }, false)).toBe('720 kcal · 44 g protein · used 7 times')
  })
  it('foods and amounts', () => {
    const omelette = { name: 'Omelette', unit: 'g' as const, state: 'cooked' as const, per100: { kcal: 130, protein: 2.69, carbs: null, fat: 0.28, fiber: null } }
    expect(per100Text(omelette, false)).toBe('per 100 g: 130 kcal · 2.7 g protein')
    expect(per100Text({ ...omelette, unit: 'ml' }, true)).toBe('per 100 ml: 2.7 g protein')
    expect(per100Short(omelette, false)).toBe('per 100 g: 130 kcal · 2.7 g protein')
    expect(foodDetailText(omelette, false)).toBe('cooked · per 100 g: 130 kcal · 2.7 g protein')
    expect(amountPreview({ name: 'r', kcal: 325, protein: 6.7, carbs: 69.4, fat: 0.7 }, false, true)).toBe('325 kcal · 6.7 g protein · fat 0.7 g · carbs 69.4 g')
    expect(dayMacroLine({ fat: 41.2, carbs: 150.4, fiber: 12 })).toBe('Fat 41 g · carbs 150 g · fibre 12 g')
  })
  it('the day and the averages', () => {
    const day = { kcal: 1240.4, kcalUnknown: true, protein: 82.04 }
    expect(dayIntakeText({ ...day, kcalUnknown: false }, false)).toBe('Logged: 1,240 kcal · 82 g protein')
    expect(dayIntakeText(day, false)).toBe('Logged: 1,240 kcal · kcal missing · 82 g protein')
    expect(dayIntakeText({ ...day, kcal: 0 }, false)).toBe('Logged: kcal unknown · 82 g protein')
    const s = { loggedDays: 3, avgKcal: 3120.4, avgProtein: 171.6, kcalDays: 3, proteinDays: 3 }, t = { kcal: 3500, proteinG: 190 }
    const empty = { loggedDays: 0, avgKcal: null, avgProtein: null, kcalDays: 0, proteinDays: 0 }
    expect(weekAverageText(s, t, false)).toBe('Average over 7 days: 3,120 of 3,500 kcal · 172 of 190 g protein')
    expect(weekAverageText({ ...s, avgKcal: null }, t, false)).toBe('Average over 7 days: kcal unknown · 172 of 190 g protein')
    expect(weekAverageText(empty, t, false)).toBe('The app will show the 7-day average from tomorrow, today does not count towards it.')
    expect(weekAverageText({ ...empty, loggedDays: 2 }, t, false)).toBe('The app will show the 7-day average after the first fully logged day, today does not count towards it.')
    expect(loggedDaysText(s)).toBe('Logged 3 of 7 days')
    expect(weekAverageNote(s, 4)).toBe('The goal is at least 4 logged days out of 7, not all 7.')
  })
  it('training, the first steps and a failed write', () => {
    expect(postWorkoutText({ kind: 'eat', proteinG: 38 }, tm, 'male')).toBe('Ideally eat within 1 to 2 hours, for example a meal with about 38 g protein.')
    for (const sex of ['male', 'female', null] as const) expect(postWorkoutText({ kind: 'no_rush' }, tm, sex)).toBe('There is no rush to eat, you had protein before the workout.')
    expect(proteinSpreadText(3, 24)).toBe('Protein is easier to reach when you spread it over at least 3 meals, with at least 24 g in each.')
    expect(firstStepLabel({ id: 'weigh_3_days', done: false, have: 1, need: 3 })).toBe('Weigh in on 3 days a week (1 of 3)')
    expect((['target', 'weigh_today', 'first_meal', 'first_saved_meal', 'first_checkin'] as const).map((id) => firstStepLabel({ id, done: false }))).toEqual([
      'Set a target', "Log today's weight", 'Log the first meal', 'Save a meal you eat often', 'See the first weekly check-in',
    ])
    expect(moreStepsText(2, 6)).toBe('More steps (2 of 6)')
    expect(errorText('boom')).toBe('It could not be saved. Try again.')
  })
  it('the constants of a module started in English', async () => {
    vi.resetModules()
    ;(await import('../../core/i18n')).setLang('en')
    const m = await import('./texts')
    expect(m.GOAL_LABEL).toEqual({ gain: 'Build muscle', maintain: 'Maintain weight and firm up', lose: 'Lose fat' })
    expect(m.GOAL_SHORT).toEqual({ gain: 'Muscle gain', maintain: 'Maintenance', lose: 'Fat loss' })
    expect(m.REASON_LABEL).toEqual({ initial: 'calculation', manual: 'manual change', checkin: 'weekly check-in' })
    expect(m.INCOMPLETE_DAY).toEqual({ label: 'Mark day as incomplete', hint: 'An incomplete day does not count towards the averages.' })
    expect([m.KCAL_UNKNOWN, m.KCAL_MISSING, m.UNDONE]).toEqual(['kcal unknown', 'kcal missing', 'Restored.'])
    expect([m.POST_WORKOUT_NOTE, m.POST_WORKOUT_LOGGED, m.PRE_WORKOUT_TEXT]).toEqual(['It is a usual serving, not an extra dose.', 'Meal after workout logged.', 'A meal with carbs 1 to 3 hours before can help performance.'])
    expect(m.FITS_TEXT).toEqual({
      met: "You have met today's target.",
      protein_met: "You have met today's protein. Fill the rest of the calories with whatever you like.",
      energy_met: "You have met today's calories.",
      energy_unknown: 'At least one item today has no calories, so the app cannot tell what still fits.',
      none_fit: 'None of the meals you log often fits in today any more.',
      no_history: 'The app has nothing to choose from yet. Suggestions will appear once you have a few meals logged.',
    })
    vi.resetModules()
  })
})
