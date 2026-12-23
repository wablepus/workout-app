// Field to log the body weight of a day: kg and "Zapísať" (Today, the weight screen, the nutrition setup, the first steps and the
// weight card of the mode 'weight_only'). One entry per day: a second entry on the same day replaces the first one (the average is
// computed over days) and the replaced value is offered back for a while ("Vrátiť"). A value far from the last weigh-in is asked
// about once before it is saved (a typo guard: weightJump in core/nutrition/trend.ts). A wrong value and a failed write are said
// under the field in amber, like the other forms. With the weight hidden in the settings the messages name no numbers.
import { useEffect, useId, useRef, useState } from 'react'
import { useApp } from '../../app/context'
import type { WeightEntry } from '../../db/db'
import { lastWeighIn, restoreWeight, saveWeight } from '../../db/weightRepo'
import { tr } from '../../core/i18n'
import { todayStr } from '../../core/text'
import { weightJump } from '../../core/nutrition/trend'
import { WEIGHT_INPUT_KG } from '../../core/nutrition/types'
import { Btn, Snackbar } from '../kit'
import { Icon } from '../icons'
import { errorText, fmtWeight } from './texts'

const NOTE_MS = 2500

/** `primary`: the main button of the screen (the weight screen); elsewhere it is a secondary action. */
export function WeightQuickAdd({ date, onSaved, primary, label = tr('Hmotnosť v kg', 'Weight in kg') }: { date?: string; onSaved?: () => void; primary?: boolean; label?: string }) {
  const hidden = useApp().settings.hideWeight
  const [kg, setKg] = useState('')
  const [error, setError] = useState('')
  const [note, setNote] = useState('') // a short confirmation: "Uložené", "Vrátené: 82,0 kg"
  const [ask, setAsk] = useState<{ kg: number; lastKg: number } | null>(null) // a value far from the last weigh-in waits for a second tap
  const [replaced, setReplaced] = useState<{ old: WeightEntry; kg: number } | null>(null) // the overwritten entry of the day, while it can be put back
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const busy = useRef(false) // a double tap must not save twice
  const id = useId()
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current) }, [])
  const confirm = (text: string) => {
    setNote(text)
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => setNote(''), NOTE_MS)
  }

  async function submit() {
    if (busy.current) return
    const v = Number(kg.trim().replace(',', '.'))
    if (!kg.trim() || !Number.isFinite(v) || v < WEIGHT_INPUT_KG.min || v > WEIGHT_INPUT_KG.max) { setError(tr('Zadaj hmotnosť v kg, napríklad 82,5.', 'Enter your weight in kg, for example 82.5.')); return }
    const value = Math.round(v * 10) / 10
    busy.current = true
    try {
      // the question is asked once: the second tap with the same value saves it
      if (ask?.kg !== value) {
        const last = await lastWeighIn()
        if (last && weightJump(value, last.kg)) { setAsk({ kg: value, lastKg: last.kg }); setError(''); return }
      }
      const old = await saveWeight(value, date ?? todayStr())
      setKg(''); setError(''); setAsk(null)
      if (old && old.kg !== value) { setNote(''); setReplaced({ old, kg: value }) } else { setReplaced(null); confirm(tr('Uložené', 'Saved')) }
      onSaved?.()
    } catch (e) {
      setError(errorText(e))
    } finally { busy.current = false }
  }
  async function undo() {
    const r = replaced
    if (!r) return
    setReplaced(null)
    try {
      await restoreWeight(r.old)
      confirm(hidden ? tr('Vrátené', 'Restored') : `${tr('Vrátené:', 'Restored:')} ${fmtWeight(r.old.kg)}`)
      onSaved?.()
    } catch (e) { setError(errorText(e)) }
  }

  return (
    <div>
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void submit() }}>
        <input inputMode="decimal" enterKeyHint="done" placeholder="kg" className="min-w-0 flex-1" value={kg} onChange={(e) => { setKg(e.target.value); setError(''); setAsk(null) }}
          aria-label={label} aria-invalid={!!error} aria-describedby={error ? `${id}-e` : ask ? `${id}-q` : undefined} />
        <Btn type="submit" variant={primary ? 'primary' : 'secondary'} className="whitespace-nowrap">{ask ? tr('Áno, zapísať', 'Yes, log it') : tr('Zapísať', 'Log')}</Btn>
      </form>
      {ask && !error && <p id={`${id}-q`} role="alert" className="mt-1 text-sm font-medium text-warn-ink">{hidden
        ? tr('Hodnota sa výrazne líši od posledného váženia. Je správna?', 'This value is very different from your last weigh-in. Is it right?')
        : tr(`Posledné váženie bolo ${fmtWeight(ask.lastKg)}. Je ${fmtWeight(ask.kg)} správne?`, `The last weigh-in was ${fmtWeight(ask.lastKg)}. Is ${fmtWeight(ask.kg)} right?`)}</p>}
      {note && <p className="mt-1 text-sm font-medium text-ink" role="status"><Icon name="check" className="mr-1 h-4 w-4 align-[-0.15em]" />{note}</p>}
      {replaced && (
        <div className="mt-2">
          <Snackbar inline text={hidden
            ? tr('Váženie tohto dňa je prepísané.', 'The weigh-in of this day has been replaced.')
            : tr(`Prepísané: ${fmtWeight(replaced.old.kg)} na ${fmtWeight(replaced.kg)}.`, `Replaced: ${fmtWeight(replaced.old.kg)} with ${fmtWeight(replaced.kg)}.`)} action={tr('Vrátiť', 'Undo')} onAction={() => void undo()} onDone={() => setReplaced(null)} />
        </div>
      )}
      {error && <p id={`${id}-e`} role="alert" className="mt-1 text-sm font-medium text-warn-ink">{error}</p>}
    </div>
  )
}
