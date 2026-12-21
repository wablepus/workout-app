// "Pridať jedlo": the sheet that logs food in three ways (design doc 13, sections 6.5 and 7): suggested items and my meals with one tap,
// a food from the search with an amount, and a quick estimate. Every item is saved at once (no unsaved draft) and can be undone.
// The sheet is mounted only while open, so it starts fresh every time; the day it logs to is fixed when it opens (a meal logged at
// 00:01 from a sheet opened at 23:55 belongs to the day it was opened for). Without suggestions yet it opens on "Hľadať" (or on
// "Rýchly odhad" in the mode without the food search).
import { type ReactNode, useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useApp } from '../../app/context'
import { db } from '../../db/db'
import { addEntries, addSavedMealToMeal, lastAmount, logSavedMeal, undoLog, updateMeal, type NewEntry } from '../../db/foodLogRepo'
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
import { entryAmountText, errorText, fmtDayMonth, mealSummaryText, sumSnapshots } from './texts'
import { useBusy } from './useBusy'
import { useFoods } from './useFoods'
import { suggestionsFor, useRecentLogs } from './useSuggestions'
import { UndoBar, useUndo, type OfferUndo } from './useUndo'

type Step = { kind: 'amount'; item: FoodItem; initial: FoodAmount | null } | { kind: 'custom'; name: string }

const NO_SAVED: SavedMeal[] = []
const byLastUse = (a: SavedMeal, b: SavedMeal): number => (b.lastUsedAt ?? '').localeCompare(a.lastUsedAt ?? '') || a.name.localeCompare(b.name, 'sk')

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
   * The "Späť" bar of the host: a write that closes the sheet, and a pending "Späť" of the sheet's own bar when the sheet closes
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
  const mealEntries = useLiveQuery(() => (current ? db.foodEntries.where('mealId').equals(current).toArray() : []), [current], [])
  const recent = useRecentLogs(today, r.suggest.recentDays)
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

  /** The meal created by this sheet may be gone after "Späť": the next item starts a new meal again. */
  const forgetRemoved = (removed: string[]) => setCurrent((c) => (c && removed.includes(c) ? undefined : c))

  /** Adds items to the open meal (creates it with the first one); the sheet stays open and offers "Späť" for exactly these items. */
  const addItems = (items: NewEntry[], label: string) => guard(async () => {
    const res = await addEntries({ date, time: mealTime, mealId: current, items, label: initialLabel })
    setCurrent(res.mealId)
    inner.show(`Pridané: ${label}`, async () => forgetRemoved(await undoLog({ entryIds: res.entryIds, mealIds: [] })))
  })

  /**
   * My meal. A sheet that already holds a meal (opened for one, or a meal created here) adds its items into that meal and stays open;
   * an empty sheet logs it as its own meal and closes. "Späť" removes exactly these items and gives the saved meal its counters back.
   */
  const logSaved = (s: SavedMeal, n: number) => {
    setServingsFor(null)
    const label = `${s.name}${n === 1 ? '' : ` (${fmtNum(n)} ×)`}`
    if (current) {
      const into = current
      return guard(async () => {
        const res = await addSavedMealToMeal(s.id, into, n)
        inner.show(`Pridané: ${label}`, async () => forgetRemoved(await undoLog(res.undo)))
      })
    }
    return guard(async () => {
      const res = await logSavedMeal(s.id, date, mealTime, n, initialLabel)
      onLogged(`Zapísané: ${label}`, () => undoLog(res.undo))
      onClose(res.mealId)
    })
  }

  const pickSuggestion = (s: Suggestion) => {
    if (s.kind === 'saved') return void logSaved(s.meal, 1)
    if (s.kind === 'food') return void addItems([{ kind: 'food', ref: s.ref, amount: s.amount, snapshot: s.snapshot, estimated: false }], [s.snapshot.name, entryAmountText(s.amount)].filter(Boolean).join(' '))
    void addItems([{ kind: 'quick', snapshot: s.snapshot, estimated: true }], s.snapshot.name)
  }

  const pickFood = (item: FoodItem) => guard(async () => {
    const initial = await lastAmount(item.ref, { today, days: r.logging.lastAmountDays }).catch(() => null)
    setStep({ kind: 'amount', item, initial })
  })

  const logQuick = (v: QuickValues) => guard(async () => {
    const name = v.name || QUICK_NAME
    const res = await addEntries({ date, time: mealTime, mealId: current, items: [{ kind: 'quick', snapshot: { name, kcal: v.kcal, protein: v.protein }, estimated: true }], label: initialLabel })
    // the host's bar shows this write (one offer at a time: the newest write is the one to undo)
    onLogged(`Zapísané: ${name}`, () => undoLog({ entryIds: res.entryIds, mealIds: [] }))
    onClose(res.mealId)
  })

  // the time is saved with every change (not through the guard: a change during another write must not be dropped)
  const changeTime = (v: string) => {
    if (!/^\d\d:\d\d$/.test(v)) return
    setTime(v)
    if (current) void updateMeal(current, { time: v }).catch((e: unknown) => setError(errorText(e)))
  }

  const go = (t: AddTab) => { setTab(t); setStep(null); setServingsFor(null); if (t === 'search') setSearchOpened(true) }
  /** A pending "Späť" of the sheet's own bar goes to the host's bar (the sheet's bar is gone with the sheet). */
  const handOver = () => { if (inner.offer) onLogged(inner.offer.text, inner.offer.run) }
  /** Every way of closing: Hotovo, the header "Zavrieť", the backdrop and the back gesture. */
  const close = () => { handOver(); onClose(current) }

  // ---------- header: "Pridať jedlo · 12:15" (another day: "Pridať jedlo · 19. 12. · 12:15"), or "Pridať do: Obed"
  const title = mealId
    ? `Pridať do: ${meal ? mealDisplayName(meal, { bounds: r.mealNames.bounds }) : 'jedlo'}`
    : (
      <span className="flex flex-wrap items-center gap-x-1">
        <span>{initialLabel ? `Pridať: ${initialLabel}` : 'Pridať jedlo'} · {date !== today ? `${fmtDayMonth(date)} · ` : ''}</span>
        <input type="time" aria-label="Čas jedla" value={mealTime} onChange={(e) => changeTime(e.target.value)}
          className="min-h-12 w-auto rounded-lg border-0 bg-transparent px-1 py-0 text-lg font-semibold text-sky-700 underline decoration-dotted underline-offset-4 dark:bg-transparent dark:text-sky-300" />
      </span>
    )

  const sum = sumSnapshots(mealEntries.map((e) => e.snapshot))
  const ownPrimary = step != null || active === 'quick' || servingsFor != null
  const tabs: [AddTab, string][] = [['suggested', 'Navrhované'], ['mine', 'Moje jedlá'], ...(light ? [] : [['search', 'Hľadať'] as [AddTab, string]]), ['quick', 'Rýchly odhad']]

  let content: ReactNode
  if (step?.kind === 'amount') {
    content = (
      <AmountStep key={refKey(step.item.ref)} item={step.item} initial={step.initial} confirmLabel="Pridať" onBack={() => setStep(null)}
        onConfirm={(amount, snapshot) => addItems([{ kind: 'food', ref: step.item.ref, amount, snapshot, estimated: false }], [snapshot.name, entryAmountText(amount)].join(' ')).then((ok) => { if (ok) { setStep(null); setQuery('') } })} />
    )
  } else if (step?.kind === 'custom') {
    content = <CustomFoodForm initialName={step.name} onCancel={() => setStep(null)} onSaved={(food) => setStep({ kind: 'amount', item: fromCustom(food), initial: null })} />
  } else if (active === 'suggested') {
    content = <SuggestedTab loaded={!!recent} suggestions={suggestions} light={light} hide={hide} onPick={pickSuggestion} onGo={go} />
  } else if (active === 'mine') {
    content = <MineTab loaded={!!recent} savedMeals={savedMeals} light={light} hide={hide} servingsFor={servingsFor} servings={servings}
      onServingsFor={setServingsFor} onServings={setServings} onLog={(s, n) => void logSaved(s, n)} onGo={go} />
  } else if (active === 'search') {
    const recents = suggestions.flatMap((s) => (s.kind === 'food' ? [byRef.get(refKey(s.ref))].filter((f): f is FoodItem => !!f) : []))
    content = <SearchTab foods={foods} query={query} onQuery={setQuery} recents={recents} hide={hide} onPickFood={(f) => void pickFood(f)} onAddOwn={(name) => setStep({ kind: 'custom', name })} onGo={go} />
  } else {
    content = <QuickEstimate confirmLabel="Zapísať" onConfirm={logQuick} />
  }

  return (
    // an open amount or own-food form: the back gesture and Escape return to the list instead of closing the sheet
    <Sheet open onClose={close} onBack={step ? () => setStep(null) : undefined} title={title}>
      <div className="space-y-3">
        {mealEntries.length > 0 && step == null && (
          <div className="flex items-center gap-2 rounded-xl bg-slate-100 py-1 pl-3 pr-1 dark:bg-slate-800">
            <span className="min-w-0 flex-1 text-sm font-medium">{mealSummaryText(mealEntries.length, sum, hide)}</span>
            <Btn variant={ownPrimary ? 'secondary' : 'primary'} onClick={close}>Hotovo</Btn>
          </div>
        )}
        {step == null && (
          <div role="radiogroup" aria-label="Ako zapísať" className="flex flex-wrap gap-2">
            {tabs.map(([t, label]) => <Chip key={t} radio active={active === t} onClick={() => go(t)}>{label}</Chip>)}
          </div>
        )}
        {error && <Notice tone="danger">{error}</Notice>}
        {content}
      </div>
      {inner.offer && <div className="sticky bottom-0 mt-3"><UndoBar inline offer={inner.offer} onDone={inner.clear} /></div>}
    </Sheet>
  )
}
