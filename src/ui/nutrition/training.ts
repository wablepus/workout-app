// Meals and workouts on the screens (design doc 13, section 6.6). Pure: which sessions label meals, the row "Po tréningu" in
// today's meals, the state of the card after a workout and the last logged meal before a workout. The windows are practice.
import { CORRECTIVE_FOCUS } from '../../core/generator'
import { afterEnd, HOUR_MS, mealDateTime, nowTime, postWorkoutAdvice, trainingLabel, type SessionTimes } from '../../core/nutrition/mealContext'
import type { NutritionRules } from '../../core/nutrition/types'
import { todayStr } from '../../core/text'
import type { WorkoutSession } from '../../core/types'
import { isWorkout } from '../../core/week'

/** The fields of a stored session the nutrition screens read. */
export type SessionRow = Pick<WorkoutSession, 'date' | 'status' | 'focus' | 'startedAt' | 'endedAt'>


/** Times of done and running workouts (an abandoned session or a standalone corrective block labels no meal). */
export const sessionTimes = (rows: SessionRow[]): SessionTimes[] =>
  rows.filter((s) => s.status !== 'abandoned' && s.focus !== CORRECTIVE_FOCUS).map((s) => (s.endedAt ? { startedAt: s.startedAt, endedAt: s.endedAt } : { startedAt: s.startedAt }))

/**
 * The row "Po tréningu" with "Zapísať" in today's meals: after the last done workout that ended today, while the window after it
 * lasts (`postWorkoutHours`, the same window as the card of the summary) and until a meal at or after its end is logged; never when
 * the advice is "no rush" (a meal with enough protein before the start). Only on today. `endTime` places it in the list.
 */
export function postWorkoutRow(i: { date: string; today: string; sessions: SessionRow[]; meals: { date: string; time: string; protein: number }[]; now: Date; weightKg: number; r: NutritionRules }): { endTime: string } | null {
  if (i.date !== i.today) return null
  const done = i.sessions.filter((s) => isWorkout(s) && s.endedAt && todayStr(new Date(s.endedAt)) === i.today).sort((a, b) => (a.endedAt as string).localeCompare(b.endedAt as string))
  const last = done.at(-1)
  const end = last?.endedAt
  if (!last || !end || i.now.getTime() > Date.parse(end) + i.r.trainingMeals.postWorkoutHours * HOUR_MS) return null
  if (i.meals.some((m) => afterEnd(m, end))) return null
  if (postWorkoutAdvice({ session: { startedAt: last.startedAt, endedAt: end }, meals: i.meals, weightKg: i.weightKg, r: i.r }).kind === 'no_rush') return null
  return { endTime: nowTime(new Date(end)) }
}

export type PostWorkoutState = { kind: 'hidden' } | { kind: 'logged' } | { kind: 'no_rush' } | { kind: 'eat'; proteinG: number }

/**
 * The card after a workout in its summary: the advice (postWorkoutAdvice), or "logged" once a meal after the workout is logged.
 * Only while the window after the workout lasts: a summary opened later gives no stale advice.
 */
export function postWorkoutState(i: { session: SessionTimes; meals: { date: string; time: string; protein: number }[]; weightKg: number; now: Date; r: NutritionRules }): PostWorkoutState {
  const tm = i.r.trainingMeals
  if (!i.session.endedAt || i.now.getTime() > Date.parse(i.session.endedAt) + tm.postWorkoutHours * HOUR_MS) return { kind: 'hidden' }
  if (i.meals.some((m) => trainingLabel(m, [i.session], tm) === 'post')) return { kind: 'logged' }
  return postWorkoutAdvice({ session: i.session, meals: i.meals, weightKg: i.weightKg, r: i.r })
}

/** The newest logged meal of the last `hours` hours up to now (a meal planned later today does not count), else null. */
export function lastMealAt(meals: { date: string; time: string }[], now: Date, hours: number): Date | null {
  const from = now.getTime() - hours * HOUR_MS
  let last: Date | null = null
  for (const m of meals) {
    const t = mealDateTime(m.date, m.time)
    if (t.getTime() >= from && t.getTime() <= now.getTime() && (!last || t > last)) last = t
  }
  return last
}
