// "Prvé kroky": a checklist derived from the data, not ticked by hand (design doc 13, section 6.10). Compact: the next open step with
// its action and a line "Ďalšie kroky (2 zo 6)" that opens the whole list. Gone once every step is done or when the person hides it
// (Viac > Strava a cieľ shows it again). Nothing is shown until every count is read, so no done step flashes as open.
import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useApp } from '../../app/context'
import { db, setSetting } from '../../db/db'
import { firstSteps, type FirstStep } from '../../core/nutrition/intro'
import { Btn, Card, CardTitle, Muted, cx } from '../kit'
import type { CheckinEntry } from './CheckinCard'
import { firstCheckinText } from './checkinView'
import { firstStepLabel, moreStepsText } from './texts'
import type { NutritionState } from './useNutrition'
import { WeightQuickAdd } from './WeightQuickAdd'

function Check({ done }: { done: boolean }) {
  return done
    ? <span aria-hidden="true" className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-slate-200 text-sm font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">✓</span>
    : <span aria-hidden="true" className="h-6 w-6 shrink-0 rounded-full ring-2 ring-inset ring-slate-400 dark:ring-slate-500" />
}

/**
 * `n`: the state the screen already loaded (one live read per screen).
 * `weighField`: the weigh-in field of the open step "Zapísať dnešnú hmotnosť" ('primary' when it is the main button of the screen,
 * null when the screen has the field elsewhere, the weight card of the mode 'weight_only').
 * `onAddMeal`: opens the add sheet from the open step "Zapísať prvé jedlo" (the day view passes it).
 * `savedMeals`: the count of saved meals the screen reads (undefined while loading; not needed without logging).
 * `checkin`: the weekly check-in of the screen; the open step says when it comes, or opens it with "Pozrieť" once it is due.
 */
export function FirstStepsCard({ n, onAddMeal, savedMeals, checkin, weighField }: {
  n: NutritionState; onAddMeal?: () => void; savedMeals?: number; checkin: Pick<CheckinEntry, 'loading' | 'due' | 'count' | 'next' | 'open'>; weighField: 'primary' | 'secondary' | null
}) {
  const { settings, rules } = useApp()
  const entries = useLiveQuery(() => db.foodEntries.count(), [], undefined)
  const [expanded, setExpanded] = useState(false)
  const logging = settings.nutritionMode !== 'weight_only'
  if (n.loading || checkin.loading || entries === undefined || (logging && savedMeals === undefined) || settings.nutritionFirstStepsHidden) return null
  const steps = firstSteps({
    hasTarget: !!n.target, weighInDates: n.weighIns.map((w) => w.date), today: n.today, t: rules.nutrition.trend, entries, savedMeals: savedMeals ?? 0,
    checkins: checkin.count, logging, edHistory: settings.nutritionSafety?.edHistory ?? false, hideWeight: settings.hideWeight,
  })
  const next = steps.find((s) => !s.done)
  if (!next) return null
  const doneCount = steps.filter((s) => s.done).length

  /** The action of an open step. */
  const action = (s: FirstStep) => {
    if (s.id === 'weigh_today') return weighField ? <div className="mt-2"><WeightQuickAdd primary={weighField === 'primary'} label="Dnešná hmotnosť v kg" /></div> : <Muted>Zapíšeš ju v karte Hmotnosť.</Muted>
    if (s.id === 'weigh_3_days') return <Muted>Z {s.need} vážení už viem počítať priemer.</Muted>
    if (s.id === 'first_meal') return onAddMeal ? <Btn variant="secondary" size="sm" className="mt-2" onClick={onAddMeal}>Zapísať jedlo</Btn> : null
    if (s.id === 'first_saved_meal') return <Muted>Otvor zapísané jedlo a ťukni na Uložiť ako moje jedlo.</Muted>
    if (s.id === 'first_checkin') return checkin.due ? <Btn variant="secondary" size="sm" className="mt-2" onClick={checkin.open}>Pozrieť</Btn> : checkin.next ? <Muted>{firstCheckinText(checkin.next)}</Muted> : null
    return null
  }
  const item = (s: FirstStep) => (
    <li key={s.id} className="flex gap-3">
      <Check done={s.done} />
      <div className="min-w-0 flex-1">
        <span className={cx('block', s.done ? 'text-slate-500 line-through decoration-slate-300 dark:text-slate-400 dark:decoration-slate-600' : 'font-medium')}>
          {firstStepLabel(s)}<span className="sr-only">{s.done ? ', splnené' : ', zatiaľ nesplnené'}</span>
        </span>
        {!s.done && action(s)}
      </div>
    </li>
  )

  return (
    <Card>
      <CardTitle>Prvé kroky</CardTitle>
      <ul className="mt-2 space-y-3">{expanded ? steps.map(item) : item(next)}</ul>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-2">
        <Btn variant="ghost" size="sm" className="-ml-3" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          <span aria-hidden="true" className={cx('mr-1 inline-block transition-transform', expanded && 'rotate-90')}>›</span>{moreStepsText(doneCount, steps.length)}
        </Btn>
        <Btn variant="ghost" size="sm" onClick={() => void setSetting('nutritionFirstStepsHidden', true)}>Skryť</Btn>
      </div>
    </Card>
  )
}
