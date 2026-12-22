// Quick estimate: protein (required), calories (optional, never with hidden calories) and an optional name (design doc 13, section 6.5).
// A rule of thumb for protein helps to estimate (approximate, said so). A typed number out of range is said under its field and
// blocks the confirm (never silently replaced by the last valid value). The confirm button sits right under the fields, so the
// keyboard does not hide it; while it is disabled, a line under it says what is missing.
import { useId, useState } from 'react'
import { useApp } from '../../app/context'
import { fmtInt } from '../../core/text'
import { Btn, Muted, NumInput } from '../kit'
import { useBusy } from './useBusy'

const MAX_PROTEIN = 500
const MAX_KCAL = 10000

export interface QuickValues { name: string; protein: number; kcal: number | null }

const KCAL_LABEL = 'Kalórie (kcal, voliteľné)'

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
  const missing = outOfRange ? 'Oprav číslo mimo rozsahu.' : protein == null ? 'Doplň bielkoviny v gramoch.' : null

  const confirm = () => run(async () => {
    if (protein == null || outOfRange) return
    await onConfirm({ name: name.trim(), protein, kcal: hide ? null : kcal })
  })
  const submit = <Btn type="submit" size="lg" className={onBack ? 'flex-1' : 'w-full'} disabled={blocked} aria-describedby={missing ? `${id}-missing` : undefined}>{confirmLabel}</Btn>

  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void confirm() }}>
      <div className="flex flex-wrap gap-3">
        <label className="min-w-32 flex-1">
          <span className="mb-1 block text-sm font-medium text-muted">Bielkoviny (g)</span>
          <NumInput className="w-full" value={protein} onChange={setProtein} min={0} max={MAX_PROTEIN} step={0.1} placeholder="napríklad 30" ariaLabel="Bielkoviny (g)"
            onOutOfRange={setProteinOut} describedBy={proteinOut ? `${id}-p` : undefined} />
          {proteinOut && <RangeNote id={`${id}-p`} text={`Zadaj 0 až ${fmtInt(MAX_PROTEIN)} g.`} />}
        </label>
        {!hide && (
          <label className="min-w-32 flex-1">
            <span className="mb-1 block text-sm font-medium text-muted">{KCAL_LABEL}</span>
            <NumInput className="w-full" value={kcal} onChange={setKcal} min={0} max={MAX_KCAL} placeholder="napríklad 700" ariaLabel={KCAL_LABEL}
              onOutOfRange={setKcalOut} describedBy={kcalOut ? `${id}-k` : undefined} />
            {kcalOut && <RangeNote id={`${id}-k`} text={`Zadaj 0 až ${fmtInt(MAX_KCAL)} kcal.`} />}
          </label>
        )}
      </div>
      <Muted>Pomôcka: kus mäsa alebo ryby veľkosti dlane má asi 25 až 30 g bielkovín.</Muted>
      <label className="block" htmlFor={`${id}-name`}>
        <span className="mb-1 block text-sm font-medium text-muted">Názov (voliteľné)</span>
        <input id={`${id}-name`} className="w-full" value={name} maxLength={60} enterKeyHint="done" placeholder="napríklad Obed v jedálni" onChange={(e) => setName(e.target.value)} />
      </label>
      <Muted>{hide ? 'Stačí hrubý odhad.' : 'Stačí hrubý odhad. Bez kalórií sa zvyšok kalórií dňa nedá spočítať.'}</Muted>
      {onBack ? (
        <div className="flex gap-2">
          <Btn variant="secondary" size="lg" onClick={onBack}>Späť</Btn>
          {submit}
        </div>
      ) : submit}
      {/* under the button, so the button itself never moves */}
      {missing && <p id={`${id}-missing`} className="text-sm text-muted">{missing}</p>}
    </form>
  )
}
