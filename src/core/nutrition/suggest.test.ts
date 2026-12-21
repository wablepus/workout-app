// Suggested items for the add sheet: my meals, foods and quick estimates by use, time of day and recency.
import { describe, expect, it } from 'vitest'
import rulesJson from '../../../data/rules.json'
import type { Rules } from '../types'
import { suggestForNow, whatFits, type Suggestion } from './suggest'
import type { FoodEntry, FoodRef, Meal, SavedMeal } from './types'

const rules = (rulesJson as unknown as Rules).nutrition.suggest
const today = '2026-12-20'
const hours = (at: Record<number, number>): number[] => Array.from({ length: 24 }, (_, h) => at[h] ?? 0)
const saved = (id: string, name: string, useCount: number, h: number[], lastUsedAt: string | null): SavedMeal => ({ id, name, items: [], useCount, lastUsedAt, hours: h, updatedAt: '' })

let n = 0
interface Spec { date: string; time: string; entry: Partial<FoodEntry>; savedMealId?: string }
function build(specs: Spec[]): { entries: FoodEntry[]; meals: Meal[] } {
  const entries: FoodEntry[] = [], meals: Meal[] = []
  for (const s of specs) {
    const id = `m${n++}`
    meals.push({ id, date: s.date, time: s.time, savedMealId: s.savedMealId, updatedAt: '' })
    entries.push({ id: `e${n++}`, date: s.date, mealId: id, kind: 'food', snapshot: { name: 'Jogurt', kcal: 100, protein: 10 }, estimated: false, createdAt: `${s.date}T${s.time}`, updatedAt: '', ...s.entry })
  }
  return { entries, meals }
}
const yog: FoodRef = { source: 'usda', id: 'jogurt' }
const food = (g: number, name = 'Jogurt'): Partial<FoodEntry> => ({ kind: 'food', ref: yog, amount: { grams: g }, snapshot: { name, kcal: g, protein: 10 } })
const base = { savedMeals: [] as SavedMeal[], entries: [] as FoodEntry[], meals: [] as Meal[], hour: 12, today, rules }

describe('saved meals', () => {
  it('score is log2(1 + uses) + hour weight * share in the window + recency bonus, and a meal used at the hour goes first', () => {
    const a = saved('a', 'Obed A', 7, hours({ 12: 7 }), '2026-12-19T12:00:00.000Z')
    const b = saved('b', 'Obed B', 7, hours({ 7: 7 }), '2026-11-10T07:00:00.000Z')
    const r = suggestForNow({ ...base, savedMeals: [b, a] })
    expect(r.map((x) => x.key)).toEqual(['saved:a', 'saved:b'])
    expect(r[0].score).toBeCloseTo(6, 9)
    expect(r[1].score).toBeCloseTo(3, 9)
  })
  it('a never used meal has score 0 but is listed', () => {
    const r = suggestForNow({ ...base, savedMeals: [saved('z', 'Nové', 0, hours({}), null)] })
    expect(r).toHaveLength(1)
    expect(r[0]).toMatchObject({ kind: 'saved', key: 'saved:z', score: 0 })
  })
  it('the medium recency bonus applies up to 30 days', () => {
    const r = suggestForNow({ ...base, savedMeals: [saved('c', 'C', 7, hours({ 7: 7 }), '2026-12-01T07:00:00.000Z')] })
    expect(r[0].score).toBeCloseTo(3.5, 9)
  })
})

describe('foods and quick estimates from the entries', () => {
  it('a food logged 3 times around noon in the last week is one item with the newest amount and snapshot', () => {
    const { entries, meals } = build([
      { date: '2026-12-14', time: '12:00', entry: food(100) },
      { date: '2026-12-16', time: '12:30', entry: food(150) },
      { date: '2026-12-19', time: '13:00', entry: food(200) },
    ])
    const r = suggestForNow({ ...base, entries, meals })
    expect(r).toHaveLength(1)
    expect(r[0]).toMatchObject({ kind: 'food', key: 'food:usda:jogurt', uses: 3, amount: { grams: 200 }, snapshot: { kcal: 200 } })
    expect(r[0].score).toBeCloseTo(5, 9)
  })
  it('a quick estimate with a name is grouped by its normalized name, one without a name is ignored', () => {
    const q = (name: string): Partial<FoodEntry> => ({ kind: 'quick', ref: undefined, snapshot: { name, kcal: 700, protein: 40 }, estimated: true })
    const { entries, meals } = build([
      { date: '2026-12-18', time: '12:00', entry: q('Obed v jedálni') },
      { date: '2026-12-19', time: '12:10', entry: q('obed v jedalni') },
      { date: '2026-12-19', time: '18:00', entry: q('') },
      { date: '2026-12-19', time: '18:30', entry: q('   ') },
    ])
    const r = suggestForNow({ ...base, entries, meals })
    expect(r).toHaveLength(1)
    expect(r[0]).toMatchObject({ kind: 'quick', key: 'quick:obed v jedalni', uses: 2 })
  })
  it('items of a meal made from a saved meal are not counted', () => {
    const { entries, meals } = build([{ date: '2026-12-19', time: '12:00', entry: food(100), savedMealId: 's1' }])
    const kinds = suggestForNow({ ...base, entries, meals, savedMeals: [saved('s1', 'Moje', 0, hours({}), null)] }).map((x) => x.kind)
    expect(kinds).toEqual(['saved'])
  })
  it('a meal linked to a saved meal that exists is not counted; one linked to a deleted saved meal is', () => {
    const { entries, meals } = build([{ date: '2026-12-19', time: '12:00', entry: food(100), savedMealId: 'gone' }])
    expect(suggestForNow({ ...base, entries, meals })).toHaveLength(1)
    const alive = saved('gone', 'Moje', 0, hours({}), null)
    expect(suggestForNow({ ...base, entries, meals, savedMeals: [alive] }).map((x) => x.kind)).toEqual(['saved'])
  })
  it('a use at 23:00 is in the window when the hour is 0 (across midnight)', () => {
    const { entries, meals } = build([{ date: '2026-12-19', time: '23:00', entry: food(100) }])
    const r = suggestForNow({ ...base, entries, meals, hour: 0 })
    expect(r[0].score).toBeCloseTo(1 + 2 + 1, 9)
    expect(suggestForNow({ ...base, entries, meals, hour: 3 })[0].score).toBeCloseTo(1 + 0 + 1, 9)
  })
  it('an entry older than recentDays is ignored', () => {
    const { entries, meals } = build([{ date: '2026-10-01', time: '12:00', entry: food(100) }])
    expect(suggestForNow({ ...base, entries, meals })).toEqual([])
  })
})

describe('result order and size', () => {
  it('returns at most limit items; a tie puts a saved meal before the others, then sorts by name', () => {
    const many = Array.from({ length: 12 }, (_, i) => saved(`s${i}`, `Jedlo ${String(i).padStart(2, '0')}`, 0, hours({}), null))
    const r = suggestForNow({ ...base, savedMeals: many })
    expect(r).toHaveLength(rules.limit)
    expect(r.map((x) => (x.kind === 'saved' ? x.meal.name : ''))[0]).toBe('Jedlo 00')
  })
  it('on equal scores a saved meal precedes a food', () => {
    const { entries, meals } = build([{ date: '2026-12-19', time: '12:00', entry: food(100) }]) // 1 + 2 + 1 = 4
    const s = saved('s', 'Moje', 3, hours({ 12: 3 }), '2026-12-19T12:00:00.000Z') // 2 + 2 + 1 = 5, so raise: use 1 use -> 1 + 2 + 1 = 4
    const eq = { ...s, useCount: 1, hours: hours({ 12: 1 }) }
    const r = suggestForNow({ ...base, entries, meals, savedMeals: [eq] })
    expect(r.map((x) => x.kind)).toEqual(['saved', 'food'])
  })
})

describe('whatFits (R07, docs/02 section 8)', () => {
  const fits = (rulesJson as unknown as Rules).nutrition.fits
  const food = (name: string, protein: number, kcal: number | null, uses: number): Suggestion =>
    ({ kind: 'food', key: `food:usda:${name}`, ref: { source: 'usda', id: name }, snapshot: { name, kcal, protein }, amount: { grams: 100 }, uses, score: 0 })
  const quick = (name: string, protein: number, kcal: number | null, uses: number): Suggestion => ({ kind: 'quick', key: `quick:${name}`, snapshot: { name, kcal, protein }, uses, score: 0 })
  const tvaroh = food('tvaroh', 30, 170, 5)
  const kura: Suggestion = { kind: 'saved', key: 'saved:kura', score: 9, meal: { id: 'kura', name: 'Kura s ryžou', useCount: 1, lastUsedAt: null, hours: [], updatedAt: '', items: [{ snapshot: { name: 'kura', kcal: 420, protein: 38 } }, { snapshot: { name: 'ryža', kcal: 300, protein: 6 } }] } }
  const pizza = quick('pizza', 35, 900, 3)
  const unknown = quick('obed vonku', 40, null, 9)
  const remaining = { protein: 60, kcal: 800 }
  const names = (xs: Suggestion[]) => xs.map((x) => (x.kind === 'saved' ? x.meal.name : x.snapshot.name))

  it('scores protein against what remains, leaves out what overshoots the energy by more than 10 % and what has no energy', () => {
    const out = whatFits({ candidates: [tvaroh, pizza, unknown, kura], remaining, rules: fits })
    expect(names(out)).toEqual(['Kura s ryžou', 'tvaroh'])
    expect(out[0].score).toBeCloseTo(44 / 60 + 0.1 * (1 / 5), 9) // 0.733 + 0.02 = 0.753
    expect(out[1].score).toBeCloseTo(0.5 - 0 + 0.1, 9) // 0.6
  })
  it('a saved meal is the sum of its items (one serving)', () => {
    expect(whatFits({ candidates: [kura], remaining: { protein: 100, kcal: 1000 }, rules: fits })[0].score).toBeCloseTo(0.44 + 0.02, 9)
  })
  it('an overshoot of exactly 10 % stays with a lower score', () => {
    const out = whatFits({ candidates: [quick('cestoviny', 40, 880, 0)], remaining, rules: fits })
    expect(out).toHaveLength(1)
    expect(out[0].score).toBeCloseTo(40 / 60 - 80 / 800, 9)
    expect(whatFits({ candidates: [quick('cestoviny', 40, 881, 0)], remaining, rules: fits })).toEqual([])
  })
  it('protein above what remains counts only up to it; the frequency bonus stops at 5 uses', () => {
    expect(whatFits({ candidates: [quick('steak', 90, 500, 20)], remaining, rules: fits })[0].score).toBeCloseTo(1 + 0.1, 9)
  })
  it('returns at most 5 items, best first', () => {
    const many = Array.from({ length: 8 }, (_, k) => quick(`x${k}`, 10 + k, 100, 0))
    const out = whatFits({ candidates: many, remaining, rules: fits })
    expect(out).toHaveLength(fits.max)
    expect(names(out)).toEqual(['x7', 'x6', 'x5', 'x4', 'x3'])
  })
  it('nothing when the energy of the day is unknown or nothing remains', () => {
    expect(whatFits({ candidates: [tvaroh], remaining: { protein: 60, kcal: null }, rules: fits })).toEqual([])
    expect(whatFits({ candidates: [tvaroh], remaining: { protein: 0, kcal: 800 }, rules: fits })).toEqual([])
    expect(whatFits({ candidates: [tvaroh], remaining: { protein: 60, kcal: 0 }, rules: fits })).toEqual([])
    expect(whatFits({ candidates: [tvaroh], remaining: { protein: -5, kcal: -100 }, rules: fits })).toEqual([])
  })
  it('the input is not changed', () => {
    const list = [tvaroh, kura]
    whatFits({ candidates: list, remaining, rules: fits })
    expect(list).toEqual([tvaroh, kura])
    expect(tvaroh.score).toBe(0)
  })
})
