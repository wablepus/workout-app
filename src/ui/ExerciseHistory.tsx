// "Moje tréningy" (F-1): the finished workouts with an exercise, newest first: date, best set, and an arrow against the
// previous time. Shown in the exercise detail (library, the workout's detail sheet, history).
import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { exerciseLog, type Trend } from '../core/progress'
import { bestSetText, count, fmtDate } from '../core/text'
import { loadExerciseLogData } from '../db/repo'
import { Btn, Muted, cx } from './kit'

const SHOWN = 6

const TREND: Record<Trend, { mark: string; label: string; cls: string }> = {
  up: { mark: '↑', label: 'lepšie ako minule', cls: 'text-emerald-700 dark:text-emerald-300' },
  same: { mark: '=', label: 'rovnako ako minule', cls: 'text-slate-500 dark:text-slate-400' },
  down: { mark: '↓', label: 'menej ako minule', cls: 'text-amber-700 dark:text-amber-300' },
}

/** Arrow against the previous time with its meaning for screen readers. */
export function TrendMark({ trend }: { trend: Trend | null }) {
  if (!trend) return <span className="w-6 shrink-0" aria-hidden="true" />
  const t = TREND[trend]
  return <span className={cx('w-6 shrink-0 text-center text-lg font-bold', t.cls)}><span aria-hidden="true">{t.mark}</span><span className="sr-only">{t.label}</span></span>
}

export function ExerciseHistory({ exerciseId }: { exerciseId: string }) {
  const data = useLiveQuery(() => loadExerciseLogData([exerciseId]), [exerciseId], null)
  const [all, setAll] = useState(false)
  if (!data) return null
  const log = exerciseLog(exerciseId, data.sessions, data.items, data.sets)
  const shown = all ? log : log.slice(0, SHOWN)
  return (
    <section aria-labelledby={`hist-${exerciseId}`}>
      <h3 id={`hist-${exerciseId}`} className="mb-1 font-semibold">Moje tréningy</h3>
      {!log.length ? <Muted>Tento cvik si ešte v žiadnom uloženom tréningu necvičil.</Muted> : (
        <>
          <ul className="divide-y divide-slate-200 dark:divide-slate-800">
            {shown.map((e) => (
              <li key={e.sessionId} className="flex min-h-11 items-center gap-3 py-1.5">
                <span className="w-20 shrink-0 text-sm text-slate-500 dark:text-slate-400">{fmtDate(e.date)}</span>
                <span className="min-w-0 flex-1">
                  <span className="font-medium tabular-nums">{bestSetText(e.best, e.implementsCount)}</span>
                  <span className="text-sm text-slate-500 dark:text-slate-400"> · {e.corrective ? 'korekčný blok' : count(e.workSets, 'séria', 'série', 'sérií')}</span>
                </span>
                <TrendMark trend={e.trend} />
              </li>
            ))}
          </ul>
          {log.length > SHOWN && !all && <Btn variant="ghost" size="sm" className="w-full" onClick={() => setAll(true)}>Všetky tréningy ({log.length})</Btn>}
          <Muted className="mt-1">Najlepšia séria: najvyššia váha a pri nej najviac opakovaní. Šípka ju porovnáva s predošlým tréningom.</Muted>
        </>
      )}
    </section>
  )
}
