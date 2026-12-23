// "Hárok jedla": one logged meal (design doc 13, sections 6.5 and 7). Its items (tap to change the amount or the estimate, delete
// with "Vrátiť"), adding more items, the time and the name, saving it as my meal, logging it again today and deleting it.
// Every change is saved at once; each write offers "Vrátiť". The sheet is mounted only while open, so it starts fresh every time.
// The summary of the meal and "Hotovo" are docked at the bottom of the sheet, in thumb reach; the "Vrátiť" bar and a failed write
// of the list sit in the same dock. Deleting the whole meal asks once and names what goes with it (its items); the first step is
// a quiet button under a hairline at the end of the list, with room between it and the dock.
import { type ReactNode, useEffect, useId, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useApp } from '../../app/context'
import { db } from '../../db/db'
import { loadFoods } from '../../data/foods'
import { deleteEntry, deleteMeal, repeatMeal, restoreEntry, restoreMeal, saveMealAs, undoLog, undoSaveMealAs, updateEntry, updateMeal } from '../../db/foodLogRepo'
import { tr } from '../../core/i18n'
import { fromCustom, isQuickName, itemFromEntry, QUICK_NAME, refKey, type FoodItem } from '../../core/nutrition/foods'
import { manualLabel, mealDisplayName, nowTime } from '../../core/nutrition/mealContext'
import type { FoodAmount, FoodEntry, FoodSnapshot } from '../../core/nutrition/types'
import { norm } from '../../core/text'
import { useToday } from '../../hooks/today'
import { Btn, DangerAction, Muted, Notice, Sheet, cx } from '../kit'
import { Icon } from '../icons'
import { AddMealSheet } from './AddMealSheet'
import { AmountStep } from './AmountStep'
import { QuickEstimate, type QuickValues } from './QuickEstimate'
import { List } from './rows'
import { deleteMealQuestion, energyProteinText, entryAmountText, errorText, fmtDayMonth, itemBarText, mealSummaryText, savedNameFor, sumSnapshots, undoneText } from './texts'
import { useBusy } from './useBusy'
import { UndoBar, useUndo, type OfferUndo } from './useUndo'

export interface MealSheetProps {
  /** the meal to show; null = closed */
  mealId: string | null
  /** open with the form "Uložiť ako moje jedlo" (the hint under the meal in the day view) */
  startSave?: boolean
  onClose: () => void
  /** a change that closed the sheet (the meal is gone): the screen shows the "Vrátiť" bar */
  onLogged: OfferUndo
}

type Edit = { kind: 'loading'; entry: FoodEntry } | { kind: 'food'; entry: FoodEntry; item: FoodItem } | { kind: 'quick'; entry: FoodEntry }

const LABEL = 'mb-1 block text-sm font-medium text-muted'
/**
 * The content of the sheet: as tall as it needs, at most what is left of the sheet under its header (the same room as in the add
 * sheet), so the sheet itself never scrolls. The view scrolls inside and the dock under it keeps its place at the lower edge.
 */
const BODY = 'flex max-h-[calc(88vh_-_7rem_-_env(safe-area-inset-bottom))] flex-col'
/** The part that scrolls, from edge to edge of the sheet as the list in it; the room at its top keeps the outline of a notice whole. */
const SCROLL = '-mx-4 -mt-1 min-h-0 overflow-y-auto overscroll-contain px-4 pt-1'
/** The dock: a part of its own under the scrolling one, so it never lies over a row or over the button that deletes the meal. */
const DOCK = '-mx-4 shrink-0 space-y-2 border-t border-line px-4 pt-2'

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
  const [deleteAsked, setDeleteAsked] = useState(false) // the question "Zmazať jedlo ...?" is shown
  const { run } = useBusy()
  const scrolled = useRef(false)
  const deleteRef = useRef<HTMLDivElement>(null)
  const inner = useUndo()
  // the question with its two buttons is taller than the button it replaces: at the end of a long list it scrolls into view
  useEffect(() => { if (deleteAsked) deleteRef.current?.scrollIntoView({ block: 'nearest' }) }, [deleteAsked])

  /** One write at a time (a double tap must not write twice); a failure is said in Slovak. Resolves to whether the write went through. */
  const guard = (fn: () => Promise<unknown>, onError: (msg: string) => void = setError) => { setError(''); return run(fn, (e) => onError(errorText(e))) }

  /** Closing keeps a pending "Vrátiť": the screen shows it for the rest of its time (a status or a notice of the bar ends with the sheet). */
  const close = () => {
    const o = inner.offer
    if (o && !o.kind) onLogged(o.text, o.run, o.undone)
    onClose()
  }

  let title = tr('Jedlo', 'Meal')
  let body: ReactNode
  let summary: string | null = null // the docked line "V tomto jedle"; only in the view of the items (not while one is edited)
  const meal = q?.meal ?? null
  if (!q) body = <Muted>{tr('Načítava sa…', 'Loading…')}</Muted>
  else if (!meal) body = <p>{tr('Toto jedlo už nie je zapísané.', 'This meal is no longer logged.')}</p>
  else {
    const { entries } = q
    const name = mealDisplayName(meal, ctx)
    const timeValue = time ?? meal.time
    const saveValue = saveName ?? savedNameFor(meal.label, entries.map((e) => e.snapshot.name))
    const clash = saveValue.trim() !== '' && savedNames.some((n) => norm(n) === norm(saveValue))

    async function openEntry(e: FoodEntry) {
      setDeleteAsked(false) // the list leaves the view, and the question with it
      if (e.kind === 'quick' || !e.ref) return setEdit({ kind: 'quick', entry: e })
      setEdit({ kind: 'loading', entry: e })
      const item = await foodOf(e, light)
      setEdit((cur) => (cur?.entry.id !== e.id ? cur : item ? { kind: 'food', entry: e, item } : { kind: 'quick', entry: e }))
    }

    const saveAmount = (e: FoodEntry, amount: FoodAmount, snapshot: FoodSnapshot) => guard(async () => {
      await updateEntry(e.id, { amount, snapshot })
      setEdit(null)
      inner.show(`${tr('Uložené:', 'Saved:')} ${itemBarText({ snapshot, amount })}`, () => updateEntry(e.id, { amount: e.amount, snapshot: e.snapshot }), undoneText(e.snapshot.name))
    })

    // with hidden calories the field is not there: the energy of the estimate stays as it was
    const saveQuick = (e: FoodEntry, v: QuickValues) => guard(async () => {
      const snapshot: FoodSnapshot = { ...e.snapshot, name: v.name || QUICK_NAME, protein: v.protein, kcal: hide ? e.snapshot.kcal : v.kcal }
      await updateEntry(e.id, { snapshot })
      setEdit(null)
      inner.show(`${tr('Uložené:', 'Saved:')} ${snapshot.name}`, () => updateEntry(e.id, { snapshot: e.snapshot }), undoneText(e.snapshot.name))
    })

    /** The last item takes the meal with it: the sheet closes and the screen offers "Vrátiť" for both. */
    const removeEntry = (e: FoodEntry) => guard(async () => {
      const d = await deleteEntry(e.id)
      const text = `${tr('Zmazané:', 'Deleted:')} ${itemBarText(e)}`
      const run = () => restoreEntry(d.entry, d.meal)
      const undone = undoneText(e.snapshot.name)
      if (!d.mealRemoved) return inner.show(text, run, undone)
      onClose()
      onLogged(text, run, undone)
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
      if (!n) return setSaveError(tr('Zadaj názov jedla.', 'Enter the name of the meal.'))
      void guard(async () => {
        const { undo } = await saveMealAs(meal.id, n)
        closeSaveForm()
        inner.show(tr('Uložené medzi moje jedlá.', 'Saved to My meals.'), () => undoSaveMealAs(undo), undoneText(tr(`moje jedlo ${n}`, `my meal ${n}`)))
      }, setSaveError)
    }

    /** "Vrátiť" removes only the copied items (an item added to the copy meanwhile stays). */
    const logToday = () => guard(async () => {
      const res = await repeatMeal(meal.id, today, nowTime())
      inner.show(`${tr('Zapísané aj dnes:', 'Also logged today:')} ${name}`, () => undoLog(res.undo), undoneText(name))
    })

    /** Asked once before (the question names the meal and its items); the screen then offers "Vrátiť" for the whole meal. */
    const removeMeal = () => guard(async () => {
      const d = await deleteMeal(meal.id)
      onClose()
      onLogged(`${tr('Zmazané:', 'Deleted:')} ${name}`, () => restoreMeal(d.meal, d.entries), undoneText(name))
    })

    let content: ReactNode
    if (edit?.kind === 'loading') content = <Muted>{tr('Načítavam potravinu…', 'Loading food…')}</Muted>
    else if (edit?.kind === 'food') {
      content = <AmountStep key={edit.entry.id} item={edit.item} initial={edit.entry.amount} confirmLabel={tr('Uložiť', 'Save')} onBack={() => setEdit(null)} onConfirm={(a, s) => saveAmount(edit.entry, a, s)} />
    } else if (edit?.kind === 'quick') {
      const s = edit.entry.snapshot
      content = (
        <div className="space-y-3">
          <div className="text-lg font-semibold leading-snug">{s.name}</div>
          <QuickEstimate key={edit.entry.id} initial={{ name: isQuickName(s.name) ? '' : s.name, protein: s.protein, kcal: s.kcal }} confirmLabel={tr('Uložiť', 'Save')}
            onBack={() => setEdit(null)} onConfirm={(v) => saveQuick(edit.entry, v)} />
        </div>
      )
    } else {
      summary = mealSummaryText(entries.length, sumSnapshots(entries.map((e) => e.snapshot)), hide)
      content = (
        <div className="space-y-4">
          <div className="space-y-2">
            <Muted>{tr('Ťukni na položku a upravíš ju.', 'Tap an item to edit it.')}</Muted>
            <List label={tr('Položky jedla', 'Items of the meal')}>
              {entries.map((e) => (
                <li key={e.id} className="flex items-stretch">
                  {/* the values wrap under the name when the name is long (narrow screen, large text) */}
                  <button type="button" onClick={() => void openEntry(e)} className="flex min-h-14 min-w-0 flex-1 flex-col justify-center py-2 pl-4 pr-2 text-left active:bg-well">
                    <span className="flex w-full flex-wrap items-baseline gap-x-3">
                      <span className="min-w-0 break-words font-medium leading-snug">{e.snapshot.name}</span>
                      <span className="ml-auto whitespace-nowrap text-sm font-medium tabular-nums">{energyProteinText(e.snapshot, hide)}</span>
                    </span>
                    <span className="block text-sm text-muted">{e.kind === 'quick' ? tr('rýchly odhad', 'quick estimate') : entryAmountText(e.amount)}</span>
                  </button>
                  <button type="button" aria-label={`${tr('Zmazať položku:', 'Delete item:')} ${e.snapshot.name}`} onClick={() => void removeEntry(e)}
                    className="grid w-12 shrink-0 place-items-center text-muted active:bg-well">
                    <Icon name="trash" />
                  </button>
                </li>
              ))}
            </List>
          </div>
          <Btn variant="secondary" className="w-full" onClick={() => setAdding(true)}><Icon name="plus" className="mr-1.5 h-5 w-5 align-[-0.2em]" />{tr('Pridať položku', 'Add item')}</Btn>

          <div className="flex flex-wrap gap-3">
            <div className="w-36 shrink-0">
              <label className={LABEL} htmlFor={`${id}-time`}>{tr('Čas', 'Time')}</label>
              <input id={`${id}-time`} type="time" className="w-full" value={timeValue} onChange={(e) => changeTime(e.target.value)} />
            </div>
            <div className="min-w-44 flex-1">
              <label className={LABEL} htmlFor={`${id}-name`}>{tr('Názov jedla', 'Meal name')}</label>
              <input id={`${id}-name`} className="w-full" value={nameText ?? name} maxLength={60} enterKeyHint="done" aria-describedby={`${id}-name-h`}
                onFocus={() => setNameText(name)} onBlur={() => setNameText(null)} onChange={(e) => changeName(e.target.value)} />
              <span id={`${id}-name-h`} className="mt-1 block text-sm text-muted">{tr('Prázdne pole vráti názov podľa času.', 'An empty field brings back the name based on the time.')}</span>
            </div>
          </div>

          {saveOpen ? (
            // opened from the hint of the day: the form scrolls into the visible part of the list (scroll-mb: with a little room under it)
            <form ref={(el) => { if (el && startSave && !scrolled.current) { scrolled.current = true; el.scrollIntoView({ block: 'nearest' }) } }}
              className="scroll-mb-4 space-y-2 rounded-xl bg-ground p-3 ring-1 ring-line" onSubmit={(e) => { e.preventDefault(); saveAs() }}>
              <label className={LABEL} htmlFor={`${id}-saved`}>{tr('Názov môjho jedla', 'Name of my meal')}</label>
              <input id={`${id}-saved`} className="w-full" value={saveValue} maxLength={60} enterKeyHint="done" autoFocus={!startSave} placeholder={tr('napríklad Raňajky: vločky s tvarohom', 'for example Breakfast: oats with quark')}
                onChange={(e) => { setSaveName(e.target.value); setSaveError('') }} />
              {saveError && <Notice tone="danger">{saveError}</Notice>}
              {/* only when it matters: the name is already taken */}
              {clash && <Muted>{tr('Jedlo s týmto názvom už máš. Uložením ho prepíšeš.', 'You already have a meal with this name. Saving will replace it.')}</Muted>}
              <div className="flex gap-2">
                <Btn variant="secondary" size="lg" onClick={closeSaveForm}>{tr('Zrušiť', 'Cancel')}</Btn>
                <Btn type="submit" size="lg" className="flex-1">{clash ? tr('Prepísať', 'Replace') : tr('Uložiť', 'Save')}</Btn>
              </div>
            </form>
          ) : <Btn variant="secondary" className="w-full" onClick={() => setSaveOpen(true)}>{tr('Uložiť ako moje jedlo', 'Save as my meal')}</Btn>}
          {meal.date !== today && <Btn variant="secondary" className="w-full" onClick={() => void logToday()}>{tr('Zapísať aj dnes', 'Log again today')}</Btn>}
          {/* the whole meal with its items would go: asked once, and the question names them (the hairline above is the action's own) */}
          <div ref={deleteRef} className="scroll-mb-4">
            <DangerAction label={tr('Zmazať jedlo', 'Delete meal')} question={deleteMealQuestion(name, entries.length)} confirm={tr('Zmazať', 'Delete')} onArmedChange={setDeleteAsked} onConfirm={() => void removeMeal()} />
          </div>
        </div>
      )
    }

    title = [name, meal.date !== today && fmtDayMonth(meal.date), meal.time].filter(Boolean).join(' · ')
    // a form shows a failed write above itself; the list shows it in the dock, which is always in view
    body = <div className="space-y-3">{edit && error && <Notice tone="danger">{error}</Notice>}{content}</div>
  }
  const docked = summary != null || !!inner.offer

  return (
    <>
      {/* an open edit of an item: the back gesture and Escape return to the items instead of closing the sheet */}
      <Sheet open area="food" onClose={close} onBack={edit ? () => setEdit(null) : undefined} title={title}>
        <div className={BODY}>
          {/* above a dock the view ends with the usual 1rem, so the button that deletes the meal is not right at "Hotovo" */}
          <div className={cx(SCROLL, docked ? 'pb-4' : 'pb-1')}>{body}</div>
          {docked && (
            <div className={DOCK}>
              {summary != null && error && <Notice tone="danger">{error}</Notice>}
              <UndoBar inline offer={inner.offer} onDone={inner.clear} />
              {summary != null && (
                <div className="flex items-center gap-2">
                  <span className="min-w-0 flex-1 break-words text-sm font-medium">{summary}</span>
                  {/* the one filled button of the sheet, unless the form "Uložiť ako moje jedlo" or the question before a delete shows its own */}
                  <Btn variant={saveOpen || deleteAsked ? 'secondary' : 'primary'} className="shrink-0" onClick={close}>{tr('Hotovo', 'Done')}</Btn>
                </div>
              )}
            </div>
          )}
        </div>
      </Sheet>
      {/* adding opens over the meal and returns to it; its "Vrátiť" bars stay in this sheet */}
      {meal && <AddMealSheet open={adding} date={meal.date} mealId={meal.id} onClose={() => setAdding(false)} onLogged={inner.show} />}
    </>
  )
}
