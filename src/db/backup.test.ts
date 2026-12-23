import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { db, getSetting, NUTRITION_SETTING_KEYS, SETTINGS_DEFAULT, setSetting } from './db'
import { EXCLUDED_TABLES, backupTables, countsText, currentCounts, exportData, importBackup, parseBackup, replaceNeedsQuestion, replaceQuestion } from './backup'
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

describe('what a rejected backup file says', () => {
  const fail = (text: string) => { const p = parseBackup(text); if (p.ok) throw new Error('expected a rejected file'); return p }
  const TECHNICAL = /JSON|schém|tabuľk|kľúč|schemaVersion/i

  it('the main sentence is plain and gives the next step; the technical reason is only in the detail', () => {
    const files = [
      'nie json',
      '{"a":1}',
      'null',
      JSON.stringify({ app: 'workout-app', tables: {} }),
      JSON.stringify({ app: 'workout-app', schemaVersion: 99, tables: {} }),
      JSON.stringify({ app: 'workout-app', schemaVersion: 1 }),
      JSON.stringify({ app: 'workout-app', schemaVersion: 1, tables: { setLogs: 'x' } }),
      JSON.stringify({ app: 'workout-app', schemaVersion: 1, tables: { setLogs: [{ reps: 1 }] } }),
    ]
    for (const f of files) {
      const p = fail(f)
      expect(p.error, f).not.toMatch(TECHNICAL)
      expect(p.error, f).toMatch(/Vyber|Aktualizuj/)
      expect(p.detail, f).not.toBe('')
    }
  })

  it('a file that is not a backup of this app points at the right file and its name', () => {
    expect(fail('nie json').error).toBe('Súbor sa nedá prečítať. Vyber súbor, ktorý vytvorila táto aplikácia tlačidlom Zálohovať dáta. Jeho názov sa začína workout-app-zaloha.')
    expect(fail('{"a":1}').error).toBe('Toto nie je záloha z tejto aplikácie. Vyber súbor, ktorý vytvorila táto aplikácia tlačidlom Zálohovať dáta. Jeho názov sa začína workout-app-zaloha.')
  })

  it('the name in the advice is the name the export gives the file', async () => {
    expect((await exportData()).filename.startsWith('workout-app-zaloha')).toBe(true)
  })

  it('a newer schema asks for an update, a missing schema number is a damaged file', () => {
    const newer = fail(JSON.stringify({ app: 'workout-app', schemaVersion: 99, tables: {} }))
    expect(newer.error).toBe('Záloha je z novšej verzie aplikácie, než je táto. Aktualizuj aplikáciu a potom súbor vyber znova.')
    expect(newer.detail).toContain('99')
    expect(fail(JSON.stringify({ app: 'workout-app', tables: {} })).error).toContain('poškodený alebo neúplný')
  })

  it('the detail names the table and the key of a broken record', () => {
    expect(fail(JSON.stringify({ app: 'workout-app', schemaVersion: 1, tables: { setLogs: [{ reps: 1 }] } })).detail).toBe('Tabuľka setLogs obsahuje záznam bez kľúča id.')
    expect(fail(JSON.stringify({ app: 'workout-app', schemaVersion: 1, tables: { setLogs: 'x' } })).detail).toBe('Tabuľka setLogs nie je zoznam.')
  })
})

describe('fields a backup file must have in its workouts and sets', () => {
  const file = (tables: object) => JSON.stringify({ app: 'workout-app', schemaVersion: 2, exportedAt: t('09:00'), tables })
  const s = { id: 's1', date: '2026-12-10', startedAt: t('10:00'), status: 'done' }
  const e = { id: 'e1', sessionId: 's1', exerciseId: 'pushups', order: 0, status: 'done', prescription: { sets: 3 } }
  const l = { id: 'l1', sessionId: 's1', sessionExerciseId: 'e1', exerciseId: 'pushups', setIndex: 1, kind: 'work', completedAt: t('10:10') }
  const rejected = (tables: object) => { const p = parseBackup(file(tables)); if (p.ok) throw new Error('expected a rejected file'); return p }

  it('a file with them passes, with or without the optional ones', () => {
    expect(parseBackup(file({ workoutSessions: [s], sessionExercises: [e], setLogs: [l] })).ok).toBe(true)
    expect(parseBackup(file({ workoutSessions: [{ ...s, endedAt: t('11:00'), note: 'ok', pauses: [] }], setLogs: [{ ...l, loadKg: null, reps: 12, holdSec: null, rir: 2 }] })).ok).toBe(true)
  })

  it('what the app itself exports passes', async () => {
    await db.delete(); await db.open()
    await seed()
    expect(parseBackup((await exportData()).json).ok).toBe(true)
  })

  it('a workout without its date, its start or a known state is a damaged file', () => {
    const cases: [string, unknown][] = [['startedAt', undefined], ['startedAt', 'yesterday'], ['startedAt', 0], ['date', '10. 12. 2026'], ['date', undefined], ['status', 'paused'], ['status', undefined]]
    for (const [field, bad] of cases) {
      const p = rejected({ workoutSessions: [s, { ...s, id: 's2', [field]: bad }] })
      expect(p.error, field).toBe('Súbor zálohy je poškodený alebo neúplný, preto sa z neho nedá obnoviť. Vyber inú zálohu.')
      expect(p.detail, field).toBe(`Tabuľka workoutSessions: záznam s2 nemá platné pole ${field}.`)
    }
  })

  it('an exercise of a workout needs its workout, its exercise, its order, its state and the number of sets', () => {
    const cases: [string, unknown][] = [['sessionId', undefined], ['exerciseId', ''], ['order', '1'], ['status', 'later'], ['prescription', undefined], ['prescription', { reps: [8, 12] }], ['prescription', 'x']]
    for (const [field, bad] of cases) expect(rejected({ sessionExercises: [{ ...e, [field]: bad }] }).detail, field).toBe(`Tabuľka sessionExercises: záznam e1 nemá platné pole ${field}.`)
  })

  it('a set needs its workout, its row, its exercise, its number, its kind and its time', () => {
    const cases: [string, unknown][] = [['sessionId', undefined], ['sessionExerciseId', 7], ['exerciseId', undefined], ['setIndex', undefined], ['setIndex', '2'], ['kind', 'rest'], ['completedAt', undefined], ['completedAt', 'soon']]
    for (const [field, bad] of cases) expect(rejected({ setLogs: [{ ...l, [field]: bad }] }).detail, field).toBe(`Tabuľka setLogs: záznam l1 nemá platné pole ${field}.`)
  })

  it('the rows of the other tables are checked for their key only, as before', () => {
    expect(parseBackup(file({ weightEntries: [{ id: 'w1' }], settings: [{ key: 'theme' }] })).ok).toBe(true)
  })

  it('a damaged file changes nothing: it never reaches the import', async () => {
    await db.delete(); await db.open()
    await seed()
    expect(parseBackup(file({ workoutSessions: [{ id: 's9', date: '2026-12-10', status: 'done' }] })).ok).toBe(false)
    expect(await db.workoutSessions.count()).toBe(1)
  })
})

describe('what a replace import would delete', () => {
  beforeEach(async () => { await db.delete(); await db.open() })

  it('counts the rows the app holds now, only in the tables the file contains', async () => {
    await seed()
    await db.weightEntries.put({ id: 'w1', date: '2026-12-10', kg: 95, updatedAt: t('07:00') })
    const full = parseBackup((await exportData()).json)
    const partial = parseBackup(JSON.stringify({ app: 'workout-app', schemaVersion: 1, exportedAt: '', tables: { workoutSessions: [], setLogs: [] } }))
    if (!full.ok || !partial.ok) throw new Error('expected readable backups')
    await db.setLogs.put({ id: 'l2', sessionId: 's1', sessionExerciseId: 'e1', exerciseId: 'pushups', setIndex: 2, kind: 'work', loadKg: null, reps: 10, holdSec: null, rir: 2, completedAt: t('10:15') })
    const all = await currentCounts(full.backup)
    expect(all.workoutSessions).toBe(1)
    expect(all.setLogs).toBe(2) // the database as it is now, not the file
    expect(all.weightEntries).toBe(1)
    expect(all.locations).toBe(2)
    expect(Object.keys(all).sort()).toEqual(backupTables().sort())
    expect(await currentCounts(partial.backup)).toEqual({ workoutSessions: 1, setLogs: 2 })
  })

  it('names the counts with the right noun forms and a space in thousands', () => {
    expect(countsText({ workoutSessions: 1, setLogs: 3, weightEntries: 5, meals: 2 })).toBe('1 tréning, 3 série, 5 vážení a 2 jedlá')
    expect(countsText({ workoutSessions: 12, setLogs: 1240 })).toBe('12 tréningov a 1\u00a0240 sérií')
    expect(countsText({ workoutSessions: 0, setLogs: 0, weightEntries: 4, locations: 2 })).toBe('4 váženia')
    expect(countsText({ locations: 2, settings: 9 })).toBe('')
  })

  it('the question names what is lost, and that the app sets it aside on the phone', () => {
    const aside = 'Odloží sa to v tomto telefóne a dá sa to vrátiť.'
    expect(replaceQuestion({ workoutSessions: 12, setLogs: 240, weightEntries: 30, meals: 0, profile: 1, locations: 2, settings: 9 }))
      .toBe(`Nahradiť všetko zálohou? Zmaže sa, čo je teraz v aplikácii: 12 tréningov, 240 sérií a 30 vážení, a tiež profil, miesta a nastavenia. ${aside}`)
    // an app without workouts still loses its profile, places and settings
    expect(replaceQuestion({ workoutSessions: 0, setLogs: 0, profile: 1, locations: 2, settings: 9 }))
      .toBe(`Nahradiť všetko zálohou? Zmaže sa, čo je teraz v aplikácii: profil, miesta a nastavenia. ${aside}`)
    // a file with the workout tables only keeps the profile, the places and the settings of the app, so it does not name them
    expect(replaceQuestion({ workoutSessions: 2, setLogs: 0 })).toBe(`Nahradiť všetko zálohou? Zmaže sa, čo je teraz v aplikácii: 2 tréningy. ${aside}`)
    expect(replaceQuestion({})).toBe(`Nahradiť všetko zálohou? Zmaže sa, čo je teraz v aplikácii. ${aside}`)
    // the copy is in the same browser storage, so the question must not promise more than that
    expect(replaceQuestion({})).not.toMatch(/Nedá sa to vrátiť|záloh[ay] ostane/)
  })

  it('the app keeps one copy: the question names the earlier one that this replace would discard', () => {
    const q = 'Nahradiť všetko zálohou? Zmaže sa, čo je teraz v aplikácii: 2 tréningy. Odloží sa to v tomto telefóne a dá sa to vrátiť.'
    expect(replaceQuestion({ workoutSessions: 2 }, { workoutSessions: 12, setLogs: 240 })).toBe(`${q} Dáta odložené pri minulom nahradení (12 tréningov a 240 sérií) sa tým zahodia.`)
    // also when the app itself holds nothing a person would miss: the earlier copy is then the only thing at stake
    expect(replaceQuestion({}, { weightEntries: 3 })).toBe('Nahradiť všetko zálohou? Zmaže sa, čo je teraz v aplikácii. Odloží sa to v tomto telefóne a dá sa to vrátiť. Dáta odložené pri minulom nahradení (3 váženia) sa tým zahodia.')
    // an earlier copy without workouts, weigh-ins or meals is not worth a sentence
    expect(replaceQuestion({ workoutSessions: 2 }, { settings: 9 })).toBe(q)
    expect(replaceQuestion({ workoutSessions: 2 }, null)).toBe(q)
  })

  it('a replace needs no question only when neither the app nor an earlier copy holds records', () => {
    expect(replaceNeedsQuestion({}, null)).toBe(false)
    expect(replaceNeedsQuestion({ settings: 9, profile: 1 }, { settings: 9 })).toBe(false)
    expect(replaceNeedsQuestion({ workoutSessions: 1 }, null)).toBe(true)
    expect(replaceNeedsQuestion({}, { workoutSessions: 1 })).toBe(true)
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

describe('backup texts in English', () => {
  // the sentences and the nouns are built when the module loads
  const english = async () => {
    vi.resetModules()
    ;(await import('../core/i18n')).setLang('en')
    return import('./backup')
  }
  it('a rejected file: the sentence for the person and the technical detail', async () => {
    const en = await english()
    const fail = (text: string) => { const p = en.parseBackup(text); if (p.ok) throw new Error('expected a rejected file'); return p }
    const own = 'Choose a file that this app created with the button Back up data. Its name starts with workout-app-zaloha.'
    expect(fail('nie json')).toMatchObject({ error: `The file cannot be read. ${own}`, detail: 'The content of the file is not JSON.' })
    expect(fail('{"a":1}')).toMatchObject({ error: `This is not a backup from this app. ${own}`, detail: 'The file has no mark of the app (app).' })
    expect(fail(JSON.stringify({ app: 'workout-app', schemaVersion: 99, tables: {} }))).toMatchObject({
      error: 'The backup is from a newer version of the app than this one. Update the app and then choose the file again.', detail: 'The schema of the backup is 99, this version knows at most 2.',
    })
    const damaged = 'The backup file is damaged or incomplete, so it cannot be restored. Choose another backup.'
    const file = (o: object) => fail(JSON.stringify({ app: 'workout-app', schemaVersion: 1, ...o }))
    expect(fail(JSON.stringify({ app: 'workout-app' }))).toMatchObject({ error: damaged, detail: 'The schema number is missing (schemaVersion).' })
    expect(file({})).toMatchObject({ error: damaged, detail: 'The tables are missing (tables).' })
    expect(file({ tables: { setLogs: 'x' } })).toMatchObject({ error: damaged, detail: 'The table setLogs is not a list.' })
    expect(file({ tables: { setLogs: [{ reps: 1 }] } })).toMatchObject({ error: damaged, detail: 'The table setLogs contains a record without the key id.' })
    expect(file({ tables: { workoutSessions: [{ id: 's1', date: '2026-12-10', status: 'done' }] } })).toMatchObject({ error: damaged, detail: 'The table workoutSessions: the record s1 has no valid field startedAt.' })
  })
  it('the question before a replace import', async () => {
    const en = await english()
    expect(en.countsText({ workoutSessions: 1, setLogs: 1240, weightEntries: 1, meals: 2 })).toBe('1 workout, 1,240 sets, 1 weigh-in and 2 meals')
    expect(en.replaceQuestion({ workoutSessions: 12, setLogs: 1, profile: 1, locations: 2, settings: 9 }))
      .toBe('Replace everything with the backup? This deletes what is in the app now: 12 workouts and 1 set, and also the profile, places and settings. It is set aside on this phone and can be put back.')
    expect(en.replaceQuestion({ workoutSessions: 0, profile: 1, locations: 2, settings: 9 })).toBe('Replace everything with the backup? This deletes what is in the app now: the profile, places and settings. It is set aside on this phone and can be put back.')
    expect(en.replaceQuestion({})).toBe('Replace everything with the backup? This deletes what is in the app now. It is set aside on this phone and can be put back.')
    expect(en.replaceQuestion({}, { workoutSessions: 12, setLogs: 1 })).toBe('Replace everything with the backup? This deletes what is in the app now. It is set aside on this phone and can be put back. The data set aside at the last replace (12 workouts and 1 set) is discarded by this.')
  })
})
