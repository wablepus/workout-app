// The weekly check-in in the database: what it reads (through the indexes and the safety gates), what it saves and how a second save
// of the same day merges into the row.
import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import rulesJson from '../../data/rules.json'
import { UserError } from '../core/errors'
import { CORRECTIVE_FOCUS } from '../core/generator'
import { evaluateCheckin } from '../core/nutrition/checkin'
import { lastEnergyChange } from '../core/nutrition/targets'
import { addDays } from '../core/text'
import type { Profile, Rules, SessionExercise, SetLog, WorkoutSession } from '../core/types'
import { lastCheckin, listCheckins, loadCheckinInput, saveCheckin, saveCheckinWithUndo, undoCheckin } from './checkinRepo'
import { db, getSetting, setSetting, SETTINGS_DEFAULT } from './db'
import { addEntries, setDayIncomplete } from './foodLogRepo'
import { listTargets, saveTarget } from './targetRepo'
import { saveWeight } from './weightRepo'

type TargetInput = Parameters<typeof saveTarget>[0]
const input = (kcal: number, over: Partial<TargetInput> = {}): TargetInput => ({
  goal: 'gain', ratePctPerWeek: 0.3, proteinGPerKg: 2, kcal, proteinG: 190, fatG: 97, carbsG: 467, fiberG: 25,
  basis: { bmr: 2063, tdee: 3197, factor: 1.1, activityLevel: 'default', weightKg: 95 }, reason: 'initial', ...over,
})

beforeEach(async () => { await db.delete(); await db.open() })

describe('weekly check-in', () => {
  const rules = rulesJson as unknown as Rules
  const today = '2026-12-20'
  const profile: Profile = { id: 'me', sex: 'male', ageYears: 26, heightCm: 198, plannedSessionsPerWeek: 3, activityLevel: 'default', createdAt: '', updatedAt: '' }
  const settings = SETTINGS_DEFAULT

  /** 50 daily weigh-ins from 2026-11-01 to today changing by `perWeekKg` a week from 95 kg. */
  const weighIns = (perWeekKg: number) => db.weightEntries.bulkPut(Array.from({ length: 50 }, (_, d) => ({ id: `w${d}`, date: addDays('2026-11-01', d), kg: 95 + (perWeekKg / 7) * d, updatedAt: '' })))
  /** One meal a day with `kcal` and 180 g protein on the `n` completed days before today. */
  const meals = async (kcal: number, n: number) => { for (let k = 1; k <= n; k++) await addEntries({ date: addDays(today, -k), time: '12:00', items: [{ kind: 'quick', snapshot: { name: 'obed', kcal, protein: 180 }, estimated: true }] }) }
  const ctx = { rules, profile, settings, today }
  async function evaluate() {
    const input = await loadCheckinInput(ctx)
    if (!input) throw new Error('expected a check-in input')
    return { input, result: evaluateCheckin(input) }
  }

  it('loadCheckinInput is null without a target or with an incomplete profile', async () => {
    expect(await loadCheckinInput(ctx)).toBeNull()
    await saveTarget(input(3500), '2026-10-01')
    expect(await loadCheckinInput(ctx)).toBeNull() // no weigh-in yet: the profile is not complete for the calculation
    await saveWeight(95, today)
    expect(await loadCheckinInput(ctx)).not.toBeNull()
    expect(await loadCheckinInput({ ...ctx, profile: { ...profile, sex: null } })).toBeNull()
    expect(await loadCheckinInput({ ...ctx, profile: { ...profile, heightCm: 0 } })).toBeNull()
    expect(await loadCheckinInput({ ...ctx, profile: null })).toBeNull()
    expect(await loadCheckinInput({ ...ctx, today: '2026-09-30' })).toBeNull() // the target starts later
  })

  it('loadCheckinInput is null while the target may not be shown: the gates of 6.3 hold in the repository, not only on the screens', async () => {
    await saveTarget(input(2700, { goal: 'lose', ratePctPerWeek: -0.5, proteinGPerKg: 2.2, proteinG: 209 }), '2026-10-01')
    await saveWeight(95, today)
    const answered = (o: { pregnancy?: boolean; edHistory?: boolean }) => ({ ...settings, nutritionSafety: { pregnancy: false, edHistory: false, answeredAt: 'x', ...o } })
    expect(await loadCheckinInput(ctx)).not.toBeNull()
    expect(await loadCheckinInput({ ...ctx, profile: { ...profile, ageYears: 17 } })).toBeNull() // under 18
    const female: Profile = { ...profile, sex: 'female' }
    expect(await loadCheckinInput({ ...ctx, profile: female })).not.toBeNull()
    expect(await loadCheckinInput({ ...ctx, profile: female, settings: answered({ pregnancy: true }) })).toBeNull() // pregnancy
    expect(await loadCheckinInput({ ...ctx, settings: answered({ edHistory: true }) })).toBeNull() // lose blocked by the eating disorder answer
    await saveWeight(70, today) // BMI 17.9 at 198 cm
    expect(await loadCheckinInput(ctx)).toBeNull() // lose blocked by the BMI
    await saveTarget(input(3500), '2026-12-01')
    expect(await loadCheckinInput(ctx)).not.toBeNull() // a gain target at the same weight may be shown
  })

  it('loadCheckinInput: the target, the settings, the body and the summaries of the 14 completed days before today', async () => {
    await saveTarget(input(3500), '2026-10-01')
    await saveWeight(95, today)
    await meals(3450, 2)
    await setDayIncomplete(addDays(today, -2), true)
    await addEntries({ date: today, time: '08:00', items: [{ kind: 'quick', snapshot: { name: 'raňajky', kcal: 500, protein: 30 }, estimated: true }] }) // today is in progress
    const i = await loadCheckinInput({ ...ctx, settings: { ...settings, hideCalories: true, nutritionMode: 'light' } })
    expect(i).toMatchObject({ today, target: { kcal: 3500 }, mode: 'light', hideCalories: true, body: { sex: 'male', ageYears: 26, heightCm: 198, activityLevel: 'default' }, planned: 3 })
    expect(i?.days.map((d) => d.date)).toEqual(Array.from({ length: 14 }, (_, k) => addDays(today, k - 14)))
    expect(i?.days.at(-1)).toMatchObject({ date: addDays(today, -1), incomplete: false, totals: { kcal: 3450, entries: 1 } })
    expect(i?.days.at(-2)).toMatchObject({ incomplete: true, totals: { entries: 1 } })
    expect(i?.days[0].totals.entries).toBe(0)
  })

  it('loadCheckinInput reads the weigh-ins of the rate window and the last one before it', async () => {
    await saveTarget(input(3500), '2026-10-01')
    await db.weightEntries.bulkPut([{ id: 'a', date: '2026-08-01', kg: 90, updatedAt: '' }, { id: 'b', date: '2026-09-01', kg: 91, updatedAt: '' }, { id: 'c', date: '2026-12-21', kg: 99, updatedAt: '' }])
    expect((await loadCheckinInput(ctx))?.weighIns).toEqual([{ date: '2026-09-01', kg: 91, updatedAt: '' }]) // the window is empty: the last weigh-in, nothing after today
    await weighIns(0.1)
    const w = (await loadCheckinInput(ctx))?.weighIns ?? []
    expect(w[0].date <= addDays(today, -41)).toBe(true)
    expect(w.at(-1)?.date).toBe(today)
    expect(w).toHaveLength(42 + 1) // 2026-11-09 to today, and the last one before the window
  })

  it('stalled counts only exercises with the role main and a work set in done workouts of the last 21 days; workouts count the last 7 days', async () => {
    await saveTarget(input(3500), '2026-10-01')
    await saveWeight(95, today)
    const session = (id: string, date: string, over: Partial<WorkoutSession> = {}): WorkoutSession => ({
      id, date, startedAt: `${date}T17:00:00.000Z`, endedAt: `${date}T18:00:00.000Z`, locationId: 'home', origin: 'plan', templateId: 'UP-A', focus: 'upper', timeBudgetMin: null,
      status: 'done', warmupGeneral: false, corrective: { included: false, done: false }, updatedAt: '', ...over,
    })
    const item = (id: string, sessionId: string, exerciseId: string, role: string): SessionExercise => ({
      id, sessionId, order: 0, exerciseId, exerciseNameSk: exerciseId, slotKey: id, priority: 1, role, status: 'done', prescription: { sets: 3, rir: null, restSec: 90, loadKg: null, implementsCount: null },
    })
    const set = (id: string, se: SessionExercise, kind: 'warmup' | 'work'): SetLog => ({ id, sessionId: se.sessionId, sessionExerciseId: se.id, exerciseId: se.exerciseId, setIndex: 0, kind, loadKg: 20, reps: 8, holdSec: null, rir: 2, completedAt: '' })
    await db.workoutSessions.bulkPut([
      session('s1', addDays(today, -3)), session('s7', addDays(today, -7)), session('s0', today), session('s0b', today), session('s4', addDays(today, -10)), session('s6', addDays(today, -20)), session('s2', addDays(today, -21)),
      session('s3', addDays(today, -1), { status: 'abandoned' }), session('s5', today, { focus: CORRECTIVE_FOCUS, templateId: 'corrective' }),
    ])
    const items = [item('a', 's1', 'A', 'main'), item('b', 's1', 'B', 'main'), item('c', 's1', 'C', 'accessory'), item('f', 's4', 'F', 'main'), item('g', 's6', 'G', 'main'), item('d', 's2', 'D', 'main'), item('e', 's3', 'E', 'main')]
    await db.sessionExercises.bulkPut(items)
    const byId = new Map(items.map((x) => [x.id, x]))
    await db.setLogs.bulkPut([set('1', byId.get('a')!, 'work'), set('2', byId.get('b')!, 'warmup'), set('3', byId.get('c')!, 'work'), set('4', byId.get('f')!, 'work'), set('5', byId.get('g')!, 'work'), set('6', byId.get('d')!, 'work'), set('7', byId.get('e')!, 'work')])
    const state = (exerciseId: string, stallCount: number) => ({ exerciseId, lastLoadKg: 20, lastReps: [8], repMin: 6, repMax: 10, sets: 3, lowStreak: 0, stallCount, bestE1rm: null, bestLoadKg: null, bestReps: null, lastPerformedAt: '', nextSuggestion: null })
    await db.exerciseState.bulkPut([state('A', 3), state('B', 5), state('C', 5), state('D', 5), state('E', 5), state('F', 2), state('G', 0)])
    const i = await loadCheckinInput(ctx)
    expect(i?.stalled).toEqual({ main: 3, stalledMain: 1 }) // A, F, G; only A has stallCount >= 3
    expect(i?.workouts).toBe(2) // s1 and s7 (today-7 .. today-1); s0 and s0b are today, s5 is a standalone corrective block, s3 was abandoned
  })

  it('an accepted proposal creates the target 3700 kcal and the check-in with the decision and the target', async () => {
    await saveTarget(input(3500), '2026-10-01')
    await weighIns(0.1)
    await meals(3450, 14)
    const { input: i, result } = await evaluate()
    expect(result).toMatchObject({ outcome: 'proposal', proposalKcal: 3700 })
    const c = await saveCheckin(result, { today, decision: 'accepted', target: i.target, rules: rules.nutrition, body: i.body })
    const targets = await listTargets()
    expect(targets).toHaveLength(2)
    expect(targets[1]).toMatchObject({ validFrom: today, kcal: 3700, proteinG: 190, reason: 'checkin', note: 'Priberáš pomalšie, než je cieľ. Návrh: +200 kcal denne (orientačne).' })
    expect(c).toMatchObject({ date: today, outcome: 'proposal', proposalKcal: 3700, decision: 'accepted', targetId: targets[1].id, loggedDays: 7, workouts: 0, avgKcal: 3450, avgProteinG: 180, window: { from: addDays(today, -7), to: addDays(today, -1) } })
    expect(c.avgWeightKg).toBeCloseTo(95 + (0.1 / 7) * 46, 9)
    expect(c.rateKgPerWeek).toBeCloseTo(0.1, 9)
    expect(await db.checkins.get(c.id)).toEqual(c)
    expect(lastEnergyChange(targets)).toBe(today)
  })

  it('undo of an accepted proposal: the previous target is valid again, the check-in is gone and the same proposal comes again', async () => {
    const before = await saveTarget(input(3500), '2026-10-01')
    await weighIns(0.1)
    await meals(3450, 14)
    const { input: i, result } = await evaluate()
    const opts = { today, decision: 'accepted' as const, target: i.target, rules: rules.nutrition, body: i.body }
    const { undo } = await saveCheckinWithUndo(result, opts)
    expect((await listTargets()).map((t) => t.kcal)).toEqual([3500, 3700])
    await undoCheckin(undo)
    expect(await listTargets()).toEqual([before])
    expect(await lastCheckin()).toBeNull()
    const again = await evaluate()
    expect(again.result).toEqual(result)
    await saveCheckin(again.result, { ...opts, target: again.input.target })
    expect((await listTargets()).map((t) => t.kcal)).toEqual([3500, 3700])
  })

  it('undo brings back the target and the check-in the day already had', async () => {
    await saveTarget(input(3500), '2026-10-01')
    const ofToday = await saveTarget(input(3500, { reason: 'manual', note: 'moja' }), today)
    await weighIns(0.1)
    await meals(3450, 14)
    const { input: i, result } = await evaluate()
    const opts = { today, target: i.target, rules: rules.nutrition, body: i.body }
    const declined = await saveCheckin(result, { ...opts, decision: 'declined' })
    const { undo, checkin } = await saveCheckinWithUndo(result, { ...opts, decision: 'accepted' })
    expect(checkin.targetId).toBe(ofToday.id) // the target of the day was replaced in place
    await undoCheckin(undo)
    expect((await listTargets())[1]).toEqual({ ...ofToday, updatedAt: expect.any(String) })
    expect(await listCheckins()).toEqual([{ ...declined, updatedAt: expect.any(String) }])
  })

  it('undo never overwrites a later change of the target: it says so and changes nothing', async () => {
    await saveTarget(input(3500), '2026-10-01')
    await weighIns(0.1)
    await meals(3450, 14)
    const { input: i, result } = await evaluate()
    const { undo, checkin } = await saveCheckinWithUndo(result, { today, decision: 'accepted', target: i.target, rules: rules.nutrition, body: i.body })
    await db.nutritionTargets.update(checkin.targetId as string, { kcal: 3600, updatedAt: '2099-01-01T00:00:00.000Z' })
    await expect(undoCheckin(undo)).rejects.toBeInstanceOf(UserError)
    expect((await listTargets()).map((t) => t.kcal)).toEqual([3500, 3600])
    expect(await lastCheckin()).toEqual(checkin)
  })

  it('a declined proposal leaves the one target', async () => {
    await saveTarget(input(3500), '2026-10-01')
    await weighIns(0.1)
    await meals(3450, 14)
    const { input: i, result } = await evaluate()
    const c = await saveCheckin(result, { today, decision: 'declined', target: i.target, rules: rules.nutrition, body: i.body })
    expect(await listTargets()).toHaveLength(1)
    expect(c).toMatchObject({ decision: 'declined', proposalKcal: 3700 })
    expect(c.targetId).toBeUndefined()
  })

  it('without a decision nothing changes and no decision is stored', async () => {
    await saveTarget(input(3500), '2026-10-01')
    await weighIns(0.1)
    await meals(3450, 14)
    const { input: i, result } = await evaluate()
    const c = await saveCheckin(result, { today, target: i.target, rules: rules.nutrition, body: i.body })
    expect(await listTargets()).toHaveLength(1)
    expect(c.decision).toBeUndefined()
  })

  it('two saves on the same day leave one check-in row (the second overwrites it)', async () => {
    await saveTarget(input(3500), '2026-10-01')
    await weighIns(0.28)
    const { input: i, result } = await evaluate()
    const first = await saveCheckin(result, { today, target: i.target, rules: rules.nutrition, body: i.body })
    const second = await saveCheckin({ ...result, workouts: 2 }, { today, target: i.target, rules: rules.nutrition, body: i.body })
    expect(await db.checkins.count()).toBe(1)
    expect(second.id).toBe(first.id)
    expect((await lastCheckin())?.workouts).toBe(2)
  })

  it('opening the check-in again after accepting makes no second change and keeps the accepted row', async () => {
    await saveTarget(input(3500), '2026-10-01')
    await weighIns(0.1)
    await meals(3450, 14)
    const a = await evaluate()
    const accepted = await saveCheckin(a.result, { today, decision: 'accepted', target: a.input.target, rules: rules.nutrition, body: a.input.body })
    await saveCheckin(a.result, { today, decision: 'accepted', target: a.input.target, rules: rules.nutrition, body: a.input.body }) // the same sheet twice
    expect((await listTargets()).map((t) => t.kcal)).toEqual([3500, 3700])
    const b = await evaluate() // a fresh evaluation sees the change of today
    expect(b.result).toMatchObject({ outcome: 'hold_data', reason: 'recent_change' })
    expect(b.input.target.kcal).toBe(3700)
    await saveCheckin(b.result, { today, target: b.input.target, rules: rules.nutrition, body: b.input.body })
    expect((await listTargets()).map((t) => t.kcal)).toEqual([3500, 3700])
    expect(await db.checkins.count()).toBe(1)
    expect(await lastCheckin()).toMatchObject({ id: accepted.id, decision: 'accepted', targetId: accepted.targetId, outcome: 'proposal' })
  })

  it('accepting energy and then protein on the same day: one check-in row keeps the decision, one target has both changes and the note', async () => {
    await saveTarget(input(3500), '2026-10-01')
    await weighIns(0.6) // 0.6 kg a week, the 7-day average is 98.94 kg
    await meals(3450, 14)
    const a = await evaluate()
    expect(a.result).toMatchObject({ outcome: 'proposal', proposalKcal: 3300, proteinRecalc: { proteinG: 198 } })
    const first = await saveCheckin(a.result, { today, decision: 'accepted', target: a.input.target, rules: rules.nutrition, body: a.input.body })
    const note = 'Priberáš rýchlejšie, než je cieľ. Návrh: -200 kcal denne (orientačne).'
    expect((await listTargets())[1]).toMatchObject({ kcal: 3300, proteinG: 190, note })
    const b = await evaluate() // opened again: the energy changed today, the protein offer is still there
    expect(b.result).toMatchObject({ outcome: 'hold_data', reason: 'recent_change', proteinRecalc: { proteinG: 198 } })
    const second = await saveCheckin(b.result, { today, acceptProtein: true, target: b.input.target, rules: rules.nutrition, body: b.input.body })
    const targets = await listTargets()
    expect(targets).toHaveLength(2)
    expect(targets[1]).toMatchObject({ id: first.targetId, validFrom: today, kcal: 3300, proteinG: 198, reason: 'checkin', note })
    expect(targets[1].basis.weightKg).toBeCloseTo(95 + (0.6 / 7) * 46, 9)
    expect(await db.checkins.count()).toBe(1)
    expect(second).toMatchObject({ id: first.id, outcome: 'proposal', proposalKcal: 3300, decision: 'accepted', targetId: targets[1].id })
    expect(await lastCheckin()).toEqual(second)
  })

  it('a decision of the day stays unless a new decision replaces it; a decline never replaces an accepted change', async () => {
    await saveTarget(input(3500), '2026-10-01')
    await weighIns(0.1)
    await meals(3450, 14)
    const { input: i, result } = await evaluate()
    const opts = { today, target: i.target, rules: rules.nutrition, body: i.body }
    await saveCheckin(result, { ...opts, decision: 'declined' })
    await saveCheckin({ ...result, outcome: 'on_track', proposalKcal: undefined }, opts) // saved again without a decision
    expect(await lastCheckin()).toMatchObject({ outcome: 'proposal', proposalKcal: 3700, decision: 'declined' })
    const accepted = await saveCheckin(result, { ...opts, decision: 'accepted' })
    expect(accepted).toMatchObject({ decision: 'accepted', targetId: expect.any(String) })
    await saveCheckin(result, { ...opts, decision: 'declined' })
    expect(await lastCheckin()).toMatchObject({ decision: 'accepted', targetId: accepted.targetId })
    expect((await listTargets()).map((t) => t.kcal)).toEqual([3500, 3700])
    expect(await db.checkins.count()).toBe(1)
  })

  it('acceptProtein changes protein and not the energy; the last energy change stays', async () => {
    await saveTarget(input(3500), '2026-10-01')
    await weighIns(0.35) // the 7-day average is 97.3 kg, inside the band
    const { input: i, result } = await evaluate()
    expect(result).toMatchObject({ outcome: 'on_track', proteinRecalc: { proteinG: 195 } })
    const c = await saveCheckin(result, { today, acceptProtein: true, target: i.target, rules: rules.nutrition, body: i.body })
    const targets = await listTargets()
    expect(targets).toHaveLength(2)
    expect(targets[1]).toMatchObject({ kcal: 3500, proteinG: 195, fatG: 97, carbsG: 462, reason: 'checkin' })
    expect(targets[1].basis.weightKg).toBeCloseTo(97.3, 9)
    expect(lastEnergyChange(targets)).toBe('2026-10-01')
    expect(c).toMatchObject({ outcome: 'on_track', targetId: targets[1].id })
    expect(c.decision).toBeUndefined()
  })

  it('with hidden calories only the fast loss proposal can change the energy, and its note has no numbers', async () => {
    await setSetting('hideCalories', true)
    await saveTarget(input(2700, { goal: 'lose', ratePctPerWeek: -0.5, proteinGPerKg: 2.2, proteinG: 209 }), '2026-10-01')
    await weighIns(-1.2)
    const i = await loadCheckinInput({ ...ctx, settings: { ...settings, hideCalories: true } })
    if (!i) throw new Error('expected a check-in input')
    const result = evaluateCheckin(i)
    expect(result).toMatchObject({ outcome: 'safety', proposalKcal: 2950 })
    const c = await saveCheckin(result, { today, decision: 'accepted', target: i.target, rules: rules.nutrition, body: i.body })
    const t = (await listTargets())[1]
    expect(t).toMatchObject({ kcal: 2950, goal: 'lose', reason: 'checkin', note: 'Hmotnosť klesá rýchlejšie, než je pre telo dobré. Návrh: jesť o niečo viac. Zváž aj podporu odborníka.' })
    expect(t.note).not.toMatch(/kcal|\d{3}/)
    expect(c).toMatchObject({ outcome: 'safety', decision: 'accepted', targetId: t.id })
  })

  it('lastCheckin and listCheckins (newest first)', async () => {
    expect(await lastCheckin()).toBeNull()
    expect(await listCheckins()).toEqual([])
    await saveTarget(input(3500), '2026-10-01')
    await saveWeight(95, today)
    const { input: i, result } = await evaluate()
    for (const d of ['2026-12-07', '2026-12-21', '2026-12-14']) await saveCheckin(result, { today: d, target: i.target, rules: rules.nutrition, body: i.body })
    expect((await listCheckins()).map((c) => c.date)).toEqual(['2026-12-21', '2026-12-14', '2026-12-07'])
    expect((await lastCheckin())?.date).toBe('2026-12-21')
  })

  it('the check-in weekday setting defaults to the rule (Monday)', async () => {
    expect(await getSetting('checkinWeekday')).toBe(rules.nutrition.checkin.weekdayDefault)
    expect(SETTINGS_DEFAULT.checkinWeekday).toBe(1)
  })
})
