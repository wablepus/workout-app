// This week on Today (F-8): Monday to Sunday with the days of a workout, and the streak of weeks that met the planned count
// (pure, tested). A standalone corrective block is shown on its day but does not count as a workout (as in B1).
import { CORRECTIVE_FOCUS } from './generator'
import { tr } from './i18n'
import { parseDay, todayStr, weekStart } from './text'
import type { WorkoutSession } from './types'

type SessionLike = Pick<WorkoutSession, 'date' | 'status' | 'focus'>

export const WEEKDAY_SHORT = tr(['Po', 'Ut', 'St', 'Št', 'Pi', 'So', 'Ne'], ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'])
export const WEEKDAY_NAME = tr(['pondelok', 'utorok', 'streda', 'štvrtok', 'piatok', 'sobota', 'nedeľa'], ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'])

export interface WeekDay { date: string; workout: boolean; corrective: boolean; today: boolean; future: boolean }

/** A done workout; a standalone corrective block is not a workout. */
export const isWorkout = (s: SessionLike): boolean => s.status === 'done' && s.focus !== CORRECTIVE_FOCUS
const weekKey = (d: Date) => todayStr(weekStart(d))

/** The seven days of the current week, Monday first. */
export function weekStrip(sessions: SessionLike[], now: Date): WeekDay[] {
  const start = weekStart(now)
  const today = todayStr(now)
  const done = sessions.filter((s) => s.status === 'done')
  return Array.from({ length: 7 }, (_, i) => {
    const date = todayStr(new Date(start.getFullYear(), start.getMonth(), start.getDate() + i))
    const that = done.filter((s) => s.date === date)
    return { date, workout: that.some(isWorkout), corrective: that.some((s) => s.focus === CORRECTIVE_FOCUS), today: date === today, future: date > today }
  })
}

/**
 * Workouts this week, whether the plan is met, and the streak: weeks in a row with at least `planned` workouts, ending with
 * this week when it is met already, else with last week (a week still in progress does not break the streak).
 */
export function weekStreak(sessions: SessionLike[], planned: number, now: Date): { thisWeek: number; met: boolean; streak: number } {
  const perWeek = new Map<string, number>()
  for (const s of sessions) if (isWorkout(s)) { const k = weekKey(parseDay(s.date)); perWeek.set(k, (perWeek.get(k) ?? 0) + 1) }
  const start = weekStart(now)
  const thisWeek = perWeek.get(todayStr(start)) ?? 0
  const met = planned > 0 && thisWeek >= planned
  let streak = met ? 1 : 0
  for (let w = 1; w <= perWeek.size; w++) {
    const k = todayStr(new Date(start.getFullYear(), start.getMonth(), start.getDate() - 7 * w))
    if ((perWeek.get(k) ?? 0) >= planned && planned > 0) streak++
    else break
  }
  return { thisWeek, met, streak }
}
