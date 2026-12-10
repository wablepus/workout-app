// "Working out now" screen: log a set with one or two taps, rest timer, the screen stays on.
// The main button is in a fixed bottom bar, the rest timer in a fixed-height strip at the top (content does not jump).
import { useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useApp } from '../../app/context'
import { nav } from '../../app/router'
import { alternativesFor, buildPool, prescribe, wristNote } from '../../core/generator'
import { nextInBlock, nextTarget, restAfter } from '../../core/session'
import { fmtDuration, fmtKg, norm, rxText } from '../../core/text'
import { loadOptions } from '../../core/weights'
import type { Exercise, SetLog } from '../../core/types'
import { db } from '../../db/db'
import { abandonSession, addExerciseToSession, deleteSet, finishSession, logSet, skipExercise, swapExercise, updateSet } from '../../db/repo'
import { beep, useWakeLock, vibrate } from '../../hooks/device'
import { ExerciseView } from '../ExerciseView'
import { Btn, Card, Chip, Muted, Notice, Redirect, Sheet, Stepper, cx } from '../kit'

type SheetKind = null | 'weight' | 'swap' | 'wrist' | 'add' | 'detail' | 'finish' | 'list' | 'edit'

function Clock({ since }: { since: string }) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t) }, [])
  return <>{fmtDuration(Math.max(0, Math.floor((now - new Date(since).getTime()) / 1000)))}</>
}

/** Rest strip: its own timer (re-renders only itself), sound and vibration at the end, fixed height. */
function RestBar({ restEnd, setRestEnd, nextLabel, sound, vibration, audio }: { restEnd: number | null; setRestEnd: (v: number | null) => void; nextLabel: string; sound: boolean; vibration: boolean; audio: RefObject<AudioContext | null> }) {
  const [now, setNow] = useState(Date.now())
  const alerted = useRef<number | null>(null)
  useEffect(() => { if (!restEnd) return; const t = setInterval(() => setNow(Date.now()), 250); return () => clearInterval(t) }, [restEnd])
  const remaining = restEnd ? Math.max(0, Math.ceil((restEnd - now) / 1000)) : 0
  useEffect(() => {
    if (restEnd && now >= restEnd && alerted.current !== restEnd) {
      alerted.current = restEnd
      if (now - restEnd < 20000) { if (vibration) vibrate([250, 120, 250]); if (sound && audio.current) beep(audio.current) }
    }
  }, [now, restEnd, sound, vibration, audio])
  const running = !!restEnd && remaining > 0
  return (
    <div className={cx('mt-2 flex h-16 items-center gap-2 rounded-xl px-3', running ? 'bg-sky-100 dark:bg-sky-950' : restEnd ? 'bg-emerald-100 dark:bg-emerald-950' : 'bg-slate-100 dark:bg-slate-900')}>
      {running ? (
        <>
          <div className="text-4xl font-bold tabular-nums" aria-label="Zostávajúca prestávka">{fmtDuration(remaining)}</div>
          <div className="min-w-0 flex-1 truncate text-xs text-slate-600 dark:text-slate-300">{nextLabel}</div>
          <Btn size="sm" variant="secondary" aria-label="Skrátiť o 15 sekúnd" onClick={() => setRestEnd((restEnd ?? Date.now()) - 15000)}>-15</Btn>
          <Btn size="sm" variant="secondary" aria-label="Predĺžiť o 15 sekúnd" onClick={() => setRestEnd(Math.max(restEnd ?? 0, Date.now()) + 15000)}>+15</Btn>
          <Btn size="sm" onClick={() => setRestEnd(null)}>Ďalej</Btn>
        </>
      ) : (
        <div className="min-w-0 flex-1 truncate text-sm" aria-live="polite">{restEnd ? 'Prestávka skončila. ' : ''}{nextLabel}</div>
      )}
    </div>
  )
}

function HoldTimer({ onStop }: { onStop: (sec: number) => void }) {
  const [start, setStart] = useState<number | null>(null)
  const [now, setNow] = useState(Date.now())
  useEffect(() => { if (!start) return; const t = setInterval(() => setNow(Date.now()), 200); return () => clearInterval(t) }, [start])
  if (!start) return <Btn variant="secondary" className="mt-2 w-full" onClick={() => { setStart(Date.now()); setNow(Date.now()) }}>Spustiť časovač výdrže</Btn>
  const sec = Math.floor((now - start) / 1000)
  return <Btn className="mt-2 w-full" onClick={() => { onStop(Math.max(1, sec)); setStart(null) }}>Stop · {sec} s</Btn>
}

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
  const [editing, setEditing] = useState<SetLog | null>(null)
  const [deleteArmed, setDeleteArmed] = useState(false)
  const [discardArmed, setDiscardArmed] = useState(false)
  const [query, setQuery] = useState('')
  const [warmDone, setWarmDone] = useState(false)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [restEnd, setRestEndState] = useState<number | null>(() => { const v = localStorage.getItem(`rest:${id}`); return v ? Number(v) : null })
  const audio = useRef<AudioContext | null>(null)
  const busyRef = useRef(false)

  useWakeLock(settings.keepScreenOn)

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

  // prefill: last set in this workout, else the suggestion for this location, else the previous workout, else the prescription; RIR is not carried over
  const mineCount = mine.length
  useEffect(() => {
    if (!active || !ex) return
    const last = mine[mine.length - 1]
    const rx = active.prescription
    const want = last ? last.loadKg : rx.loadKg ?? sug?.loadKg ?? state?.lastLoadKg ?? null
    if (showWeight) {
      const nums = options.filter((o): o is number => o != null)
      setLoad(want == null ? (opt?.includeBodyweight ? null : nums[0]) : options.includes(want) ? want : nums.reduce((b, w) => (Math.abs(w - want) < Math.abs(b - want) ? w : b), nums[0]))
    } else setLoad(null)
    setReps(last?.reps ?? state?.lastReps?.[mineCount] ?? rx.reps?.[0] ?? 10)
    setHold(last?.holdSec ?? (rx.hold ? Math.round((rx.hold[0] + rx.hold[1]) / 2) : 30))
    setRir(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active?.id, mineCount, state?.exerciseId, location?.id])

  const setRestEnd = (v: number | null) => { setRestEndState(v); if (v) localStorage.setItem(`rest:${id}`, String(v)); else localStorage.removeItem(`rest:${id}`) }
  const startRest = (sec: number) => setRestEnd(sec > 0 ? Date.now() + sec * 1000 : null)
  const flash = (t: string) => { setMsg(t); setTimeout(() => setMsg(''), 3500) }
  const guard = async (fn: () => Promise<void>) => { if (busyRef.current) return; busyRef.current = true; setBusy(true); try { await fn() } catch (e) { flash(String((e as Error).message ?? e)) } finally { busyRef.current = false; setBusy(false) } }

  if (session === undefined || items === undefined || sets === undefined) return <div className="grid h-dvh place-items-center text-slate-500 dark:text-slate-400">Načítavam…</div>
  if (session === null) return <div className="p-6">Tréning sa nenašiel. <Btn onClick={() => nav('/')}>Domov</Btn></div>
  if (session.status === 'done') return <Redirect to={`/summary/${id}`} />
  if (session.status !== 'in_progress') return <Redirect to="/" />

  const live = items.filter((i) => i.status !== 'skipped' && i.status !== 'swapped')
  const totalSets = live.reduce((s, i) => s + i.prescription.sets, 0)
  const doneSets = sets.filter((s) => s.kind === 'work').length
  const sourceKg = opt?.kind === 'dumbbells' || opt?.kind === 'kettlebell'
  const isCorr = !!active?.isCorrective
  const wn = ex ? wristNote(ex, limitations) : null
  const nextAfter = next ? `Ďalej: ${next.item.exerciseNameSk} · séria ${next.setNo}/${next.item.prescription.sets}` : 'Všetky série sú hotové'

  const done = () => guard(async () => {
    if (!active) return
    audio.current ??= new AudioContext()
    void audio.current.resume()
    const rest = restAfter(active.id, items, sets)
    const log = await logSet(active, {
      loadKg: showWeight ? load : null,
      reps: isCorr ? active.prescription.reps?.[0] ?? null : isHold ? null : reps,
      holdSec: isCorr ? active.prescription.hold?.[0] ?? null : isHold ? hold : null,
      rir: isCorr || isHold ? null : rir,
    })
    if (selected) { const t = nextInBlock(selected, items, [...sets, log]); setSelected(t ? t.item.id : null) } // stay in the block of the manually selected exercise
    startRest(isCorr ? Math.min(30, rest) : rest)
  })

  const exclude = live.map((i) => i.exerciseId)
  const altInput = location ? { exercises, location, limitations, prefs, history: [], rules } : null
  const alts = active && altInput && (sheet === 'swap' || sheet === 'wrist') ? alternativesFor(active.exerciseId, altInput, exclude).filter((a) => sheet === 'swap' || !a.ex.wrist.palmsOnFloor).slice(0, 30) : []
  const pool = location && sheet === 'add' ? buildPool(exercises, location, limitations, prefs, rules) : []
  const addList = pool.filter((p) => !exclude.includes(p.ex.id) && (!query || norm(`${p.ex.nameSk} ${p.ex.nameEn} ${p.ex.aliases.join(' ')}`).includes(norm(query)))).slice(0, 40)

  const applySwap = (e: Exercise) => guard(async () => {
    if (!active || !location) return
    const st = await db.exerciseState.get(e.id)
    await swapExercise(active, e, prescribe(e, location, st, rules))
    setSheet(null); setSelected(null)
  })
  const variant = (kind: 'easier' | 'harder') => {
    if (!active || !ex || !location) return
    const vid = ex.progression[kind]
    const entry = vid ? buildPool(exercises, location, limitations, prefs, rules).find((p) => p.ex.id === vid) : null
    if (!entry) { flash(vid ? 'Tento variant sa na tomto mieste nedá urobiť alebo ho máš zakázaný.' : kind === 'harder' ? 'Ťažší variant tento cvik nemá.' : 'Ľahší variant tento cvik nemá.'); return }
    void applySwap(entry.ex)
  }
  const finish = () => guard(async () => {
    const s = await finishSession(id, { byId, rules, locations })
    setRestEnd(null)
    nav(`/summary/${s.id}`, true)
  })
  const discard = () => guard(async () => { await abandonSession(id); setRestEnd(null); nav('/', true) })
  const closeSheet = () => { setSheet(null); setDiscardArmed(false); setDeleteArmed(false) }

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-xl flex-col">
      <header className="sticky top-0 z-20 bg-slate-50/95 px-4 pb-2 pt-3 backdrop-blur dark:bg-slate-950/95">
        <div className="flex items-center justify-between gap-2 text-sm">
          <div className="min-w-0 truncate"><b>{location?.name}</b> · <Clock since={session.startedAt} /><span className="text-slate-500 dark:text-slate-400"> · {doneSets}/{totalSets} sérií</span></div>
          <div className="flex shrink-0 gap-1"><Btn size="sm" variant="secondary" onClick={() => setSheet('list')}>Plán</Btn><Btn size="sm" variant="danger" onClick={() => setSheet('finish')}>Ukončiť</Btn></div>
        </div>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800"><div className="h-full bg-sky-500 transition-all" style={{ width: `${totalSets ? Math.min(100, (doneSets / totalSets) * 100) : 0}%` }} /></div>
        <RestBar restEnd={restEnd} setRestEnd={setRestEnd} nextLabel={nextAfter} sound={settings.restSound} vibration={settings.restVibrate} audio={audio} />
      </header>

      <main className="flex-1 space-y-3 px-4 pb-40 pt-1">
        {msg && <Notice tone="warn">{msg}</Notice>}
        {!doneSets && session.warmupGeneral && !warmDone && (
          <Card><b>Rozcvička (5 min)</b><Muted>Ľahká aktivita: chôdza, krúženie kĺbov, ľahké série prvého cviku.</Muted><Btn className="mt-2 w-full" variant="secondary" onClick={() => setWarmDone(true)}>Rozcvička hotová</Btn></Card>
        )}

        {!active && <Card className="text-center"><div className="text-xl font-semibold">Všetky série sú hotové</div><Muted>Tréning ukonči tlačidlom dole.</Muted></Card>}

        {active && !ex && (
          <Card><b>{active.exerciseNameSk}</b><Muted>Tento cvik sa v databáze aplikácie nenašiel (mohol byť premenovaný).</Muted><Btn className="mt-2" variant="secondary" onClick={() => void skipExercise(active.id).then(() => setSelected(null))}>Preskočiť</Btn></Card>
        )}

        {active && ex && (
          <>
            <Card>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  {active.supersetGroup && <div className="text-xs font-semibold uppercase text-sky-700 dark:text-sky-300">Superséria {active.supersetGroup}</div>}
                  <div className="text-xl font-bold leading-tight">{ex.nameSk}</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">{ex.nameEn}</div>
                </div>
                <Btn size="sm" variant="secondary" onClick={() => { setDetailId(ex.id); setSheet('detail') }}>Detail</Btn>
              </div>
              <div className="mt-2 text-base"><b>Séria {Math.min(mine.length + 1, Math.max(active.prescription.sets, mine.length + 1))} / {active.prescription.sets}</b> · {rxText({ ...active.prescription, loadKg: null })}</div>
              {state?.lastReps?.length ? <Muted>Minule: {state.lastLoadKg != null ? `${fmtKg(state.lastLoadKg)} × ` : ''}{state.lastReps.join(', ')}</Muted> : !mine.length && showWeight ? <Muted>Prvýkrát: vyber váhu, s ktorou zvládneš horný okraj rozsahu pri cieľovom RIR.</Muted> : null}
              {sug?.note && <Muted>{sug.note}</Muted>}
              {!mine.length && (active.warmupSets ?? 0) > 0 && <Muted>Najprv {active.warmupSets} rozcvičková séria s menšou váhou (asi 6 opakovaní so 40 až 50 % pracovnej váhy). Do záznamu sa nepočíta.</Muted>}
              {wn && <p className="mt-1 text-sm text-amber-700 dark:text-amber-300">Zápästie: {wn}</p>}
              {active.note && <p className="mt-1 text-sm text-amber-700 dark:text-amber-300">{active.note}</p>}
              {ex.pelvisNote && <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">Panva a trup: {ex.pelvisNote}</p>}
              {active.supersetGroup && next?.item.id === active.id && next.restSec === 0 && <Muted>Po tejto sérii ide hneď druhý cvik, prestávka až po ňom.</Muted>}
            </Card>

            {!isCorr && showWeight && (
              <Card>
                <div className="mb-1 text-sm font-medium text-slate-600 dark:text-slate-300">{opt?.kind === 'backpack' ? 'Záťaž v batohu (voliteľné)' : `Váha${sourceKg && opt?.implementsCount === 2 ? ' jednej činky' : ''}${sourceKg && opt?.implementsCount === 1 ? ' (jedna činka)' : ''}`}</div>
                <div className="flex items-center gap-2">
                  <button type="button" aria-label="Nižšia váha" className="h-16 w-16 rounded-xl bg-slate-200 text-3xl font-bold active:bg-slate-300 dark:bg-slate-700" onClick={() => { const i = options.indexOf(load); if (i > 0) setLoad(options[i - 1]) }}>-</button>
                  <button type="button" className={cx('h-16 flex-1 rounded-xl bg-slate-100 font-semibold tabular-nums dark:bg-slate-800', load == null ? 'text-lg' : 'text-3xl')} onClick={() => setSheet('weight')} aria-label="Vybrať váhu">{load == null ? (opt?.kind === 'backpack' ? 'Bez batohu' : 'Bez záťaže') : fmtKg(load)}</button>
                  <button type="button" aria-label="Vyššia váha" className="h-16 w-16 rounded-xl bg-slate-200 text-3xl font-bold active:bg-slate-300 dark:bg-slate-700" onClick={() => { const i = options.indexOf(load); if (i >= 0 && i < options.length - 1) setLoad(options[i + 1]) }}>+</button>
                </div>
                {load != null && options.indexOf(load) === options.length - 1 && <Muted className="mt-1">Toto je najťažšia váha, ktorú tu máš.{ex.progression.harder ? ' Po dosiahnutí horného okraja skús ťažší variant.' : ''}</Muted>}
              </Card>
            )}
            {!isCorr && !showWeight && !isHold && <Muted>{ex.loadType === 'bodyweight' ? 'Vlastná váha.' : 'Bez zadanej váhy (napr. odporová guma).'}</Muted>}

            {!isCorr && (
              <Card>
                {isHold ? (
                  <>
                    <div className="mb-1 text-sm font-medium text-slate-600 dark:text-slate-300">Výdrž (s)</div>
                    <Stepper big label="Výdrž v sekundách" value={hold} onChange={setHold} step={5} min={5} max={600} />
                    <HoldTimer onStop={setHold} />
                  </>
                ) : (
                  <>
                    <div className="mb-1 text-sm font-medium text-slate-600 dark:text-slate-300">Opakovania</div>
                    <Stepper big label="Počet opakovaní" value={reps} onChange={setReps} min={0} max={100} />
                    {active.prescription.rir && (
                      <div className="mt-3">
                        <div className="mb-1 text-sm font-medium text-slate-600 dark:text-slate-300">Koľko opakovaní ti ešte zostalo (RIR), voliteľné</div>
                        <div className="flex gap-2">{[0, 1, 2, 3, 4].map((r) => <Chip key={r} active={rir === r} onClick={() => setRir(rir === r ? null : r)} className="flex-1 justify-center px-0">{r === 4 ? '4+' : r}</Chip>)}</div>
                      </div>
                    )}
                  </>
                )}
              </Card>
            )}

            {mine.length > 0 && (
              <ul className="space-y-1 text-sm" aria-label="Hotové série">
                {mine.map((s) => (
                  <li key={s.id}>
                    <button type="button" className="flex min-h-12 w-full items-center justify-between rounded-lg bg-slate-100 px-3 text-left active:bg-slate-200 dark:bg-slate-800 dark:active:bg-slate-700" onClick={() => { setEditing(s); setDeleteArmed(false); setSheet('edit') }}>
                      <span>{s.setIndex}. {s.loadKg != null ? `${fmtKg(s.loadKg)} × ` : ''}{s.reps ?? (s.holdSec ? `${s.holdSec} s` : '-')}{s.rir != null ? ` · RIR ${s.rir}` : ''}</span>
                      <span className="text-xs text-slate-500 dark:text-slate-400">upraviť</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}

            <div className="grid grid-cols-3 gap-2">
              <Btn variant="secondary" onClick={() => setSheet('swap')}>Vymeniť</Btn>
              <Btn variant="secondary" onClick={() => void skipExercise(active.id).then(() => setSelected(null))}>{mine.length ? 'Ukončiť cvik' : 'Preskočiť'}</Btn>
              <Btn variant="secondary" onClick={() => setSheet('add')}>+ Cvik</Btn>
              <Btn variant="secondary" onClick={() => variant('easier')}>Ľahší</Btn>
              <Btn variant="secondary" onClick={() => variant('harder')}>Ťažší</Btn>
              <Btn variant="secondary" onClick={() => setSheet('wrist')}>Bolí zápästie</Btn>
            </div>
          </>
        )}
      </main>

      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-slate-200 bg-white/95 px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3 backdrop-blur dark:border-slate-800 dark:bg-slate-900/95">
        <div className="mx-auto max-w-xl">
          {active && ex ? (
            <Btn size="xl" className="h-20 w-full text-2xl" disabled={busy} onClick={done}>{isCorr ? '✓ Hotovo' : '✓ Séria hotová'}</Btn>
          ) : (
            <Btn size="xl" className="h-20 w-full text-2xl" onClick={() => setSheet('finish')}>Ukončiť tréning</Btn>
          )}
        </div>
      </div>

      <Sheet open={sheet === 'weight'} onClose={closeSheet} title="Vyber váhu">
        <div className="grid grid-cols-3 gap-2">
          {options.map((w) => <Chip key={String(w)} active={w === load} className="justify-center" onClick={() => { setLoad(w); setSheet(null) }}>{w == null ? 'Bez' : fmtKg(w)}</Chip>)}
        </div>
        <Muted className="mt-2">Zobrazené sú len váhy, ktoré na tomto mieste naozaj máš (upravíš ich v nastaveniach).</Muted>
      </Sheet>

      <Sheet open={sheet === 'edit'} onClose={closeSheet} title={editing ? `Upraviť sériu ${editing.setIndex}` : 'Upraviť sériu'}>
        {editing && (
          <div className="space-y-3">
            {editing.loadKg != null && options.length > 0 && (
              <div className="grid grid-cols-3 gap-2">{options.filter((o): o is number => o != null).map((w) => <Chip key={w} active={editing.loadKg === w} className="justify-center" onClick={() => setEditing({ ...editing, loadKg: w })}>{fmtKg(w)}</Chip>)}</div>
            )}
            {editing.reps != null && <Stepper label="Opakovania" value={editing.reps} onChange={(v) => setEditing({ ...editing, reps: v })} min={0} max={100} />}
            {editing.holdSec != null && <Stepper label="Výdrž" value={editing.holdSec} onChange={(v) => setEditing({ ...editing, holdSec: v })} step={5} min={1} max={600} format={(v) => `${v} s`} />}
            {editing.reps != null && <div className="flex gap-2">{[0, 1, 2, 3, 4].map((r) => <Chip key={r} active={editing.rir === r} onClick={() => setEditing({ ...editing, rir: editing.rir === r ? null : r })} className="flex-1 justify-center px-0">{r === 4 ? '4+' : r}</Chip>)}</div>}
            <Btn size="lg" className="w-full" onClick={async () => { await updateSet(editing.id, { loadKg: editing.loadKg, reps: editing.reps, holdSec: editing.holdSec, rir: editing.rir }); closeSheet() }}>Uložiť</Btn>
            <Btn size="lg" variant="danger" className="w-full" onClick={async () => { if (!deleteArmed) { setDeleteArmed(true); return } await deleteSet(editing.id); closeSheet() }}>{deleteArmed ? 'Naozaj zmazať sériu?' : 'Zmazať sériu'}</Btn>
          </div>
        )}
      </Sheet>

      <Sheet open={sheet === 'swap' || sheet === 'wrist'} onClose={closeSheet} title={sheet === 'wrist' ? 'Bolí ma zápästie' : 'Vymeniť cvik'}>
        {sheet === 'wrist' && <Notice tone="warn">Cvik ukonči a vyber náhradu bez opory o dlane. Ak bolesť pretrváva alebo sa vracia, obráť sa na fyzioterapeuta alebo lekára.</Notice>}
        {mine.length > 0 && <Muted className="mt-2">Zapísané série ostanú pri pôvodnom cviku.</Muted>}
        <ul className="mt-2 space-y-1">
          {alts.map((a) => (
            <li key={a.ex.id}><button type="button" className="w-full rounded-xl p-3 text-left active:bg-slate-100 dark:active:bg-slate-800" onClick={() => void applySwap(a.ex)}>
              <div className="font-medium">{a.ex.nameSk}{prefs[a.ex.id]?.favorite ? ' ★' : ''}</div><div className="text-xs text-slate-500 dark:text-slate-400">{a.ex.nameEn}</div>
              {a.note && <div className="text-xs text-amber-700 dark:text-amber-300">Zápästie: {a.note}</div>}
            </button></li>
          ))}
          {!alts.length && <li className="text-sm text-slate-500 dark:text-slate-400">Žiadna vhodná náhrada.</li>}
        </ul>
      </Sheet>

      <Sheet open={sheet === 'add'} onClose={closeSheet} title="Pridať cvik">
        <input className="mb-2 w-full" placeholder="Hľadať cvik" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Hľadať cvik" />
        <ul className="space-y-1">
          {addList.map((p) => (
            <li key={p.ex.id}><button type="button" className="w-full rounded-xl p-3 text-left active:bg-slate-100 dark:active:bg-slate-800" onClick={() => guard(async () => { if (!location) return; const st = await db.exerciseState.get(p.ex.id); await addExerciseToSession(id, p.ex, prescribe(p.ex, location, st, rules)); setSheet(null); setQuery('') })}>
              <div className="font-medium">{p.ex.nameSk}{prefs[p.ex.id]?.favorite ? ' ★' : ''}</div><div className="text-xs text-slate-500 dark:text-slate-400">{p.ex.nameEn}</div>
              {p.note && <div className="text-xs text-amber-700 dark:text-amber-300">Zápästie: {p.note}</div>}
            </button></li>
          ))}
        </ul>
      </Sheet>

      <Sheet open={sheet === 'detail'} onClose={closeSheet} title="Detail cviku">
        {detailId && byId.get(detailId) && <ExerciseView ex={byId.get(detailId)!} onOpen={(i) => setDetailId(i)} />}
      </Sheet>

      <Sheet open={sheet === 'list'} onClose={closeSheet} title="Plán tréningu">
        <ul className="space-y-1">
          {items.map((i) => {
            const n = sets.filter((s) => s.sessionExerciseId === i.id && s.kind === 'work').length
            const off = i.status === 'skipped' || i.status === 'swapped'
            return (
              <li key={i.id}><button type="button" disabled={off} className={cx('flex min-h-12 w-full items-center justify-between rounded-xl p-3 text-left active:bg-slate-100 dark:active:bg-slate-800', i.id === active?.id && 'bg-sky-50 dark:bg-sky-950')} onClick={() => { setSelected(i.id); setSheet(null) }}>
                <span className={cx(off && !n && 'text-slate-400 line-through')}>{i.supersetGroup ? `${i.supersetGroup}: ` : ''}{i.exerciseNameSk}{i.isCorrective ? ' (korekcia)' : ''}{i.status === 'swapped' ? ' (vymenené)' : i.status === 'skipped' && n ? ' (ukončené)' : ''}</span>
                <span className="text-sm tabular-nums text-slate-500 dark:text-slate-400">{n}/{i.prescription.sets}</span>
              </button></li>
            )
          })}
        </ul>
      </Sheet>

      <Sheet open={sheet === 'finish'} onClose={closeSheet} title="Ukončiť tréning">
        <p className="mb-3">Hotových sérií: <b>{doneSets}</b> z {totalSets}.</p>
        <div className="space-y-2">
          {doneSets > 0 ? <Btn size="lg" className="w-full" disabled={busy} onClick={finish}>Ukončiť a uložiť</Btn> : <Muted>Zatiaľ nie je zapísaná žiadna séria.</Muted>}
          <Btn size="lg" variant="secondary" className="w-full" onClick={closeSheet}>Pokračovať v tréningu</Btn>
          <Btn size="lg" variant="danger" className="w-full" disabled={busy} onClick={() => { if (doneSets > 0 && !discardArmed) { setDiscardArmed(true); return } void discard() }}>{discardArmed ? `Naozaj zahodiť? ${doneSets} sérií sa nezapočíta` : 'Zahodiť tréning'}</Btn>
        </div>
      </Sheet>
    </div>
  )
}
