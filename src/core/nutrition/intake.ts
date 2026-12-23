// What a person has eaten: totals of a day, what remains against the target, the sentence for it and the weekly averages (design doc 13, sections 6.5 and 6.7).
import { tr } from '../i18n'
import { addDays, fmtInt } from '../text'
import type { FoodEntry, NutritionDay, NutritionRules, TargetNumbers } from './types'

export interface DayTotals { kcal: number; kcalUnknown: boolean; protein: number; carbs: number; fat: number; fiber: number; entries: number }

const r1 = (n: number): number => Math.round(n * 10) / 10

/** Sums the entries; kcal sums the known values and `kcalUnknown` is set when any entry has no energy (never counted as 0). Missing macros count as 0. */
export function totals(entries: FoodEntry[]): DayTotals {
  const t: DayTotals = { kcal: 0, kcalUnknown: false, protein: 0, carbs: 0, fat: 0, fiber: 0, entries: entries.length }
  for (const { snapshot: s } of entries) {
    if (s.kcal == null) t.kcalUnknown = true
    else t.kcal += s.kcal
    t.protein += s.protein
    t.carbs += s.carbs ?? 0
    t.fat += s.fat ?? 0
    t.fiber += s.fiber ?? 0
  }
  return { ...t, protein: r1(t.protein), carbs: r1(t.carbs), fat: r1(t.fat), fiber: r1(t.fiber) }
}

/** Negative = above the target; `kcal` is null when the energy of the day is unknown. */
export interface Remaining { protein: number; kcal: number | null }

export const remaining = (target: TargetNumbers, t: DayTotals): Remaining => ({ protein: r1(target.proteinG - t.protein), kcal: t.kcalUnknown ? null : target.kcal - t.kcal })

/** The sentence under the bars; with hidden calories only the protein part. */
export function remainingText(r: Remaining, hideCalories: boolean): string {
  const protein = Math.round(r.protein)
  const proteinDone = protein <= 0
  const first = proteinDone ? tr('Bielkoviny máš splnené.', 'Protein target met.') : tr(`Zostáva ${fmtInt(protein)} g bielkovín.`, `${fmtInt(protein)} g protein left.`)
  if (hideCalories) return first
  const kcal = r.kcal == null ? null : Math.round(r.kcal)
  if (!proteinDone && kcal != null && kcal > 0) return tr(`Zostáva ${fmtInt(protein)} g bielkovín a ${fmtInt(kcal)} kcal.`, `${fmtInt(protein)} g protein and ${fmtInt(kcal)} kcal left.`)
  const second = kcal == null ? tr('Niektorá položka nemá kalórie, preto zvyšok kalórií nie je známy.', 'At least one item has no calories, so the calories left are not known.')
    : kcal > 0 ? tr(`Zostáva ${fmtInt(kcal)} kcal.`, `${fmtInt(kcal)} kcal left.`)
    : kcal < 0 ? tr(`Kalórie sú o ${fmtInt(-kcal)} kcal nad cieľom.`, `Calories are ${fmtInt(-kcal)} kcal over the target.`)
    : tr('Kalórie sú presne na cieli.', 'Calories are exactly on target.')
  return `${first} ${second}`
}

export interface DaySummary { date: string; totals: DayTotals; incomplete: boolean }

/**
 * One summary per day from `from` to `to` (both included, oldest first) from the entries and the day flags of that range; a day
 * without entries has empty totals. Shared by the weekly check-in (repository) and the screens.
 */
export function summarizeDays(from: string, to: string, entries: FoodEntry[], days: Pick<NutritionDay, 'date' | 'incomplete'>[]): DaySummary[] {
  const byDate = new Map<string, FoodEntry[]>()
  for (const e of entries) byDate.set(e.date, [...(byDate.get(e.date) ?? []), e])
  const incomplete = new Set(days.filter((d) => d.incomplete).map((d) => d.date))
  const out: DaySummary[] = []
  for (let d = from; d <= to; d = addDays(d, 1)) out.push({ date: d, totals: totals(byDate.get(d) ?? []), incomplete: incomplete.has(d) })
  return out
}
export interface WeekStats { loggedDays: number; avgKcal: number | null; avgProtein: number | null; kcalDays: number; proteinDays: number }

/** Days with an entry; the protein average skips incomplete days, the energy average also skips days with an unknown energy. */
export function weekStats(days: DaySummary[]): WeekStats {
  const logged = days.filter((d) => d.totals.entries > 0)
  const proteinDays = logged.filter((d) => !d.incomplete)
  const kcalDays = proteinDays.filter((d) => !d.totals.kcalUnknown)
  const avg = (ds: DaySummary[], pick: (t: DayTotals) => number): number | null => (ds.length ? ds.reduce((s, d) => s + pick(d.totals), 0) / ds.length : null)
  return { loggedDays: logged.length, avgKcal: avg(kcalDays, (t) => t.kcal), avgProtein: avg(proteinDays, (t) => t.protein), kcalDays: kcalDays.length, proteinDays: proteinDays.length }
}

/** The time from which the protein hint may show: the start of the afternoon meal ("Olovrant") of the meal names in the rules. */
export const spreadHintFrom = (r: NutritionRules): string => r.mealNames.bounds.find((b) => b.name === 'Olovrant')?.from ?? '00:00'

/**
 * The gentle hint to spread protein (design doc 13, section 6.7): shown from the afternoon on (`time` "HH:MM" at or after
 * `spreadHintFrom`; in the morning a low protein is no news) when the day has a meal, fewer than `meals` meals reach the minimum per
 * meal and the protein left is worth at least `remainingMealsWorth` usual meals. No score. `perMealG` is the minimum per meal.
 */
export function proteinSpreadHint(i: { meals: { protein: number }[]; remainingProtein: number; weightKg: number; time: string; r: NutritionRules }): { show: boolean; perMealG: number } {
  const d = i.r.proteinDistribution
  const min = d.minGPerKgPerMeal * i.weightKg
  const enoughMeals = i.meals.filter((m) => m.protein >= min).length
  const show = i.time >= spreadHintFrom(i.r) && i.meals.length > 0 && enoughMeals < d.meals && i.remainingProtein >= d.remainingMealsWorth * i.r.proteinPerMealGPerKg * i.weightKg
  return { show, perMealG: Math.round(min) }
}
