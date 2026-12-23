// Intake of a day and a week: totals, what remains against the target, the sentence for it, weekly averages.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import rulesJson from '../../../data/rules.json'
import { setLang } from '../i18n'
import type { Rules } from '../types'
import { proteinSpreadHint, remaining, remainingText, spreadHintFrom, summarizeDays, totals, weekStats, type DaySummary } from './intake'
import type { FoodEntry, FoodSnapshot } from './types'

let n = 0
const e = (kcal: number | null, protein: number, extra: Partial<FoodSnapshot> = {}): FoodEntry => ({
  id: `e${n++}`, date: '2026-12-20', mealId: 'm1', kind: 'quick', snapshot: { name: 'x', kcal, protein, ...extra }, estimated: true, createdAt: '', updatedAt: '',
})
const T = { kcal: 3500, proteinG: 190, fatG: 97, carbsG: 467, fiberG: 25 }

describe('totals', () => {
  it('sums the values of the entries', () => {
    expect(totals([e(520, 38, { carbs: 60, fat: 12, fiber: 8 }), e(720, 44)])).toEqual({ kcal: 1240, kcalUnknown: false, protein: 82, carbs: 60, fat: 12, fiber: 8, entries: 2 })
  })
  it('an entry without kcal makes the energy unknown but its protein still counts; known kcal are kept', () => {
    expect(totals([e(520, 38), e(null, 30)])).toMatchObject({ kcal: 520, kcalUnknown: true, protein: 68 })
  })
  it('an empty day is all zero and not unknown', () => {
    expect(totals([])).toMatchObject({ kcal: 0, kcalUnknown: false, protein: 0, entries: 0 })
  })
  it('does not leave floating point noise in decimal sums', () => {
    expect(totals([e(1, 0.1), e(1, 0.2)]).protein).toBe(0.3)
  })
})

describe('remaining', () => {
  it('is the target minus the totals; negative means above the target', () => {
    expect(remaining(T, totals([e(1240, 82)]))).toEqual({ protein: 108, kcal: 2260 })
    expect(remaining(T, totals([e(4000, 200)]))).toEqual({ protein: -10, kcal: -500 })
  })
  it('energy is null when the energy of the day is unknown', () => {
    expect(remaining(T, totals([e(null, 30)])).kcal).toBeNull()
  })
})

describe('remainingText', () => {
  it('both remain', () => {
    expect(remainingText({ protein: 108, kcal: 2260 }, false)).toBe('Zostáva 108 g bielkovín a 2\u00a0260 kcal.')
  })
  it('protein remains and the energy is above the target', () => {
    expect(remainingText({ protein: 20, kcal: -150 }, false)).toBe('Zostáva 20 g bielkovín. Kalórie sú o 150 kcal nad cieľom.')
  })
  it('protein is done and energy remains', () => {
    expect(remainingText({ protein: -5, kcal: 400 }, false)).toBe('Bielkoviny máš splnené. Zostáva 400 kcal.')
  })
  it('both are done', () => {
    expect(remainingText({ protein: 0, kcal: -150 }, false)).toBe('Bielkoviny máš splnené. Kalórie sú o 150 kcal nad cieľom.')
  })
  it('exactly on the energy target', () => {
    expect(remainingText({ protein: 0, kcal: 0 }, false)).toBe('Bielkoviny máš splnené. Kalórie sú presne na cieli.')
  })
  it('unknown calories say why the rest is not known (one word for it: kalórie, never energia)', () => {
    expect(remainingText({ protein: 20, kcal: null }, false)).toBe('Zostáva 20 g bielkovín. Niektorá položka nemá kalórie, preto zvyšok kalórií nie je známy.')
    expect(remainingText({ protein: -3, kcal: null }, false)).toBe('Bielkoviny máš splnené. Niektorá položka nemá kalórie, preto zvyšok kalórií nie je známy.')
    for (const r of [{ protein: 5, kcal: 5 }, { protein: -5, kcal: -5 }, { protein: 0, kcal: 0 }, { protein: 5, kcal: null }]) expect(remainingText(r, false)).not.toMatch(/nergi/)
  })
  it('hidden calories give only the protein sentence', () => {
    expect(remainingText({ protein: 108, kcal: 2260 }, true)).toBe('Zostáva 108 g bielkovín.')
    expect(remainingText({ protein: -1, kcal: -150 }, true)).toBe('Bielkoviny máš splnené.')
    expect(remainingText({ protein: 20, kcal: null }, true)).toBe('Zostáva 20 g bielkovín.')
  })
  it('rounds to whole numbers', () => {
    expect(remainingText({ protein: 107.6, kcal: 2259.7 }, false)).toBe('Zostáva 108 g bielkovín a 2\u00a0260 kcal.')
  })
  it('never contains an en dash or an em dash', () => {
    for (const r of [{ protein: 5, kcal: 5 }, { protein: -5, kcal: -5 }, { protein: 0, kcal: 0 }, { protein: 5, kcal: null }]) expect(remainingText(r, false)).not.toMatch(/[\u2013\u2014]/)
  })
})

describe('weekStats', () => {
  const day = (date: string, entries: FoodEntry[], incomplete = false): DaySummary => ({ date, totals: totals(entries), incomplete })
  const d1 = day('2026-12-14', [e(3000, 180)])
  const d2 = day('2026-12-15', [e(3400, 200)], true)
  const d3 = day('2026-12-16', [e(null, 150)])
  const d4 = day('2026-12-17', [])
  it('an incomplete day leaves both averages, a day with unknown energy leaves only the energy average', () => {
    expect(weekStats([d1, d2, d3, d4])).toEqual({ loggedDays: 3, avgKcal: 3000, avgProtein: 165, kcalDays: 1, proteinDays: 2 })
  })
  it('no usable days give null averages', () => {
    expect(weekStats([d4])).toEqual({ loggedDays: 0, avgKcal: null, avgProtein: null, kcalDays: 0, proteinDays: 0 })
    expect(weekStats([])).toEqual({ loggedDays: 0, avgKcal: null, avgProtein: null, kcalDays: 0, proteinDays: 0 })
  })
})

describe('summarizeDays', () => {
  it('one summary per day of the range (both ends included, oldest first), empty days included, the incomplete flag per day', () => {
    const entries = [{ ...e(500, 30), date: '2026-12-18' }, { ...e(null, 20), date: '2026-12-20' }, { ...e(700, 40), date: '2026-12-20' }, { ...e(900, 50), date: '2026-12-21' }]
    const days = summarizeDays('2026-12-18', '2026-12-20', entries, [{ date: '2026-12-20', incomplete: true }])
    expect(days.map((d) => [d.date, d.totals.entries, d.totals.kcal, d.totals.kcalUnknown, d.incomplete])).toEqual([
      ['2026-12-18', 1, 500, false, false], ['2026-12-19', 0, 0, false, false], ['2026-12-20', 2, 700, true, true],
    ])
  })
  it('an empty range (from after to) has no days', () => {
    expect(summarizeDays('2026-12-21', '2026-12-20', [], [])).toEqual([])
  })
})

describe('proteinSpreadHint (95 kg)', () => {
  const r = (rulesJson as unknown as Rules).nutrition
  const hint = (meals: number[], remainingProtein: number, time = '18:00') => proteinSpreadHint({ meals: meals.map((protein) => ({ protein })), remainingProtein, weightKg: 95, time, r })
  it('only from the afternoon on (the start of "Olovrant" in the meal names, 14:30): in the morning a low protein is no news', () => {
    expect(hint([30, 10], 100, '14:29').show).toBe(false)
    expect(hint([30, 10], 100, '14:30').show).toBe(true)
    expect(hint([30, 10], 100, '23:59').show).toBe(true)
  })
  it('fewer than 3 meals with at least 0.25 g/kg (23.75 g) and much protein left: shown, with 24 g a meal', () => {
    expect(hint([30, 10], 100)).toEqual({ show: true, perMealG: 24 })
  })
  it('three meals with enough protein: not shown', () => {
    expect(hint([30, 30, 30], 100)).toEqual({ show: false, perMealG: 24 })
  })
  it('less left than 2 usual meals (2 x 0.4 g/kg = 76 g): not shown', () => {
    expect(hint([30, 10], 60).show).toBe(false)
    expect(hint([30, 10], 76).show).toBe(true)
  })
  it('no meal yet: not shown', () => {
    expect(hint([], 190).show).toBe(false)
  })
})

describe('remainingText in English', () => {
  beforeEach(() => setLang('en'))
  afterEach(() => setLang('sk'))
  it('what is left of the protein and the calories', () => {
    expect(remainingText({ protein: 108, kcal: 2260 }, false)).toBe('108 g protein and 2,260 kcal left.')
    expect(remainingText({ protein: 20, kcal: -150 }, false)).toBe('20 g protein left. Calories are 150 kcal over the target.')
    expect(remainingText({ protein: -5, kcal: 400 }, false)).toBe('Protein target met. 400 kcal left.')
    expect(remainingText({ protein: 0, kcal: 0 }, false)).toBe('Protein target met. Calories are exactly on target.')
    expect(remainingText({ protein: 20, kcal: null }, false)).toBe('20 g protein left. At least one item has no calories, so the calories left are not known.')
  })
  it('hidden calories give only the protein sentence', () => {
    expect(remainingText({ protein: 108, kcal: 2260 }, true)).toBe('108 g protein left.')
    expect(remainingText({ protein: -1, kcal: -150 }, true)).toBe('Protein target met.')
  })
})

describe('the start of the protein hint', () => {
  beforeEach(() => setLang('en'))
  afterEach(() => setLang('sk'))
  it('does not depend on the language', () => {
    expect(spreadHintFrom((rulesJson as unknown as Rules).nutrition)).toBe('14:30')
  })
})
