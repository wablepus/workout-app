// History: the list of workouts and the detail of one (F-12, U-18, UX-19). The list is rows from edge to edge with hairlines
// between them (DESIGN.md: rows, not a feed of cards); each row carries the day and the start time, so workouts of one day differ.
// In the detail a tap on a set opens the same sheet as during the workout; after a change the suggestions, records and summaries
// are recomputed from the whole history.
// Exercise names open the exercise detail with "Moje tréningy" (F-1); "Zopakovať tréning" opens the same plan in the preview (F-2).
// A workout that ended today can be taken back into progress ("Pokračovať v tréningu", reopenSession in db/repo.ts): that is also
// the way to correct its duration when it was finished late.
import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useApp } from '../../app/context'
import { nav } from '../../app/router'
import { CORRECTIVE_FOCUS, focusLabel } from '../../core/generator'
import { count, countEn, exName, fmtDate, fmtDateTime, fmtNum, fmtRir, setSummary } from '../../core/text'
import { tr } from '../../core/i18n'
import { loadOptions } from '../../core/weights'
import type { SessionExercise, SetLog } from '../../core/types'
import { db } from '../../db/db'
import { deleteFinishedSet, deleteSession, endedToday, reopenSession, updateFinishedSet } from '../../db/repo'
import { useToday } from '../../hooks/today'
import { ExerciseView } from '../ExerciseView'
import { errorText } from '../errors'
import { Btn, Card, DangerAction, HelpButton, Muted, Notice, Page, Redirect, Sheet, Snackbar, cx } from '../kit'
import { Icon } from '../icons'
import { repeatWorkout } from '../repeatWorkout'
import { EditSetSheet } from '../workout/EditSetSheet'

/**
 * What "objem" next to a workout means (the list and the detail here, the last workout on Today). It says the same as the help of
 * the summary (ui/Help.tsx, MuscleSetsHelp) and as the code that counts it (computeSessionProgress in db/repo.ts).
 */
export function VolumeHelp() {
  return (
    <HelpButton title={tr('Objem', 'Volume')} label={tr('Čo je objem', 'What is volume')}>
      <p>{tr('Objem je váha × opakovania, sčítané za všetky pracovné série tréningu. Pri dvoch jednoručkách sa počítajú obe činky.', 'Volume is weight × reps, added up over all work sets of the workout. With two dumbbells, both are counted.')}</p>
    </HelpButton>
  )
}

/** The start time of a workout as in the title of its detail, e.g. "18:05" (local time). */
const fmtClock = (iso: string): string => { const d = new Date(iso); return `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}` }

export function History() {
  const { locations } = useApp()
  const sessions = useLiveQuery(async () => (await db.workoutSessions.toArray()).filter((s) => s.status !== 'abandoned').sort((a, b) => b.startedAt.localeCompare(a.startedAt)), [], undefined)
  const counts = useLiveQuery(async () => {
    const m: Record<string, { sets: number; exercises: Set<string> }> = {}
    for (const s of await db.setLogs.toArray()) if (s.kind === 'work') { const c = (m[s.sessionId] ??= { sets: 0, exercises: new Set() }); c.sets++; c.exercises.add(s.exerciseId) }
    return m
  }, [], undefined)
  /** The volume a row shows: none for a standalone corrective block and for a workout without a loaded set. */
  const volumeOf = (s: { focus: string; summary?: { totalVolumeKg: number } }): number => (s.focus === CORRECTIVE_FOCUS ? 0 : s.summary?.totalVolumeKg ?? 0)
  // both queries, so no row says "0 sérií" while the sets load
  const loading = sessions === undefined || counts === undefined
  return (
    // a row is one button, so the explanation of "objem" cannot sit inside it: it is in the top bar of the list
    <Page title={tr('História', 'History')} right={sessions?.some((s) => volumeOf(s) > 0) ? <VolumeHelp /> : undefined}>
      {loading && <Muted>{tr('Načítava sa…', 'Loading…')}</Muted>}
      {!loading && sessions.length === 0 && <Muted>{tr('Zatiaľ žiadny tréning. Vytvor prvý v záložke Tréning.', 'No workouts yet. Create your first one in the Workout tab.')}</Muted>}
      {!loading && sessions.length > 0 && (
        // flush under the top bar: the bar is the upper edge of the list
        <ul className="-mx-4 -mt-3 divide-y divide-line border-b border-line">
          {sessions.map((s) => {
            const c = counts[s.id]
            const corrective = s.focus === CORRECTIVE_FOCUS
            const volumeKg = volumeOf(s)
            return (
              <li key={s.id}>
                <button type="button" className="flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left focus-visible:-outline-offset-2 active:bg-well" onClick={() => nav(s.status === 'in_progress' ? `/workout/${s.id}` : `/history/${s.id}`)}>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-baseline justify-between gap-x-2">
                      <b>{fmtDate(s.startedAt)} · {fmtClock(s.startedAt)}</b>
                      <span className="text-sm text-muted">{s.status === 'in_progress' ? tr('rozpracovaný', 'in progress') : s.summary ? `${s.summary.durationMin} min` : ''}</span>
                    </span>
                    <span className="block break-words text-sm">{focusLabel(s.focus)} · {locations.find((l) => l.id === s.locationId)?.name ?? tr('archivované miesto', 'archived place')}</span>
                    <span className="block text-sm text-muted">
                      {corrective
                        ? tr(count(c?.exercises.size ?? 0, 'cvik', 'cviky', 'cvikov'), countEn(c?.exercises.size ?? 0, 'exercise', 'exercises'))
                        : `${tr(count(c?.sets ?? 0, 'séria', 'série', 'sérií'), countEn(c?.sets ?? 0, 'set', 'sets'))}${volumeKg ? tr(` · objem ${fmtNum(volumeKg)} kg`, ` · volume ${fmtNum(volumeKg)} kg`) : ''}${s.summary?.prs.length ? ` · ${tr(count(s.summary.prs.length, 'rekord', 'rekordy', 'rekordov'), countEn(s.summary.prs.length, 'record', 'records'))}` : ''}`}
                    </span>
                  </span>
                  <Icon name="chevron-right" className="h-5 w-5 text-muted" />
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </Page>
  )
}

/** One logged set as it is shown on a chip, e.g. "1. 20 kg × 8 · rezerva 2", "2. 12 opak.", "rozcvička 1. 8 kg × 6". */
const setLabel = (s: SetLog) => `${s.kind === 'warmup' ? tr('rozcvička ', 'warm-up ') : ''}${s.setIndex}. ${setSummary({ ...s, rir: null }) || '-'}`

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
  const today = useToday()
  // the page with its top bar while the workout loads (an empty screen looks broken)
  if (session === undefined) return <Page title={tr('Tréning', 'Workout')} onBack><Muted>{tr('Načítava sa…', 'Loading…')}</Muted></Page>
  if (!session) {
    return (
      <Page title={tr('Tréning', 'Workout')} onBack>
        <p>{tr('Tréning sa nenašiel.', 'The workout was not found.')}</p>
        <Btn className="w-full" onClick={() => nav('/history', true)}>{tr('Prejsť na Históriu', 'Go to History')}</Btn>
      </Page>
    )
  }
  if (session.status === 'in_progress') return <Redirect to={`/workout/${id}`} />

  const ctx = { byId, rules, locations }
  const run = async (fn: () => Promise<void>, done?: string) => {
    if (busy) return
    setBusy(true); setError('')
    try { await fn(); if (done) setMsg(done) } catch (e) { setError(errorText(e)) } finally { setBusy(false) }
  }
  const corrective = session.focus === CORRECTIVE_FOCUS
  // the name stored with the workout stays in Slovak; in English it is read from the exercise by its id
  const itemName = (it: SessionExercise): string => { const ex = byId.get(it.exerciseId); return tr(it.exerciseNameSk, ex ? exName(ex) : it.exerciseNameSk) }
  const setsOf = (it: SessionExercise) => sets.filter((s) => s.sessionExerciseId === it.id)
  const performed = items.filter((i) => setsOf(i).length > 0)
  const skipped = items.filter((i) => !setsOf(i).length && i.status !== 'swapped')
  const canRepeat = !activeSession && locations.some((l) => l.id === session.locationId)
  // finishing can be taken back on the day the workout ended, while no other workout is in progress (the rule is in reopenSession)
  const canReopen = !activeSession && endedToday(session, today)
  const volumeKg = corrective ? 0 : session.summary?.totalVolumeKg ?? 0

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
        <div className="font-medium">{focusLabel(session.focus)} · {loc?.name ?? tr('archivované miesto', 'archived place')}</div>
        {session.summary && (volumeKg ? (
          // the help button is 3rem high: the negative margin keeps the line where a plain line of text would be
          <div className="-my-2 flex items-center gap-1">
            <Muted>{session.summary.durationMin} min · {tr('objem', 'volume')} {fmtNum(volumeKg)} kg</Muted>
            <VolumeHelp />
          </div>
        ) : <Muted>{session.summary.durationMin} min</Muted>)}
        {session.summary?.prs.map((p) => <div key={p} className="flex gap-1.5 text-sm"><Icon name="star" solid className="mt-0.5 h-4 w-4" /><span>{p}</span></div>)}
        {canReopen && (
          <>
            {/* the workout screen replaces this one: Back from it leads to the list */}
            <Btn variant="secondary" className="mt-3 w-full" disabled={busy} onClick={() => void run(async () => { await reopenSession(id, ctx); nav(`/workout/${id}`, true) })}>{corrective ? tr('Pokračovať v korekčnom bloku', 'Continue corrective block') : tr('Pokračovať v tréningu', 'Continue workout')}</Btn>
            <Muted className="mt-1">{tr('Ukončenie sa dá do konca dňa vrátiť, zapísané série ostanú.', 'You can undo finishing until the end of the day; logged sets stay.')}</Muted>
          </>
        )}
        {canRepeat && <Btn variant="secondary" className="mt-3 w-full" disabled={busy} onClick={() => void run(() => repeatWorkout(id, app))}>{corrective ? tr('Zopakovať korekčný blok', 'Repeat corrective block') : tr('Zopakovať tréning', 'Repeat workout')}</Btn>}
      </Card>

      <Card>
        {performed.length === 0 && <Muted>{tr('Bez zapísaných sérií.', 'No logged sets.')}</Muted>}
        <ul className="divide-y divide-line">
          {performed.map((i) => (
            <li key={i.id} className="py-2 first:pt-0 last:pb-0">
              <div className="flex flex-wrap items-baseline gap-x-2">
                <button type="button" className="-mx-1 min-h-12 rounded-lg px-1 text-left font-semibold active:bg-well" onClick={() => setDetail(i.exerciseId)}>
                  {itemName(i)}<Icon name="chevron-right" className="ml-1 h-4 w-4 align-[-0.15em] text-muted" />
                </button>
                {i.isCorrective && <span className="text-sm font-medium text-ink">{tr('korekčný blok', 'corrective block')}</span>}
                {i.status === 'swapped' && <span className="text-sm text-muted">{tr('vymenené za iný cvik', 'swapped for another exercise')}</span>}
                {i.status === 'skipped' && <span className="text-sm text-muted">{tr('ukončené predčasne', 'finished early')}</span>}
              </div>
              <div className="mt-1 flex flex-wrap gap-2">
                {setsOf(i).map((s) => i.isCorrective ? (
                  <span key={s.id} className="flex min-h-12 items-center whitespace-nowrap rounded-xl bg-well px-3 text-sm">{s.setIndex}. {tr('hotovo', 'done')}</span>
                ) : (
                  <button key={s.id} type="button" disabled={busy} className={cx('min-h-12 whitespace-nowrap rounded-xl bg-well px-3 text-sm tabular-nums active:bg-well-press', s.kind === 'warmup' && 'text-muted')}
                    onClick={() => setEditing(s)} aria-label={tr(`Upraviť sériu ${s.setIndex}: ${setSummary(s)}`, `Edit set ${s.setIndex}: ${setSummary(s)}`)}>
                    {setLabel(s)}{s.rir != null && <span className="text-muted"> · {tr('rezerva', 'reserve')} {fmtRir(s.rir)}</span>}
                  </button>
                ))}
              </div>
            </li>
          ))}
        </ul>
        {skipped.length > 0 && <p className="mt-2 border-t border-line pt-2 text-sm text-muted">{tr('Preskočené:', 'Skipped:')} {skipped.map(itemName).join(', ')}</p>}
        {performed.some((i) => !i.isCorrective) && <Muted className="mt-2">{tr('Ťuknutím na sériu ju opravíš.', 'Tap a set to correct it.')}</Muted>}
      </Card>

      <Card>
        <label htmlFor="session-note" className="mb-1 block text-base font-semibold">{tr('Poznámka k tréningu', 'Workout note')}</label>
        <textarea id="session-note" className="w-full" rows={3} value={note ?? session.note ?? ''} onChange={(e) => setNote(e.target.value)}
          onBlur={() => { if (note != null && note !== (session.note ?? '')) void run(() => db.workoutSessions.update(id, { note, updatedAt: new Date().toISOString() }).then(() => undefined), tr('Poznámka uložená', 'Note saved')) }} />
      </Card>

      <DangerAction label={tr('Zmazať tréning', 'Delete workout')} question={tr('Tréning a jeho série sa trvalo zmažú. Návrhy váh a rekordy sa prepočítajú zo zvyšnej histórie.', 'The workout and its sets are deleted for good. Weight suggestions and records are recalculated from the remaining history.')} confirm={tr('Zmazať', 'Delete')} disabled={busy}
        onConfirm={() => void run(async () => { await deleteSession(id, ctx); nav('/history', true) })} />

      <EditSetSheet set={editing} onClose={() => setEditing(null)} options={options} weightLabel={editRow?.prescription.implementsCount === 2 ? tr('Váha na činku', 'Weight per dumbbell') : tr('Váha', 'Weight')} busy={busy}
        hint={tr('Po uložení sa návrhy váh, rekordy a súhrn prepočítajú z celej histórie.', 'After saving, weight suggestions, records and the summary are recalculated from the whole history.')}
        onSave={(v) => { const s = editing; if (s) void run(async () => { await updateFinishedSet(s.id, v, ctx); setEditing(null) }, tr('Séria opravená, história prepočítaná', 'Set corrected, history recalculated')) }}
        onDelete={() => { const s = editing; if (s) void run(async () => { await deleteFinishedSet(s.id, ctx); setEditing(null) }, tr('Séria zmazaná, história prepočítaná', 'Set deleted, history recalculated')) }} />

      <Sheet open={!!detailEx} onClose={() => setDetail(null)} title={detailEx ? exName(detailEx) : tr('Cvik', 'Exercise')}>
        {detailEx && <ExerciseView ex={detailEx} showName={false} showHistory onOpen={(x) => setDetail(x)} />}
      </Sheet>
      {msg && <Snackbar text={msg} ms={4000} onDone={() => setMsg('')} />}
    </Page>
  )
}
