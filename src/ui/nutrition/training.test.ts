// Meals and workouts on the screens (design doc 13, section 6.6): which sessions label meals, the row "Po tréningu" of today,
// the state of the card after a workout and the last meal before a workout.
import { describe, expect, it } from 'vitest'
import rulesJson from '../../../data/rules.json'
import { CORRECTIVE_FOCUS } from '../../core/generator'
import { mealDateTime } from '../../core/nutrition/mealContext'
import type { Rules } from '../../core/types'
import { lastMealAt, postWorkoutRow, postWorkoutState, sessionTimes, type SessionRow } from './training'

const r = (rulesJson as unknown as Rules).nutrition
const local = (date: string, time: string): string => mealDateTime(date, time).toISOString()
const row = (o: Partial<SessionRow> = {}): SessionRow => ({ date: '2026-12-20', status: 'done', focus: 'full', startedAt: local('2026-12-20', '18:00'), endedAt: local('2026-12-20', '19:10'), ...o })

describe('sessionTimes', () => {
  it('keeps done and running workouts; an abandoned one and a standalone corrective block label nothing', () => {
    const running = row({ status: 'in_progress', endedAt: undefined, startedAt: local('2026-12-20', '20:00') })
    expect(sessionTimes([row(), running, row({ status: 'abandoned' }), row({ focus: CORRECTIVE_FOCUS })])).toEqual([
      { startedAt: local('2026-12-20', '18:00'), endedAt: local('2026-12-20', '19:10') },
      { startedAt: local('2026-12-20', '20:00') },
    ])
  })
})

describe('postWorkoutRow (today only, in the window after the workout, until a meal after the end is logged)', () => {
  const base = { date: '2026-12-20', today: '2026-12-20', sessions: [row()], now: mealDateTime('2026-12-20', '19:30'), weightKg: 95, r }
  const meal = (time: string, protein = 10, date = '2026-12-20') => ({ date, time, protein })
  it('after a done workout without a later meal: the row at the time of the end', () => {
    expect(postWorkoutRow({ ...base, meals: [meal('12:00')] })).toEqual({ endTime: '19:10' })
    expect(postWorkoutRow({ ...base, meals: [] })).toEqual({ endTime: '19:10' })
  })
  it('only within the window after the workout (2 hours after the end, as the card of the summary)', () => {
    expect(postWorkoutRow({ ...base, meals: [], now: mealDateTime('2026-12-20', '21:10') })).toEqual({ endTime: '19:10' })
    expect(postWorkoutRow({ ...base, meals: [], now: mealDateTime('2026-12-20', '21:11') })).toBeNull()
  })
  it('never after the advice "no rush": a meal with enough protein in the 3 hours before the start', () => {
    expect(postWorkoutRow({ ...base, meals: [meal('16:30', 30)] })).toBeNull()
    expect(postWorkoutRow({ ...base, meals: [meal('16:30', 20)] })).toEqual({ endTime: '19:10' }) // under 0.25 g/kg (23.75 g)
  })
  it('a meal at or after the end (also hours later) removes the row', () => {
    expect(postWorkoutRow({ ...base, meals: [meal('19:10')] })).toBeNull()
    expect(postWorkoutRow({ ...base, meals: [meal('22:30')] })).toBeNull()
  })
  it('not on another day than today, not for a running, abandoned or corrective-only session, not without a workout', () => {
    expect(postWorkoutRow({ ...base, date: '2026-12-19', meals: [] })).toBeNull()
    expect(postWorkoutRow({ ...base, today: '2026-12-21', date: '2026-12-21', meals: [] })).toBeNull() // the next day: no row
    expect(postWorkoutRow({ ...base, sessions: [row({ status: 'in_progress', endedAt: undefined })], meals: [] })).toBeNull()
    expect(postWorkoutRow({ ...base, sessions: [row({ status: 'abandoned' })], meals: [] })).toBeNull()
    expect(postWorkoutRow({ ...base, sessions: [row({ focus: CORRECTIVE_FOCUS })], meals: [] })).toBeNull()
    expect(postWorkoutRow({ ...base, sessions: [], meals: [] })).toBeNull()
  })
  it('a workout that ended after midnight belongs to the new day; with two workouts the later one counts', () => {
    const night = row({ date: '2026-12-19', startedAt: local('2026-12-19', '23:30'), endedAt: local('2026-12-20', '00:40') })
    expect(postWorkoutRow({ ...base, sessions: [night], meals: [], now: mealDateTime('2026-12-20', '01:00') })).toEqual({ endTime: '00:40' })
    const morning = row({ startedAt: local('2026-12-20', '07:00'), endedAt: local('2026-12-20', '08:00') })
    expect(postWorkoutRow({ ...base, sessions: [row(), morning], meals: [meal('09:00')] })).toEqual({ endTime: '19:10' })
  })
})

describe('postWorkoutState (95 kg)', () => {
  const session = { startedAt: local('2026-12-20', '18:00'), endedAt: local('2026-12-20', '19:10') }
  const at = (time: string, date = '2026-12-20') => mealDateTime(date, time)
  const state = (meals: { date: string; time: string; protein: number }[], now = at('19:20')) => postWorkoutState({ session, meals, weightKg: 95, now, r })
  it('eat a usual portion without a meal with protein before the workout', () => {
    expect(state([])).toEqual({ kind: 'eat', proteinG: 38 })
    expect(state([{ date: '2026-12-20', time: '16:30', protein: 20 }])).toEqual({ kind: 'eat', proteinG: 38 })
  })
  it('no rush after a meal with enough protein in the 3 hours before', () => {
    expect(state([{ date: '2026-12-20', time: '16:30', protein: 30 }])).toEqual({ kind: 'no_rush' })
  })
  it('a meal after the end is logged: the card says so (also a meal in the minute of the end)', () => {
    expect(state([{ date: '2026-12-20', time: '19:15', protein: 10 }])).toEqual({ kind: 'logged' })
    expect(state([{ date: '2026-12-20', time: '19:10', protein: 0 }])).toEqual({ kind: 'logged' })
  })
  it('the card is gone once the window after the workout passed (an old summary gives no stale advice)', () => {
    expect(state([], at('21:10')).kind).toBe('eat')
    expect(state([], at('21:11')).kind).toBe('hidden')
    expect(state([{ date: '2026-12-20', time: '19:30', protein: 40 }], at('23:00')).kind).toBe('hidden')
    expect(postWorkoutState({ session: { startedAt: session.startedAt }, meals: [], weightKg: 95, now: at('19:20'), r }).kind).toBe('hidden')
  })
})

describe('lastMealAt', () => {
  const now = mealDateTime('2026-12-20', '18:00')
  it('the newest meal of the last 24 hours, not one in the future', () => {
    expect(lastMealAt([{ date: '2026-12-20', time: '08:00' }, { date: '2026-12-20', time: '12:30' }, { date: '2026-12-20', time: '20:00' }], now, 24)).toEqual(mealDateTime('2026-12-20', '12:30'))
    expect(lastMealAt([{ date: '2026-12-19', time: '18:00' }], now, 24)).toEqual(mealDateTime('2026-12-19', '18:00'))
  })
  it('nothing in the last 24 hours: null', () => {
    expect(lastMealAt([{ date: '2026-12-19', time: '17:59' }], now, 24)).toBeNull()
    expect(lastMealAt([], now, 24)).toBeNull()
  })
})
