// List of exercises to pick from (swap, add, variant): thumbnail, name, favourite mark and wrist note.
import { useApp } from '../app/context'
import { tr } from '../core/i18n'
import { exName } from '../core/text'
import { Icon } from './icons'
import type { Exercise } from '../core/types'
import { ExerciseThumb } from './ExerciseImage'

/**
 * `baseNote`: wrist note of the exercise being replaced; an option shows its own note only when it says something else.
 * `tag`: a short label per option (e.g. the wrist load in the "Bolí ma zápästie" sheet).
 */
export function ExercisePicker({ list, onPick, empty = tr('Žiadna vhodná náhrada.', 'No suitable alternative.'), baseNote, tag }: { list: { ex: Exercise; note?: string | null }[]; onPick: (ex: Exercise) => void; empty?: string; baseNote?: string | null; tag?: (ex: Exercise) => string | null }) {
  const { prefs } = useApp()
  return (
    <ul className="space-y-1">
      {list.map((a) => (
        <li key={a.ex.id}>
          <button type="button" className="flex w-full items-center gap-3 rounded-xl p-2 text-left active:bg-well" onClick={() => onPick(a.ex)}>
            <ExerciseThumb ex={a.ex} size="sm" />
            <span className="min-w-0">
              <span className="block font-medium">{exName(a.ex)}{prefs[a.ex.id]?.favorite && <><Icon name="star" solid className="ml-1.5 h-4 w-4 align-[-0.125em]" /><span className="sr-only">{tr(' (obľúbený)', ' (favourite)')}</span></>}</span>
              {tag?.(a.ex) && <span className="mt-0.5 inline-block rounded-full bg-well px-2 py-0.5 text-xs font-medium text-ink">{tag(a.ex)}</span>}
              {a.note && a.note !== baseNote && <span className="block text-sm text-warn-ink">{tr('Zápästie:', 'Wrist:')} {a.note}</span>}
            </span>
          </button>
        </li>
      ))}
      {!list.length && <li className="p-2 text-sm text-muted">{empty}</li>}
    </ul>
  )
}
