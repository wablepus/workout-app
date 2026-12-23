// Default meal name by the time of day, labels of meals around a workout and the advice before and after it (design doc 13, section 6.6).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import rulesJson from '../../../data/rules.json'
import { setLang } from '../i18n'
import type { Rules } from '../types'
import { afterEnd, hourOf, manualLabel, mealDateTime, mealDisplayName, mealName, nowTime, postWorkoutAdvice, preWorkoutHint, TRAINING_LABEL, trainingLabel, type SessionTimes } from './mealContext'

const r = (rulesJson as unknown as Rules).nutrition
const b = r.mealNames.bounds

describe('mealName', () => {
  it.each([
    ['07:40', 'Raňajky'], ['10:00', 'Desiata'], ['11:29', 'Desiata'], ['12:15', 'Obed'], ['16:00', 'Olovrant'],
    ['19:40', 'Večera'], ['23:10', 'Pred spaním'], ['02:30', 'Pred spaním'], ['04:00', 'Raňajky'], ['03:59', 'Pred spaním'],
  ])('%s is %s', (time, name) => {
    expect(mealName(time, b)).toBe(name)
  })
})

describe('the shown name of a meal', () => {
  const ctx = { bounds: b }
  it('is the manual label, else the name by the time', () => {
    expect(mealDisplayName({ time: '12:15', label: 'Kura s ryžou' }, ctx)).toBe('Kura s ryžou')
    expect(mealDisplayName({ time: '12:15' }, ctx)).toBe('Obed')
    expect(mealDisplayName({ time: '02:30', label: '' }, ctx)).toBe('Pred spaním')
  })
  it('manualLabel: an empty text or the name by the time clears the manual label, anything else is kept trimmed', () => {
    expect(manualLabel('  Kura s ryžou ', '12:15', ctx)).toBe('Kura s ryžou')
    expect(manualLabel('', '12:15', ctx)).toBeNull()
    expect(manualLabel('   ', '12:15', ctx)).toBeNull()
    expect(manualLabel('Obed', '12:15', ctx)).toBeNull()
    expect(manualLabel(' Obed ', '12:15', ctx)).toBeNull()
    expect(manualLabel('Obed', '19:40', ctx)).toBe('Obed') // at 19:40 the name by the time is Večera
  })
})

describe('nowTime', () => {
  it('is the local time "HH:MM" with leading zeros', () => {
    expect(nowTime(new Date(2026, 11, 21, 0, 1))).toBe('00:01')
    expect(nowTime(new Date(2026, 11, 20, 23, 55, 59))).toBe('23:55')
    expect(nowTime(new Date(2026, 6, 1, 9, 5))).toBe('09:05')
  })
  it('defaults to now', () => {
    expect(nowTime()).toMatch(/^([01]\d|2[0-3]):[0-5]\d$/)
  })
})

/** ISO timestamp (UTC) of a local date and time, as a workout stores it. */
const local = (date: string, time: string): string => {
  const [y, m, d] = date.split('-').map(Number), [hh, mm] = time.split(':').map(Number)
  return new Date(y, m - 1, d, hh, mm).toISOString()
}

describe('hourOf', () => {
  it('the hour of a time "HH:MM", 0 to 23 also for a broken value', () => {
    expect(hourOf('07:40')).toBe(7)
    expect(hourOf('23:59')).toBe(23)
    expect(hourOf('00:00')).toBe(0)
    expect(hourOf('')).toBe(0)
    expect(hourOf('99:00')).toBe(23)
  })
})

describe('mealDateTime', () => {
  it('is the local date and time', () => {
    const d = mealDateTime('2026-12-20', '18:05')
    expect([d.getFullYear(), d.getMonth() + 1, d.getDate(), d.getHours(), d.getMinutes()]).toEqual([2026, 12, 20, 18, 5])
  })
  it('is a local time in summer too (the zone offset differs)', () => {
    expect(mealDateTime('2026-07-01', '00:30').toISOString()).toBe('2026-06-30T22:30:00.000Z')
    expect(mealDateTime('2026-12-01', '00:30').toISOString()).toBe('2026-11-30T23:30:00.000Z')
  })
})

describe('trainingLabel', () => {
  const tm = r.trainingMeals
  const s: SessionTimes = { startedAt: local('2026-12-20', '18:00'), endedAt: local('2026-12-20', '19:10') }
  const at = (time: string, date = '2026-12-20', sessions = [s]) => trainingLabel({ date, time }, sessions, tm)

  it.each([
    ['15:00', 'pre'], ['14:59', null], ['17:59', 'pre'], ['18:00', null], ['18:30', null], ['19:09', null], ['19:10', 'post'], ['19:11', 'post'], ['21:10', 'post'], ['21:11', null],
  ])('a meal at %s is %s', (time, label) => {
    expect(at(time)).toBe(label)
  })

  it('meal times have minutes only: a meal logged in the minute the workout ended (seconds after the end) is after it', () => {
    // the summary opens the add sheet right after the end, so its meal usually carries the minute of the end
    const ended: SessionTimes = { startedAt: local('2026-12-20', '18:00'), endedAt: new Date(2026, 11, 20, 19, 10, 45).toISOString() }
    expect(at('19:10', '2026-12-20', [ended])).toBe('post')
    expect(at('19:09', '2026-12-20', [ended])).toBeNull()
    expect(at('21:10', '2026-12-20', [ended])).toBe('post')
    expect(at('21:11', '2026-12-20', [ended])).toBeNull()
    expect(afterEnd({ date: '2026-12-20', time: '19:10' }, ended.endedAt as string)).toBe(true)
    expect(afterEnd({ date: '2026-12-20', time: '19:09' }, ended.endedAt as string)).toBe(false)
  })

  it('the minute of the start belongs to the workout: a meal in it is not before it', () => {
    const started: SessionTimes = { startedAt: new Date(2026, 11, 20, 18, 0, 30).toISOString(), endedAt: local('2026-12-20', '19:10') }
    expect(at('18:00', '2026-12-20', [started])).toBeNull()
    expect(at('17:59', '2026-12-20', [started])).toBe('pre')
  })

  it('a workout across midnight: the label follows the real times, not the dates', () => {
    const night: SessionTimes = { startedAt: local('2026-12-20', '23:30'), endedAt: local('2026-12-21', '00:40') }
    expect(at('01:00', '2026-12-21', [night])).toBe('post')
    expect(at('21:00', '2026-12-20', [night])).toBe('pre')
    expect(at('01:00', '2026-12-20', [night])).toBeNull() // the night before is far from the workout
  })

  it('a running workout (no end yet): a meal before it is pre, a meal after its start has no label', () => {
    const running: SessionTimes = { startedAt: local('2026-12-20', '18:00') }
    expect(at('16:00', '2026-12-20', [running])).toBe('pre')
    expect(at('18:20', '2026-12-20', [running])).toBeNull()
    expect(at('20:00', '2026-12-20', [running])).toBeNull()
  })

  it('post wins over pre when a meal lies between two workouts', () => {
    const morning: SessionTimes = { startedAt: local('2026-12-20', '08:00'), endedAt: local('2026-12-20', '09:00') }
    const noon: SessionTimes = { startedAt: local('2026-12-20', '12:00'), endedAt: local('2026-12-20', '13:00') }
    expect(at('10:00', '2026-12-20', [noon, morning])).toBe('post')
    expect(at('11:30', '2026-12-20', [morning, noon])).toBe('pre')
  })

  it('no workouts, no label', () => {
    expect(at('18:00', '2026-12-20', [])).toBeNull()
  })

  it('the labels in words', () => {
    expect(TRAINING_LABEL).toEqual({ pre: 'pred tréningom', post: 'po tréningu' })
  })
})

describe('postWorkoutAdvice (95 kg)', () => {
  const session: SessionTimes = { startedAt: local('2026-12-20', '18:00'), endedAt: local('2026-12-20', '19:10') }
  const meal = (time: string, protein: number, date = '2026-12-20') => ({ date, time, protein })
  const advice = (meals: { date: string; time: string; protein: number }[]) => postWorkoutAdvice({ session, meals, weightKg: 95, r })

  it('a meal with enough protein within 3 hours before the start: no rush', () => {
    expect(advice([meal('16:30', 30)])).toEqual({ kind: 'no_rush' })
  })
  it('a meal with too little protein (under 0.25 g/kg = 23.75 g): eat a usual portion of 0.4 g/kg', () => {
    expect(advice([meal('16:30', 20)])).toEqual({ kind: 'eat', proteinG: 38 })
  })
  it('a meal outside the window, or no meals: eat', () => {
    expect(advice([meal('14:00', 40)])).toEqual({ kind: 'eat', proteinG: 38 })
    expect(advice([])).toEqual({ kind: 'eat', proteinG: 38 })
  })
  it('the window is [start - 3 h, start): exactly 3 hours before counts, a meal during the workout does not', () => {
    expect(advice([meal('15:00', 30)]).kind).toBe('no_rush')
    expect(advice([meal('18:00', 30)]).kind).toBe('eat')
    expect(advice([meal('18:30', 30)]).kind).toBe('eat')
  })
  it('exactly 0.25 g/kg is enough', () => {
    expect(postWorkoutAdvice({ session, meals: [meal('17:00', 25)], weightKg: 100, r })).toEqual({ kind: 'no_rush' })
  })
})

describe('preWorkoutHint', () => {
  const now = new Date(2026, 11, 20, 18, 0)
  const hoursAgo = (h: number): Date => new Date(now.getTime() - h * 3_600_000)
  const hint = (over: Partial<Parameters<typeof preWorkoutHint>[0]> = {}) =>
    preWorkoutHint({ estimateMin: 60, lastMealAt: hoursAgo(10), now, mode: 'full', r: r.trainingMeals, ...over })

  it('a workout over 45 minutes and the last meal 8 to 24 hours ago: shown', () => {
    expect(hint()).toBe(true)
    expect(hint({ mode: 'light' })).toBe(true)
  })
  it('45 minutes or less: not shown', () => {
    expect(hint({ estimateMin: 45 })).toBe(false)
    expect(hint({ estimateMin: 46 })).toBe(true)
  })
  it('the age of the last meal: 8 and 24 hours count, 7 and 25 do not', () => {
    expect(hint({ lastMealAt: hoursAgo(7) })).toBe(false)
    expect(hint({ lastMealAt: hoursAgo(8) })).toBe(true)
    expect(hint({ lastMealAt: hoursAgo(24) })).toBe(true)
    expect(hint({ lastMealAt: hoursAgo(25) })).toBe(false)
  })
  it('no meal logged, or only weight is tracked: not shown', () => {
    expect(hint({ lastMealAt: null })).toBe(false)
    expect(hint({ mode: 'weight_only' })).toBe(false)
  })
})

describe('meal names in English', () => {
  const ctx = { bounds: b }
  beforeEach(() => setLang('en'))
  afterEach(() => setLang('sk'))
  it.each([
    ['07:40', 'Breakfast'], ['10:00', 'Morning snack'], ['12:15', b[2].nameEn], ['16:00', b[3].nameEn], ['19:40', b[4].nameEn], ['02:30', b[5].nameEn],
  ])('%s is %s', (time, name) => {
    expect(name).toBeTruthy()
    expect(mealName(time, b)).toBe(name)
  })
  it('the own name of a meal stays as it was written; a bound without an English name keeps its Slovak one', () => {
    expect(mealDisplayName({ time: '07:40', label: 'Kura s ryžou' }, ctx)).toBe('Kura s ryžou')
    expect(mealDisplayName({ time: '07:40' }, ctx)).toBe('Breakfast')
    expect(mealName('12:00', [{ from: '04:00', name: 'Obed' }])).toBe('Obed')
  })
  it('manualLabel: the English name by the time clears the manual label', () => {
    expect(manualLabel(' Breakfast ', '07:40', ctx)).toBeNull()
    expect(manualLabel('Breakfast', '19:40', ctx)).toBe('Breakfast')
  })
  it('the labels around a workout (a module started in English)', async () => {
    vi.resetModules()
    ;(await import('../i18n')).setLang('en')
    expect((await import('./mealContext')).TRAINING_LABEL).toEqual({ pre: 'before workout', post: 'after workout' })
    vi.resetModules()
  })
})
