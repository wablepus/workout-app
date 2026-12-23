// "Jedlo po tréningu" in the summary of a workout (design doc 13, section 6.6, point 2): a gentle advice and a way to log the meal.
// The summary leaves it out for a standalone corrective block. Not shown when the module is off, before a target exists or when its
// numbers may not be shown (gates, a blocked lose goal); in the mode 'weight_only' without the button. The meal gets its label
// "po tréningu" from its time (nothing is stored); the "Vrátiť" of the logged meal is a bar on the summary screen, and an undo
// that failed is a notice under the card.
import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useApp } from '../../app/context'
import { db } from '../../db/db'
import { tr } from '../../core/i18n'
import { totals } from '../../core/nutrition/intake'
import { nowTime } from '../../core/nutrition/mealContext'
import { addDays } from '../../core/text'
import type { WorkoutSession } from '../../core/types'
import { useToday } from '../../hooks/today'
import { Btn, Card, CardTitle, Muted } from '../kit'
import { Icon } from '../icons'
import { AddMealSheet } from './AddMealSheet'
import { POST_WORKOUT_LOGGED, POST_WORKOUT_NOTE, postWorkoutText } from './texts'
import { postWorkoutState } from './training'
import { useNutrition } from './useNutrition'
import { ErrorNotice, UndoBar, useUndo } from './useUndo'

export function PostWorkoutCard({ session }: { session: WorkoutSession }) {
  const { settings, rules, profile } = useApp()
  const n = useNutrition()
  const today = useToday()
  const [open, setOpen] = useState(false)
  const undo = useUndo()
  // the window before the start may begin the day before; a meal after the end may fall on the next day
  const from = addDays(session.date, -1)
  const to = today > session.date ? today : session.date
  const meals = useLiveQuery(async () => {
    const [ms, entries] = await Promise.all([db.meals.where('date').between(from, to, true, true).toArray(), db.foodEntries.where('date').between(from, to, true, true).toArray()])
    return ms.map((m) => ({ date: m.date, time: m.time, protein: totals(entries.filter((e) => e.mealId === m.id)).protein }))
  }, [from, to])

  const t = n.visibleTarget
  const state = !n.loading && settings.nutritionEnabled && t && meals
    ? postWorkoutState({ session: { startedAt: session.startedAt, endedAt: session.endedAt }, meals, weightKg: n.weight?.kg ?? t.basis.weightKg, now: new Date(), r: rules.nutrition })
    : { kind: 'hidden' as const }
  const advice = state.kind === 'eat' || state.kind === 'no_rush' ? state : null

  return (
    <>
      {state.kind !== 'hidden' && (
        <Card>
          <CardTitle>{tr('Jedlo po tréningu', 'Meal after workout')}</CardTitle>
          {advice ? (
            <>
              <p className="mt-1">{postWorkoutText(advice, rules.nutrition.trainingMeals, profile?.sex ?? null)}</p>
              {advice.kind === 'eat' && <Muted className="mt-1">{POST_WORKOUT_NOTE}</Muted>}
              {settings.nutritionMode !== 'weight_only' && <Btn variant="secondary" size="sm" className="mt-3" onClick={() => setOpen(true)}>{tr('Zapísať jedlo', 'Log a meal')}</Btn>}
            </>
          ) : <p className="mt-1"><Icon name="check" className="mr-1 h-4 w-4 align-[-0.15em]" />{POST_WORKOUT_LOGGED}</p>}
        </Card>
      )}
      <AddMealSheet open={open} date={today} initialTime={nowTime()} onClose={() => setOpen(false)} onLogged={undo.show} />
      {/* an undo that failed: a notice under the card, in the page (the bar floats over it and leaves by itself) */}
      {undo.error && <div className="mt-3"><ErrorNotice text={undo.error} onClose={undo.clear} /></div>}
      <UndoBar errorInPage offer={undo.offer} onDone={undo.clear} />
    </>
  )
}
