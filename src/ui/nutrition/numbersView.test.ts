import { describe, expect, it } from 'vitest'
import { intakeNumbers, weekNumbers } from './numbersView'

const NB = '\u00a0'
const t = { kcal: 1240.4, kcalUnknown: false, protein: 82.4, carbs: 0, fat: 0, fiber: 0, entries: 2 }
const target = { kcal: 3500, proteinG: 190 }

describe('the large numbers of the day', () => {
  it('energy and protein against the target', () => {
    const v = intakeNumbers(t, target, false)
    expect(v.items).toEqual([
      { id: 'kcal', label: 'Kalórie', value: `1${NB}240`, unit: 'kcal', of: `z 3${NB}500 kcal`, note: null, pct: (1240.4 / 3500) * 100 },
      { id: 'protein', label: 'Bielkoviny', value: '82', unit: 'g', of: 'zo 190 g', note: null, pct: (82.4 / 190) * 100 },
    ])
    expect(v.sr).toBe(`Kalórie: 1${NB}240 z 3${NB}500 kcal. Bielkoviny: 82 zo 190 g.`)
  })
  it('hidden calories leave no trace of energy, neither on screen nor for a screen reader', () => {
    for (const v of [intakeNumbers(t, target, true), intakeNumbers(t, null, true), intakeNumbers({ ...t, kcalUnknown: true }, target, true)]) {
      expect(v.items.map((i) => i.id)).toEqual(['protein'])
      expect(JSON.stringify(v)).not.toMatch(/kcal|Kalórie|kalórie/)
    }
  })
  it('missing calories say so, an unknown day is never "0 kcal"', () => {
    const some = intakeNumbers({ ...t, kcalUnknown: true }, target, false)
    expect(some.items[0]).toMatchObject({ value: `1${NB}240`, note: 'chýbajú kcal' })
    expect(some.sr).toContain('niektorá položka nemá kalórie')
    const none = intakeNumbers({ ...t, kcal: 0, kcalUnknown: true }, target, false)
    expect(none.items[0]).toMatchObject({ value: 'neznáme', unit: null, of: `cieľ 3${NB}500 kcal`, note: null, pct: 0 })
    expect(none.sr).toContain(`Kalórie: neznáme, cieľ 3${NB}500 kcal`)
  })
  it('without a target only what was logged: no bar and nothing to compare with', () => {
    const v = intakeNumbers(t, null, false)
    expect(v.items.map((i) => [i.of, i.pct])).toEqual([[null, null], [null, null]])
    expect(v.sr).toBe(`Zapísané: 1${NB}240 kcal · 82 g bielkovín`)
  })
  it('the bar stays between 0 and 100 %, also with a zero target', () => {
    expect(intakeNumbers({ ...t, kcal: 9000 }, target, false).items[0].pct).toBe(100)
    expect(intakeNumbers(t, { kcal: 0, proteinG: 0 }, false).items.map((i) => i.pct)).toEqual([0, 0])
  })
})

describe('the averages of the week', () => {
  const s = { loggedDays: 5, avgKcal: 3120, avgProtein: 172, kcalDays: 5, proteinDays: 5 }
  it('two pairs of number and label against the target, without bars (the screen says above them that they are an average per day)', () => {
    const v = weekNumbers(s, target, false)
    expect(v?.items).toEqual([
      { id: 'kcal', label: 'Kalórie', value: `3${NB}120`, unit: 'kcal', of: `z 3${NB}500 kcal`, note: null, pct: null },
      { id: 'protein', label: 'Bielkoviny', value: '172', unit: 'g', of: 'zo 190 g', note: null, pct: null },
    ])
    expect(v?.sr).toBe(`Priemer za 7 dní: 3${NB}120 z 3${NB}500 kcal · 172 zo 190 g bielkovín`)
  })
  it('only protein with hidden calories; an unknown energy says so; no day to average gives nothing', () => {
    const hidden = weekNumbers(s, target, true)
    expect(hidden?.items.map((i) => i.id)).toEqual(['protein'])
    expect(JSON.stringify(hidden)).not.toMatch(/kcal|Kalórie/)
    expect(weekNumbers({ ...s, avgKcal: null }, target, false)?.items[0]).toMatchObject({ value: 'neznáme', unit: null, of: `cieľ 3${NB}500 kcal` })
    expect(weekNumbers({ ...s, avgProtein: null, avgKcal: null }, target, false)).toBeNull()
  })
})
