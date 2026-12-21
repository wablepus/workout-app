// Live reads of the logged food: one day with its meals (through the `date` index) and the summaries of a range of days.
import { useLiveQuery } from 'dexie-react-hooks'
import { useApp } from '../../app/context'
import { db } from '../../db/db'
import { summarizeDays, totals, type DaySummary, type DayTotals } from '../../core/nutrition/intake'
import { mealDisplayName, trainingLabel } from '../../core/nutrition/mealContext'
import type { FoodEntry, Meal } from '../../core/nutrition/types'
import { addDays } from '../../core/text'
import { isWorkout } from '../../core/week'
import { sessionTimes, type SessionRow } from './training'

/** `training`: the label around a workout, computed from the real times when the day is shown (never stored, never scored). */
export interface DayMeal { meal: Meal; entries: FoodEntry[]; name: string; totals: DayTotals; training: 'pre' | 'post' | null }
/** `sessions`: the workouts of the day, the day before and the day after (a workout across midnight labels meals of both days). */
export interface DayData { meals: DayMeal[]; totals: DayTotals; incomplete: boolean; loading: boolean; sessions: SessionRow[] }

const EMPTY = totals([])
const NO_SESSIONS: SessionRow[] = []
const NO_DAYS = new Set<string>()
const byCreated = (a: FoodEntry, b: FoodEntry): number => a.createdAt.localeCompare(b.createdAt)

/** The meals of a day sorted by time (entries in the order they were added), their labels around a workout and the totals of the day. */
export function useDay(date: string): DayData {
  const { rules } = useApp()
  const q = useLiveQuery(async () => {
    const [meals, entries, day, sessions] = await Promise.all([
      db.meals.where('date').equals(date).toArray(),
      db.foodEntries.where('date').equals(date).toArray(),
      db.nutritionDays.get(date),
      db.workoutSessions.where('date').between(addDays(date, -1), addDays(date, 1), true, true).toArray(),
    ])
    return { date, meals, entries, incomplete: !!day?.incomplete, sessions }
  }, [date])
  // while another day loads the previous result is still there: it must not be shown under the new date
  if (!q || q.date !== date) return { meals: [], totals: EMPTY, incomplete: false, loading: true, sessions: NO_SESSIONS }
  const ctx = { bounds: rules.nutrition.mealNames.bounds }
  const times = sessionTimes(q.sessions)
  const meals = [...q.meals].sort((a, b) => a.time.localeCompare(b.time) || a.id.localeCompare(b.id)).map((meal) => {
    const entries = q.entries.filter((e) => e.mealId === meal.id).sort(byCreated)
    return { meal, entries, name: mealDisplayName(meal, ctx), totals: totals(entries), training: trainingLabel(meal, times, rules.nutrition.trainingMeals) }
  })
  return { meals, totals: totals(q.entries), incomplete: q.incomplete, loading: false, sessions: q.sessions }
}

/** The done workouts of a range of days by the `date` index (both days included); empty while loading. */
export function useWorkoutDays(from: string, to: string): Set<string> {
  const q = useLiveQuery(async () => ({ key: `${from}/${to}`, rows: await db.workoutSessions.where('date').between(from, to, true, true).toArray() }), [from, to])
  if (!q || q.key !== `${from}/${to}`) return NO_DAYS
  return new Set(q.rows.filter(isWorkout).map((s) => s.date))
}

/** One summary per day from `from` to `to` (both included, oldest first); null while loading. */
export function useDaySummaries(from: string, to: string): DaySummary[] | null {
  const q = useLiveQuery(async () => {
    const [entries, days] = await Promise.all([
      db.foodEntries.where('date').between(from, to, true, true).toArray(),
      db.nutritionDays.where('date').between(from, to, true, true).toArray(),
    ])
    return { key: `${from}/${to}`, entries, days }
  }, [from, to])
  if (!q || q.key !== `${from}/${to}`) return null
  return summarizeDays(from, to, q.entries, q.days)
}
