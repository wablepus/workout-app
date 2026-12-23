// The default name of a meal from the time of day (the person can overwrite it), its label around a workout and the advice
// before and after a workout (design doc 13, section 6.6). The windows are practice: the labels give an overview and are never scored.
import { tr } from '../i18n'
import type { NutritionRules } from './types'

/** A bound of the default names; the Slovak name stands in for a missing English one. */
type MealNameBound = NutritionRules['mealNames']['bounds'][number]
const boundName = (b: MealNameBound): string => tr(b.name, b.nameEn ?? b.name)

/** `time` is "HH:MM"; the bounds ascend; a time before the first bound (after midnight) belongs to the last meal of the day. */
export function mealName(time: string, bounds: MealNameBound[]): string {
  let bound = bounds.at(-1)
  for (const b of bounds) if (b.from <= time) bound = b
  return bound ? boundName(bound) : ''
}

/** What the shown name of a meal depends on besides the meal itself: the bounds of the default names (the label around a workout is separate, `trainingLabel`). */
export interface MealNameContext { bounds: MealNameBound[] }

/** The name a meal is shown with: its manual label, else the name by its time. */
export const mealDisplayName = (meal: { time: string; label?: string }, ctx: MealNameContext): string => meal.label || mealName(meal.time, ctx.bounds)

/**
 * The manual label for a typed name: an empty text, or the name the meal gets from its time anyway, clears the manual label (null),
 * so the meal follows its time again; any other text is the label, trimmed.
 */
export function manualLabel(text: string, time: string, ctx: MealNameContext): string | null {
  const clean = text.trim()
  return !clean || clean === mealName(time, ctx.bounds) ? null : clean
}

const pad2 = (n: number): string => String(n).padStart(2, '0')
/** The local time "HH:MM" of a moment (now by default). */
export const nowTime = (d: Date = new Date()): string => `${pad2(d.getHours())}:${pad2(d.getMinutes())}`

/** The hour 0 to 23 of a time "HH:MM" (a broken value is clamped, never NaN). */
export const hourOf = (time: string): number => Math.min(23, Math.max(0, Number(time.slice(0, 2)) || 0))

/** ISO timestamps of a done or running workout (a standalone corrective block is not a workout); a running one has no end yet. */
export interface SessionTimes { startedAt: string; endedAt?: string }

export const HOUR_MS = 3_600_000
const MINUTE_MS = 60_000
/**
 * A session time by its minute: meal times have minutes only, so the minute a workout ended counts as after it (a meal logged right
 * after the end, from the summary, carries that minute) and the minute it started belongs to the workout.
 */
const minuteOf = (iso: string): number => Math.floor(Date.parse(iso) / MINUTE_MS) * MINUTE_MS

/** The local moment of a meal: a local day "YYYY-MM-DD" and "HH:MM". */
export const mealDateTime = (date: string, time: string): Date => {
  const [y, m, d] = date.split('-').map(Number)
  const [hh, mm] = time.split(':').map(Number)
  return new Date(y, m - 1, d, hh || 0, mm || 0)
}

export const TRAINING_LABEL = tr({ pre: 'pred tréningom', post: 'po tréningu' }, { pre: 'before workout', post: 'after workout' })

/** True when `t` lies in [start - hours, start) by minutes: the window before a workout (shared by the label and the advice after it). */
const beforeStart = (t: number, s: SessionTimes, hours: number): boolean => { const start = minuteOf(s.startedAt); return t >= start - hours * HOUR_MS && t < start }

/** The meal lies at or after the minute the workout ended (the screens use it for "a meal after the workout is logged"). */
export const afterEnd = (meal: { date: string; time: string }, endedAt: string): boolean => mealDateTime(meal.date, meal.time).getTime() >= minuteOf(endedAt)

/**
 * 'post' when the meal lies after the end of a workout that has ended, at most postWorkoutHours later, else 'pre' when it lies in
 * [start - preWorkoutHours, start) of a workout, else null (also during a workout). By minutes (see `minuteOf`) and from the real
 * times, so a workout across midnight labels the meal after midnight.
 */
export function trainingLabel(meal: { date: string; time: string }, sessions: SessionTimes[], r: NutritionRules['trainingMeals']): 'pre' | 'post' | null {
  const t = mealDateTime(meal.date, meal.time).getTime()
  const post = sessions.some((s) => { if (!s.endedAt) return false; const end = minuteOf(s.endedAt); return t >= end && t <= end + r.postWorkoutHours * HOUR_MS })
  if (post) return 'post'
  return sessions.some((s) => beforeStart(t, s, r.preWorkoutHours)) ? 'pre' : null
}

/**
 * The card after a workout: no rush when a meal with enough protein was logged in the window before the start, else eat a usual
 * portion (protein per meal times the weight; the same portion as any meal, not an extra dose). With no meals logged it says eat.
 */
export function postWorkoutAdvice(i: { session: SessionTimes; meals: { date: string; time: string; protein: number }[]; weightKg: number; r: NutritionRules }): { kind: 'no_rush' } | { kind: 'eat'; proteinG: number } {
  const tm = i.r.trainingMeals
  const enough = tm.proteinMealMinGPerKg * i.weightKg
  const fed = i.meals.some((m) => m.protein >= enough && beforeStart(mealDateTime(m.date, m.time).getTime(), i.session, tm.preWorkoutHours))
  return fed ? { kind: 'no_rush' } : { kind: 'eat', proteinG: Math.round(i.r.proteinPerMealGPerKg * i.weightKg) }
}

/**
 * The single hint before a workout: a planned workout longer than the limit and the last logged meal 8 to 24 hours old (both ends
 * count). Without a logged meal (or when only the weight is tracked) the app does not know when the person ate, so no hint.
 */
export function preWorkoutHint(i: { estimateMin: number; lastMealAt: Date | null; now: Date; mode: 'full' | 'light' | 'weight_only'; r: NutritionRules['trainingMeals'] }): boolean {
  if (i.mode === 'weight_only' || i.estimateMin <= i.r.preHintMinWorkoutMin || !i.lastMealAt) return false
  const ageH = (i.now.getTime() - i.lastMealAt.getTime()) / HOUR_MS
  const [lo, hi] = i.r.preHintLastMealHours
  return ageH >= lo && ageH <= hi
}
