// "Working out now" screen, laid out for one-handed use on a phone:
// progress in the dark top bar; the current exercise with its target; its sets as one table (done, current with the inputs, to come)
// with the loaded bar drawn under the current set; notes under the table;
// the main button (which shows what will be logged) in a fixed bottom panel within thumb reach, with at most one status layer above it:
// the rest strip, which also carries the confirmation and its undo, or a snackbar when there is no rest. An error of a failed action
// is not such a status: it stays above the panel until it is closed or the next action starts.
// Rare actions (swap, variants, skip, add) are in the "more" menu, which also repeats "Plán" and "Ukončiť" of the top bar within
// thumb reach. Logging a set, skipping, swapping and adding an exercise can be undone for a few seconds.
// An exercise whose prescribed sets are all logged (opened from the plan) shows only its done sets and the main button leads on
// to the next exercise (core/session.ts exerciseStep); one more set is a separate, explicit action.
// For a keyboard and a screen reader: the name of the exercise is the heading of the screen, the set table has its own, the bottom
// panel is a named region, and a skip link (the first stop, shown on focus) leads to the main button past the controls in between.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useApp } from '../../app/context'
import { nav } from '../../app/router'
import { WRIST_LOAD_LABEL, alternativesFor, buildPool, inheritTimeCut, prescribe, wristAlternatives, wristLoad, wristNote, wristPainAdvice } from '../../core/generator'
import { STALE_HOURS, chainedNext, exerciseAfterSet, exerciseStep, isStale, needsLoadChoice, nextInBlock, nextTarget, planPosition, prefillFor, progressOf, restAfter, roundRestSec, showsLastTime, supersetBadge, type PrefillInput } from '../../core/session'
import { count, firstLoadRule, fmtKg, fmtNum, fmtRange, fmtRir, fromCount, lastTimeText, loadingParts, loadingShort, matchesWords, noLoadText, plural, rxFacts, setLoggedText, setSummary, setTargetParts, setsDoneText, setsLeftText, setsOfText, todayStr, warmupText } from '../../core/text'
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
import { walkedKey } from '../workout/keys'
import { EditSetSheet } from '../workout/EditSetSheet'
import { ActionGroup, Clock, Countdown, HideExercise, HoldIntervals, HoldTimer, type NoteItem, NoteChips, ProgressSegments, RestStrip, SupersetBadge } from '../workout/parts'
import { type ActiveCell, type DoneSet, Mark, PlateAxis, PlateMarks, type SetCol, SetTable } from '../workout/SetTable'

type SheetKind = null | 'actions' | 'weight' | 'reps' | 'swap' | 'wrist' | 'add' | 'detail' | 'finish' | 'list' | 'edit' | 'note'
const LOG_LOCK_MS = 800 // a second tap right after logging a set is ignored (double tap)
const REPS_GRID = 30 // the reps picker shows 1-30 first, "more" up to REPS_MAX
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
  // at a large text size the exercise card can scroll away when the inputs come into view: the header then names the exercise
  const [nameHidden, setNameHidden] = useState(false)
  const nameRef = useRef<HTMLButtonElement | null>(null)
  const headerRef = useRef<HTMLElement | null>(null)
  const [repsMore, setRepsMore] = useState(false)
  const [query, setQuery] = useState('')
  const [warmDone, setWarmDone] = useState(false)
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
  const lockUntil = useRef(0)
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
    const p = prefillFor(prefill)
    setLoad(p.load); setReps(p.reps); setHold(p.hold); setRir(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active?.id, active?.exerciseId, mineCount, state?.exerciseId, location?.id]) // exerciseId: a swap in place keeps the row id

  // a new exercise (or the end of the large "next" view): the inputs and the reserve row must be on screen above the bottom panel,
  // also with the largest text; scroll-margin keeps them clear of the sticky header and the panel
  const upNextNow = restEnd != null && Date.now() < restEnd && mine.length === 0
  useEffect(() => {
    if (!active?.id || !barH || upNextNow) return // during a rest the large picture of the next exercise has the screen; the inputs come into view when it ends
    const t = setTimeout(() => inputsRef.current?.scrollIntoView({ block: 'nearest' }), 50)
    return () => clearTimeout(t)
  }, [active?.id, upNextNow, barH > 0]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const el = nameRef.current
    if (!el || typeof IntersectionObserver === 'undefined') return
    const top = headerRef.current?.offsetHeight ?? 0
    const io = new IntersectionObserver(([e]) => setNameHidden(!e.isIntersecting), { rootMargin: `-${top}px 0px 0px 0px` })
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

  if (session === undefined || items === undefined || sets === undefined) return <div className="grid h-dvh place-items-center text-muted">Načítava sa…</div>
  if (session === null) return <div className="p-6">Tréning sa nenašiel. <Btn onClick={() => nav('/')}>Dnes</Btn></div>
  if (session.status === 'done') return <Redirect to={`/summary/${id}`} />
  if (session.status !== 'in_progress') return <Redirect to="/" />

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
  const weightLabel = opt?.kind === 'backpack' ? 'Batoh (voliteľné)' : sourceKg && opt?.implementsCount === 2 ? 'Váha na činku' : 'Váha'
  const noLoad = noLoadText(opt?.kind === 'backpack')
  const implementsCount = active?.prescription.implementsCount ?? null
  // the previous time, always with units; a load that is optional here and was left out is named ("bez záťaže")
  const lastTime = state?.lastReps?.length ? lastTimeText({ loadKg: state.lastLoadKg, values: state.lastReps, implementsCount, noLoad: showWeight && options.includes(null) ? noLoad : null }) : ''
  // the prescribed sets are all logged: the main button leads on instead of offering one more set
  const step = active && ex ? exerciseStep(active, items, sets, extraFor === active.id) : null
  const complete = !!step && step.kind !== 'log'
  const nextName = step?.kind === 'next' ? byId.get(step.item.exerciseId)?.nameSk ?? step.item.exerciseNameSk : ''
  const extraSet = !!active && !isCorr && extraFor === active.id && mine.length >= active.prescription.sets
  const badge = active ? supersetBadge(items, active) : null
  const then = active && !complete ? chainedNext(active.id, items, sets) : null // superset: the exercise that follows this set right away
  const lastWork = [...sets].reverse().find((s) => s.kind === 'work')
  // superset: the previous set led straight into this exercise ("Hneď A2")
  const chainNow = !!(active && lastWork && lastWork.sessionExerciseId !== active.id && chainedNext(lastWork.sessionExerciseId, items, sets.filter((s) => s !== lastWork))?.id === active.id)
  const summary = !active || !ex || isCorr || pickLoad || complete ? '' : setSummary({ loadKg: showWeight ? load : null, reps: isHold ? null : reps, holdSec: isHold ? hold : null, rir: isHold ? null : rir })
  const showWalkIntro = !prog.doneSets && !walked
  const showWarm = !prog.doneSets && session.warmupGeneral && !warmDone

  // the most important note first: only that one is written out on the first set, the rest are chips
  const notes: NoteItem[] = []
  if (active && ex) {
    if (wn) notes.push({ key: 'wrist', label: 'Zápästie', text: wn, tone: 'warn', important: true })
    if (active.note) notes.push({ key: 'plan', label: 'Poznámka', text: active.note, tone: 'warn', important: true })
    const nWarm = active.warmupSets ?? 0
    if (!mine.length && nWarm > 0) {
      // with a chosen work weight the warm-up gets weights the location has (rules.json warmupSpecific, R04)
      const warm = showWeight && load != null && !pickLoad ? warmupLoads(load, options.filter((o): o is number => o != null), nWarm, rules.warmupSpecific) : []
      const what = warm.length
        ? `${count(warm.length, 'rozcvičková séria', 'rozcvičkové série', 'rozcvičkových sérií')}: ${warmupText(warm)}${implementsCount === 2 ? ' (váha na činku)' : ''}`
        : `${count(nWarm, 'rozcvičková séria', 'rozcvičkové série', 'rozcvičkových sérií')} s menšou váhou (asi 6 opakovaní so 40 až 50 % pracovnej váhy)`
      const n = warm.length || nWarm
      notes.push({ key: 'warm', label: 'Rozcvička', text: `Najprv ${what}. Do záznamu sa ${n > 1 ? 'nepočítajú' : 'nepočíta'}.`, tone: 'info', important: true })
    }
    if (sug?.note) notes.push({ key: 'sug', label: 'Návrh', text: sug.note, tone: 'info' })
    if (ex.pelvisNote) notes.push({ key: 'pelvis', label: 'Panva a trup', text: ex.pelvisNote, tone: 'info' })
    const own = prefs[ex.id]?.note
    if (own) notes.push({ key: 'own', label: 'Moja poznámka', text: own, tone: 'info' })
  }

  const done = () => {
    if (Date.now() < lockUntil.current) return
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
      lockUntil.current = Date.now() + LOG_LOCK_MS
      setPicked({ key: pickKey, kg: log.loadKg })
      const after = [...sets, log]
      if (selected) { const t = nextInBlock(selected, items, after); setSelected(t ? t.item.id : null) } // stay in the block of the manually selected exercise
      setExtraFor(null) // the one extra set is logged
      // the screen moves to another exercise (the last set of this one, also back to one left unfinished): the status names it
      const moved = thenBadge ? null : exerciseAfterSet(active, selected, items, after)
      const nextName = moved ? byId.get(moved.exerciseId)?.nameSk ?? moved.exerciseNameSk : null
      setUndo({ text: setLoggedText({ setIndex: log.setIndex, corrective: isCorr, chainBadge: thenBadge, nextName }), run: async () => {
        undone.current = inputs
        try { await deleteSet(log.id) } catch (e) { undone.current = null; throw e }
        setSelected(prevSelected); setRestEnd(prevRest); setRestSets(prevRestSets)
        flash(isCorr ? 'Zápis vrátený' : `Séria ${log.setIndex} vrátená`) // an undo by a slip of the thumb must not pass unnoticed
      } })
    })
  }
  /** The prescription of the exercise on screen is logged: on to the first exercise in plan order that has a set left. */
  const goNext = () => {
    lockUntil.current = Date.now() + LOG_LOCK_MS // the button turns into "Séria hotová" in the same place: a double tap must not log a set
    setExtraFor(null); setSelected(null)
  }
  /** Opens an exercise chosen by the person (the plan, the walkthrough). */
  const select = (itemId: string) => { setExtraFor(null); setSelected(itemId) }

  const skip = (it: SessionExercise, hadSets: boolean) => guard(async () => {
    await skipExercise(it.id)
    setSheet(null); setSelected(null)
    setUndo({ text: hadSets ? 'Cvik ukončený' : 'Cvik preskočený', run: async () => { await restoreExercise(it.id); setSelected(it.id) } })
  })

  const exclude = live.map((i) => i.exerciseId)
  const sensitiveWrist = !!session.sensitiveWrist // "Dnes citlivé zápästie": swaps, variants and added exercises keep the filter
  const altInput = location ? { exercises, location, limitations, prefs, history: [], rules, sensitiveWrist } : null
  // after wrist pain: from no wrist load to the most, never palms on the floor (R08)
  const alts = active && altInput && (sheet === 'swap' || sheet === 'wrist') ? (sheet === 'wrist' ? wristAlternatives : alternativesFor)(active.exerciseId, altInput, exclude).slice(0, 30) : []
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
    setUndo({ text: `Vymenené za ${e.nameSk}`, run: async () => {
      if (await revertSwap(before, nid)) setSelected(prevSelected)
      else flash('Na novom cviku už je zapísaná séria, výmena sa nedá vrátiť.')
    } })
  })
  // easier and harder variant in the "more" sheet: the row names the exercise, or says why there is none
  const variantPool = location && sheet === 'actions' ? buildPool(exercises, location, limitations, prefs, rules, { sensitiveWrist }) : []
  const variantRow = (kind: 'easier' | 'harder') => {
    const vid = ex?.progression[kind]
    const to = vid ? variantPool.find((p) => p.ex.id === vid)?.ex : undefined
    return <ListRow wrap label={kind === 'easier' ? 'Ľahší variant' : 'Ťažší variant'} value={to ? to.nameSk : vid ? 'Na tomto mieste sa nedá urobiť alebo ho máš zakázaný' : 'Tento cvik ho nemá'} disabled={!to} onClick={() => { if (to) void applySwap(to) }} />
  }
  const addExercise = (e: Exercise) => guard(async () => {
    if (!location) return
    const st = await db.exerciseState.get(e.id)
    const nid = await addExerciseToSession(id, e, prescribe(e, location, st, rules))
    setSheet(null); setQuery('')
    setUndo({ text: `Pridaný cvik: ${e.nameSk}`, run: async () => {
      if (await removeEmptyExercise(nid)) setSelected((s) => (s === nid ? null : s))
      else flash('Pridaný cvik už má zapísanú sériu, ostáva v tréningu.')
    } })
  })
  const forget = () => { setRestEnd(null); localStorage.removeItem(walkedKey(id)) }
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
  const openWalk = (itemId: string | undefined) => { setSheet(null); markWalked(); setWalkAt(itemId ?? live[0]?.id ?? null) }
  const stepLoad = (d: -1 | 1) => pickLoad ? setSheet('weight') : setLoad((l) => { const i = options.indexOf(l); return i >= 0 && options[i + d] !== undefined ? options[i + d] : l })
  // - / + at the lightest or the heaviest weight do nothing, so they say so; before a weight is chosen both open the picker
  const loadAt = pickLoad ? -1 : options.indexOf(load)

  const walkEntries: WalkEntry[] = live.flatMap((it) => {
    const e = byId.get(it.exerciseId)
    if (!e) return []
    const n = sets.filter((s) => s.sessionExerciseId === it.id && s.kind === 'work').length
    const rest = it.supersetGroup ? { sec: roundRestSec(live.filter((o) => o.supersetGroup === it.supersetGroup).map((o) => o.prescription)), round: true } : { sec: it.prescription.restSec }
    return [{ key: it.id, ex: e, facts: rxFacts({ ...it.prescription, loadKg: null }, { unilateral: e.unilateral, rest }), rir: it.prescription.rir, group: it.supersetGroup ? `${supersetBadge(items, it)} · superséria ${it.supersetGroup}` : it.isCorrective ? 'Korekčný blok' : undefined, note: it.note, status: n ? `Hotovo: ${setsOfText(n, it.prescription.sets)}` : undefined }]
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
      <span className="font-semibold text-muted">{badge ? `Superséria ${active.supersetGroup}` : 'Korekčný blok'}</span>
    </div>
  ) : null

  // the sets of the exercise as one table: the done ones, the current one with its inputs, the ones still to come
  const loading = showWeight && !pickLoad ? loadingOf(load) : null
  const cols: SetCol[] = isHold ? [{ key: 'hold', label: 'Výdrž' }] : [...(showWeight ? [{ key: 'load', label: weightLabel }] : []), { key: 'reps', label: 'Opakovania' }]
  const doneRows: DoneSet[] = mine.map((s) => ({
    id: s.id,
    index: s.setIndex,
    cells: isHold ? [s.holdSec != null ? `${s.holdSec} s` : '-'] : [...(showWeight ? [s.loadKg == null ? noLoad : fmtKg(s.loadKg)] : []), s.reps != null ? String(s.reps) : '-'],
    note: s.rir != null ? `rezerva ${fmtRir(s.rir)}` : undefined,
    label: `Upraviť sériu ${s.setIndex}: ${setSummary(s) || 'bez údajov'}`,
    fresh: Date.now() - new Date(s.completedAt).getTime() < 2500,
    onEdit: () => { setEditing(s); setSheet('edit') },
  }))
  const activeCells: ActiveCell[] = isHold
    ? [{ label: 'Výdrž v sekundách', value: String(hold), unit: 's', onMinus: () => setHold((h) => Math.max(HOLD_MIN_SEC, h - HOLD_STEP_SEC)), onPlus: () => setHold((h) => Math.min(HOLD_MAX_SEC, h + HOLD_STEP_SEC)), minusLabel: 'Kratšia výdrž', plusLabel: 'Dlhšia výdrž', minusDisabled: hold <= HOLD_MIN_SEC, plusDisabled: hold >= HOLD_MAX_SEC }]
    : [
      // the no-load option is written out as one value ("Bez záťaže"), the table shrinks it to fit the box
      ...(showWeight ? [{ label: weightLabel, value: pickLoad ? null : load == null ? noLoad : fmtNum(load), unit: pickLoad || load == null ? undefined : 'kg', onTap: () => setSheet('weight'), onMinus: () => stepLoad(-1), onPlus: () => stepLoad(1), minusLabel: 'Nižšia váha', plusLabel: 'Vyššia váha', minusDisabled: !pickLoad && loadAt <= 0, plusDisabled: !pickLoad && (loadAt < 0 || loadAt >= options.length - 1) }] : []),
      { label: 'Opakovania', value: String(reps), onTap: () => { setRepsMore(reps > REPS_GRID); setSheet('reps') }, onMinus: () => setReps((r) => Math.max(REPS_MIN, r - 1)), onPlus: () => setReps((r) => Math.min(REPS_MAX, r + 1)), minusLabel: 'Menej opakovaní', plusLabel: 'Viac opakovaní', minusDisabled: reps <= REPS_MIN, plusDisabled: reps >= REPS_MAX },
    ]
  // shown until the first set of the workout is logged: what can be tapped and held is not visible on the controls themselves
  const tableHint = prog.doneSets > 0 ? undefined
    : isHold ? 'Podržaním - alebo + meníš výdrž rýchlo. Hotovú sériu opravíš ťuknutím na jej riadok.'
    : 'Ťuknutím na hodnotu ju vyberieš zo zoznamu, podržaním - alebo + ju meníš rýchlo. Hotovú sériu opravíš ťuknutím na jej riadok.'
  // how to choose a weight nobody has chosen yet, with the numbers of the prescription: under the current set and in the picker
  const loadRule = active && ex ? firstLoadRule(active.prescription, { unilateral: ex.unilateral }) : ''
  const noHistory = !state?.lastReps?.length
  const underSet = !ex ? null : isHold ? <HoldTimer onStop={setHold} />
    : pickLoad ? <p className="text-center text-sm text-muted">{loadRule} Nabudúce ju aplikácia navrhne.</p>
    : loading ? (
      // under the - / + buttons, so they keep their place when the picture comes and goes with the weight
      <>
        {loading.kind === 'dumbbell' && <PlateAxis perSide={loading.perSide} />}
        {/* the numbers in ink, the words quieter: the numbers are what the person loads */}
        <p className="text-center text-sm text-muted">{loadingParts(loading).words}{loadingParts(loading).value && <>: <b className="font-semibold text-ink">{loadingParts(loading).value}</b></>}</p>
      </>
    )
    : !showWeight ? <p className="text-center text-sm text-muted">{ex.loadType === 'bodyweight' ? 'Vlastná váha.' : 'Bez zadanej váhy (napr. odporová guma).'}</p>
    : null

  return (
    <div className="flex min-h-dvh flex-col">
      {/* the first stop of the keyboard: past the header, the table and the notes straight to the main button. Out of sight until
          it has the focus, then a text action on a surface over the top bar; a button and not a link, because the address of the
          page is the route */}
      <Btn variant="ghost" className="fixed left-4 top-[calc(0.5rem+env(safe-area-inset-top))] z-30 bg-surface ring-2 ring-inset ring-coal [&:not(:focus)]:sr-only" onClick={() => document.getElementById(MAIN_ACTION_ID)?.focus()}>Preskočiť na zápis série</Btn>
      <Band sticky innerRef={headerRef}>
        <div className="mx-auto w-full max-w-xl px-4 pb-2.5 pt-1.5">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-base font-semibold leading-tight">{pos.at ? `Cvik ${pos.at} ${fromCount(pos.total)} ${pos.total}` : 'Hotovo'}</div>
              <div className="flex min-w-0 text-sm text-muted">
                <span className="shrink-0"><Clock since={session.startedAt} /></span>
                {nameHidden && ex ? <span className="min-w-0 truncate font-semibold text-ink">&nbsp;· {ex.nameSk}</span> : location && <span className="min-w-0 truncate">&nbsp;· {location.name}</span>}
              </div>
            </div>
            <div className="flex shrink-0 gap-1.5">
              <Btn size="sm" variant="secondary" onClick={() => setSheet('list')}>Plán</Btn>
              <Btn size="sm" variant="secondary" onClick={() => setSheet('finish')}>Ukončiť</Btn>
            </div>
          </div>
          <ProgressSegments list={prog.list} activeId={active?.id} />
        </div>
      </Band>

      <main className={cx('mx-auto w-full max-w-xl flex-1 space-y-3 px-4 pt-2.5', !barH && 'pb-44')} style={barH ? { paddingBottom: barH + 16 } : undefined}>
        {!active && <Card className="text-center"><h1 className="text-xl font-semibold">Všetky série sú hotové</h1><Muted>Tréning ukonči tlačidlom dole.</Muted></Card>}

        {active && !ex && (
          <Card><h1 className="font-bold">{active.exerciseNameSk}</h1><Muted>Tento cvik sa v databáze aplikácie nenašiel (mohol byť premenovaný).</Muted><Btn className="mt-2" variant="secondary" onClick={() => void skip(active, mine.length > 0)}>Preskočiť</Btn></Card>
        )}

        {active && ex && (
          <>
            <Card className="py-3">
              {chainNow && badge && <div className="mb-2 rounded-lg bg-well px-3 py-2 text-base font-semibold">Hneď {badge}, bez prestávky</div>}
              {upNext ? (
                <>
                  <ExerciseHero ex={ex} compact />
                  {groupLine && <div className="mt-2">{groupLine}</div>}
                  {/* a full-height target; the margin above it is gone, so the card grows as little as possible.
                      The name is the heading of the screen (h1), the button inside it opens the technique */}
                  <h1><button ref={nameRef} type="button" className="flex min-h-12 w-full items-center text-left text-xl font-bold leading-tight" onClick={() => openWalk(active.id)}><span><span className="font-normal text-muted">Ďalej: </span>{ex.nameSk}</span></button></h1>
                </>
              ) : (
                <div className="flex items-center gap-3">
                  <ExerciseThumb ex={ex} size="sm" onClick={() => openWalk(active.id)} />
                  <div className="min-w-0 flex-1">
                    {groupLine && <div className="mb-0.5">{groupLine}</div>}
                    <h1><button ref={nameRef} type="button" className="block min-h-12 text-left text-xl font-bold leading-tight" onClick={() => openWalk(active.id)}>{ex.nameSk}</button></h1>
                  </div>
                </div>
              )}
              {isCorr ? (
                // corrective block: the dose as a sentence that wraps normally; "Séria" only when there is more than one
                <div className="mt-2 text-base">
                  {active.prescription.sets > 1 && <b className="block">Séria {mine.length + 1} {fromCount(active.prescription.sets)} {active.prescription.sets}</b>}
                  <span>{setTargetParts(active.prescription, { unilateral: ex.unilateral }).join(' · ')}</span>
                </div>
              ) : (
                // the target of the exercise; which set is next shows in the table below. The separator ends the previous part, so a wrapped line never starts with "·"
                <div className="mt-1.5 flex flex-wrap gap-x-1 text-base leading-snug text-muted">
                  {[count(active.prescription.sets, 'séria', 'série', 'sérií'), ...setTargetParts(active.prescription, { unilateral: ex.unilateral })].map((p, i, all) => (
                    <span key={p} className="whitespace-nowrap">{p}{i < all.length - 1 ? ' ·' : ''}</span>
                  ))}
                </div>
              )}
              {complete
                ? <p className="mt-1 text-base font-semibold">{setsDoneText(mine.length, active.prescription.sets)}</p>
                : lastTime && showsLastTime(active) ? <Muted>Minule: {lastTime}</Muted> : null}
              {then && <Muted className="mt-1">Potom hneď {supersetBadge(items, then)}: {byId.get(then.exerciseId)?.nameSk ?? then.exerciseNameSk}. Prestávka až po ňom.</Muted>}
            </Card>

            {!isCorr && (
              <div ref={inputsRef} className="scroll-mt-36 space-y-3" style={{ scrollMarginBottom: barH + 12 }}>
                <SetTable cols={cols} done={doneRows} activeIndex={mine.length + 1} active={complete ? null : activeCells} below={underSet} belowWide={pickLoad} waiting={complete ? 0 : Math.max(0, active.prescription.sets - mine.length - 1)} hint={complete ? undefined : tableHint} />
                {/* nothing more is asked of this exercise; one more set is the person's own choice */}
                {complete && <Btn variant="ghost" className="w-full" onClick={() => setExtraFor(active.id)}>Pridať sériu navyše</Btn>}
                {!complete && !isHold && active.prescription.rir && (
                  // one short label and one row of chips over the whole width, so they stay wide at the largest text. The explanation
                  // of the reserve sits at the end of the label row: its 3rem target reaches over the row through negative margins
                  // (3rem less the 1.25rem line of the label), so the row and the card keep their height
                  <Card className="pb-3 pt-2.5">
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <span className="text-sm font-medium text-muted">Rezerva (voliteľné)</span>
                      <span className="-my-3.5 -mr-2.5 flex shrink-0"><RirHelp /></span>
                    </div>
                    {/* above the help target where the two meet: what looks like a chip is a chip */}
                    <div className="relative grid grid-cols-5 gap-1.5" role="group" aria-label="Rezerva opakovaní">{[0, 1, 2, 3, 4].map((r) => <Chip key={r} active={rir === r} onClick={() => setRir(rir === r ? null : r)} dense>{fmtRir(r)}</Chip>)}</div>
                  </Card>
                )}
                {/* the way back from "Pridať sériu navyše" */}
                {extraSet && <Btn variant="ghost" className="w-full" onClick={() => setExtraFor(null)}>Zrušiť sériu navyše</Btn>}
                {/* messages that depend on the chosen value go last, so they never move the controls above */}
                {!complete && showWeight && !pickLoad && load != null && options.indexOf(load) === options.length - 1 && <Muted className="px-1">Toto je najťažšia váha, ktorú tu máš.{ex.progression.harder ? ' Po dosiahnutí horného okraja skús ťažší variant.' : ''}</Muted>}
              </div>
            )}
            {isCorr && active.prescription.hold && (active.prescription.reps ? (
              // holds with a count (e.g. 10 × 6 s): interval timer, the next hold starts on a tap (the prescription has no pause)
              <Card>
                <Muted>{`${count(active.prescription.reps[0], 'výdrž', 'výdrže', 'výdrží')} po ${active.prescription.hold[0]} s. Každú spustíš ťuknutím, keď budeš chcieť.`}</Muted>
                <HoldIntervals key={`${active.id}-${mine.length}`} total={active.prescription.reps[0]} holdSec={active.prescription.hold[0]} sound={settings.restSound} vibration={settings.restVibrate} audio={audio} />
              </Card>
            ) : (
              <Card><Muted>{`Výdrž ${active.prescription.hold[0]} s, potom ťukni na Hotovo.`}</Muted><Countdown key={`${active.id}-${mine.length}`} sec={active.prescription.hold[0]} sound={settings.restSound} vibration={settings.restVibrate} audio={audio} /></Card>
            ))}

            {notes.length > 0 && <Card><NoteChips key={active.id} notes={notes} expanded={!mine.length} clearance={barH + 12} /></Card>}
          </>
        )}

        {(showWalkIntro || showWarm) && (
          <Card>
            {showWalkIntro && (
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0"><b>Pred začatím</b><Muted>Pozri si cviky s obrázkami a technikou.</Muted></div>
                <Btn size="sm" variant="secondary" className="shrink-0" onClick={() => openWalk(live[0]?.id)}>Prehľad cvikov</Btn>
              </div>
            )}
            {showWarm && (
              <div className={cx(showWalkIntro && 'mt-3 border-t border-line pt-3')}>
                <b>Rozcvička (5 min)</b><Muted>Ľahká aktivita: chôdza, krúženie kĺbov, ľahké série prvého cviku.</Muted>
                <Btn className="mt-2 w-full" variant="secondary" onClick={() => setWarmDone(true)}>Rozcvička hotová</Btn>
              </div>
            )}
          </Card>
        )}
      </main>

      {/* bottom panel, from the bottom: main button, then one status layer: the rest strip with the messages inside, or a snackbar without a rest.
          An error is not a status: it sits on top of the panel (the controls under it keep their place) until it is closed. */}
      <div ref={barRef} role="region" aria-label="Zápis série" className="pointer-events-none fixed inset-x-0 bottom-0 z-20">
        {status && restEnd == null && <div className="mx-auto max-w-xl px-4 pb-2"><Snackbar inline text={status} action={runUndo && 'Vrátiť'} onAction={runUndo} /></div>}
        {/* the same column as the cards above (max-w-xl with the page padding), so the panel lines up with them on a wide screen too */}
        <div className="pointer-events-auto border-t border-line bg-surface pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-2.5">
          <div className="mx-auto max-w-xl px-4">
            {error && (
              <div role="alert" className="mb-2">
                <Notice tone="danger">
                  <div className="flex items-center gap-2">
                    <span className="min-w-0 flex-1 break-words">{error}</span>
                    <Btn variant="ghost" size="sm" className="-my-2 -mr-2 shrink-0" onClick={() => setError('')}>Zavrieť</Btn>
                  </div>
                </Notice>
              </div>
            )}
            {/* a skipped rest leaves nothing to count: the strip goes, and a pending undo moves to the snackbar above */}
            {restEnd != null && <RestStrip restEnd={restEnd} setRestEnd={(v) => setRestEnd(v)} onSkip={() => setRestEnd(null)} sound={settings.restSound} vibration={settings.restVibrate} audio={audio} status={status} onUndo={runUndo} />}
            <div className="flex gap-2">
              {active && ex ? (
                <>
                  <Btn size="xl" variant="secondary" className="grid h-16 w-16 shrink-0 place-items-center px-0" aria-label="Ďalšie možnosti cviku" onClick={() => setSheet('actions')}><Icon name="more" className="h-7 w-7" /></Btn>
                  {step?.kind === 'next' ? (
                    // the label leads, the name of the exercise is the second line (the whole name shows on the next screen)
                    <Btn id={MAIN_ACTION_ID} size="xl" className="flex h-16 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 px-2 leading-tight" aria-label={`Ďalší cvik: ${nextName}`} onClick={goNext}>
                      <span className="flex max-w-full items-center gap-1 whitespace-nowrap text-xl">Ďalší cvik<Icon name="chevron-right" /></span>
                      <span className="max-w-full truncate text-sm font-medium">{nextName}</span>
                    </Btn>
                  ) : step?.kind === 'finish' ? (
                    <Btn id={MAIN_ACTION_ID} size="xl" className="h-16 min-w-0 flex-1 px-2 text-xl" onClick={() => setSheet('finish')}>Ukončiť tréning</Btn>
                  ) : (
                    <Btn id={MAIN_ACTION_ID} size="xl" className="flex h-16 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 px-2 leading-tight" disabled={busy} onClick={done}>
                      <span className="flex max-w-full items-center gap-2 whitespace-nowrap text-xl">{!pickLoad && <Icon name="check" />}<span className="truncate">{pickLoad ? 'Vyber váhu' : isCorr ? 'Hotovo' : 'Séria hotová'}</span></span>
                      {summary && <span className="max-w-full truncate text-sm font-medium opacity-90">{summary}</span>}
                    </Btn>
                  )}
                </>
              ) : (
                <Btn id={MAIN_ACTION_ID} size="xl" className="h-16 w-full text-2xl" onClick={() => setSheet('finish')}>Ukončiť tréning</Btn>
              )}
            </div>
          </div>
        </div>
      </div>

      <Sheet open={sheet === 'actions'} onClose={closeSheet} title={ex?.nameSk ?? 'Možnosti cviku'}>
        {active && ex && (
          <div className="space-y-5">
            <ActionGroup title="Technika">
              <ListRow label="Ako sa robí" value="Obrázok a technika" onClick={() => openWalk(active.id)} />
            </ActionGroup>
            <ActionGroup title="Zmeniť cvik">
              {variantRow('easier')}
              {variantRow('harder')}
              <ListRow label="Vymeniť cvik" onClick={() => setSheet('swap')} />
            </ActionGroup>
            <ActionGroup title="Problém">
              <ListRow warn label="Bolí zápästie" onClick={() => setSheet('wrist')} />
            </ActionGroup>
            <ActionGroup title="V tomto tréningu">
              <ListRow label={prefs[ex.id]?.note ? 'Upraviť poznámku k cviku' : 'Poznámka k cviku'} value={prefs[ex.id]?.note} onClick={() => { setNoteDraft(prefs[ex.id]?.note ?? ''); setSheet('note') }} />
              <ListRow label="Pridať cvik" onClick={() => { setQuery(''); setSheet('add') }} />
              <ListRow label={mine.length ? 'Ukončiť cvik' : 'Preskočiť cvik'} onClick={() => void skip(active, mine.length > 0)} />
              {/* the same two as in the top bar, here within thumb reach */}
              <ListRow label="Plán tréningu" onClick={() => setSheet('list')} />
              <ListRow label="Ukončiť tréning" onClick={() => setSheet('finish')} />
            </ActionGroup>
            <Btn variant="ghost" className="w-full" onClick={() => { setDetailId(ex.id); setSheet('detail') }}>Celý detail cviku, moje tréningy a zdroje</Btn>
          </div>
        )}
      </Sheet>

      <Sheet open={sheet === 'weight'} onClose={closeSheet} title={weightLabel === 'Váha na činku' ? 'Vyber váhu na činku' : 'Vyber váhu'}>
        {/* no previous workout to go by: the rule for the first weight, with the numbers of the prescription */}
        {noHistory && loadRule && <p className="mb-2 text-base">{loadRule}</p>}
        {lastTime ? <p className="mb-2 text-sm text-muted">Naposledy pri tomto cviku: {lastTime}</p> : null}
        {hasLoading && <p className="mb-2 text-sm text-muted">{loadingOf(options.find((o) => o != null) ?? null)?.kind === 'barbell' ? 'Pod váhou je záťaž na každú stranu tyče.' : implementsCount === 2 ? 'Pod váhou sú kotúče na každú stranu jednej činky.' : 'Pod váhou sú kotúče na každú stranu činky.'}</p>}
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
        <Muted className="mt-2">Zobrazené sú len váhy, ktoré na tomto mieste naozaj máš (upravíš ich v nastaveniach).</Muted>
      </Sheet>

      <Sheet open={sheet === 'reps'} onClose={closeSheet} title="Opakovania">
        {/* the prescribed range stands out of the equal chips: a line says it and the chips inside it have a thicker outline */}
        {repsGoal && <p className="mb-2 text-sm text-muted">Cieľ: <b className="font-semibold text-ink">{fmtRange(repsGoal)} opak.</b>{ex?.unilateral ? ' na každú stranu.' : ''} Čísla v cieli majú hrubší rámček.</p>}
        <div className="grid grid-cols-5 gap-2">
          {Array.from({ length: repsMore ? REPS_MAX : REPS_GRID }, (_, k) => k + 1).map((n) => <Chip key={n} active={n === reps} dense className={cx('tabular-nums', repsGoal && n >= repsGoal[0] && n <= repsGoal[1] && 'inset-ring-2 inset-ring-ink')} onClick={() => { setReps(n); setSheet(null) }}>{n}</Chip>)}
        </div>
        {!repsMore && <Btn variant="ghost" className="mt-2 w-full" onClick={() => setRepsMore(true)}>Viac ako {REPS_GRID}</Btn>}
      </Sheet>

      <EditSetSheet set={sheet === 'edit' ? editing : null} onClose={closeSheet} options={options} weightLabel={weightLabel} noLoadLabel={noLoad} busy={busy}
        onSave={(v) => { const e = editing; if (e) void guard(async () => { await updateSet(e.id, v); closeSheet() }) }}
        onDelete={() => { const e = editing; if (e) void guard(async () => { await deleteSet(e.id); closeSheet() }) }} />

      <Sheet open={sheet === 'note'} onClose={closeSheet} title={ex ? `Poznámka: ${ex.nameSk}` : 'Poznámka k cviku'}>
        <label htmlFor="exercise-note" className="mb-1 block text-sm text-muted">Ukáže sa pri tomto cviku v každom ďalšom tréningu a v jeho detaile.</label>
        <textarea id="exercise-note" className="w-full" rows={3} placeholder="Napríklad: sedadlo na 4, široký úchop bolí" value={noteDraft} onChange={(e) => setNoteDraft(e.target.value)} />
        <Btn size="lg" className="mt-3 w-full" disabled={busy} onClick={() => { if (ex) void guard(async () => { await savePref(ex.id, { note: noteDraft }); closeSheet(); flash(noteDraft.trim() ? 'Poznámka uložená' : 'Poznámka zmazaná') }) }}>Uložiť</Btn>
      </Sheet>

      <Sheet open={sheet === 'swap' || sheet === 'wrist'} onClose={closeSheet} title={sheet === 'wrist' ? 'Bolí ma zápästie' : 'Vymeniť cvik'}>
        {sheet === 'wrist' && ex && location && <Notice tone="warn">{wristPainAdvice(ex, location)}</Notice>}
        {ex && <div className="mt-2"><HideExercise ex={ex} reason={sheet === 'wrist' ? 'wrist_pain' : 'swap'} label={sheet === 'wrist' ? 'Neponúkať tento cvik, kým to nezruším' : 'Tento cvik mi neponúkaj'} /></div>}
        {mine.length > 0 && <Muted className="mt-2">Zapísané série ostanú pri pôvodnom cviku.</Muted>}
        <div className="mt-2"><ExercisePicker list={alts} baseNote={wn} onPick={(e) => void applySwap(e)} tag={sheet === 'wrist' ? (e) => WRIST_LOAD_LABEL[wristLoad(e)] : undefined} /></div>
      </Sheet>

      <Sheet open={sheet === 'add'} onClose={closeSheet} title="Pridať cvik">
        <div className="relative mb-2">
          <input type="search" enterKeyHint="search" className="w-full pr-12" placeholder="Hľadať cvik" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Hľadať cvik" />
          {query && <button type="button" aria-label="Vymazať hľadanie" className="absolute right-0 top-1/2 grid h-12 w-12 -translate-y-1/2 place-items-center rounded-xl text-muted active:bg-well-press" onClick={() => setQuery('')}><Icon name="close" className="h-5 w-5" /></button>}
        </div>
        <ExercisePicker list={addList} empty="Nič sa nenašlo." onPick={(e) => void addExercise(e)} />
      </Sheet>

      <Sheet open={sheet === 'detail'} onClose={closeSheet} title="Detail cviku">
        {detailId && byId.get(detailId) && <ExerciseView ex={byId.get(detailId)!} showHistory onOpen={(i) => setDetailId(i)} />}
      </Sheet>

      <Sheet open={sheet === 'list'} onClose={closeSheet} title="Plán tréningu">
        <Btn variant="secondary" className="mb-2 w-full" onClick={() => openWalk(active?.id)}>Prehľad cvikov s obrázkami</Btn>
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
                    <span className={cx('block break-words leading-snug', (swapped || skipped) && !n && 'text-muted line-through')}>{b && <><SupersetBadge text={b} />{' '}</>}{i.exerciseNameSk}</span>
                    <span className="block text-sm text-muted">{i.isCorrective ? 'korekčný blok · ' : ''}{swapped ? 'vymenené' : skipped ? (n ? 'ukončené' : 'preskočené') : setsOfText(n, i.prescription.sets)}</span>
                  </span>
                  {/* the same marks as in the set table: filled with a check = all prescribed sets logged, an empty ring = still open;
                      a swapped or skipped row has its state in words and gets no mark */}
                  {!swapped && !skipped && <Mark done={n >= i.prescription.sets} current={i.id === active?.id} />}
                </button>
                {skipped && <Btn size="sm" variant="secondary" onClick={() => void guard(async () => { await restoreExercise(i.id); select(i.id); setSheet(null) })}>Vrátiť</Btn>}
              </li>
            )
          })}
        </ul>
        {supersetExample && <Muted className="mt-2">Superséria: cviky {supersetExample}1 a {supersetExample}2 idú hneď po sebe, prestávka je až po oboch.</Muted>}
      </Sheet>

      <Sheet open={sheet === 'finish'} onClose={closeSheet} title="Ukončiť tréning">
        <div className="mb-3 space-y-1">
          <p>Hotových sérií: <b>{prog.doneSets}</b> {fromCount(prog.totalSets)} {prog.totalSets}.</p>
          {/* what finishing now means: the sets that stay undone, and that the workout is not closed for good today */}
          {prog.doneSets > 0 && setsLeft > 0 && <p>{setsLeftText(setsLeft)}{endsToday ? ' Dnes sa k tréningu ešte môžeš vrátiť zo súhrnu.' : ''}</p>}
        </div>
        {!discardAsk && (
          <div className="space-y-2">
            {prog.doneSets === 0 ? <Muted>Zatiaľ nie je zapísaná žiadna séria.</Muted> : staleEnd ? (
              // the workout was left open: its end is the last set, and saving it at the current time stays possible
              <>
                <Btn size="lg" className="w-full" disabled={busy} aria-describedby="finish-stale-why" onClick={finishAtLastSet}>Ukončiť k času poslednej série</Btn>
                <p id="finish-stale-why" className="text-sm text-muted">Posledná séria bola pred viac ako {STALE_HOURS} hodinami, takto bude trvanie sedieť.</p>
                <Btn size="lg" variant="secondary" className="w-full" disabled={busy} onClick={finish}>Ukončiť a uložiť</Btn>
              </>
            ) : <Btn size="lg" className="w-full" disabled={busy} onClick={finish}>Ukončiť a uložiť</Btn>}
            <Btn size="lg" variant="secondary" className="w-full" onClick={closeSheet}>Pokračovať v tréningu</Btn>
          </div>
        )}
        <DangerAction label="Zahodiť tréning" direct={prog.doneSets === 0} disabled={busy} confirm="Zahodiť" armed={discardAsk} onArmedChange={setDiscardAsk}
          question={`Naozaj zahodiť tréning? ${prog.doneSets} ${plural(prog.doneSets, 'séria sa nezapočíta', 'série sa nezapočítajú', 'sérií sa nezapočíta')}.`} onConfirm={() => void discard()} />
      </Sheet>

      {walkAt != null && walkEntries.length > 0 && (
        <PlanWalkthrough title="Prehľad cvikov" entries={walkEntries} start={Math.max(0, walkEntries.findIndex((w) => w.key === walkAt))} onClose={() => setWalkAt(null)}
          actions={(w) => w.key !== active?.id ? <Btn variant="secondary" className="flex-1" onClick={() => { select(w.key); setWalkAt(null) }}>Robiť tento cvik teraz</Btn> : null} />
      )}
    </div>
  )
}
