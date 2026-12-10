// List of exercises to pick from (swap, add, variant): thumbnail, name, favourite mark and wrist note.
import { useApp } from '../app/context'
import type { Exercise } from '../core/types'
import { ExerciseThumb } from './ExerciseImage'

export function ExercisePicker({ list, onPick, empty = 'Žiadna vhodná náhrada.' }: { list: { ex: Exercise; note?: string | null }[]; onPick: (ex: Exercise) => void; empty?: string }) {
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
              {a.note && <span className="block text-xs text-amber-700 dark:text-amber-300">Zápästie: {a.note}</span>}
            </span>
          </button>
        </li>
      ))}
      {!list.length && <li className="p-2 text-sm text-slate-500 dark:text-slate-400">{empty}</li>}
    </ul>
  )
}
