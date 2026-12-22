// The three list tabs of the add sheet (design doc 13, section 6.5): "Návrhy" (one tap logs), "Moje" (one tap logs, or
// "Viac porcií") and "Hľadať" (a food, then its amount). The sheet keeps the state and the writes; the tabs only show and report taps.
// Each tab is the content of the scrolling part of the sheet (AddMealSheet), whose height is fixed.
import type { FoodItem } from '../../core/nutrition/foods'
import { refKey, searchFoods } from '../../core/nutrition/foods'
import type { Suggestion } from '../../core/nutrition/suggest'
import type { SavedMeal } from '../../core/nutrition/types'
import { fmtNum } from '../../core/text'
import { Btn, Muted, Notice, Stepper, cx } from '../kit'
import { Icon } from '../icons'
import { List, Row } from './rows'
import { entryAmountText, foodDetailText, listValueText, sumSnapshots } from './texts'
import type { useFoods } from './useFoods'

export type AddTab = 'suggested' | 'mine' | 'search' | 'quick'

/** The values of a saved meal (one serving). */
const savedValue = (s: SavedMeal, hide: boolean): string => listValueText(sumSnapshots(s.items.map((i) => i.snapshot)), hide)

/** Suggested items; empty until something is logged (the sheet then opens on "Hľadať" or "Rýchly odhad"). */
export function SuggestedTab({ loaded, suggestions, light, hide, onPick, onGo }: {
  loaded: boolean; suggestions: Suggestion[]; light: boolean; hide: boolean; onPick: (s: Suggestion) => void; onGo: (t: AddTab) => void
}) {
  if (!loaded) return <Muted>Načítava sa…</Muted>
  if (suggestions.length === 0) {
    return (
      <div className="space-y-3">
        <p>{light ? 'Tu sa objavia jedlá, ktoré zapisuješ často. Začni cez Rýchly odhad.' : 'Tu sa objavia jedlá a potraviny, ktoré zapisuješ často. Začni cez Hľadať alebo Rýchly odhad.'}</p>
        <div className="flex flex-wrap gap-2">
          {!light && <Btn variant="secondary" className="flex-1" onClick={() => onGo('search')}>Hľadať</Btn>}
          <Btn variant="secondary" className="flex-1" onClick={() => onGo('quick')}>Rýchly odhad</Btn>
        </div>
      </div>
    )
  }
  return (
    <div className="space-y-2">
      <Muted>Ťukni a položka sa hneď zapíše.</Muted>
      <List label="Návrhy">
        {suggestions.map((s) => (
          <li key={s.key}>
            {s.kind === 'saved'
              ? <Row title={s.meal.name} sub="moje jedlo" value={savedValue(s.meal, hide)} onClick={() => onPick(s)} />
              : <Row title={s.snapshot.name} sub={s.kind === 'food' ? entryAmountText(s.amount) : 'rýchly odhad'} value={listValueText(s.snapshot, hide)} onClick={() => onPick(s)} />}
          </li>
        ))}
      </List>
    </div>
  )
}

/** My meals by their last use; "Viac porcií" opens a stepper under the row. `servingsFor`: the meal whose stepper is open. */
export function MineTab({ loaded, savedMeals, light, hide, servingsFor, servings, onServingsFor, onServings, onLog, onGo }: {
  loaded: boolean; savedMeals: SavedMeal[]; light: boolean; hide: boolean; servingsFor: string | null; servings: number
  onServingsFor: (id: string | null) => void; onServings: (n: number) => void; onLog: (s: SavedMeal, n: number) => void; onGo: (t: AddTab) => void
}) {
  if (!loaded) return <Muted>Načítava sa…</Muted>
  if (savedMeals.length === 0) {
    return (
      <div className="space-y-3">
        <p>Zatiaľ žiadne. Zapíš jedlo, otvor ho a ťukni na Uložiť ako moje jedlo.</p>
        <Btn variant="secondary" className="w-full" onClick={() => onGo(light ? 'quick' : 'search')}>{light ? 'Rýchly odhad' : 'Hľadať potravinu'}</Btn>
      </div>
    )
  }
  return (
    <div className="space-y-2">
      <Muted>Ťukni a jedlo sa hneď zapíše. Počet porcií zvolíš cez Viac porcií.</Muted>
      <List label="Moje jedlá">
        {savedMeals.map((s) => (
          <li key={s.id}>
            <div className="flex items-center">
              <div className="min-w-0 flex-1"><Row title={s.name} value={savedValue(s, hide)} onClick={() => onLog(s, 1)} /></div>
              {/* a text action next to the row (underlined, as every text action), not a second bold label */}
              <Btn variant="ghost" size="sm" aria-label={`Zapísať viac porcií: ${s.name}`} aria-expanded={servingsFor === s.id}
                onClick={() => { onServingsFor(servingsFor === s.id ? null : s.id); onServings(2) }}
                className={cx('mr-1 shrink-0 whitespace-nowrap', servingsFor === s.id && 'bg-well')}>Viac porcií</Btn>
            </div>
            {servingsFor === s.id && (
              <div className="space-y-2 bg-ground px-4 py-3">
                <Stepper label="Počet porcií" value={servings} onChange={onServings} step={0.5} min={0.5} max={5} format={(v) => `${fmtNum(v)} ×`} />
                <Btn className="w-full" onClick={() => onLog(s, servings)}>Zapísať</Btn>
              </div>
            )}
          </li>
        ))}
      </List>
    </div>
  )
}

/** The food search: recent foods before typing, the results, and an own food when nothing fits. */
export function SearchTab({ foods, query, onQuery, recents, hide, onPickFood, onAddOwn, onGo }: {
  foods: ReturnType<typeof useFoods>; query: string; onQuery: (q: string) => void; recents: FoodItem[]; hide: boolean
  onPickFood: (f: FoodItem) => void; onAddOwn: (name: string) => void; onGo: (t: AddTab) => void
}) {
  const results = query.trim() ? searchFoods(foods.items, query) : []
  let list
  if (foods.error) {
    list = (
      <div className="space-y-2">
        <Notice tone="warn">{foods.error} Skontroluj pripojenie a skús to znova, alebo zapíš rýchly odhad.</Notice>
        <div className="flex flex-wrap gap-2">
          <Btn variant="secondary" className="flex-1" onClick={foods.retry}>Skúsiť znova</Btn>
          <Btn variant="secondary" className="flex-1" onClick={() => onGo('quick')}>Rýchly odhad</Btn>
        </div>
      </div>
    )
  } else if (foods.loading) list = <Muted>Načítavam potraviny…</Muted>
  else if (!query.trim()) {
    list = recents.length ? (
      <div className="space-y-1">
        <h3 className="text-sm font-medium text-muted">Nedávne</h3>
        <List label="Nedávne">{recents.map((f) => <li key={refKey(f.ref)}><Row title={f.name} sub={foodDetailText(f, hide)} onClick={() => onPickFood(f)} /></li>)}</List>
      </div>
    ) : <Muted>Hľadá sa aj bez diakritiky a podľa viacerých slov, napríklad „kurac prsia“.</Muted>
  } else if (results.length === 0) {
    list = (
      <div className="space-y-2">
        <p>Nič sa nenašlo. Skús iné slovo, alebo:</p>
        <div className="flex flex-wrap gap-2">
          <Btn variant="secondary" className="flex-1" onClick={() => onAddOwn(query.trim())}>Pridať vlastnú potravinu</Btn>
          <Btn variant="secondary" className="flex-1" onClick={() => onGo('quick')}>Rýchly odhad</Btn>
        </div>
      </div>
    )
  } else {
    list = (
      <List label="Výsledky hľadania">
        {results.map((f) => <li key={refKey(f.ref)}><Row title={f.name} sub={foodDetailText(f, hide)} onClick={() => onPickFood(f)} /></li>)}
        <li><Btn variant="ghost" className="w-full rounded-none px-4 text-left" onClick={() => onAddOwn(query.trim())}>Chýba potravina? Pridaj vlastnú</Btn></li>
      </List>
    )
  }
  return (
    <div>
      {/* the field stays at the top of the scrolling part of the sheet while the results scroll under it (it reaches up through
          the top padding of that part and from edge to edge, so no row shows beside or above it). A sticky offset is measured from
          the inner edge of that padding, so it is negative by the same 0.5rem: the field then rests where it lies in the flow
          and does not cover the first lines of the list before anything is scrolled. */}
      <div className="sticky -top-2 z-10 -mx-4 -mt-2 bg-surface px-4 pb-3 pt-2">
        <div className="relative">
          {/* autofocus: the search tab exists to type, the keyboard opens right away */}
          <input type="search" autoFocus enterKeyHint="search" className="w-full pr-12" aria-label="Hľadať potravinu" placeholder="Napríklad ryža, tvaroh, banán"
            value={query} onChange={(e) => onQuery(e.target.value)} />
          {query && <button type="button" aria-label="Vymazať hľadanie" className="absolute right-0 top-1/2 grid h-12 w-12 -translate-y-1/2 place-items-center rounded-xl text-muted active:bg-well-press" onClick={() => onQuery('')}><Icon name="close" className="h-5 w-5" /></button>}
        </div>
      </div>
      {list}
    </div>
  )
}
