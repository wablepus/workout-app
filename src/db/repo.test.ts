import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import exercisesJson from '../../data/exercises.json'
import rulesJson from '../../data/rules.json'
import type { Exercise, Limitation, Rules, Workout } from '../core/types'
import { db } from './db'
import { defaultGym, defaultHome, defaultLimitations } from './defaults'
import { closeStaleSession, deleteSession, deleteSet, finishSession, logSet, rebuildDerived, restoreExercise, skipExercise, startSession, swapExercise } from './repo'
import { prescribe } from '../core/generator'

const exercises = (exercisesJson as unknown as { exercises: Exercise[] }).exercises
const rules = rulesJson as unknown as Rules
const byId = new Map(exercises.map((e) => [e.id, e]))
const home = defaultHome(rules)
const locations = [home, defaultGym()]
const ctx = { byId, rules, locations }
const row = byId.get('one-arm-dumbbell-row')!
const curl = byId.get('hammer-curls')!

function workout(): Workout {
  const rx = prescribe(row, home, undefined, rules)
  return { locationId: 'home', focus: 'upper', templateId: 'UP-A', budgetMin: null, blocks: [{ items: [{ exerciseId: row.id, slotKey: 'hpull', priority: 1, role: 'main', rx, alternatives: [] }], warmupSets: 0 }], warmupGeneral: false, corrective: [], estimateSec: 0, moved: [], movedPatterns: [], applied: [], dropped: [] }
}

beforeEach(async () => {
  await db.delete(); await db.open()
  await db.locations.bulkPut(locations)
  await db.limitations.bulkPut(defaultLimitations().map((l): Limitation => ({ ...l, status: 'active' })))
})

describe('workout in the database', () => {
  it('a second unfinished workout cannot be started', async () => {
    await startSession(workout(), byId, 'manual')
    await expect(startSession(workout(), byId, 'manual')).rejects.toThrow()
  })

  it('a swap after logged sets creates a new row and the old sets stay with the original exercise', async () => {
    const id = await startSession(workout(), byId, 'manual')
    const se = (await db.sessionExercises.where('sessionId').equals(id).first())!
    await logSet(se, { loadKg: 8, reps: 10, holdSec: null, rir: 2 })
    const newId = await swapExercise(se, curl, prescribe(curl, home, undefined, rules))
    expect(newId).not.toBe(se.id)
    expect((await db.sessionExercises.get(se.id))!.status).toBe('swapped')
    expect((await db.sessionExercises.get(newId))!.exerciseId).toBe(curl.id)
    expect(await db.setLogs.where('sessionExerciseId').equals(newId).count()).toBe(0)
    await finishSession(id, ctx)
    expect(await db.exerciseState.get(curl.id)).toBeUndefined() // the new exercise did not get sets that are not its own
    expect((await db.exerciseState.get(row.id))!.lastLoadKg).toBe(8)
  })

  it('a swap without sets changes the exercise in place', async () => {
    const id = await startSession(workout(), byId, 'manual')
    const se = (await db.sessionExercises.where('sessionId').equals(id).first())!
    expect(await swapExercise(se, curl, prescribe(curl, home, undefined, rules))).toBe(se.id)
    expect((await db.sessionExercises.get(se.id))!.exerciseId).toBe(curl.id)
  })

  it('finishing is idempotent (a double tap does not double progression or records)', async () => {
    const id = await startSession(workout(), byId, 'manual')
    const se = (await db.sessionExercises.where('sessionId').equals(id).first())!
    for (let i = 0; i < 3; i++) await logSet(se, { loadKg: 8, reps: 4, holdSec: null, rir: 1 })
    await Promise.all([finishSession(id, ctx), finishSession(id, ctx)])
    const st = (await db.exerciseState.get(row.id))!
    expect(st.lowStreak).toBe(1)
    expect((await db.workoutSessions.get(id))!.status).toBe('done')
  })

  it('an incomplete exercise does not advance the weight or the range', async () => {
    const id = await startSession(workout(), byId, 'manual')
    const se = (await db.sessionExercises.where('sessionId').equals(id).first())!
    await logSet(se, { loadKg: 8, reps: 30, holdSec: null, rir: 0 })
    await finishSession(id, ctx)
    const sug = (await db.exerciseState.get(row.id))!.nextSuggestion!
    expect(sug.loadKg).toBe(8)
    expect(sug.repMax).toBe(row && rules.repProfiles[row.repProfile].hypertrophyReps![1])
  })

  it('deleting a workout recomputes suggestions and records from history', async () => {
    const a = await startSession(workout(), byId, 'manual')
    const sa = (await db.sessionExercises.where('sessionId').equals(a).first())!
    for (let i = 0; i < 3; i++) await logSet(sa, { loadKg: 5.5, reps: 10, holdSec: null, rir: 2 })
    await finishSession(a, ctx)
    const b = await startSession(workout(), byId, 'manual')
    const sb = (await db.sessionExercises.where('sessionId').equals(b).first())!
    for (let i = 0; i < 3; i++) await logSet(sb, { loadKg: 10.5, reps: 10, holdSec: null, rir: 2 })
    await finishSession(b, ctx)
    expect((await db.exerciseState.get(row.id))!.bestLoadKg).toBe(10.5)
    expect(await db.personalRecords.count()).toBeGreaterThan(0)
    await deleteSession(b, ctx)
    expect((await db.exerciseState.get(row.id))!.bestLoadKg).toBe(5.5)
    expect(await db.personalRecords.count()).toBe(0)
  })

  it('volume with two dumbbells counts both dumbbells', async () => {
    const w = workout()
    const rx = prescribe(curl, home, undefined, rules)
    w.blocks = [{ items: [{ exerciseId: curl.id, slotKey: 'bi', priority: 3, role: 'isolation', rx, alternatives: [] }], warmupSets: 0 }]
    const id = await startSession(w, byId, 'manual')
    const se = (await db.sessionExercises.where('sessionId').equals(id).first())!
    await logSet(se, { loadKg: 8, reps: 10, holdSec: null, rir: 2 })
    const s = await finishSession(id, ctx)
    expect(rx.implementsCount).toBe(2)
    expect(s.summary!.totalVolumeKg).toBe(160)
  })
})

describe('progression fixes in the database', () => {
  it('a time-cut exercise (2 of 2 sets at the top, baseSets 3) advances when the workout is finished', async () => {
    const w = workout()
    const rx = w.blocks[0].items[0].rx
    const top = rx.reps![1]
    w.blocks[0].items[0].rx = { ...rx, sets: 2 } // cut by time, baseSets stays
    expect(rx.baseSets).toBe(3)
    const id = await startSession(w, byId, 'manual')
    const se = (await db.sessionExercises.where('sessionId').equals(id).first())!
    for (let i = 0; i < 2; i++) await logSet(se, { loadKg: 8, reps: top, holdSec: null, rir: 1 })
    await finishSession(id, ctx)
    const sug = (await db.exerciseState.get(row.id))!.nextSuggestion!
    expect(sug.loadKg === 8 && sug.repMax === top, 'weight or range advanced').toBe(false)
    expect(sug.sets).toBe(3)
  })

  it('the same exercise twice in one workout (swap A -> B -> A) is progressed once', async () => {
    const id = await startSession(workout(), byId, 'manual')
    const se = (await db.sessionExercises.where('sessionId').equals(id).first())!
    await logSet(se, { loadKg: 8, reps: 4, holdSec: null, rir: 1 })
    const curlId = await swapExercise(se, curl, prescribe(curl, home, undefined, rules)) // new row, the logged set stays with the row
    const backId = await swapExercise((await db.sessionExercises.get(curlId))!, row, prescribe(row, home, undefined, rules)) // in place, no sets yet
    expect(backId).toBe(curlId)
    const back = (await db.sessionExercises.get(backId))!
    for (let i = 0; i < 2; i++) await logSet(back, { loadKg: 8, reps: 4, holdSec: null, rir: 1 })
    await finishSession(id, ctx)
    const st = (await db.exerciseState.get(row.id))!
    // counted twice, this would be the second weak workout in a row and the weight would drop
    expect(st.lowStreak).toBe(1)
    expect(st.stallCount).toBe(0)
    expect(st.lastReps).toEqual([4, 4, 4])
    expect(st.nextSuggestion?.loadKg).toBe(8)
  })

  it('rebuilding history keeps progression of workouts at an archived location', async () => {
    const id = await startSession(workout(), byId, 'manual')
    const se = (await db.sessionExercises.where('sessionId').equals(id).first())!
    for (let i = 0; i < 3; i++) await logSet(se, { loadKg: 8, reps: 10, holdSec: null, rir: 2 })
    await finishSession(id, ctx)
    const before = (await db.exerciseState.get(row.id))!
    await db.locations.put({ ...home, archived: true })
    await rebuildDerived({ byId, rules, locations: [defaultGym()] }) // the UI passes only active locations
    const after = await db.exerciseState.get(row.id)
    expect(after?.lastLoadKg).toBe(8)
    expect(after?.byLocation?.home).toEqual(before.byLocation?.home)
    expect(after?.nextSuggestion).toEqual(before.nextSuggestion)
  })

  it('closing a stale workout finishes it at the time of the last set, without sets it is abandoned', async () => {
    const a = await startSession(workout(), byId, 'manual')
    const sa = (await db.sessionExercises.where('sessionId').equals(a).first())!
    const l1 = await logSet(sa, { loadKg: 8, reps: 10, holdSec: null, rir: 2 })
    const l2 = await logSet(sa, { loadKg: 8, reps: 10, holdSec: null, rir: 2 })
    await db.workoutSessions.update(a, { startedAt: '2026-12-10T09:50:00.000Z' })
    await db.setLogs.update(l1.id, { completedAt: '2026-12-10T10:00:00.000Z' })
    await db.setLogs.update(l2.id, { completedAt: '2026-12-10T10:20:00.000Z' })
    expect(await closeStaleSession(a, ctx)).toBe('finished')
    const done = (await db.workoutSessions.get(a))!
    expect(done.status).toBe('done')
    expect(done.endedAt).toBe('2026-12-10T10:20:00.000Z')
    expect(done.summary?.durationMin).toBe(30)
    expect((await db.exerciseState.get(row.id))?.lastLoadKg).toBe(8)
    expect(await closeStaleSession(a, ctx)).toBe('finished') // a second call changes nothing
    expect((await db.workoutSessions.get(a))!.status).toBe('done')

    const b = await startSession(workout(), byId, 'manual')
    expect(await closeStaleSession(b, ctx)).toBe('abandoned')
    const abandoned = (await db.workoutSessions.get(b))!
    expect(abandoned.status).toBe('abandoned')
    expect(abandoned.summary).toBeUndefined()
    expect(await closeStaleSession(b, ctx)).toBe('abandoned')
  })
})

describe('undo during a workout', () => {
  it('deleting the only set of an exercise puts it back to planned, with sets left it stays done', async () => {
    const id = await startSession(workout(), byId, 'manual')
    const se = (await db.sessionExercises.where('sessionId').equals(id).first())!
    const a = await logSet(se, { loadKg: 8, reps: 10, holdSec: null, rir: 2 })
    const b = await logSet(se, { loadKg: 8, reps: 9, holdSec: null, rir: 1 })
    await deleteSet(b.id)
    expect((await db.sessionExercises.get(se.id))!.status).toBe('done')
    await deleteSet(a.id)
    expect((await db.sessionExercises.get(se.id))!.status).toBe('planned')
    expect(await db.setLogs.where('sessionId').equals(id).count()).toBe(0)
  })

  it('a skipped exercise can be brought back: planned without sets, done with sets', async () => {
    const id = await startSession(workout(), byId, 'manual')
    const se = (await db.sessionExercises.where('sessionId').equals(id).first())!
    await skipExercise(se.id)
    await restoreExercise(se.id)
    expect((await db.sessionExercises.get(se.id))!.status).toBe('planned')
    await logSet(se, { loadKg: 8, reps: 10, holdSec: null, rir: 2 })
    await skipExercise(se.id)
    await restoreExercise(se.id)
    expect((await db.sessionExercises.get(se.id))!.status).toBe('done')
  })

  it('restore does not touch an exercise that was swapped', async () => {
    const id = await startSession(workout(), byId, 'manual')
    const se = (await db.sessionExercises.where('sessionId').equals(id).first())!
    await logSet(se, { loadKg: 8, reps: 10, holdSec: null, rir: 2 })
    await swapExercise(se, curl, prescribe(curl, home, undefined, rules))
    await restoreExercise(se.id)
    expect((await db.sessionExercises.get(se.id))!.status).toBe('swapped')
  })
})
