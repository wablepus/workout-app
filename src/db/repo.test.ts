import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import exercisesJson from '../../data/exercises.json'
import rulesJson from '../../data/rules.json'
import { setLang } from '../core/i18n'
import type { Exercise, Limitation, Rules, Workout } from '../core/types'
import { db, getSetting } from './db'
import { defaultGym, defaultHome, defaultLimitations } from './defaults'
import { abandonSession, addExerciseToSession, addedOrder, closeStaleSession, deleteFinishedSet, deleteSession, deleteSet, endedToday, finishSession, hideExercise, loadExerciseLogData, logSet, rebuildDerived, removeEmptyExercise, reopenSession, restoreExercise, restorePref, revertSwap, savePref, skipExercise, startSession, swapExercise, unhideExercise, updateFinishedSet } from './repo'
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

describe('taking finishing back ("Pokračovať v tréningu")', () => {
  const press = byId.get('dumbbell-floor-press')!
  /** Three exercises (row, curl, floor press), the corrective block and a pattern that cannot be done at home. */
  const longWorkout = (): Workout => {
    const w = workout()
    const block = (ex: Exercise, slotKey: string) => ({ items: [{ exerciseId: ex.id, slotKey, priority: 2, role: 'accessory' as const, rx: prescribe(ex, home, undefined, rules), alternatives: [] }], warmupSets: 0 })
    return { ...w, blocks: [...w.blocks, block(curl, 'bi'), block(press, 'hpush')], movedPatterns: ['vertical_pull'], corrective: buildCorrective(rules, defaultLimitations().map((l): Limitation => ({ ...l, status: 'active' })), exercises, home, {}) }
  }
  const rowsOf = (id: string) => db.sessionExercises.where('sessionId').equals(id).sortBy('order')
  const setsOf = (id: string) => db.setLogs.where('sessionId').equals(id).sortBy('completedAt')
  const statesNow = async () => (await db.exerciseState.toArray()).sort((a, b) => a.exerciseId.localeCompare(b.exerciseId))
  /** Records without their ids (a recompute writes the same records under new ids). */
  const recordsNow = async () => (await db.personalRecords.toArray()).map(({ id: _id, ...r }) => r).sort((a, b) => `${a.sessionId}${a.exerciseId}${a.type}`.localeCompare(`${b.sessionId}${b.exerciseId}${b.type}`))

  it('a workout finished today is in progress again with its sets; rows, states and records are as before finishing', async () => {
    // two finished workouts first, so there are records before the one that is reopened
    let a = ''
    for (const load of [5.5, 8]) {
      a = await startSession(workout(), byId, 'manual')
      const sa = (await db.sessionExercises.where('sessionId').equals(a).first())!
      for (let i = 0; i < 3; i++) await logSet(sa, { loadKg: load, reps: 10, holdSec: null, rir: 2 })
      await finishSession(a, ctx)
    }

    const b = await startSession(longWorkout(), byId, 'manual')
    const [rowB, curlB, pressB, ...corrB] = await rowsOf(b)
    expect(corrB.length).toBeGreaterThan(0)
    expect(corrB.every((r) => r.isCorrective)).toBe(true)
    for (let i = 0; i < 3; i++) await logSet(rowB, { loadKg: 10.5, reps: 10, holdSec: null, rir: 2 })
    await skipExercise(pressB.id) // skipped by hand; the curl is left planned
    for (const c of corrB) await logSet(c, { loadKg: null, reps: c.prescription.reps?.[0] ?? null, holdSec: c.prescription.hold?.[0] ?? null, rir: null })
    const before = { session: (await db.workoutSessions.get(b))!, rows: await rowsOf(b), sets: await setsOf(b), states: await statesNow(), records: await recordsNow(), sessionA: (await db.workoutSessions.get(a))! }
    expect(before.records.length).toBeGreaterThan(0)
    expect(before.states.find((st) => st.exerciseId === row.id)!.bestLoadKg).toBe(8)

    const done = await finishSession(b, ctx)
    expect(done.status).toBe('done')
    expect(done.corrective.done).toBe(true)
    expect((await db.sessionExercises.get(curlB.id))!.status).toBe('skipped')
    expect((await db.exerciseState.get(row.id))!.bestLoadKg).toBe(10.5)
    expect((await recordsNow()).length).toBeGreaterThan(before.records.length)
    expect(await db.correctiveLogs.count()).toBe(1)
    expect(await getSetting('carryOver')).toEqual(['vertical_pull'])

    const open = await reopenSession(b, ctx)
    expect(open.status).toBe('in_progress')
    const session = (await db.workoutSessions.get(b))!
    expect('endedAt' in session).toBe(false)
    expect('summary' in session).toBe(false)
    // the workout is what it was before finishing, plus the stretch it stayed closed (which its duration will leave out)
    const { pauses, ...asBefore } = session
    expect({ ...asBefore, updatedAt: '' }).toEqual({ ...before.session, updatedAt: '' })
    expect(pauses).toEqual([{ from: done.endedAt, to: session.updatedAt }])
    const rows = await rowsOf(b)
    expect(rows).toEqual(before.rows)
    expect(rows.map((r) => r.status).slice(0, 3)).toEqual(['done', 'planned', 'skipped']) // the exercise skipped by hand stays skipped
    expect(rows.some((r) => 'skippedByFinish' in r)).toBe(false)
    expect(await setsOf(b)).toEqual(before.sets)
    expect(await statesNow()).toEqual(before.states)
    expect(await recordsNow()).toEqual(before.records)
    expect(await db.workoutSessions.get(a)).toEqual(before.sessionA)
    expect(await db.correctiveLogs.count()).toBe(0)
    expect(await getSetting('carryOver')).toEqual(['vertical_pull']) // stays; finishing again derives the same
    expect(nextTarget(rows, await setsOf(b))!.item.id).toBe(curlB.id) // the workout goes on with the exercise that was left

    expect((await reopenSession(b, ctx)).status).toBe('in_progress') // a second call changes nothing
    expect(await rowsOf(b)).toEqual(before.rows)

    const again = await finishSession(b, ctx)
    expect(again.summary!.prs.length).toBeGreaterThan(0)
    expect((await db.exerciseState.get(row.id))!.bestLoadKg).toBe(10.5)
    expect(await db.correctiveLogs.count()).toBe(1)
    expect(await getSetting('carryOver')).toEqual(['vertical_pull'])
  })

  it('refused for a workout that ended before today, for one that was not finished and while another one is in progress', async () => {
    const a = await startSession(workout(), byId, 'manual')
    const sa = (await db.sessionExercises.where('sessionId').equals(a).first())!
    await logSet(sa, { loadKg: 8, reps: 10, holdSec: null, rir: 2 })
    await finishSession(a, ctx)
    const finished = (await db.workoutSessions.get(a))!
    const state = await db.exerciseState.get(row.id)

    await db.workoutSessions.update(a, { endedAt: new Date(Date.now() - 2 * 864e5).toISOString() })
    await expect(reopenSession(a, ctx)).rejects.toThrow(/ukončenom dnes/)
    expect((await db.workoutSessions.get(a))!.status).toBe('done')
    await db.workoutSessions.put(finished)

    const b = await startSession(workout(), byId, 'manual')
    await expect(reopenSession(a, ctx)).rejects.toThrow(/rozpracovaný tréning/)
    expect(await db.workoutSessions.get(a)).toEqual(finished)
    expect(await db.exerciseState.get(row.id)).toEqual(state)

    await abandonSession(b)
    await expect(reopenSession(b, ctx)).rejects.toThrow(/ukončenom dnes/)
    expect((await db.workoutSessions.get(b))!.status).toBe('abandoned')
    await expect(reopenSession('not-there', ctx)).rejects.toThrow(/nenašiel/)

    expect((await reopenSession(a, ctx)).status).toBe('in_progress') // nothing else is in progress now
    expect(await db.exerciseState.get(row.id)).toBeUndefined() // its sets no longer count until it is finished again
  })

  it('"ended today" follows the local date of the end, not of the start', () => {
    const lateEnd = new Date(2026, 11, 10, 23, 30).toISOString() // local time
    expect(endedToday({ status: 'done', endedAt: lateEnd }, '2026-12-10')).toBe(true)
    expect(endedToday({ status: 'done', endedAt: lateEnd }, '2026-12-11')).toBe(false)
    expect(endedToday({ status: 'done', endedAt: new Date(2026, 11, 11, 0, 20).toISOString() }, '2026-12-11')).toBe(true) // started the evening before
    expect(endedToday({ status: 'abandoned', endedAt: lateEnd }, '2026-12-10')).toBe(false)
    expect(endedToday({ status: 'in_progress' }, '2026-12-10')).toBe(false)
    expect(endedToday({ status: 'done', endedAt: new Date().toISOString() })).toBe(true) // the default day is today
  })
})

describe('set numbers after a set is deleted', () => {
  const indexes = async (seId: string) => (await db.setLogs.where('sessionExerciseId').equals(seId).sortBy('completedAt')).map((s) => `${s.kind}${s.setIndex}`).sort()
  it('deleting an earlier set renumbers the rest, so the next set gets a number of its own', async () => {
    const id = await startSession(workout(), byId, 'manual')
    const se = (await db.sessionExercises.where('sessionId').equals(id).first())!
    const a = await logSet(se, { loadKg: 8, reps: 10, holdSec: null, rir: 2 })
    const b = await logSet(se, { loadKg: 8, reps: 9, holdSec: null, rir: 1 })
    await db.setLogs.update(a.id, { completedAt: '2026-12-10T10:00:00.000Z' })
    await db.setLogs.update(b.id, { completedAt: '2026-12-10T10:03:00.000Z' })
    await deleteSet(a.id)
    expect((await db.setLogs.get(b.id))!.setIndex).toBe(1)
    const c = await logSet(se, { loadKg: 8, reps: 8, holdSec: null, rir: 1 })
    expect(c.setIndex).toBe(2)
    expect(await indexes(se.id)).toEqual(['work1', 'work2'])
  })
  it('warm-up sets and work sets are numbered apart', async () => {
    const id = await startSession(workout(), byId, 'manual')
    const se = (await db.sessionExercises.where('sessionId').equals(id).first())!
    const w = await logSet(se, { loadKg: 3, reps: 8, holdSec: null, rir: null, kind: 'warmup' })
    const a = await logSet(se, { loadKg: 8, reps: 10, holdSec: null, rir: 2 })
    const b = await logSet(se, { loadKg: 8, reps: 9, holdSec: null, rir: 1 })
    await db.setLogs.update(w.id, { completedAt: '2026-12-10T09:58:00.000Z' })
    await db.setLogs.update(a.id, { completedAt: '2026-12-10T10:00:00.000Z' })
    await db.setLogs.update(b.id, { completedAt: '2026-12-10T10:03:00.000Z' })
    await deleteSet(a.id)
    expect(await indexes(se.id)).toEqual(['warmup1', 'work1'])
  })
  it('a set deleted from a finished workout renumbers the rest too', async () => {
    const id = await startSession(workout(), byId, 'manual')
    const se = (await db.sessionExercises.where('sessionId').equals(id).first())!
    const a = await logSet(se, { loadKg: 8, reps: 10, holdSec: null, rir: 2 })
    const b = await logSet(se, { loadKg: 8, reps: 9, holdSec: null, rir: 1 })
    const c = await logSet(se, { loadKg: 8, reps: 8, holdSec: null, rir: 1 })
    await db.setLogs.update(a.id, { completedAt: '2026-12-10T10:00:00.000Z' })
    await db.setLogs.update(b.id, { completedAt: '2026-12-10T10:03:00.000Z' })
    await db.setLogs.update(c.id, { completedAt: '2026-12-10T10:06:00.000Z' })
    await finishSession(id, ctx)
    await deleteFinishedSet(a.id, ctx)
    expect((await db.setLogs.get(b.id))!.setIndex).toBe(1)
    expect((await db.setLogs.get(c.id))!.setIndex).toBe(2)
  })
})

describe('the duration of a workout that was opened again', () => {
  afterEach(() => { vi.useRealTimers() })
  const set = { loadKg: 8, reps: 10, holdSec: null, rir: 2 }
  /** A workout started at 09:00 with one set at 09:50, finished at 10:00 (local time of the test zone). */
  async function finishedAtTen(): Promise<string> {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-10T09:00:00'))
    const id = await startSession(workout(), byId, 'manual')
    const se = (await db.sessionExercises.where('sessionId').equals(id).first())!
    vi.setSystemTime(new Date('2026-12-10T09:50:00'))
    await logSet(se, set)
    vi.setSystemTime(new Date('2026-12-10T10:00:00'))
    expect((await finishSession(id, ctx)).summary?.durationMin).toBe(60)
    return id
  }
  it('the hours it stayed closed do not count: 60 minutes and 10 more nine hours later are 70 minutes', async () => {
    const id = await finishedAtTen()
    vi.setSystemTime(new Date('2026-12-10T19:00:00'))
    await reopenSession(id, ctx)
    const se = (await db.sessionExercises.where('sessionId').equals(id).first())!
    await logSet(se, set)
    vi.setSystemTime(new Date('2026-12-10T19:10:00'))
    expect((await finishSession(id, ctx)).summary?.durationMin).toBe(70)
  })
  it('opened again and closed at the time of its last set, which is before the pause, it keeps the time up to that set', async () => {
    const id = await finishedAtTen()
    vi.setSystemTime(new Date('2026-12-10T19:00:00'))
    await reopenSession(id, ctx)
    vi.setSystemTime(new Date('2026-12-10T22:30:00'))
    expect(await closeStaleSession(id, ctx)).toBe('finished')
    expect((await db.workoutSessions.get(id))!.summary?.durationMin).toBe(50)
  })
  it('a second pause adds to the first', async () => {
    const id = await finishedAtTen()
    vi.setSystemTime(new Date('2026-12-10T12:00:00'))
    await reopenSession(id, ctx)
    vi.setSystemTime(new Date('2026-12-10T12:05:00'))
    await finishSession(id, ctx)
    vi.setSystemTime(new Date('2026-12-10T19:00:00'))
    await reopenSession(id, ctx)
    vi.setSystemTime(new Date('2026-12-10T19:10:00'))
    expect((await finishSession(id, ctx)).summary?.durationMin).toBe(75) // 60 + 5 + 10
  })
})

describe('a workout in English', () => {
  beforeEach(() => setLang('en'))
  afterEach(() => setLang('sk'))
  it('the rows keep the English names: started, added, swapped in place and after a set, corrective', async () => {
    const id = await startSession({ ...workout(), corrective: [{ exerciseId: 'plank', sets: 1, holdSec: 30, restSec: 15 }] }, byId, 'manual')
    const names = async () => (await db.sessionExercises.where('sessionId').equals(id).sortBy('order')).map((r) => r.exerciseNameSk)
    expect(await names()).toEqual([row.nameEn, byId.get('plank')!.nameEn])
    const rx = prescribe(curl, home, undefined, rules)
    const added = await addExerciseToSession(id, curl, rx)
    expect((await db.sessionExercises.get(added))!.exerciseNameSk).toBe(curl.nameEn)
    await swapExercise((await db.sessionExercises.get(added))!, row, rx)
    expect((await db.sessionExercises.get(added))!.exerciseNameSk).toBe(row.nameEn)
    await logSet((await db.sessionExercises.get(added))!, { loadKg: 8, reps: 10, holdSec: null, rir: 2 })
    const next = await swapExercise((await db.sessionExercises.get(added))!, curl, rx)
    expect((await db.sessionExercises.get(next))!.exerciseNameSk).toBe(curl.nameEn)
  })
  it('records of the summary', async () => {
    for (const [i, load] of [8, 10.5].entries()) {
      const id = await startSession(workout(), byId, 'manual')
      const se = (await db.sessionExercises.where('sessionId').equals(id).first())!
      await logSet(se, { loadKg: load, reps: 10, holdSec: null, rir: 1 })
      const done = await finishSession(id, ctx)
      if (i === 1) expect(done.summary!.prs).toEqual([`${row.nameEn}: new highest weight 10.5 kg`, `${row.nameEn}: new 1RM estimate 14 kg`])
    }
    const push = byId.get('pushups')!
    for (const [i, reps] of [10, 12].entries()) {
      const id = await startSession({ ...workout(), blocks: [{ items: [{ exerciseId: push.id, slotKey: 'hp', priority: 1, role: 'main', rx: prescribe(push, home, undefined, rules), alternatives: [] }], warmupSets: 0 }] }, byId, 'manual')
      const se = (await db.sessionExercises.where('sessionId').equals(id).first())!
      await logSet(se, { loadKg: null, reps, holdSec: null, rir: 1 })
      const done = await finishSession(id, ctx)
      if (i === 1) expect(done.summary!.prs).toEqual([`${push.nameEn}: new record of 12 reps`])
    }
  })
  it('refusals say what to do', async () => {
    const id = await startSession(workout(), byId, 'manual')
    await expect(startSession(workout(), byId, 'manual')).rejects.toThrow('You already have a workout in progress. Finish it first.')
    await expect(finishSession('not-there', ctx)).rejects.toThrow('The workout was not found.')
    await expect(reopenSession('not-there', ctx)).rejects.toThrow('The workout was not found.')
    await expect(closeStaleSession('not-there', ctx)).rejects.toThrow('The workout was not found.')
    await abandonSession(id)
    await expect(reopenSession(id, ctx)).rejects.toThrow('Only a workout finished today can be continued.')
  })
  it('the first places and limitations are created in English', () => {
    expect([defaultHome(rules).name, defaultGym().name]).toEqual(['Home', 'Gym'])
    expect(defaultHome(rules).equipment.find((e) => e.token === 'pushup_handles')).toMatchObject({ note: 'fixed, no rotation' })
    const [wrist, pelvis] = defaultLimitations()
    expect([wrist.bodyPart, pelvis.bodyPart]).toEqual(['wrist', 'pelvis'])
    expect(wrist.cannot).toBe('Palm support on a flat floor (push-ups, plank on the palms, mountain climbers), the wrist is bent back under load.')
    expect(wrist.can).toBe('Push-ups on fixed handles with a straight wrist, support on the forearms, dumbbells in a neutral grip.')
    expect(pelvis.cannot).toBe('Nothing specific. A slight pelvic tilt.')
    expect(pelvis.can).toBe('Corrective block: mobility and strengthening of the core and the glutes.')
  })
})
