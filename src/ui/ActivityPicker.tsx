// Activity outside training: the same choice in the setup wizard and in the profile settings.
import { useId } from 'react'
import type { Profile } from '../core/types'
import { cx } from './kit'

/** Labels of the activity levels (also used in the sentence of the nutrition setup). */
export const ACTIVITY: { id: Profile['activityLevel']; label: string }[] = [
  { id: 'sedentary', label: 'Sedavý deň, málo pohybu' },
  { id: 'default', label: 'Sedavá práca, bežný pohyb a 2 až 4 tréningy' },
  { id: 'active', label: 'Aktívny deň (asi hodina pohybu) alebo fyzická práca' },
  { id: 'veryActive', label: 'Veľmi aktívny deň' }, // "deň" like the levels above: an adjective alone would fix the gender of the person
]

export function ActivityPicker({ value, onChange }: { value: Profile['activityLevel']; onChange: (v: Profile['activityLevel']) => void }) {
  const id = useId()
  return (
    <div>
      <div id={id} className="mb-1 text-sm font-medium text-muted">Aktivita mimo tréningu</div>
      <div role="radiogroup" aria-labelledby={id} aria-describedby={`${id}-h`} className="space-y-1">
        {ACTIVITY.map((a) => {
          const on = value === a.id
          return (
            <button key={a.id} type="button" role="radio" aria-checked={on} onClick={() => onChange(a.id)}
              className={cx('flex min-h-12 w-full items-center gap-3 rounded-xl px-3 py-2 text-left ring-1', on ? 'bg-well ring-2 ring-coal' : 'ring-edge active:bg-well')}>
              <span aria-hidden="true" className={cx('grid h-5 w-5 shrink-0 place-items-center rounded-full ring-2', on ? 'ring-coal' : 'ring-edge')}>{on && <span className="h-2.5 w-2.5 rounded-full bg-coal" />}</span>
              <span>{a.label}</span>
            </button>
          )
        })}
      </div>
      <div id={`${id}-h`} className="mt-1 text-sm text-muted">Použije sa pri odhade kalórií.</div>
    </div>
  )
}
