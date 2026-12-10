import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { db } from './db'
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
