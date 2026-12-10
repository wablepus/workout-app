import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import exercisesJson from '../../data/exercises.json'
import rulesJson from '../../data/rules.json'
import type { Exercise, Limitation, Rules, Workout } from '../core/types'
import { db } from './db'
import { defaultGym, defaultHome, defaultLimitations } from './defaults'
import { abandonSession, addExerciseToSession, addedOrder, closeStaleSession, deleteFinishedSet, deleteSession, deleteSet, finishSession, hideExercise, loadExerciseLogData, logSet, rebuildDerived, removeEmptyExercise, restoreExercise, restorePref, revertSwap, savePref, skipExercise, startSession, swapExercise, unhideExercise, updateFinishedSet } from './repo'
import { buildCorrective, buildPool, prescribe } from '../core/generator'
import { nextTarget } from '../core/session'
import { exerciseLog } from '../core/progress'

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

describe('undo of swap and add during a workout', () => {
  it('undo of a swap in place puts the original exercise back', async () => {
    const id = await startSession(workout(), byId, 'manual')
    const se = (await db.sessionExercises.where('sessionId').equals(id).first())!
    const newId = await swapExercise(se, curl, prescribe(curl, home, undefined, rules))
    expect(await revertSwap(se, newId)).toBe(true)
    const back = (await db.sessionExercises.get(se.id))!
    expect(back.exerciseId).toBe(row.id)
    expect(back.prescription).toEqual(se.prescription)
    expect(back.swappedFromExerciseId).toBeUndefined()
  })

  it('undo of a swap after logged sets removes the new row and keeps the old sets', async () => {
    const id = await startSession(workout(), byId, 'manual')
    const se = (await db.sessionExercises.where('sessionId').equals(id).first())!
    await logSet(se, { loadKg: 8, reps: 10, holdSec: null, rir: 2 })
    const before = (await db.sessionExercises.get(se.id))!
    const newId = await swapExercise(before, curl, prescribe(curl, home, undefined, rules))
    expect(await revertSwap(before, newId)).toBe(true)
    expect(await db.sessionExercises.get(newId)).toBeUndefined()
    expect((await db.sessionExercises.get(se.id))!.status).toBe('done')
    expect(await db.setLogs.where('sessionExerciseId').equals(se.id).count()).toBe(1)
  })

  it('undo of a swap is refused once a set is logged on the new exercise', async () => {
    const id = await startSession(workout(), byId, 'manual')
    const se = (await db.sessionExercises.where('sessionId').equals(id).first())!
    const newId = await swapExercise(se, curl, prescribe(curl, home, undefined, rules))
    await logSet((await db.sessionExercises.get(newId))!, { loadKg: 8, reps: 10, holdSec: null, rir: 2 })
    expect(await revertSwap(se, newId)).toBe(false)
    expect((await db.sessionExercises.get(newId))!.exerciseId).toBe(curl.id)
  })

  it('an added exercise can be removed again only while it has no sets', async () => {
    const id = await startSession(workout(), byId, 'manual')
    const a = await addExerciseToSession(id, curl, prescribe(curl, home, undefined, rules))
    expect((await db.sessionExercises.get(a))!.exerciseId).toBe(curl.id)
    expect(await removeEmptyExercise(a)).toBe(true)
    expect(await db.sessionExercises.get(a)).toBeUndefined()
    const b = await addExerciseToSession(id, curl, prescribe(curl, home, undefined, rules))
    await logSet((await db.sessionExercises.get(b))!, { loadKg: 8, reps: 10, holdSec: null, rir: 2 })
    expect(await removeEmptyExercise(b)).toBe(false)
    expect(await db.sessionExercises.get(b)).toBeDefined()
  })
})

describe('hidden exercises ("Neponúkať tento cvik") and the sensitive wrist', () => {
  it('hiding bans the exercise with the reason and date, keeps the own note, clears the favourite and can be undone', async () => {
    await db.exercisePrefs.put({ exerciseId: row.id, favorite: true, banned: false, note: 'sedadlo na 4', updatedAt: '2026-01-01T00:00:00Z' })
    const prev = await hideExercise(row.id, 'wrist_pain')
    const p = (await db.exercisePrefs.get(row.id))!
    expect(p).toMatchObject({ banned: true, favorite: false, note: 'sedadlo na 4', bannedReason: 'wrist_pain' })
    expect(p.bannedAt).toBeTruthy()
    const prefs = Object.fromEntries((await db.exercisePrefs.toArray()).map((x) => [x.exerciseId, x]))
    expect(buildPool(exercises, home, [], prefs, rules).some((e) => e.ex.id === row.id)).toBe(false)
    await restorePref(row.id, prev)
    expect(await db.exercisePrefs.get(row.id)).toEqual(prev)
  })
  it('undo of hiding an exercise without a preference removes the row', async () => {
    const prev = await hideExercise(curl.id, 'swap')
    expect(prev).toBeUndefined()
    expect((await db.exercisePrefs.get(curl.id))!.bannedReason).toBe('swap')
    await restorePref(curl.id, prev)
    expect(await db.exercisePrefs.get(curl.id)).toBeUndefined()
  })
  it('cancelling ("Zrušiť") offers the exercise again and forgets the reason', async () => {
    await hideExercise(row.id, 'wrist_pain')
    await unhideExercise(row.id)
    const p = (await db.exercisePrefs.get(row.id))!
    expect(p.banned).toBe(false)
    expect(p.bannedReason).toBeUndefined()
    expect(p.bannedAt).toBeUndefined()
    await unhideExercise('not-there') // nothing to cancel
    expect(await db.exercisePrefs.get('not-there')).toBeUndefined()
  })
  it('a workout started with "Dnes citlivé zápästie" keeps the flag for swaps', async () => {
    const id = await startSession({ ...workout(), sensitiveWrist: true }, byId, 'manual')
    expect((await db.workoutSessions.get(id))!.sensitiveWrist).toBe(true)
    await abandonSession(id)
    const plain = await startSession(workout(), byId, 'manual')
    expect((await db.workoutSessions.get(plain))!.sensitiveWrist).toBeUndefined()
  })
})

describe('phase B2: added exercise order, editing a finished workout, preferences, exercise log', () => {
  const withCorrective = (): Workout => ({ ...workout(), corrective: buildCorrective(rules, defaultLimitations().map((l): Limitation => ({ ...l, status: 'active' })), exercises, home, {}) })

  it('an added exercise goes before the corrective block, a second one after the first; without a block it is appended', async () => {
    const id = await startSession(withCorrective(), byId, 'manual')
    const a = await addExerciseToSession(id, curl, prescribe(curl, home, undefined, rules))
    const b = await addExerciseToSession(id, byId.get('dumbbell-floor-press')!, prescribe(byId.get('dumbbell-floor-press')!, home, undefined, rules))
    const rows = (await db.sessionExercises.where('sessionId').equals(id).sortBy('order'))
    expect(rows.length).toBeGreaterThan(3)
    expect(rows.map((r) => r.id).slice(0, 3)).toEqual([rows[0].id, a, b])
    expect(rows.slice(3).every((r) => r.isCorrective)).toBe(true)
    expect(nextTarget(rows, [])!.item.exerciseId).toBe(row.id)
    await abandonSession(id)
    const plain = await startSession(workout(), byId, 'manual')
    const c = await addExerciseToSession(plain, curl, prescribe(curl, home, undefined, rules))
    expect((await db.sessionExercises.get(c))!.order).toBe(1)
    expect(addedOrder([{ order: 0, isCorrective: true }, { order: 1, isCorrective: true }])).toBe(2) // a standalone corrective block: appended
  })

  it('editing a set of a finished workout rebuilds progression, records and the workout summary', async () => {
    const a = await startSession(workout(), byId, 'manual')
    const sa = (await db.sessionExercises.where('sessionId').equals(a).first())!
    for (let i = 0; i < 3; i++) await logSet(sa, { loadKg: 5.5, reps: 10, holdSec: null, rir: 2 })
    await finishSession(a, ctx)
    const b = await startSession(workout(), byId, 'manual')
    const sb = (await db.sessionExercises.where('sessionId').equals(b).first())!
    const logs = []
    for (let i = 0; i < 3; i++) logs.push(await logSet(sb, { loadKg: 8, reps: 10, holdSec: null, rir: 2 }))
    await finishSession(b, ctx)
    expect((await db.exerciseState.get(row.id))!.bestLoadKg).toBe(8)
    expect((await db.workoutSessions.get(b))!.summary!.prs.length).toBe(1)
    // a typo: the weight was 10,5 kg, not 8
    await updateFinishedSet(logs[0].id, { loadKg: 10.5 }, ctx)
    const st = (await db.exerciseState.get(row.id))!
    expect(st.bestLoadKg).toBe(10.5)
    expect(st.lastLoadKg).toBe(10.5)
    const s = (await db.workoutSessions.get(b))!
    expect(s.summary!.totalVolumeKg).toBe(Math.round((10.5 + 8 + 8) * 10))
    expect(s.summary!.prs.join(' ')).toMatch(/10,5 kg/)
    expect((await db.personalRecords.where('exerciseId').equals(row.id).toArray()).some((r) => r.type === 'load' && r.value === 10.5)).toBe(true)
    // the other way back: the record goes away again
    await updateFinishedSet(logs[0].id, { loadKg: 5.5 }, ctx)
    expect((await db.exerciseState.get(row.id))!.bestLoadKg).toBe(8)
  })

  it('deleting the last set of an exercise in a finished workout marks it skipped and rebuilds', async () => {
    const a = await startSession(workout(), byId, 'manual')
    const sa = (await db.sessionExercises.where('sessionId').equals(a).first())!
    const log = await logSet(sa, { loadKg: 8, reps: 10, holdSec: null, rir: 2 })
    await finishSession(a, ctx)
    expect(await db.exerciseState.get(row.id)).toBeDefined()
    await deleteFinishedSet(log.id, ctx)
    expect((await db.sessionExercises.get(sa.id))!.status).toBe('skipped')
    expect(await db.exerciseState.get(row.id)).toBeUndefined()
    expect((await db.workoutSessions.get(a))!.summary!.totalVolumeKg).toBe(0)
  })

  it('saving a note or a favourite keeps the rest of the preference; a favourite is offered again; an empty note is removed', async () => {
    await hideExercise(row.id, 'wrist_pain')
    await savePref(row.id, { note: '  sedadlo na 4 ' })
    expect(await db.exercisePrefs.get(row.id)).toMatchObject({ banned: true, bannedReason: 'wrist_pain', note: 'sedadlo na 4' })
    await savePref(row.id, { favorite: true })
    const p = (await db.exercisePrefs.get(row.id))!
    expect(p).toMatchObject({ favorite: true, banned: false, note: 'sedadlo na 4' })
    expect(p.bannedReason).toBeUndefined()
    await savePref(row.id, { note: '' })
    expect((await db.exercisePrefs.get(row.id))!.note).toBeUndefined()
    await savePref(curl.id, { note: 'úzky úchop' })
    expect(await db.exercisePrefs.get(curl.id)).toMatchObject({ favorite: false, banned: false, note: 'úzky úchop' })
  })

  it('the exercise log data feeds "Moje tréningy"', async () => {
    for (const load of [5.5, 8]) {
      const id = await startSession(workout(), byId, 'manual')
      const se = (await db.sessionExercises.where('sessionId').equals(id).first())!
      await logSet(se, { loadKg: load, reps: 10, holdSec: null, rir: 2 })
      await finishSession(id, ctx)
    }
    const d = await loadExerciseLogData([row.id])
    const log = exerciseLog(row.id, d.sessions, d.items, d.sets)
    expect(log.map((e) => [e.best.loadKg, e.trend])).toEqual([[8, 'up'], [5.5, null]])
  })
})
