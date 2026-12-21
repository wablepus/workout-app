// "Hárok jedla": one logged meal (design doc 13, sections 6.5 and 7). Its items (tap to change the amount or the estimate, delete
// with "Späť"), adding more items, the time and the name, saving it as my meal, logging it again today and deleting it.
// Every change is saved at once; each write offers "Späť". The sheet is mounted only while open, so it starts fresh every time.
import { type ReactNode, useId, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useApp } from '../../app/context'
import { db } from '../../db/db'
import { loadFoods } from '../../data/foods'
import { deleteEntry, deleteMeal, repeatMeal, restoreEntry, restoreMeal, saveMealAs, undoLog, undoSaveMealAs, updateEntry, updateMeal } from '../../db/foodLogRepo'
import { fromCustom, itemFromEntry, QUICK_NAME, refKey, type FoodItem } from '../../core/nutrition/foods'
import { manualLabel, mealDisplayName, nowTime } from '../../core/nutrition/mealContext'
import type { FoodAmount, FoodEntry, FoodSnapshot } from '../../core/nutrition/types'
import { norm } from '../../core/text'
import { useToday } from '../../hooks/today'
import { Btn, DangerAction, Muted, Notice, Sheet } from '../kit'
import { AddMealSheet } from './AddMealSheet'
import { AmountStep } from './AmountStep'
import { QuickEstimate, type QuickValues } from './QuickEstimate'
import { List } from './rows'
import { energyProteinText, entryAmountText, errorText, fmtDayMonth, mealSummaryText, savedNameFor, sumSnapshots } from './texts'
import { useBusy } from './useBusy'
import { UndoBar, useUndo, type OfferUndo } from './useUndo'

export interface MealSheetProps {
  /** the meal to show; null = closed */
  mealId: string | null
  /** open with the form "Uložiť ako moje jedlo" (the hint under the meal in the day view) */
  startSave?: boolean
  onClose: () => void
  /** a change that closed the sheet (the meal is gone): the screen shows the "Späť" bar */
  onLogged: OfferUndo
}

type Edit = { kind: 'loading'; entry: FoodEntry } | { kind: 'food'; entry: FoodEntry; item: FoodItem } | { kind: 'quick'; entry: FoodEntry }

const TRASH = 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3'
const LABEL = 'mb-1 block text-sm font-medium text-slate-600 dark:text-slate-300'

/** "Tvaroh 250 g" (an estimate without its amount). */
const entryLabel = (e: { snapshot: FoodSnapshot; amount?: FoodAmount }): string => [e.snapshot.name, entryAmountText(e.amount)].filter(Boolean).join(' ')

/**
 * The food of an entry for a new amount: an own food from the database, a built-in one from the food data, else rebuilt from the entry.
 * The lighter mode works without the food database: the entry's own values come first (an own food is read only when they are not enough).
 */
async function foodOf(e: FoodEntry, light: boolean): Promise<FoodItem | null> {
  const ref = e.ref
  if (!ref) return null
  if (light) {
    const fromEntry = itemFromEntry(e)
    if (fromEntry || ref.source !== 'custom') return fromEntry
  }
  try {
    if (ref.source === 'custom') {
      const c = await db.customFoods.get(ref.id)
      if (c) return fromCustom(c)
    } else {
      const key = refKey(ref)
      const f = (await loadFoods()).find((x) => refKey(x.ref) === key)
      if (f) return f
    }
  } catch {
    return itemFromEntry(e) // offline: the values of the entry are enough to change its amount
  }
  return itemFromEntry(e)
}

export function MealSheet(p: MealSheetProps) {
  if (!p.mealId) return null
  return <MealBody key={p.mealId} {...p} mealId={p.mealId} />
}


function MealBody({ mealId, startSave, onClose, onLogged }: MealSheetProps & { mealId: string }) {
  const { settings, rules } = useApp()
  const today = useToday()
  const id = useId()
  const hide = settings.hideCalories
  const light = settings.nutritionMode === 'light'
  const ctx = { bounds: rules.nutrition.mealNames.bounds }
  const q = useLiveQuery(async () => {
    const [meal, entries] = await Promise.all([db.meals.get(mealId), db.foodEntries.where('mealId').equals(mealId).toArray()])
    return { meal: meal ?? null, entries: entries.sort((a, b) => a.createdAt.localeCompare(b.createdAt)) }
  }, [mealId])
  const [edit, setEdit] = useState<Edit | null>(null)
  const [saveOpen, setSaveOpen] = useState(!!startSave)
  const [saveName, setSaveName] = useState<string | null>(null) // null: the prefilled name
  const [saveError, setSaveError] = useState('')
  const savedNames = useLiveQuery(async () => (saveOpen ? (await db.savedMeals.toArray()).map((s) => s.name) : []), [saveOpen], [])
  const [nameText, setNameText] = useState<string | null>(null) // the text while the name field is edited
  const [time, setTime] = useState<string | null>(null) // the time while it is edited
  const [adding, setAdding] = useState(false)
  const [error, setError] = useState('')
  const { run } = useBusy()
  const scrolled = useRef(false)
  const inner = useUndo()

  /** One write at a time (a double tap must not write twice); a failure is said in Slovak. Resolves to whether the write went through. */
  const guard = (fn: () => Promise<unknown>, onError: (msg: string) => void = setError) => { setError(''); return run(fn, (e) => onError(errorText(e))) }

  /** Closing keeps a pending "Späť": the screen shows it for the rest of its time. */
  const close = () => {
    if (inner.offer) onLogged(inner.offer.text, inner.offer.run)
    onClose()
  }

  let title = 'Jedlo'
  let body: ReactNode
  const meal = q?.meal ?? null
  if (!q) body = <Muted>Načítavam…</Muted>
  else if (!meal) body = <p>Toto jedlo už nie je zapísané.</p>
  else {
    const { entries } = q
    const name = mealDisplayName(meal, ctx)
    const timeValue = time ?? meal.time
    const saveValue = saveName ?? savedNameFor(meal.label, entries.map((e) => e.snapshot.name))
    const clash = saveValue.trim() !== '' && savedNames.some((n) => norm(n) === norm(saveValue))

    async function openEntry(e: FoodEntry) {
      if (e.kind === 'quick' || !e.ref) return setEdit({ kind: 'quick', entry: e })
      setEdit({ kind: 'loading', entry: e })
      const item = await foodOf(e, light)
      setEdit((cur) => (cur?.entry.id !== e.id ? cur : item ? { kind: 'food', entry: e, item } : { kind: 'quick', entry: e }))
    }

    const saveAmount = (e: FoodEntry, amount: FoodAmount, snapshot: FoodSnapshot) => guard(async () => {
      await updateEntry(e.id, { amount, snapshot })
      setEdit(null)
      inner.show(`Uložené: ${entryLabel({ snapshot, amount })}`, () => updateEntry(e.id, { amount: e.amount, snapshot: e.snapshot }))
    })

    // with hidden calories the field is not there: the energy of the estimate stays as it was
    const saveQuick = (e: FoodEntry, v: QuickValues) => guard(async () => {
      const snapshot: FoodSnapshot = { ...e.snapshot, name: v.name || QUICK_NAME, protein: v.protein, kcal: hide ? e.snapshot.kcal : v.kcal }
      await updateEntry(e.id, { snapshot })
      setEdit(null)
      inner.show(`Uložené: ${snapshot.name}`, () => updateEntry(e.id, { snapshot: e.snapshot }))
    })

    /** The last item takes the meal with it: the sheet closes and the screen offers "Späť" for both. */
    const removeEntry = (e: FoodEntry) => guard(async () => {
      const d = await deleteEntry(e.id)
      const text = `Zmazané: ${entryLabel(e)}`
      const run = () => restoreEntry(d.entry, d.meal)
      if (!d.mealRemoved) return inner.show(text, run)
      onClose()
      onLogged(text, run)
    })

    // the time and the name are saved with every change (not through `guard`: a quick second change must not be dropped)
    const failed = (e: unknown) => setError(errorText(e))
    const changeTime = (v: string) => {
      setTime(v)
      if (/^\d\d:\d\d$/.test(v) && v !== meal.time) void updateMeal(meal.id, { time: v }).catch(failed)
    }

    /** An empty field (or the name from the time) goes back to the name from the time (`manualLabel`). */
    const changeName = (v: string) => {
      setNameText(v)
      const label = manualLabel(v, meal.time, ctx)
      if (label !== (meal.label ?? null)) void updateMeal(meal.id, { label }).catch(failed)
    }

    const closeSaveForm = () => { setSaveOpen(false); setSaveName(null); setSaveError('') }
    const saveAs = () => {
      const n = saveValue.trim()
      if (!n) return setSaveError('Zadaj názov jedla.')
      void guard(async () => {
        const { undo } = await saveMealAs(meal.id, n)
        closeSaveForm()
        inner.show('Uložené medzi moje jedlá.', () => undoSaveMealAs(undo))
      }, setSaveError)
    }

    /** "Späť" removes only the copied items (an item added to the copy meanwhile stays). */
    const logToday = () => guard(async () => {
      const res = await repeatMeal(meal.id, today, nowTime())
      inner.show(`Zapísané aj dnes: ${name}`, () => undoLog(res.undo))
    })

    const removeMeal = () => guard(async () => {
      const d = await deleteMeal(meal.id)
      onClose()
      onLogged(`Zmazané: ${name}`, () => restoreMeal(d.meal, d.entries))
    })

    let content: ReactNode
    if (edit?.kind === 'loading') content = <Muted>Načítavam potravinu…</Muted>
    else if (edit?.kind === 'food') {
      content = <AmountStep key={edit.entry.id} item={edit.item} initial={edit.entry.amount} confirmLabel="Uložiť" onBack={() => setEdit(null)} onConfirm={(a, s) => saveAmount(edit.entry, a, s)} />
    } else if (edit?.kind === 'quick') {
      const s = edit.entry.snapshot
      content = (
        <div className="space-y-3">
          <div className="text-lg font-semibold leading-snug">{s.name}</div>
          <QuickEstimate key={edit.entry.id} initial={{ name: s.name === QUICK_NAME ? '' : s.name, protein: s.protein, kcal: s.kcal }} confirmLabel="Uložiť"
            onBack={() => setEdit(null)} onConfirm={(v) => saveQuick(edit.entry, v)} />
        </div>
      )
    } else {
      content = (
        <div className="space-y-4">
          {entries.length > 0 && (
            <div className="flex items-center gap-2 rounded-xl bg-slate-100 py-1 pl-3 pr-1 dark:bg-slate-800">
              <span className="min-w-0 flex-1 text-sm font-medium">{mealSummaryText(entries.length, sumSnapshots(entries.map((e) => e.snapshot)), hide)}</span>
              <Btn variant={saveOpen ? 'secondary' : 'primary'} onClick={close}>Hotovo</Btn>
            </div>
          )}
          <div className="space-y-2">
            <Muted>Ťukni na položku a upravíš ju.</Muted>
            <List label="Položky jedla">
              {entries.map((e) => (
                <li key={e.id} className="flex items-stretch">
                  {/* the values wrap under the name when the name is long (narrow screen, large text), as in the day view */}
                  <button type="button" onClick={() => void openEntry(e)} className="flex min-h-14 min-w-0 flex-1 flex-col justify-center py-2 pl-4 pr-2 text-left active:bg-slate-100 dark:active:bg-slate-800">
                    <span className="flex w-full flex-wrap items-baseline gap-x-3">
                      <span className="min-w-0 break-words font-medium leading-snug">{e.snapshot.name}</span>
                      <span className="ml-auto whitespace-nowrap text-sm font-medium tabular-nums">{energyProteinText(e.snapshot, hide)}</span>
                    </span>
                    <span className="block text-sm text-slate-500 dark:text-slate-400">{e.kind === 'quick' ? 'rýchly odhad' : entryAmountText(e.amount)}</span>
                  </button>
                  <button type="button" aria-label={`Zmazať položku: ${e.snapshot.name}`} onClick={() => void removeEntry(e)}
                    className="grid w-12 shrink-0 place-items-center text-slate-500 active:bg-slate-100 dark:text-slate-400 dark:active:bg-slate-800">
                    <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={TRASH} /></svg>
                  </button>
                </li>
              ))}
            </List>
          </div>
          <Btn variant="secondary" className="w-full" onClick={() => setAdding(true)}>+ Pridať položku</Btn>

          <div className="flex flex-wrap gap-3">
            <div className="w-36 shrink-0">
              <label className={LABEL} htmlFor={`${id}-time`}>Čas</label>
              <input id={`${id}-time`} type="time" className="w-full" value={timeValue} onChange={(e) => changeTime(e.target.value)} />
            </div>
            <div className="min-w-44 flex-1">
              <label className={LABEL} htmlFor={`${id}-name`}>Názov jedla</label>
              <input id={`${id}-name`} className="w-full" value={nameText ?? name} maxLength={60} enterKeyHint="done" aria-describedby={`${id}-name-h`}
                onFocus={() => setNameText(name)} onBlur={() => setNameText(null)} onChange={(e) => changeName(e.target.value)} />
              <span id={`${id}-name-h`} className="mt-1 block text-xs text-slate-500 dark:text-slate-400">Prázdne pole vráti názov podľa času.</span>
            </div>
          </div>

          {saveOpen ? (
            <form ref={(el) => { if (el && startSave && !scrolled.current) { scrolled.current = true; el.scrollIntoView({ block: 'nearest' }) } }}
              className="space-y-2 rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200 dark:bg-slate-950 dark:ring-slate-800" onSubmit={(e) => { e.preventDefault(); saveAs() }}>
              <label className={LABEL} htmlFor={`${id}-saved`}>Názov môjho jedla</label>
              <input id={`${id}-saved`} className="w-full" value={saveValue} maxLength={60} enterKeyHint="done" autoFocus={!startSave} placeholder="napríklad Raňajky: vločky s tvarohom"
                onChange={(e) => { setSaveName(e.target.value); setSaveError('') }} />
              {saveError && <Notice tone="danger">{saveError}</Notice>}
              {/* only when it matters: the name is already taken */}
              {clash && <Muted>Jedlo s týmto názvom už máš. Uložením ho prepíšeš.</Muted>}
              <div className="flex gap-2">
                <Btn variant="secondary" size="lg" onClick={closeSaveForm}>Zrušiť</Btn>
                <Btn type="submit" size="lg" className="flex-1">{clash ? 'Prepísať' : 'Uložiť'}</Btn>
              </div>
            </form>
          ) : <Btn variant="secondary" className="w-full" onClick={() => setSaveOpen(true)}>Uložiť ako moje jedlo</Btn>}
          {meal.date !== today && <Btn variant="secondary" className="w-full" onClick={() => void logToday()}>Zapísať aj dnes</Btn>}
          <DangerAction direct label="Zmazať jedlo" question="Zmazať jedlo?" confirm="Zmazať" onConfirm={() => void removeMeal()} />
        </div>
      )
    }

    title = [name, meal.date !== today && fmtDayMonth(meal.date), meal.time].filter(Boolean).join(' · ')
    body = <div className="space-y-3">{error && <Notice tone="danger">{error}</Notice>}{content}</div>
  }

  return (
    <>
      {/* an open edit of an item: the back gesture and Escape return to the items instead of closing the sheet */}
      <Sheet open onClose={close} onBack={edit ? () => setEdit(null) : undefined} title={title}>
        {body}
        {inner.offer && <div className="sticky bottom-0 mt-3"><UndoBar inline offer={inner.offer} onDone={inner.clear} /></div>}
      </Sheet>
      {/* adding opens over the meal and returns to it; its "Späť" bars stay in this sheet */}
      {meal && <AddMealSheet open={adding} date={meal.date} mealId={meal.id} onClose={() => setAdding(false)} onLogged={inner.show} />}
    </>
  )
}
