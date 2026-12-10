// Export and import of all data to a single JSON file (spec 4.10). Data never leaves the phone except in this file.
import { db, SCHEMA_VERSION, setSetting } from './db'
import { todayStr } from '../core/text'

/** Tables intentionally left out of the backup (none so far). A new table is included in the backup automatically; a test checks this. */
export const EXCLUDED_TABLES: string[] = []
export const backupTables = (): string[] => db.tables.map((t) => t.name).filter((n) => !EXCLUDED_TABLES.includes(n))

export interface Backup { app: 'workout-app'; schemaVersion: number; staticDataVersion?: string; exportedAt: string; tables: Record<string, Record<string, unknown>[]> }

export async function exportData(staticDataVersion?: string): Promise<{ json: string; filename: string; counts: Record<string, number> }> {
  const tables: Backup['tables'] = {}
  const counts: Record<string, number> = {}
  for (const t of backupTables()) { const rows = (await db.table(t).toArray()) as Record<string, unknown>[]; tables[t] = rows; counts[t] = rows.length }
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

export function parseBackup(text: string): { ok: true; backup: Backup; counts: Record<string, number> } | { ok: false; error: string } {
  let raw: unknown
  try { raw = JSON.parse(text) } catch { return { ok: false, error: 'Súbor nie je platný JSON.' } }
  const x = raw as Partial<Backup>
  if (!x || x.app !== 'workout-app') return { ok: false, error: 'Toto nie je záloha aplikácie Workout App.' }
  if (typeof x.schemaVersion !== 'number' || x.schemaVersion > SCHEMA_VERSION) return { ok: false, error: `Záloha je z novšej verzie aplikácie (schéma ${x.schemaVersion}). Aktualizuj aplikáciu.` }
  if (!x.tables || typeof x.tables !== 'object') return { ok: false, error: 'V zálohe chýbajú tabuľky.' }
  const known = new Set(backupTables())
  const counts: Record<string, number> = {}
  for (const [t, rows] of Object.entries(x.tables)) {
    if (!known.has(t)) continue // unknown tables from future versions are ignored
    if (!Array.isArray(rows)) return { ok: false, error: `Tabuľka ${t} má zlý tvar.` }
    const key = keyPathOf(t)
    if (rows.some((r) => !r || typeof r !== 'object' || (r as Record<string, unknown>)[key] == null)) return { ok: false, error: `Tabuľka ${t} obsahuje záznam bez kľúča ${key}.` }
    counts[t] = rows.length
  }
  return { ok: true, backup: migrateBackup(x as Backup), counts }
}

/** replace: replaces the tables contained in the file (keeps the others). merge: adds missing records, the newer record wins on the same key; settings are not changed. */
export async function importBackup(b: Backup, mode: 'replace' | 'merge'): Promise<void> {
  const present = backupTables().filter((t) => Array.isArray(b.tables[t]))
  await db.transaction('rw', present.map((t) => db.table(t)), async () => {
    for (const t of present) {
      const rows = b.tables[t]
      const table = db.table(t)
      if (mode === 'replace') { await table.clear(); await table.bulkPut(rows); continue }
      const k = keyPathOf(t)
      if (t === 'settings') { for (const r of rows) if (!(await table.get(r[k] as string))) await table.put(r); continue }
      for (const r of rows) {
        const cur = (await table.get(r[k] as string)) as Record<string, unknown> | undefined
        const stamp = (o: Record<string, unknown>) => String(o.updatedAt ?? o.lastPerformedAt ?? o.completedAt ?? '')
        if (!cur || stamp(r) > stamp(cur)) await table.put(r)
      }
    }
  })
}
