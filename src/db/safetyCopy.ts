// A copy of everything the app holds, taken just before "Nahradiť všetko" replaces it, so the one action that can destroy all data
// can be taken back. One copy at a time, in a small database of its own: the replace clears the tables of the main database, and a
// table there would be written into every backup file. The copy sits in the same browser storage as the data, so it is no
// substitute for a backup file: clearing the site data removes both.
import Dexie, { type Table } from 'dexie'
import { UserError } from '../core/errors'
import { tr } from '../core/i18n'
import { fmtDateTime } from '../core/text'
import { countsText, exportData, importBackup, readOwnBackup, type Backup } from './backup'
import { storageFailure } from './storageErrors'

/** `json`: the content of a backup file (exportData). `counts`: rows per table, for the sentence on the screen. */
export interface SafetyCopy { id: string; createdAt: string; json: string; counts: Record<string, number> }

class SafetyDB extends Dexie {
  copies!: Table<SafetyCopy, string>
  constructor() {
    super('workout-app-safety')
    this.version(1).stores({ copies: 'id' })
  }
}
/** Exported for the tests; the app goes through the functions below. */
export const safetyDb = new SafetyDB()
const ID = 'before-replace'

export const readSafetyCopy = async (): Promise<SafetyCopy | null> => (await safetyDb.copies.get(ID)) ?? null
/** Drops the copy for good: the state before the last replace cannot be brought back any more. */
export const dropSafetyCopy = (): Promise<void> => safetyDb.copies.delete(ID)

/**
 * A replace import that can be taken back: what the app holds now is set aside first, and only then replaced. Without a stored
 * copy nothing is replaced. A replace that fails changes nothing (it is one transaction), so the copy of before it is put back too:
 * a copy of the very state the app is in would only offer a way back to where the person already is.
 */
export async function replaceKeepingCopy(b: Backup, staticDataVersion?: string): Promise<void> {
  const earlier = await readSafetyCopy()
  const now = await exportData(staticDataVersion)
  try {
    await safetyDb.copies.put({ id: ID, createdAt: new Date().toISOString(), json: now.json, counts: now.counts })
  } catch (e) {
    console.error(e)
    throw new UserError(storageFailure(e) === 'full'
      ? tr('Súčasné dáta sa nepodarilo odložiť, lebo úložisko prehliadača je plné. Nič sa nenahradilo. Uvoľni miesto v telefóne a skús to znova.', 'The current data could not be set aside, because the browser storage is full. Nothing was replaced. Free up space on the phone and try again.')
      : tr('Súčasné dáta sa nepodarilo odložiť, preto sa nič nenahradilo. Skús to znova.', 'The current data could not be set aside, so nothing was replaced. Try again.'))
  }
  try {
    await importBackup(b, 'replace')
  } catch (e) {
    try { if (earlier) await safetyDb.copies.put(earlier); else await safetyDb.copies.delete(ID) } catch (x) { console.error(x) }
    throw e
  }
}

/**
 * Puts back what the last replace removed. It is a replace like any other: what the app holds now becomes the copy, so the same
 * step takes it back again. The copy is the app's own state, so it is read as it was stored, not checked like a file from outside.
 */
export async function restoreSafetyCopy(staticDataVersion?: string): Promise<void> {
  const copy = await readSafetyCopy()
  if (!copy) throw new UserError(tr('Odložené dáta už v telefóne nie sú, preto sa nič nezmenilo.', 'The data set aside is no longer on the phone, so nothing has changed.'))
  const backup = readOwnBackup(copy.json)
  if (!backup) throw new UserError(tr('Odložené dáta sa nedajú prečítať, preto sa nič nezmenilo.', 'The data set aside cannot be read, so nothing has changed.'))
  await replaceKeepingCopy(backup, staticDataVersion)
}

/** When the copy was taken and what it holds, as the sentence above "Vrátiť odložené dáta". */
export function safetyCopyText(copy: Pick<SafetyCopy, 'createdAt' | 'counts'>): string {
  const d = new Date(copy.createdAt)
  const when = tr(`${d.getDate()}. ${d.getMonth() + 1}. ${d.getFullYear()} o ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`, fmtDateTime(copy.createdAt))
  const what = countsText(copy.counts)
  return what
    ? tr(`Pri poslednom nahradení (${when}) sa odložilo, čo bolo v aplikácii: ${what}.`, `At the last replace (${when}) the app set aside what it held: ${what}.`)
    : tr(`Pri poslednom nahradení (${when}) sa odložilo, čo bolo v aplikácii. Tréningy, váženia ani jedlá v tom neboli.`, `At the last replace (${when}) the app set aside what it held. There were no workouts, weigh-ins or meals in it.`)
}
