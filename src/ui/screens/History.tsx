import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useApp } from '../../app/context'
import { nav } from '../../app/router'
import { FOCUS_LABEL, type Focus } from '../../core/generator'
import { fmtDate, fmtKg } from '../../core/text'
import type { SessionExercise, SetLog } from '../../core/types'
import { db } from '../../db/db'
import { deleteSession } from '../../db/repo'
import { Btn, Card, Muted, Page, Sheet } from '../kit'

export function History() {
  const { locations } = useApp()
  const sessions = useLiveQuery(async () => (await db.workoutSessions.toArray()).filter((s) => s.status !== 'abandoned').sort((a, b) => b.startedAt.localeCompare(a.startedAt)), [], [])
  const counts = useLiveQuery(async () => { const all = await db.setLogs.toArray(); const m: Record<string, number> = {}; for (const s of all) if (s.kind === 'work') m[s.sessionId] = (m[s.sessionId] ?? 0) + 1; return m }, [], {} as Record<string, number>)
  return (
    <Page title="História">
      {sessions.length === 0 && <Card><Muted>Zatiaľ žiadny tréning. Vytvor prvý v záložke Tréning.</Muted></Card>}
      {sessions.map((s) => (
        <button key={s.id} type="button" className="block w-full text-left" onClick={() => nav(s.status === 'in_progress' ? `/workout/${s.id}` : `/history/${s.id}`)}>
          <Card>
            <div className="flex items-baseline justify-between"><b>{fmtDate(s.startedAt)}</b><span className="text-sm text-slate-500">{s.status === 'in_progress' ? 'rozpracovaný' : `${s.summary?.durationMin ?? '-'} min`}</span></div>
            <div className="text-sm">{FOCUS_LABEL[s.focus as Focus] ?? s.focus} · {locations.find((l) => l.id === s.locationId)?.name ?? s.locationId}</div>
            <Muted>{counts[s.id] ?? 0} sérií{s.summary ? ` · objem ${s.summary.totalVolumeKg} kg` : ''}{s.summary?.prs.length ? ` · ★ ${s.summary.prs.length}` : ''}</Muted>
          </Card>
        </button>
      ))}
    </Page>
  )
}

export function HistoryDetail({ id }: { id: string }) {
  const { locations, byId, rules } = useApp()
  const session = useLiveQuery(async () => (await db.workoutSessions.get(id)) ?? null, [id], undefined)
  const items = useLiveQuery(() => db.sessionExercises.where('sessionId').equals(id).sortBy('order'), [id], [] as SessionExercise[])
  const sets = useLiveQuery(() => db.setLogs.where('sessionId').equals(id).sortBy('completedAt'), [id], [] as SetLog[])
  const [confirm, setConfirm] = useState(false)
  if (session === undefined) return null
  if (!session) return <Page title="Tréning" onBack>Tréning sa nenašiel.</Page>
  return (
    <Page title={fmtDate(session.startedAt)} onBack>
      <Card>
        <div>{FOCUS_LABEL[session.focus as Focus] ?? session.focus} · {locations.find((l) => l.id === session.locationId)?.name}</div>
        {session.summary && <Muted>{session.summary.durationMin} min · objem {session.summary.totalVolumeKg} kg</Muted>}
        {session.summary?.prs.map((p) => <div key={p} className="text-sm">★ {p}</div>)}
        {session.note && <p className="mt-1 text-sm">{session.note}</p>}
      </Card>
      {items.map((i) => {
        const mine = sets.filter((s) => s.sessionExerciseId === i.id)
        return (
          <Card key={i.id}>
            <b className={i.status === 'skipped' && !mine.length ? 'text-slate-400 line-through' : ''}>{i.exerciseNameSk}</b>
            {i.status === 'swapped' && <Muted>vymenené za iný cvik</Muted>}
            {i.status === 'skipped' && mine.length > 0 && <Muted>ukončené predčasne</Muted>}
            <ul className="mt-1 space-y-0.5 text-sm">{mine.map((s) => <li key={s.id}>{s.kind === 'warmup' ? 'rozcvička ' : ''}{s.setIndex}. {s.loadKg != null ? `${fmtKg(s.loadKg)} × ` : ''}{s.reps ?? (s.holdSec ? `${s.holdSec} s` : '-')}{s.rir != null ? ` · RIR ${s.rir}` : ''}</li>)}{!mine.length && <li className="text-slate-400">bez sérií</li>}</ul>
          </Card>
        )
      })}
      <Btn variant="danger" className="w-full" onClick={() => setConfirm(true)}>Zmazať tréning</Btn>
      <Sheet open={confirm} onClose={() => setConfirm(false)} title="Zmazať tréning?">
        <p className="mb-3">Tréning a jeho série sa trvalo zmažú. Návrhy váh a rekordy sa prepočítajú zo zvyšnej histórie.</p>
        <div className="flex gap-2"><Btn variant="secondary" className="flex-1" onClick={() => setConfirm(false)}>Nie</Btn><Btn variant="danger" className="flex-1" onClick={async () => { await deleteSession(id, { byId, rules, locations }); nav('/history', true) }}>Zmazať</Btn></div>
      </Sheet>
    </Page>
  )
}
