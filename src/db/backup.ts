// Export and import of all data to a single JSON file (spec 4.10). Data never leaves the phone except in this file.
import type { Table } from 'dexie'
import { db, NUTRITION_SCHEMA_VERSION, NUTRITION_SETTING_KEYS, SCHEMA_VERSION, setSetting, type SettingRow } from './db'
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

/** What to do after picking a wrong file: which file is the right one (the name exportData gives it). */
const PICK_OWN_FILE = 'Vyber súbor, ktorý vytvorila táto aplikácia tlačidlom Zálohovať dáta. Jeho názov sa začína workout-app-zaloha.'
const NOT_READABLE = `Súbor sa nedá prečítať. ${PICK_OWN_FILE}`
const NOT_OURS = `Toto nie je záloha z tejto aplikácie. ${PICK_OWN_FILE}`
const DAMAGED = 'Súbor zálohy je poškodený alebo neúplný, preto sa z neho nedá obnoviť. Vyber inú zálohu.'
const TOO_NEW = 'Záloha je z novšej verzie aplikácie, než je táto. Aktualizuj aplikáciu a potom súbor vyber znova.'

/**
 * Reads and checks a backup file. A failure has two parts: `error` is the plain sentence for the person with the next step,
 * `detail` is the technical reason (for whoever looks for the cause), never part of the main sentence.
 */
export function parseBackup(text: string): { ok: true; backup: Backup; counts: Record<string, number> } | { ok: false; error: string; detail: string } {
  let raw: unknown
  try { raw = JSON.parse(text) } catch { return { ok: false, error: NOT_READABLE, detail: 'Obsah súboru nie je JSON.' } }
  const x = raw as Partial<Backup>
  if (!x || x.app !== 'workout-app') return { ok: false, error: NOT_OURS, detail: 'V súbore chýba označenie aplikácie (app).' }
  if (typeof x.schemaVersion !== 'number') return { ok: false, error: DAMAGED, detail: 'Chýba číslo schémy (schemaVersion).' }
  if (x.schemaVersion > SCHEMA_VERSION) return { ok: false, error: TOO_NEW, detail: `Schéma zálohy je ${x.schemaVersion}, táto verzia pozná najviac ${SCHEMA_VERSION}.` }
  if (!x.tables || typeof x.tables !== 'object') return { ok: false, error: DAMAGED, detail: 'Chýbajú tabuľky (tables).' }
  const known = new Set(backupTables())
  const counts: Record<string, number> = {}
  for (const [t, rows] of Object.entries(x.tables)) {
    if (!known.has(t)) continue // unknown tables from future versions are ignored
    if (!Array.isArray(rows)) return { ok: false, error: DAMAGED, detail: `Tabuľka ${t} nie je zoznam.` }
    const key = keyPathOf(t)
    if (rows.some((r) => !r || typeof r !== 'object' || (r as Record<string, unknown>)[key] == null)) return { ok: false, error: DAMAGED, detail: `Tabuľka ${t} obsahuje záznam bez kľúča ${key}.` }
    counts[t] = rows.length
  }
  return { ok: true, backup: migrateBackup({ ...(x as Backup), fromSchemaVersion: x.schemaVersion }), counts }
}

/** How many rows the app holds now in the tables a backup contains: what a replace import would delete. */
export async function currentCounts(b: Backup): Promise<Record<string, number>> {
  const present = backupTables().filter((t) => Array.isArray(b.tables[t]))
  const n = await Promise.all(present.map((t) => db.table(t).count()))
  return Object.fromEntries(present.map((t, i) => [t, n[i]]))
}

/** The tables a person recognises by their rows, with the forms of the noun for a count. */
const COUNTED: readonly (readonly [table: string, one: string, few: string, many: string])[] = [
  ['workoutSessions', 'tréning', 'tréningy', 'tréningov'],
  ['setLogs', 'séria', 'série', 'sérií'],
  ['weightEntries', 'váženie', 'váženia', 'vážení'],
  ['meals', 'jedlo', 'jedlá', 'jedál'],
]

/** "12 tréningov, 1 240 sérií a 30 vážení" from the counts of tables; a table without rows is left out, '' when there is nothing to name. */
export function countsText(counts: Record<string, number>): string {
  const parts = COUNTED.filter(([t]) => (counts[t] ?? 0) > 0).map(([t, one, few, many]) => `${fmtInt(counts[t])} ${plural(counts[t], one, few, many)}`)
  return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} a ${parts[parts.length - 1]}` : parts[0] ?? ''
}

/**
 * The question before a replace import: what the app holds now and would lose, and that it cannot be undone.
 * `current`: the result of currentCounts, so only the tables the file replaces are named (the others stay).
 */
export function replaceQuestion(current: Record<string, number>): string {
  const rows = countsText(current)
  const rest = ['profile', 'locations', 'settings'].every((t) => t in current) ? 'profil, miesta a nastavenia' : ''
  const lost = rows && rest ? `${rows}, a tiež ${rest}` : rows || rest
  return `Nahradiť všetko zálohou? ${lost ? `Zmaže sa, čo je teraz v aplikácii: ${lost}.` : 'Zmaže sa, čo je teraz v aplikácii.'} Nedá sa to vrátiť.`
}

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
