// Summary after a workout (F-9, U-10, UX-19): the result leads in large numerals without a card (sets, time, volume), then the change
// against the previous time per exercise and the records, then "Nabudúce", then the meal after the workout. Sets per muscle and the
// list of sets are under "Podrobnosti" and the note under its own row: two rows with hairlines that open in place (a chevron down),
// not cards. "Hotovo" is docked above the bottom navigation.
// A workout that ended today can be taken back into progress ("Pokračovať v tréningu", reopenSession in db/repo.ts).
import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useApp } from '../../app/context'
import { nav } from '../../app/router'
import { pluralEn, tr } from '../../core/i18n'
import { CORRECTIVE_FOCUS } from '../../core/generator'
import { sessionChanges, type ExerciseChange } from '../../core/progress'
import { MUSCLE_SK, bestSetText, count, countEn, exName, fmtInt, fmtLoad, fmtNum, loadGainText, plural, setSummary } from '../../core/text'
import type { ExerciseState, SessionExercise, SetLog } from '../../core/types'
import { db } from '../../db/db'
import { endedToday, loadExerciseLogData, reopenSession } from '../../db/repo'
import { useToday } from '../../hooks/today'
import { TrendMark } from '../ExerciseHistory'
import { CompareHelp, MuscleSetsHelp, NextTimeHelp } from '../Help'
import { errorText } from '../errors'
import { Btn, Card, CardTitle, Muted, Notice, NoWrapParts, Page, Redirect, cx } from '../kit'
import { Icon } from '../icons'
import { Disclosure } from '../Section'
import { PostWorkoutCard } from '../nutrition/PostWorkoutCard'

/** A number of the result with its unit and a short label. `lead`: the largest one. */
function Result({ value, unit, label, lead }: { value: string; unit: string; label?: string; lead?: boolean }) {
  return (
    <div>
      <div className="whitespace-nowrap font-bold leading-none tabular-nums"><span className={lead ? 'text-6xl' : 'text-3xl'}>{value}</span> <span className={lead ? 'text-2xl' : 'text-lg'}>{unit}</span></div>
      {label && <div className={cx('mt-1 text-muted', lead ? 'text-base' : 'text-sm')}>{label}</div>}
    </div>
  )
}

const names = (list: ExerciseChange[]) => list.map((c) => c.name).join(', ')

export function Summary({ id }: { id: string }) {
  const { byId, rules, locations, activeSession } = useApp()
  const today = useToday()
  const session = useLiveQuery(async () => (await db.workoutSessions.get(id)) ?? null, [id], undefined)
  const items = useLiveQuery(() => db.sessionExercises.where('sessionId').equals(id).sortBy('order'), [id], [] as SessionExercise[])
  const states = useLiveQuery(async () => Object.fromEntries((await db.exerciseState.toArray()).map((s) => [s.exerciseId, s])), [], {} as Record<string, ExerciseState>)
  // rows with at least one work set in this workout (skipped exercises get no "next time" line)
  const work = useLiveQuery(async () => (await db.setLogs.where('sessionId').equals(id).sortBy('completedAt')).filter((l) => l.kind === 'work'), [id], undefined as SetLog[] | undefined)
  const mainIds = [...new Set(items.filter((i) => !i.isCorrective).map((i) => i.exerciseId))]
  const logData = useLiveQuery(() => loadExerciseLogData(mainIds), [mainIds.join(',')], null)
  const [note, setNote] = useState<string | null>(null)
  const [noteOpen, setNoteOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  // the page with its top bar while the data loads (an empty screen looks broken), and no "0 sérií" while the sets load
  if (session === undefined || !work) return <Page title={tr('Súhrn', 'Summary')}><Muted>{tr('Načítava sa…', 'Loading…')}</Muted></Page>
  // taken back into progress (here or in the history detail): the workout screen has it again
  if (session?.status === 'in_progress') return <Redirect to={`/workout/${id}`} />
  const performed = new Set(work.map((l) => l.sessionExerciseId))
  if (!session?.summary) {
    return (
      <Page title={tr('Súhrn', 'Summary')} onBack>
        <p>{tr('Tréning nemá súhrn.', 'This workout has no summary.')}</p>
        <Btn className="w-full" onClick={() => nav('/', true)}>{tr('Prejsť na Dnes', 'Go to Today')}</Btn>
      </Page>
    )
  }
  const s = session.summary
  const corrective = session.focus === CORRECTIVE_FOCUS
  const hard = Object.entries(s.hardSets).sort((a, b) => b[1] - a[1])
  const nExercises = new Set(work.map((l) => l.exerciseId)).size
  // the name stored with the row stands in for an exercise that is not in the data any more
  const nameOf = (exerciseId: string, stored: string) => { const ex = byId.get(exerciseId); return ex ? tr(stored, exName(ex)) : stored }
  const changes = (logData ? sessionChanges(id, logData.sessions, logData.items, logData.sets) : []).map((c) => ({ ...c, name: nameOf(c.exerciseId, c.name) }))
  const up = changes.filter((c) => c.entry.trend === 'up')
  const same = changes.filter((c) => c.entry.trend === 'same')
  const down = changes.filter((c) => c.entry.trend === 'down')
  const first = changes.filter((c) => !c.entry.prev)
  const gain = loadGainText(changes)
  const savedNote = (note ?? session.note ?? '').trim()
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
  // finishing can be taken back on the day the workout ended, while no other workout is in progress (the rule is in reopenSession)
  const canReopen = !activeSession && endedToday(session, today)
  /** "Pokračovať v tréningu": the workout is in progress again and its screen replaces this one, which no longer has a summary. */
  async function reopen() {
    if (busy) return
    setBusy(true); setError('')
    try { await reopenSession(id, { byId, rules, locations }); nav(`/workout/${id}`, true) } catch (e) { setError(errorText(e)) } finally { setBusy(false) }
  }

  return (
    <Page title={corrective ? tr('Korekčný blok je hotový', 'Corrective block is done') : tr('Tréning je hotový', 'Workout is done')}>
      {/* sets actually done (the per-muscle numbers in Podrobnosti are weighted and add up to more) */}
      <section aria-label={tr('Výsledok', 'Result')} className="space-y-4 pb-3 pt-2">
        {corrective
          ? <Result lead value={String(nExercises)} unit={tr(plural(nExercises, 'cvik', 'cviky', 'cvikov'), pluralEn(nExercises, 'exercise', 'exercises'))} />
          : <Result lead value={String(work.length)} unit={tr(plural(work.length, 'séria', 'série', 'sérií'), pluralEn(work.length, 'set', 'sets'))} label={tr(count(nExercises, 'cvik', 'cviky', 'cvikov'), countEn(nExercises, 'exercise', 'exercises'))} />}
        <div className="flex flex-wrap gap-x-8 gap-y-3">
          <Result value={fmtInt(s.durationMin)} unit="min" label={tr('čas tréningu', 'workout time')} />
          {!corrective && s.totalVolumeKg > 0 && <Result value={fmtInt(s.totalVolumeKg)} unit="kg" label={tr('objem', 'volume')} />}
        </div>
        {gain && <p>{gain}</p>}
      </section>

      {/* only when something can be compared (the very first time every exercise is new) */}
      {first.length < changes.length && (
        <Card>
          <div className="-mr-2 -mt-2 flex items-center justify-between gap-2"><CardTitle>{tr('Oproti minulému tréningu', 'Compared with last time')}</CardTitle><CompareHelp /></div>
          {up.length > 0 && (
            <ul className="space-y-1">
              {up.map((c) => (
                <li key={c.exerciseId} className="flex items-start gap-1">
                  <TrendMark trend="up" />
                  <span className="min-w-0"><b>{c.name}:</b> {bestSetText(c.entry.best, c.entry.implementsCount)}, {tr('minule', 'last time')} {bestSetText(c.entry.prev!, c.entry.implementsCount)}</span>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-1 space-y-0.5">
            {same.length > 0 && <Muted>{tr('Rovnako ako minule:', 'Same as last time:')} {names(same)}</Muted>}
            {down.length > 0 && <Muted>{tr('Menej ako minule:', 'Less than last time:')} {names(down)}</Muted>}
            {first.length > 0 && <Muted>{tr('Prvýkrát:', 'First time:')} {names(first)}</Muted>}
          </div>
        </Card>
      )}

      {s.prs.length > 0 && <Card><CardTitle className="mb-1">{tr('Osobné rekordy', 'Personal records')}</CardTitle><ul className="space-y-1">{s.prs.map((p) => <li key={p}>{p}</li>)}</ul></Card>}

      {next.length > 0 && (
        <Card>
          <div className="-mr-2 -mt-2 flex items-center justify-between gap-2"><CardTitle>{tr('Nabudúce', 'Next time')}</CardTitle><NextTimeHelp /></div>
          <ul className="space-y-1 text-sm">
            {next.map(({ item: i, n }) => {
              const variant = n.variantId ? byId.get(n.variantId) : undefined
              const v = variant ? exName(variant) : null
              return <li key={i.id}><b>{nameOf(i.exerciseId, i.exerciseNameSk)}:</b> {n.loadKg != null ? `${fmtLoad(n.loadKg, i.prescription.implementsCount)}, ` : ''}{n.repMin}-{n.repMax} {tr('opak.', 'reps')}{n.sets ? `, ${tr(count(n.sets, 'séria', 'série', 'sérií'), countEn(n.sets, 'set', 'sets'))}` : ''}{v ? tr(`. Skús ťažší variant: ${v}`, `. Try a harder variant: ${v}`) : ''}{n.note ? `. ${n.note}` : ''}</li>
            })}
          </ul>
          <Muted className="mt-1">{tr('Je to návrh, rozhoduješ ty.', 'This is a suggestion, you decide.')}</Muted>
        </Card>
      )}

      {/* the meal after the workout (stage N3), one compact card after what the workout itself says; never after a standalone
          corrective block. Its undo bar is lifted above the docked button. */}
      {!corrective && <div className="empty:hidden [&>[role=status]]:bottom-[calc(9rem+env(safe-area-inset-bottom))]"><PostWorkoutCard session={session} /></div>}

      {/* what is rarely needed: two rows with hairlines that open in place, not two more cards */}
      <div className="mt-6 divide-y divide-line border-y border-line">
        <Disclosure heading label={tr('Podrobnosti', 'Details')}>
          <div className="space-y-3">
            {/* a set never breaks inside ("8 kg ×" / "6"); the line wraps between sets */}
            <ul className="space-y-1 text-sm">
              {done.map((i) => <li key={i.id}><b>{nameOf(i.exerciseId, i.exerciseNameSk)}:</b> <NoWrapParts sep=", " text={work.filter((l) => l.sessionExerciseId === i.id).map((l) => (i.isCorrective ? tr('hotovo', 'done') : setSummary({ ...l, rir: null }) || '-')).join(', ')} /></li>)}
            </ul>
            {hard.length > 0 && (
              <div>
                <div className="-my-2 flex items-center justify-between gap-2"><CardTitle>{tr('Série na sval', 'Sets per muscle')}</CardTitle><MuscleSetsHelp /></div>
                <ul className="mt-1 space-y-1 text-sm">{hard.map(([m, v]) => <li key={m} className="flex justify-between"><span>{MUSCLE_SK[m] ?? m}</span><span className="tabular-nums">{fmtNum(v)}</span></li>)}</ul>
              </div>
            )}
          </div>
        </Disclosure>
        {/* the wrapper carries the hairline between the two rows, so it is as wide as the others */}
        <div>
          {noteOpen ? (
            <div className="py-3">
              <label htmlFor="summary-note" className="mb-1 block text-base font-semibold">{tr('Poznámka', 'Note')}</label>
              <textarea id="summary-note" autoFocus className="w-full scroll-mb-44" rows={3} value={note ?? session.note ?? ''} onChange={(e) => setNote(e.target.value)} onBlur={() => note != null && db.workoutSessions.update(id, { note })} />
            </div>
          ) : (
            // the same row as "Podrobnosti": pressed from edge to edge of the page, the chevron down says it opens in place
            <button type="button" onClick={() => setNoteOpen(true)} className="-mx-4 flex min-h-12 w-[calc(100%+2rem)] items-center gap-3 px-4 py-2 text-left focus-visible:-outline-offset-2 active:bg-well-press">
              <span className="min-w-0 flex-1">
                <span className="block text-base font-semibold leading-snug">{savedNote ? tr('Upraviť poznámku', 'Edit note') : tr('Pridať poznámku', 'Add note')}</span>
                {savedNote && <span className="block whitespace-pre-wrap break-words text-sm text-muted">{savedNote}</span>}
              </span>
              <Icon name="chevron-down" className="h-5 w-5 text-muted" />
            </button>
          )}
        </div>
      </div>

      {canReopen && (
        <div>
          <Btn variant="secondary" className="w-full" disabled={busy} onClick={() => void reopen()}>{corrective ? tr('Pokračovať v korekčnom bloku', 'Continue corrective block') : tr('Pokračovať v tréningu', 'Continue workout')}</Btn>
          <Muted className="mt-1">{tr('Ukončenie sa dá do konca dňa vrátiť, zapísané série ostanú.', 'Finishing can be undone until the end of the day, logged sets are kept.')}</Muted>
        </div>
      )}
      {error && <Notice tone="danger">{error}</Notice>}

      {/* room for the docked bar (in rem, so it grows with the text size) */}
      <div aria-hidden="true" className="h-[calc(3rem+env(safe-area-inset-bottom))]" />
      <div className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-20 border-t border-line bg-surface px-4 py-2">
        <div className="mx-auto max-w-xl"><Btn size="lg" className="w-full" onClick={() => nav('/', true)}>{tr('Hotovo', 'Done')}</Btn></div>
      </div>
    </Page>
  )
}
