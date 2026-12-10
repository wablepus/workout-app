// History: the list of workouts and the detail of one (F-12, U-18, UX-19). In the detail a tap on a set opens the same sheet
// as during the workout; after a change the suggestions, records and summaries are recomputed from the whole history.
// Exercise names open the exercise detail with "Moje tréningy" (F-1); "Zopakovať tréning" opens the same plan in the preview (F-2).
import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useApp } from '../../app/context'
import { nav } from '../../app/router'
import { CORRECTIVE_FOCUS, focusLabel } from '../../core/generator'
import { count, fmtDate, fmtDateTime, fmtNum, fmtRir, setSummary } from '../../core/text'
import { loadOptions } from '../../core/weights'
import type { SessionExercise, SetLog } from '../../core/types'
import { db } from '../../db/db'
import { deleteFinishedSet, deleteSession, updateFinishedSet } from '../../db/repo'
import { ExerciseView } from '../ExerciseView'
import { Btn, Card, DangerAction, Muted, Notice, Page, Redirect, Sheet, Snackbar, cx } from '../kit'
import { repeatWorkout } from '../repeatWorkout'
import { EditSetSheet } from '../workout/EditSetSheet'

export function History() {
  const { locations } = useApp()
  const sessions = useLiveQuery(async () => (await db.workoutSessions.toArray()).filter((s) => s.status !== 'abandoned').sort((a, b) => b.startedAt.localeCompare(a.startedAt)), [], [])
  const counts = useLiveQuery(async () => {
    const m: Record<string, { sets: number; exercises: Set<string> }> = {}
    for (const s of await db.setLogs.toArray()) if (s.kind === 'work') { const c = (m[s.sessionId] ??= { sets: 0, exercises: new Set() }); c.sets++; c.exercises.add(s.exerciseId) }
    return m
  }, [], {} as Record<string, { sets: number; exercises: Set<string> }>)
  return (
    <Page title="História">
      {sessions.length === 0 && <Card><Muted>Zatiaľ žiadny tréning. Vytvor prvý v záložke Tréning.</Muted></Card>}
      {sessions.map((s) => {
        const c = counts[s.id]
        const corrective = s.focus === CORRECTIVE_FOCUS
        return (
          <button key={s.id} type="button" className="block w-full text-left" onClick={() => nav(s.status === 'in_progress' ? `/workout/${s.id}` : `/history/${s.id}`)}>
            <Card className="flex items-center gap-3 active:bg-slate-100 dark:active:bg-slate-800">
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-2"><b>{fmtDate(s.startedAt)}</b><span className="shrink-0 text-sm text-slate-500 dark:text-slate-400">{s.status === 'in_progress' ? 'rozpracovaný' : `${s.summary?.durationMin ?? '-'} min`}</span></div>
                <div className="text-sm">{focusLabel(s.focus)} · {locations.find((l) => l.id === s.locationId)?.name ?? 'archivované miesto'}</div>
                <Muted>
                  {corrective
                    ? count(c?.exercises.size ?? 0, 'cvik', 'cviky', 'cvikov')
                    : `${count(c?.sets ?? 0, 'séria', 'série', 'sérií')}${s.summary?.totalVolumeKg ? ` · objem ${fmtNum(s.summary.totalVolumeKg)} kg` : ''}${s.summary?.prs.length ? ` · ★ ${s.summary.prs.length}` : ''}`}
                </Muted>
              </div>
              <span aria-hidden="true" className="shrink-0 text-2xl text-slate-400 dark:text-slate-500">›</span>
            </Card>
          </button>
        )
      })}
    </Page>
  )
}

/** One logged set as it is shown on a chip, e.g. "1. 20 kg × 8 · rezerva 2", "2. 12 opak.", "rozcvička 1. 8 kg × 6". */
const setLabel = (s: SetLog) => `${s.kind === 'warmup' ? 'rozcvička ' : ''}${s.setIndex}. ${setSummary({ ...s, rir: null }) || '-'}`

export function HistoryDetail({ id }: { id: string }) {
  const app = useApp()
  const { locations, byId, rules, activeSession } = app
  const session = useLiveQuery(async () => (await db.workoutSessions.get(id)) ?? null, [id], undefined)
  const items = useLiveQuery(() => db.sessionExercises.where('sessionId').equals(id).sortBy('order'), [id], [] as SessionExercise[])
  const sets = useLiveQuery(() => db.setLogs.where('sessionId').equals(id).sortBy('completedAt'), [id], [] as SetLog[])
  // the location also when it is archived (the weights of the edit sheet come from it)
  const loc = useLiveQuery(async () => (session ? (await db.locations.get(session.locationId)) ?? null : null), [session?.locationId], null)
  const [editing, setEditing] = useState<SetLog | null>(null)
  const [detail, setDetail] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [msg, setMsg] = useState('')
  if (session === undefined) return null
  if (!session) return <Page title="Tréning" onBack>Tréning sa nenašiel.</Page>
  if (session.status === 'in_progress') return <Redirect to={`/workout/${id}`} />

  const ctx = { byId, rules, locations }
  const run = async (fn: () => Promise<void>, done?: string) => {
    if (busy) return
    setBusy(true); setError('')
    try { await fn(); if (done) setMsg(done) } catch (e) { setError(String((e as Error).message ?? e)) } finally { setBusy(false) }
  }
  const corrective = session.focus === CORRECTIVE_FOCUS
  const setsOf = (it: SessionExercise) => sets.filter((s) => s.sessionExerciseId === it.id)
  const performed = items.filter((i) => setsOf(i).length > 0)
  const skipped = items.filter((i) => !setsOf(i).length && i.status !== 'swapped')
  const canRepeat = !activeSession && locations.some((l) => l.id === session.locationId)

  // the edit sheet: weights the location has for the exercise of the set
  const editRow = editing ? items.find((i) => i.id === editing.sessionExerciseId) : undefined
  const editEx = editRow ? byId.get(editRow.exerciseId) : undefined
  const opt = editEx && loc ? loadOptions(editEx, loc) : null
  const options: (number | null)[] = opt?.weights ? (opt.includeBodyweight ? [null, ...opt.weights] : opt.weights) : []
  const detailEx = detail ? byId.get(detail) : undefined

  return (
    <Page title={fmtDateTime(session.startedAt)} onBack>
      {error && <Notice tone="danger">{error}</Notice>}
      <Card>
        <div className="font-medium">{focusLabel(session.focus)} · {loc?.name ?? 'archivované miesto'}</div>
        {session.summary && <Muted>{session.summary.durationMin} min{corrective || !session.summary.totalVolumeKg ? '' : ` · objem ${fmtNum(session.summary.totalVolumeKg)} kg`}</Muted>}
        {session.summary?.prs.map((p) => <div key={p} className="text-sm">★ {p}</div>)}
        {canRepeat && <Btn variant="secondary" className="mt-3 w-full" disabled={busy} onClick={() => void run(() => repeatWorkout(id, app))}>{corrective ? 'Zopakovať korekčný blok' : 'Zopakovať tréning'}</Btn>}
      </Card>

      <Card>
        {performed.length === 0 && <Muted>Bez zapísaných sérií.</Muted>}
        <ul className="divide-y divide-slate-200 dark:divide-slate-800">
          {performed.map((i) => (
            <li key={i.id} className="py-2 first:pt-0 last:pb-0">
              <div className="flex flex-wrap items-baseline gap-x-2">
                <button type="button" className="-mx-1 min-h-11 rounded-lg px-1 text-left font-semibold active:bg-slate-100 dark:active:bg-slate-800" onClick={() => setDetail(i.exerciseId)}>
                  {i.exerciseNameSk} <span aria-hidden="true" className="text-slate-400 dark:text-slate-500">›</span>
                </button>
                {i.isCorrective && <span className="text-xs font-medium text-violet-800 dark:text-violet-300">korekčný blok</span>}
                {i.status === 'swapped' && <span className="text-xs text-slate-500 dark:text-slate-400">vymenené za iný cvik</span>}
                {i.status === 'skipped' && <span className="text-xs text-slate-500 dark:text-slate-400">ukončené predčasne</span>}
              </div>
              <div className="mt-1 flex flex-wrap gap-2">
                {setsOf(i).map((s) => i.isCorrective ? (
                  <span key={s.id} className="flex min-h-11 items-center whitespace-nowrap rounded-xl bg-slate-100 px-3 text-sm dark:bg-slate-800">{s.setIndex}. hotovo</span>
                ) : (
                  <button key={s.id} type="button" disabled={busy} className={cx('min-h-11 whitespace-nowrap rounded-xl bg-slate-100 px-3 text-sm tabular-nums active:bg-slate-200 dark:bg-slate-800 dark:active:bg-slate-700', s.kind === 'warmup' && 'text-slate-500 dark:text-slate-400')}
                    onClick={() => setEditing(s)} aria-label={`Upraviť sériu ${s.setIndex}: ${setSummary(s)}`}>
                    {setLabel(s)}{s.rir != null && <span className="text-slate-500 dark:text-slate-400"> · rezerva {fmtRir(s.rir)}</span>}
                  </button>
                ))}
              </div>
            </li>
          ))}
        </ul>
        {skipped.length > 0 && <p className="mt-2 border-t border-slate-200 pt-2 text-sm text-slate-500 dark:border-slate-800 dark:text-slate-400">Preskočené: {skipped.map((i) => i.exerciseNameSk).join(', ')}</p>}
        {performed.some((i) => !i.isCorrective) && <Muted className="mt-2">Ťuknutím na sériu ju opravíš.</Muted>}
      </Card>

      <Card>
        <label htmlFor="session-note" className="mb-1 block text-base font-semibold">Poznámka k tréningu</label>
        <textarea id="session-note" className="w-full" rows={3} value={note ?? session.note ?? ''} onChange={(e) => setNote(e.target.value)}
          onBlur={() => { if (note != null && note !== (session.note ?? '')) void run(() => db.workoutSessions.update(id, { note, updatedAt: new Date().toISOString() }).then(() => undefined), 'Poznámka uložená') }} />
      </Card>

      <DangerAction label="Zmazať tréning" question="Tréning a jeho série sa trvalo zmažú. Návrhy váh a rekordy sa prepočítajú zo zvyšnej histórie." confirm="Zmazať" disabled={busy}
        onConfirm={() => void run(async () => { await deleteSession(id, ctx); nav('/history', true) })} />

      <EditSetSheet set={editing} onClose={() => setEditing(null)} options={options} weightLabel={editRow?.prescription.implementsCount === 2 ? 'Váha na činku' : 'Váha'} busy={busy}
        hint="Po uložení sa návrhy váh, rekordy a súhrn prepočítajú z celej histórie."
        onSave={(v) => { const s = editing; if (s) void run(async () => { await updateFinishedSet(s.id, v, ctx); setEditing(null) }, 'Séria opravená, história prepočítaná') }}
        onDelete={() => { const s = editing; if (s) void run(async () => { await deleteFinishedSet(s.id, ctx); setEditing(null) }, 'Séria zmazaná, história prepočítaná') }} />

      <Sheet open={!!detailEx} onClose={() => setDetail(null)} title={detailEx?.nameSk ?? 'Cvik'}>
        {detailEx && <ExerciseView ex={detailEx} showName={false} showHistory onOpen={(x) => setDetail(x)} />}
      </Sheet>
      {msg && <Snackbar text={msg} ms={4000} onDone={() => setMsg('')} />}
    </Page>
  )
}
