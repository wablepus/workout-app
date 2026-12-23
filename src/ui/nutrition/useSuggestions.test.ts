// The suggested items of the add sheet and of "Čo sa ešte zmestí" come from one filter.
import { describe, expect, it } from 'vitest'
import { QUICK_NAME } from '../../core/nutrition/foods'
import type { Suggestion } from '../../core/nutrition/suggest'
import { visibleSuggestions } from './useSuggestions'

const quick = (name: string): Suggestion => ({ kind: 'quick', key: `quick:${name}`, snapshot: { name, kcal: 500, protein: 30 }, uses: 2, score: 1 })
const food: Suggestion = { kind: 'food', key: 'food:usda:1', ref: { source: 'usda', id: '1' }, snapshot: { name: 'Tvaroh', kcal: 170, protein: 30 }, amount: { grams: 250 }, uses: 3, score: 2 }

describe('visibleSuggestions', () => {
  it('leaves out estimates logged without a name (any case and diacritics) and keeps the order', () => {
    expect(visibleSuggestions([food, quick(QUICK_NAME), quick(QUICK_NAME.toUpperCase()), quick('Obed v jedálni')], false).map((s) => s.key)).toEqual(['food:usda:1', 'quick:Obed v jedálni'])
  })
  it('the lighter mode logs without the food database: no foods', () => {
    expect(visibleSuggestions([food, quick('Obed v jedálni')], true).map((s) => s.kind)).toEqual(['quick'])
  })
})

it('leaves out an estimate without a name whichever language it was logged in', () => {
  expect(visibleSuggestions([quick('Rýchly odhad'), quick('Quick estimate'), quick('Lunch')], false).map((s) => s.key)).toEqual(['quick:Lunch'])
})
