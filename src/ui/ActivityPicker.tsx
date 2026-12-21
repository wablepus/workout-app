// Activity outside training: the same choice in the setup wizard and in the profile settings.
import { useId } from 'react'
import type { Profile } from '../core/types'
import { cx } from './kit'

/** Labels of the activity levels (also used in the sentence of the nutrition setup). */
export const ACTIVITY: { id: Profile['activityLevel']; label: string }[] = [
  { id: 'sedentary', label: 'Sedavý deň, málo pohybu' },
  { id: 'default', label: 'Sedavá práca, bežný pohyb a 2 až 4 tréningy' },
  { id: 'active', label: 'Aktívny deň (asi hodina pohybu) alebo fyzická práca' },
  { id: 'veryActive', label: 'Veľmi aktívny' },
]

export function ActivityPicker({ value, onChange }: { value: Profile['activityLevel']; onChange: (v: Profile['activityLevel']) => void }) {
  const id = useId()
  return (
    <div>
      <div id={id} className="mb-1 text-sm font-medium text-slate-600 dark:text-slate-300">Aktivita mimo tréningu</div>
      <div role="radiogroup" aria-labelledby={id} aria-describedby={`${id}-h`} className="space-y-1">
        {ACTIVITY.map((a) => {
          const on = value === a.id
          return (
            <button key={a.id} type="button" role="radio" aria-checked={on} onClick={() => onChange(a.id)}
              className={cx('flex min-h-12 w-full items-center gap-3 rounded-xl px-3 py-2 text-left ring-1', on ? 'bg-sky-50 ring-2 ring-sky-700 dark:bg-sky-950 dark:ring-sky-400' : 'ring-slate-300 active:bg-slate-100 dark:ring-slate-700 dark:active:bg-slate-800')}>
              <span aria-hidden="true" className={cx('grid h-5 w-5 shrink-0 place-items-center rounded-full ring-2', on ? 'ring-sky-700 dark:ring-sky-400' : 'ring-slate-400')}>{on && <span className="h-2.5 w-2.5 rounded-full bg-sky-700 dark:bg-sky-400" />}</span>
              <span>{a.label}</span>
            </button>
          )
        })}
      </div>
      <div id={`${id}-h`} className="mt-1 text-sm text-slate-500 dark:text-slate-400">Použije sa pri odhade kalórií.</div>
    </div>
  )
}
