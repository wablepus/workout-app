// Quick estimate: protein (required), calories (optional, never with hidden calories) and an optional name (design doc 13, section 6.5).
// A rule of thumb for protein helps to estimate (approximate, said so). A typed number out of range is said under its field and
// blocks the confirm (never silently replaced by the last valid value). The confirm button sits right under the fields, so the
// keyboard does not hide it; while it is disabled, a line under it says what is missing.
import { useId, useState } from 'react'
import { useApp } from '../../app/context'
import { tr } from '../../core/i18n'
import { fmtInt } from '../../core/text'
import { Btn, Muted, NumInput } from '../kit'
import { useBusy } from './useBusy'

const MAX_PROTEIN = 500
const MAX_KCAL = 10000

export interface QuickValues { name: string; protein: number; kcal: number | null }

const KCAL_LABEL = tr('Kalórie (kcal, voliteľné)', 'Calories (kcal, optional)')

const RangeNote = ({ id, text }: { id: string; text: string }) => <span id={id} role="alert" className="mt-1 block text-sm font-medium text-warn-ink">{text}</span>

/** `onBack`: a "Späť" button next to the confirm button (editing an estimate in the meal sheet). */
export function QuickEstimate({ initial, confirmLabel, onConfirm, onBack }: { initial?: QuickValues; confirmLabel: string; onConfirm: (v: QuickValues) => void | Promise<unknown>; onBack?: () => void }) {
  const { settings } = useApp()
  const hide = settings.hideCalories
  const id = useId()
  const [protein, setProtein] = useState<number | null>(initial?.protein ?? null)
  const [kcal, setKcal] = useState<number | null>(initial?.kcal ?? null)
  const [name, setName] = useState(initial?.name ?? '')
  const [proteinOut, setProteinOut] = useState(false)
  const [kcalOut, setKcalOut] = useState(false)
  const { busy, run } = useBusy()
  const outOfRange = proteinOut || (!hide && kcalOut)
  const blocked = protein == null || outOfRange || busy
  // why the confirm button is disabled (a typed number out of range is named under its own field)
  const missing = outOfRange ? tr('Oprav číslo mimo rozsahu.', 'Correct the number that is out of range.') : protein == null ? tr('Doplň bielkoviny v gramoch.', 'Enter the protein in grams.') : null

  const confirm = () => run(async () => {
    if (protein == null || outOfRange) return
    await onConfirm({ name: name.trim(), protein, kcal: hide ? null : kcal })
  })
  const submit = <Btn type="submit" size="lg" className={onBack ? 'flex-1' : 'w-full'} disabled={blocked} aria-describedby={missing ? `${id}-missing` : undefined}>{confirmLabel}</Btn>

  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void confirm() }}>
      <div className="flex flex-wrap gap-3">
        <label className="min-w-32 flex-1">
          <span className="mb-1 block text-sm font-medium text-muted">{tr('Bielkoviny (g)', 'Protein (g)')}</span>
          <NumInput className="w-full" value={protein} onChange={setProtein} min={0} max={MAX_PROTEIN} step={0.1} placeholder={tr('napríklad 30', 'for example 30')} ariaLabel={tr('Bielkoviny (g)', 'Protein (g)')}
            onOutOfRange={setProteinOut} describedBy={proteinOut ? `${id}-p` : undefined} />
          {proteinOut && <RangeNote id={`${id}-p`} text={tr(`Zadaj 0 až ${fmtInt(MAX_PROTEIN)} g.`, `Enter 0 to ${fmtInt(MAX_PROTEIN)} g.`)} />}
        </label>
        {!hide && (
          <label className="min-w-32 flex-1">
            <span className="mb-1 block text-sm font-medium text-muted">{KCAL_LABEL}</span>
            <NumInput className="w-full" value={kcal} onChange={setKcal} min={0} max={MAX_KCAL} placeholder={tr('napríklad 700', 'for example 700')} ariaLabel={KCAL_LABEL}
              onOutOfRange={setKcalOut} describedBy={kcalOut ? `${id}-k` : undefined} />
            {kcalOut && <RangeNote id={`${id}-k`} text={tr(`Zadaj 0 až ${fmtInt(MAX_KCAL)} kcal.`, `Enter 0 to ${fmtInt(MAX_KCAL)} kcal.`)} />}
          </label>
        )}
      </div>
      <Muted>{tr('Pomôcka: kus mäsa alebo ryby veľkosti dlane má asi 25 až 30 g bielkovín.', 'Rule of thumb: a piece of meat or fish the size of your palm has about 25 to 30 g of protein.')}</Muted>
      <label className="block" htmlFor={`${id}-name`}>
        <span className="mb-1 block text-sm font-medium text-muted">{tr('Názov (voliteľné)', 'Name (optional)')}</span>
        <input id={`${id}-name`} className="w-full" value={name} maxLength={60} enterKeyHint="done" placeholder={tr('napríklad Obed v jedálni', 'for example Canteen lunch')} onChange={(e) => setName(e.target.value)} />
      </label>
      <Muted>{hide
        ? tr('Stačí hrubý odhad.', 'A rough estimate is enough.')
        : tr('Stačí hrubý odhad. Bez kalórií sa zvyšok kalórií dňa nedá spočítať.', "A rough estimate is enough. Without calories the day's remaining calories cannot be worked out.")}</Muted>
      {onBack ? (
        <div className="flex gap-2">
          <Btn variant="secondary" size="lg" onClick={onBack}>{tr('Späť', 'Back')}</Btn>
          {submit}
        </div>
      ) : submit}
      {/* under the button, so the button itself never moves */}
      {missing && <p id={`${id}-missing`} className="text-sm text-muted">{missing}</p>}
    </form>
  )
}
