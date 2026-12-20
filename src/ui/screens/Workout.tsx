// "Working out now" screen, laid out for one-handed use on a phone:
// progress at the top; the current exercise with its set target, right below it the inputs, notes under the inputs;
// the rest strip and the main button (which shows what will be logged) in a fixed bottom panel within thumb reach.
// Rare actions (swap, variants, skip, add) are in the ⋯ menu. Logging a set, skipping, swapping and adding an exercise can be undone for a few seconds.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useApp } from '../../app/context'
import { nav } from '../../app/router'
import { WRIST_LOAD_LABEL, alternativesFor, buildPool, inheritTimeCut, prescribe, wristAlternatives, wristLoad, wristNote, wristPainAdvice } from '../../core/generator'
import { chainedNext, nextInBlock, nextTarget, planPosition, prefillFor, progressOf, restAfter, roundRestSec, showsLastTime, supersetBadge } from '../../core/session'
import { count, fmtKg, fmtLoad, fmtNum, fmtRir, loadingShort, loadingText, matchesWords, plural, rxText, setSummary, setTargetParts, warmupText } from '../../core/text'
import { loadOptions, loadingFor, warmupLoads } from '../../core/weights'
import type { Exercise, SessionExercise, SetLog } from '../../core/types'
import { db } from '../../db/db'
import { abandonSession, addExerciseToSession, deleteSet, finishSession, logSet, removeEmptyExercise, restoreExercise, revertSwap, savePref, skipExercise, swapExercise, updateSet } from '../../db/repo'
import { useWakeLock } from '../../hooks/device'
import { ExerciseHero, ExerciseThumb, prefetchImages } from '../ExerciseImage'
import { ExercisePicker } from '../ExercisePicker'
import { ExerciseView } from '../ExerciseView'
import { PlanWalkthrough, type WalkEntry } from '../PlanWalkthrough'
import { RirHelp } from '../Help'
import { Btn, Card, Chip, DangerAction, Muted, Notice, Redirect, Sheet, Snackbar, Stepper, cx } from '../kit'
import { walkedKey } from '../workout/keys'
import { EditSetSheet, Label, RIR_LABEL } from '../workout/EditSetSheet'
import { Clock, Countdown, HideExercise, HoldIntervals, HoldTimer, type NoteItem, NoteChips, ProgressSegments, RestStrip, StepRow, SupersetBadge } from '../workout/parts'

type SheetKind = null | 'actions' | 'weight' | 'reps' | 'swap' | 'wrist' | 'add' | 'detail' | 'finish' | 'list' | 'edit' | 'note'
const LOG_LOCK_MS = 800 // a second tap right after logging a set is ignored (double tap)
const REPS_GRID = 30 // the reps picker shows 1-30 first, "more" up to REPS_MAX
const REPS_MAX = 100
const FLASH_MS = 5000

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

  const location = locations.find((l) => l.id === session?.locationId)
  const next = useMemo(() => (items && sets ? nextTarget(items, sets) : null), [items, sets])
  // a selection that no longer exists (e.g. an undone added exercise) falls back to the plan order
  const active = items?.find((i) => i.id === selected) ?? items?.find((i) => i.id === next?.item.id) ?? null
  const ex: Exercise | null = active ? byId.get(active.exerciseId) ?? null : null
  const state = useLiveQuery(async () => (ex ? await db.exerciseState.get(ex.id) : undefined), [ex?.id], undefined)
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
  useEffect(() => {
    if (!active || !ex) return
    const p = prefillFor({ rx: active.prescription, lastInSession: mine[mine.length - 1] ?? null, suggestedLoad: sug?.loadKg, lastLoadKg: state?.lastLoadKg, lastReps: state?.lastReps, setIndex: mineCount, options: showWeight ? options : [], includeBodyweight: !!opt?.includeBodyweight })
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
  const guard = async (fn: () => Promise<void>) => { if (busyRef.current) return; busyRef.current = true; setBusy(true); try { await fn() } catch (e) { flash(String((e as Error).message ?? e)) } finally { busyRef.current = false; setBusy(false) } }

  if (session === undefined || items === undefined || sets === undefined) return <div className="grid h-dvh place-items-center text-slate-500 dark:text-slate-400">Načítavam…</div>
  if (session === null) return <div className="p-6">Tréning sa nenašiel. <Btn onClick={() => nav('/')}>Domov</Btn></div>
  if (session.status === 'done') return <Redirect to={`/summary/${id}`} />
  if (session.status !== 'in_progress') return <Redirect to="/" />

  const prog = progressOf(items, sets)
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
  const implementsCount = active?.prescription.implementsCount ?? null
  const badge = active ? supersetBadge(items, active) : null
  const then = active ? chainedNext(active.id, items, sets) : null // superset: the exercise that follows this set right away
  const lastWork = [...sets].reverse().find((s) => s.kind === 'work')
  // superset: the previous set led straight into this exercise ("Hneď A2")
  const chainNow = !!(active && lastWork && lastWork.sessionExerciseId !== active.id && chainedNext(lastWork.sessionExerciseId, items, sets.filter((s) => s !== lastWork))?.id === active.id)
  const summary = !active || !ex || isCorr ? '' : setSummary({ loadKg: showWeight ? load : null, reps: isHold ? null : reps, holdSec: isHold ? hold : null, rir: isHold ? null : rir })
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
      const warm = showWeight && load != null ? warmupLoads(load, options.filter((o): o is number => o != null), nWarm, rules.warmupSpecific) : []
      const what = warm.length
        ? `${count(warm.length, 'rozcvičková séria', 'rozcvičkové série', 'rozcvičkových sérií')}: ${warmupText(warm)}${implementsCount === 2 ? ' (váha na činku)' : ''}`
        : `${count(nWarm, 'rozcvičková séria', 'rozcvičkové série', 'rozcvičkových sérií')} s menšou váhou (asi 6 opakovaní so 40 až 50 % pracovnej váhy)`
      const n = warm.length || nWarm
      notes.push({ key: 'warm', label: 'Rozcvička', text: `Najprv ${what}. Do záznamu sa ${n > 1 ? 'nepočítajú' : 'nepočíta'}.`, tone: 'info', important: true })
    }
    if (!mine.length && !state?.lastReps?.length && showWeight) notes.push({ key: 'first', label: 'Prvýkrát', text: 'Vyber váhu, s ktorou zvládneš horný okraj rozsahu opakovaní a ešte ti ostane rezerva podľa cieľa.', tone: 'info' })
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
      const thenBadge = then ? supersetBadge(items, then) : null
      const prevSelected = selected, prevRest = restEnd, prevRestSets = restSets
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
      if (selected) { const t = nextInBlock(selected, items, [...sets, log]); setSelected(t ? t.item.id : null) } // stay in the block of the manually selected exercise
      setUndo({ text: `${isCorr ? 'Zapísané' : `Séria ${log.setIndex} zapísaná`}${thenBadge ? ` · hneď ${thenBadge}` : ''}`, run: async () => { await deleteSet(log.id); setSelected(prevSelected); setRestEnd(prevRest); setRestSets(prevRestSets) } })
    })
  }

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
  const variant = (kind: 'easier' | 'harder') => {
    if (!active || !ex || !location) return
    const vid = ex.progression[kind]
    const entry = vid ? buildPool(exercises, location, limitations, prefs, rules, { sensitiveWrist }).find((p) => p.ex.id === vid) : null
    if (!entry) { setSheet(null); flash(vid ? 'Tento variant sa na tomto mieste nedá urobiť alebo ho máš zakázaný.' : kind === 'harder' ? 'Ťažší variant tento cvik nemá.' : 'Ľahší variant tento cvik nemá.'); return }
    void applySwap(entry.ex)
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
  const discard = () => guard(async () => { await abandonSession(id); forget(); nav('/', true) })
  const closeSheet = () => { setSheet(null); setDiscardAsk(false) }
  const markWalked = () => { if (walked) return; setWalked(true); localStorage.setItem(walkedKey(id), '1') }
  const openWalk = (itemId: string | undefined) => { setSheet(null); markWalked(); setWalkAt(itemId ?? live[0]?.id ?? null) }
  const stepLoad = (d: -1 | 1) => setLoad((l) => { const i = options.indexOf(l); return i >= 0 && options[i + d] !== undefined ? options[i + d] : l })

  const walkEntries: WalkEntry[] = live.flatMap((it) => {
    const e = byId.get(it.exerciseId)
    if (!e) return []
    const n = sets.filter((s) => s.sessionExerciseId === it.id && s.kind === 'work').length
    const rest = it.supersetGroup ? `pauza po kole ${roundRestSec(live.filter((o) => o.supersetGroup === it.supersetGroup).map((o) => o.prescription))} s` : `pauza ${it.prescription.restSec} s`
    return [{ key: it.id, ex: e, rx: `${rxText({ ...it.prescription, loadKg: null }, { unilateral: e.unilateral })} · ${rest}`, rir: it.prescription.rir, group: it.supersetGroup ? `${supersetBadge(items, it)} · superséria ${it.supersetGroup}` : it.isCorrective ? 'Korekčný blok' : undefined, note: it.note, status: n ? `Hotovo: ${n} z ${it.prescription.sets} ${plural(it.prescription.sets, 'série', 'sérií', 'sérií')}` : undefined }]
  })

  const groupLine = active && (badge || isCorr) ? (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      {badge && <SupersetBadge text={badge} />}
      <span className="font-semibold text-violet-800 dark:text-violet-300">{badge ? `Superséria ${active.supersetGroup}` : 'Korekčný blok'}</span>
    </div>
  ) : null

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-xl flex-col">
      <header ref={headerRef} className="sticky top-0 z-20 bg-slate-50/95 px-4 pb-2 pt-3 backdrop-blur dark:bg-slate-950/95">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="text-base font-bold leading-tight">{pos.at ? `Cvik ${pos.at} z ${pos.total}` : 'Hotovo'}</div>
            <div className="flex min-w-0 text-sm text-slate-500 dark:text-slate-400">
              <span className="shrink-0 tabular-nums"><Clock since={session.startedAt} /></span>
              {nameHidden && ex ? <span className="min-w-0 truncate font-semibold text-slate-800 dark:text-slate-100">&nbsp;· {ex.nameSk}</span> : location && <span className="min-w-0 truncate">&nbsp;· {location.name}</span>}
            </div>
          </div>
          <div className="flex shrink-0 gap-1">
            <Btn size="sm" variant="secondary" onClick={() => setSheet('list')}>Plán</Btn>
            <Btn size="sm" variant="secondary" onClick={() => setSheet('finish')}>Ukončiť</Btn>
          </div>
        </div>
        <ProgressSegments list={prog.list} activeId={active?.id} />
      </header>

      <main className={cx('flex-1 space-y-3 px-4 pt-1', !barH && 'pb-44')} style={barH ? { paddingBottom: barH + 16 } : undefined}>
        {!active && <Card className="text-center"><div className="text-xl font-semibold">Všetky série sú hotové</div><Muted>Tréning ukonči tlačidlom dole.</Muted></Card>}

        {active && !ex && (
          <Card><b>{active.exerciseNameSk}</b><Muted>Tento cvik sa v databáze aplikácie nenašiel (mohol byť premenovaný).</Muted><Btn className="mt-2" variant="secondary" onClick={() => void skip(active, mine.length > 0)}>Preskočiť</Btn></Card>
        )}

        {active && ex && (
          <>
            <Card className={cx(active.supersetGroup && 'border-l-4 border-l-violet-500 dark:border-l-violet-400')}>
              {chainNow && badge && <div className="mb-2 rounded-lg bg-violet-100 px-3 py-2 text-base font-semibold text-violet-900 dark:bg-violet-900 dark:text-violet-50">Hneď {badge}, bez prestávky</div>}
              {upNext ? (
                <>
                  <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-sky-700 dark:text-sky-300">Ďalej</div>
                  <ExerciseHero ex={ex} compact />
                  {groupLine && <div className="mt-2">{groupLine}</div>}
                  <button ref={nameRef} type="button" className="mt-1 block text-left text-xl font-bold leading-tight" onClick={() => openWalk(active.id)}>{ex.nameSk}</button>
                  <div className="text-xs text-slate-500 dark:text-slate-400">{ex.nameEn}</div>
                </>
              ) : (
                <div className="flex items-start gap-3">
                  <ExerciseThumb ex={ex} onClick={() => openWalk(active.id)} />
                  <div className="min-w-0 flex-1">
                    {groupLine && <div className="mb-0.5">{groupLine}</div>}
                    <button ref={nameRef} type="button" className="block text-left text-lg font-bold leading-tight" onClick={() => openWalk(active.id)}>{ex.nameSk}</button>
                    <div className="truncate text-xs text-slate-500 dark:text-slate-400">{ex.nameEn}</div>
                  </div>
                </div>
              )}
              {isCorr ? (
                // corrective block: the dose as a sentence that wraps normally; "Séria" only when there is more than one
                <div className="mt-2 text-base">
                  {active.prescription.sets > 1 && <b className="block">Séria {mine.length + 1} z {active.prescription.sets}</b>}
                  <span>{setTargetParts(active.prescription, { unilateral: ex.unilateral }).join(' · ')}</span>
                </div>
              ) : (
                // the separator ends the previous part, so a wrapped line never starts with "·"
                <div className="mt-2 flex flex-wrap gap-x-1 text-base">
                  {[`Séria ${mine.length + 1} z ${active.prescription.sets}`, ...setTargetParts(active.prescription, { unilateral: ex.unilateral })].map((p, i, all) => (
                    <span key={p} className={cx('whitespace-nowrap', i === 0 && 'font-bold')}>{p}{i < all.length - 1 ? ' ·' : ''}</span>
                  ))}
                </div>
              )}
              {state?.lastReps?.length && showsLastTime(active) ? <Muted>Minule: {state.lastLoadKg != null ? `${fmtLoad(state.lastLoadKg, implementsCount)} × ` : ''}{state.lastReps.join(', ')}</Muted> : null}
              {then && <Muted className="mt-1">Potom hneď {supersetBadge(items, then)}: {byId.get(then.exerciseId)?.nameSk ?? then.exerciseNameSk}. Prestávka až po ňom.</Muted>}
            </Card>

            {!isCorr && (
              <div ref={inputsRef} className="scroll-mt-36" style={{ scrollMarginBottom: barH + 12 }}>
              <Card>
                {isHold ? (
                  <>
                    <Label>Výdrž (s)</Label>
                    <Stepper big label="Výdrž v sekundách" value={hold} onChange={setHold} step={5} min={5} max={600} />
                    <HoldTimer onStop={setHold} />
                  </>
                ) : (
                  <div className="space-y-2">
                    {showWeight && (
                      <StepRow label={weightLabel} value={load == null ? 'Bez' : fmtNum(load)} unit={load == null ? (opt?.kind === 'backpack' ? 'batohu' : 'záťaže') : 'kg'}
                        sub={hasLoading ? (loadingOf(load) ? loadingText(loadingOf(load)!) : '') : undefined}
                        minusLabel="Nižšia váha" plusLabel="Vyššia váha" onValue={() => setSheet('weight')} onMinus={() => stepLoad(-1)} onPlus={() => stepLoad(1)} />
                    )}
                    <StepRow label="Opakovania" value={String(reps)} minusLabel="Menej opakovaní" plusLabel="Viac opakovaní"
                      onValue={() => { setRepsMore(reps > REPS_GRID); setSheet('reps') }}
                      onMinus={() => setReps((r) => Math.max(0, r - 1))} onPlus={() => setReps((r) => Math.min(REPS_MAX, r + 1))} />
                  </div>
                )}
                {!isHold && !showWeight && <Muted className="mt-1">{ex.loadType === 'bodyweight' ? 'Vlastná váha.' : 'Bez zadanej váhy (napr. odporová guma).'}</Muted>}
                {!isHold && active.prescription.rir && (
                  <div className="mt-3">
                    <div className="-my-2 flex items-center justify-between gap-2"><span className="text-xs font-medium text-slate-600 dark:text-slate-300">{RIR_LABEL} (voliteľné)</span><RirHelp /></div>
                    <div className="grid grid-cols-5 gap-2" role="group" aria-label="Rezerva opakovaní">{[0, 1, 2, 3, 4].map((r) => <Chip key={r} active={rir === r} onClick={() => setRir(rir === r ? null : r)} dense>{fmtRir(r)}</Chip>)}</div>
                  </div>
                )}
                {/* messages that depend on the chosen value go last, so they never move the controls above */}
                {showWeight && load != null && options.indexOf(load) === options.length - 1 && <Muted className="mt-2">Toto je najťažšia váha, ktorú tu máš.{ex.progression.harder ? ' Po dosiahnutí horného okraja skús ťažší variant.' : ''}</Muted>}
              </Card>
              </div>
            )}
            {isCorr && active.prescription.hold && (active.prescription.reps ? (
              // holds with a count (e.g. 10 × 6 s): interval timer, the next hold starts on a tap (the prescription has no pause)
              <Card>
                <Muted>{`${count(active.prescription.reps[0], 'výdrž', 'výdrže', 'výdrží')} po ${active.prescription.hold[0]} s. Každú spustíš ťuknutím, keď si pripravený.`}</Muted>
                <HoldIntervals key={`${active.id}-${mine.length}`} total={active.prescription.reps[0]} holdSec={active.prescription.hold[0]} sound={settings.restSound} vibration={settings.restVibrate} audio={audio} />
              </Card>
            ) : (
              <Card><Muted>{`Výdrž ${active.prescription.hold[0]} s, potom ťukni ✓ Hotovo.`}</Muted><Countdown key={`${active.id}-${mine.length}`} sec={active.prescription.hold[0]} sound={settings.restSound} vibration={settings.restVibrate} audio={audio} /></Card>
            ))}

            {notes.length > 0 && <Card><NoteChips key={active.id} notes={notes} expanded={!mine.length} /></Card>}

            {mine.length > 0 && (
              <div className="flex flex-wrap items-center gap-2" aria-label="Hotové série">
                {mine.map((s) => (
                  <button key={s.id} type="button" className="min-h-12 whitespace-nowrap rounded-xl bg-slate-100 px-3 text-sm tabular-nums active:bg-slate-200 dark:bg-slate-800 dark:active:bg-slate-700" onClick={() => { setEditing(s); setSheet('edit') }} aria-label={`Upraviť sériu ${s.setIndex}`}>
                    <b>{s.setIndex}.</b> {setSummary({ ...s, rir: null }) || '-'}{s.rir != null ? <span className="text-slate-500 dark:text-slate-400"> · rezerva {fmtRir(s.rir)}</span> : null}
                  </button>
                ))}
                <span className="text-xs text-slate-500 dark:text-slate-400">ťuknutím upravíš</span>
              </div>
            )}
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
              <div className={cx(showWalkIntro && 'mt-3 border-t border-slate-200 pt-3 dark:border-slate-800')}>
                <b>Rozcvička (5 min)</b><Muted>Ľahká aktivita: chôdza, krúženie kĺbov, ľahké série prvého cviku.</Muted>
                <Btn className="mt-2 w-full" variant="secondary" onClick={() => setWarmDone(true)}>Rozcvička hotová</Btn>
              </div>
            )}
          </Card>
        )}
      </main>

      {/* bottom panel, from the bottom: main button, rest strip right above it, messages on top (so the rest strip never moves when a message appears) */}
      <div ref={barRef} className="pointer-events-none fixed inset-x-0 bottom-0 z-20">
        {(msg || undo) && (
          <div className="space-y-2 px-4 pb-2">
            {msg && <Snackbar inline text={msg} ms={FLASH_MS} onDone={() => setMsg('')} />}
            {undo && <Snackbar inline text={undo.text} action="Späť" onAction={() => { const u = undo; setUndo(null); void guard(u.run) }} onDone={() => setUndo(null)} />}
          </div>
        )}
        <div className="pointer-events-auto border-t border-slate-200 bg-white/95 px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3 backdrop-blur dark:border-slate-800 dark:bg-slate-900/95">
          <div className="mx-auto max-w-xl">
            {restEnd != null && <RestStrip restEnd={restEnd} setRestEnd={(v) => setRestEnd(v)} sound={settings.restSound} vibration={settings.restVibrate} audio={audio} />}
            <div className="flex gap-2">
              {active && ex ? (
                <>
                  <Btn size="xl" variant="secondary" className="h-20 w-16 shrink-0 px-0 text-3xl" aria-label="Ďalšie možnosti cviku" onClick={() => setSheet('actions')}>⋯</Btn>
                  <Btn size="xl" className="flex h-20 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 px-2 leading-tight" disabled={busy} onClick={done}>
                    <span className="max-w-full truncate whitespace-nowrap text-xl">{isCorr ? '✓ Hotovo' : '✓ Séria hotová'}</span>
                    {summary && <span className="max-w-full truncate text-sm font-medium opacity-90">{summary}</span>}
                  </Btn>
                </>
              ) : (
                <Btn size="xl" className="h-20 w-full text-2xl" onClick={() => setSheet('finish')}>Ukončiť tréning</Btn>
              )}
            </div>
          </div>
        </div>
      </div>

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
            <Btn size="lg" variant="secondary" className="col-span-2" onClick={() => { setNoteDraft(prefs[ex.id]?.note ?? ''); setSheet('note') }}>{prefs[ex.id]?.note ? 'Upraviť poznámku k cviku' : 'Poznámka k cviku'}</Btn>
            <Btn variant="ghost" className="col-span-2" onClick={() => { setDetailId(ex.id); setSheet('detail') }}>Celý detail cviku, moje tréningy a zdroje</Btn>
          </div>
        )}
      </Sheet>

      <Sheet open={sheet === 'weight'} onClose={closeSheet} title={weightLabel === 'Váha na činku' ? 'Vyber váhu na činku' : 'Vyber váhu'}>
        {state?.lastReps?.length ? <p className="mb-2 text-sm text-slate-600 dark:text-slate-300">Naposledy pri tomto cviku: {state.lastLoadKg != null ? `${fmtLoad(state.lastLoadKg, implementsCount)} × ` : ''}{state.lastReps.join(', ')}</p> : null}
        {hasLoading && <p className="mb-2 text-sm text-slate-600 dark:text-slate-300">{loadingOf(options.find((o) => o != null) ?? null)?.kind === 'barbell' ? 'Pod váhou je záťaž na každú stranu tyče.' : implementsCount === 2 ? 'Pod váhou sú kotúče na každú stranu jednej činky.' : 'Pod váhou sú kotúče na každú stranu činky.'}</p>}
        <div ref={weightGrid} className="grid grid-cols-3 gap-2">
          {options.map((w) => {
            const l = hasLoading ? loadingOf(w) : null
            return (
              <Chip key={String(w)} active={w === load} dense className={hasLoading ? 'flex min-h-14 flex-col items-center justify-center rounded-2xl leading-tight' : undefined} onClick={() => { setLoad(w); setSheet(null) }}>
                <span>{w == null ? 'Bez' : fmtKg(w)}</span>
                {hasLoading && <span className="max-w-full truncate text-xs font-normal opacity-90">{l ? loadingShort(l) : ' '}</span>}
              </Chip>
            )
          })}
        </div>
        <Muted className="mt-2">Zobrazené sú len váhy, ktoré na tomto mieste naozaj máš (upravíš ich v nastaveniach).</Muted>
      </Sheet>

      <Sheet open={sheet === 'reps'} onClose={closeSheet} title="Opakovania">
        <div className="grid grid-cols-5 gap-2">
          {Array.from({ length: repsMore ? REPS_MAX : REPS_GRID }, (_, k) => k + 1).map((n) => <Chip key={n} active={n === reps} dense className="tabular-nums" onClick={() => { setReps(n); setSheet(null) }}>{n}</Chip>)}
        </div>
        {!repsMore && <Btn variant="ghost" className="mt-2 w-full" onClick={() => setRepsMore(true)}>Viac ako {REPS_GRID}</Btn>}
      </Sheet>

      <EditSetSheet set={sheet === 'edit' ? editing : null} onClose={closeSheet} options={options} weightLabel={weightLabel} busy={busy}
        onSave={(v) => { const e = editing; if (e) void guard(async () => { await updateSet(e.id, v); closeSheet() }) }}
        onDelete={() => { const e = editing; if (e) void guard(async () => { await deleteSet(e.id); closeSheet() }) }} />

      <Sheet open={sheet === 'note'} onClose={closeSheet} title={ex ? `Poznámka: ${ex.nameSk}` : 'Poznámka k cviku'}>
        <label htmlFor="exercise-note" className="mb-1 block text-sm text-slate-600 dark:text-slate-300">Ukáže sa pri tomto cviku v každom ďalšom tréningu a v jeho detaile.</label>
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
          {query && <button type="button" aria-label="Vymazať hľadanie" className="absolute right-1 top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-lg text-2xl leading-none text-slate-500 active:bg-slate-200 dark:text-slate-400 dark:active:bg-slate-700" onClick={() => setQuery('')}>×</button>}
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
              <li key={i.id} className={cx('flex items-center gap-2 rounded-xl p-1', i.id === active?.id && 'bg-sky-50 dark:bg-sky-950', i.supersetGroup && 'rounded-l-none border-l-4 border-violet-500 pl-2 dark:border-violet-400')}>
                <button type="button" disabled={swapped || skipped} className="flex min-h-12 min-w-0 flex-1 items-center gap-3 rounded-lg p-1 text-left active:bg-slate-100 dark:active:bg-slate-800" onClick={() => { setSelected(i.id); setSheet(null) }}>
                  {e ? <ExerciseThumb ex={e} size="sm" /> : <span className="h-14 w-14 shrink-0" />}
                  <span className="min-w-0 flex-1">
                    <span className={cx('flex min-w-0 items-center gap-1.5', (swapped || skipped) && !n && 'text-slate-500 line-through dark:text-slate-400')}>{b && <SupersetBadge text={b} />}<span className="truncate">{i.exerciseNameSk}</span></span>
                    <span className="block text-xs text-slate-500 dark:text-slate-400">{i.isCorrective ? 'korekčný blok · ' : ''}{swapped ? 'vymenené' : skipped ? (n ? 'ukončené' : 'preskočené') : `${n} z ${i.prescription.sets} ${plural(i.prescription.sets, 'série', 'sérií', 'sérií')}`}</span>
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
        {!discardAsk && (
          <div className="space-y-2">
            {prog.doneSets > 0 ? <Btn size="lg" className="w-full" disabled={busy} onClick={finish}>Ukončiť a uložiť</Btn> : <Muted>Zatiaľ nie je zapísaná žiadna séria.</Muted>}
            <Btn size="lg" variant="secondary" className="w-full" onClick={closeSheet}>Pokračovať v tréningu</Btn>
          </div>
        )}
        <DangerAction label="Zahodiť tréning" direct={prog.doneSets === 0} disabled={busy} confirm="Zahodiť" armed={discardAsk} onArmedChange={setDiscardAsk}
          question={`Naozaj zahodiť tréning? ${prog.doneSets} ${plural(prog.doneSets, 'séria sa nezapočíta', 'série sa nezapočítajú', 'sérií sa nezapočíta')}.`} onConfirm={() => void discard()} />
      </Sheet>

      {walkAt != null && walkEntries.length > 0 && (
        <PlanWalkthrough title="Prehľad cvikov" entries={walkEntries} start={Math.max(0, walkEntries.findIndex((w) => w.key === walkAt))} onClose={() => setWalkAt(null)}
          actions={(w) => w.key !== active?.id ? <Btn variant="secondary" className="flex-1" onClick={() => { setSelected(w.key); setWalkAt(null) }}>Robiť tento cvik teraz</Btn> : null} />
      )}
    </div>
  )
}
