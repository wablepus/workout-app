// "Working out now" screen, laid out for one-handed use on a phone:
// progress in the dark top bar; the current exercise with its target; its sets as one table (done, current with the inputs, to come)
// with the loaded bar drawn under the current set; notes under the table;
// the main button (which shows what will be logged) in a fixed bottom panel within thumb reach, with at most one status layer above it:
// the rest strip, which also carries the confirmation and its undo, or a snackbar when there is no rest. An error of a failed action
// is not such a status: it stays above the panel until it is closed or the next action starts.
// What has to be done first comes first: the general warm-up leads the screen until it is marked done, the warm-up sets of an
// exercise are the first rows of its table, and inside a superset the panel says "Hneď A2" where the rest stands otherwise.
// Rare actions (swap with the easier and the harder variant, skip, add) are in the "more" menu, which starts with "Plán" and
// "Ukončiť" of the top bar, within thumb reach. Logging a set, skipping, swapping and adding an exercise can be undone for a few seconds.
// An exercise whose prescribed sets are all logged (opened from the plan) shows only its done sets and the main button leads on
// to the next exercise (core/session.ts exerciseStep); one more set is a separate, explicit action.
// For a keyboard and a screen reader: the name of the exercise is the heading of the screen, the set table has its own, the bottom
// panel is a named region, and a skip link (the first stop, shown on focus) leads to the main button past the controls in between.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useApp } from '../../app/context'
import { nav } from '../../app/router'
import { WRIST_LOAD_LABEL, buildPool, inheritTimeCut, prescribe, swapOptions, wristAlternatives, wristLoad, wristNote, wristPainAdvice, type PoolEntry, type VariantKind } from '../../core/generator'
import { STALE_HOURS, chainedNext, exerciseAfterSet, exerciseStep, isStale, logLocked, needsLoadChoice, nextInBlock, nextTarget, planPosition, prefillFor, progressOf, restAfter, roundRestSec, showsLastTime, supersetBadge, type PrefillInput } from '../../core/session'
import { tr } from '../../core/i18n'
import { count, countEn, exName, firstLoadRule, fmtKg, fmtNum, fmtRange, fmtRir, fromCount, lastTimeText, loadingParts, loadingShort, matchesWords, noLoadText, plural, rxFacts, setLoggedText, setSummary, setTargetParts, setsDoneText, setsLeftText, setsOfText, swapHint, todayStr, warmupCells, warmupText } from '../../core/text'
import { loadOptions, loadingFor, warmupLoads } from '../../core/weights'
import type { Exercise, SessionExercise, SetLog } from '../../core/types'
import { db } from '../../db/db'
import { abandonSession, addExerciseToSession, closeStaleSession, deleteSet, finishSession, logSet, removeEmptyExercise, restoreExercise, revertSwap, savePref, skipExercise, swapExercise, updateSet } from '../../db/repo'
import { useWakeLock } from '../../hooks/device'
import { ExerciseHero, ExerciseThumb, prefetchImages } from '../ExerciseImage'
import { ExercisePicker } from '../ExercisePicker'
import { ExerciseView } from '../ExerciseView'
import { PlanWalkthrough, type WalkEntry } from '../PlanWalkthrough'
import { RirHelp } from '../Help'
import { errorText } from '../errors'
import { Icon } from '../icons'
import { Band, Btn, Card, Chip, DangerAction, ListRow, Muted, Notice, Redirect, Sheet, Snackbar, UNDO_MS, cx } from '../kit'
import { walkedKey, warmKey } from '../workout/keys'
import { EditSetSheet } from '../workout/EditSetSheet'
import { ActionGroup, Clock, Countdown, HideExercise, HoldIntervals, HoldTimer, type NoteItem, NoteChips, ProgressSegments, RestStrip, SupersetBadge } from '../workout/parts'
import { type ActiveCell, type DoneSet, Mark, PlateAxis, PlateMarks, type SetCol, SetTable, type WarmupRows } from '../workout/SetTable'

type SheetKind = null | 'actions' | 'weight' | 'reps' | 'swap' | 'wrist' | 'add' | 'detail' | 'finish' | 'list' | 'edit' | 'note'
const REPS_GRID = 30 // the reps picker shows 1-30 first, "more" up to REPS_MAX
// how much of the name of the exercise is visible under the top bar: the steps the observer reports, dense near "all of it"
const NAME_CUT_STEPS = [0, 0.5, 0.8, 0.9, 0.95, 0.98, 1]
// the easier and the harder variant in the list of "Vymeniť cvik"
const VARIANT_LABEL: Record<VariantKind, string> = { easier: tr('Ľahší variant', 'Easier variant'), harder: tr('Ťažší variant', 'Harder variant') }
const REPS_MIN = 1 // a set has at least one repetition
const REPS_MAX = 100
const HOLD_MIN_SEC = 5, HOLD_MAX_SEC = 600, HOLD_STEP_SEC = 5
const FLASH_MS = 5000
const MAIN_ACTION_ID = 'workout-main-action' // the main button of the bottom panel: the skip link moves the focus to it

export function Workout({ id }: { id: string }) {
  const { byId, rules, locations, settings, limitations, prefs, exercises } = useApp()
  const session = useLiveQuery(async () => (await db.workoutSessions.get(id)) ?? null, [id], undefined)
  const items = useLiveQuery(() => db.sessionExercises.where('sessionId').equals(id).sortBy('order'), [id], undefined)
  const sets = useLiveQuery(() => db.setLogs.where('sessionId').equals(id).sortBy('completedAt'), [id], undefined)

  const [selected, setSelected] = useState<string | null>(null)
  const [load, setLoad] = useState<number | null>(null)
  // the weight the person picked for an exercise without history (key: the row and its exercise); it survives an undone first set
  const [picked, setPicked] = useState<{ key: string; kg: number | null } | null>(null)
  // the inputs of a set whose logging was undone (key: the row and its exercise, count: its work sets before that set): they go
  // back into the inputs in place of the prefill, until the next set is logged
  const undone = useRef<{ key: string; count: number; load: number | null; reps: number; hold: number; rir: number | null } | null>(null)
  const [reps, setReps] = useState(10)
  const [hold, setHold] = useState(30)
  const [rir, setRir] = useState<number | null>(null)
  const [sheet, setSheet] = useState<SheetKind>(null)
  const [discardAsk, setDiscardAsk] = useState(false) // "Zahodiť tréning?" is shown: the other finish actions are hidden
  const [detailId, setDetailId] = useState<string | null>(null)
  const [walkAt, setWalkAt] = useState<string | null>(null)
  const [walked, setWalked] = useState(() => !!localStorage.getItem(walkedKey(id)))
  const [editing, setEditing] = useState<SetLog | null>(null)
  const [noteDraft, setNoteDraft] = useState('')
  // the exercise card can scroll under the top bar when the inputs come into view: once the bar cuts the name, the header names the exercise
  const [nameHidden, setNameHidden] = useState(false)
  const nameRef = useRef<HTMLButtonElement | null>(null)
  const headerRef = useRef<HTMLElement | null>(null)
  const [repsMore, setRepsMore] = useState(false)
  const [query, setQuery] = useState('')
  const [warmDone, setWarmDone] = useState(() => !!localStorage.getItem(warmKey(id)))
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  // what a failed action said: unlike a status it does not time out, it stays until it is closed or the next action starts
  const [error, setError] = useState('')
  // the exercise (row id) the person asked one more set for, beyond its prescription
  const [extraFor, setExtraFor] = useState<string | null>(null)
  const [undo, setUndo] = useState<{ text: string; run: () => Promise<void> } | null>(null)
  const [restEnd, setRestEndState] = useState<number | null>(() => { const v = localStorage.getItem(`rest:${id}`); return v ? Number(v) : null })
  // number of work sets the current rest belongs to: the rest starts before the set is in the database, and until it is
  // the just-finished exercise must not be shown as the "next" one
  const [restSets, setRestSets] = useState<number | null>(null)
  const [barH, setBarH] = useState(0)
  const [, rerender] = useState(0)
  const audio = useRef<AudioContext | null>(null)
  const busyRef = useRef(false)
  const lock = useRef<{ at: number; brief: boolean } | null>(null) // when the main button last logged something (logLocked in core/session.ts)
  const observer = useRef<ResizeObserver | null>(null)
  const inputsRef = useRef<HTMLDivElement | null>(null)
  const weightGrid = useRef<HTMLDivElement | null>(null)
  // the bottom panel grows with the rest strip and messages; the content gets the same space at the bottom, so nothing hides behind it
  const barRef = useCallback((el: HTMLDivElement | null) => {
    observer.current?.disconnect()
    observer.current = null
    if (!el || typeof ResizeObserver === 'undefined') return
    observer.current = new ResizeObserver(() => setBarH(el.offsetHeight))
    observer.current.observe(el)
  }, [])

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
  // the time of the messages is measured here, not in the element that shows them: that one can change from the snackbar to the rest strip
  useEffect(() => { if (!undo) return; const t = setTimeout(() => setUndo(null), UNDO_MS); return () => clearTimeout(t) }, [undo])
  useEffect(() => { if (!msg) return; const t = setTimeout(() => setMsg(''), FLASH_MS); return () => clearTimeout(t) }, [msg])

  const location = locations.find((l) => l.id === session?.locationId)
  const next = useMemo(() => (items && sets ? nextTarget(items, sets) : null), [items, sets])
  // a selection that no longer exists (e.g. an undone added exercise) falls back to the plan order
  const active = items?.find((i) => i.id === selected) ?? items?.find((i) => i.id === next?.item.id) ?? null
  const ex: Exercise | null = active ? byId.get(active.exerciseId) ?? null : null
  // the query keeps its previous result until the new one is ready: a state of another exercise must not fill in the inputs
  const stateRow = useLiveQuery(async () => (ex ? await db.exerciseState.get(ex.id) : undefined), [ex?.id], undefined)
  const state = stateRow?.exerciseId === ex?.id ? stateRow : undefined
  const opt = ex && location ? loadOptions(ex, location) : null
  const mine = active && sets ? sets.filter((s) => s.sessionExerciseId === active.id && s.kind === 'work') : []
  const isHold = !!active?.prescription.hold && !active.prescription.reps
  const options: (number | null)[] = opt?.weights ? (opt.includeBodyweight ? [null, ...opt.weights] : opt.weights) : []
  const showWeight = options.length > 0 && !isHold
  const sug = state ? state.byLocation?.[location?.id ?? ''] ?? state.nextSuggestion : null
  // how to load the weight (plate-loaded dumbbells, barbell): the line stays for every weight of such an exercise, so nothing moves
  const loadingOf = (kg: number | null) => (ex && location ? loadingFor(ex, location, kg) : null)
  const hasLoading = showWeight && options.some((w) => loadingOf(w) != null)

  // prefill (pure logic in core/session.ts): last set of this workout, suggestion for this location, previous workout, prescription
  const mineCount = mine.length
  const pickKey = active ? `${active.id}:${active.exerciseId}` : ''
  const chose = !!picked && picked.key === pickKey // a choice made in the picker, "no load" included, or the load of a logged set
  const prefill: PrefillInput | null = active && ex ? { rx: active.prescription, lastInSession: mine[mine.length - 1] ?? null, suggestedLoad: sug?.loadKg, lastLoadKg: state?.lastLoadKg, lastReps: state?.lastReps, chosenLoad: chose ? picked.kg : null, loadChosen: chose, setIndex: mineCount, options: showWeight ? options : [], includeBodyweight: !!opt?.includeBodyweight } : null
  // nothing is known about the weight yet: the main button opens the picker instead of logging a weight nobody chose
  const pickLoad = !!(ex && prefill && !active?.isCorrective && needsLoadChoice(ex, prefill))
  useEffect(() => {
    if (!prefill) return
    // an undone set gives its values back: the person had set them, the prefill would drop them
    const u = undone.current
    if (u && u.key === pickKey && u.count === mineCount) { setLoad(u.load); setReps(u.reps); setHold(u.hold); setRir(u.rir); return }
    const p = prefillFor(prefill, ex ?? undefined)
    setLoad(p.load); setReps(p.reps); setHold(p.hold); setRir(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active?.id, active?.exerciseId, mineCount, state?.exerciseId, location?.id]) // exerciseId: a swap in place keeps the row id

  // the general warm-up is the first step of the workout: until it is marked done or a set is logged, its card leads the screen
  const warmFirst = !warmDone && !!session?.warmupGeneral && !!sets && !sets.some((s) => s.kind === 'work')
  // a new exercise (or the end of the large "next" view): the inputs and the reserve row must be on screen above the bottom panel,
  // also with the largest text; scroll-margin keeps them clear of the sticky header and the panel
  const upNextNow = restEnd != null && Date.now() < restEnd && mine.length === 0
  useEffect(() => {
    // during a rest the large picture of the next exercise has the screen, before the first set the warm-up card at the top has it:
    // the inputs come into view when the rest ends or the warm-up is done
    if (!active?.id || !barH || upNextNow || warmFirst) return
    const t = setTimeout(() => inputsRef.current?.scrollIntoView({ block: 'nearest' }), 50)
    return () => clearTimeout(t)
  }, [active?.id, upNextNow, barH > 0, warmFirst]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const el = nameRef.current
    if (!el || typeof IntersectionObserver === 'undefined') return
    const top = headerRef.current?.offsetHeight ?? 0
    // the header names the exercise from the first line of the name that the bar cuts, not only once the whole name is gone. The
    // heights are compared with a pixel to spare: a name at a fractional position never reports that all of it is visible
    const io = new IntersectionObserver(([e]) => setNameHidden(e.intersectionRect.height < e.boundingClientRect.height - 1), { rootMargin: `-${top}px 0px 0px 0px`, threshold: NAME_CUT_STEPS })
    io.observe(el)
    return () => io.disconnect()
  }) // re-observed on every render: the card and the header height change with the exercise and the text size
  // weight picker: the current weight is in the middle of the list, not somewhere below
  useEffect(() => {
    if (sheet !== 'weight') return
    const t = setTimeout(() => (weightGrid.current?.querySelector('[aria-pressed="true"]') as HTMLElement | null)?.scrollIntoView({ block: 'center' }), 30)
    return () => clearTimeout(t)
  }, [sheet])

  // images of today's exercises are downloaded in advance, so they are there in a gym without signal
  const itemIds = items?.map((i) => i.exerciseId).join(',')
  useEffect(() => { if (items && settings.showImages) prefetchImages(items.map((i) => byId.get(i.exerciseId))) }, [itemIds, settings.showImages]) // eslint-disable-line react-hooks/exhaustive-deps

  const setRestEnd = (v: number | null) => { setRestEndState(v); if (v) localStorage.setItem(`rest:${id}`, String(v)); else localStorage.removeItem(`rest:${id}`) }
  const startRest = (sec: number) => setRestEnd(sec > 0 ? Date.now() + sec * 1000 : null)
  const flash = (t: string) => setMsg(t)
  const guard = async (fn: () => Promise<void>) => { if (busyRef.current) return; busyRef.current = true; setBusy(true); setError(''); try { await fn() } catch (e) { setError(errorText(e)) } finally { busyRef.current = false; setBusy(false) } }

  if (session === undefined || items === undefined || sets === undefined) return <div className="grid h-dvh place-items-center text-muted">{tr('Načítava sa…', 'Loading…')}</div>
  if (session === null) return <div className="p-6">{tr('Tréning sa nenašiel.', 'The workout was not found.')} <Btn onClick={() => nav('/')}>{tr('Dnes', 'Today')}</Btn></div>
  if (session.status === 'done') return <Redirect to={`/summary/${id}`} />
  if (session.status !== 'in_progress') return <Redirect to="/" />

  // the stored copy of the name stands in for an exercise that is not in the data any more
  const nameOf = (i: SessionExercise): string => { const e = byId.get(i.exerciseId); return e ? exName(e) : i.exerciseNameSk }
  const prog = progressOf(items, sets)
  const setsLeft = prog.totalSets - prog.doneSets
  // the last set is hours old: the finish sheet leads with finishing at its time (the same limit as on Dnes)
  const lastSetAt = sets.reduce<string | null>((max, s) => (max == null || s.completedAt > max ? s.completedAt : max), null)
  const staleEnd = lastSetAt != null && isStale(lastSetAt, Date.now())
  // finishing can be taken back from the summary only on the day the workout ended (reopenSession in db/repo.ts): with an end at
  // the time of a set from an earlier day that is no longer true, so the sheet does not promise it
  const endsToday = !staleEnd || (lastSetAt != null && todayStr(new Date(lastSetAt)) === todayStr())
  const live = prog.list.map((p) => p.item)
  const pos = planPosition(items, active?.id)
  const isCorr = !!active?.isCorrective
  const wn = ex ? wristNote(ex, limitations) : null
  const workCount = sets.filter((s) => s.kind === 'work').length
  const resting = restEnd != null && Date.now() < restEnd
  const upNext = resting && mine.length === 0 && (restSets == null || workCount >= restSets) // a new exercise comes after this rest: show it large
  const sourceKg = opt?.kind === 'dumbbells' || opt?.kind === 'kettlebell'
  // two dumbbells: the weight is per dumbbell, said the same way everywhere ("na činku")
  const weightLabel = opt?.kind === 'backpack' ? tr('Batoh (voliteľné)', 'Backpack (optional)') : sourceKg && opt?.implementsCount === 2 ? tr('Váha na činku', 'Weight per dumbbell') : tr('Váha', 'Weight')
  const noLoad = noLoadText(opt?.kind === 'backpack')
  const implementsCount = active?.prescription.implementsCount ?? null
  // the previous time, always with units; a load that is optional here and was left out is named ("bez záťaže")
  const lastTime = state?.lastReps?.length ? lastTimeText({ loadKg: state.lastLoadKg, values: state.lastReps, implementsCount, noLoad: showWeight && options.includes(null) ? noLoad : null }) : ''
  // the prescribed sets are all logged: the main button leads on instead of offering one more set
  const step = active && ex ? exerciseStep(active, items, sets, extraFor === active.id) : null
  const complete = !!step && step.kind !== 'log'
  const nextName = step?.kind === 'next' ? nameOf(step.item) : ''
  const extraSet = !!active && !isCorr && extraFor === active.id && mine.length >= active.prescription.sets
  const badge = active ? supersetBadge(items, active) : null
  const then = active && !complete ? chainedNext(active.id, items, sets) : null // superset: the exercise that follows this set right away
  const lastWork = [...sets].reverse().find((s) => s.kind === 'work')
  // superset: the previous set led straight into this exercise ("Hneď A2")
  const chainNow = !!(active && lastWork && lastWork.sessionExerciseId !== active.id && chainedNext(lastWork.sessionExerciseId, items, sets.filter((s) => s !== lastWork))?.id === active.id)
  const chainStrip = chainNow && !!badge && restEnd == null // shown in the bottom panel; a running rest has the place first
  const summary = !active || !ex || isCorr || pickLoad || complete ? '' : setSummary({ loadKg: showWeight ? load : null, reps: isHold ? null : reps, holdSec: isHold ? hold : null, rir: isHold ? null : rir })
  const showWalkIntro = !prog.doneSets && !walked

  // warm-up sets of the exercise, until its first set is logged: the first rows of the set table, shown and never logged. With a
  // chosen work weight they get weights the location has (rules.json warmupSpecific, R04); until then one sentence says what to do
  const nWarm = active && ex && !mine.length ? active.warmupSets ?? 0 : 0
  const warmSets = nWarm > 0 && showWeight && load != null && !pickLoad ? warmupLoads(load, options.filter((o): o is number => o != null), nWarm, rules.warmupSpecific) : []
  const warmup: WarmupRows | undefined = !nWarm ? undefined : warmSets.length
    ? { rows: warmupCells(warmSets).map((cells, i) => ({ cells, label: tr(`Rozcvičková séria: ${warmupText([warmSets[i]])}`, `Warm-up set: ${warmupText([warmSets[i]])}`) })), note: tr('rozcvička, do záznamu sa nepočíta', 'warm-up, not counted in the log') }
    : { rows: [], note: tr(`Najprv ${count(nWarm, 'rozcvičková séria', 'rozcvičkové série', 'rozcvičkových sérií')} s menšou váhou (asi 6 opakovaní so 40 až 50 % pracovnej váhy). Do záznamu sa ${nWarm > 1 ? 'nepočítajú' : 'nepočíta'}.`, `First do ${countEn(nWarm, 'warm-up set', 'warm-up sets')} with a lighter weight (about 6 reps at 40 to 50% of the work weight). ${nWarm > 1 ? 'They do' : 'It does'} not count in the log.`) }

  // the most important note first: only that one is written out on the first set, the rest are chips
  const notes: NoteItem[] = []
  if (active && ex) {
    if (wn) notes.push({ key: 'wrist', label: tr('Zápästie', 'Wrist'), text: wn, tone: 'warn', important: true })
    if (active.note) notes.push({ key: 'plan', label: tr('Poznámka', 'Note'), text: active.note, tone: 'warn', important: true })
    if (sug?.note) notes.push({ key: 'sug', label: tr('Návrh', 'Suggestion'), text: sug.note, tone: 'info' })
    if (ex.pelvisNote) notes.push({ key: 'pelvis', label: tr('Panva a trup', 'Pelvis and core'), text: ex.pelvisNote, tone: 'info' })
    const own = prefs[ex.id]?.note
    if (own) notes.push({ key: 'own', label: tr('Moja poznámka', 'My note'), text: own, tone: 'info' })
  }

  const done = () => {
    if (lock.current && logLocked(lock.current.at, Date.now(), lock.current.brief)) return
    if (pickLoad) { setSheet('weight'); return }
    void guard(async () => {
      if (!active) return
      if (settings.restSound) { audio.current ??= new AudioContext(); void audio.current.resume() }
      const rest = restAfter(active.id, items, sets)
      const thenBadge = then ? supersetBadge(items, then) : null
      const prevSelected = selected, prevRest = restEnd, prevRestSets = restSets
      // what the person had set for this set: an undo puts it back into the inputs (a corrective item has no inputs)
      const inputs = isCorr ? null : { key: pickKey, count: mine.length, load, reps, hold, rir }
      undone.current = null // a new set is being logged: the inputs follow it, not a set undone earlier
      // the rest strip appears right away (its Preskočiť must work immediately), not after the database write
      setRestSets(workCount + 1)
      startRest(isCorr ? Math.min(30, rest) : rest)
      let log: SetLog
      try {
        log = await logSet(active, {
          loadKg: showWeight ? load : null,
          reps: isCorr ? active.prescription.reps?.[0] ?? null : isHold ? null : reps,
          holdSec: isCorr ? active.prescription.hold?.[0] ?? null : isHold ? hold : null,
          rir: isCorr || isHold ? null : rir,
        })
      } catch (e) { setRestEnd(prevRest); setRestSets(prevRestSets); throw e }
      lock.current = { at: Date.now(), brief: isCorr } // the items of the corrective block are ticked off one after another
      setPicked({ key: pickKey, kg: log.loadKg })
      const after = [...sets, log]
      if (selected) { const t = nextInBlock(selected, items, after); setSelected(t ? t.item.id : null) } // stay in the block of the manually selected exercise
      setExtraFor(null) // the one extra set is logged
      // the screen moves to another exercise (the last set of this one, also back to one left unfinished): the status names it.
      // Inside a superset the bottom panel says what comes right away ("Hneď A2"), so the status only confirms the set
      const moved = thenBadge ? null : exerciseAfterSet(active, selected, items, after)
      const nextName = moved ? nameOf(moved) : null
      setUndo({ text: setLoggedText({ setIndex: log.setIndex, corrective: isCorr, nextName }), run: async () => {
        undone.current = inputs
        try { await deleteSet(log.id) } catch (e) { undone.current = null; throw e }
        setSelected(prevSelected); setRestEnd(prevRest); setRestSets(prevRestSets)
        flash(isCorr ? tr('Zápis vrátený', 'Log entry undone') : tr(`Séria ${log.setIndex} vrátená`, `Set ${log.setIndex} undone`)) // an undo by a slip of the thumb must not pass unnoticed
      } })
    })
  }
  /** The prescription of the exercise on screen is logged: on to the first exercise in plan order that has a set left. */
  const goNext = () => {
    lock.current = { at: Date.now(), brief: true } // the button turns into "Séria hotová" in the same place: a double tap must not log a set
    setExtraFor(null); setSelected(null)
  }
  /** Opens an exercise chosen by the person (the plan, the walkthrough). */
  const select = (itemId: string) => { setExtraFor(null); setSelected(itemId) }

  const skip = (it: SessionExercise, hadSets: boolean) => guard(async () => {
    await skipExercise(it.id)
    setSheet(null); setSelected(null)
    setUndo({ text: hadSets ? tr('Cvik ukončený', 'Exercise finished') : tr('Cvik preskočený', 'Exercise skipped'), run: async () => { await restoreExercise(it.id); setSelected(it.id) } })
  })

  const exclude = live.map((i) => i.exerciseId)
  const sensitiveWrist = !!session.sensitiveWrist // "Dnes citlivé zápästie": swaps, variants and added exercises keep the filter
  const altInput = location ? { exercises, location, limitations, prefs, history: [], rules, sensitiveWrist } : null
  // "Vymeniť cvik": the easier and the harder variant lead the list, the other substitutes follow (core/generator.ts swapOptions)
  const swap = active && altInput && sheet === 'swap' ? swapOptions(active.exerciseId, altInput, exclude) : null
  // after wrist pain: from no wrist load to the most, never palms on the floor (R08)
  const alts: PoolEntry[] = swap ? swap.options.slice(0, 30) : active && altInput && sheet === 'wrist' ? wristAlternatives(active.exerciseId, altInput, exclude).slice(0, 30) : []
  const variantTag = (e: Exercise) => { const v = swap?.options.find((o) => o.ex.id === e.id)?.variant; return v ? VARIANT_LABEL[v] : null }
  const pool = location && sheet === 'add' ? buildPool(exercises, location, limitations, prefs, rules, { sensitiveWrist }) : []
  const addList = pool.filter((p) => !exclude.includes(p.ex.id) && matchesWords(`${p.ex.nameSk} ${p.ex.nameEn} ${p.ex.aliases.join(' ')}`, query)).slice(0, 40)

  const applySwap = (e: Exercise) => guard(async () => {
    if (!active || !location) return
    const before = active, prevSelected = selected
    const st = await db.exerciseState.get(e.id)
    let rx = prescribe(e, location, st, rules)
    if (session.timeBudgetMin != null) rx = inheritTimeCut(rx, active.prescription) // a swap must not make a time-limited workout longer
    const nid = await swapExercise(active, e, rx)
    setSheet(null); setSelected(selected ? nid : null)
    setUndo({ text: tr(`Vymenené za ${e.nameSk}`, `Swapped for ${exName(e)}`), run: async () => {
      if (await revertSwap(before, nid)) setSelected(prevSelected)
      else flash(tr('Na novom cviku už je zapísaná séria, výmena sa nedá vrátiť.', 'The new exercise already has a logged set, the swap cannot be undone.'))
    } })
  })
  const addExercise = (e: Exercise) => guard(async () => {
    if (!location) return
    const st = await db.exerciseState.get(e.id)
    const nid = await addExerciseToSession(id, e, prescribe(e, location, st, rules))
    setSheet(null); setQuery('')
    setUndo({ text: tr(`Pridaný cvik: ${e.nameSk}`, `Exercise added: ${exName(e)}`), run: async () => {
      if (await removeEmptyExercise(nid)) setSelected((s) => (s === nid ? null : s))
      else flash(tr('Pridaný cvik už má zapísanú sériu, ostáva v tréningu.', 'The added exercise already has a logged set, it stays in the workout.'))
    } })
  })
  const forget = () => { setRestEnd(null); localStorage.removeItem(walkedKey(id)); localStorage.removeItem(warmKey(id)) }
  const finish = () => guard(async () => {
    const s = await finishSession(id, { byId, rules, locations })
    forget()
    nav(`/summary/${s.id}`, true)
  })
  // a workout left open for hours: finished at the time of its last set, so its duration is that of the training
  const finishAtLastSet = () => guard(async () => {
    const how = await closeStaleSession(id, { byId, rules, locations })
    forget()
    nav(how === 'finished' ? `/summary/${id}` : '/', true)
  })
  const discard = () => guard(async () => { await abandonSession(id); forget(); nav('/', true) })
  const closeSheet = () => { setSheet(null); setDiscardAsk(false) }
  const markWalked = () => { if (walked) return; setWalked(true); localStorage.setItem(walkedKey(id), '1') }
  const markWarm = () => { setWarmDone(true); localStorage.setItem(warmKey(id), '1') }
  const openWalk = (itemId: string | undefined) => { setSheet(null); markWalked(); setWalkAt(itemId ?? live[0]?.id ?? null) }
  const stepLoad = (d: -1 | 1) => pickLoad ? setSheet('weight') : setLoad((l) => { const i = options.indexOf(l); return i >= 0 && options[i + d] !== undefined ? options[i + d] : l })
  // - / + at the lightest or the heaviest weight do nothing, so they say so; before a weight is chosen both open the picker
  const loadAt = pickLoad ? -1 : options.indexOf(load)

  const walkEntries: WalkEntry[] = live.flatMap((it) => {
    const e = byId.get(it.exerciseId)
    if (!e) return []
    const n = sets.filter((s) => s.sessionExerciseId === it.id && s.kind === 'work').length
    const rest = it.supersetGroup ? { sec: roundRestSec(live.filter((o) => o.supersetGroup === it.supersetGroup).map((o) => o.prescription)), round: true } : { sec: it.prescription.restSec }
    return [{ key: it.id, ex: e, facts: rxFacts({ ...it.prescription, loadKg: null }, { unilateral: e.unilateral, rest }), rir: it.prescription.rir, group: it.supersetGroup ? tr(`${supersetBadge(items, it)} · superséria ${it.supersetGroup}`, `${supersetBadge(items, it)} · superset ${it.supersetGroup}`) : it.isCorrective ? tr('Korekčný blok', 'Corrective block') : undefined, note: it.note, status: n ? tr(`Hotovo: ${setsOfText(n, it.prescription.sets)}`, `Done: ${setsOfText(n, it.prescription.sets)}`) : undefined }]
  })

  const repsGoal = active && !isCorr ? active.prescription.reps ?? null : null
  // the letter of the first superset of the plan, for the line that explains the badges
  const supersetExample = live.find((i) => i.supersetGroup)?.supersetGroup ?? null

  // one status layer above the main button: a message and the offer to undo share it
  const status = [msg, undo?.text].filter(Boolean).join(' · ')
  const runUndo = undo ? () => { if (busyRef.current) return; setUndo(null); void guard(undo.run) } : undefined

  const groupLine = active && (badge || isCorr) ? (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      {badge && <SupersetBadge text={badge} />}
      <span className="font-semibold text-muted">{badge ? tr(`Superséria ${active.supersetGroup}`, `Superset ${active.supersetGroup}`) : tr('Korekčný blok', 'Corrective block')}</span>
    </div>
  ) : null

  // the sets of the exercise as one table: the done ones, the current one with its inputs, the ones still to come
  const loading = showWeight && !pickLoad ? loadingOf(load) : null
  const cols: SetCol[] = isHold ? [{ key: 'hold', label: tr('Výdrž', 'Hold') }] : [...(showWeight ? [{ key: 'load', label: weightLabel }] : []), { key: 'reps', label: tr('Opakovania', 'Reps') }]
  const doneRows: DoneSet[] = mine.map((s) => ({
    id: s.id,
    index: s.setIndex,
    cells: isHold ? [s.holdSec != null ? `${s.holdSec} s` : '-'] : [...(showWeight ? [s.loadKg == null ? noLoad : fmtKg(s.loadKg)] : []), s.reps != null ? String(s.reps) : '-'],
    note: s.rir != null ? tr(`rezerva ${fmtRir(s.rir)}`, `reserve ${fmtRir(s.rir)}`) : undefined,
    label: tr(`Upraviť sériu ${s.setIndex}: ${setSummary(s) || 'bez údajov'}`, `Edit set ${s.setIndex}: ${setSummary(s) || 'no data'}`),
    fresh: Date.now() - new Date(s.completedAt).getTime() < 2500,
    onEdit: () => { setEditing(s); setSheet('edit') },
  }))
  const activeCells: ActiveCell[] = isHold
    ? [{ label: tr('Výdrž v sekundách', 'Hold in seconds'), value: String(hold), unit: 's', onMinus: () => setHold((h) => Math.max(HOLD_MIN_SEC, h - HOLD_STEP_SEC)), onPlus: () => setHold((h) => Math.min(HOLD_MAX_SEC, h + HOLD_STEP_SEC)), minusLabel: tr('Kratšia výdrž', 'Shorter hold'), plusLabel: tr('Dlhšia výdrž', 'Longer hold'), minusDisabled: hold <= HOLD_MIN_SEC, plusDisabled: hold >= HOLD_MAX_SEC }]
    : [
      // the no-load option is written out as one value ("Bez záťaže"), the table shrinks it to fit the box
      ...(showWeight ? [{ label: weightLabel, value: pickLoad ? null : load == null ? noLoad : fmtNum(load), unit: pickLoad || load == null ? undefined : 'kg', onTap: () => setSheet('weight'), onMinus: () => stepLoad(-1), onPlus: () => stepLoad(1), minusLabel: tr('Nižšia váha', 'Lower weight'), plusLabel: tr('Vyššia váha', 'Higher weight'), minusDisabled: !pickLoad && loadAt <= 0, plusDisabled: !pickLoad && (loadAt < 0 || loadAt >= options.length - 1) }] : []),
      { label: tr('Opakovania', 'Reps'), value: String(reps), onTap: () => { setRepsMore(reps > REPS_GRID); setSheet('reps') }, onMinus: () => setReps((r) => Math.max(REPS_MIN, r - 1)), onPlus: () => setReps((r) => Math.min(REPS_MAX, r + 1)), minusLabel: tr('Menej opakovaní', 'Fewer reps'), plusLabel: tr('Viac opakovaní', 'More reps'), minusDisabled: reps <= REPS_MIN, plusDisabled: reps >= REPS_MAX },
    ]
  // shown until the first set of the workout is logged: what can be tapped and held is not visible on the controls themselves
  const tableHint = prog.doneSets > 0 ? undefined
    : isHold ? tr('Podržaním - alebo + meníš výdrž rýchlo. Hotovú sériu opravíš ťuknutím na jej riadok.', 'Press and hold - or + to change the time quickly. Tap the row of a done set to correct it.')
    : tr('Ťuknutím na hodnotu ju vyberieš zo zoznamu, podržaním - alebo + ju meníš rýchlo. Hotovú sériu opravíš ťuknutím na jej riadok.', 'Tap a value to choose it from a list, press and hold - or + to change it quickly. Tap the row of a done set to correct it.')
  // how to choose a weight nobody has chosen yet, with the numbers of the prescription: under the current set and in the picker
  const loadRule = active && ex ? firstLoadRule(active.prescription, { unilateral: ex.unilateral }) : ''
  const noHistory = !state?.lastReps?.length
  const underSet = !ex ? null : isHold ? <HoldTimer onStop={setHold} />
    : pickLoad ? <p className="text-center text-sm text-muted">{loadRule} {tr('Nabudúce ju aplikácia navrhne.', 'Next time the app suggests the weight.')}</p>
    : loading ? (
      // under the - / + buttons, so they keep their place when the picture comes and goes with the weight
      <>
        {loading.kind === 'dumbbell' && <PlateAxis perSide={loading.perSide} />}
        {/* the numbers in ink, the words quieter: the numbers are what the person loads */}
        <p className="text-center text-sm text-muted">{loadingParts(loading).words}{loadingParts(loading).value && <>: <b className="font-semibold text-ink">{loadingParts(loading).value}</b></>}</p>
      </>
    )
    : !showWeight ? <p className="text-center text-sm text-muted">{ex.loadType === 'bodyweight' ? tr('Vlastná váha.', 'Bodyweight.') : tr('Bez zadanej váhy (napr. odporová guma).', 'No weight to enter (e.g. a resistance band).')}</p>
    : null

  return (
    <div className="flex min-h-dvh flex-col">
      {/* the first stop of the keyboard: past the header, the table and the notes straight to the main button. Out of sight until
          it has the focus, then a text action on a surface over the top bar; a button and not a link, because the address of the
          page is the route */}
      <Btn variant="ghost" className="fixed left-4 top-[calc(0.5rem+env(safe-area-inset-top))] z-30 bg-surface ring-2 ring-inset ring-coal [&:not(:focus)]:sr-only" onClick={() => document.getElementById(MAIN_ACTION_ID)?.focus()}>{tr('Preskočiť na zápis série', 'Skip to logging the set')}</Btn>
      <Band sticky innerRef={headerRef}>
        <div className="mx-auto w-full max-w-xl px-4 pb-2.5 pt-1.5">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-base font-semibold leading-tight">{pos.at ? tr(`Cvik ${pos.at} ${fromCount(pos.total)} ${pos.total}`, `Exercise ${pos.at} of ${pos.total}`) : tr('Hotovo', 'Done')}</div>
              <div className="flex min-w-0 text-sm text-muted">
                <span className="shrink-0"><Clock session={session} /></span>
                {nameHidden && ex ? <span className="min-w-0 truncate font-semibold text-ink">&nbsp;· {exName(ex)}</span> : location && <span className="min-w-0 truncate">&nbsp;· {location.name}</span>}{/* i18n-ok */}
              </div>
            </div>
            <div className="flex shrink-0 gap-1.5">
              <Btn size="sm" variant="secondary" onClick={() => setSheet('list')}>{tr('Plán', 'Plan')}</Btn>
              <Btn size="sm" variant="secondary" onClick={() => setSheet('finish')}>{tr('Ukončiť', 'Finish')}</Btn>
            </div>
          </div>
          <ProgressSegments list={prog.list} activeId={active?.id} />
        </div>
      </Band>

      <main className={cx('mx-auto w-full max-w-xl flex-1 space-y-3 px-4 pt-2.5', !barH && 'pb-44')} style={barH ? { paddingBottom: barH + 16 } : undefined}>
        {/* the first step of the workout comes first on the screen; marked done, the card goes and the inputs come into view */}
        {warmFirst && (
          <Card className="py-3">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0"><b>{tr('Rozcvička (5 min)', 'Warm-up (5 min)')}</b><Muted>{tr('Ľahká aktivita: chôdza, krúženie kĺbov, ľahké série prvého cviku.', 'Light activity: walking, joint circles, light sets of the first exercise.')}</Muted></div>
              <Btn size="sm" variant="secondary" className="shrink-0" aria-label={tr('Rozcvička hotová', 'Warm-up done')} onClick={markWarm}>{tr('Hotová', 'Done')}</Btn>
            </div>
          </Card>
        )}

        {!active && <Card className="text-center"><h1 className="text-xl font-semibold">{tr('Všetky série sú hotové', 'All sets are done')}</h1><Muted>{tr('Tréning ukonči tlačidlom dole.', 'Finish the workout with the button below.')}</Muted></Card>}

        {active && !ex && (
          <Card><h1 className="font-bold">{active.exerciseNameSk}</h1><Muted>{tr('Tento cvik sa v databáze aplikácie nenašiel (mohol byť premenovaný).', 'This exercise was not found in the data of the app (it may have been renamed).')}</Muted><Btn className="mt-2" variant="secondary" onClick={() => void skip(active, mine.length > 0)}>{tr('Preskočiť', 'Skip')}</Btn></Card>
        )}

        {active && ex && (
          <>
            <Card className="py-3">
              {upNext ? (
                <>
                  <ExerciseHero ex={ex} compact />
                  {groupLine && <div className="mt-2">{groupLine}</div>}
                  {/* a full-height target; the margin above it is gone, so the card grows as little as possible.
                      The name is the heading of the screen (h1), the button inside it opens the technique */}
                  <h1><button ref={nameRef} type="button" className="flex min-h-12 w-full items-center text-left text-xl font-bold leading-tight" onClick={() => openWalk(active.id)}><span><span className="font-normal text-muted">{tr('Ďalej: ', 'Next: ')}</span>{exName(ex)}</span></button></h1>
                </>
              ) : (
                <div className="flex items-center gap-3">
                  <ExerciseThumb ex={ex} size="sm" onClick={() => openWalk(active.id)} />
                  <div className="min-w-0 flex-1">
                    {groupLine && <div className="mb-0.5">{groupLine}</div>}
                    <h1><button ref={nameRef} type="button" className="block min-h-12 text-left text-xl font-bold leading-tight" onClick={() => openWalk(active.id)}>{exName(ex)}</button></h1>
                  </div>
                </div>
              )}
              {isCorr ? (
                // corrective block: the dose as a sentence that wraps normally; "Séria" only when there is more than one
                <div className="mt-2 text-base">
                  {active.prescription.sets > 1 && <b className="block">{tr(`Séria ${mine.length + 1} ${fromCount(active.prescription.sets)} ${active.prescription.sets}`, `Set ${mine.length + 1} of ${active.prescription.sets}`)}</b>}
                  <span>{setTargetParts(active.prescription, { unilateral: ex.unilateral }).join(' · ')}</span>
                </div>
              ) : (
                // the target of the exercise; which set is next shows in the table below. The separator ends the previous part, so a wrapped line never starts with "·"
                <div className="mt-1.5 flex flex-wrap gap-x-1 text-base leading-snug text-muted">
                  {[tr(count(active.prescription.sets, 'séria', 'série', 'sérií'), countEn(active.prescription.sets, 'set', 'sets')), ...setTargetParts(active.prescription, { unilateral: ex.unilateral })].map((p, i, all) => (
                    <span key={p} className="whitespace-nowrap">{p}{i < all.length - 1 ? ' ·' : ''}</span>
                  ))}
                </div>
              )}
              {complete
                ? <p className="mt-1 text-base font-semibold">{setsDoneText(mine.length, active.prescription.sets)}</p>
                : lastTime && showsLastTime(active) ? <Muted>{tr('Minule:', 'Last time:')} {lastTime}</Muted> : null}
              {then && <Muted className="mt-1">{tr(`Potom hneď ${supersetBadge(items, then)}: ${nameOf(then)}. Prestávka až po ňom.`, `Then straight to ${supersetBadge(items, then)}: ${nameOf(then)}. Rest only after it.`)}</Muted>}
            </Card>

            {!isCorr && (
              <div ref={inputsRef} className="scroll-mt-36 space-y-3" style={{ scrollMarginBottom: barH + 12 }}>
                <SetTable cols={cols} warmup={warmup} done={doneRows} activeIndex={mine.length + 1} active={complete ? null : activeCells} below={underSet} belowWide={pickLoad} waiting={complete ? 0 : Math.max(0, active.prescription.sets - mine.length - 1)} hint={complete ? undefined : tableHint} />
                {/* nothing more is asked of this exercise; one more set is the person's own choice */}
                {complete && <Btn variant="ghost" className="w-full" onClick={() => setExtraFor(active.id)}>{tr('Pridať sériu navyše', 'Add an extra set')}</Btn>}
                {!complete && !isHold && active.prescription.rir && (
                  // one short label and one row of chips over the whole width, so they stay wide at the largest text. The explanation
                  // of the reserve sits at the end of the label row: its 3rem target reaches over the row through negative margins
                  // (3rem less the 1.25rem line of the label), so the row and the card keep their height
                  <Card className="pb-3 pt-2.5">
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <span className="text-sm font-medium text-muted">{tr('Rezerva (voliteľné)', 'Reserve (optional)')}</span>
                      <span className="-my-3.5 -mr-2.5 flex shrink-0"><RirHelp /></span>
                    </div>
                    {/* above the help target where the two meet: what looks like a chip is a chip */}
                    <div className="relative grid grid-cols-5 gap-1.5" role="group" aria-label={tr('Rezerva opakovaní', 'Reps in reserve')}>{[0, 1, 2, 3, 4].map((r) => <Chip key={r} active={rir === r} onClick={() => setRir(rir === r ? null : r)} dense>{fmtRir(r)}</Chip>)}</div>
                  </Card>
                )}
                {/* the way back from "Pridať sériu navyše" */}
                {extraSet && <Btn variant="ghost" className="w-full" onClick={() => setExtraFor(null)}>{tr('Zrušiť sériu navyše', 'Cancel the extra set')}</Btn>}
                {/* messages that depend on the chosen value go last, so they never move the controls above */}
                {!complete && showWeight && !pickLoad && load != null && options.indexOf(load) === options.length - 1 && <Muted className="px-1">{tr('Toto je najťažšia váha, ktorú tu máš.', 'This is the heaviest weight you have here.')}{ex.progression.harder ? tr(' Po dosiahnutí horného okraja skús ťažší variant.', ' Once you reach the top of the range, try a harder variant.') : ''}</Muted>}
              </div>
            )}
            {isCorr && active.prescription.hold && (active.prescription.reps ? (
              // holds with a count (e.g. 10 × 6 s): interval timer, the next hold starts on a tap (the prescription has no pause)
              <Card>
                <Muted>{tr(`${count(active.prescription.reps[0], 'výdrž', 'výdrže', 'výdrží')} po ${active.prescription.hold[0]} s. Každú spustíš ťuknutím, keď budeš chcieť.`, `${countEn(active.prescription.reps[0], 'hold', 'holds')} of ${active.prescription.hold[0]} s. Start each one with a tap when you are ready.`)}</Muted>
                <HoldIntervals key={`${active.id}-${mine.length}`} total={active.prescription.reps[0]} holdSec={active.prescription.hold[0]} sound={settings.restSound} vibration={settings.restVibrate} audio={audio} />
              </Card>
            ) : (
              <Card><Muted>{tr(`Výdrž ${active.prescription.hold[0]} s, potom ťukni na Hotovo.`, `Hold for ${active.prescription.hold[0]} s, then tap Done.`)}</Muted><Countdown key={`${active.id}-${mine.length}`} sec={active.prescription.hold[0]} sound={settings.restSound} vibration={settings.restVibrate} audio={audio} /></Card>
            ))}

            {notes.length > 0 && <Card><NoteChips key={active.id} notes={notes} expanded={!mine.length} clearance={barH + 12} /></Card>}
          </>
        )}

        {showWalkIntro && (
          <Card>
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0"><b>{tr('Pred začatím', 'Before you start')}</b><Muted>{tr('Pozri si cviky s obrázkami a technikou.', 'See the exercises with pictures and technique.')}</Muted></div>
              <Btn size="sm" variant="secondary" className="shrink-0" onClick={() => openWalk(live[0]?.id)}>{tr('Prehľad cvikov', 'Exercise overview')}</Btn>
            </div>
          </Card>
        )}
      </main>

      {/* bottom panel, from the bottom: main button, then one status layer: the rest strip with the messages inside, or a snackbar without a rest.
          An error is not a status: it sits on top of the panel (the controls under it keep their place) until it is closed. */}
      <div ref={barRef} role="region" aria-label={tr('Zápis série', 'Log a set')} className="pointer-events-none fixed inset-x-0 bottom-0 z-20">
        {status && restEnd == null && <div className="mx-auto max-w-xl px-4 pb-2"><Snackbar inline text={status} action={runUndo && tr('Vrátiť', 'Undo')} onAction={runUndo} /></div>}
        {/* the same column as the cards above (max-w-xl with the page padding), so the panel lines up with them on a wide screen too */}
        <div className="pointer-events-auto border-t border-line bg-surface pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-2.5">
          <div className="mx-auto max-w-xl px-4">
            {error && (
              <div role="alert" className="mb-2">
                <Notice tone="danger">
                  <div className="flex items-center gap-2">
                    <span className="min-w-0 flex-1 break-words">{error}</span>
                    <Btn variant="ghost" size="sm" className="-my-2 -mr-2 shrink-0" onClick={() => setError('')}>{tr('Zavrieť', 'Close')}</Btn>
                  </div>
                </Notice>
              </div>
            )}
            {/* a skipped rest leaves nothing to count: the strip goes, and a pending undo moves to the snackbar above */}
            {restEnd != null && <RestStrip restEnd={restEnd} setRestEnd={(v) => setRestEnd(v)} onSkip={() => setRestEnd(null)} sound={settings.restSound} vibration={settings.restVibrate} audio={audio} status={status} onUndo={runUndo} />}
            {/* superset: the previous set led straight into this exercise. The instruction stands where the rest stands otherwise, so
                it cannot scroll away under the top bar. The region is there also when it is empty, so the instruction is read out when it comes */}
            <div role="status" className={chainStrip ? 'mb-2 flex min-h-12 items-center' : 'sr-only'}>
              {chainStrip && (
                <span className="flex flex-wrap items-baseline gap-x-2">
                  <span className="text-2xl font-bold leading-none">{tr(`Hneď ${badge}`, `Straight to ${badge}`)}</span>
                  <span className="text-sm font-medium text-muted">{tr('bez prestávky', 'no rest')}</span>
                </span>
              )}
            </div>
            <div className="flex gap-2">
              {active && ex ? (
                <>
                  <Btn size="xl" variant="secondary" className="grid h-16 w-16 shrink-0 place-items-center px-0" aria-label={tr('Ďalšie možnosti cviku', 'More exercise options')} onClick={() => setSheet('actions')}><Icon name="more" className="h-7 w-7" /></Btn>
                  {step?.kind === 'next' ? (
                    // the label leads, the name of the exercise is the second line (the whole name shows on the next screen)
                    <Btn id={MAIN_ACTION_ID} size="xl" className="flex h-16 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 px-2 leading-tight" aria-label={tr(`Ďalší cvik: ${nextName}`, `Next exercise: ${nextName}`)} onClick={goNext}>
                      <span className="flex max-w-full items-center gap-1 whitespace-nowrap text-xl">{tr('Ďalší cvik', 'Next exercise')}<Icon name="chevron-right" /></span>
                      <span className="max-w-full truncate text-sm font-medium">{nextName}</span>
                    </Btn>
                  ) : step?.kind === 'finish' ? (
                    <Btn id={MAIN_ACTION_ID} size="xl" className="h-16 min-w-0 flex-1 px-2 text-xl" onClick={() => setSheet('finish')}>{tr('Ukončiť tréning', 'Finish workout')}</Btn>
                  ) : (
                    <Btn id={MAIN_ACTION_ID} size="xl" className="flex h-16 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 px-2 leading-tight" disabled={busy} onClick={done}>
                      <span className="flex max-w-full items-center gap-2 whitespace-nowrap text-xl">{!pickLoad && <Icon name="check" />}<span className="truncate">{pickLoad ? tr('Vyber váhu', 'Choose weight') : isCorr ? tr('Hotovo', 'Done') : tr('Séria hotová', 'Set done')}</span></span>
                      {summary && <span className="max-w-full truncate text-sm font-medium opacity-90">{summary}</span>}
                    </Btn>
                  )}
                </>
              ) : (
                <Btn id={MAIN_ACTION_ID} size="xl" className="h-16 w-full text-2xl" onClick={() => setSheet('finish')}>{tr('Ukončiť tréning', 'Finish workout')}</Btn>
              )}
            </div>
          </div>
        </div>
      </div>

      <Sheet open={sheet === 'actions'} onClose={closeSheet} title={ex ? exName(ex) : tr('Možnosti cviku', 'Exercise options')}>
        {active && ex && (
          <div className="space-y-5">
            {/* the two actions of the top bar lead the menu, within thumb reach: no scrolling to finish the workout */}
            <div className="grid grid-cols-2 gap-2">
              <Btn variant="secondary" className="px-2" onClick={() => setSheet('list')}>{tr('Plán tréningu', 'Workout plan')}</Btn>
              <Btn variant="secondary" className="px-2" onClick={() => setSheet('finish')}>{tr('Ukončiť tréning', 'Finish workout')}</Btn>
            </div>
            <ActionGroup title={tr('Tento cvik', 'This exercise')}>
              <ListRow label={tr('Ako sa robí', 'How to do it')} value={tr('Obrázok a technika', 'Picture and technique')} onClick={() => openWalk(active.id)} />
              {/* the easier and the harder variant lead the list of substitutes: the line says which of them this exercise has */}
              <ListRow wrap label={tr('Vymeniť cvik', 'Swap exercise')} value={swapHint(ex.progression) || undefined} onClick={() => setSheet('swap')} />
              <ListRow label={mine.length ? tr('Ukončiť cvik', 'Finish exercise') : tr('Preskočiť cvik', 'Skip exercise')} onClick={() => void skip(active, mine.length > 0)} />
              <ListRow label={prefs[ex.id]?.note ? tr('Upraviť poznámku k cviku', 'Edit exercise note') : tr('Poznámka k cviku', 'Exercise note')} value={prefs[ex.id]?.note} onClick={() => { setNoteDraft(prefs[ex.id]?.note ?? ''); setSheet('note') }} />
              <ListRow warn label={tr('Bolí zápästie', 'Wrist hurts')} onClick={() => setSheet('wrist')} />
            </ActionGroup>
            <ActionGroup title={tr('V tomto tréningu', 'In this workout')}>
              <ListRow label={tr('Pridať cvik', 'Add exercise')} onClick={() => { setQuery(''); setSheet('add') }} />
            </ActionGroup>
            <Btn variant="ghost" className="w-full" onClick={() => { setDetailId(ex.id); setSheet('detail') }}>{tr('Celý detail cviku, moje tréningy a zdroje', 'Full exercise details, my workouts and sources')}</Btn>
          </div>
        )}
      </Sheet>

      <Sheet open={sheet === 'weight'} onClose={closeSheet} title={weightLabel === tr('Váha na činku', 'Weight per dumbbell') ? tr('Vyber váhu na činku', 'Choose weight per dumbbell') : tr('Vyber váhu', 'Choose weight')}>
        {/* no previous workout to go by: the rule for the first weight, with the numbers of the prescription */}
        {noHistory && loadRule && <p className="mb-2 text-base">{loadRule}</p>}
        {lastTime ? <p className="mb-2 text-sm text-muted">{tr('Naposledy pri tomto cviku:', 'Last time with this exercise:')} {lastTime}</p> : null}
        {hasLoading && <p className="mb-2 text-sm text-muted">{loadingOf(options.find((o) => o != null) ?? null)?.kind === 'barbell' ? tr('Pod váhou je záťaž na každú stranu tyče.', 'Under each weight is the load for each side of the bar.') : implementsCount === 2 ? tr('Pod váhou sú kotúče na každú stranu jednej činky.', 'Under each weight are the plates for each side of one dumbbell.') : tr('Pod váhou sú kotúče na každú stranu činky.', 'Under each weight are the plates for each side of the dumbbell.')}</p>}
        <div ref={weightGrid} className="grid grid-cols-3 gap-2">
          {options.map((w) => {
            const l = hasLoading ? loadingOf(w) : null
            return (
              <Chip key={String(w)} active={!pickLoad && w === load} dense className={hasLoading ? 'flex min-h-14 flex-col items-center justify-center rounded-2xl leading-tight' : undefined} onClick={() => { setLoad(w); setPicked({ key: pickKey, kg: w }); setSheet(null) }}>
                {/* the words of the no-load option and a long sum of plates wrap inside the chip instead of being cut */}
                {w == null ? <span className="block whitespace-normal leading-tight">{noLoad}</span> : <span>{fmtKg(w)}</span>}
                {hasLoading && <span className="flex max-w-full items-center justify-center gap-1.5 text-sm font-normal opacity-90">{l?.kind === 'dumbbell' && <PlateMarks perSide={l.perSide} />}<span className="min-w-0 whitespace-normal break-words leading-tight">{l ? loadingShort(l) : ' '}</span></span>}
              </Chip>
            )
          })}
        </div>
        <Muted className="mt-2">{tr('Zobrazené sú len váhy, ktoré na tomto mieste naozaj máš (upravíš ich v nastaveniach).', 'Only the weights you really have at this place are shown (edit them in the settings).')}</Muted>
      </Sheet>

      <Sheet open={sheet === 'reps'} onClose={closeSheet} title={tr('Opakovania', 'Reps')}>
        {/* the prescribed range stands out of the equal chips: a line says it and the chips inside it have a thicker outline */}
        {repsGoal && <p className="mb-2 text-sm text-muted">{tr('Cieľ:', 'Target:')} <b className="font-semibold text-ink">{fmtRange(repsGoal)} {tr('opak.', 'reps')}</b>{ex?.unilateral ? tr(' na každú stranu.', ' each side.') : tr('', '.')} {tr('Čísla v cieli majú hrubší rámček.', 'The numbers in the target have a thicker outline.')}</p>}
        <div className="grid grid-cols-5 gap-2">
          {Array.from({ length: repsMore ? REPS_MAX : REPS_GRID }, (_, k) => k + 1).map((n) => <Chip key={n} active={n === reps} dense className={cx('tabular-nums', repsGoal && n >= repsGoal[0] && n <= repsGoal[1] && 'inset-ring-2 inset-ring-ink')} onClick={() => { setReps(n); setSheet(null) }}>{n}</Chip>)}
        </div>
        {!repsMore && <Btn variant="ghost" className="mt-2 w-full" onClick={() => setRepsMore(true)}>{tr(`Viac ako ${REPS_GRID}`, `More than ${REPS_GRID}`)}</Btn>}
      </Sheet>

      <EditSetSheet set={sheet === 'edit' ? editing : null} onClose={closeSheet} options={options} weightLabel={weightLabel} noLoadLabel={noLoad} busy={busy}
        onSave={(v) => { const e = editing; if (e) void guard(async () => { await updateSet(e.id, v); closeSheet() }) }}
        onDelete={() => { const e = editing; if (e) void guard(async () => { await deleteSet(e.id); closeSheet() }) }} />

      <Sheet open={sheet === 'note'} onClose={closeSheet} title={ex ? tr(`Poznámka: ${ex.nameSk}`, `Note: ${exName(ex)}`) : tr('Poznámka k cviku', 'Exercise note')}>
        <label htmlFor="exercise-note" className="mb-1 block text-sm text-muted">{tr('Ukáže sa pri tomto cviku v každom ďalšom tréningu a v jeho detaile.', 'It shows with this exercise in every future workout and in its details.')}</label>
        <textarea id="exercise-note" className="w-full" rows={3} placeholder={tr('Napríklad: sedadlo na 4, široký úchop bolí', 'For example: seat at 4, a wide grip hurts')} value={noteDraft} onChange={(e) => setNoteDraft(e.target.value)} />
        <Btn size="lg" className="mt-3 w-full" disabled={busy} onClick={() => { if (ex) void guard(async () => { await savePref(ex.id, { note: noteDraft }); closeSheet(); flash(noteDraft.trim() ? tr('Poznámka uložená', 'Note saved') : tr('Poznámka zmazaná', 'Note deleted')) }) }}>{tr('Uložiť', 'Save')}</Btn>
      </Sheet>

      <Sheet open={sheet === 'swap' || sheet === 'wrist'} onClose={closeSheet} title={sheet === 'wrist' ? tr('Bolí ma zápästie', 'My wrist hurts') : tr('Vymeniť cvik', 'Swap exercise')}>
        {sheet === 'wrist' && ex && location && <Notice tone="warn">{wristPainAdvice(ex, location)}</Notice>}
        {ex && <div className="mt-2"><HideExercise ex={ex} reason={sheet === 'wrist' ? 'wrist_pain' : 'swap'} label={sheet === 'wrist' ? tr('Neponúkať tento cvik, kým to nezruším', 'Don\'t offer this exercise until I undo it') : tr('Tento cvik mi neponúkaj', 'Don\'t offer this exercise')} /></div>}
        {mine.length > 0 && <Muted className="mt-2">{tr('Zapísané série ostanú pri pôvodnom cviku.', 'Logged sets stay with the original exercise.')}</Muted>}
        {swap?.unavailable.map((u) => <Muted key={u.kind} className="mt-2">{tr(`${VARIANT_LABEL[u.kind]} (${exName(u.ex)}) sa na tomto mieste nedá urobiť alebo ho máš zakázaný.`, `The ${u.kind} variant (${exName(u.ex)}) is not possible at this place, or you set it as not offered.`)}</Muted>)}
        <div className="mt-2"><ExercisePicker list={alts} baseNote={wn} onPick={(e) => void applySwap(e)} tag={sheet === 'wrist' ? (e) => WRIST_LOAD_LABEL[wristLoad(e)] : variantTag} /></div>
      </Sheet>

      <Sheet open={sheet === 'add'} onClose={closeSheet} title={tr('Pridať cvik', 'Add exercise')}>
        <div className="relative mb-2">
          <input type="search" enterKeyHint="search" className="w-full pr-12" placeholder={tr('Hľadať cvik', 'Search exercises')} value={query} onChange={(e) => setQuery(e.target.value)} aria-label={tr('Hľadať cvik', 'Search exercises')} />
          {query && <button type="button" aria-label={tr('Vymazať hľadanie', 'Clear search')} className="absolute right-0 top-1/2 grid h-12 w-12 -translate-y-1/2 place-items-center rounded-xl text-muted active:bg-well-press" onClick={() => setQuery('')}><Icon name="close" className="h-5 w-5" /></button>}
        </div>
        <ExercisePicker list={addList} empty={tr('Nič sa nenašlo.', 'Nothing found.')} onPick={(e) => void addExercise(e)} />
      </Sheet>

      <Sheet open={sheet === 'detail'} onClose={closeSheet} title={tr('Detail cviku', 'Exercise details')}>
        {detailId && byId.get(detailId) && <ExerciseView ex={byId.get(detailId)!} showHistory onOpen={(i) => setDetailId(i)} />}
      </Sheet>

      <Sheet open={sheet === 'list'} onClose={closeSheet} title={tr('Plán tréningu', 'Workout plan')}>
        <Btn variant="secondary" className="mb-2 w-full" onClick={() => openWalk(active?.id)}>{tr('Prehľad cvikov s obrázkami', 'Exercise overview with pictures')}</Btn>
        <ul className="space-y-1">
          {items.map((i) => {
            const n = sets.filter((s) => s.sessionExerciseId === i.id && s.kind === 'work').length
            const e = byId.get(i.exerciseId)
            const swapped = i.status === 'swapped', skipped = i.status === 'skipped'
            const b = supersetBadge(items, i)
            return (
              <li key={i.id} className={cx('flex items-center gap-2 rounded-xl p-1', i.id === active?.id && 'bg-well')}>
                <button type="button" disabled={swapped || skipped} className="flex min-h-12 min-w-0 flex-1 items-center gap-3 rounded-lg p-1 text-left active:bg-well" onClick={() => { select(i.id); setSheet(null) }}>
                  {e ? <ExerciseThumb ex={e} size="sm" /> : <span className="h-14 w-14 shrink-0" />}
                  <span className="min-w-0 flex-1">
                    {/* the whole name: it wraps instead of being cut */}
                    <span className={cx('block break-words leading-snug', (swapped || skipped) && !n && 'text-muted line-through')}>{b && <><SupersetBadge text={b} />{' '}</>}{nameOf(i)}</span>
                    <span className="block text-sm text-muted">{i.isCorrective ? tr('korekčný blok · ', 'corrective block · ') : ''}{swapped ? tr('vymenené', 'swapped') : skipped ? (n ? tr('ukončené', 'finished') : tr('preskočené', 'skipped')) : setsOfText(n, i.prescription.sets)}</span>
                  </span>
                  {/* the same marks as in the set table: filled with a check = all prescribed sets logged, an empty ring = still open;
                      a swapped or skipped row has its state in words and gets no mark */}
                  {!swapped && !skipped && <Mark done={n >= i.prescription.sets} current={i.id === active?.id} />}
                </button>
                {skipped && <Btn size="sm" variant="secondary" onClick={() => void guard(async () => { await restoreExercise(i.id); select(i.id); setSheet(null) })}>{tr('Vrátiť', 'Restore')}</Btn>}
              </li>
            )
          })}
        </ul>
        {supersetExample && <Muted className="mt-2">{tr(`Superséria: cviky ${supersetExample}1 a ${supersetExample}2 idú hneď po sebe, prestávka je až po oboch.`, `Superset: exercises ${supersetExample}1 and ${supersetExample}2 go one right after the other, the rest comes after both.`)}</Muted>}
      </Sheet>

      <Sheet open={sheet === 'finish'} onClose={closeSheet} title={tr('Ukončiť tréning', 'Finish workout')}>
        <div className="mb-3 space-y-1">
          <p>{tr('Hotových sérií:', 'Sets done:')} <b>{prog.doneSets}</b> {tr(fromCount(prog.totalSets), 'of')} {prog.totalSets}.</p>
          {/* what finishing now means: the sets that stay undone, and that the workout is not closed for good today */}
          {prog.doneSets > 0 && setsLeft > 0 && <p>{setsLeftText(setsLeft)}{endsToday ? tr(' Dnes sa k tréningu ešte môžeš vrátiť zo súhrnu.', ' You can still return to the workout from its summary today.') : ''}</p>}
        </div>
        {!discardAsk && (
          <div className="space-y-2">
            {prog.doneSets === 0 ? <Muted>{tr('Zatiaľ nie je zapísaná žiadna séria.', 'No set is logged yet.')}</Muted> : staleEnd ? (
              // the workout was left open: its end is the last set, and saving it at the current time stays possible
              <>
                <Btn size="lg" className="w-full" disabled={busy} aria-describedby="finish-stale-why" onClick={finishAtLastSet}>{tr('Ukončiť k času poslednej série', 'Finish at the time of the last set')}</Btn>
                <p id="finish-stale-why" className="text-sm text-muted">{tr(`Posledná séria bola pred viac ako ${STALE_HOURS} hodinami, takto bude trvanie sedieť.`, `The last set was more than ${STALE_HOURS} hours ago, this way the duration will be right.`)}</p>
                <Btn size="lg" variant="secondary" className="w-full" disabled={busy} onClick={finish}>{tr('Ukončiť a uložiť', 'Finish and save')}</Btn>
              </>
            ) : <Btn size="lg" className="w-full" disabled={busy} onClick={finish}>{tr('Ukončiť a uložiť', 'Finish and save')}</Btn>}
            <Btn size="lg" variant="secondary" className="w-full" onClick={closeSheet}>{tr('Pokračovať v tréningu', 'Continue workout')}</Btn>
          </div>
        )}
        <DangerAction label={tr('Zahodiť tréning', 'Discard workout')} direct={prog.doneSets === 0} disabled={busy} confirm={tr('Zahodiť', 'Discard')} armed={discardAsk} onArmedChange={setDiscardAsk}
          question={tr(`Naozaj zahodiť tréning? ${prog.doneSets} ${plural(prog.doneSets, 'séria sa nezapočíta', 'série sa nezapočítajú', 'sérií sa nezapočíta')}.`, `Discard the workout? ${countEn(prog.doneSets, 'set', 'sets')} will not count.`)} onConfirm={() => void discard()} />
      </Sheet>

      {walkAt != null && walkEntries.length > 0 && (
        <PlanWalkthrough title={tr('Prehľad cvikov', 'Exercise overview')} entries={walkEntries} start={Math.max(0, walkEntries.findIndex((w) => w.key === walkAt))} onClose={() => setWalkAt(null)}
          actions={(w) => w.key !== active?.id ? <Btn variant="secondary" className="flex-1" onClick={() => { select(w.key); setWalkAt(null) }}>{tr('Robiť tento cvik teraz', 'Do this exercise now')}</Btn> : null} />
      )}
    </div>
  )
}
