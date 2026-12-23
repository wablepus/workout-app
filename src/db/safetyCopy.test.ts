import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { UserError } from '../core/errors'
import { db } from './db'
import { exportData, parseBackup, type Backup } from './backup'
import { dropSafetyCopy, readSafetyCopy, replaceKeepingCopy, restoreSafetyCopy, safetyCopyText, safetyDb } from './safetyCopy'

const t = (s: string) => `2026-12-10T${s}:00.000Z`
const session = (id: string) => ({ id, date: '2026-12-10', startedAt: t('10:00'), endedAt: t('11:00'), locationId: 'home', origin: 'manual' as const, templateId: 'UP-A', focus: 'upper', timeBudgetMin: 30, status: 'done' as const, warmupGeneral: false, corrective: { included: false, done: false }, updatedAt: t('11:00') })
/** A backup file with the given workouts and one setting, as the app reads it. */
const fileWith = (ids: string[], theme = 'light'): Backup => {
  const p = parseBackup(JSON.stringify({ app: 'workout-app', schemaVersion: 2, exportedAt: t('09:00'), tables: { workoutSessions: ids.map(session), settings: [{ key: 'theme', value: theme }] } }))
  if (!p.ok) throw new Error(p.detail)
  return p.backup
}
const workouts = async () => (await db.workoutSessions.toArray()).map((s) => s.id).sort()
const theme = async () => (await db.settings.get('theme'))?.value
const copied = async () => {
  const c = await readSafetyCopy()
  if (!c) return null
  const p = parseBackup(c.json)
  if (!p.ok) throw new Error(p.detail)
  return { ...c, workouts: (p.backup.tables.workoutSessions ?? []).map((r) => r.id as string).sort() }
}

describe('the copy taken before "Nahradiť všetko"', () => {
  beforeEach(async () => { await db.delete(); await db.open(); await safetyDb.delete(); await safetyDb.open() })
  afterEach(() => { vi.restoreAllMocks() })

  it('a replace sets aside what the app held before it', async () => {
    await db.workoutSessions.bulkPut([session('old1'), session('old2')])
    await db.settings.put({ key: 'theme', value: 'dark' })
    expect(await readSafetyCopy()).toBeNull()
    await replaceKeepingCopy(fileWith(['new1']))
    expect(await workouts()).toEqual(['new1'])
    expect(await theme()).toBe('light')
    const c = await copied()
    expect(c?.workouts).toEqual(['old1', 'old2'])
    expect(c?.counts.workoutSessions).toBe(2)
    expect(Number.isNaN(Date.parse(c?.createdAt ?? ''))).toBe(false)
  })

  it('putting the copy back returns the old data, and what it replaced becomes the copy', async () => {
    await db.workoutSessions.bulkPut([session('old1'), session('old2')])
    await db.settings.put({ key: 'theme', value: 'dark' })
    await replaceKeepingCopy(fileWith(['new1']))
    await restoreSafetyCopy()
    expect(await workouts()).toEqual(['old1', 'old2'])
    expect(await theme()).toBe('dark')
    expect((await copied())?.workouts).toEqual(['new1'])
    // the same step takes it back again
    await restoreSafetyCopy()
    expect(await workouts()).toEqual(['new1'])
    expect((await copied())?.workouts).toEqual(['old1', 'old2'])
  })

  it('the copy holds every table, also those the file did not replace', async () => {
    await db.workoutSessions.put(session('old1'))
    await db.weightEntries.put({ id: 'w1', date: '2026-12-10', kg: 95, updatedAt: t('08:00') })
    await replaceKeepingCopy(fileWith(['new1'])) // the file has no weigh-ins, so the replace keeps them
    await db.weightEntries.put({ id: 'w2', date: '2026-12-11', kg: 94.5, updatedAt: t('08:00') })
    await restoreSafetyCopy()
    expect((await db.weightEntries.toArray()).map((w) => w.id)).toEqual(['w1'])
  })

  it('a replace the database refuses leaves the data and the earlier copy as they were', async () => {
    await db.workoutSessions.put(session('old1'))
    await replaceKeepingCopy(fileWith(['mid1']))
    const before = await readSafetyCopy()
    // a key the database cannot store: the file passes the checks of its content and the write itself fails
    const broken = fileWith(['new1'])
    broken.tables.settings = [{ key: {}, value: 1 }]
    await expect(replaceKeepingCopy(broken)).rejects.toThrow()
    expect(await workouts()).toEqual(['mid1'])
    expect(await readSafetyCopy()).toEqual(before)
  })

  it('a first replace that fails leaves no copy behind', async () => {
    await db.workoutSessions.put(session('old1'))
    const broken = fileWith(['new1'])
    broken.tables.settings = [{ key: {}, value: 1 }]
    await expect(replaceKeepingCopy(broken)).rejects.toThrow()
    expect(await workouts()).toEqual(['old1'])
    expect(await readSafetyCopy()).toBeNull()
  })

  it('without a place for the copy nothing is replaced, and the sentence says so', async () => {
    await db.workoutSessions.put(session('old1'))
    vi.spyOn(safetyDb.copies, 'put').mockRejectedValueOnce(new Dexie.OpenFailedError('no'))
    const e = await replaceKeepingCopy(fileWith(['new1'])).catch((x: unknown) => x)
    expect(e).toBeInstanceOf(UserError)
    expect((e as Error).message).toBe('Súčasné dáta sa nepodarilo odložiť, preto sa nič nenahradilo. Skús to znova.')
    expect(await workouts()).toEqual(['old1'])
    vi.spyOn(safetyDb.copies, 'put').mockRejectedValueOnce(new Dexie.QuotaExceededError('full'))
    const full = await replaceKeepingCopy(fileWith(['new1'])).catch((x: unknown) => x)
    expect((full as Error).message).toBe('Súčasné dáta sa nepodarilo odložiť, lebo úložisko prehliadača je plné. Nič sa nenahradilo. Uvoľni miesto v telefóne a skús to znova.')
    expect(await workouts()).toEqual(['old1'])
  })

  it('a copy that is gone cannot be put back, and the sentence says so', async () => {
    const e = await restoreSafetyCopy().catch((x: unknown) => x)
    expect(e).toBeInstanceOf(UserError)
    expect((e as Error).message).toBe('Odložené dáta už v telefóne nie sú, preto sa nič nezmenilo.')
  })

  it('the copy can be dropped for good', async () => {
    await db.workoutSessions.put(session('old1'))
    await replaceKeepingCopy(fileWith(['new1']))
    await dropSafetyCopy()
    expect(await readSafetyCopy()).toBeNull()
    expect(await workouts()).toEqual(['new1'])
  })

  it('the copy lives outside the main database, so a backup file never carries it', async () => {
    await db.workoutSessions.put(session('old1'))
    await replaceKeepingCopy(fileWith(['new1']))
    expect(db.tables.map((x) => x.name)).not.toContain('copies')
    expect((await exportData()).json).not.toContain('old1')
  })
})

describe('what the screen says about the copy', () => {
  const copy = (counts: Record<string, number>) => ({ createdAt: new Date(2026, 11, 23, 20, 41).toISOString(), counts })

  it('when it was taken and what it holds', () => {
    expect(safetyCopyText(copy({ workoutSessions: 12, setLogs: 240, weightEntries: 30, settings: 9 }))).toBe('Pri poslednom nahradení (23. 12. 2026 o 20:41) sa odložilo, čo bolo v aplikácii: 12 tréningov, 240 sérií a 30 vážení.')
    expect(safetyCopyText({ createdAt: new Date(2026, 0, 5, 7, 5).toISOString(), counts: { workoutSessions: 1 } })).toBe('Pri poslednom nahradení (5. 1. 2026 o 7:05) sa odložilo, čo bolo v aplikácii: 1 tréning.')
  })

  it('an app that held no workouts, weigh-ins or meals', () => {
    expect(safetyCopyText(copy({ workoutSessions: 0, settings: 9 }))).toBe('Pri poslednom nahradení (23. 12. 2026 o 20:41) sa odložilo, čo bolo v aplikácii. Tréningy, váženia ani jedlá v tom neboli.')
  })

  it('in English', async () => {
    vi.resetModules()
    ;(await import('../core/i18n')).setLang('en') // the nouns of the counts are built when the module loads
    const en = await import('./safetyCopy')
    expect(en.safetyCopyText(copy({ workoutSessions: 12, setLogs: 1 }))).toBe('At the last replace (Wed 23 Dec 2026, 20:41) the app set aside what it held: 12 workouts and 1 set.')
    expect(en.safetyCopyText(copy({}))).toBe('At the last replace (Wed 23 Dec 2026, 20:41) the app set aside what it held. There were no workouts, weigh-ins or meals in it.')
  })
})
