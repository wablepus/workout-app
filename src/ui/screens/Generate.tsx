// "Right now" workout generation: location, body part, time -> preview (with a walkthrough of the exercises) -> start.
// The preview is kept in localStorage, so swaps and removals survive leaving the screen or Android closing the app.
import { useEffect, useState } from 'react'
import { useApp } from '../../app/context'
import { nav } from '../../app/router'
import { alternativesFor, estimateSec, FOCUS_LABEL, generate, inheritTimeCut, prescribe, wristNote, type Focus } from '../../core/generator'
import { MUSCLE_SK, fmtDuration, rxText } from '../../core/text'
import type { Exercise, PlanItem, Workout } from '../../core/types'
import { getSetting } from '../../db/db'
import { closeStaleSession, loadExerciseStates, loadHistory, startSession } from '../../db/repo'
import { ExerciseThumb, prefetchImages } from '../ExerciseImage'
import { ExercisePicker } from '../ExercisePicker'
import { PlanWalkthrough, type WalkEntry } from '../PlanWalkthrough'
import { Btn, Card, Chip, Muted, Notice, Page, Sheet, Toggle } from '../kit'

const FOCI: Focus[] = ['full', 'upper', 'lower', 'push', 'pull', 'legs', 'muscles']
const TIMES: (number | null)[] = [20, 30, 45, 60, 90, null]
const MUSCLES = ['chest', 'lats', 'middle back', 'shoulders', 'biceps', 'triceps', 'forearms', 'quadriceps', 'hamstrings', 'glutes', 'calves', 'abdominals', 'traps', 'lower back']
const LAST_KEY = 'generate:last'
const DRAFT_KEY = 'generate:draft'
const DRAFT_MAX_AGE_MS = 12 * 3600 * 1000

interface LastChoice { locId?: string; focus?: Focus; time?: number | null; muscles?: string[]; warmup?: boolean; corrective?: boolean }
const readLast = (): LastChoice => { try { return JSON.parse(localStorage.getItem(LAST_KEY) ?? '{}') as LastChoice } catch { return {} } }

interface Draft { w: Workout; savedAt: number }
/** Preview saved earlier, if it is recent and everything in it still exists. */
function readDraft(byId: Map<string, Exercise>, locationIds: string[]): Workout | null {
  try {
    const d = JSON.parse(localStorage.getItem(DRAFT_KEY) ?? 'null') as Draft | null
    if (!d || Date.now() - d.savedAt > DRAFT_MAX_AGE_MS || !locationIds.includes(d.w.locationId)) return null
    const ids = [...d.w.blocks.flatMap((b) => b.items.map((i) => i.exerciseId)), ...d.w.corrective.map((c) => c.exerciseId)]
    return ids.every((id) => byId.has(id)) ? d.w : null
  } catch { return null }
}
const saveDraft = (w: Workout | null) => { if (w) localStorage.setItem(DRAFT_KEY, JSON.stringify({ w, savedAt: Date.now() } satisfies Draft)); else localStorage.removeItem(DRAFT_KEY) }

/** Position of a walkthrough entry in the plan: a main block item, or a corrective item (no swap or remove there). */
type EntryRef = { bi: number; ii: number } | null

export function Generate() {
  const { locations, rules, exercises, byId, limitations, prefs, activeSession, settings } = useApp()
  const last = readLast()
  const [locId, setLocId] = useState(locations.some((l) => l.id === last.locId) ? last.locId! : locations.find((l) => l.kind === 'home')?.id ?? locations[0]?.id ?? '')
  const [focus, setFocus] = useState<Focus>(last.focus ?? 'full')
  const [muscles, setMuscles] = useState<string[]>(last.muscles ?? [])
  const [time, setTime] = useState<number | null>(last.time === undefined ? 45 : last.time)
  const [warmup, setWarmup] = useState(last.warmup ?? true)
  const [corrective, setCorrective] = useState(last.corrective ?? false)
  const [w, setWState] = useState<Workout | null>(() => readDraft(byId, locations.map((l) => l.id)))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [swap, setSwap] = useState<{ bi: number; ii: number } | null>(null)
  const [walkAt, setWalkAt] = useState<number | null>(null)
  const setW = (next: Workout | null) => { setWState(next); saveDraft(next) }
  const location = locations.find((l) => l.id === (w?.locationId ?? locId))
  const tilt = limitations.find((l) => l.code === 'pelvic_tilt' && l.status === 'active')

  // images of the previewed exercises are downloaded in advance (offline in the gym)
  const planIds = w ? [...w.blocks.flatMap((b) => b.items.map((i) => i.exerciseId)), ...w.corrective.map((c) => c.exerciseId)] : []
  useEffect(() => { if (settings.showImages && planIds.length) prefetchImages(planIds.map((id) => byId.get(id))) }, [planIds.join(','), settings.showImages]) // eslint-disable-line react-hooks/exhaustive-deps

  async function make() {
    const loc = locations.find((l) => l.id === locId)
    if (!loc) return
    setBusy(true); setError('')
    try {
      localStorage.setItem(LAST_KEY, JSON.stringify({ locId, focus, time, muscles, warmup, corrective } satisfies LastChoice))
      const [history, states, carry] = await Promise.all([loadHistory(), loadExerciseStates(), getSetting('carryOver')])
      setW(generate({ exercises, rules, location: loc, focus, muscles, budgetMin: time, warmupGeneral: warmup, corrective, limitations, prefs, states, history, carryOver: carry }))
    } catch (e) { setError(String((e as Error).message ?? e)) } finally { setBusy(false) }
  }

  async function start() {
    if (!w || busy) return
    setBusy(true); setError('')
    try {
      const sid = await startSession(w, byId, 'manual')
      saveDraft(null)
      nav(`/workout/${sid}`, walkAt != null) // from the walkthrough: replace its history entry, so Back from the workout does not land in the overlay
    } catch (e) { setError(String((e as Error).message ?? e)) } finally { setBusy(false) }
  }

  /** Unfinished workout: finish it at the time of its last set (discard it if it has no sets), then a new one can be started. */
  async function closeActive() {
    if (!activeSession) return
    setError('')
    try { await closeStaleSession(activeSession.id, { byId, rules, locations }) } catch (e) { setError(String((e as Error).message ?? e)) }
  }

  const retime = (next: Workout): Workout => ({ ...next, estimateSec: estimateSec(next, rules) })
  const remove = (bi: number, ii: number) => {
    if (!w) return
    const blocks = w.blocks.map((b, i) => (i === bi ? { ...b, items: b.items.filter((_, j) => j !== ii) } : b)).filter((b) => b.items.length)
    setW(retime({ ...w, blocks }))
  }
  async function doSwap(exId: string) {
    if (!w || !swap || !location) return
    const states = await loadExerciseStates()
    const ex = byId.get(exId)!
    const blocks = w.blocks.map((b, bi) => bi !== swap.bi ? b : {
      ...b,
      items: b.items.map((it, ii): PlanItem => {
        if (ii !== swap.ii) return it
        const rx = prescribe(ex, location, states[exId], rules)
        return { ...it, exerciseId: exId, rx: w.budgetMin != null ? inheritTimeCut(rx, it.rx) : rx, note: undefined } // a swap must not make a time-limited workout longer
      }),
    })
    setW(retime({ ...w, blocks }))
    setSwap(null)
  }

  const current = swap && w ? w.blocks[swap.bi]?.items[swap.ii] : null
  const alts = current && location ? alternativesFor(current.exerciseId, { exercises, location, limitations, prefs, history: [], rules }, planIds).slice(0, 25) : []

  if (activeSession) {
    return (
      <Page title="Tréning na teraz">
        {error && <Notice tone="danger">{error}</Notice>}
        <Card className="ring-2 ring-sky-500">
          <h2 className="text-lg font-semibold">Máš rozpracovaný tréning</h2>
          <Muted>Nový tréning sa dá začať až po ukončení rozpracovaného.</Muted>
          <div className="mt-3 space-y-2">
            <Btn size="lg" className="w-full" onClick={() => nav(`/workout/${activeSession.id}`)}>Pokračovať v ňom</Btn>
            <Btn size="lg" variant="secondary" className="w-full" onClick={() => void closeActive()}>Ukončiť ho (k času poslednej série)</Btn>
          </div>
        </Card>
      </Page>
    )
  }

  // walkthrough entries in plan order, then the corrective block
  const refs: EntryRef[] = []
  const entries: WalkEntry[] = []
  if (w) {
    w.blocks.forEach((b, bi) => b.items.forEach((it, ii) => {
      const ex = byId.get(it.exerciseId)
      if (!ex) return
      refs.push({ bi, ii })
      entries.push({ key: `${bi}-${ii}-${it.exerciseId}`, ex, rx: `${rxText(it.rx)} · pauza ${it.rx.restSec} s`, group: b.items.length > 1 ? `Superséria · ${b.why ?? ''}`.replace(/ · $/, '') : undefined, note: it.note })
    }))
    for (const c of w.corrective) {
      const ex = byId.get(c.exerciseId)
      if (!ex) continue
      refs.push(null)
      entries.push({ key: `corr-${c.exerciseId}`, ex, rx: `${c.sets} × ${[c.reps ? `${c.reps}` : '', c.holdSec ? `${c.holdSec} s` : ''].filter(Boolean).join(' × ')}`, group: 'Korekčný blok', note: c.note })
    }
  }
  const nExercises = w ? w.blocks.reduce((n, b) => n + b.items.length, 0) : 0
  const nSets = w ? w.blocks.reduce((n, b) => n + b.items.reduce((m, i) => m + i.rx.sets, 0), 0) : 0
  const entryIndex = (bi: number, ii: number) => refs.findIndex((r) => r?.bi === bi && r?.ii === ii)

  return (
    <Page title="Tréning na teraz" onBack={w ? () => setW(null) : undefined}>
      {error && <Notice tone="danger">{error}</Notice>}
      {!w && (
        <>
          <Card className="space-y-3">
            <div><h2 className="mb-2 font-semibold">Miesto</h2><div className="flex flex-wrap gap-2">{locations.map((l) => <Chip key={l.id} active={l.id === locId} onClick={() => setLocId(l.id)}>{l.name}</Chip>)}</div></div>
            <div><h2 className="mb-2 font-semibold">Partia</h2><div className="flex flex-wrap gap-2">{FOCI.map((f) => <Chip key={f} active={f === focus} onClick={() => setFocus(f)}>{FOCUS_LABEL[f]}</Chip>)}</div></div>
            {focus === 'muscles' && <div className="flex flex-wrap gap-2">{MUSCLES.map((m) => <Chip key={m} active={muscles.includes(m)} onClick={() => setMuscles((s) => (s.includes(m) ? s.filter((x) => x !== m) : [...s, m]))}>{MUSCLE_SK[m]}</Chip>)}</div>}
            <div><h2 className="mb-2 font-semibold">Čas</h2><div className="flex flex-wrap gap-2">{TIMES.map((t) => <Chip key={String(t)} active={t === time} onClick={() => setTime(t)}>{t ? `${t} min` : 'Bez limitu'}</Chip>)}</div></div>
            <Toggle label="Všeobecná rozcvička (5 min)" hint="Pri krátkom čase sa vynechá ako prvá." checked={warmup} onChange={setWarmup} />
            <Toggle label="Korekčný blok (panva a trup)" hint={tilt ? 'Približne 7 až 10 minút na konci tréningu.' : 'Obmedzenie panvy je vypnuté v nastaveniach.'} checked={corrective} onChange={setCorrective} />
          </Card>
          <Btn size="xl" className="w-full" disabled={busy || !location || (focus === 'muscles' && !muscles.length)} onClick={make}>{busy ? 'Skladám…' : 'Vygenerovať'}</Btn>
        </>
      )}
      {w && location && (
        <>
          <Card>
            <div className="flex items-baseline justify-between gap-2"><h2 className="text-lg font-semibold">{location.name} · {FOCUS_LABEL[w.focus as Focus] ?? w.focus}</h2><span className="shrink-0 text-lg font-bold">~{Math.round(w.estimateSec / 60)} min</span></div>
            <div className="mt-1 flex flex-wrap gap-1 text-sm">
              <span className="rounded-full bg-slate-100 px-2 py-0.5 dark:bg-slate-800">{nExercises} cvikov</span>
              <span className="rounded-full bg-slate-100 px-2 py-0.5 dark:bg-slate-800">{nSets} sérií</span>
              {w.corrective.length > 0 && <span className="rounded-full bg-slate-100 px-2 py-0.5 dark:bg-slate-800">korekčný blok</span>}
            </div>
            <Muted className="mt-1">{w.budgetMin ? `Zadaný čas: ${w.budgetMin} min.` : 'Bez časového limitu.'} Odhad predpokladá {rules.time.workSecDefault} s na sériu.</Muted>
            {entries.length > 0 && <Btn size="lg" variant="secondary" className="mt-3 w-full" onClick={() => setWalkAt(0)}>Prejsť cviky jeden po druhom ({entries.length})</Btn>}
          </Card>
          {w.warning && <Notice tone="warn">{w.warning}</Notice>}
          {w.applied.length > 0 && <Muted>Skrátenie kvôli času: {w.applied.join(', ')}.</Muted>}
          {w.dropped.length > 0 && <Notice>Nezmestilo sa: {w.dropped.join(', ')}.</Notice>}
          {w.moved.map((m) => <Notice key={m} tone="warn">{m}</Notice>)}
          {w.warmupGeneral && <Card><b>Rozcvička</b><Muted>5 minút ľahkej aktivity. Pri prvom ťažšom cviku 1 až 2 rozcvičkové série s menšou váhou.</Muted></Card>}
          {w.blocks.map((b, bi) => (
            <Card key={bi} className={b.items.length > 1 ? 'ring-2 ring-sky-300 dark:ring-sky-800' : ''}>
              {b.items.length > 1 && <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-sky-700 dark:text-sky-300">Superséria{b.why ? ` · ${b.why}` : ''} · prestávka po kole {Math.max(...b.items.map((i) => i.rx.restSec))} s</div>}
              {b.items.map((it, ii) => {
                const ex = byId.get(it.exerciseId)
                if (!ex) return null
                const wn = wristNote(ex, limitations)
                return (
                  <div key={`${ii}-${it.exerciseId}`} className={ii > 0 ? 'mt-3 border-t border-slate-200 pt-3 dark:border-slate-800' : ''}>
                    <div className="flex items-start gap-3">
                      <ExerciseThumb ex={ex} onClick={() => setWalkAt(entryIndex(bi, ii))} />
                      <div className="min-w-0 flex-1">
                        <button type="button" className="block text-left" onClick={() => setWalkAt(entryIndex(bi, ii))}>
                          <span className="block font-semibold leading-tight">{ex.nameSk}</span>
                          <span className="block text-xs text-slate-500 dark:text-slate-400">{ex.nameEn}</span>
                        </button>
                        <div className="mt-1 text-base">{rxText(it.rx)}{b.items.length === 1 ? ` · pauza ${it.rx.restSec} s` : ''}</div>
                        {ii === 0 && b.warmupSets > 0 && <Muted>{b.warmupSets} rozcvičková séria s 40 až 50 % pracovnej váhy.</Muted>}
                        {wn && <p className="mt-1 text-sm text-amber-700 dark:text-amber-300">Zápästie: {wn}</p>}
                        {it.note && <p className="mt-1 text-sm text-amber-700 dark:text-amber-300">{it.note}</p>}
                      </div>
                    </div>
                    <div className="mt-2 flex gap-2">
                      <Btn size="sm" variant="secondary" className="flex-1" onClick={() => setSwap({ bi, ii })}>Vymeniť</Btn>
                      <Btn size="sm" variant="ghost" aria-label={`Odobrať ${ex.nameSk}`} onClick={() => remove(bi, ii)}>Odobrať</Btn>
                    </div>
                  </div>
                )
              })}
            </Card>
          ))}
          {w.corrective.length > 0 && (
            <Card>
              <b>Korekčný blok</b>
              <ul className="mt-2 space-y-2 text-sm">
                {w.corrective.map((c) => {
                  const ex = byId.get(c.exerciseId)
                  const k = refs.findIndex((r, i) => r === null && entries[i]?.key === `corr-${c.exerciseId}`)
                  return (
                    <li key={c.exerciseId} className="flex items-center gap-3">
                      {ex && <ExerciseThumb ex={ex} size="sm" onClick={() => setWalkAt(k)} />}
                      <span>{ex?.nameSk}: {c.sets} × {c.reps ? `${c.reps}` : ''}{c.reps && c.holdSec ? ' × ' : ''}{c.holdSec ? `${c.holdSec} s` : ''}{c.note ? ` (${c.note})` : ''}</span>
                    </li>
                  )
                })}
              </ul>
              <Muted className="mt-2">{fmtDuration(estimateSec({ blocks: [], warmupGeneral: false, corrective: w.corrective }, rules))} min. Je to mobilita a posilnenie, nie oprava panvy. Pri bolesti sa obráť na fyzioterapeuta.</Muted>
            </Card>
          )}
          <div className="sticky bottom-20 flex gap-2">
            <Btn size="lg" variant="secondary" onClick={make}>Znova</Btn>
            <Btn size="lg" className="flex-1" disabled={busy} onClick={start}>Začať tréning</Btn>
          </div>
        </>
      )}
      {walkAt != null && entries.length > 0 && (
        <PlanWalkthrough entries={entries} start={walkAt} onClose={() => setWalkAt(null)}
          actions={(_, i) => {
            const r = refs[i]
            return r ? (
              <>
                <Btn variant="secondary" className="flex-1" onClick={() => setSwap(r)}>Vymeniť</Btn>
                <Btn variant="secondary" onClick={() => remove(r.bi, r.ii)}>Odobrať</Btn>
              </>
            ) : null
          }}
          finalAction={<Btn size="lg" className="flex-1" disabled={busy} onClick={start}>Začať tréning</Btn>} />
      )}
      <Sheet open={!!swap} onClose={() => setSwap(null)} title="Vymeniť cvik">
        {current && <Muted className="mb-2">Náhrady za {byId.get(current.exerciseId)?.nameSk} dostupné na mieste a bez porušenia obmedzení.</Muted>}
        <ExercisePicker list={alts} onPick={(e) => void doSwap(e.id)} />
      </Sheet>
    </Page>
  )
}
