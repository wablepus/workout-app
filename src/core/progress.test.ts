// Phase B2: progress per exercise ("Moje tréningy"), changes against the previous time in the summary, the week strip and
// streak, word search, the full date in titles and "Zopakovať tréning".
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import exercisesJson from '../../data/exercises.json'
import rulesJson from '../../data/rules.json'
import { setLang } from './i18n'
import type { Exercise, ExercisePref, Limitation, Rules, Rx, SessionExercise, SetLog, WorkoutSession } from './types'
import { defaultGym, defaultHome, defaultLimitations } from '../db/defaults'
import { CORRECTIVE_FOCUS, CORRECTIVE_TEMPLATE, buildCorrective, prescribe } from './generator'
import { bestSet, exerciseLog, sessionChanges, trendOf } from './progress'
import { weekStreak, weekStrip } from './week'
import { bestSetText, fmtDateTime, matchesWords } from './text'
import { repeatPlan, type RepeatInput } from './repeat'

const rx = (over: Partial<Rx> = {}): Rx => ({ sets: 3, baseSets: 3, reps: [8, 12], rir: [1, 2], restSec: 90, loadKg: null, implementsCount: 2, ...over })
const session = (id: string, startedAt: string, over: Partial<WorkoutSession> = {}): WorkoutSession => ({
  id, date: startedAt.slice(0, 10), startedAt, endedAt: startedAt, locationId: 'home', origin: 'manual', templateId: 'UP-A', focus: 'upper', timeBudgetMin: null,
  status: 'done', warmupGeneral: false, corrective: { included: false, done: false }, updatedAt: startedAt, ...over,
})
const row = (id: string, sessionId: string, exerciseId: string, over: Partial<SessionExercise> = {}): SessionExercise => ({
  id, sessionId, order: 0, exerciseId, exerciseNameSk: exerciseId, slotKey: 'x', priority: 1, role: 'main', prescription: rx(), status: 'done', ...over,
})
let n = 0
const set = (r: SessionExercise, loadKg: number | null, reps: number | null, holdSec: number | null = null, kind: SetLog['kind'] = 'work'): SetLog => ({
  id: `s${n++}`, sessionId: r.sessionId, sessionExerciseId: r.id, exerciseId: r.exerciseId, setIndex: 1, kind, loadKg, reps, holdSec, rir: null, completedAt: `2026-12-0${(n % 9) + 1}T10:00:00Z`,
})

describe('best set and trend (no formula: load first, then reps; holds by length)', () => {
  it('the highest load wins, then the most reps at it; holds by length; reps win over holds', () => {
    expect(bestSet([{ loadKg: 8, reps: 12, holdSec: null }, { loadKg: 10, reps: 6, holdSec: null }, { loadKg: 10, reps: 8, holdSec: null }])).toEqual({ loadKg: 10, reps: 8, holdSec: null })
    expect(bestSet([{ loadKg: null, reps: 12, holdSec: null }, { loadKg: null, reps: 15, holdSec: null }])?.reps).toBe(15)
    expect(bestSet([{ loadKg: null, reps: null, holdSec: 30 }, { loadKg: null, reps: null, holdSec: 45 }])?.holdSec).toBe(45)
    expect(bestSet([])).toBeNull()
  })
  it('up, same, down, and no comparison between reps and a hold', () => {
    const a = { loadKg: 10, reps: 8, holdSec: null }
    expect(trendOf({ ...a, reps: 9 }, a)).toBe('up')
    expect(trendOf({ ...a, loadKg: 12, reps: 6 }, a)).toBe('up') // a heavier weight is progress even with fewer reps
    expect(trendOf(a, a)).toBe('same')
    expect(trendOf({ ...a, loadKg: 8, reps: 12 }, a)).toBe('down')
    expect(trendOf({ loadKg: null, reps: null, holdSec: 30 }, a)).toBeNull()
    expect(trendOf(a, null)).toBeNull()
  })
  it('the set in words, per dumbbell for a pair', () => {
    expect(bestSetText({ loadKg: 8, reps: 10, holdSec: null }, 2)).toBe('8 kg na činku × 10')
    expect(bestSetText({ loadKg: 15.5, reps: 12, holdSec: null }, 1)).toBe('15,5 kg × 12')
    expect(bestSetText({ loadKg: null, reps: 12, holdSec: null })).toBe('12 opakovaní')
    expect(bestSetText({ loadKg: null, reps: null, holdSec: 40 })).toBe('výdrž 40 s')
  })
})

describe('"Moje tréningy" (F-1)', () => {
  const s1 = session('a', '2026-12-01T10:00:00Z'), s2 = session('b', '2026-12-03T10:00:00Z'), s3 = session('c', '2026-12-05T10:00:00Z')
  const open = session('d', '2026-12-07T10:00:00Z', { status: 'in_progress' }), gone = session('e', '2026-12-06T10:00:00Z', { status: 'abandoned' })
  const r1 = row('r1', 'a', 'row'), r2 = row('r2', 'b', 'row'), r2b = row('r2b', 'b', 'row', { order: 5 }), r3 = row('r3', 'c', 'row'), r4 = row('r4', 'd', 'row'), r5 = row('r5', 'e', 'row')
  const sets = [set(r1, 8, 10), set(r1, 8, 9), set(r2, 8, 12), set(r2b, 8, 11), set(r2, 8, 6, null, 'warmup'), set(r3, 8, 10), set(r4, 10, 10), set(r5, 12, 12)]
  const log = exerciseLog('row', [s1, s2, s3, open, gone], [r1, r2, r2b, r3, r4, r5], sets)

  it('one entry per finished workout, newest first, with the best set and the number of work sets', () => {
    expect(log.map((e) => e.sessionId)).toEqual(['c', 'b', 'a'])
    expect(log[1]).toMatchObject({ best: { loadKg: 8, reps: 12 }, workSets: 2, implementsCount: 2 }) // both rows of the exercise count, the warm-up does not
  })
  it('each entry is compared with the previous workout', () => {
    expect(log.map((e) => e.trend)).toEqual(['down', 'up', null])
    expect(log[0].prev).toEqual({ loadKg: 8, reps: 12, holdSec: null })
  })
  it('the corrective block has a fixed dose: listed without a comparison and not compared with later', () => {
    const c = session('k', '2026-12-04T10:00:00Z')
    const rc = row('rc', 'k', 'row', { isCorrective: true })
    const withCorr = exerciseLog('row', [s1, s2, s3, c], [r1, r2, r2b, r3, rc], [...sets, set(rc, null, 10, 6)])
    expect(withCorr.map((e) => [e.sessionId, e.corrective, e.trend])).toEqual([['c', false, 'down'], ['k', true, null], ['b', false, 'up'], ['a', false, null]])
  })
  it('the summary lists the main exercises of the workout in plan order; the first time has nothing to compare', () => {
    const curl = row('q1', 'c', 'curl', { order: -1, exerciseNameSk: 'Zdvih' })
    const changes = sessionChanges('c', [s1, s2, s3], [r1, r2, r2b, r3, curl], [...sets, set(curl, 6, 12)])
    expect(changes.map((c) => [c.exerciseId, c.entry.trend])).toEqual([['curl', null], ['row', 'down']])
    expect(changes[0].entry.prev).toBeNull()
  })
})

describe('week strip and streak (F-8)', () => {
  const NOW = new Date(2026, 11, 10, 18, 0) // Thursday 10. 12. 2026, local time
  const s = (date: string, over: Partial<WorkoutSession> = {}) => session(date, `${date}T10:00:00Z`, { date, ...over })
  it('Monday to Sunday with workout days; a corrective block is shown but is not a workout; today and the future', () => {
    const days = weekStrip([s('2026-12-07'), s('2026-12-09', { focus: CORRECTIVE_FOCUS, templateId: CORRECTIVE_TEMPLATE }), s('2026-12-10', { status: 'in_progress' }), s('2026-12-06')], NOW)
    expect(days.map((d) => d.date)).toEqual(['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13'])
    expect(days.map((d) => d.workout)).toEqual([true, false, false, false, false, false, false])
    expect(days[2].corrective).toBe(true)
    expect(days.findIndex((d) => d.today)).toBe(3)
    expect(days.map((d) => d.future)).toEqual([false, false, false, false, true, true, true])
  })
  it('weeks in a row that met the plan; a week in progress does not break it, a missed one does', () => {
    const hist = ['2026-11-16', '2026-11-18', '2026-11-23', '2026-11-25', '2026-11-30', '2026-12-02'].map((d) => s(d))
    expect(weekStreak(hist, 2, NOW)).toEqual({ thisWeek: 0, met: false, streak: 3 })
    expect(weekStreak([...hist, s('2026-12-07'), s('2026-12-08')], 2, NOW)).toEqual({ thisWeek: 2, met: true, streak: 4 })
    expect(weekStreak(hist.filter((x) => x.date !== '2026-11-25'), 2, NOW).streak).toBe(1)
    expect(weekStreak(hist, 3, NOW).streak).toBe(0)
  })
  it('a standalone corrective block and an unfinished workout do not count', () => {
    const corr = { focus: CORRECTIVE_FOCUS, templateId: CORRECTIVE_TEMPLATE }
    expect(weekStreak([s('2026-12-07'), s('2026-12-08', corr), s('2026-12-09', { status: 'abandoned' })], 2, NOW)).toEqual({ thisWeek: 1, met: false, streak: 0 })
  })
})

describe('search and dates', () => {
  it('every word is matched on its own, in any order, without diacritics', () => {
    expect(matchesWords('Jednoručné veslovanie s oporou', 'veslovanie jednoruc')).toBe(true)
    expect(matchesWords('Jednoručné veslovanie s oporou', '  VESLOVANIE  ')).toBe(true)
    expect(matchesWords('Jednoručné veslovanie s oporou', 'veslovanie tyc')).toBe(false)
    expect(matchesWords('Kľuky na podperách', '')).toBe(true)
  })
  it('the full date and time in a title', () => {
    expect(fmtDateTime(new Date(2026, 11, 10, 18, 5).toISOString())).toBe('Štvrtok 10. 12. 2026, 18:05')
    expect(fmtDateTime(new Date(2026, 11, 13, 7, 30).toISOString())).toBe('Nedeľa 13. 12. 2026, 7:30')
  })
})

describe('"Zopakovať tréning" (F-2)', () => {
  const exercises = (exercisesJson as unknown as { exercises: Exercise[] }).exercises
  const rules = rulesJson as unknown as Rules
  const byId = new Map(exercises.map((e) => [e.id, e]))
  const home = defaultHome(rules)
  const limits: Limitation[] = defaultLimitations().map((l) => ({ ...l, status: 'active' }))
  const NOW = new Date('2026-12-10T12:00:00Z')
  const past = session('p', '2026-12-05T10:00:00Z', { timeBudgetMin: 45, warmupGeneral: true })
  const ids = ['one-arm-dumbbell-row', 'hammer-curls', 'dumbbell-floor-press', 'plank']
  for (const id of ids) expect(byId.has(id), id).toBe(true)
  const items = (): SessionExercise[] => [
    row('a', 'p', 'one-arm-dumbbell-row', { order: 0, slotKey: 'hpull', supersetGroup: 'A', prescription: prescribe(byId.get('one-arm-dumbbell-row')!, home, undefined, rules) }),
    row('b', 'p', 'dumbbell-floor-press', { order: 1, slotKey: 'hp', supersetGroup: 'A', prescription: prescribe(byId.get('dumbbell-floor-press')!, home, undefined, rules) }),
    row('c', 'p', 'plank', { order: 2, slotKey: 'core', role: 'core', priority: 3, status: 'swapped' }),
    row('c2', 'p', 'hammer-curls', { order: 2.01, slotKey: 'core', role: 'isolation', priority: 3, prescription: { ...prescribe(byId.get('hammer-curls')!, home, undefined, rules), sets: 2 } }),
    row('d', 'p', 'plank', { order: 3, slotKey: 'x', status: 'skipped' }),
  ]
  const sets = [{ sessionExerciseId: 'a', kind: 'work' as const }, { sessionExerciseId: 'b', kind: 'work' as const }, { sessionExerciseId: 'c', kind: 'work' as const }, { sessionExerciseId: 'c2', kind: 'work' as const }]
  const input = (over: Partial<RepeatInput> = {}): RepeatInput => ({ session: past, items: items(), sets, exercises, rules, location: home, limitations: limits, prefs: {}, states: {}, history: [], now: NOW, ...over })

  it('the exercises done, in their order and supersets; a swapped row is replaced, a skipped one left out', () => {
    const w = repeatPlan(input())
    expect(w.blocks.map((b) => b.items.map((i) => i.exerciseId))).toEqual([['one-arm-dumbbell-row', 'dumbbell-floor-press'], ['hammer-curls']])
    expect(w.blocks[0].why).toBeTruthy()
    expect(w).toMatchObject({ locationId: 'home', focus: 'upper', templateId: 'UP-A', budgetMin: 45, warmupGeneral: true, repeatOf: 'p' })
    expect(w.reason).toMatch(/^Rovnaký tréning ako /)
    expect(w.reason).not.toMatch(/\.\./)
    expect(w.estimateSec).toBeGreaterThan(0)
  })
  it('today\'s prescriptions from the stored suggestion; a time cut of the old plan is kept', () => {
    const states = { 'one-arm-dumbbell-row': { exerciseId: 'one-arm-dumbbell-row', lastLoadKg: 8, lastReps: [12, 12, 12], repMin: 8, repMax: 12, sets: 3, lowStreak: 0, stallCount: 0, bestE1rm: null, bestLoadKg: 8, bestReps: null, lastPerformedAt: '2026-12-05T10:00:00Z', nextSuggestion: { loadKg: 10.5, repMin: 8, repMax: 12, sets: 3 } } }
    const w = repeatPlan(input({ states }))
    expect(w.blocks[0].items[0].rx).toMatchObject({ loadKg: 10.5, reps: [8, 12], sets: 3 })
    expect(w.blocks[1].items[0].rx.sets).toBe(2) // was cut to 2 sets for the 45 min
    expect(w.blocks[1].items[0].rx.baseSets).toBe(3)
  })
  it('an exercise no longer available (hidden) is left out with a message; the corrective block is built anew', () => {
    const prefs: Record<string, ExercisePref> = { 'hammer-curls': { exerciseId: 'hammer-curls', favorite: false, banned: true, updatedAt: '' } }
    const w = repeatPlan(input({ prefs, session: { ...past, corrective: { included: true, done: true } } }))
    expect(w.blocks.flatMap((b) => b.items.map((i) => i.exerciseId))).not.toContain('hammer-curls')
    expect(w.moved.join(' ')).toMatch(/v tréningu chýba/)
    expect(w.corrective).toEqual(buildCorrective(rules, limits, exercises, home, prefs, ['one-arm-dumbbell-row', 'dumbbell-floor-press']))
  })
  it('a standalone corrective block is repeated as a corrective block', () => {
    const w = repeatPlan(input({ session: { ...past, focus: CORRECTIVE_FOCUS, templateId: CORRECTIVE_TEMPLATE }, items: [] }))
    expect(w.blocks).toEqual([])
    expect(w.corrective.length).toBeGreaterThan(0)
    expect(w.repeatOf).toBe('p')
  })
  it('the texts are Slovak without dashes', () => {
    const w = repeatPlan(input({ prefs: { plank: { exerciseId: 'plank', favorite: false, banned: true, updatedAt: '' }, 'hammer-curls': { exerciseId: 'hammer-curls', favorite: false, banned: true, updatedAt: '' } } }))
    for (const t of [w.reason ?? '', ...w.moved]) expect(t).not.toMatch(/[\u2013\u2014]/)
    void defaultGym
  })
})

describe('"Zopakovať tréning" in English', () => {
  beforeEach(() => setLang('en'))
  afterEach(() => setLang('sk'))
  it('the reason names the day, and a missing exercise has its English name', () => {
    const exercises = (exercisesJson as unknown as { exercises: Exercise[] }).exercises
    const rules = rulesJson as unknown as Rules
    const curl = exercises.find((e) => e.id === 'hammer-curls')!
    const startedAt = new Date(2026, 11, 5, 10, 0).toISOString()
    const w = repeatPlan({
      session: session('p', startedAt), items: [row('a', 'p', curl.id)], sets: [], exercises, rules, location: defaultHome(rules), limitations: [], states: {}, history: [], now: new Date(2026, 11, 10, 12, 0),
      prefs: { [curl.id]: { exerciseId: curl.id, favorite: false, banned: true, updatedAt: '' } },
    })
    expect(w.reason).toBe('The same workout as Sat 5 Dec. Weights and reps follow the suggestion for next time.')
    expect(w.moved).toEqual([`${curl.nameEn} is not available now (equipment, limitation or hidden exercise), so it is missing from the workout.`])
  })
})
