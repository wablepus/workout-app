import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, describe, expect, it } from 'vitest'
import { AppDB } from './db'

const NAME = 'upgrade-test'
// the exact stores of schema version 1 (as released before the nutrition module)
const V1 = {
  profile: 'id',
  weightEntries: 'id, date',
  limitations: 'id, code, status',
  locations: 'id, kind, archived',
  exercisePrefs: 'exerciseId, favorite, banned',
  workoutSessions: 'id, date, status, locationId',
  sessionExercises: 'id, sessionId, exerciseId',
  setLogs: 'id, sessionId, sessionExerciseId, [exerciseId+completedAt]',
  exerciseState: 'exerciseId',
  personalRecords: 'id, exerciseId, date',
  correctiveLogs: 'id, date',
  settings: 'key',
}
const NEW_TABLES = ['nutritionTargets', 'foodEntries', 'meals', 'savedMeals', 'customFoods', 'nutritionDays', 'checkins']

afterEach(async () => { await Dexie.delete(NAME) })

describe('Dexie upgrade from schema 1 to 2', () => {
  it('keeps the old rows and adds empty nutrition tables', async () => {
    const old = new Dexie(NAME)
    old.version(1).stores(V1)
    await old.open()
    await old.table('profile').put({ id: 'me', sex: 'male', ageYears: 26, heightCm: 198, plannedSessionsPerWeek: 3, activityLevel: 'default', updatedAt: 'x' })
    await old.table('weightEntries').put({ id: 'w1', date: '2026-12-20', kg: 95, updatedAt: 'x' })
    await old.table('workoutSessions').put({ id: 's1', date: '2026-12-10', status: 'done', locationId: 'home', updatedAt: 'x' })
    old.close()

    const db = new AppDB(NAME)
    await db.open()
    expect(db.verno).toBe(2)
    expect(await db.profile.get('me')).toMatchObject({ sex: 'male', heightCm: 198 })
    expect(await db.weightEntries.where('date').equals('2026-12-20').first()).toMatchObject({ kg: 95 })
    expect(await db.workoutSessions.where('status').equals('done').count()).toBe(1)
    for (const t of NEW_TABLES) expect(await db.table(t).count()).toBe(0)
    db.close()
  })
})
