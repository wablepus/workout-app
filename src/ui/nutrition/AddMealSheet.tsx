// "Pridať jedlo": the sheet that logs food in three ways (design doc 13, sections 6.5 and 7): suggested items and my meals with one tap,
// a food from the search with an amount, and a quick estimate. Every item is saved at once (no unsaved draft) and can be undone.
// The sheet is mounted only while open, so it starts fresh every time; the day it logs to is fixed when it opens (a meal logged at
// 00:01 from a sheet opened at 23:55 belongs to the day it was opened for). Without suggestions yet it opens on "Hľadať" (or on
// "Odhad" in the mode without the food search).
// The content of the sheet has a fixed height: the time and the tabs stay at the top, only the list between them and the dock
// scrolls, and the dock at the bottom (the "Vrátiť" bar, the summary "V tomto jedle" and "Hotovo") has its place from the start.
// So nothing moves under the finger when the tab changes, while a search is typed or when the first item is logged; for the same
// reason the suggestions and my meals keep the order they had when the sheet opened. The amount of a food docks its "Späť" and
// "Pridať" in the same place, so the main button of the sheet stays where "Hotovo" was (not while the amount is typed: there the
// buttons stay under the field, above the keyboard).
import { type ReactNode, useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useApp } from '../../app/context'
import { db } from '../../db/db'
import { addEntries, addSavedMealToMeal, lastAmount, logSavedMeal, undoLog, updateMeal, type NewEntry } from '../../db/foodLogRepo'
import { tr, locale } from '../../core/i18n'
import { fromCustom, QUICK_NAME, refKey, type FoodItem } from '../../core/nutrition/foods'
import { hourOf, mealDisplayName, nowTime } from '../../core/nutrition/mealContext'
import type { Suggestion } from '../../core/nutrition/suggest'
import type { FoodAmount, SavedMeal } from '../../core/nutrition/types'
import { fmtNum } from '../../core/text'
import { useToday } from '../../hooks/today'
import { Btn, Chip, Notice, Sheet } from '../kit'
import { MineTab, SearchTab, SuggestedTab, type AddTab } from './AddMealTabs'
import { AmountStep } from './AmountStep'
import { CustomFoodForm } from './CustomFoodForm'
import { QuickEstimate, type QuickValues } from './QuickEstimate'
import { errorText, fmtDayMonth, itemBarText, mealSummaryText, sumSnapshots, undoneText } from './texts'
import { useBusy } from './useBusy'
import { useFoods } from './useFoods'
import { suggestionsFor, useRecentLogs, type RecentLogs } from './useSuggestions'
import { UndoBar, useUndo, type OfferUndo } from './useUndo'

type Step = { kind: 'amount'; item: FoodItem; initial: FoodAmount | null } | { kind: 'custom'; name: string }

const NO_SAVED: SavedMeal[] = []
/**
 * The fixed height of the content: what is left of the sheet (at most 88 % of the viewport, src/ui/kit.tsx) under its header,
 * with room for a title that wraps to more lines, so the sheet itself never scrolls.
 */
const BODY = 'flex h-[calc(88vh_-_7rem_-_env(safe-area-inset-bottom))] flex-col'
/** The one part that scrolls; from edge to edge of the sheet, as the lists in it. */
const SCROLL = '-mx-4 min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-3 pt-2'
/** The dock under it: the "Vrátiť" bar and the buttons of the view. */
const DOCK = '-mx-4 shrink-0 space-y-2 border-t border-line px-4 pt-2'
const byLastUse = (a: SavedMeal, b: SavedMeal): number => (b.lastUsedAt ?? '').localeCompare(a.lastUsedAt ?? '') || a.name.localeCompare(b.name, locale())

export interface AddMealSheetProps {
  open: boolean
  /** the day shown on the screen when the sheet opens; a new meal is logged to it */
  date: string
  /** add to this meal instead of creating a new one */
  mealId?: string
  /** the time of a new meal (default: now today, 12:00 on another day); stage N3 opens the sheet after a workout */
  initialTime?: string
  /** the manual name of a new meal (stage N3: the meal after a workout) */
  initialLabel?: string
  /** `mealId`: the meal the sheet was adding to when it closed (none when nothing was logged) */
  onClose: (mealId?: string) => void
  /**
   * The "Vrátiť" bar of the host: a write that closes the sheet, and a pending "Vrátiť" of the sheet's own bar when the sheet closes
   * (Hotovo, Zavrieť, the backdrop or the back gesture), so it is never lost.
   */
  onLogged: OfferUndo
}

export function AddMealSheet(p: AddMealSheetProps) {
  if (!p.open) return null
  return <AddMealBody {...p} />
}

function AddMealBody({ date: shownDate, mealId, initialTime, initialLabel, onClose, onLogged }: AddMealSheetProps) {
  const { settings, rules } = useApp()
  const today = useToday()
  const hide = settings.hideCalories
  const light = settings.nutritionMode === 'light'
  const r = rules.nutrition
  const [date] = useState(shownDate) // fixed while the sheet is open: the screen's day follows the real date past midnight
  const [tab, setTab] = useState<AddTab | null>(null) // null until the suggestions are read: then the first tab is chosen once
  const [searchOpened, setSearchOpened] = useState(false)
  const [time, setTime] = useState(() => initialTime ?? (date === today ? nowTime() : '12:00'))
  const [current, setCurrent] = useState<string | undefined>(mealId)
  const [step, setStep] = useState<Step | null>(null)
  const [query, setQuery] = useState('')
  const [servingsFor, setServingsFor] = useState<string | null>(null)
  const [servings, setServings] = useState(2)
  const [error, setError] = useState('')
  const { run } = useBusy()
  const inner = useUndo()

  const meal = useLiveQuery(() => (current ? db.meals.get(current) : undefined), [current])
  // undefined until the first read: the summary then waits instead of saying that a meal with items is empty
  const mealEntries = useLiveQuery(() => (current ? db.foodEntries.where('mealId').equals(current).toArray() : []), [current])
  // the lists are made from what was logged when the sheet opened. An item logged here raises its own score and moves my meal to
  // the top by its last use: a list that sorts itself again right after a tap would put another row under the finger.
  const liveLogs = useRecentLogs(today, r.suggest.recentDays)
  const [recent, setRecent] = useState<RecentLogs>()
  if (!recent && liveLogs) setRecent(liveLogs)
  const mealTime = meal?.time ?? time
  const suggestions: Suggestion[] = recent ? suggestionsFor(recent, { hour: hourOf(mealTime), today, rules: r.suggest, light }) : []
  // the first tab, chosen once: the suggestions when there are any, else the way to log the first item
  if (tab === null && recent) setTab(suggestions.length ? 'suggested' : light ? 'quick' : 'search')
  const active: AddTab = tab ?? 'suggested'
  const foods = useFoods((searchOpened || active === 'search') && !light)
  const byRef = useMemo(() => new Map(foods.items.map((f) => [refKey(f.ref), f])), [foods.items])
  const savedMeals = [...(recent?.savedMeals ?? NO_SAVED)].sort(byLastUse)

  /** One write at a time (a double tap must not log twice); a failure is said in Slovak. Resolves to whether the write went through. */
  const guard = (fn: () => Promise<unknown>) => { setError(''); return run(fn, (e) => setError(errorText(e))) }

  /** The meal created by this sheet may be gone after "Vrátiť": the next item starts a new meal again. */
  const forgetRemoved = (removed: string[]) => setCurrent((c) => (c && removed.includes(c) ? undefined : c))

  /** Adds an item to the open meal (creates it with the first one); the sheet stays open and offers "Vrátiť" for exactly this item. */
  const addItem = (item: NewEntry) => guard(async () => {
    const res = await addEntries({ date, time: mealTime, mealId: current, items: [item], label: initialLabel })
    setCurrent(res.mealId)
    inner.show(`${tr('Pridané:', 'Added:')} ${itemBarText(item)}`, async () => forgetRemoved(await undoLog({ entryIds: res.entryIds, mealIds: [] })), undoneText(item.snapshot.name))
  })

  /**
   * My meal. A sheet that already holds a meal (opened for one, or a meal created here) adds its items into that meal and stays open;
   * an empty sheet logs it as its own meal and closes. "Vrátiť" removes exactly these items and gives the saved meal its counters back.
   */
  const logSaved = (s: SavedMeal, n: number) => {
    setServingsFor(null)
    const label = `${s.name}${n === 1 ? '' : ` (${fmtNum(n)} ×)`}`
    if (current) {
      const into = current
      return guard(async () => {
        const res = await addSavedMealToMeal(s.id, into, n)
        inner.show(`${tr('Pridané:', 'Added:')} ${label}`, async () => forgetRemoved(await undoLog(res.undo)), undoneText(s.name))
      })
    }
    return guard(async () => {
      const res = await logSavedMeal(s.id, date, mealTime, n, initialLabel)
      onLogged(`${tr('Zapísané:', 'Logged:')} ${label}`, () => undoLog(res.undo), undoneText(s.name))
      onClose(res.mealId)
    })
  }

  const pickSuggestion = (s: Suggestion) => {
    if (s.kind === 'saved') return void logSaved(s.meal, 1)
    if (s.kind === 'food') return void addItem({ kind: 'food', ref: s.ref, amount: s.amount, snapshot: s.snapshot, estimated: false })
    void addItem({ kind: 'quick', snapshot: s.snapshot, estimated: true })
  }

  const pickFood = (item: FoodItem) => guard(async () => {
    const initial = await lastAmount(item.ref, { today, days: r.logging.lastAmountDays }).catch(() => null)
    setStep({ kind: 'amount', item, initial })
  })

  const logQuick = (v: QuickValues) => guard(async () => {
    const name = v.name || QUICK_NAME
    const res = await addEntries({ date, time: mealTime, mealId: current, items: [{ kind: 'quick', snapshot: { name, kcal: v.kcal, protein: v.protein }, estimated: true }], label: initialLabel })
    // the host's bar shows this write (one offer at a time: the newest write is the one to undo)
    onLogged(`${tr('Zapísané:', 'Logged:')} ${name}`, () => undoLog({ entryIds: res.entryIds, mealIds: [] }), undoneText(name))
    onClose(res.mealId)
  })

  // the time is saved with every change (not through the guard: a change during another write must not be dropped)
  const changeTime = (v: string) => {
    if (!/^\d\d:\d\d$/.test(v)) return
    setTime(v)
    if (current) void updateMeal(current, { time: v }).catch((e: unknown) => setError(errorText(e)))
  }

  const go = (t: AddTab) => { setTab(t); setStep(null); setServingsFor(null); if (t === 'search') setSearchOpened(true) }
  /** A pending "Vrátiť" of the sheet's own bar goes to the host's bar (the sheet's bar is gone with the sheet); a status or a notice does not. */
  const handOver = () => { const o = inner.offer; if (o && !o.kind) onLogged(o.text, o.run, o.undone) }
  /** Every way of closing: Hotovo, the header "Zavrieť", the backdrop and the back gesture. */
  const close = () => { handOver(); onClose(current) }

  // ---------- header: "Pridať jedlo" (another day: "Pridať jedlo · 19. 12.") with the time in a row under it, or "Pridať do: Obed"
  const title = mealId
    ? `${tr('Pridať do:', 'Add to:')} ${meal ? mealDisplayName(meal, { bounds: r.mealNames.bounds }) : tr('jedlo', 'meal')}`
    : `${initialLabel ? `${tr('Pridať:', 'Add:')} ${initialLabel}` : tr('Pridať jedlo', 'Add meal')}${date !== today ? ` · ${fmtDayMonth(date)}` : ''}`

  const summary = mealEntries ? mealSummaryText(mealEntries.length, sumSnapshots(mealEntries.map((e) => e.snapshot)), hide) : ''
  // "Hotovo" is the filled button once the meal has an item, unless the content has its own (an estimate, a count of servings)
  const donePrimary = !!mealEntries?.length && active !== 'quick' && servingsFor == null
  // a form with a keyboard shows a failed write above itself; a list shows it in the dock, so its rows stay where they are
  const form = step != null || active === 'quick'
  const notice = error ? <Notice tone="danger">{error}</Notice> : null
  // a new view starts at its top
  const view = step ? (step.kind === 'amount' ? `amount-${refKey(step.item.ref)}` : 'custom') : active
  const tabs: [AddTab, string][] = [['suggested', tr('Návrhy', 'Suggested')], ['mine', tr('Moje', 'Mine')], ...(light ? [] : [['search', tr('Hľadať', 'Search')] as [AddTab, string]]), ['quick', tr('Odhad', 'Estimate')]]

  const done = (
    <div className="flex items-center gap-2">
      <span className="min-w-0 flex-1 break-words text-sm font-medium">{summary}</span>
      <Btn variant={donePrimary ? 'primary' : 'secondary'} className="shrink-0" onClick={close}>{tr('Hotovo', 'Done')}</Btn>
    </div>
  )
  /**
   * The lower part of the sheet: the one part that scrolls and under it the dock with the "Vrátiť" bar and `actions`, the buttons
   * of the view ("Hotovo" of a list, "Späť" and "Pridať" of an amount; none for a form whose buttons sit under its fields).
   */
  const lower = (body: ReactNode, actions: ReactNode | null): ReactNode => (
    <>
      <div key={view} className={SCROLL}>{body}</div>
      {(actions || inner.offer) && (
        <div className={DOCK}>
          {!form && notice}
          <UndoBar inline offer={inner.offer} onDone={inner.clear} />
          {actions}
        </div>
      )}
    </>
  )

  let content: ReactNode
  if (step?.kind === 'amount') {
    content = (
      <AmountStep key={refKey(step.item.ref)} item={step.item} initial={step.initial} confirmLabel={tr('Pridať', 'Add')} onBack={() => setStep(null)} frame={lower}
        onConfirm={(amount, snapshot) => addItem({ kind: 'food', ref: step.item.ref, amount, snapshot, estimated: false }).then((ok) => { if (ok) { setStep(null); setQuery('') } })} />
    )
  } else {
    let body: ReactNode
    if (step?.kind === 'custom') {
      body = <CustomFoodForm initialName={step.name} onCancel={() => setStep(null)} onSaved={(food) => setStep({ kind: 'amount', item: fromCustom(food), initial: null })} />
    } else if (active === 'suggested') {
      body = <SuggestedTab loaded={!!recent} suggestions={suggestions} light={light} hide={hide} onPick={pickSuggestion} onGo={go} />
    } else if (active === 'mine') {
      body = <MineTab loaded={!!recent} savedMeals={savedMeals} light={light} hide={hide} servingsFor={servingsFor} servings={servings}
        onServingsFor={setServingsFor} onServings={setServings} onLog={(s, n) => void logSaved(s, n)} onGo={go} />
    } else if (active === 'search') {
      const recents = suggestions.flatMap((s) => (s.kind === 'food' ? [byRef.get(refKey(s.ref))].filter((f): f is FoodItem => !!f) : []))
      body = <SearchTab foods={foods} query={query} onQuery={setQuery} recents={recents} hide={hide} onPickFood={(f) => void pickFood(f)} onAddOwn={(name) => setStep({ kind: 'custom', name })} onGo={go} />
    } else {
      body = <QuickEstimate confirmLabel={tr('Zapísať', 'Log')} onConfirm={logQuick} />
    }
    content = lower(body, step == null ? done : null)
  }

  return (
    // an open amount or own-food form: the back gesture and Escape return to the list instead of closing the sheet
    <Sheet open area="food" onClose={close} onBack={step ? () => setStep(null) : undefined} title={title}>
      <div className={BODY}>
        {!mealId && (
          <label className="-mt-3 mb-2 flex min-h-12 w-fit shrink-0 items-center gap-2 text-sm text-muted">
            {tr('Čas', 'Time')}
            <input type="time" aria-label={tr('Čas jedla', 'Meal time')} value={mealTime} onChange={(e) => changeTime(e.target.value)}
              className="min-h-12 w-auto rounded-lg border-0 bg-transparent px-1 py-0 text-base font-medium text-ink underline decoration-dotted underline-offset-4" />
          </label>
        )}
        {step == null && (
          // always one row: the labels share the width; if they ever do not fit, the row scrolls to the edge of the sheet
          <div role="radiogroup" aria-label={tr('Ako zapísať', 'How to log')} className="-mx-4 flex shrink-0 gap-1.5 overflow-x-auto px-4 py-1">
            {tabs.map(([t, label]) => <Chip key={t} radio dense className="min-h-12 flex-auto shrink-0" active={active === t} onClick={() => go(t)}>{label}</Chip>)}
          </div>
        )}
        {form && notice && <div className="mt-2 shrink-0">{notice}</div>}
        {content}
      </div>
    </Sheet>
  )
}
