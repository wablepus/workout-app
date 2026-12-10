// "Working out now" screen, laid out for one-handed use on a phone:
// progress by exercise and the rest timer at the top, the current exercise with its image, weight and reps in one row, the main button in a fixed bottom bar.
// Rare actions (swap, variants, skip, add) are in the ⋯ menu. Logging a set or skipping an exercise can be undone for a few seconds.
import { useEffect, useMemo, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useApp } from '../../app/context'
import { nav } from '../../app/router'
import { alternativesFor, buildPool, inheritTimeCut, prescribe, wristNote } from '../../core/generator'
import { nextInBlock, nextTarget, prefillFor, progressOf, restAfter } from '../../core/session'
import { fmtKg, fmtNum, norm, rxText } from '../../core/text'
import { loadOptions } from '../../core/weights'
import type { Exercise, Rx, SessionExercise, SetLog } from '../../core/types'
import { db } from '../../db/db'
import { abandonSession, addExerciseToSession, deleteSet, finishSession, logSet, restoreExercise, skipExercise, swapExercise, updateSet } from '../../db/repo'
import { useWakeLock } from '../../hooks/device'
import { ExerciseHero, ExerciseThumb, prefetchImages } from '../ExerciseImage'
import { ExercisePicker } from '../ExercisePicker'
import { ExerciseView } from '../ExerciseView'
import { PlanWalkthrough, type WalkEntry } from '../PlanWalkthrough'
import { Btn, Card, Chip, Muted, Notice, Redirect, Sheet, Snackbar, Stepper, cx } from '../kit'
import { Clock, Countdown, HalfStepper, HoldTimer, type NoteItem, NoteChips, ProgressSegments, RestStrip } from '../workout/parts'

type SheetKind = null | 'actions' | 'weight' | 'swap' | 'wrist' | 'add' | 'detail' | 'finish' | 'list' | 'edit'
const LOG_LOCK_MS = 800 // a second tap right after logging a set is ignored (double tap)

const range = (r: [number, number]) => (r[0] === r[1] ? `${r[0]}` : `${r[0]}-${r[1]}`)
/** Target of one set, e.g. "8-12 opak. · RIR 1-2". */
function targetText(rx: Rx): string {
  const parts: string[] = []
  if (rx.reps) parts.push(`${range(rx.reps)} opak.`)
  if (rx.hold) parts.push(`výdrž ${range(rx.hold)} s`)
  if (rx.rir) parts.push(`RIR ${range(rx.rir)}`)
  return parts.join(' · ')
}
const setText = (s: SetLog) => `${s.loadKg != null ? `${fmtNum(s.loadKg)} kg × ` : ''}${s.reps ?? (s.holdSec ? `${s.holdSec} s` : '-')}`

export function Workout({ id }: { id: string }) {
  const { byId, rules, locations, settings, limitations, prefs, exercises } = useApp()
  const session = useLiveQuery(async () => (await db.workoutSessions.get(id)) ?? null, [id], undefined)
  const items = useLiveQuery(() => db.sessionExercises.where('sessionId').equals(id).sortBy('order'), [id], undefined)
  const sets = useLiveQuery(() => db.setLogs.where('sessionId').equals(id).sortBy('completedAt'), [id], undefined)

  const [selected, setSelected] = useState<string | null>(null)
  const [load, setLoad] = useState<number | null>(null)
  const [reps, setReps] = useState(10)
  const [hold, setHold] = useState(30)
  const [rir, setRir] = useState<number | null>(null)
  const [sheet, setSheet] = useState<SheetKind>(null)
  const [detailId, setDetailId] = useState<string | null>(null)
  const [walkAt, setWalkAt] = useState<string | null>(null)
  const [editing, setEditing] = useState<SetLog | null>(null)
  const [deleteArmed, setDeleteArmed] = useState(false)
  const [discardArmed, setDiscardArmed] = useState(false)
  const [query, setQuery] = useState('')
  const [warmDone, setWarmDone] = useState(false)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [undo, setUndo] = useState<{ text: string; run: () => Promise<void> } | null>(null)
  const [restEnd, setRestEndState] = useState<number | null>(() => { const v = localStorage.getItem(`rest:${id}`); return v ? Number(v) : null })
  const [, rerender] = useState(0)
  const audio = useRef<AudioContext | null>(null)
  const busyRef = useRef(false)
  const lockUntil = useRef(0)

  useWakeLock(settings.keepScreenOn)
  // the end-of-rest sound needs an AudioContext unlocked by a tap; after a reload the first tap anywhere unlocks it
  useEffect(() => {
    if (!settings.restSound) return
    const unlock = () => { audio.current ??= new AudioContext(); void audio.current.resume() }
    window.addEventListener('pointerdown', unlock, { once: true })
    return () => window.removeEventListener('pointerdown', unlock)
  }, [settings.restSound])
  // re-render once when the rest ends (the large "next exercise" view switches back to the compact one)
  useEffect(() => {
    const ms = restEnd ? restEnd - Date.now() : 0
    if (ms <= 0) return
    const t = setTimeout(() => rerender((x) => x + 1), ms + 50)
    return () => clearTimeout(t)
  }, [restEnd])

  const location = locations.find((l) => l.id === session?.locationId)
  const next = useMemo(() => (items && sets ? nextTarget(items, sets) : null), [items, sets])
  const active = items?.find((i) => i.id === (selected ?? next?.item.id)) ?? null
  const ex: Exercise | null = active ? byId.get(active.exerciseId) ?? null : null
  const state = useLiveQuery(async () => (ex ? await db.exerciseState.get(ex.id) : undefined), [ex?.id], undefined)
  const opt = ex && location ? loadOptions(ex, location) : null
  const mine = active && sets ? sets.filter((s) => s.sessionExerciseId === active.id && s.kind === 'work') : []
  const isHold = !!active?.prescription.hold && !active.prescription.reps
  const options: (number | null)[] = opt?.weights ? (opt.includeBodyweight ? [null, ...opt.weights] : opt.weights) : []
  const showWeight = options.length > 0 && !isHold
  const sug = state ? state.byLocation?.[location?.id ?? ''] ?? state.nextSuggestion : null

  // prefill (pure logic in core/session.ts): last set of this workout, suggestion for this location, previous workout, prescription
  const mineCount = mine.length
  useEffect(() => {
    if (!active || !ex) return
    const p = prefillFor({ rx: active.prescription, lastInSession: mine[mine.length - 1] ?? null, suggestedLoad: sug?.loadKg, lastLoadKg: state?.lastLoadKg, lastReps: state?.lastReps, setIndex: mineCount, options: showWeight ? options : [], includeBodyweight: !!opt?.includeBodyweight })
    setLoad(p.load); setReps(p.reps); setHold(p.hold); setRir(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active?.id, mineCount, state?.exerciseId, location?.id])

  // images of today's exercises are downloaded in advance, so they are there in a gym without signal
  const itemIds = items?.map((i) => i.exerciseId).join(',')
  useEffect(() => { if (items && settings.showImages) prefetchImages(items.map((i) => byId.get(i.exerciseId))) }, [itemIds, settings.showImages]) // eslint-disable-line react-hooks/exhaustive-deps

  const setRestEnd = (v: number | null) => { setRestEndState(v); if (v) localStorage.setItem(`rest:${id}`, String(v)); else localStorage.removeItem(`rest:${id}`) }
  const startRest = (sec: number) => setRestEnd(sec > 0 ? Date.now() + sec * 1000 : null)
  const flash = (t: string) => { setMsg(t); setTimeout(() => setMsg(''), 3500) }
  const guard = async (fn: () => Promise<void>) => { if (busyRef.current) return; busyRef.current = true; setBusy(true); try { await fn() } catch (e) { flash(String((e as Error).message ?? e)) } finally { busyRef.current = false; setBusy(false) } }

  if (session === undefined || items === undefined || sets === undefined) return <div className="grid h-dvh place-items-center text-slate-500 dark:text-slate-400">Načítavam…</div>
  if (session === null) return <div className="p-6">Tréning sa nenašiel. <Btn onClick={() => nav('/')}>Domov</Btn></div>
  if (session.status === 'done') return <Redirect to={`/summary/${id}`} />
  if (session.status !== 'in_progress') return <Redirect to="/" />

  const prog = progressOf(items, sets)
  const live = prog.list.map((p) => p.item)
  const activeIdx = active ? live.findIndex((i) => i.id === active.id) : -1
  const isCorr = !!active?.isCorrective
  const wn = ex ? wristNote(ex, limitations) : null
  const resting = restEnd != null && Date.now() < restEnd
  const upNext = resting && mine.length === 0 // a new exercise comes after this rest: show it large
  const sourceKg = opt?.kind === 'dumbbells' || opt?.kind === 'kettlebell'
  const weightLabel = opt?.kind === 'backpack' ? 'Batoh (voliteľné)' : sourceKg && opt?.implementsCount === 2 ? 'Váha 1 činky' : sourceKg && opt?.implementsCount === 1 ? 'Váha (1 činka)' : 'Váha'

  const notes: NoteItem[] = []
  if (active && ex) {
    if (!mine.length && (active.warmupSets ?? 0) > 0) notes.push({ key: 'warm', label: 'Rozcvička', text: `Najprv ${active.warmupSets} rozcvičková séria s menšou váhou (asi 6 opakovaní so 40 až 50 % pracovnej váhy). Do záznamu sa nepočíta.`, tone: 'info', important: true })
    if (!mine.length && !state?.lastReps?.length && showWeight) notes.push({ key: 'first', label: 'Prvýkrát', text: 'Vyber váhu, s ktorou zvládneš horný okraj rozsahu pri cieľovom RIR.', tone: 'info', important: true })
    if (wn) notes.push({ key: 'wrist', label: 'Zápästie', text: wn, tone: 'warn', important: true })
    if (active.note) notes.push({ key: 'plan', label: 'Poznámka', text: active.note, tone: 'warn', important: true })
    if (sug?.note) notes.push({ key: 'sug', label: 'Návrh', text: sug.note, tone: 'info' })
    if (ex.pelvisNote) notes.push({ key: 'pelvis', label: 'Panva a trup', text: ex.pelvisNote, tone: 'info' })
    const own = prefs[ex.id]?.note
    if (own) notes.push({ key: 'own', label: 'Moja poznámka', text: own, tone: 'info' })
  }

  const done = () => {
    if (Date.now() < lockUntil.current) return
    void guard(async () => {
      if (!active) return
      if (settings.restSound) { audio.current ??= new AudioContext(); void audio.current.resume() }
      const rest = restAfter(active.id, items, sets)
      const prevSelected = selected, prevRest = restEnd
      const log = await logSet(active, {
        loadKg: showWeight ? load : null,
        reps: isCorr ? active.prescription.reps?.[0] ?? null : isHold ? null : reps,
        holdSec: isCorr ? active.prescription.hold?.[0] ?? null : isHold ? hold : null,
        rir: isCorr || isHold ? null : rir,
      })
      lockUntil.current = Date.now() + LOG_LOCK_MS
      if (selected) { const t = nextInBlock(selected, items, [...sets, log]); setSelected(t ? t.item.id : null) } // stay in the block of the manually selected exercise
      startRest(isCorr ? Math.min(30, rest) : rest)
      setUndo({ text: isCorr ? 'Zapísané' : `Séria ${log.setIndex} zapísaná`, run: async () => { await deleteSet(log.id); setSelected(prevSelected); setRestEnd(prevRest) } })
    })
  }

  const skip = (it: SessionExercise, hadSets: boolean) => guard(async () => {
    await skipExercise(it.id)
    setSheet(null); setSelected(null)
    setUndo({ text: hadSets ? 'Cvik ukončený' : 'Cvik preskočený', run: async () => { await restoreExercise(it.id); setSelected(it.id) } })
  })

  const exclude = live.map((i) => i.exerciseId)
  const altInput = location ? { exercises, location, limitations, prefs, history: [], rules } : null
  const alts = active && altInput && (sheet === 'swap' || sheet === 'wrist') ? alternativesFor(active.exerciseId, altInput, exclude).filter((a) => sheet === 'swap' || !a.ex.wrist.palmsOnFloor).slice(0, 30) : []
  const pool = location && sheet === 'add' ? buildPool(exercises, location, limitations, prefs, rules) : []
  const addList = pool.filter((p) => !exclude.includes(p.ex.id) && (!query || norm(`${p.ex.nameSk} ${p.ex.nameEn} ${p.ex.aliases.join(' ')}`).includes(norm(query)))).slice(0, 40)

  const applySwap = (e: Exercise) => guard(async () => {
    if (!active || !location) return
    const st = await db.exerciseState.get(e.id)
    let rx = prescribe(e, location, st, rules)
    if (session.timeBudgetMin != null) rx = inheritTimeCut(rx, active.prescription) // a swap must not make a time-limited workout longer
    const nid = await swapExercise(active, e, rx)
    setSheet(null); setSelected(selected ? nid : null)
  })
  const variant = (kind: 'easier' | 'harder') => {
    if (!active || !ex || !location) return
    const vid = ex.progression[kind]
    const entry = vid ? buildPool(exercises, location, limitations, prefs, rules).find((p) => p.ex.id === vid) : null
    if (!entry) { setSheet(null); flash(vid ? 'Tento variant sa na tomto mieste nedá urobiť alebo ho máš zakázaný.' : kind === 'harder' ? 'Ťažší variant tento cvik nemá.' : 'Ľahší variant tento cvik nemá.'); return }
    void applySwap(entry.ex)
  }
  const finish = () => guard(async () => {
    const s = await finishSession(id, { byId, rules, locations })
    setRestEnd(null)
    nav(`/summary/${s.id}`, true)
  })
  const discard = () => guard(async () => { await abandonSession(id); setRestEnd(null); nav('/', true) })
  const closeSheet = () => { setSheet(null); setDiscardArmed(false); setDeleteArmed(false) }
  const openWalk = (itemId: string | undefined) => { setSheet(null); setWalkAt(itemId ?? live[0]?.id ?? null) }

  const walkEntries: WalkEntry[] = live.flatMap((it) => {
    const e = byId.get(it.exerciseId)
    if (!e) return []
    const n = sets.filter((s) => s.sessionExerciseId === it.id && s.kind === 'work').length
    return [{ key: it.id, ex: e, rx: `${rxText({ ...it.prescription, loadKg: null })} · pauza ${it.prescription.restSec} s`, group: it.supersetGroup ? `Superséria ${it.supersetGroup}` : it.isCorrective ? 'Korekčný blok' : undefined, note: it.note, status: n ? `Hotové série: ${n} z ${it.prescription.sets}` : undefined }]
  })

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-xl flex-col">
      <header className="sticky top-0 z-20 bg-slate-50/95 px-4 pb-2 pt-3 backdrop-blur dark:bg-slate-950/95">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0 truncate text-sm">
            <b className="text-base">{activeIdx >= 0 ? `Cvik ${activeIdx + 1} z ${live.length}` : 'Hotovo'}</b>
            <span className="text-slate-500 dark:text-slate-400"> · <Clock since={session.startedAt} /> · {location?.name}</span>
          </div>
          <div className="flex shrink-0 gap-1">
            <Btn size="sm" variant="secondary" onClick={() => setSheet('list')}>Plán</Btn>
            <Btn size="sm" variant="secondary" onClick={() => setSheet('finish')}>Ukončiť</Btn>
          </div>
        </div>
        <ProgressSegments list={prog.list} activeId={active?.id} />
        {restEnd != null && <RestStrip restEnd={restEnd} setRestEnd={(v) => setRestEnd(v)} sound={settings.restSound} vibration={settings.restVibrate} audio={audio} />}
      </header>

      <main className="flex-1 space-y-3 px-4 pb-44 pt-1">
        {msg && <Notice tone="warn">{msg}</Notice>}
        {!prog.doneSets && (
          <Card>
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0"><b>Pred začatím</b><Muted>Pozri si cviky s obrázkami a technikou.</Muted></div>
              <Btn size="sm" variant="secondary" className="shrink-0" onClick={() => openWalk(live[0]?.id)}>Prehľad cvikov</Btn>
            </div>
            {session.warmupGeneral && !warmDone && (
              <div className="mt-3 border-t border-slate-200 pt-3 dark:border-slate-800">
                <b>Rozcvička (5 min)</b><Muted>Ľahká aktivita: chôdza, krúženie kĺbov, ľahké série prvého cviku.</Muted>
                <Btn className="mt-2 w-full" variant="secondary" onClick={() => setWarmDone(true)}>Rozcvička hotová</Btn>
              </div>
            )}
          </Card>
        )}

        {!active && <Card className="text-center"><div className="text-xl font-semibold">Všetky série sú hotové</div><Muted>Tréning ukonči tlačidlom dole.</Muted></Card>}

        {active && !ex && (
          <Card><b>{active.exerciseNameSk}</b><Muted>Tento cvik sa v databáze aplikácie nenašiel (mohol byť premenovaný).</Muted><Btn className="mt-2" variant="secondary" onClick={() => void skip(active, mine.length > 0)}>Preskočiť</Btn></Card>
        )}

        {active && ex && (
          <>
            <Card>
              {upNext ? (
                <>
                  <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-sky-700 dark:text-sky-300">Ďalej{active.supersetGroup ? ` · superséria ${active.supersetGroup}` : ''}</div>
                  <ExerciseHero ex={ex} />
                  <button type="button" className="mt-2 block text-left text-xl font-bold leading-tight" onClick={() => openWalk(active.id)}>{ex.nameSk}</button>
                  <div className="text-xs text-slate-500 dark:text-slate-400">{ex.nameEn}</div>
                </>
              ) : (
                <div className="flex items-start gap-3">
                  <ExerciseThumb ex={ex} onClick={() => openWalk(active.id)} />
                  <div className="min-w-0 flex-1">
                    {active.supersetGroup && <div className="text-xs font-semibold uppercase text-sky-700 dark:text-sky-300">Superséria {active.supersetGroup}</div>}
                    {isCorr && <div className="text-xs font-semibold uppercase text-sky-700 dark:text-sky-300">Korekčný blok</div>}
                    <button type="button" className="block text-left text-lg font-bold leading-tight" onClick={() => openWalk(active.id)}>{ex.nameSk}</button>
                    <div className="truncate text-xs text-slate-500 dark:text-slate-400">{ex.nameEn}</div>
                  </div>
                </div>
              )}
              <div className="mt-2 text-base"><b>Séria {mine.length + 1} z {active.prescription.sets}</b>{targetText(active.prescription) ? ` · ${targetText(active.prescription)}` : ''}</div>
              {state?.lastReps?.length ? <Muted>Minule: {state.lastLoadKg != null ? `${fmtKg(state.lastLoadKg)} × ` : ''}{state.lastReps.join(', ')}</Muted> : null}
              <NoteChips key={active.id} notes={notes} expanded={!mine.length} />
              {active.supersetGroup && next?.item.id === active.id && next.restSec === 0 && <Muted className="mt-1">Po tejto sérii ide hneď druhý cvik, prestávka až po ňom.</Muted>}
            </Card>

            {!isCorr && (
              <Card>
                {isHold ? (
                  <>
                    <div className="mb-1 text-xs font-medium text-slate-600 dark:text-slate-300">Výdrž (s)</div>
                    <Stepper big label="Výdrž v sekundách" value={hold} onChange={setHold} step={5} min={5} max={600} />
                    <HoldTimer onStop={setHold} />
                  </>
                ) : (
                  <div className="flex gap-3">
                    {showWeight && (
                      <HalfStepper label={weightLabel} value={load == null ? 'Bez' : fmtNum(load)} unit={load == null ? (opt?.kind === 'backpack' ? 'batohu' : 'záťaže') : 'kg'}
                        minusLabel="Nižšia váha" plusLabel="Vyššia váha" onValue={() => setSheet('weight')}
                        onMinus={() => { const i = options.indexOf(load); if (i > 0) setLoad(options[i - 1]) }}
                        onPlus={() => { const i = options.indexOf(load); if (i >= 0 && i < options.length - 1) setLoad(options[i + 1]) }} />
                    )}
                    <HalfStepper label="Opakovania" value={reps} minusLabel="Menej opakovaní" plusLabel="Viac opakovaní" onMinus={() => setReps(Math.max(0, reps - 1))} onPlus={() => setReps(Math.min(100, reps + 1))} />
                  </div>
                )}
                {!isHold && !showWeight && <Muted className="mt-1">{ex.loadType === 'bodyweight' ? 'Vlastná váha.' : 'Bez zadanej váhy (napr. odporová guma).'}</Muted>}
                {showWeight && load != null && options.indexOf(load) === options.length - 1 && <Muted className="mt-1">Toto je najťažšia váha, ktorú tu máš.{ex.progression.harder ? ' Po dosiahnutí horného okraja skús ťažší variant.' : ''}</Muted>}
                {!isHold && active.prescription.rir && (
                  <div className="mt-3">
                    <div className="mb-1 text-xs font-medium text-slate-600 dark:text-slate-300">Koľko opakovaní ešte zostalo (RIR), voliteľné</div>
                    <div className="flex gap-2">{[0, 1, 2, 3, 4].map((r) => <Chip key={r} active={rir === r} onClick={() => setRir(rir === r ? null : r)} className="flex-1 justify-center px-0">{r === 4 ? '4+' : r}</Chip>)}</div>
                  </div>
                )}
              </Card>
            )}
            {isCorr && active.prescription.hold && <Card><Muted>Výdrž {active.prescription.hold[0]} s, potom ťukni Hotovo.</Muted><Countdown key={`${active.id}-${mine.length}`} sec={active.prescription.hold[0]} sound={settings.restSound} vibration={settings.restVibrate} audio={audio} /></Card>}

            {mine.length > 0 && (
              <div className="flex flex-wrap items-center gap-2" aria-label="Hotové série">
                {mine.map((s) => (
                  <button key={s.id} type="button" className="min-h-12 rounded-xl bg-slate-100 px-3 text-sm tabular-nums active:bg-slate-200 dark:bg-slate-800 dark:active:bg-slate-700" onClick={() => { setEditing(s); setDeleteArmed(false); setSheet('edit') }} aria-label={`Upraviť sériu ${s.setIndex}`}>
                    <b>{s.setIndex}.</b> {setText(s)}{s.rir != null ? <span className="text-slate-500 dark:text-slate-400"> · RIR {s.rir}</span> : null}
                  </button>
                ))}
                <span className="text-xs text-slate-500 dark:text-slate-400">ťuknutím upravíš</span>
              </div>
            )}
          </>
        )}
      </main>

      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-slate-200 bg-white/95 px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3 backdrop-blur dark:border-slate-800 dark:bg-slate-900/95">
        <div className="mx-auto flex max-w-xl gap-2">
          {active && ex ? (
            <>
              <Btn size="xl" variant="secondary" className="h-20 w-16 shrink-0 px-0 text-3xl" aria-label="Ďalšie možnosti cviku" onClick={() => setSheet('actions')}>⋯</Btn>
              <Btn size="xl" className="h-20 flex-1 text-2xl" disabled={busy} onClick={done}>{isCorr ? '✓ Hotovo' : '✓ Séria hotová'}</Btn>
            </>
          ) : (
            <Btn size="xl" className="h-20 w-full text-2xl" onClick={() => setSheet('finish')}>Ukončiť tréning</Btn>
          )}
        </div>
      </div>

      {undo && <Snackbar text={undo.text} action="Späť" onAction={() => { const u = undo; setUndo(null); void guard(u.run) }} onDone={() => setUndo(null)} />}

      <Sheet open={sheet === 'actions'} onClose={closeSheet} title={ex?.nameSk ?? 'Možnosti cviku'}>
        {active && ex && (
          <div className="grid grid-cols-2 gap-2">
            <Btn size="lg" variant="secondary" className="col-span-2" onClick={() => openWalk(active.id)}>Ako sa robí (obrázok a technika)</Btn>
            <Btn size="lg" variant="secondary" onClick={() => variant('easier')}>Ľahší variant</Btn>
            <Btn size="lg" variant="secondary" onClick={() => variant('harder')}>Ťažší variant</Btn>
            <Btn size="lg" variant="secondary" onClick={() => setSheet('swap')}>Vymeniť cvik</Btn>
            <Btn size="lg" variant="secondary" onClick={() => setSheet('wrist')}>Bolí zápästie</Btn>
            <Btn size="lg" variant="secondary" onClick={() => void skip(active, mine.length > 0)}>{mine.length ? 'Ukončiť cvik' : 'Preskočiť cvik'}</Btn>
            <Btn size="lg" variant="secondary" onClick={() => { setQuery(''); setSheet('add') }}>Pridať cvik</Btn>
            <Btn variant="ghost" className="col-span-2" onClick={() => { setDetailId(ex.id); setSheet('detail') }}>Celý detail cviku a zdroje</Btn>
          </div>
        )}
      </Sheet>

      <Sheet open={sheet === 'weight'} onClose={closeSheet} title="Vyber váhu">
        <div className="grid grid-cols-3 gap-2">
          {options.map((w) => <Chip key={String(w)} active={w === load} className="justify-center" onClick={() => { setLoad(w); setSheet(null) }}>{w == null ? 'Bez' : fmtKg(w)}</Chip>)}
        </div>
        <Muted className="mt-2">Zobrazené sú len váhy, ktoré na tomto mieste naozaj máš (upravíš ich v nastaveniach).</Muted>
      </Sheet>

      <Sheet open={sheet === 'edit'} onClose={closeSheet} title={editing ? `Upraviť sériu ${editing.setIndex}` : 'Upraviť sériu'}>
        {editing && (
          <div className="space-y-3">
            {editing.reps != null && options.length > 0 && (
              <div className="grid grid-cols-3 gap-2">{options.map((w) => <Chip key={String(w)} active={editing.loadKg === w} className="justify-center" onClick={() => setEditing({ ...editing, loadKg: w })}>{w == null ? 'Bez' : fmtKg(w)}</Chip>)}</div>
            )}
            {editing.reps != null && <Stepper label="Opakovania" value={editing.reps} onChange={(v) => setEditing({ ...editing, reps: v })} min={0} max={100} />}
            {editing.holdSec != null && <Stepper label="Výdrž" value={editing.holdSec} onChange={(v) => setEditing({ ...editing, holdSec: v })} step={5} min={1} max={600} format={(v) => `${v} s`} />}
            {editing.reps != null && <div className="flex gap-2">{[0, 1, 2, 3, 4].map((r) => <Chip key={r} active={editing.rir === r} onClick={() => setEditing({ ...editing, rir: editing.rir === r ? null : r })} className="flex-1 justify-center px-0">{r === 4 ? '4+' : r}</Chip>)}</div>}
            <Btn size="lg" className="w-full" onClick={() => void guard(async () => { await updateSet(editing.id, { loadKg: editing.loadKg, reps: editing.reps, holdSec: editing.holdSec, rir: editing.rir }); closeSheet() })}>Uložiť</Btn>
            <Btn size="lg" variant="danger" className="w-full" onClick={() => { if (!deleteArmed) { setDeleteArmed(true); return } void guard(async () => { await deleteSet(editing.id); closeSheet() }) }}>{deleteArmed ? 'Naozaj zmazať sériu?' : 'Zmazať sériu'}</Btn>
          </div>
        )}
      </Sheet>

      <Sheet open={sheet === 'swap' || sheet === 'wrist'} onClose={closeSheet} title={sheet === 'wrist' ? 'Bolí ma zápästie' : 'Vymeniť cvik'}>
        {sheet === 'wrist' && <Notice tone="warn">Cvik ukonči a vyber náhradu bez opory o dlane. Ak bolesť pretrváva alebo sa vracia, obráť sa na fyzioterapeuta alebo lekára.</Notice>}
        {mine.length > 0 && <Muted className="mt-2">Zapísané série ostanú pri pôvodnom cviku.</Muted>}
        <div className="mt-2"><ExercisePicker list={alts} onPick={(e) => void applySwap(e)} /></div>
      </Sheet>

      <Sheet open={sheet === 'add'} onClose={closeSheet} title="Pridať cvik">
        <input className="mb-2 w-full" placeholder="Hľadať cvik" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Hľadať cvik" />
        <ExercisePicker list={addList} empty="Nič sa nenašlo." onPick={(e) => void guard(async () => { if (!location) return; const st = await db.exerciseState.get(e.id); await addExerciseToSession(id, e, prescribe(e, location, st, rules)); setSheet(null); setQuery('') })} />
      </Sheet>

      <Sheet open={sheet === 'detail'} onClose={closeSheet} title="Detail cviku">
        {detailId && byId.get(detailId) && <ExerciseView ex={byId.get(detailId)!} onOpen={(i) => setDetailId(i)} />}
      </Sheet>

      <Sheet open={sheet === 'list'} onClose={closeSheet} title="Plán tréningu">
        <Btn variant="secondary" className="mb-2 w-full" onClick={() => openWalk(active?.id)}>Prehľad cvikov s obrázkami</Btn>
        <ul className="space-y-1">
          {items.map((i) => {
            const n = sets.filter((s) => s.sessionExerciseId === i.id && s.kind === 'work').length
            const e = byId.get(i.exerciseId)
            const swapped = i.status === 'swapped', skipped = i.status === 'skipped'
            return (
              <li key={i.id} className={cx('flex items-center gap-2 rounded-xl p-1', i.id === active?.id && 'bg-sky-50 dark:bg-sky-950')}>
                <button type="button" disabled={swapped || skipped} className="flex min-h-12 min-w-0 flex-1 items-center gap-3 rounded-lg p-1 text-left active:bg-slate-100 dark:active:bg-slate-800" onClick={() => { setSelected(i.id); setSheet(null) }}>
                  {e ? <ExerciseThumb ex={e} size="sm" /> : <span className="h-14 w-14 shrink-0" />}
                  <span className="min-w-0 flex-1">
                    <span className={cx('block truncate', (swapped || skipped) && !n && 'text-slate-400 line-through')}>{i.supersetGroup ? `${i.supersetGroup}: ` : ''}{i.exerciseNameSk}</span>
                    <span className="block text-xs text-slate-500 dark:text-slate-400">{i.isCorrective ? 'korekcia · ' : ''}{swapped ? 'vymenené' : skipped ? (n ? 'ukončené' : 'preskočené') : `${n} z ${i.prescription.sets} sérií`}</span>
                  </span>
                </button>
                {skipped && <Btn size="sm" variant="secondary" onClick={() => void guard(async () => { await restoreExercise(i.id); setSelected(i.id); setSheet(null) })}>Vrátiť</Btn>}
              </li>
            )
          })}
        </ul>
      </Sheet>

      <Sheet open={sheet === 'finish'} onClose={closeSheet} title="Ukončiť tréning">
        <p className="mb-3">Hotových sérií: <b>{prog.doneSets}</b> z {prog.totalSets}.</p>
        <div className="space-y-2">
          {prog.doneSets > 0 ? <Btn size="lg" className="w-full" disabled={busy} onClick={finish}>Ukončiť a uložiť</Btn> : <Muted>Zatiaľ nie je zapísaná žiadna séria.</Muted>}
          <Btn size="lg" variant="secondary" className="w-full" onClick={closeSheet}>Pokračovať v tréningu</Btn>
          <Btn size="lg" variant="danger" className="w-full" disabled={busy} onClick={() => { if (prog.doneSets > 0 && !discardArmed) { setDiscardArmed(true); return } void discard() }}>{discardArmed ? `Naozaj zahodiť? ${prog.doneSets} sérií sa nezapočíta` : 'Zahodiť tréning'}</Btn>
        </div>
      </Sheet>

      {walkAt != null && walkEntries.length > 0 && (
        <PlanWalkthrough title="Prehľad cvikov" entries={walkEntries} start={Math.max(0, walkEntries.findIndex((w) => w.key === walkAt))} onClose={() => setWalkAt(null)}
          actions={(w) => w.key !== active?.id ? <Btn variant="secondary" className="flex-1" onClick={() => { setSelected(w.key); setWalkAt(null) }}>Robiť tento cvik teraz</Btn> : null} />
      )}
    </div>
  )
}
