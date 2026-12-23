// "Čo sa ešte zmestí" (design doc 13, section 6.7; R07): from the meals and foods the person logs often, what fits the rest of
// today; protein first, the energy never overshot by more than the limit. A tap logs the item at once as a new meal now and closes
// the sheet; the host's bar offers "Vrátiť" (as the suggestions of the add sheet). The hosts never offer it with hidden calories, in
// the mode 'weight_only' or while the calories of the day are unknown. An empty list says why and, when it can, offers one action.
import { useState } from 'react'
import { useApp } from '../../app/context'
import { addEntries, logSavedMeal, undoLog, type NewEntry } from '../../db/foodLogRepo'
import { tr } from '../../core/i18n'
import { remaining, remainingText, type DayTotals } from '../../core/nutrition/intake'
import { nowTime } from '../../core/nutrition/mealContext'
import { whatFits, type Suggestion } from '../../core/nutrition/suggest'
import type { TargetNumbers } from '../../core/nutrition/types'
import { useToday } from '../../hooks/today'
import { Btn, Muted, Notice, Sheet } from '../kit'
import { Icon } from '../icons'
import { List, Row } from './rows'
import { entryAmountText, errorText, FITS_TEXT, fitsState, listValueText, sumSnapshots, undoneText } from './texts'
import { useBusy } from './useBusy'
import { suggestionsFor, useRecentLogs } from './useSuggestions'
import type { OfferUndo } from './useUndo'

/** The remaining sentence of today as the button that opens the sheet (the day on Strava and the card on Today). */
export function RemainingButton({ text, onClick }: { text: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="-mx-4 flex min-h-12 w-[calc(100%+2rem)] items-center gap-2 px-4 py-2 text-left focus-visible:-outline-offset-2 active:bg-well-press">
      <span className="min-w-0 flex-1">
        <span className="block font-medium">{text}</span>
        <span className="block text-sm font-medium text-ink">{tr('Čo sa ešte zmestí?', 'What still fits?')}</span>
      </span>
      <Icon name="chevron-right" className="h-5 w-5 text-muted" />
    </button>
  )
}

export interface FitsSheetProps {
  open: boolean
  /** the target of today (visible) and the totals of today */
  target: TargetNumbers
  totals: DayTotals
  onClose: () => void
  /** the host's "Vrátiť" bar */
  onLogged: OfferUndo
  /** the action of an empty list: closes this sheet and opens the add sheet */
  onAddMeal: () => void
}

export function FitsSheet(p: FitsSheetProps) {
  if (!p.open) return null
  return <FitsBody {...p} />
}

function FitsBody({ target, totals, onClose, onLogged, onAddMeal }: FitsSheetProps) {
  const { settings, rules } = useApp()
  const today = useToday()
  const r = rules.nutrition
  const hide = settings.hideCalories // the hosts do not offer the sheet then; still, no kcal ever leaks from it
  const light = settings.nutritionMode === 'light'
  const recent = useRecentLogs(today, r.suggest.recentDays)
  const [hour] = useState(() => new Date().getHours()) // the time of day is fixed while the sheet is open
  const [error, setError] = useState('')
  const { busy, run } = useBusy()

  const rem = remaining(target, totals)
  // whatFits picks from all suggestions, not only the first few of the add sheet
  const candidates = recent ? suggestionsFor(recent, { hour, today, rules: { ...r.suggest, limit: Infinity }, light }) : null
  const fits = candidates ? whatFits({ candidates, remaining: rem, rules: r.fits }) : []
  const state = candidates ? fitsState(rem, fits.length, candidates.length) : null

  /** Logs the item as a new meal now (one tap, one meal) and closes; "Vrátiť" removes exactly what was logged. */
  const log = (s: Suggestion) => void run(async () => {
    const time = nowTime()
    if (s.kind === 'saved') {
      const res = await logSavedMeal(s.meal.id, today, time, 1)
      onLogged(`${tr('Zapísané:', 'Logged:')} ${s.meal.name}`, () => undoLog(res.undo), undoneText(s.meal.name))
    } else {
      const item: NewEntry = s.kind === 'food' ? { kind: 'food', ref: s.ref, amount: s.amount, snapshot: s.snapshot, estimated: false } : { kind: 'quick', snapshot: s.snapshot, estimated: true }
      const res = await addEntries({ date: today, time, items: [item] })
      onLogged(`${tr('Zapísané:', 'Logged:')} ${s.snapshot.name}`, () => undoLog({ entryIds: res.entryIds, mealIds: [res.mealId] }), undoneText(s.snapshot.name))
    }
    onClose()
  }, (e) => setError(errorText(e)))

  let content
  if (!state) content = <Muted>{tr('Načítava sa…', 'Loading…')}</Muted>
  else if (state === 'list') {
    content = (
      <div className="space-y-2">
        <Muted>{tr('Ťukni a položka sa hneď zapíše.', 'Tap an item to log it straight away.')}</Muted>
        <List label={tr('Čo sa ešte zmestí', 'What still fits')}>
          {fits.map((s) => (
            <li key={s.key}>
              {s.kind === 'saved'
                ? <Row title={s.meal.name} sub={tr('moje jedlo', 'my meal')} value={listValueText(sumSnapshots(s.meal.items.map((i) => i.snapshot)), hide)} disabled={busy} onClick={() => log(s)} />
                : <Row title={s.snapshot.name} sub={s.kind === 'food' ? entryAmountText(s.amount) : tr('rýchly odhad', 'quick estimate')} value={listValueText(s.snapshot, hide)} disabled={busy} onClick={() => log(s)} />}
            </li>
          ))}
        </List>
      </div>
    )
  } else {
    const canAdd = state === 'no_history' || state === 'none_fit'
    content = (
      <div className="space-y-3">
        <p>{FITS_TEXT[state]}</p>
        {canAdd && <Btn variant="secondary" className="w-full" onClick={onAddMeal}>{tr('Zapísať jedlo', 'Log a meal')}</Btn>}
      </div>
    )
  }

  return (
    <Sheet open area="food" onClose={onClose} title={tr('Čo sa ešte zmestí', 'What still fits')}>
      <div className="space-y-3">
        {/* what the choice is based on: the same sentence as under the bars */}
        <p className="text-sm text-muted">{remainingText(rem, hide)}</p>
        {error && <Notice tone="danger">{error}</Notice>}
        {content}
      </div>
    </Sheet>
  )
}
