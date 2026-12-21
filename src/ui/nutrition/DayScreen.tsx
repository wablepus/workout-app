// The day on Strava (modes 'full' and 'light'; design doc 13, section 7 "Strava: deň"), in the order of use: the day header, the
// news, the weekly check-in, the offer of the lighter mode and the warning of a target under the safety floor; the intake of the
// shown day against the target valid on that day (today also what remains, which opens "Čo sa ešte zmestí", and the protein hint);
// the meals; the day actions; the card "Tento týždeň" (the week strip and the averages); the compact first steps; the rows to the
// weight and the goal; and the pinned "+ Jedlo" within thumb reach above the bottom navigation (the one main button of the screen).
// The shown day is local state; while it is today it follows the real date past midnight.
import { type ReactNode, lazy, Suspense, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useApp } from '../../app/context'
import { nav } from '../../app/router'
import { db } from '../../db/db'
import { answerLighterMode, markHintSeen } from '../../db/targetRepo'
import { repeatDay, setDayIncomplete, undoLog } from '../../db/foodLogRepo'
import { HINT_SAVE_MEAL, lighterModeWindow, offerLighterMode, proteinSpreadHintId, showSaveMealHint } from '../../core/nutrition/intro'
import { proteinSpreadHint, remaining, remainingText, weekStats } from '../../core/nutrition/intake'
import { nowTime } from '../../core/nutrition/mealContext'
import { belowFloor, latestTarget, visibleTargetOn } from '../../core/nutrition/targets'
import { avg7 } from '../../core/nutrition/trend'
import type { BodyInput, NutritionTarget } from '../../core/nutrition/types'
import { addDays, WEEK_DAYS } from '../../core/text'
import { Btn, Card, CardTitle, ListRow, Muted, Page, Toggle } from '../kit'
import { AddMealSheet } from './AddMealSheet'
import { useCheckin } from './CheckinCard'
import { DayView, type MealHint } from './DayView'
import { FirstStepsCard } from './FirstSteps'
import { FitsSheet, RemainingButton } from './FitsSheet'
import { IntakeBars } from './IntakeBars'
import { TargetFloorNotice } from './TargetView'
import {
  copiedMealsText, dayIntakeText, dayMacroLine, dayTitle, errorText, fmtAvgWeight, fmtDayMonth, fmtWeight, goalRowLabel, loggedDaysText, perDayText, proteinSpreadText,
  weekAverageNote, weekAverageText,
} from './texts'
import { postWorkoutRow } from './training'
import { useBusy } from './useBusy'
import { useDay, useDaySummaries } from './useDay'
import type { NutritionState } from './useNutrition'
import { UndoBar, useUndo } from './useUndo'
import { WeekStrip } from './WeekStrip'

// the meal sheet is loaded on its first opening (it is not part of the first view)
const MealSheet = lazy(() => import('./MealSheet').then((m) => ({ default: m.MealSheet })))

/** Day header: arrows to the previous and the next day (at most today), the day in the middle and a quiet way back to today. */
function DayHeader({ date, today, onPick }: { date: string; today: string; onPick: (d: string) => void }) {
  const arrow = 'grid h-12 w-12 shrink-0 place-items-center rounded-xl text-3xl leading-none text-sky-700 active:bg-slate-200/70 disabled:text-slate-300 dark:text-sky-300 dark:active:bg-slate-800 dark:disabled:text-slate-700'
  return (
    <div className="flex items-center gap-1">
      <button type="button" className={arrow} aria-label="Predchádzajúci deň" onClick={() => onPick(addDays(date, -1))}>‹</button>
      <div className="min-w-0 flex-1 text-center">
        <h2 className="break-words text-lg font-semibold leading-tight" aria-live="polite">{dayTitle(date, today)}</h2>
        {date !== today && <Btn variant="ghost" size="sm" onClick={() => onPick(today)}>Dnes</Btn>}
      </div>
      <button type="button" className={arrow} aria-label="Nasledujúci deň" disabled={date >= today} onClick={() => onPick(addDays(date, 1))}>›</button>
    </div>
  )
}

/** `target`: the target of today (visible); a past day is compared with the target valid on that day. */
export function DayScreen({ n, target, news, overlay }: { n: NutritionState; target: NutritionTarget; news: ReactNode; overlay: ReactNode }) {
  const { settings, rules } = useApp()
  const [picked, setPicked] = useState<string | null>(null)
  const [add, setAdd] = useState<{ mealId?: string } | null>(null)
  const [mealOpen, setMealOpen] = useState<{ id: string; save?: boolean } | null>(null)
  const [hintMeal, setHintMeal] = useState<string | null>(null)
  const [fitsOpen, setFitsOpen] = useState(false)
  const { busy, run } = useBusy()
  const undo = useUndo()
  const checkin = useCheckin(n, undo.show)
  const today = n.today
  const date = picked && picked < today ? picked : today
  const day = useDay(date)
  const savedMeals = useLiveQuery(() => db.savedMeals.count(), [], undefined)
  // the lighter mode offer: the entries of its window are counted only when everything else already holds
  const offerBase = { mode: settings.nutritionMode, offeredAt: settings.lighterModeOfferedAt, firstTargetFrom: n.targets[0]?.validFrom ?? null, today, afterDays: rules.nutrition.logging.lighterModeAfterDays }
  const offerCandidate = offerLighterMode({ ...offerBase, entries: 0 })
  const offerWindow = lighterModeWindow(today, offerBase.afterDays)
  const windowEntries = useLiveQuery(async () => (offerCandidate ? db.foodEntries.where('date').between(offerWindow.from, offerWindow.to, true, true).count() : null),
    [offerCandidate, offerWindow.from, offerWindow.to], null)
  // the 7 completed days before today: today is still in progress and would pull the average down after the first meal
  const week = useDaySummaries(addDays(today, -WEEK_DAYS), addDays(today, -1))
  // the count carries its day: right after a change of the day the previous result must not offer a repeat for the new day
  const prev = useLiveQuery(async () => ({ date, meals: await db.meals.where('date').equals(addDays(date, -1)).count() }), [date])
  const hide = settings.hideCalories
  const r = rules.nutrition

  const pick = (d: string) => setPicked(d >= today ? null : d)
  const openAdd = (mealId?: string) => setAdd({ mealId })
  const failed = (e: unknown) => undo.show(errorText(e))
  const showRepeat = !day.loading && day.meals.length === 0 && prev?.date === date && prev.meals > 0
  const dayTarget = visibleTargetOn(n.targets, date, n.gates)
  const stats = week ? weekStats(week) : null
  const statsNote = stats ? weekAverageNote(stats, r.logging.loggedDaysGoalPerWeek) : null

  /** Copies the day before; "Späť" removes only the copied items (an item added meanwhile stays). */
  const repeatPrevious = () => run(async () => {
    const res = await repeatDay(addDays(date, -1), date)
    if (res.mealIds.length === 0) return undo.show(date === today ? 'Včera nie je nič zapísané.' : 'V deň predtým nie je nič zapísané.')
    undo.show(copiedMealsText(res.mealIds.length), () => undoLog(res.undo))
  }, failed)

  /** Whichever button: the offer is not shown again. */
  const answerOffer = (mode: 'full' | 'light' | 'weight_only') => void run(() => answerLighterMode(mode), failed)

  /** After the add sheet: the one-time hint to save a meal of 2 or more items (only while there is no saved meal). */
  function afterAdd(mealId?: string) {
    setAdd(null)
    const seen = settings.nutritionHintsSeen
    if (!mealId || seen.includes(HINT_SAVE_MEAL) || savedMeals == null || savedMeals > 0) return
    void db.foodEntries.where('mealId').equals(mealId).count().then((mealEntries) => {
      if (showSaveMealHint({ seen, mealEntries, savedMeals })) setHintMeal(mealId)
    })
  }
  const hint: MealHint | null = hintMeal && savedMeals === 0 && !settings.nutritionHintsSeen.includes(HINT_SAVE_MEAL) ? {
    mealId: hintMeal,
    onSave: () => { void markHintSeen(HINT_SAVE_MEAL); setHintMeal(null); setMealOpen({ id: hintMeal, save: true }) },
    onDismiss: () => { void markHintSeen(HINT_SAVE_MEAL); setHintMeal(null) },
  } : null

  // today only: what remains opens "Čo sa ešte zmestí" (not with hidden calories, nor while the calories of the day are unknown)
  const rest = remaining(target, day.totals)
  const fitsOffered = date === today && !day.loading && !hide && rest.kcal != null
  const weightKg = n.weight?.kg ?? target.basis.weightKg
  // the protein hint: from the afternoon on, closed for the day by its "×"
  const spreadId = proteinSpreadHintId(today)
  const spread = date === today && !day.loading && !settings.nutritionHintsSeen.includes(spreadId)
    ? proteinSpreadHint({ meals: day.meals.map((m) => ({ protein: m.totals.protein })), remainingProtein: rest.protein, weightKg, time: nowTime(), r })
    : null
  const postWorkout = postWorkoutRow({
    date, today, sessions: day.sessions, meals: day.meals.map((m) => ({ date: m.meal.date, time: m.meal.time, protein: m.totals.protein })), now: new Date(), weightKg, r,
  })

  const avg = avg7(n.weighIns, today, r.trend)
  const last = n.weighIns.at(-1)
  const weightValue = settings.hideWeight ? 'Hmotnosť je skrytá'
    : avg ? `Priemer za ${r.trend.averageDays} dní: ${fmtAvgWeight(avg.kg)}`
    : last ? `Posledné váženie: ${fmtWeight(last.kg)} (${fmtDayMonth(last.date)})`
    : 'Zatiaľ bez váženia'

  return (
    <Page title="Strava">
      <DayHeader date={date} today={today} onPick={pick} />
      {news}
      {checkin.card}
      {offerLighterMode({ ...offerBase, entries: windowEntries }) && (
        <Card className="space-y-3">
          <p>Zapisovanie ti nesedí? Skús ľahší režim: stačí odhad bielkovín a kalórií, alebo len váženie.</p>
          <div className="flex flex-wrap gap-2">
            <Btn variant="secondary" className="flex-1 whitespace-nowrap" disabled={busy} onClick={() => answerOffer('light')}>Bielkoviny a kalórie</Btn>
            <Btn variant="secondary" className="flex-1 whitespace-nowrap" disabled={busy} onClick={() => answerOffer('weight_only')}>Len váženie</Btn>
          </div>
          <Btn variant="ghost" className="w-full" disabled={busy} onClick={() => answerOffer('full')}>Nechať všetko</Btn>
          <Muted>Režim zmeníš kedykoľvek vo Viac &gt; Strava a cieľ. Zapísané jedlá ostanú.</Muted>
        </Card>
      )}
      {n.body && <TargetFloorCard target={target} body={n.body} />}
      <Card className="space-y-3">
        {dayTarget ? <IntakeBars totals={day.totals} target={dayTarget} hideCalories={hide} /> : (
          // a day before the first target (or with a target whose numbers may not be shown): the intake alone, nothing to compare with
          <div>
            <p className="font-medium">{dayIntakeText(day.totals, hide)}</p>
            {!latestTarget(n.targets, date) && <Muted>V tento deň ešte nebol nastavený cieľ.</Muted>}
          </div>
        )}
        {settings.nutritionMode === 'full' && day.totals.entries > 0 && <p className="text-sm text-slate-600 dark:text-slate-300">{dayMacroLine(day.totals)}</p>}
        {date === today && !day.loading && (fitsOffered
          ? <RemainingButton text={remainingText(rest, hide)} onClick={() => setFitsOpen(true)} />
          : <p className="font-medium">{remainingText(rest, hide)}</p>)}
        {spread?.show && (
          <div className="flex items-start gap-1 rounded-xl bg-slate-100 py-1 pl-3 pr-1 dark:bg-slate-800">
            <p className="min-w-0 flex-1 py-2 text-sm text-slate-600 dark:text-slate-300">{proteinSpreadText(r.proteinDistribution.meals, spread.perMealG)}</p>
            <button type="button" aria-label="Zavrieť radu na dnes" onClick={() => void markHintSeen(spreadId).catch(failed)}
              className="grid h-12 w-12 shrink-0 place-items-center rounded-lg text-2xl leading-none text-slate-600 active:bg-slate-200 dark:text-slate-300 dark:active:bg-slate-700">×</button>
          </div>
        )}
      </Card>
      <DayView date={date} day={day} onAdd={openAdd} onOpenMeal={(id) => setMealOpen({ id })} hint={hint} postWorkout={postWorkout && { endTime: postWorkout.endTime, onLog: () => openAdd() }} />
      {(showRepeat || day.totals.entries > 0) && (
        <Card className="space-y-2">
          {showRepeat && <Btn variant="secondary" className="w-full" disabled={busy} onClick={() => void repeatPrevious()}>{date === today ? 'Zopakovať včerajšok' : 'Zopakovať deň predtým'}</Btn>}
          {day.totals.entries > 0 && <Toggle label="Deň nie je zapísaný celý" hint="Nezapočíta sa do priemerov." checked={day.incomplete} onChange={(v) => void setDayIncomplete(date, v).catch(failed)} />}
        </Card>
      )}
      <Card className="space-y-3">
        <CardTitle>Tento týždeň</CardTitle>
        <WeekStrip date={date} onPick={pick} />
        {stats && (
          <div className="space-y-1">
            <p className="font-medium">{weekAverageText(stats, target, hide, WEEK_DAYS)}</p>
            {stats.avgProtein != null && <p className="text-sm text-slate-600 dark:text-slate-300">{loggedDaysText(stats, WEEK_DAYS)}</p>}
            {statsNote && <Muted>{statsNote}</Muted>}
            <Muted>Jednotlivé dni sa nehodnotia, dôležitý je týždeň.</Muted>
          </div>
        )}
      </Card>
      <FirstStepsCard n={n} onAddMeal={() => openAdd()} savedMeals={savedMeals} checkin={checkin} weighField="secondary" />
      <div className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800">
        <ListRow label="Hmotnosť a trend" value={weightValue} onClick={() => nav('/hmotnost')} />
        <div className="border-t border-slate-200 dark:border-slate-800" />
        <ListRow wrap label={goalRowLabel(target.goal)} value={perDayText(target, hide)} onClick={() => nav('/settings/strava')} />
      </div>
      {/* room for the pinned button, so it never covers the last row */}
      <div aria-hidden="true" className="h-16" />

      <div className="pointer-events-none fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-20">
        {undo.offer && <div className="mx-auto max-w-xl px-4 pb-2"><UndoBar inline offer={undo.offer} onDone={undo.clear} /></div>}
        <div className="pointer-events-auto border-t border-slate-200 bg-slate-50/95 px-4 py-2 backdrop-blur dark:border-slate-800 dark:bg-slate-950/95">
          <div className="mx-auto max-w-xl">
            <Btn size="lg" className="w-full" onClick={() => openAdd()}>+ Jedlo</Btn>
          </div>
        </div>
      </div>
      <AddMealSheet open={add != null} date={date} mealId={add?.mealId} onClose={afterAdd} onLogged={undo.show} />
      {mealOpen && <Suspense fallback={null}><MealSheet mealId={mealOpen.id} startSave={mealOpen.save} onClose={() => setMealOpen(null)} onLogged={undo.show} /></Suspense>}
      <FitsSheet open={fitsOpen && fitsOffered} target={target} totals={day.totals} onClose={() => setFitsOpen(false)} onLogged={undo.show}
        onAddMeal={() => { setFitsOpen(false); openAdd() }} />
      {checkin.sheet}
      {overlay}
    </Page>
  )
}

/** The warning of a target under the safety floor as its own card (only while it applies). */
function TargetFloorCard({ target, body }: { target: NutritionTarget; body: BodyInput }) {
  const { rules } = useApp()
  if (!belowFloor(target, body, rules.nutrition)) return null
  return <Card><TargetFloorNotice target={target} body={body} /></Card>
}
