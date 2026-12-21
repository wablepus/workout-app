import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { db, getSetting, NUTRITION_SETTING_KEYS, SETTINGS_DEFAULT, setSetting } from './db'
import { EXCLUDED_TABLES, backupTables, exportData, importBackup, parseBackup } from './backup'
import { defaultGym, defaultHome, defaultLimitations } from './defaults'
import type { Rules } from '../core/types'
import rulesJson from '../../data/rules.json'

const rules = rulesJson as unknown as Rules
const t = (s: string) => `2026-12-10T${s}:00.000Z`

async function seed() {
  await db.locations.bulkPut([defaultHome(rules), defaultGym()])
  await db.limitations.bulkPut(defaultLimitations())
  await db.workoutSessions.put({ id: 's1', date: '2026-12-10', startedAt: t('10:00'), endedAt: t('11:00'), locationId: 'home', origin: 'manual', templateId: 'UP-A', focus: 'upper', timeBudgetMin: 30, status: 'done', warmupGeneral: false, corrective: { included: false, done: false }, updatedAt: t('11:00') })
  await db.setLogs.put({ id: 'l1', sessionId: 's1', sessionExerciseId: 'e1', exerciseId: 'pushups', setIndex: 1, kind: 'work', loadKg: null, reps: 12, holdSec: null, rir: 2, completedAt: t('10:10') })
  await db.settings.put({ key: 'theme', value: 'dark' })
}

describe('backup', () => {
  beforeEach(async () => { await db.delete(); await db.open() })

  it('export -> import into an empty database restores everything', async () => {
    await seed()
    const { json, counts } = await exportData()
    expect(counts.workoutSessions).toBe(1)
    await db.delete(); await db.open()
    const p = parseBackup(json)
    expect(p.ok).toBe(true)
    if (p.ok) await importBackup(p.backup, 'replace')
    expect(await db.workoutSessions.count()).toBe(1)
    expect((await db.setLogs.get('l1'))?.reps).toBe(12)
    expect((await db.locations.get('home'))?.name).toBe('Doma')
    expect((await db.settings.get('theme'))?.value).toBe('dark')
  })

  it('the backup contains every database table (or it is explicitly excluded)', async () => {
    const { counts } = await exportData()
    for (const t of db.tables.map((x) => x.name)) expect(t in counts || EXCLUDED_TABLES.includes(t), t).toBe(true)
    expect(backupTables().length).toBe(db.tables.length - EXCLUDED_TABLES.length)
  })

  it('a backup of the new tables is restored (nutrition targets and food entries)', async () => {
    const target = { id: 'n1', validFrom: '2026-12-20', goal: 'gain', ratePctPerWeek: 0.3, proteinGPerKg: 2, kcal: 3500, proteinG: 190, fatG: 97, carbsG: 467, fiberG: 25, basis: { bmr: 2063, tdee: 3197, factor: 1.1, activityLevel: 'default', weightKg: 95 }, reason: 'initial', createdAt: t('10:00'), updatedAt: t('10:00') } as const
    await db.nutritionTargets.put(target)
    await db.foodEntries.put({ id: 'f1', date: '2026-12-20', mealId: 'm1', kind: 'quick', snapshot: { name: 'Obed', kcal: 800, protein: 40 }, estimated: true, createdAt: t('12:00'), updatedAt: t('12:00') })
    const { json, counts } = await exportData()
    expect(counts.nutritionTargets).toBe(1)
    expect(counts.foodEntries).toBe(1)
    await db.delete(); await db.open()
    const p = parseBackup(json)
    expect(p.ok).toBe(true)
    if (p.ok) await importBackup(p.backup, 'replace')
    expect(await db.nutritionTargets.get('n1')).toEqual(target)
    expect((await db.foodEntries.get('f1'))?.snapshot.name).toBe('Obed')
  })

  it('a backup from schema 1 (only the original tables) imports and leaves the new tables empty', async () => {
    await db.nutritionTargets.put({ id: 'n1', validFrom: '2026-12-20', goal: 'gain', ratePctPerWeek: 0.3, proteinGPerKg: 2, kcal: 3500, proteinG: 190, fatG: 97, carbsG: 467, fiberG: 25, basis: { bmr: 2063, tdee: 3197, factor: 1.1, activityLevel: 'default', weightKg: 95 }, reason: 'initial', createdAt: t('10:00'), updatedAt: t('10:00') })
    const old = { app: 'workout-app', schemaVersion: 1, exportedAt: t('09:00'), tables: { workoutSessions: [{ id: 's1', date: '2026-12-10', startedAt: t('10:00'), status: 'done', updatedAt: t('11:00') }], settings: [{ key: 'theme', value: 'dark' }] } }
    const p = parseBackup(JSON.stringify(old))
    expect(p.ok).toBe(true)
    if (p.ok) {
      expect(p.backup.schemaVersion).toBe(2)
      await importBackup(p.backup, 'replace')
    }
    expect(await db.workoutSessions.count()).toBe(1)
    expect((await db.settings.get('theme'))?.value).toBe('dark')
    expect(await db.nutritionTargets.count()).toBe(1) // tables missing from the file are kept, not cleared
    await db.nutritionTargets.clear()
    if (p.ok) await importBackup(p.backup, 'replace')
    expect(await db.nutritionTargets.count()).toBe(0)
    expect(await db.foodEntries.count()).toBe(0)
  })

  it('merge adds missing records', async () => {
    await seed()
    const { json } = await exportData()
    await db.setLogs.clear()
    const p = parseBackup(json)
    expect(p.ok).toBe(true)
    if (p.ok) await importBackup(p.backup, 'merge')
    expect(await db.setLogs.count()).toBe(1)
  })

  it('replace clears only the tables contained in the file', async () => {
    await seed()
    const b = { app: 'workout-app', schemaVersion: 1, exportedAt: '', tables: { workoutSessions: [] } }
    const p = parseBackup(JSON.stringify(b))
    expect(p.ok).toBe(true)
    if (p.ok) await importBackup(p.backup, 'replace')
    expect(await db.workoutSessions.count()).toBe(0)
    expect(await db.locations.count()).toBe(2)
    expect(await db.settings.count()).toBe(1)
  })

  it('rejects a record without a key', () => {
    expect(parseBackup(JSON.stringify({ app: 'workout-app', schemaVersion: 1, tables: { setLogs: [{ reps: 1 }] } })).ok).toBe(false)
  })

  it('merge: the newer record wins, local settings stay', async () => {
    await seed()
    const { json } = await exportData()
    await db.workoutSessions.update('s1', { note: 'lokálna zmena', updatedAt: t('12:00') })
    await db.settings.put({ key: 'theme', value: 'light' })
    const p = parseBackup(json)
    expect(p.ok).toBe(true)
    if (p.ok) await importBackup(p.backup, 'merge')
    expect((await db.workoutSessions.get('s1'))?.note).toBe('lokálna zmena')
    expect((await db.settings.get('theme'))?.value).toBe('light')
  })

  it('rejects a foreign file and a newer schema', () => {
    expect(parseBackup('{"a":1}').ok).toBe(false)
    expect(parseBackup('nie json').ok).toBe(false)
    expect(parseBackup(JSON.stringify({ app: 'workout-app', schemaVersion: 99, tables: {} })).ok).toBe(false)
  })
})

describe('replace import and the nutrition settings', () => {
  beforeEach(async () => { await db.delete(); await db.open() })
  const target = { id: 'tg', validFrom: '2026-12-20', goal: 'gain', ratePctPerWeek: 0.3, proteinGPerKg: 2, kcal: 3500, proteinG: 190, fatG: 97, carbsG: 467, fiberG: 25, basis: { bmr: 2063, tdee: 3197, factor: 1.1, activityLevel: 'default', weightKg: 95 }, reason: 'initial', createdAt: t('09:00'), updatedAt: t('09:00') } as const
  async function seedNutrition() {
    await db.nutritionTargets.put({ ...target })
    await setSetting('nutritionSafety', { pregnancy: false, edHistory: true, answeredAt: t('09:00') })
    await setSetting('hideCalories', true)
    await setSetting('theme', 'light')
  }

  it('a schema 1 file keeps the current nutrition settings, applies its own settings and leaves the targets', async () => {
    await seedNutrition()
    const file = { app: 'workout-app', schemaVersion: 1, exportedAt: t('08:00'), tables: { settings: [{ key: 'theme', value: 'dark' }, { key: 'fontScale', value: 1.3 }] } }
    const p = parseBackup(JSON.stringify(file))
    expect(p.ok).toBe(true)
    if (!p.ok) return
    expect(p.backup.fromSchemaVersion).toBe(1)
    await importBackup(p.backup, 'replace')
    expect(await getSetting('hideCalories')).toBe(true)
    expect((await getSetting('nutritionSafety'))?.edHistory).toBe(true)
    expect(await getSetting('theme')).toBe('dark')
    expect(await getSetting('fontScale')).toBe(1.3)
    expect(await db.nutritionTargets.count()).toBe(1)
  })

  it('a schema 2 file does replace the nutrition settings', async () => {
    await seedNutrition()
    const file = { app: 'workout-app', schemaVersion: 2, exportedAt: t('08:00'), tables: { settings: [{ key: 'theme', value: 'dark' }] } }
    const p = parseBackup(JSON.stringify(file))
    expect(p.ok).toBe(true)
    if (!p.ok) return
    await importBackup(p.backup, 'replace')
    expect(await getSetting('hideCalories')).toBe(false)
    expect(await getSetting('nutritionSafety')).toBeNull()
    expect(await getSetting('theme')).toBe('dark')
  })
})

describe('nutrition setting keys', () => {
  /** The settings of schema 1 (before the nutrition module), frozen: every setting added later is a nutrition setting. */
  const SCHEMA1_KEYS = ['theme', 'fontScale', 'restSound', 'restVibrate', 'keepScreenOn', 'showImages', 'backupReminderDays', 'lastBackupAt', 'backupSnoozedUntil', 'persistGranted', 'onboardingDone', 'disclaimerAcceptedAt', 'carryOver', 'welcomePending']
  it('lists every setting added after schema 1, so a replace import of an old backup keeps them', () => {
    const added = Object.keys(SETTINGS_DEFAULT).filter((k) => !SCHEMA1_KEYS.includes(k))
    expect(added.length).toBeGreaterThan(9)
    for (const k of added) expect(NUTRITION_SETTING_KEYS, `${k} is new since schema 1: add it to NUTRITION_SETTING_KEYS`).toContain(k)
    for (const k of NUTRITION_SETTING_KEYS) expect(SCHEMA1_KEYS).not.toContain(k)
  })
})

describe('weigh-ins in a merge import', () => {
  beforeEach(async () => { await db.delete(); await db.open() })
  const file = (rows: Record<string, unknown>[]) => ({ app: 'workout-app' as const, schemaVersion: 2, exportedAt: t('08:00'), tables: { weightEntries: rows } })
  it('keeps one weigh-in per day: the newest updatedAt wins, whatever its id', async () => {
    await db.weightEntries.bulkPut([{ id: 'a', date: '2026-12-19', kg: 95, updatedAt: t('07:00') }, { id: 'b', date: '2026-12-20', kg: 96, updatedAt: t('07:00') }])
    await importBackup(file([
      { id: 'x', date: '2026-12-19', kg: 94, updatedAt: t('09:00') }, // newer than a: replaces it
      { id: 'y', date: '2026-12-20', kg: 99, updatedAt: t('06:00') }, // older than b: skipped
      { id: 'z', date: '2026-12-21', kg: 97, updatedAt: t('06:00') }, // a new day
      { id: 'z2', date: '2026-12-21', kg: 98, updatedAt: t('08:00') }, // two rows of one day in the file: the newer one stays
    ]), 'merge')
    const rows = await db.weightEntries.orderBy('date').toArray()
    expect(rows.map((r) => [r.id, r.date, r.kg])).toEqual([['x', '2026-12-19', 94], ['b', '2026-12-20', 96], ['z2', '2026-12-21', 98]])
  })
  it('the same id keeps the newer row as before', async () => {
    await db.weightEntries.put({ id: 'a', date: '2026-12-19', kg: 95, updatedAt: t('09:00') })
    await importBackup(file([{ id: 'a', date: '2026-12-19', kg: 90, updatedAt: t('07:00') }]), 'merge')
    expect((await db.weightEntries.get('a'))?.kg).toBe(95)
    await importBackup(file([{ id: 'a', date: '2026-12-19', kg: 91, updatedAt: t('10:00') }]), 'merge')
    expect(await db.weightEntries.toArray()).toEqual([{ id: 'a', date: '2026-12-19', kg: 91, updatedAt: t('10:00') }])
  })
})
