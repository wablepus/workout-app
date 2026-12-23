// Export and import of all data to a single JSON file (spec 4.10). Data never leaves the phone except in this file.
import type { Table } from 'dexie'
import { db, NUTRITION_SCHEMA_VERSION, NUTRITION_SETTING_KEYS, SCHEMA_VERSION, setSetting, type SettingRow } from './db'
import { pluralEn, tr } from '../core/i18n'
import { fmtInt, plural, todayStr } from '../core/text'

/** Tables intentionally left out of the backup (none so far). A new table is included in the backup automatically; a test checks this. */
export const EXCLUDED_TABLES: string[] = []
export const backupTables = (): string[] => db.tables.map((t) => t.name).filter((n) => !EXCLUDED_TABLES.includes(n))

/** `fromSchemaVersion`: the schema of the file before migrateBackup raised it (set by parseBackup, not written to files). */
export interface Backup { app: 'workout-app'; schemaVersion: number; fromSchemaVersion?: number; staticDataVersion?: string; exportedAt: string; tables: Record<string, Record<string, unknown>[]> }

/** All tables are read in one read transaction, so the file is one consistent state (a write meanwhile is either in it or not). */
export async function exportData(staticDataVersion?: string): Promise<{ json: string; filename: string; counts: Record<string, number> }> {
  const tables: Backup['tables'] = {}
  const counts: Record<string, number> = {}
  const names = backupTables()
  await db.transaction('r', names.map((t) => db.table(t)), async () => {
    for (const t of names) { const rows = (await db.table(t).toArray()) as Record<string, unknown>[]; tables[t] = rows; counts[t] = rows.length }
  })
  const b: Backup = { app: 'workout-app', schemaVersion: SCHEMA_VERSION, staticDataVersion, exportedAt: new Date().toISOString(), tables }
  return { json: JSON.stringify(b), filename: `workout-app-zaloha-${todayStr()}.json`, counts }
}

export async function markBackupDone(): Promise<void> { await setSetting('lastBackupAt', new Date().toISOString()); await setSetting('backupSnoozedUntil', null) }

/** File download (Blob + <a download>); works in Chrome on Android and on desktop. */
export function downloadFile(filename: string, json: string): void {
  const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }))
  const a = document.createElement('a')
  a.href = url; a.download = filename
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

const keyPathOf = (t: string): string => String(db.table(t).schema.primKey.keyPath)

/** Migrates an older backup schema to the current one. With db.version(n), add step n-1 -> n here (same as in the Dexie upgrade). */
export function migrateBackup(b: Backup): Backup {
  let cur = b
  // if (cur.schemaVersion === 1) cur = { ...cur, schemaVersion: 2, tables: { ...cur.tables /* change */ } }
  if (cur.schemaVersion < SCHEMA_VERSION) cur = { ...cur, schemaVersion: SCHEMA_VERSION }
  return cur
}

/** What to do after picking a wrong file: which file is the right one (the name exportData gives it, the same in both languages). */
const PICK_OWN_FILE = tr(
  'Vyber súbor, ktorý vytvorila táto aplikácia tlačidlom Zálohovať dáta. Jeho názov sa začína workout-app-zaloha.',
  'Choose a file that this app created with the button Back up data. Its name starts with workout-app-zaloha.',
)
const NOT_READABLE = `${tr('Súbor sa nedá prečítať.', 'The file cannot be read.')} ${PICK_OWN_FILE}`
const NOT_OURS = `${tr('Toto nie je záloha z tejto aplikácie.', 'This is not a backup from this app.')} ${PICK_OWN_FILE}`
const DAMAGED = tr('Súbor zálohy je poškodený alebo neúplný, preto sa z neho nedá obnoviť. Vyber inú zálohu.', 'The backup file is damaged or incomplete, so it cannot be restored. Choose another backup.')
const TOO_NEW = tr(
  'Záloha je z novšej verzie aplikácie, než je táto. Aktualizuj aplikáciu a potom súbor vyber znova.',
  'The backup is from a newer version of the app than this one. Update the app and then choose the file again.',
)

type FieldCheck = (v: unknown) => boolean
const text: FieldCheck = (v) => typeof v === 'string' && v !== ''
const number: FieldCheck = (v) => typeof v === 'number' && Number.isFinite(v)
const time: FieldCheck = (v) => typeof v === 'string' && !Number.isNaN(Date.parse(v))
const day: FieldCheck = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)
const oneOf = (...values: string[]): FieldCheck => (v) => values.includes(v as string)
/**
 * Fields the screens sort, group and count by in the rows of a workout: a row without one of them would import and then break
 * História or the workout screen. ONLY fields that every version of the app has written since the first one belong here (optional
 * ones and those added later never do), otherwise a real older backup would be refused.
 */
const REQUIRED: Record<string, readonly (readonly [field: string, ok: FieldCheck])[]> = {
  workoutSessions: [['date', day], ['startedAt', time], ['status', oneOf('in_progress', 'done', 'abandoned')]],
  sessionExercises: [
    ['sessionId', text], ['exerciseId', text], ['order', number], ['status', oneOf('planned', 'done', 'skipped', 'swapped')],
    ['prescription', (v) => !!v && typeof v === 'object' && number((v as { sets?: unknown }).sets)],
  ],
  setLogs: [['sessionId', text], ['sessionExerciseId', text], ['exerciseId', text], ['setIndex', number], ['kind', oneOf('warmup', 'work')], ['completedAt', time]],
}
/** The first row of a table that lacks a required field, with that field. */
function brokenRow(table: string, rows: Record<string, unknown>[], key: string): { id: string; field: string } | null {
  const checks = REQUIRED[table]
  if (!checks) return null
  for (const r of rows) for (const [field, ok] of checks) if (!ok(r[field])) return { id: String(r[key]), field }
  return null
}

/**
 * Reads and checks a backup file. A failure has two parts: `error` is the plain sentence for the person with the next step,
 * `detail` is the technical reason (for whoever looks for the cause), never part of the main sentence.
 */
export function parseBackup(text: string): { ok: true; backup: Backup; counts: Record<string, number> } | { ok: false; error: string; detail: string } {
  let raw: unknown
  try { raw = JSON.parse(text) } catch { return { ok: false, error: NOT_READABLE, detail: tr('Obsah súboru nie je JSON.', 'The content of the file is not JSON.') } }
  const x = raw as Partial<Backup>
  if (!x || x.app !== 'workout-app') return { ok: false, error: NOT_OURS, detail: tr('V súbore chýba označenie aplikácie (app).', 'The file has no mark of the app (app).') }
  if (typeof x.schemaVersion !== 'number') return { ok: false, error: DAMAGED, detail: tr('Chýba číslo schémy (schemaVersion).', 'The schema number is missing (schemaVersion).') }
  if (x.schemaVersion > SCHEMA_VERSION) return { ok: false, error: TOO_NEW, detail: tr(`Schéma zálohy je ${x.schemaVersion}, táto verzia pozná najviac ${SCHEMA_VERSION}.`, `The schema of the backup is ${x.schemaVersion}, this version knows at most ${SCHEMA_VERSION}.`) }
  if (!x.tables || typeof x.tables !== 'object') return { ok: false, error: DAMAGED, detail: tr('Chýbajú tabuľky (tables).', 'The tables are missing (tables).') }
  const known = new Set(backupTables())
  const counts: Record<string, number> = {}
  for (const [t, rows] of Object.entries(x.tables)) {
    if (!known.has(t)) continue // unknown tables from future versions are ignored
    if (!Array.isArray(rows)) return { ok: false, error: DAMAGED, detail: tr(`Tabuľka ${t} nie je zoznam.`, `The table ${t} is not a list.`) }
    const key = keyPathOf(t)
    if (rows.some((r) => !r || typeof r !== 'object' || (r as Record<string, unknown>)[key] == null)) return { ok: false, error: DAMAGED, detail: tr(`Tabuľka ${t} obsahuje záznam bez kľúča ${key}.`, `The table ${t} contains a record without the key ${key}.`) }
    const broken = brokenRow(t, rows as Record<string, unknown>[], key)
    if (broken) return { ok: false, error: DAMAGED, detail: tr(`Tabuľka ${t}: záznam ${broken.id} nemá platné pole ${broken.field}.`, `The table ${t}: the record ${broken.id} has no valid field ${broken.field}.`) }
    counts[t] = rows.length
  }
  return { ok: true, backup: migrateBackup({ ...(x as Backup), fromSchemaVersion: x.schemaVersion }), counts }
}

/**
 * A backup the app made itself and kept (the copy taken before a replace, db/safetyCopy.ts): parsed and brought to the current
 * schema, not checked row by row. It is the app's own state and must come back exactly as it was. Null when it cannot be read.
 */
export function readOwnBackup(json: string): Backup | null {
  try {
    const x = JSON.parse(json) as Partial<Backup> | null
    if (!x || x.app !== 'workout-app' || typeof x.schemaVersion !== 'number' || !x.tables || typeof x.tables !== 'object') return null
    return migrateBackup({ ...(x as Backup), fromSchemaVersion: x.schemaVersion })
  } catch { return null }
}

/** How many rows the app holds now in the tables a backup contains: what a replace import would delete. */
export async function currentCounts(b: Backup): Promise<Record<string, number>> {
  const present = backupTables().filter((t) => Array.isArray(b.tables[t]))
  const n = await Promise.all(present.map((t) => db.table(t).count()))
  return Object.fromEntries(present.map((t, i) => [t, n[i]]))
}

/** The tables a person recognises by their rows, with the forms of the noun for a count (English has two: `few` is not used). */
const COUNTED: readonly (readonly [table: string, one: string, few: string, many: string])[] = tr([
  ['workoutSessions', 'tréning', 'tréningy', 'tréningov'],
  ['setLogs', 'séria', 'série', 'sérií'],
  ['weightEntries', 'váženie', 'váženia', 'vážení'],
  ['meals', 'jedlo', 'jedlá', 'jedál'],
], [
  ['workoutSessions', 'workout', 'workouts', 'workouts'],
  ['setLogs', 'set', 'sets', 'sets'],
  ['weightEntries', 'weigh-in', 'weigh-ins', 'weigh-ins'],
  ['meals', 'meal', 'meals', 'meals'],
])

/** "12 tréningov, 1 240 sérií a 30 vážení" from the counts of tables; a table without rows is left out, '' when there is nothing to name. */
export function countsText(counts: Record<string, number>): string {
  const parts = COUNTED.filter(([t]) => (counts[t] ?? 0) > 0).map(([t, one, few, many]) => `${fmtInt(counts[t])} ${tr(plural(counts[t], one, few, many), pluralEn(counts[t], one, many))}`)
  return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} ${tr('a', 'and')} ${parts[parts.length - 1]}` : parts[0] ?? ''
}

/**
 * The question before a replace import: what the app holds now and would lose, and that the app sets it aside on the phone first
 * (db/safetyCopy.ts), so it can be put back. `current`: the result of currentCounts, so only the tables the file replaces are
 * named (the others stay). `earlier`: the row counts of the copy the last replace set aside, when there is one. The app keeps a
 * single copy, so this replace discards that one, and the question names what it holds.
 */
export function replaceQuestion(current: Record<string, number>, earlier?: Record<string, number> | null): string {
  const rows = countsText(current)
  const rest = ['profile', 'locations', 'settings'].every((t) => t in current) ? tr('profil, miesta a nastavenia', 'the profile, places and settings') : ''
  const lost = rows && rest ? tr(`${rows}, a tiež ${rest}`, `${rows}, and also ${rest}`) : rows || rest
  const question = tr(
    `Nahradiť všetko zálohou? ${lost ? `Zmaže sa, čo je teraz v aplikácii: ${lost}.` : 'Zmaže sa, čo je teraz v aplikácii.'} Odloží sa to v tomto telefóne a dá sa to vrátiť.`,
    `Replace everything with the backup? This deletes what is in the app now${lost ? `: ${lost}` : ''}. It is set aside on this phone and can be put back.`,
  )
  const discarded = earlier ? countsText(earlier) : ''
  return discarded ? `${question} ${tr(`Dáta odložené pri minulom nahradení (${discarded}) sa tým zahodia.`, `The data set aside at the last replace (${discarded}) is discarded by this.`)}` : question
}

/**
 * Whether a replace needs its question. It does not on a fresh install, where there are no records to lose. An earlier copy with
 * records counts too: a replace would discard it, and after a replace with a wrong file that copy is the only place the records are.
 */
export const replaceNeedsQuestion = (current: Record<string, number>, earlier?: Record<string, number> | null): boolean => !!countsText(current) || !!(earlier && countsText(earlier))

const stamp = (o: Record<string, unknown>): string => String(o.updatedAt ?? o.lastPerformedAt ?? o.completedAt ?? '')

/**
 * Merge of one weigh-in: the newer row wins on the same id, and a day keeps one weigh-in (the average is computed over days), so a
 * row of another id on the same day is replaced when it is older and the incoming row is skipped when it is not.
 */
async function mergeWeighIn(table: Table, r: Record<string, unknown>): Promise<void> {
  const cur = (await table.get(r.id as string)) as Record<string, unknown> | undefined
  if (cur && stamp(r) <= stamp(cur)) return
  const sameDay = ((await table.where('date').equals(r.date as string).toArray()) as Record<string, unknown>[]).filter((x) => x.id !== r.id)
  if (sameDay.some((x) => stamp(x) >= stamp(r))) return
  await table.bulkDelete(sameDay.map((x) => x.id as string))
  await table.put(r)
}

/**
 * replace: replaces the tables contained in the file (keeps the others). merge: adds missing records, the newer record wins on the
 * same key (weigh-ins: also on the same day); settings are not changed.
 */
export async function importBackup(b: Backup, mode: 'replace' | 'merge'): Promise<void> {
  const present = backupTables().filter((t) => Array.isArray(b.tables[t]))
  await db.transaction('rw', present.map((t) => db.table(t)), async () => {
    for (const t of present) {
      const rows = b.tables[t]
      const table = db.table(t)
      if (mode === 'replace') {
        // a file from before the nutrition module knows nothing of its settings: keep the current ones it does not contain
        const old = (b.fromSchemaVersion ?? b.schemaVersion) < NUTRITION_SCHEMA_VERSION
        const inFile = new Set(rows.map((r) => r.key))
        const keep = t === 'settings' && old ? ((await table.bulkGet(NUTRITION_SETTING_KEYS.filter((k) => !inFile.has(k)) as string[])) as (SettingRow | undefined)[]).filter((r): r is SettingRow => !!r) : []
        await table.clear(); await table.bulkPut(rows)
        if (keep.length) await table.bulkPut(keep)
        continue
      }
      const k = keyPathOf(t)
      if (t === 'settings') { for (const r of rows) if (!(await table.get(r[k] as string))) await table.put(r); continue }
      if (t === 'weightEntries') { for (const r of rows) await mergeWeighIn(table, r); continue }
      for (const r of rows) {
        const cur = (await table.get(r[k] as string)) as Record<string, unknown> | undefined
        if (!cur || stamp(r) > stamp(cur)) await table.put(r)
      }
    }
  })
}
