// Weight trend: 7-day average, trend line, weekly rate against the goal's band (design doc 13, section 6.4).
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import rulesJson from '../../../data/rules.json'
import { setLang } from '../i18n'
import { addDays } from '../text'
import type { Rules } from '../types'
import { avg7, currentWeight, rateSentence, rateStatus, trendLine, weeklyRate, type WeighIn, weightJump } from './trend'

const t = (rulesJson as unknown as Rules).nutrition.trend

/** Daily weigh-ins from a start day, `days` of them, with the weight given by the index. */
const series = (start: string, days: number, fn: (i: number) => number): WeighIn[] => Array.from({ length: days }, (_, i) => ({ date: addDays(start, i), kg: fn(i) }))
const pairs = (rows: [string, number][]): WeighIn[] => rows.map(([date, kg]) => ({ date, kg }))

/** Narrows a nullable result (fails the test when it is null). */
function some<T>(x: T | null): T {
  if (x == null) throw new Error('expected a value, got null')
  return x
}

describe('7-day average', () => {
  const e = pairs([['2026-12-13', 90], ['2026-12-14', 95], ['2026-12-16', 96], ['2026-12-18', 94], ['2026-12-20', 95]])
  it('the window is 7 days including the end date', () => {
    expect(avg7(e, '2026-12-20', t)).toMatchObject({ kg: 95, n: 4, lowPrecision: false, from: '2026-12-14', to: '2026-12-20' }) // 12-13 is outside
  })
  it('three weigh-ins give a less precise average, fewer give none', () => {
    expect(avg7(e.slice(2), '2026-12-20', t)).toMatchObject({ n: 3, lowPrecision: true })
    expect(avg7(e.slice(3), '2026-12-20', t)).toBeNull()
    expect(avg7([], '2026-12-20', t)).toBeNull()
  })
  it('the window crosses the end of a month and a year', () => {
    const w = series('2026-12-28', 7, (i) => 80 + i) // 12-28 .. 01-03
    expect(avg7(w, '2027-01-03', t)).toMatchObject({ kg: 83, n: 7, from: '2026-12-28', to: '2027-01-03' })
    expect(avg7(w, '2027-01-04', t)).toMatchObject({ n: 6, from: '2026-12-29' })
  })
  it('counts days, not rows: two rows of one day (after a merge import) are one weigh-in, the newest updatedAt wins', () => {
    const dup: WeighIn[] = [
      { date: '2026-12-18', kg: 94, updatedAt: '2026-12-18T07:00:00.000Z' }, { date: '2026-12-19', kg: 90, updatedAt: '2026-12-19T07:00:00.000Z' },
      { date: '2026-12-19', kg: 96, updatedAt: '2026-12-19T08:00:00.000Z' }, { date: '2026-12-20', kg: 95, updatedAt: '2026-12-20T07:00:00.000Z' },
    ]
    expect(avg7(dup, '2026-12-20', t)).toMatchObject({ kg: 95, n: 3, lowPrecision: true })
    expect(avg7(dup.slice(1), '2026-12-20', t)).toBeNull() // two days only, although three rows
    // the order of the rows does not matter
    expect(avg7([...dup].reverse(), '2026-12-20', t)).toMatchObject({ kg: 95, n: 3 })
  })
})

describe('trend line', () => {
  it('starts at the first weigh-in and moves by alpha towards each next one, in date order', () => {
    const rows = [{ date: '2026-12-02', kg: 96 }, { date: '2026-12-01', kg: 95 }, { date: '2026-12-03', kg: 94 }]
    expect(trendLine(rows, 0.1).map((x) => +x.trend.toFixed(3))).toEqual([95, 95.1, 94.99])
    expect(trendLine(rows, 0.1).map((x) => x.date)).toEqual(['2026-12-01', '2026-12-02', '2026-12-03'])
    expect(rows[0].date).toBe('2026-12-02') // the input is not reordered
  })
  it('a single weigh-in is its own trend, no weigh-ins give an empty line', () => {
    expect(trendLine([{ date: '2026-12-01', kg: 95 }], 0.1)).toEqual([{ date: '2026-12-01', kg: 95, trend: 95 }])
    expect(trendLine([], 0.1)).toEqual([])
  })
})

describe('weekly rate', () => {
  // 28 daily weigh-ins from 2026-11-23 rising 0.05 kg a day from 95.0, the last day is 2026-12-20
  const up = series('2026-11-23', 28, (i) => 95 + 0.05 * i)

  it('compares the current average with the one 21 days earlier', () => {
    const rate = some(weeklyRate(up, '2026-12-20', t))
    expect(rate.spanDays).toBe(21)
    expect(rate.kgPerWeek).toBeCloseTo(0.35, 5)
    expect(rate.pctPerWeek).toBeCloseTo((0.35 / 95.15) * 100, 4)
    expect(rate.lowPrecision).toBe(false)
  })
  it('gives nothing with less than 21 days of history', () => {
    expect(weeklyRate(up.slice(8), '2026-12-20', t)).toBeNull() // only 20 days of history
    expect(weeklyRate([{ date: '2026-12-20', kg: 95 }], '2026-12-20', t)).toBeNull()
    expect(weeklyRate([], '2026-12-20', t)).toBeNull()
  })
  it('ignores reference windows that start before the exclusion ends', () => {
    expect(weeklyRate(up, '2026-12-20', t, '2026-11-24')).toBeNull() // the only reference window starts before the exclusion ends
    expect(weeklyRate(up, '2026-12-20', t, '2026-11-23')?.spanDays).toBe(21)
  })
  it('a gap at exactly -21 days moves the reference further back, with a less precise average', () => {
    // 35 daily weigh-ins from 2026-11-16 without the days 2026-11-25..2026-11-29
    const gap = series('2026-11-16', 35, (i) => 95 + 0.05 * i).filter((x) => x.date < '2026-11-25' || x.date > '2026-11-29')
    const rate = some(weeklyRate(gap, '2026-12-20', t))
    expect(rate.spanDays).toBe(22) // the window of 11-22..11-28 has three weigh-ins
    expect(rate.lowPrecision).toBe(true)
  })
  it('gives nothing when no reference exists within the look-back', () => {
    const dense = series('2026-12-14', 7, () => 95)
    expect(weeklyRate(dense, '2026-12-20', t)).toBeNull()
  })
})

describe('rate status', () => {
  it('compares the rate with the band of the goal, ends included', () => {
    expect(rateStatus(0.1, [0.25, 0.5])).toBe('below')
    expect(rateStatus(0.25, [0.25, 0.5])).toBe('in')
    expect(rateStatus(0.5, [0.25, 0.5])).toBe('in')
    expect(rateStatus(0.6, [0.25, 0.5])).toBe('above')
    expect(rateStatus(-1.1, [-0.75, -0.25])).toBe('below')
  })
})

describe('current weight', () => {
  const e = pairs([['2026-12-13', 90], ['2026-12-14', 95], ['2026-12-16', 96], ['2026-12-18', 94], ['2026-12-20', 95]])
  it('is the 7-day average when there is one', () => {
    expect(currentWeight(e, '2026-12-20', t)).toEqual({ kg: 95, source: 'avg7', date: '2026-12-20' })
  })
  it('is the last weigh-in when the average is missing, null without weigh-ins', () => {
    expect(currentWeight([{ date: '2026-12-01', kg: 93.4 }], '2026-12-20', t)).toEqual({ kg: 93.4, source: 'last', date: '2026-12-01' })
    expect(currentWeight([], '2026-12-20', t)).toBeNull()
  })
})

describe('rate sentence for every goal and sign', () => {
  it('gain', () => {
    expect(rateSentence('gain', 'below', 0.1)).toBe('Priberáš pomalšie, než je cieľ.')
    expect(rateSentence('gain', 'below', 0)).toBe('Priberáš pomalšie, než je cieľ.')
    expect(rateSentence('gain', 'below', -0.3)).toBe('Hmotnosť klesá, hoci cieľ je naberanie.')
    expect(rateSentence('gain', 'in', 0.3)).toBe('Tempo sedí s cieľom.')
    expect(rateSentence('gain', 'above', 0.8)).toBe('Priberáš rýchlejšie, než je cieľ.')
  })
  it('maintain', () => {
    expect(rateSentence('maintain', 'below', -0.5)).toBe('Hmotnosť klesá.')
    expect(rateSentence('maintain', 'in', -0.1)).toBe('Hmotnosť sa drží.')
    expect(rateSentence('maintain', 'in', 0.1)).toBe('Hmotnosť sa drží.')
    expect(rateSentence('maintain', 'above', 0.5)).toBe('Hmotnosť rastie.')
  })
  it('lose', () => {
    expect(rateSentence('lose', 'below', -1)).toBe('Chudneš rýchlejšie, než je cieľ.')
    expect(rateSentence('lose', 'below', -1.2)).toBe('Chudneš rýchlejšie, než je cieľ.')
    expect(rateSentence('lose', 'in', -0.5)).toBe('Tempo sedí s cieľom.')
    expect(rateSentence('lose', 'above', -0.1)).toBe('Chudneš pomalšie, než je cieľ.')
    expect(rateSentence('lose', 'above', 0)).toBe('Chudneš pomalšie, než je cieľ.')
    expect(rateSentence('lose', 'above', 0.2)).toBe('Hmotnosť rastie, hoci cieľ je chudnutie.')
  })
})

describe('a new weigh-in far from the last one (a typo guard)', () => {
  it('asks about a value with swapped or missing digits', () => {
    expect(weightJump(28.5, 82.5)).toBe(true)
    expect(weightJump(8.2, 82)).toBe(true)
    expect(weightJump(820, 82)).toBe(true)
  })
  it('lets an ordinary change through, lighter or heavier', () => {
    expect(weightJump(82.6, 82)).toBe(false)
    expect(weightJump(80.9, 82)).toBe(false)
    expect(weightJump(86, 82)).toBe(false)
  })
  it('asks in both directions once the change is large', () => {
    expect(weightJump(92, 82)).toBe(true)
    expect(weightJump(72, 82)).toBe(true)
  })
  it('never asks about the first weigh-in', () => {
    expect(weightJump(82, null)).toBe(false)
    expect(weightJump(82, undefined)).toBe(false)
  })
})

describe('rate sentence in English', () => {
  beforeEach(() => setLang('en'))
  afterEach(() => setLang('sk'))
  it('says how the rate compares to the target, and a weight that moves against the goal as it is', () => {
    expect(rateSentence('gain', 'below', 0.1)).toBe('You are gaining more slowly than the target.')
    expect(rateSentence('gain', 'in', 0.3)).toBe('The pace matches the target.')
    expect(rateSentence('gain', 'above', 0.8)).toBe('You are gaining faster than the target.')
    expect(rateSentence('gain', 'below', -0.3)).toBe('Your weight is falling although the goal is muscle gain.')
    expect(rateSentence('maintain', 'below', -0.5)).toBe('Your weight is falling.')
    expect(rateSentence('maintain', 'in', 0.1)).toBe('Your weight is holding steady.')
    expect(rateSentence('maintain', 'above', 0.5)).toBe('Your weight is rising.')
    expect(rateSentence('lose', 'below', -1)).toBe('You are losing faster than the target.')
    expect(rateSentence('lose', 'in', -0.5)).toBe('The pace matches the target.')
    expect(rateSentence('lose', 'above', -0.1)).toBe('You are losing more slowly than the target.')
    expect(rateSentence('lose', 'above', 0.2)).toBe('Your weight is rising although the goal is fat loss.')
  })
})
