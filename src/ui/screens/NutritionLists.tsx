// Viac > Strava a cieľ > Moje jedlá and Vlastné potraviny (design doc 13, sections 6.5 and 7): the lists with a sheet per item to look
// at it, rename or edit it and delete it. Every change offers "Vrátiť"; an empty list says how it fills and offers one action.
import { useId, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useApp } from '../../app/context'
import { back, nav } from '../../app/router'
import { db } from '../../db/db'
import { deleteCustomFood, deleteSavedMeal, renameSavedMeal, restoreCustomFood, restoreSavedMeal } from '../../db/foodLogRepo'
import { fromCustom } from '../../core/nutrition/foods'
import type { CustomFood, SavedMeal } from '../../core/nutrition/types'
import { Btn, Card, DangerAction, Muted, Notice, Page, Redirect, Sheet } from '../kit'
import { CustomFoodForm } from '../nutrition/CustomFoodForm'
import { ItemRow } from '../nutrition/rows'
import { energyProteinText, entryAmountText, errorText, mealSummaryText, per100Short, savedMealLine, sumSnapshots, undoneText } from '../nutrition/texts'
import { useBusy } from '../nutrition/useBusy'
import { ErrorNotice, UndoBar, useUndo, type OfferUndo } from '../nutrition/useUndo'

const PAGES: Record<string, string> = { 'moje-jedla': 'Moje jedlá', potraviny: 'Vlastné potraviny' }
const byName = <T,>(name: (x: T) => string) => (a: T, b: T): number => name(a).localeCompare(name(b), 'sk')

/** A sub page of the nutrition settings; an unknown one goes back to the section. */
export function NutritionListPage({ sub }: { sub: string }) {
  const title = PAGES[sub]
  if (!title) return <Redirect to="/settings/strava" />
  return (
    <Page title={title} onBack={() => back('/settings/strava')}>
      {sub === 'moje-jedla' ? <SavedMealsList /> : <CustomFoodsList />}
    </Page>
  )
}


// ---------- my meals

function SavedMealsList() {
  const { settings } = useApp()
  const list = useLiveQuery(() => db.savedMeals.toArray(), [], undefined)
  const [openId, setOpenId] = useState<string | null>(null)
  const undo = useUndo()
  if (!list) return <Muted>Načítava sa…</Muted>
  const meals = [...list].sort(byName((s) => s.name))
  const open = meals.find((s) => s.id === openId) ?? null
  return (
    <>
      {/* an undo that failed stays as a notice above the list (the bar floats over the page and leaves by itself) */}
      {undo.error && <ErrorNotice text={undo.error} onClose={undo.clear} />}
      {meals.length === 0 ? (
        <Card className="space-y-3">
          <p>Zatiaľ žiadne. Zapíš jedlo, otvor ho a ťukni na Uložiť ako moje jedlo.</p>
          <Btn size="lg" className="w-full" onClick={() => nav('/strava')}>Prejsť na Stravu</Btn>
        </Card>
      ) : (
        <>
          <Muted>Moje jedlo zapíšeš jedným ťuknutím cez + Jedlo. Tu ho premenuješ alebo zmažeš.</Muted>
          <Card className="overflow-hidden p-0">
            <ul aria-label="Moje jedlá" className="divide-y divide-line">
              {meals.map((s) => <li key={s.id}><ItemRow title={s.name} sub={savedMealLine(s, settings.hideCalories)} onClick={() => setOpenId(s.id)} /></li>)}
            </ul>
          </Card>
        </>
      )}
      {open && <SavedMealSheet key={open.id} meal={open} onClose={() => setOpenId(null)} onDone={undo.show} />}
      <UndoBar errorInPage offer={undo.offer} onDone={undo.clear} />
    </>
  )
}

/** The items of my meal (one serving), renaming and deleting. */
function SavedMealSheet({ meal, onClose, onDone }: { meal: SavedMeal; onClose: () => void; onDone: OfferUndo }) {
  const { settings } = useApp()
  const id = useId()
  const hide = settings.hideCalories
  const [name, setName] = useState(meal.name)
  const [error, setError] = useState('')
  const { run } = useBusy()
  const clean = name.trim()
  const failed = (e: unknown) => setError(errorText(e))

  const rename = () => {
    if (!clean) return setError('Zadaj názov jedla.')
    if (clean === meal.name) return
    void run(async () => {
      await renameSavedMeal(meal.id, clean)
      onClose()
      onDone(`Premenované: ${clean}`, () => renameSavedMeal(meal.id, meal.name), undoneText(meal.name))
    }, failed)
  }
  const remove = () => void run(async () => {
    await deleteSavedMeal(meal.id)
    onClose()
    onDone(`Zmazané: ${meal.name}`, () => restoreSavedMeal(meal), undoneText(meal.name))
  }, failed)

  return (
    <Sheet open onClose={onClose} title={meal.name}>
      <div className="space-y-4">
        <div className="space-y-2">
          <p className="text-sm font-medium">{mealSummaryText(meal.items.length, sumSnapshots(meal.items.map((i) => i.snapshot)), hide)}</p>
          <ul aria-label="Položky" className="-mx-4 divide-y divide-line border-y border-line">
            {meal.items.map((it, k) => (
              <li key={k} className="flex min-h-12 items-center gap-3 px-4 py-2">
                <span className="min-w-0 flex-1">
                  <span className="block break-words font-medium leading-snug">{it.snapshot.name}</span>
                  <span className="block text-sm text-muted">{it.ref ? entryAmountText(it.amount) : 'rýchly odhad'}</span>
                </span>
                <span className="shrink-0 whitespace-nowrap text-right text-sm font-medium tabular-nums">{energyProteinText(it.snapshot, hide)}</span>
              </li>
            ))}
          </ul>
          <Muted>Položky zmeníš tak, že jedlo zapíšeš, upravíš ho a uložíš pod rovnakým názvom.</Muted>
        </div>
        <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); rename() }}>
          <label className="mb-1 block text-sm font-medium text-muted" htmlFor={`${id}-name`}>Názov</label>
          <input id={`${id}-name`} className="w-full" value={name} maxLength={60} enterKeyHint="done" onChange={(e) => { setName(e.target.value); setError('') }} />
          {error && <Notice tone="danger">{error}</Notice>}
          <Btn type="submit" size="lg" className="w-full" disabled={!clean || clean === meal.name}>Uložiť názov</Btn>
        </form>
        <DangerAction label="Zmazať" question={`Zmazať moje jedlo ${meal.name}? Už zapísané jedlá ostanú.`} confirm="Zmazať" onConfirm={remove} />
      </div>
    </Sheet>
  )
}

// ---------- own foods

function CustomFoodsList() {
  const { settings } = useApp()
  const list = useLiveQuery(() => db.customFoods.toArray(), [], undefined)
  // the food in the sheet: an id, 'new', or null when closed
  const [open, setOpen] = useState<string | null>(null)
  const undo = useUndo()
  if (!list) return <Muted>Načítava sa…</Muted>
  const foods = [...list].sort(byName((f) => f.nameSk))
  const food = foods.find((f) => f.id === open) ?? null
  const add = <Btn size="lg" className="w-full" onClick={() => setOpen('new')}>Pridať potravinu</Btn>
  return (
    <>
      {undo.error && <ErrorNotice text={undo.error} onClose={undo.clear} />}
      {foods.length === 0 ? (
        <Card className="space-y-3">
          <p>Zatiaľ žiadne. Vlastnú potravinu pridáš aj priamo pri hľadaní.</p>
          {add}
        </Card>
      ) : (
        <>
          {add}
          <Card className="overflow-hidden p-0">
            <ul aria-label="Vlastné potraviny" className="divide-y divide-line">
              {foods.map((f) => <li key={f.id}><ItemRow title={f.nameSk} sub={per100Short(fromCustom(f), settings.hideCalories)} onClick={() => setOpen(f.id)} /></li>)}
            </ul>
          </Card>
        </>
      )}
      {(open === 'new' || food) && <CustomFoodSheet key={open ?? ''} food={food} onClose={() => setOpen(null)} onDone={undo.show} />}
      <UndoBar errorInPage offer={undo.offer} onDone={undo.clear} />
    </>
  )
}

/** A new own food (`food` null) or an existing one with its delete. */
function CustomFoodSheet({ food, onClose, onDone }: { food: CustomFood | null; onClose: () => void; onDone: OfferUndo }) {
  const [error, setError] = useState('')
  const { run } = useBusy()
  const remove = () => run(async () => {
    if (!food) return
    await deleteCustomFood(food.id)
    onClose()
    onDone(`Zmazané: ${food.nameSk}`, () => restoreCustomFood(food), undoneText(food.nameSk))
  }, (e) => setError(errorText(e)))
  return (
    <Sheet open onClose={onClose} title={food ? food.nameSk : 'Nová potravina'}>
      <CustomFoodForm initial={food ?? undefined} onCancel={onClose}
        onSaved={(saved) => { onClose(); onDone(`Uložené: ${saved.nameSk}`, () => (food ? restoreCustomFood(food) : deleteCustomFood(saved.id)), undoneText((food ?? saved).nameSk)) }} />
      {food && (
        <>
          {error && <div className="mt-3"><Notice tone="danger">{error}</Notice></div>}
          <DangerAction label="Zmazať potravinu" question={`Zmazať potravinu ${food.nameSk}?`} confirm="Zmazať" onConfirm={() => void remove()} />
          <Muted className="mt-2">Už zapísané jedlá sa nezmenia.</Muted>
        </>
      )}
    </Sheet>
  )
}
