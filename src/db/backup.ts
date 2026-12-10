// Export a import všetkých dát do jedného JSON súboru (zadanie 4.10). Dáta nikdy neopúšťajú telefón okrem tohto súboru.
import { db, SCHEMA_VERSION, setSetting } from './db'
import { todayStr } from '../core/text'

const TABLES = ['profile', 'weightEntries', 'limitations', 'locations', 'exercisePrefs', 'workoutSessions', 'sessionExercises', 'setLogs', 'exerciseState', 'personalRecords', 'correctiveLogs', 'settings'] as const
type TableName = (typeof TABLES)[number]

export interface Backup { app: 'workout-app'; schemaVersion: number; exportedAt: string; tables: Partial<Record<TableName, Record<string, unknown>[]>> }

export async function exportData(): Promise<{ json: string; filename: string; counts: Record<string, number> }> {
  const tables: Backup['tables'] = {}
  const counts: Record<string, number> = {}
  for (const t of TABLES) { const rows = (await db.table(t).toArray()) as Record<string, unknown>[]; tables[t] = rows; counts[t] = rows.length }
  const b: Backup = { app: 'workout-app', schemaVersion: SCHEMA_VERSION, exportedAt: new Date().toISOString(), tables }
  return { json: JSON.stringify(b), filename: `workout-app-zaloha-${todayStr()}.json`, counts }
}

export async function markBackupDone(): Promise<void> { await setSetting('lastBackupAt', new Date().toISOString()) }

/** Stiahnutie súboru (Blob + <a download>); funguje v Chrome na Androide aj na počítači. */
export function downloadFile(filename: string, json: string): void {
  const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }))
  const a = document.createElement('a')
  a.href = url; a.download = filename
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

export function parseBackup(text: string): { ok: true; backup: Backup; counts: Record<string, number> } | { ok: false; error: string } {
  let b: unknown
  try { b = JSON.parse(text) } catch { return { ok: false, error: 'Súbor nie je platný JSON.' } }
  const x = b as Partial<Backup>
  if (!x || x.app !== 'workout-app') return { ok: false, error: 'Toto nie je záloha aplikácie Workout App.' }
  if (typeof x.schemaVersion !== 'number' || x.schemaVersion > SCHEMA_VERSION) return { ok: false, error: `Záloha je z novšej verzie aplikácie (schéma ${x.schemaVersion}). Aktualizuj aplikáciu.` }
  if (!x.tables || typeof x.tables !== 'object') return { ok: false, error: 'V zálohe chýbajú tabuľky.' }
  const counts: Record<string, number> = {}
  for (const t of TABLES) { const rows = x.tables[t]; if (rows !== undefined && !Array.isArray(rows)) return { ok: false, error: `Tabuľka ${t} má zlý tvar.` }; counts[t] = rows?.length ?? 0 }
  return { ok: true, backup: x as Backup, counts }
}

const keyOf = (t: TableName) => (t === 'exerciseState' ? 'exerciseId' : t === 'exercisePrefs' ? 'exerciseId' : t === 'settings' ? 'key' : 'id')

/** replace: zmaže všetko a nahrá zálohu. merge: pridá chýbajúce, pri rovnakom id vyhrá novší updatedAt; nastavenia sa nemenia. */
export async function importBackup(b: Backup, mode: 'replace' | 'merge'): Promise<void> {
  await db.transaction('rw', TABLES.map((t) => db.table(t)), async () => {
    for (const t of TABLES) {
      const rows = (b.tables[t] ?? []) as Record<string, unknown>[]
      const table = db.table(t)
      if (mode === 'replace') { await table.clear(); await table.bulkPut(rows); continue }
      if (t === 'settings') { for (const r of rows) if (!(await table.get(r.key as string))) await table.put(r); continue }
      const k = keyOf(t)
      for (const r of rows) {
        const cur = (await table.get(r[k] as string)) as Record<string, unknown> | undefined
        const stamp = (o: Record<string, unknown>) => String(o.updatedAt ?? o.lastPerformedAt ?? o.completedAt ?? '')
        if (!cur || stamp(r) > stamp(cur)) await table.put(r)
      }
    }
  })
}
