// The meals of a day by time (design doc 13, section 7, "Strava: deň"). A tap on a meal opens its sheet; "+" adds to that meal.
// An empty day says what to do next (the docked "+ Jedlo" of the screen is its action). A one-time hint may sit under one meal.
// The day comes from the screen (its one live read of the day), so the numbers and the list never show two different states.
// A meal around a workout carries a small label; in the window after today's workout a quiet row "Po tréningu" with "Zapísať"
// reminds of the meal until one is logged, never after the advice "no rush" (6.6).
// The figures of a meal are a column at the right edge of its row (the calories on the first line, the protein under them), so they
// stand in the same place in every row, whatever wraps on the left.
import { useApp } from '../../app/context'
import { tr } from '../../core/i18n'
import { TRAINING_LABEL } from '../../core/nutrition/mealContext'
import { useToday } from '../../hooks/today'
import { Btn, Muted } from '../kit'
import { Icon } from '../icons'
import { HAIRLINE, Section } from '../Section'
import { energyProteinParts, itemsLine } from './texts'
import type { DayData } from './useDay'

/** The hint "save this as my meal" under one meal (design doc 13, section 6.10, point 5). */
export interface MealHint { mealId: string; onSave: () => void; onDismiss: () => void }

/** The row "Po tréningu" after today's workout: the time of its end places it, "Zapísať" opens the add sheet. */
export interface PostWorkoutHint { endTime: string; onLog: () => void }

/** "pred tréningom" / "po tréningu" next to the name of a meal: a small neutral badge, the text says it without a colour. */
const TrainingBadge = ({ label }: { label: 'pre' | 'post' }) => (
  <span className="whitespace-nowrap rounded-full bg-well px-2 py-0.5 text-xs font-medium text-ink">{TRAINING_LABEL[label]}</span>
)

/**
 * The text of a meal row (the day, and its sample in the walkthrough). On the left the time, the name and the label, which wrap when
 * they must, and under them the items in one line; on the right `values` (`energyProteinParts`) one under the other, never wrapped
 * and aligned to the right edge, each with the dot of its number (calories orange, protein teal; with hidden calories protein
 * alone). The first lines of both sides share a baseline. Spans only, so it can sit inside a button.
 */
export function MealRowText({ time, name, training, items, values }: { time: string; name: string; training?: 'pre' | 'post' | null; items: string; values: string[] }) {
  const dots = values.length > 1 ? ['bg-kcal', 'bg-protein'] : ['bg-protein']
  return (
    <span className="flex items-baseline gap-x-3">
      <span className="block min-w-0 flex-1">
        <span className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
          <span className="text-sm tabular-nums text-muted">{time}</span>
          <span className="min-w-0 break-words font-semibold">{name}</span>
          {training && <TrainingBadge label={training} />}
        </span>
        <span className="block truncate text-sm text-muted">{items}</span>
      </span>
      <span className="block shrink-0 text-right text-sm font-medium tabular-nums">
        {values.map((v, k) => <span key={v} className="block whitespace-nowrap"><span aria-hidden="true" className={`mr-1.5 inline-block h-1.5 w-1.5 rounded-full align-middle ${dots[k]}`} />{v}</span>)}
      </span>
    </span>
  )
}

function PostWorkoutRow({ hint }: { hint: PostWorkoutHint }) {
  return (
    <div className="flex items-center gap-2 py-1 pl-4 pr-1">
      <span className="text-sm tabular-nums text-muted"><span className="sr-only">{tr('Tréning skončil o ', 'Workout ended at ')}</span>{hint.endTime}</span>
      <span className="min-w-0 flex-1 text-sm font-semibold text-ink">{tr('Po tréningu', 'After workout')}</span>
      <Btn variant="ghost" size="sm" onClick={hint.onLog}>{tr('Zapísať', 'Log')}</Btn>
    </div>
  )
}

export function DayView({ date, day, onAdd, onOpenMeal, hint, postWorkout }: { date: string; day: DayData; onAdd: (mealId?: string) => void; onOpenMeal: (mealId: string) => void; hint?: MealHint | null; postWorkout?: PostWorkoutHint | null }) {
  const { settings } = useApp()
  const today = useToday()
  const hide = settings.hideCalories

  if (day.loading) return <Section title={tr('Jedlá', 'Meals')}><Muted>{tr('Načítava sa…', 'Loading…')}</Muted></Section>
  if (day.meals.length === 0) {
    return (
      <Section title={tr('Jedlá', 'Meals')}>
        <p className="text-base text-muted">
          {date === today
            ? tr('Dnes zatiaľ nič zapísané. Ťukni na + Jedlo. Ak nevieš presne, stačí rýchly odhad.', 'Nothing logged today yet. Tap + Meal. If you are not sure of the numbers, a quick estimate is enough.')
            : tr('V tento deň nie je nič zapísané. Doplniť ho môžeš cez + Jedlo.', 'Nothing is logged on this day. You can fill it in with + Meal.')}
        </p>
        {postWorkout && <div className={`-mx-4 mt-2 ${HAIRLINE}`}><PostWorkoutRow hint={postWorkout} /></div>}
      </Section>
    )
  }
  return (
    <Section title={tr('Jedlá', 'Meals')}>
      <ul className="-mx-4 divide-y divide-line">
        {day.meals.map(({ meal, entries, name, totals, training }) => (
          <li key={meal.id}>
            <div className="flex items-stretch">
              <button type="button" onClick={() => onOpenMeal(meal.id)} className="min-w-0 flex-1 py-3 pl-4 pr-2 text-left focus-visible:-outline-offset-2 active:bg-well-press">
                <MealRowText time={meal.time} name={name} training={training} items={itemsLine(entries)}
                  values={energyProteinParts({ kcal: totals.kcalUnknown ? null : totals.kcal, protein: totals.protein }, hide)} />
              </button>
              <button type="button" aria-label={`${tr('Pridať do:', 'Add to:')} ${name}`} onClick={() => onAdd(meal.id)}
                className="grid w-12 shrink-0 place-items-center text-ink focus-visible:-outline-offset-2 active:bg-well-press"><Icon name="plus" /></button>
            </div>
            {hint?.mealId === meal.id && (
              <div className="mx-4 mb-3 flex items-center gap-1 rounded-xl bg-well py-1 pl-3 pr-1 ring-1 ring-line">
                <span className="min-w-0 flex-1 text-sm font-medium text-ink">{tr('Ješ to často? Ulož si to ako moje jedlo.', 'Do you eat this often? Save it as my meal.')}</span>
                <Btn variant="ghost" size="sm" onClick={hint.onSave}>{tr('Uložiť', 'Save')}</Btn>
                <button type="button" aria-label={tr('Zavrieť radu', 'Close the tip')} onClick={hint.onDismiss}
                  className="grid h-12 w-12 shrink-0 place-items-center rounded-xl text-ink active:bg-well"><Icon name="close" className="h-5 w-5" /></button>
              </div>
            )}
          </li>
        ))}
        {/* a meal after the end removes the row, so it always comes after the meals of the day */}
        {postWorkout && <li><PostWorkoutRow hint={postWorkout} /></li>}
      </ul>
    </Section>
  )
}
