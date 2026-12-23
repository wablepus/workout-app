// The numbers that lead the nutrition screens, as data: the intake of a day (Today, Strava) and the averages of the week.
// Pure, so the hidden calories, the unknown energy and the missing target are tested in one place.
import { tr } from '../../core/i18n'
import type { DayTotals, WeekStats } from '../../core/nutrition/intake'
import type { TargetNumbers } from '../../core/nutrition/types'
import { fmtInt, fromCount, WEEK_DAYS } from '../../core/text'
import { dayIntakeText, kcalMissing, weekAverageText } from './texts'

type Target = Pick<TargetNumbers, 'kcal' | 'proteinG'>

/** `unit` null: the value is a word ("neznáme"). `of`: the target in words. `pct`: 0 to 100 for the bar, null for no bar. */
export interface NumberItem { id: 'kcal' | 'protein'; label: string; value: string; unit: string | null; of: string | null; note: string | null; pct: number | null }
/** `sr`: the same numbers as one text for a screen reader (the items are hidden from it). */
export interface NumbersView { items: NumberItem[]; sr: string }

const unknownText = (): string => tr('neznáme', 'unknown')
const kcalLabel = (): string => tr('Kalórie', 'Calories')
const proteinLabel = (): string => tr('Bielkoviny', 'Protein')
const ofText = (target: number, unit: string): string => tr(`${fromCount(target)} ${fmtInt(target)} ${unit}`, `of ${fmtInt(target)} ${unit}`)
const targetText = (kcal: number): string => tr(`cieľ ${fmtInt(kcal)} kcal`, `target ${fmtInt(kcal)} kcal`)
const pct = (value: number, target: number): number => (target > 0 ? Math.max(0, Math.min(100, (value / target) * 100)) : 0)

/** The intake of a day; `target` null: nothing to compare with (a day before the first target, or numbers that may not be shown). */
export function intakeNumbers(t: DayTotals, target: Target | null, hideCalories: boolean): NumbersView {
  const unknown = t.kcalUnknown && t.kcal === 0 // never "0 kcal" for a day whose energy is not known
  const kcal: NumberItem = {
    id: 'kcal', label: kcalLabel(), value: unknown ? unknownText() : fmtInt(t.kcal), unit: unknown ? null : 'kcal',
    of: target && (unknown ? targetText(target.kcal) : ofText(target.kcal, 'kcal')),
    note: t.kcalUnknown && !unknown ? kcalMissing() : null, pct: target && pct(t.kcal, target.kcal),
  }
  const protein: NumberItem = {
    id: 'protein', label: proteinLabel(), value: fmtInt(t.protein), unit: 'g', of: target && ofText(target.proteinG, 'g'), note: null, pct: target && pct(t.protein, target.proteinG),
  }
  if (!target) return { items: hideCalories ? [protein] : [kcal, protein], sr: dayIntakeText(t, hideCalories) }
  const srKcal = unknown ? `${kcal.label}: ${kcal.value}, ${kcal.of}.` : `${kcal.label}: ${kcal.value} ${kcal.of}${t.kcalUnknown ? tr(', niektorá položka nemá kalórie', ', at least one item has no calories') : ''}.`
  const srProtein = `${protein.label}: ${protein.value} ${protein.of}.`
  return { items: hideCalories ? [protein] : [kcal, protein], sr: hideCalories ? srProtein : `${srKcal} ${srProtein}` }
}

/**
 * The averages per day over the completed days of the window; null while there is no day to average. The screen names them above
 * the numbers ("Posledných 7 dní", "Priemer na deň"), so the labels are the same two words as in the numbers of the day.
 */
export function weekNumbers(s: WeekStats, target: Target, hideCalories: boolean): NumbersView | null {
  if (s.avgProtein == null) return null
  const kcal: NumberItem = {
    id: 'kcal', label: kcalLabel(), value: s.avgKcal == null ? unknownText() : fmtInt(s.avgKcal), unit: s.avgKcal == null ? null : 'kcal',
    of: s.avgKcal == null ? targetText(target.kcal) : ofText(target.kcal, 'kcal'), note: null, pct: null,
  }
  const protein: NumberItem = { id: 'protein', label: proteinLabel(), value: fmtInt(s.avgProtein), unit: 'g', of: ofText(target.proteinG, 'g'), note: null, pct: null }
  return { items: hideCalories ? [protein] : [kcal, protein], sr: weekAverageText(s, target, hideCalories, WEEK_DAYS) }
}
