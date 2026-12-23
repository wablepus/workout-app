// "Moje tréningy" (F-1): the finished workouts with an exercise, newest first: date, best set, and an arrow against the
// previous time. Shown in the exercise detail (library, the workout's detail sheet, history).
import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { tr } from '../core/i18n'
import { exerciseLog, type Trend } from '../core/progress'
import { bestSetText, count, countEn, fmtDate } from '../core/text'
import { loadExerciseLogData } from '../db/repo'
import { Btn, Muted, cx } from './kit'
import { Icon } from './icons'

const SHOWN = 6

const TREND: Record<Trend, { icon: 'arrow-up' | 'arrow-down' | null; label: string; cls: string }> = {
  up: { icon: 'arrow-up', label: tr('lepšie ako minule', 'better than last time'), cls: 'text-ink' },
  same: { icon: null, label: tr('rovnako ako minule', 'same as last time'), cls: 'text-muted' },
  down: { icon: 'arrow-down', label: tr('menej ako minule', 'less than last time'), cls: 'text-warn-ink' },
}

/** Arrow against the previous time with its meaning for screen readers. */
export function TrendMark({ trend }: { trend: Trend | null }) {
  if (!trend) return <span className="w-6 shrink-0" aria-hidden="true" />
  const t = TREND[trend]
  return <span className={cx('grid w-6 shrink-0 place-items-center text-lg font-bold', t.cls)}>{t.icon ? <Icon name={t.icon} className="h-5 w-5" /> : <span aria-hidden="true">=</span>}<span className="sr-only">{t.label}</span></span>
}

export function ExerciseHistory({ exerciseId }: { exerciseId: string }) {
  const data = useLiveQuery(() => loadExerciseLogData([exerciseId]), [exerciseId], null)
  const [all, setAll] = useState(false)
  if (!data) return null
  const log = exerciseLog(exerciseId, data.sessions, data.items, data.sets)
  const shown = all ? log : log.slice(0, SHOWN)
  return (
    <section aria-labelledby={`hist-${exerciseId}`}>
      <h3 id={`hist-${exerciseId}`} className="mb-1 font-semibold">{tr('Moje tréningy', 'My workouts')}</h3>
      {!log.length ? <Muted>{tr('Tento cvik zatiaľ nie je v žiadnom uloženom tréningu.', 'This exercise is not in any saved workout yet.')}</Muted> : (
        <>
          <ul className="divide-y divide-line">
            {shown.map((e) => (
              <li key={e.sessionId} className="flex min-h-11 items-center gap-3 py-1.5">
                <span className="w-20 shrink-0 text-sm text-muted">{fmtDate(e.date)}</span>
                <span className="min-w-0 flex-1">
                  <span className="font-medium tabular-nums">{bestSetText(e.best, e.implementsCount)}</span>
                  <span className="text-sm text-muted"> · {e.corrective ? tr('korekčný blok', 'corrective block') : tr(count(e.workSets, 'séria', 'série', 'sérií'), countEn(e.workSets, 'set', 'sets'))}</span>
                </span>
                <TrendMark trend={e.trend} />
              </li>
            ))}
          </ul>
          {log.length > SHOWN && !all && <Btn variant="ghost" size="sm" className="w-full" onClick={() => setAll(true)}>{tr('Všetky tréningy', 'All workouts')} ({log.length})</Btn>}
          <Muted className="mt-1">{tr('Najlepšia séria: najvyššia váha a pri nej najviac opakovaní. Šípka ju porovnáva s predošlým tréningom.', 'Best set: the highest weight and the most reps with it. The arrow compares it with the previous workout.')}</Muted>
        </>
      )}
    </section>
  )
}
