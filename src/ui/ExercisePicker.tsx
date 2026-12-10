// List of exercises to pick from (swap, add, variant): thumbnail, name, favourite mark and wrist note.
import { useApp } from '../app/context'
import type { Exercise } from '../core/types'
import { ExerciseThumb } from './ExerciseImage'

/**
 * `baseNote`: wrist note of the exercise being replaced; an option shows its own note only when it says something else.
 * `tag`: a short label per option (e.g. the wrist load in the "Bolí ma zápästie" sheet).
 */
export function ExercisePicker({ list, onPick, empty = 'Žiadna vhodná náhrada.', baseNote, tag }: { list: { ex: Exercise; note?: string | null }[]; onPick: (ex: Exercise) => void; empty?: string; baseNote?: string | null; tag?: (ex: Exercise) => string | null }) {
  const { prefs } = useApp()
  return (
    <ul className="space-y-1">
      {list.map((a) => (
        <li key={a.ex.id}>
          <button type="button" className="flex w-full items-center gap-3 rounded-xl p-2 text-left active:bg-slate-100 dark:active:bg-slate-800" onClick={() => onPick(a.ex)}>
            <ExerciseThumb ex={a.ex} size="sm" />
            <span className="min-w-0">
              <span className="block font-medium">{a.ex.nameSk}{prefs[a.ex.id]?.favorite ? ' ★' : ''}</span>
              <span className="block text-xs text-slate-500 dark:text-slate-400">{a.ex.nameEn}</span>
              {tag?.(a.ex) && <span className="mt-0.5 inline-block rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-200">{tag(a.ex)}</span>}
              {a.note && a.note !== baseNote && <span className="block text-xs text-amber-800 dark:text-amber-300">Zápästie: {a.note}</span>}
            </span>
          </button>
        </li>
      ))}
      {!list.length && <li className="p-2 text-sm text-slate-500 dark:text-slate-400">{empty}</li>}
    </ul>
  )
}
