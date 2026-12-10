import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import exercisesJson from '../../data/exercises.json'
import rulesJson from '../../data/rules.json'
import type { Exercise, Limitation, Rules, Workout } from '../core/types'
import { db } from './db'
import { defaultGym, defaultHome, defaultLimitations } from './defaults'
import { deleteSession, finishSession, logSet, startSession, swapExercise } from './repo'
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
