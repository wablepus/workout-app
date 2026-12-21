// The meals of a day by time (design doc 13, section 7, "Strava: deň"). A tap on a meal opens its sheet; "+" adds to that meal.
// An empty day says what to do next (the pinned "+ Jedlo" of the screen is its action). A one-time hint may sit under one meal.
// The day comes from the screen (its one live read of the day), so the bars and the list never show two different states.
// A meal around a workout carries a small label; in the window after today's workout a quiet row "Po tréningu" with "Zapísať"
// reminds of the meal until one is logged, never after the advice "no rush" (6.6).
import { useApp } from '../../app/context'
import { TRAINING_LABEL } from '../../core/nutrition/mealContext'
import { useToday } from '../../hooks/today'
import { Btn, Card, CardTitle, Muted } from '../kit'
import { energyProteinText, itemsLine } from './texts'
import type { DayData } from './useDay'

/** The hint "save this as my meal" under one meal (design doc 13, section 6.10, point 5). */
export interface MealHint { mealId: string; onSave: () => void; onDismiss: () => void }

/** The row "Po tréningu" after today's workout: the time of its end places it, "Zapísať" opens the add sheet. */
export interface PostWorkoutHint { endTime: string; onLog: () => void }

/** "pred tréningom" / "po tréningu" next to the name of a meal; violet is the colour of structure, the text is enough without it. */
export const TrainingBadge = ({ label }: { label: 'pre' | 'post' }) => (
  <span className="whitespace-nowrap rounded-full bg-violet-100 px-2 py-0.5 text-xs font-medium text-violet-900 dark:bg-violet-950 dark:text-violet-100">{TRAINING_LABEL[label]}</span>
)

function PostWorkoutRow({ hint }: { hint: PostWorkoutHint }) {
  return (
    <div className="flex items-center gap-2 py-1 pl-4 pr-1">
      <span className="text-sm tabular-nums text-slate-500 dark:text-slate-400"><span className="sr-only">Tréning skončil o </span>{hint.endTime}</span>
      <span className="min-w-0 flex-1 text-sm font-semibold text-violet-900 dark:text-violet-200">Po tréningu</span>
      <Btn variant="ghost" size="sm" onClick={hint.onLog}>Zapísať</Btn>
    </div>
  )
}

export function DayView({ date, day, onAdd, onOpenMeal, hint, postWorkout }: { date: string; day: DayData; onAdd: (mealId?: string) => void; onOpenMeal: (mealId: string) => void; hint?: MealHint | null; postWorkout?: PostWorkoutHint | null }) {
  const { settings } = useApp()
  const today = useToday()
  const hide = settings.hideCalories

  if (day.loading) return <Card><Muted>Načítavam…</Muted></Card>
  if (day.meals.length === 0) {
    return (
      <Card>
        <CardTitle>Jedlá</CardTitle>
        <p className="mt-1 text-base text-slate-600 dark:text-slate-300">
          {date === today ? 'Dnes zatiaľ nič zapísané. Ťukni na + Jedlo. Ak nevieš presne, stačí rýchly odhad.' : 'V tento deň nie je nič zapísané. Doplniť ho môžeš cez + Jedlo.'}
        </p>
        {postWorkout && <div className="-mx-4 mt-2 border-t border-slate-200 dark:border-slate-800"><PostWorkoutRow hint={postWorkout} /></div>}
      </Card>
    )
  }
  return (
    <section className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800" aria-labelledby="day-meals-title">
      <CardTitle id="day-meals-title" className="px-4 pt-4">Jedlá</CardTitle>
      <ul className="mt-2 divide-y divide-slate-200 dark:divide-slate-800">
        {day.meals.map(({ meal, entries, name, totals, training }) => (
          <li key={meal.id}>
            <div className="flex items-stretch">
              <button type="button" onClick={() => onOpenMeal(meal.id)} className="min-w-0 flex-1 py-3 pl-4 pr-2 text-left active:bg-slate-100 dark:active:bg-slate-800">
                <span className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                  <span className="text-sm tabular-nums text-slate-500 dark:text-slate-400">{meal.time}</span>
                  <span className="min-w-0 break-words font-semibold">{name}</span>
                  {training && <TrainingBadge label={training} />}
                  <span className="ml-auto whitespace-nowrap text-sm font-medium tabular-nums">{energyProteinText({ kcal: totals.kcalUnknown ? null : totals.kcal, protein: totals.protein }, hide)}</span>
                </span>
                <span className="block truncate text-sm text-slate-500 dark:text-slate-400">{itemsLine(entries)}</span>
              </button>
              <button type="button" aria-label={`Pridať do: ${name}`} onClick={() => onAdd(meal.id)}
                className="grid w-12 shrink-0 place-items-center text-2xl font-semibold text-sky-700 active:bg-slate-100 dark:text-sky-300 dark:active:bg-slate-800">+</button>
            </div>
            {hint?.mealId === meal.id && (
              <div className="mx-4 mb-3 flex items-center gap-1 rounded-xl bg-sky-50 py-1 pl-3 pr-1 ring-1 ring-sky-200 dark:bg-sky-950 dark:ring-sky-900">
                <span className="min-w-0 flex-1 text-sm font-medium text-sky-900 dark:text-sky-100">Ješ to často? Ulož si to ako moje jedlo.</span>
                <Btn variant="ghost" size="sm" onClick={hint.onSave}>Uložiť</Btn>
                <button type="button" aria-label="Zavrieť radu" onClick={hint.onDismiss}
                  className="grid h-12 w-12 shrink-0 place-items-center rounded-lg text-2xl leading-none text-sky-900 active:bg-sky-100 dark:text-sky-100 dark:active:bg-sky-900">×</button>
              </div>
            )}
          </li>
        ))}
        {/* a meal after the end removes the row, so it always comes after the meals of the day */}
        {postWorkout && <li><PostWorkoutRow hint={postWorkout} /></li>}
      </ul>
    </section>
  )
}
