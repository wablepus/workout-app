// Database operations of the daily targets and of the settings of the module that the screens write as actions: the safety answers,
// the intro cards and one-time hints already seen and the answer to the lighter mode offer.
import { UserError } from '../core/errors'
import { tr } from '../core/i18n'
import { byValidity } from '../core/nutrition/targets'
import type { NutritionTarget } from '../core/nutrition/types'
import { todayStr, uid } from '../core/text'
import { db, getSetting, setSetting } from './db'

const nowIso = (): string => new Date().toISOString()

/** All targets, oldest first. */
export const listTargets = async (): Promise<NutritionTarget[]> => (await db.nutritionTargets.toArray()).sort(byValidity)

/** Saves the target valid from a day; a target of a day that already has one replaces it (same id and createdAt). */
export async function saveTarget(t: Omit<NutritionTarget, 'id' | 'validFrom' | 'createdAt' | 'updatedAt'>, validFrom = todayStr()): Promise<NutritionTarget> {
  return db.transaction('rw', db.nutritionTargets, async () => {
    const existing = await db.nutritionTargets.where('validFrom').equals(validFrom).first()
    const now = new Date().toISOString()
    const row: NutritionTarget = { ...t, id: existing?.id ?? uid(), validFrom, createdAt: existing?.createdAt ?? now, updatedAt: now }
    await db.nutritionTargets.put(row)
    return row
  })
}

/** What `undoTarget` needs: the row a save wrote and the target the day had before it (null: none). */
export interface TargetUndo { written: NutritionTarget; previous: NutritionTarget | null }

/** Takes a saved target back: the target the day had before returns, or the row goes away. A target changed since then is not overwritten. */
export async function undoTarget(u: TargetUndo): Promise<void> {
  await db.transaction('rw', db.nutritionTargets, async () => {
    const now = await db.nutritionTargets.get(u.written.id)
    if (now?.updatedAt !== u.written.updatedAt) throw new UserError(tr('Cieľ sa medzitým znova zmenil, preto ostáva.', 'The target has changed again in the meantime, so it stays.'))
    if (u.previous) await db.nutritionTargets.put({ ...u.previous, updatedAt: nowIso() })
    else await db.nutritionTargets.delete(u.written.id)
  })
}

/**
 * Stores the safety answers; an eating disorder history also hides the calories (the person can show them again in the settings),
 * and the weight too when the person took up that offer (`hideWeight`).
 */
export async function saveSafetyAnswers(a: { pregnancy: boolean; edHistory: boolean }, opts: { hideWeight?: boolean } = {}): Promise<void> {
  await db.transaction('rw', db.settings, async () => {
    await setSetting('nutritionSafety', { pregnancy: a.pregnancy, edHistory: a.edHistory, answeredAt: new Date().toISOString() })
    if (a.edHistory) await setSetting('hideCalories', true)
    if (a.edHistory && opts.hideWeight) await setSetting('hideWeight', true)
  })
}

/** Marks intro cards as seen (union with the stored list). */
export async function markIntroSeen(ids: string[]): Promise<void> {
  await db.transaction('rw', db.settings, async () => {
    const seen = await getSetting('nutritionIntroSeen')
    await setSetting('nutritionIntroSeen', [...new Set([...seen, ...ids])])
  })
}

/** Marks a one-time hint as shown. */
export async function markHintSeen(id: string): Promise<void> {
  await db.transaction('rw', db.settings, async () => {
    const seen = await getSetting('nutritionHintsSeen')
    await setSetting('nutritionHintsSeen', [...new Set([...seen, id])])
  })
}

/** Answer to the one-time lighter mode offer: whichever button, it is not offered again; a mode changes what is shown, never the data. */
export async function answerLighterMode(mode: 'full' | 'light' | 'weight_only'): Promise<void> {
  await db.transaction('rw', db.settings, async () => {
    await setSetting('lighterModeOfferedAt', nowIso())
    await setSetting('nutritionMode', mode)
  })
}
