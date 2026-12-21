// Summary after a workout (F-9, U-10, UX-19): what was done first ("12 sérií, 6 cvikov"), then the change against the previous
// time per exercise and the records, then "Nabudúce". Sets per muscle and the list of sets are under a collapsed "Podrobnosti".
import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useApp } from '../../app/context'
import { nav } from '../../app/router'
import { CORRECTIVE_FOCUS } from '../../core/generator'
import { sessionChanges, type ExerciseChange } from '../../core/progress'
import { MUSCLE_SK, bestSetText, count, fmtLoad, fmtNum, setSummary } from '../../core/text'
import type { ExerciseState, SessionExercise, SetLog } from '../../core/types'
import { db } from '../../db/db'
import { loadExerciseLogData } from '../../db/repo'
import { TrendMark } from '../ExerciseHistory'
import { MuscleSetsHelp } from '../Help'
import { Btn, Card, CardTitle, Muted, Page } from '../kit'
import { PostWorkoutCard } from '../nutrition/PostWorkoutCard'

const names = (list: ExerciseChange[]) => list.map((c) => c.name).join(', ')

export function Summary({ id }: { id: string }) {
  const { byId } = useApp()
  const session = useLiveQuery(async () => (await db.workoutSessions.get(id)) ?? null, [id], undefined)
  const items = useLiveQuery(() => db.sessionExercises.where('sessionId').equals(id).sortBy('order'), [id], [] as SessionExercise[])
  const states = useLiveQuery(async () => Object.fromEntries((await db.exerciseState.toArray()).map((s) => [s.exerciseId, s])), [], {} as Record<string, ExerciseState>)
  // rows with at least one work set in this workout (skipped exercises get no "next time" line)
  const work = useLiveQuery(async () => (await db.setLogs.where('sessionId').equals(id).sortBy('completedAt')).filter((l) => l.kind === 'work'), [id], [] as SetLog[])
  const mainIds = [...new Set(items.filter((i) => !i.isCorrective).map((i) => i.exerciseId))]
  const logData = useLiveQuery(() => loadExerciseLogData(mainIds), [mainIds.join(',')], null)
  const performed = new Set(work.map((l) => l.sessionExerciseId))
  const [note, setNote] = useState<string | null>(null)
  if (session === undefined) return null
  if (!session?.summary) return <Page title="Súhrn" onBack>Tréning nemá súhrn.</Page>
  const s = session.summary
  const corrective = session.focus === CORRECTIVE_FOCUS
  const hard = Object.entries(s.hardSets).sort((a, b) => b[1] - a[1])
  const nExercises = new Set(work.map((l) => l.exerciseId)).size
  const changes = logData ? sessionChanges(id, logData.sessions, logData.items, logData.sets) : []
  const up = changes.filter((c) => c.entry.trend === 'up')
  const same = changes.filter((c) => c.entry.trend === 'same')
  const down = changes.filter((c) => c.entry.trend === 'down')
  const first = changes.filter((c) => !c.entry.prev)
  const seen = new Set<string>()
  const next = items.flatMap((i) => {
    if (i.isCorrective || !performed.has(i.id) || seen.has(i.exerciseId)) return []
    const st = states[i.exerciseId]
    const n = st?.byLocation?.[session.locationId] ?? st?.nextSuggestion // suggestion for the location of this workout
    if (!n) return []
    seen.add(i.exerciseId)
    return [{ item: i, n }]
  })
  const done = items.filter((i) => performed.has(i.id))

  return (
    <Page title={corrective ? 'Korekčný blok je hotový' : 'Hotovo, dobrá práca'}>
      <Card>
        {/* sets actually done (the per-muscle numbers in Podrobnosti are weighted and add up to more) */}
        <div className="text-2xl font-bold leading-tight">{corrective ? count(nExercises, 'cvik', 'cviky', 'cvikov') : `${count(work.length, 'séria', 'série', 'sérií')}, ${count(nExercises, 'cvik', 'cviky', 'cvikov')}`}</div>
        <Muted className="mt-1">{count(s.durationMin, 'minúta', 'minúty', 'minút')}{!corrective && s.totalVolumeKg > 0 ? ` · objem ${fmtNum(s.totalVolumeKg)} kg` : ''}</Muted>
      </Card>

      {/* the meal after the workout (stage N3), one compact card; never after a standalone corrective block */}
      {!corrective && <PostWorkoutCard session={session} />}

      {/* only when something can be compared (the very first time every exercise is new) */}
      {first.length < changes.length && (
        <Card>
          <CardTitle className="mb-1">Oproti minulému tréningu</CardTitle>
          {up.length > 0 && (
            <ul className="space-y-1">
              {up.map((c) => (
                <li key={c.exerciseId} className="flex items-start gap-1">
                  <TrendMark trend="up" />
                  <span className="min-w-0"><b>{c.name}:</b> {bestSetText(c.entry.best, c.entry.implementsCount)}, minule {bestSetText(c.entry.prev!, c.entry.implementsCount)}</span>
                </li>
              ))}
            </ul>
          )}
          {!up.length && (same.length > 0 || down.length > 0) && <p className="text-sm">Najlepšia séria sa tentoraz nezlepšila pri žiadnom cviku.</p>}
          <div className="mt-1 space-y-0.5">
            {same.length > 0 && <Muted>Rovnako ako minule: {names(same)}</Muted>}
            {down.length > 0 && <Muted>Menej ako minule: {names(down)}</Muted>}
            {first.length > 0 && <Muted>Prvýkrát: {names(first)}</Muted>}
          </div>
          <Muted className="mt-1">Porovnáva sa najlepšia séria: najvyššia váha a pri nej najviac opakovaní.</Muted>
        </Card>
      )}

      {s.prs.length > 0 && <Card><CardTitle className="mb-1">Osobné rekordy</CardTitle><ul className="space-y-1">{s.prs.map((p) => <li key={p}>★ {p}</li>)}</ul></Card>}

      {next.length > 0 && (
        <Card>
          <CardTitle className="mb-1">Nabudúce</CardTitle>
          <ul className="space-y-1 text-sm">
            {next.map(({ item: i, n }) => {
              const v = n.variantId ? byId.get(n.variantId)?.nameSk : null
              return <li key={i.id}><b>{i.exerciseNameSk}:</b> {n.loadKg != null ? `${fmtLoad(n.loadKg, i.prescription.implementsCount)}, ` : ''}{n.repMin}-{n.repMax} opak.{n.sets ? `, ${count(n.sets, 'séria', 'série', 'sérií')}` : ''}{v ? `. Skús ťažší variant: ${v}` : ''}{n.note ? `. ${n.note}` : ''}</li>
            })}
          </ul>
          <Muted className="mt-1">Keď vo všetkých sériách zvládneš horný okraj rozsahu, aplikácia nabudúce navrhne vyššiu váhu, a keď ťažšia nie je, ťažší variant alebo viac opakovaní. Je to návrh, rozhoduješ ty.</Muted>
        </Card>
      )}

      <details className="rounded-2xl bg-white px-4 shadow-sm ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800">
        <summary className="min-h-12 cursor-pointer py-3 font-semibold">Podrobnosti</summary>
        <div className="space-y-3 pb-4">
          <ul className="space-y-1 text-sm">
            {done.map((i) => <li key={i.id}><b>{i.exerciseNameSk}:</b> {work.filter((l) => l.sessionExerciseId === i.id).map((l) => (i.isCorrective ? 'hotovo' : setSummary({ ...l, rir: null }) || '-')).join(', ')}</li>)}
          </ul>
          {hard.length > 0 && (
            <div>
              <div className="-my-2 flex items-center justify-between gap-2"><CardTitle>Série na sval</CardTitle><MuscleSetsHelp /></div>
              <ul className="mt-1 space-y-1 text-sm">{hard.map(([m, v]) => <li key={m} className="flex justify-between"><span>{MUSCLE_SK[m] ?? m}</span><span className="tabular-nums">{fmtNum(v)}</span></li>)}</ul>
            </div>
          )}
        </div>
      </details>

      <Card>
        <label htmlFor="summary-note" className="mb-1 block text-base font-semibold">Poznámka</label>
        <textarea id="summary-note" className="w-full" rows={3} value={note ?? session.note ?? ''} onChange={(e) => setNote(e.target.value)} onBlur={() => note != null && db.workoutSessions.update(id, { note })} />
      </Card>
      <Btn size="lg" className="w-full" onClick={() => nav('/', true)}>Hotovo</Btn>
    </Page>
  )
}
