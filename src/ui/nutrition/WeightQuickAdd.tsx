// Field to log the body weight of a day: kg and "Zapísať" (Today, the weight screen, the nutrition setup, the first steps and the
// weight card of the mode 'weight_only'). One entry per day: a second entry on the same day replaces the first one (the average is
// computed over days). A wrong value and a failed write are said under the field in amber, like the other forms.
import { useEffect, useId, useRef, useState } from 'react'
import { saveWeight } from '../../db/weightRepo'
import { todayStr } from '../../core/text'
import { WEIGHT_INPUT_KG } from '../../core/nutrition/types'
import { Btn } from '../kit'
import { Icon } from '../icons'
import { errorText } from './texts'

/** `primary`: the main button of the screen (the weight screen); elsewhere it is a secondary action. */
export function WeightQuickAdd({ date, onSaved, primary, label = 'Hmotnosť v kg' }: { date?: string; onSaved?: () => void; primary?: boolean; label?: string }) {
  const [kg, setKg] = useState('')
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const busy = useRef(false) // a double tap must not save twice
  const id = useId()
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current) }, [])

  async function submit() {
    if (busy.current) return
    const v = Number(kg.trim().replace(',', '.'))
    if (!kg.trim() || !Number.isFinite(v) || v < WEIGHT_INPUT_KG.min || v > WEIGHT_INPUT_KG.max) { setError('Zadaj hmotnosť v kg, napríklad 82,5.'); return }
    busy.current = true
    try {
      await saveWeight(Math.round(v * 10) / 10, date ?? todayStr())
      setKg(''); setError(''); setSaved(true)
      if (timer.current) clearTimeout(timer.current)
      timer.current = setTimeout(() => setSaved(false), 2500)
      onSaved?.()
    } catch (e) {
      setError(errorText(e))
    } finally { busy.current = false }
  }

  return (
    <div>
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void submit() }}>
        <input inputMode="decimal" enterKeyHint="done" placeholder="kg" className="min-w-0 flex-1" value={kg} onChange={(e) => { setKg(e.target.value); setError('') }}
          aria-label={label} aria-invalid={!!error} aria-describedby={error ? `${id}-e` : undefined} />
        <Btn type="submit" variant={primary ? 'primary' : 'secondary'}>Zapísať</Btn>
      </form>
      {saved && <p className="mt-1 text-sm font-medium text-ink" role="status"><Icon name="check" className="mr-1 h-4 w-4 align-[-0.15em]" />Uložené</p>}
      {error && <p id={`${id}-e`} role="alert" className="mt-1 text-sm font-medium text-warn-ink">{error}</p>}
    </div>
  )
}
