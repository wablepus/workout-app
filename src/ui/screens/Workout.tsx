// Obrazovka "práve cvičím": zápis série jedným až dvoma ťuknutiami, časovač prestávky, displej nezhasína.
import { useEffect, useMemo, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useApp } from '../../app/context'
import { nav } from '../../app/router'
import { alternativesFor, buildPool, prescribe } from '../../core/generator'
import { fmtDuration, fmtKg, norm, rxText } from '../../core/text'
import { loadOptions } from '../../core/weights'
import type { Exercise, SessionExercise, SetLog } from '../../core/types'
import { db } from '../../db/db'
import { abandonSession, addExerciseToSession, deleteSet, finishSession, logSet, skipExercise, swapExercise } from '../../db/repo'
import { beep, useWakeLock, vibrate } from '../../hooks/device'
import { ExerciseView } from '../ExerciseView'
import { Btn, Card, Chip, Muted, Notice, Redirect, Sheet, Stepper, cx } from '../kit'

interface Target { item: SessionExercise; setNo: number; restSec: number }

/** Ďalšia séria v poradí; superséria strieda cviky bez prestávky a prestávka je až po poslednom cviku kola. */
export function nextTarget(items: SessionExercise[], sets: SetLog[]): Target | null {
  const work = (id: string) => sets.filter((s) => s.sessionExerciseId === id && s.kind === 'work').length
  const blocks: SessionExercise[][] = []
  for (const it of items) {
    if (it.status === 'skipped') continue
    const prev = blocks[blocks.length - 1]
    if (it.supersetGroup && prev && prev[0].supersetGroup === it.supersetGroup) prev.push(it)
    else blocks.push([it])
  }
  for (const b of blocks) {
    const max = Math.max(...b.map((i) => i.prescription.sets))
    for (let r = 0; r < max; r++) for (let k = 0; k < b.length; k++) {
      const it = b[k]
      if (r < it.prescription.sets && work(it.id) <= r) {
        const lastInRound = !b.slice(k + 1).some((o) => r < o.prescription.sets)
        return { item: it, setNo: r + 1, restSec: lastInRound ? it.prescription.restSec : 0 }
      }
    }
  }
  return null
}

export function Workout({ id }: { id: string }) {
  const app = useApp()
  const { byId, rules, locations, settings, limitations, prefs, exercises } = app
  const session = useLiveQuery(async () => (await db.workoutSessions.get(id)) ?? null, [id], undefined)
  const items = useLiveQuery(() => db.sessionExercises.where('sessionId').equals(id).sortBy('order'), [id], [] as SessionExercise[])
  const sets = useLiveQuery(() => db.setLogs.where('sessionId').equals(id).sortBy('completedAt'), [id], [] as SetLog[])

  const [selected, setSelected] = useState<string | null>(null)
  const [load, setLoad] = useState<number | null>(null)
  const [reps, setReps] = useState(10)
  const [hold, setHold] = useState(30)
  const [rir, setRir] = useState<number | null>(null)
  const [sheet, setSheet] = useState<null | 'weight' | 'swap' | 'wrist' | 'add' | 'detail' | 'finish' | 'list'>(null)
  const [detailId, setDetailId] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [warmDone, setWarmDone] = useState(false)
  const [msg, setMsg] = useState('')
  const [restEnd, setRestEnd] = useState<number | null>(() => { const v = localStorage.getItem(`rest:${id}`); return v ? Number(v) : null })
  const [now, setNow] = useState(Date.now())
  const audio = useRef<AudioContext | null>(null)
  const alerted = useRef<number | null>(null)

  useWakeLock(settings.keepScreenOn)
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 250); return () => clearInterval(t) }, [])

  const location = locations.find((l) => l.id === session?.locationId)
  const next = useMemo(() => nextTarget(items, sets), [items, sets])
  const active = items.find((i) => i.id === (selected ?? next?.item.id)) ?? null
  const ex = active ? byId.get(active.exerciseId) ?? null : null
  const state = useLiveQuery(async () => (ex ? await db.exerciseState.get(ex.id) : undefined), [ex?.id], undefined)
  const opt = ex && location ? loadOptions(ex, location) : null
  const mine = active ? sets.filter((s) => s.sessionExerciseId === active.id && s.kind === 'work') : []
  const isHold = !!active?.prescription.hold && !active.prescription.reps
  const options: (number | null)[] = opt?.weights ? (opt.includeBodyweight ? [null, ...opt.weights] : opt.weights) : []

  // predvyplnenie: posledná séria v tomto tréningu, inak minulý tréning, inak predpis
  const mineCount = mine.length
  useEffect(() => {
    if (!active || !ex) return
    const last = mine[mine.length - 1]
    const rx = active.prescription
    const want = last ? last.loadKg : rx.loadKg ?? state?.nextSuggestion?.loadKg ?? state?.lastLoadKg ?? null
    if (opt?.weights?.length) setLoad(want != null && options.includes(want) ? want : want != null ? options.reduce<number | null>((b, w) => (w != null && (b == null || Math.abs(w - want) < Math.abs(b - want)) ? w : b), null) : options[0])
    else setLoad(null)
    setReps(last?.reps ?? state?.lastReps?.[mineCount] ?? rx.reps?.[0] ?? 10)
    setHold(last?.holdSec ?? (rx.hold ? Math.round((rx.hold[0] + rx.hold[1]) / 2) : 30))
    setRir(last?.rir ?? null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active?.id, mineCount, state?.exerciseId])

  // časovač prestávky počíta z uloženého času konca (po návrate do aplikácie ukáže správny zvyšok)
  const remaining = restEnd ? Math.max(0, Math.ceil((restEnd - now) / 1000)) : 0
  useEffect(() => {
    if (restEnd && now >= restEnd && alerted.current !== restEnd) {
      alerted.current = restEnd
      if (now - restEnd < 20000) { if (settings.restVibrate) vibrate([250, 120, 250]); if (settings.restSound && audio.current) beep(audio.current) }
    }
  }, [now, restEnd, settings.restSound, settings.restVibrate])
  const startRest = (sec: number) => { if (sec <= 0) return; const end = Date.now() + sec * 1000; setRestEnd(end); localStorage.setItem(`rest:${id}`, String(end)) }
  const clearRest = () => { setRestEnd(null); localStorage.removeItem(`rest:${id}`) }
  const flash = (t: string) => { setMsg(t); setTimeout(() => setMsg(''), 3500) }

  if (session === undefined) return <div className="grid h-dvh place-items-center text-slate-500">Načítavam…</div>
  if (session === null) return <div className="p-6">Tréning sa nenašiel. <Btn onClick={() => nav('/')}>Domov</Btn></div>
  if (session.status !== 'in_progress') return <Redirect to={`/history/${id}`} />

  const elapsed = Math.floor((now - new Date(session.startedAt).getTime()) / 1000)
  const totalSets = items.filter((i) => i.status !== 'skipped').reduce((s, i) => s + i.prescription.sets, 0)
  const doneSets = sets.filter((s) => s.kind === 'work').length
  const sourceKg = opt?.kind === 'dumbbells' || opt?.kind === 'kettlebell'

  async function done() {
    if (!active || !ex) return
    audio.current ??= new AudioContext()
    void audio.current.resume()
    const rest = next && next.item.id === active.id ? next.restSec : active.prescription.restSec
    await logSet(active, { loadKg: opt?.weights || opt?.includeBodyweight ? load : null, reps: isHold ? null : reps, holdSec: isHold ? hold : null, rir })
    startRest(rest)
    setSelected(null)
  }
  async function doneCorrective() {
    if (!active) return
    audio.current ??= new AudioContext(); void audio.current.resume()
    await logSet(active, { loadKg: null, reps: active.prescription.reps?.[0] ?? null, holdSec: active.prescription.hold?.[0] ?? null, rir: null })
    startRest(Math.min(30, active.prescription.restSec))
    setSelected(null)
  }

  const exclude = items.map((i) => i.exerciseId)
  const altInput = location ? { exercises, location, limitations, prefs, history: [] } : null
  const alts = active && altInput && (sheet === 'swap' || sheet === 'wrist') ? alternativesFor(active.exerciseId, altInput, exclude).filter((a) => sheet === 'swap' || !a.ex.wrist.palmsOnFloor).slice(0, 30) : []
  const pool = location && sheet === 'add' ? buildPool(exercises, location, limitations, prefs) : []
  const addList = pool.filter((p) => !exclude.includes(p.ex.id) && (!query || norm(`${p.ex.nameSk} ${p.ex.nameEn} ${p.ex.aliases.join(' ')}`).includes(norm(query)))).slice(0, 40)

  async function applySwap(e: Exercise, note?: string) {
    if (!active || !location) return
    await swapExercise(active, e, prescribe(e, location, undefined, rules), note)
    setSheet(null); setSelected(null)
  }
  async function variant(kind: 'easier' | 'harder') {
    if (!active || !ex || !location) return
    const vid = ex.progression[kind]
    const entry = vid ? buildPool(exercises, location, limitations, prefs).find((p) => p.ex.id === vid) : null
    if (!entry) { flash(vid ? 'Tento variant sa na tomto mieste nedá urobiť.' : kind === 'harder' ? 'Ťažší variant tento cvik nemá.' : 'Ľahší variant tento cvik nemá.'); return }
    await applySwap(entry.ex, entry.note ? `Zápästie: ${entry.note}` : undefined)
  }
  async function finish() {
    const s = await finishSession(id, byId, rules, locations)
    clearRest()
    nav(`/summary/${s.id}`, true)
  }
  async function discard() { await abandonSession(id); clearRest(); nav('/', true) }

  const isCorr = !!active?.isCorrective
  const restBox = restEnd && remaining > 0

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-xl flex-col px-4 pb-6 pt-3">
      <header className="mb-2 flex items-center justify-between gap-2 text-sm">
        <div><b>{location?.name}</b> · {fmtDuration(elapsed)}<span className="text-slate-500"> · {doneSets}/{totalSets} sérií</span></div>
        <div className="flex gap-1"><Btn size="sm" variant="secondary" onClick={() => setSheet('list')}>Plán</Btn><Btn size="sm" variant="danger" onClick={() => setSheet('finish')}>Ukončiť</Btn></div>
      </header>
      <div className="h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800"><div className="h-full bg-sky-500 transition-all" style={{ width: `${totalSets ? (doneSets / totalSets) * 100 : 0}%` }} /></div>

      {msg && <div className="mt-2"><Notice tone="warn">{msg}</Notice></div>}

      {restEnd && (
        <Card className={cx('mt-3 text-center', restBox ? 'ring-2 ring-sky-500' : 'ring-2 ring-emerald-500')}>
          <div className="text-sm text-slate-500">{restBox ? 'Prestávka' : 'Prestávka skončila'}</div>
          <div className="text-6xl font-bold tabular-nums" aria-live="off">{fmtDuration(remaining)}</div>
          <div className="mt-2 flex justify-center gap-2">
            <Btn variant="secondary" onClick={() => { const e = (restEnd ?? Date.now()) - 15000; setRestEnd(e); localStorage.setItem(`rest:${id}`, String(e)) }}>-15 s</Btn>
            <Btn variant="secondary" onClick={() => { const e = Math.max(restEnd ?? 0, Date.now()) + 15000; setRestEnd(e); localStorage.setItem(`rest:${id}`, String(e)) }}>+15 s</Btn>
            <Btn onClick={clearRest}>{restBox ? 'Preskočiť' : 'Ďalej'}</Btn>
          </div>
        </Card>
      )}

      {!doneSets && session.warmupGeneral && !warmDone && (
        <Card className="mt-3"><b>Rozcvička (5 min)</b><Muted>Ľahká aktivita: chôdza, krúženie kĺbov, ľahké série prvého cviku.</Muted><Btn className="mt-2 w-full" variant="secondary" onClick={() => setWarmDone(true)}>Rozcvička hotová</Btn></Card>
      )}

      {!active && (
        <Card className="mt-3 text-center">
          <div className="text-xl font-semibold">Všetky série sú hotové</div>
          <Btn size="xl" className="mt-3 w-full" onClick={() => setSheet('finish')}>Ukončiť tréning</Btn>
        </Card>
      )}

      {active && ex && (
        <>
          <Card className="mt-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                {active.supersetGroup && <div className="text-xs font-semibold uppercase text-sky-700 dark:text-sky-300">Superséria {active.supersetGroup}</div>}
                <div className="text-xl font-bold leading-tight">{ex.nameSk}</div>
                <div className="text-xs text-slate-500">{ex.nameEn}</div>
              </div>
              <Btn size="sm" variant="secondary" onClick={() => { setDetailId(ex.id); setSheet('detail') }}>Detail</Btn>
            </div>
            <div className="mt-2 text-base"><b>Séria {Math.min(mine.length + 1, Math.max(active.prescription.sets, mine.length + 1))} / {active.prescription.sets}</b> · {rxText({ ...active.prescription, loadKg: null })}</div>
            {state?.lastReps?.length ? <Muted>Minule: {state.lastLoadKg != null ? `${fmtKg(state.lastLoadKg)} × ` : ''}{state.lastReps.join(', ')}</Muted> : <Muted>Prvýkrát: vyber váhu, s ktorou zvládneš horný okraj rozsahu pri cieľovom RIR.</Muted>}
            {state?.nextSuggestion?.note && <Muted>{state.nextSuggestion.note}</Muted>}
            {active.note && <p className="mt-1 text-sm text-amber-700 dark:text-amber-300">{active.note}</p>}
            {ex.pelvisNote && <p className="mt-1 text-sm text-slate-500">Panva a trup: {ex.pelvisNote}</p>}
            {active.supersetGroup && next && next.item.id === active.id && next.restSec === 0 && <Muted>Po tejto sérii ide hneď druhý cvik, prestávka až po ňom.</Muted>}
          </Card>

          {isCorr ? (
            <Btn size="xl" className="mt-3 h-20 w-full text-2xl" onClick={doneCorrective}>✓ Hotovo</Btn>
          ) : (
            <>
              {(opt?.weights || opt?.includeBodyweight) && !isHold && (
                <Card className="mt-3">
                  <div className="mb-1 text-sm font-medium text-slate-600 dark:text-slate-300">Váha{sourceKg && opt?.implementsCount === 2 ? ' jednej činky' : ''}{sourceKg && opt?.implementsCount === 1 ? ' (jedna činka)' : ''}</div>
                  <div className="flex items-center gap-2">
                    <button type="button" aria-label="Nižšia váha" className="h-16 w-16 rounded-xl bg-slate-200 text-3xl font-bold active:bg-slate-300 dark:bg-slate-700" onClick={() => { const i = options.indexOf(load); if (i > 0) setLoad(options[i - 1]) }}>-</button>
                    <button type="button" className={cx('h-16 flex-1 rounded-xl bg-slate-100 font-semibold tabular-nums dark:bg-slate-800', load == null ? 'text-lg leading-tight' : 'text-3xl')} onClick={() => setSheet('weight')} aria-label="Vybrať váhu">{load == null ? (sourceKg ? 'Bez záťaže (vlastná váha)' : 'Vlastná váha') : fmtKg(load)}</button>
                    <button type="button" aria-label="Vyššia váha" className="h-16 w-16 rounded-xl bg-slate-200 text-3xl font-bold active:bg-slate-300 dark:bg-slate-700" onClick={() => { const i = options.indexOf(load); if (i >= 0 && i < options.length - 1) setLoad(options[i + 1]) }}>+</button>
                  </div>
                  {options.length > 0 && load != null && options.indexOf(load) === options.length - 1 && <Muted className="mt-1">Toto je najťažšia váha, ktorú tu máš. {ex.progression.harder ? 'Po dosiahnutí horného okraja skús ťažší variant.' : ''}</Muted>}
                </Card>
              )}
              {!opt?.weights && !opt?.includeBodyweight && !isHold && <Muted className="mt-2">{ex.loadType === 'bodyweight' ? 'Vlastná váha.' : 'Bez zadanej váhy (napr. odporová guma).'}</Muted>}
              <Card className="mt-3">
                {isHold ? (
                  <>
                    <div className="mb-1 text-sm font-medium text-slate-600 dark:text-slate-300">Výdrž (s)</div>
                    <Stepper big value={hold} onChange={setHold} step={5} min={5} max={600} />
                  </>
                ) : (
                  <>
                    <div className="mb-1 text-sm font-medium text-slate-600 dark:text-slate-300">Opakovania</div>
                    <Stepper big value={reps} onChange={setReps} min={0} max={100} />
                  </>
                )}
                {!isHold && (
                  <div className="mt-3">
                    <div className="mb-1 text-sm font-medium text-slate-600 dark:text-slate-300">Koľko opakovaní ti ešte zostalo (RIR), voliteľné</div>
                    <div className="flex gap-2">{[0, 1, 2, 3, 4].map((r) => <Chip key={r} active={rir === r} onClick={() => setRir(rir === r ? null : r)} className="flex-1 justify-center px-0">{r === 4 ? '4+' : r}</Chip>)}</div>
                  </div>
                )}
              </Card>
              <Btn size="xl" className="mt-3 h-20 w-full text-2xl" onClick={done}>✓ Séria hotová</Btn>
            </>
          )}

          {mine.length > 0 && (
            <ul className="mt-3 space-y-1 text-sm">
              {mine.map((s) => (
                <li key={s.id} className="flex items-center justify-between rounded-lg bg-slate-100 px-3 py-2 dark:bg-slate-800">
                  <span>{s.setIndex}. {s.loadKg != null ? `${fmtKg(s.loadKg)} × ` : ''}{s.reps ?? (s.holdSec ? `${s.holdSec} s` : '-')}{s.rir != null ? ` · RIR ${s.rir}` : ''}</span>
                  <button type="button" className="h-9 w-9 rounded-lg text-lg active:bg-slate-200 dark:active:bg-slate-700" aria-label="Zmazať sériu" onClick={() => void deleteSet(s.id)}>✕</button>
                </li>
              ))}
            </ul>
          )}

          <div className="mt-3 grid grid-cols-3 gap-2">
            <Btn size="sm" variant="secondary" onClick={() => setSheet('swap')}>Vymeniť</Btn>
            <Btn size="sm" variant="secondary" onClick={() => void skipExercise(active.id).then(() => setSelected(null))}>Preskočiť</Btn>
            <Btn size="sm" variant="secondary" onClick={() => setSheet('add')}>+ Cvik</Btn>
            <Btn size="sm" variant="secondary" onClick={() => void variant('easier')}>Ľahší variant</Btn>
            <Btn size="sm" variant="secondary" onClick={() => void variant('harder')}>Ťažší variant</Btn>
            <Btn size="sm" variant="secondary" onClick={() => setSheet('wrist')}>Bolí zápästie</Btn>
          </div>
        </>
      )}

      <Sheet open={sheet === 'weight'} onClose={() => setSheet(null)} title="Vyber váhu">
        <div className="grid grid-cols-3 gap-2">
          {options.map((w) => <Chip key={String(w)} active={w === load} className="justify-center" onClick={() => { setLoad(w); setSheet(null) }}>{w == null ? 'Vlastná' : fmtKg(w)}</Chip>)}
        </div>
        <Muted className="mt-2">Zobrazené sú len váhy, ktoré na tomto mieste naozaj máš (upravíš ich v nastaveniach).</Muted>
      </Sheet>

      <Sheet open={sheet === 'swap' || sheet === 'wrist'} onClose={() => setSheet(null)} title={sheet === 'wrist' ? 'Bolí ma zápästie' : 'Vymeniť cvik'}>
        {sheet === 'wrist' && <Notice tone="warn">Cvik ukonči a vyber náhradu bez opory o dlane. Ak bolesť pretrváva alebo sa vracia, obráť sa na fyzioterapeuta alebo lekára.</Notice>}
        <ul className="mt-2 space-y-1">
          {alts.map((a) => (
            <li key={a.ex.id}><button type="button" className="w-full rounded-xl p-3 text-left active:bg-slate-100 dark:active:bg-slate-800" onClick={() => void applySwap(a.ex, a.note ? `Zápästie: ${a.note}` : undefined)}>
              <div className="font-medium">{a.ex.nameSk}</div><div className="text-xs text-slate-500">{a.ex.nameEn}</div>
              {a.note && <div className="text-xs text-amber-700 dark:text-amber-300">Zápästie: {a.note}</div>}
            </button></li>
          ))}
          {!alts.length && <li className="text-sm text-slate-500">Žiadna vhodná náhrada.</li>}
        </ul>
      </Sheet>

      <Sheet open={sheet === 'add'} onClose={() => setSheet(null)} title="Pridať cvik">
        <input className="mb-2 w-full" placeholder="Hľadať cvik" value={query} onChange={(e) => setQuery(e.target.value)} />
        <ul className="space-y-1">
          {addList.map((p) => (
            <li key={p.ex.id}><button type="button" className="w-full rounded-xl p-3 text-left active:bg-slate-100 dark:active:bg-slate-800" onClick={async () => { if (location) { await addExerciseToSession(id, p.ex, prescribe(p.ex, location, undefined, rules)); setSheet(null); setQuery('') } }}>
              <div className="font-medium">{p.ex.nameSk}</div><div className="text-xs text-slate-500">{p.ex.nameEn}</div>
            </button></li>
          ))}
        </ul>
      </Sheet>

      <Sheet open={sheet === 'detail'} onClose={() => setSheet(null)} title="Detail cviku">
        {detailId && byId.get(detailId) && <ExerciseView ex={byId.get(detailId)!} onOpen={(i) => setDetailId(i)} />}
      </Sheet>

      <Sheet open={sheet === 'list'} onClose={() => setSheet(null)} title="Plán tréningu">
        <ul className="space-y-1">
          {items.map((i) => {
            const n = sets.filter((s) => s.sessionExerciseId === i.id && s.kind === 'work').length
            return (
              <li key={i.id}><button type="button" className={cx('flex w-full items-center justify-between rounded-xl p-3 text-left active:bg-slate-100 dark:active:bg-slate-800', i.id === active?.id && 'bg-sky-50 dark:bg-sky-950')} onClick={() => { setSelected(i.id); setSheet(null) }}>
                <span className={cx(i.status === 'skipped' && 'text-slate-400 line-through')}>{i.supersetGroup ? `${i.supersetGroup}: ` : ''}{i.exerciseNameSk}{i.isCorrective ? ' (korekcia)' : ''}</span>
                <span className="text-sm tabular-nums text-slate-500">{n}/{i.prescription.sets}</span>
              </button></li>
            )
          })}
        </ul>
      </Sheet>

      <Sheet open={sheet === 'finish'} onClose={() => setSheet(null)} title="Ukončiť tréning">
        <p className="mb-3">Hotových sérií: <b>{doneSets}</b> z {totalSets}. Čas: {fmtDuration(elapsed)}.</p>
        <div className="space-y-2">
          {doneSets > 0 ? <Btn size="lg" className="w-full" onClick={() => void finish()}>Ukončiť a uložiť</Btn> : <Muted>Zatiaľ nie je zapísaná žiadna séria.</Muted>}
          <Btn size="lg" variant="danger" className="w-full" onClick={() => void discard()}>Zahodiť tréning</Btn>
          <Btn size="lg" variant="secondary" className="w-full" onClick={() => setSheet(null)}>Pokračovať v tréningu</Btn>
        </div>
      </Sheet>
    </div>
  )
}
