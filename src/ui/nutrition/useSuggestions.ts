// What the person logged lately (one live read through the `date` index) and the suggested items made from it: the tab
// "Navrhované" of the add sheet and the sheet "Čo sa ešte zmestí" use the same items.
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../../db/db'
import { QUICK_NAME } from '../../core/nutrition/foods'
import { suggestForNow, type Suggestion } from '../../core/nutrition/suggest'
import type { FoodEntry, Meal, SavedMeal, SuggestRules } from '../../core/nutrition/types'
import { addDays, norm } from '../../core/text'

export interface RecentLogs { entries: FoodEntry[]; meals: Meal[]; savedMeals: SavedMeal[] }

/** Entries and meals of the last `recentDays` days up to today and all saved meals; undefined while loading. */
export function useRecentLogs(today: string, recentDays: number): RecentLogs | undefined {
  return useLiveQuery(async () => {
    const since = addDays(today, -recentDays)
    const [entries, meals, savedMeals] = await Promise.all([
      db.foodEntries.where('date').between(since, today, true, true).toArray(),
      db.meals.where('date').between(since, today, true, true).toArray(),
      db.savedMeals.toArray(),
    ])
    return { entries, meals, savedMeals }
  }, [today, recentDays])
}

/**
 * The suggestions worth showing: estimates logged without a name carry the default name and are not a meal worth suggesting;
 * the lighter mode logs without the food database, so it gets no foods.
 */
export const visibleSuggestions = (list: Suggestion[], light: boolean): Suggestion[] =>
  list.filter((s) => !(s.kind === 'quick' && norm(s.snapshot.name) === norm(QUICK_NAME)) && !(light && s.kind === 'food'))

/** The suggestions for an hour of the day (`rules.limit`: Infinity for "Čo sa ešte zmestí", which picks from all of them). */
export const suggestionsFor = (recent: RecentLogs, i: { hour: number; today: string; rules: SuggestRules; light: boolean }): Suggestion[] =>
  visibleSuggestions(suggestForNow({ savedMeals: recent.savedMeals, entries: recent.entries, meals: recent.meals, hour: i.hour, today: i.today, rules: i.rules }), i.light)
