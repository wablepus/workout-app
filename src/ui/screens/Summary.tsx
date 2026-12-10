import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useApp } from '../../app/context'
import { nav } from '../../app/router'
import { MUSCLE_SK, fmtKg, fmtNum, plural } from '../../core/text'
import type { ExerciseState, SessionExercise } from '../../core/types'
import { db } from '../../db/db'
import { Btn, Card, Muted, Page } from '../kit'

export function Summary({ id }: { id: string }) {
  const { byId } = useApp()
  const session = useLiveQuery(async () => (await db.workoutSessions.get(id)) ?? null, [id], undefined)
  const items = useLiveQuery(() => db.sessionExercises.where('sessionId').equals(id).sortBy('order'), [id], [] as SessionExercise[])
  const states = useLiveQuery(async () => Object.fromEntries((await db.exerciseState.toArray()).map((s) => [s.exerciseId, s])), [], {} as Record<string, ExerciseState>)
  // rows with at least one work set in this workout (skipped exercises get no "next time" line)
  const performed = useLiveQuery(async () => new Set((await db.setLogs.where('sessionId').equals(id).toArray()).filter((l) => l.kind === 'work').map((l) => l.sessionExerciseId)), [id], new Set<string>())
  const [note, setNote] = useState<string | null>(null)
  if (session === undefined) return null
  if (!session?.summary) return <Page title="Súhrn" onBack>Tréning nemá súhrn.</Page>
  const s = session.summary
  const hard = Object.entries(s.hardSets).sort((a, b) => b[1] - a[1])
  const seen = new Set<string>()
  const next = items.flatMap((i) => {
    if (i.isCorrective || !performed.has(i.id) || seen.has(i.exerciseId)) return []
    const st = states[i.exerciseId]
    const n = st?.byLocation?.[session.locationId] ?? st?.nextSuggestion // suggestion for the location of this workout
    if (!n) return []
    seen.add(i.exerciseId)
    return [{ item: i, n }]
  })
  return (
    <Page title="Hotovo, dobrá práca">
      <div className="grid grid-cols-3 gap-2">
        <Card><div className="text-2xl font-bold">{s.durationMin}</div><Muted>{plural(s.durationMin, 'minúta', 'minúty', 'minút')}</Muted></Card>
        <Card><div className="text-2xl font-bold">{s.totalVolumeKg}</div><Muted>kg objem</Muted></Card>
        <Card><div className="text-2xl font-bold">{fmtNum(hard.reduce((t, [, v]) => t + v, 0))}</div><Muted>sérií (frakčne)</Muted></Card>
      </div>
      {s.prs.length > 0 && <Card><h2 className="mb-1 font-semibold">Osobné rekordy</h2><ul className="list-disc pl-5">{s.prs.map((p) => <li key={p}>{p}</li>)}</ul></Card>}
      <Card>
        <h2 className="mb-1 font-semibold">Tvrdé série na sval</h2>
        <ul className="space-y-1 text-sm">{hard.map(([m, v]) => <li key={m} className="flex justify-between"><span>{MUSCLE_SK[m] ?? m}</span><span className="tabular-nums">{fmtNum(v)}</span></li>)}</ul>
        <Muted className="mt-1">Hlavný sval 1,0 série, pomocný 0,5. Rozcvičky, izometrie, kontrolné cviky a série s RIR 4 a viac sa nepočítajú. Objem = váha × opakovania, pri dvoch jednoručkách obe činky.</Muted>
      </Card>
      <Card>
        <h2 className="mb-1 font-semibold">Nabudúce</h2>
        <ul className="space-y-1 text-sm">
          {next.map(({ item: i, n }) => {
            const v = n.variantId ? byId.get(n.variantId)?.nameSk : null
            return <li key={i.id}><b>{i.exerciseNameSk}:</b> {n.loadKg != null ? `${fmtKg(n.loadKg)}, ` : ''}{n.repMin}-{n.repMax} opak.{n.sets ? `, ${n.sets} série` : ''}{v ? `. Skús ťažší variant: ${v}` : ''}{n.note ? `. ${n.note}` : ''}</li>
          })}
        </ul>
        <Muted className="mt-1">Návrh podľa dvojitej progresie. Rozhoduješ ty.</Muted>
      </Card>
      <Card>
        <h2 className="mb-1 font-semibold">Poznámka</h2>
        <textarea className="w-full" rows={3} value={note ?? session.note ?? ''} onChange={(e) => setNote(e.target.value)} onBlur={() => note != null && db.workoutSessions.update(id, { note })} />
      </Card>
      <Btn size="lg" className="w-full" onClick={() => nav('/', true)}>Hotovo</Btn>
    </Page>
  )
}
