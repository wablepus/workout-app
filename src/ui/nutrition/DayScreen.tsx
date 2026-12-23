// The day on Strava (modes 'full' and 'light'; design doc 13, section 7 "Strava: deň"). The lead is the day: its header, the intake as
// large numerals against the target valid on that day, today also what remains (it opens "Čo sa ešte zmestí"); the macros and the
// protein tip are rows that open. Under it at most one framed notice (a target under the safety floor, the weekly check-in or the
// offer of the lighter mode, in this order; the others follow after the meals). Then without frames: the meals and the day actions,
// "Jedlo tento týždeň" (the week strip, Monday to Sunday), "Posledných 7 dní" (the averages of the 7 completed days before today,
// under their own heading because they are not the week of the strip), the first steps (framed, only for a new person), the rows to
// the weight and the goal, the news. "+ Jedlo" (the one main button of the screen) is a full-width bar docked above the bottom
// navigation, in thumb reach; the "Vrátiť" bar and a failed write (a danger notice that stays until it is closed) show inside
// that dock, so nothing floats over the content.
// The shown day is local state; while it is today it follows the real date past midnight.
import { type ReactNode, lazy, Suspense, useCallback, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useApp } from '../../app/context'
import { nav } from '../../app/router'
import { db } from '../../db/db'
import { answerLighterMode, markHintSeen } from '../../db/targetRepo'
import { repeatDay, setDayIncomplete, undoLog } from '../../db/foodLogRepo'
import { tr } from '../../core/i18n'
import { HINT_SAVE_MEAL, lighterModeWindow, offerLighterMode, proteinSpreadHintId, showSaveMealHint } from '../../core/nutrition/intro'
import { proteinSpreadHint, remaining, remainingText, weekStats } from '../../core/nutrition/intake'
import { nowTime } from '../../core/nutrition/mealContext'
import { belowFloor, latestTarget, visibleTargetOn } from '../../core/nutrition/targets'
import { avg7 } from '../../core/nutrition/trend'
import type { NutritionTarget } from '../../core/nutrition/types'
import { addDays, count, parseDay, todayStr, WEEK_DAYS, weekStart, countEn } from '../../core/text'
import { weekCells, type WeekWords } from '../../core/weekCells'
import { Btn, Card, ListRow, Muted, Page, Toggle } from '../kit'
import { Icon } from '../icons'
import { Disclosure, RowList, Section } from '../Section'
import { WeekStrip } from '../WeekStrip'
import { AddMealSheet } from './AddMealSheet'
import { useCheckin } from './CheckinCard'
import { DayView, type MealHint } from './DayView'
import { FirstStepsCard } from './FirstSteps'
import { FitsSheet, RemainingButton } from './FitsSheet'
import { Numbers } from './Numbers'
import { intakeNumbers, weekNumbers } from './numbersView'
import { TargetFloorNotice } from './TargetView'
import {
  copiedMealsText, dayMacroLine, dayTitle, errorText, fmtAvgWeight, fmtDayMonth, fmtWeight, goalRowLabel, INCOMPLETE_DAY, loggedDaysText, perDayText,
  proteinSpreadText, undoneText, weekAverageNote, weekAverageText,
} from './texts'
import { postWorkoutRow } from './training'
import { useBusy } from './useBusy'
import { useDay, useDaySummaries, useWorkoutDays } from './useDay'
import type { NutritionState } from './useNutrition'
import { ErrorNotice, UndoBar, useUndo } from './useUndo'

// the meal sheet is loaded on its first opening (it is not part of the first view)
const MealSheet = lazy(() => import('./MealSheet').then((m) => ({ default: m.MealSheet })))

/** The facts of the week strip on Strava: a day with food logged, the dot = a workout (design doc 13, section 6.6, point 4). */
const WEEK_WORDS: WeekWords = tr(
  { done: 'zapísané jedlo', open: 'nič nezapísané', mark: 'tréning' },
  { done: 'meal logged', open: 'nothing logged', mark: 'workout' },
)

/** Day header: arrows to the previous and the next day (at most today), the day in the middle and a quiet way back to today. */
function DayHeader({ date, today, onPick }: { date: string; today: string; onPick: (d: string) => void }) {
  const arrow = 'grid h-12 w-12 shrink-0 place-items-center rounded-xl text-ink active:bg-well-press disabled:text-line'
  return (
    <div className="flex items-center gap-1">
      <button type="button" className={arrow} aria-label={tr('Predchádzajúci deň', 'Previous day')} onClick={() => onPick(addDays(date, -1))}><Icon name="chevron-left" /></button>
      <div className="min-w-0 flex-1 text-center">
        <h2 className="break-words text-lg font-semibold leading-tight" aria-live="polite">{dayTitle(date, today)}</h2>
        {date !== today && <Btn variant="ghost" size="sm" onClick={() => onPick(today)}>{tr('Dnes', 'Today')}</Btn>}
      </div>
      <button type="button" className={arrow} aria-label={tr('Nasledujúci deň', 'Next day')} disabled={date >= today} onClick={() => onPick(addDays(date, 1))}><Icon name="chevron-right" /></button>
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
  const [error, setError] = useState('') // a failed write of the screen: a notice in the dock until it is closed
  const [dockH, setDockH] = useState(0)
  const dockObserver = useRef<ResizeObserver | null>(null)
  // the dock grows with the "Vrátiť" bar and a notice; the page gets the same room at its end, so no row hides behind the dock
  const dockRef = useCallback((el: HTMLDivElement | null) => {
    dockObserver.current?.disconnect()
    dockObserver.current = null
    if (!el || typeof ResizeObserver === 'undefined') return
    dockObserver.current = new ResizeObserver(() => setDockH(el.offsetHeight))
    dockObserver.current.observe(el)
  }, [])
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
  // the strip shows the week of the shown day
  const monday = todayStr(weekStart(parseDay(date)))
  const sunday = addDays(monday, WEEK_DAYS - 1)
  const stripDays = useDaySummaries(monday, sunday)
  const workoutDays = useWorkoutDays(monday, sunday)
  const hide = settings.hideCalories
  const r = rules.nutrition

  const pick = (d: string) => setPicked(d >= today ? null : d)
  const openAdd = (mealId?: string) => setAdd({ mealId })
  const failed = (e: unknown) => setError(errorText(e))
  const showRepeat = !day.loading && day.meals.length === 0 && prev?.date === date && prev.meals > 0
  const dayTarget = visibleTargetOn(n.targets, date, n.gates)
  const stats = week ? weekStats(week) : null
  const averages = stats ? weekNumbers(stats, target, hide) : null
  const loggedDays = new Set((stripDays ?? []).filter((d) => d.totals.entries > 0).map((d) => d.date))
  const statsNote = stats ? weekAverageNote(stats, r.logging.loggedDaysGoalPerWeek) : null

  /** Copies the day before; "Vrátiť" removes only the copied items (an item added meanwhile stays). */
  const repeatPrevious = () => run(async () => {
    const res = await repeatDay(addDays(date, -1), date)
    if (res.mealIds.length === 0) return undo.show(date === today ? tr('Včera nie je nič zapísané.', 'Nothing is logged for yesterday.') : tr('V deň predtým nie je nič zapísané.', 'Nothing is logged for the day before.'))
    undo.show(copiedMealsText(res.mealIds.length), () => undoLog(res.undo), undoneText(tr(count(res.mealIds.length, 'jedlo', 'jedlá', 'jedál'), countEn(res.mealIds.length, 'meal', 'meals'))))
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
  // the protein hint: from the afternoon on, closed for the day by its cross
  const spreadId = proteinSpreadHintId(today)
  const spread = date === today && !day.loading && !settings.nutritionHintsSeen.includes(spreadId)
    ? proteinSpreadHint({ meals: day.meals.map((m) => ({ protein: m.totals.protein })), remainingProtein: rest.protein, weightKg, time: nowTime(), r })
    : null
  const postWorkout = postWorkoutRow({
    date, today, sessions: day.sessions, meals: day.meals.map((m) => ({ date: m.meal.date, time: m.meal.time, protein: m.totals.protein })), now: new Date(), weightKg, r,
  })

  const avg = avg7(n.weighIns, today, r.trend)
  const last = n.weighIns.at(-1)
  const weightValue = settings.hideWeight ? tr('Hmotnosť je skrytá', 'Weight is hidden')
    : avg ? tr(`Priemer za ${r.trend.averageDays} dní: ${fmtAvgWeight(avg.kg)}`, `${r.trend.averageDays}-day average: ${fmtAvgWeight(avg.kg)}`)
    : last ? `${tr('Posledné váženie:', 'Last weigh-in:')} ${fmtWeight(last.kg)} (${fmtDayMonth(last.date)})`
    : tr('Zatiaľ bez váženia', 'No weigh-in yet')

  // what needs a decision, the most important first: one right under the numbers, the others after the meals
  const notices: { id: string; el: ReactNode }[] = []
  if (n.body && belowFloor(target, n.body, r)) notices.push({ id: 'floor', el: <Card><TargetFloorNotice target={target} body={n.body} /></Card> })
  if (checkin.card) notices.push({ id: 'checkin', el: checkin.card })
  if (offerLighterMode({ ...offerBase, entries: windowEntries })) notices.push({
    id: 'lighter',
    el: (
      <Card className="space-y-3">
        <p>{tr('Zapisovanie ti nesedí? Skús ľahší režim: stačí odhad bielkovín a kalórií, alebo len váženie.', 'Is logging not working for you? Try a lighter mode: an estimate of protein and calories is enough, or just weigh-ins.')}</p>
        <div className="flex flex-wrap gap-2">
          <Btn variant="secondary" className="flex-1 whitespace-nowrap" disabled={busy} onClick={() => answerOffer('light')}>{tr('Bielkoviny a kalórie', 'Protein and calories')}</Btn>
          <Btn variant="secondary" className="flex-1 whitespace-nowrap" disabled={busy} onClick={() => answerOffer('weight_only')}>{tr('Len váženie', 'Weigh-ins only')}</Btn>
        </div>
        <Btn variant="ghost" className="w-full" disabled={busy} onClick={() => answerOffer('full')}>{tr('Nechať všetko', 'Keep everything')}</Btn>
        <Muted>{tr('Režim zmeníš kedykoľvek vo Viac > Strava a cieľ. Zapísané jedlá ostanú.', 'You can change the mode at any time in More > Food and goal. Logged meals stay.')}</Muted>
      </Card>
    ),
  })
  const [firstNotice, ...laterNotices] = notices

  return (
    // the day and its numbers lead the screen from the dark top bar
    <Page title={tr('Strava', 'Food')} board={
      <>
        <DayHeader date={date} today={today} onPick={pick} />
        <div className="mt-1">
          <Numbers view={intakeNumbers(day.totals, dayTarget, hide)} loading={day.loading} />
          {/* a day before the first target: the intake alone, nothing to compare with */}
          {!dayTarget && !latestTarget(n.targets, date) && <Muted className="mt-1">{tr('V tento deň ešte nebol nastavený cieľ.', 'No target had been set on this day.')}</Muted>}
        </div>
      </>
    }>
      <div>
        <div>
          {date === today && !day.loading && (fitsOffered
            ? <RemainingButton text={remainingText(rest, hide)} onClick={() => setFitsOpen(true)} />
            : <p className="py-2 font-medium">{remainingText(rest, hide)}</p>)}
          {settings.nutritionMode === 'full' && day.totals.entries > 0 && (
            <Disclosure label={tr('Tuky, sacharidy a vláknina', 'Fat, carbs and fibre')}><p className="text-base tabular-nums">{dayMacroLine(day.totals)}</p></Disclosure>
          )}
          {spread?.show && (
            <Disclosure label={tr('Tip k bielkovinám', 'Protein tip')}>
              <p className="text-base">{proteinSpreadText(r.proteinDistribution.meals, spread.perMealG)}</p>
              <Btn variant="ghost" size="sm" className="-ml-3 mt-1" onClick={() => void markHintSeen(spreadId).catch(failed)}>{tr('Dnes už nezobrazovať', "Don't show again today")}</Btn>
            </Disclosure>
          )}
        </div>
      </div>
      {firstNotice && <div className="mt-6">{firstNotice.el}</div>}
      <DayView date={date} day={day} onAdd={openAdd} onOpenMeal={(id) => setMealOpen({ id })} hint={hint} postWorkout={postWorkout && { endTime: postWorkout.endTime, onLog: () => openAdd() }} />
      {showRepeat && <Btn variant="secondary" className="w-full" disabled={busy} onClick={() => void repeatPrevious()}>{date === today ? tr('Zopakovať včerajšok', 'Repeat yesterday') : tr('Zopakovať deň predtým', 'Repeat the day before')}</Btn>}
      {day.totals.entries > 0 && <Toggle label={INCOMPLETE_DAY.label} hint={INCOMPLETE_DAY.hint} checked={day.incomplete} onChange={(v) => void setDayIncomplete(date, v).catch(failed)} />}
      {laterNotices.map((x) => <div key={x.id} className="mt-6">{x.el}</div>)}
      <Section title={tr('Jedlo tento týždeň', 'Food this week')}>
        <WeekStrip cells={weekCells({ monday, today, done: loggedDays, marked: workoutDays, words: WEEK_WORDS })} words={WEEK_WORDS} picked={date} onPick={pick} />
      </Section>
      {/* its own heading: the averages are of the 7 completed days before today, not of the Monday to Sunday week of the strip */}
      {stats && (
        <Section title={tr(`Posledných ${WEEK_DAYS} dní`, `Last ${WEEK_DAYS} days`)}>
          {averages ? (
            <div className="space-y-2">
              <h3 className="text-sm font-semibold">{tr('Priemer na deň', 'Daily average')}</h3>
              <Numbers view={averages} size="md" />
              <Muted>{loggedDaysText(stats, WEEK_DAYS)}. {statsNote ? `${statsNote} ` : ''}{tr('Jednotlivé dni sa nehodnotia, dôležitý je týždeň.', 'Single days are not judged, the week is what counts.')}</Muted>
            </div>
          ) : <Muted>{weekAverageText(stats, target, hide, WEEK_DAYS)}</Muted>}
        </Section>
      )}
      <FirstStepsCard n={n} onAddMeal={() => openAdd()} savedMeals={savedMeals} checkin={checkin} weighField="secondary" />
      <div className="mt-6">
        <RowList>
          <ListRow label={tr('Hmotnosť a trend', 'Weight and trend')} value={weightValue} onClick={() => nav('/hmotnost')} />
          <ListRow wrap label={goalRowLabel(target.goal)} value={perDayText(target, hide)} onClick={() => nav('/settings/strava')} />
        </RowList>
      </div>
      {news}
      {/* room for the dock at the end of the page, so the last row is never behind it: the page keeps 7rem for the navigation
          (4rem and the safe area), the rest is the measured height of the dock; until it is measured, the height of the dock
          with the button alone (4.5rem) */}
      <div aria-hidden="true" className="h-[calc(1.5rem+env(safe-area-inset-bottom))]" style={dockH ? { height: `calc(${dockH}px - 3rem + env(safe-area-inset-bottom))` } : undefined} />

      {/* the dock: a bar of the whole width fixed above the bottom navigation, with a hairline above it like the navigation. It is a
          surface of its own, so the button, the "Vrátiť" bar and a notice never lie on a row, a switch or a number of the page. */}
      <div ref={dockRef} className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-20 border-t border-line bg-surface">
        <div className="mx-auto max-w-xl space-y-2 px-4 py-2">
          {error && <ErrorNotice text={error} onClose={() => setError('')} />}
          <UndoBar inline offer={undo.offer} onDone={undo.clear} />
          <Btn size="lg" className="w-full" onClick={() => openAdd()}><Icon name="plus" className="mr-1.5 h-5 w-5 align-[-0.2em]" />{tr('Jedlo', 'Meal')}</Btn>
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
