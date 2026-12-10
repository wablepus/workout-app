// The generator's last choice and the preview draft in localStorage, shared by the Generate screen and Today
// ("Navrhni mi tréning" and "Len korekčný blok" put a draft here and open the preview).
import type { Focus } from '../core/generator'
import type { Exercise, Workout } from '../core/types'
import { todayStr } from '../core/text'

const LAST_KEY = 'generate:last'
const DRAFT_KEY = 'generate:draft'
/** the walkthrough of the current draft was opened (handed over to the workout on start) */
export const DRAFT_WALKED_KEY = 'generate:walked'
const DRAFT_MAX_AGE_MS = 12 * 3600 * 1000
/** time in the generator form before anything was chosen */
export const DEFAULT_TIME_MIN = 45

/** sensitiveWristOn: the day "Dnes citlivé zápästie" was switched on (it holds only for that day) */
export interface LastChoice { locId?: string; focus?: Focus; time?: number | null; muscles?: string[]; warmup?: boolean; corrective?: boolean; sensitiveWristOn?: string }
export const readLast = (): LastChoice => { try { return JSON.parse(localStorage.getItem(LAST_KEY) ?? '{}') as LastChoice } catch { return {} } }
export const saveLast = (c: LastChoice): void => localStorage.setItem(LAST_KEY, JSON.stringify(c))
/** "Dnes citlivé zápästie" was switched on today. */
export const sensitiveToday = (c: LastChoice): boolean => c.sensitiveWristOn === todayStr()

interface Draft { w: Workout; savedAt: number }
/** Preview saved earlier, if it is recent and everything in it still exists. */
export function readDraft(byId: Map<string, Exercise>, locationIds: string[]): Workout | null {
  try {
    const d = JSON.parse(localStorage.getItem(DRAFT_KEY) ?? 'null') as Draft | null
    if (!d || Date.now() - d.savedAt > DRAFT_MAX_AGE_MS || !locationIds.includes(d.w.locationId)) return null
    const ids = [...d.w.blocks.flatMap((b) => b.items.map((i) => i.exerciseId)), ...d.w.corrective.map((c) => c.exerciseId)]
    return ids.every((id) => byId.has(id)) ? d.w : null
  } catch { return null }
}
export const saveDraft = (w: Workout | null): void => { if (w) localStorage.setItem(DRAFT_KEY, JSON.stringify({ w, savedAt: Date.now() } satisfies Draft)); else localStorage.removeItem(DRAFT_KEY) }
/** A new draft from outside the Generate screen: its walkthrough was not opened yet. */
export const openDraft = (w: Workout): void => { saveDraft(w); localStorage.removeItem(DRAFT_WALKED_KEY) }
