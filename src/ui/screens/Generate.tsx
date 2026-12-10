// "Right now" workout generation: location, body part, time -> preview -> start.
import { useState } from 'react'
import { useApp } from '../../app/context'
import { nav } from '../../app/router'
import { alternativesFor, estimateSec, FOCUS_LABEL, generate, prescribe, wristNote, type Focus } from '../../core/generator'
import { MUSCLE_SK, fmtDuration, rxText } from '../../core/text'
import type { PlanItem, Workout } from '../../core/types'
import { getSetting } from '../../db/db'
import { abandonSession, finishSession, lastActivity, loadExerciseStates, loadHistory, startSession } from '../../db/repo'
import { ExerciseView } from '../ExerciseView'
import { Btn, Card, Chip, Muted, Notice, Page, Sheet, Toggle } from '../kit'

const FOCI: Focus[] = ['full', 'upper', 'lower', 'push', 'pull', 'legs', 'muscles']
const TIMES: (number | null)[] = [20, 30, 45, 60, 90, null]
const MUSCLES = ['chest', 'lats', 'middle back', 'shoulders', 'biceps', 'triceps', 'forearms', 'quadriceps', 'hamstrings', 'glutes', 'calves', 'abdominals', 'traps', 'lower back']
const LAST_KEY = 'generate:last'

interface LastChoice { locId?: string; focus?: Focus; time?: number | null; muscles?: string[]; warmup?: boolean; corrective?: boolean }
const readLast = (): LastChoice => { try { return JSON.parse(localStorage.getItem(LAST_KEY) ?? '{}') as LastChoice } catch { return {} } }

export function Generate() {
  const { locations, rules, exercises, byId, limitations, prefs, activeSession } = useApp()
  const last = readLast()
  const [locId, setLocId] = useState(locations.some((l) => l.id === last.locId) ? last.locId! : locations.find((l) => l.kind === 'home')?.id ?? locations[0]?.id ?? '')
  const [focus, setFocus] = useState<Focus>(last.focus ?? 'full')
  const [muscles, setMuscles] = useState<string[]>(last.muscles ?? [])
  const [time, setTime] = useState<number | null>(last.time === undefined ? 45 : last.time)
  const [warmup, setWarmup] = useState(last.warmup ?? true)
  const [corrective, setCorrective] = useState(last.corrective ?? false)
  const [w, setW] = useState<Workout | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [swap, setSwap] = useState<{ bi: number; ii: number } | null>(null)
  const [detail, setDetail] = useState<string | null>(null)
  const location = locations.find((l) => l.id === locId)
  const tilt = limitations.find((l) => l.code === 'pelvic_tilt' && l.status === 'active')

  async function make() {
    if (!location) return
    setBusy(true); setError('')
    try {
      localStorage.setItem(LAST_KEY, JSON.stringify({ locId, focus, time, muscles, warmup, corrective } satisfies LastChoice))
      const [history, states, carry] = await Promise.all([loadHistory(), loadExerciseStates(), getSetting('carryOver')])
      setW(generate({ exercises, rules, location, focus, muscles, budgetMin: time, warmupGeneral: warmup, corrective, limitations, prefs, states, history, carryOver: carry }))
    } catch (e) { setError(String((e as Error).message ?? e)) } finally { setBusy(false) }
  }

  async function start() {
    if (!w || busy) return
    setBusy(true); setError('')
    try { nav(`/workout/${await startSession(w, byId, 'manual')}`) } catch (e) { setError(String((e as Error).message ?? e)) } finally { setBusy(false) }
  }

  /** Unfinished workout: finish it at the time of its last set (discard it if it has no sets), then a new one can be started. */
  async function closeActive() {
    if (!activeSession) return
    const lastSet = await lastActivity(activeSession.id)
    if (lastSet) await finishSession(activeSession.id, { byId, rules, locations }, { endedAt: lastSet })
    else await abandonSession(activeSession.id)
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
    const blocks = w.blocks.map((b, bi) => bi !== swap.bi ? b : { ...b, items: b.items.map((it, ii): PlanItem => ii !== swap.ii ? it : { ...it, exerciseId: exId, rx: prescribe(ex, location, states[exId], rules), note: undefined }) })
    setW(retime({ ...w, blocks }))
    setSwap(null)
  }

  const current = swap && w ? w.blocks[swap.bi].items[swap.ii] : null
  const alts = current && location ? alternativesFor(current.exerciseId, { exercises, location, limitations, prefs, history: [], rules }, w!.blocks.flatMap((b) => b.items.map((i) => i.exerciseId))).slice(0, 25) : []

  if (activeSession) {
    return (
      <Page title="Tréning na teraz">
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
            <div className="flex items-baseline justify-between"><h2 className="text-lg font-semibold">{location.name} · {FOCUS_LABEL[focus]}</h2><span className="text-lg font-bold">~{Math.round(w.estimateSec / 60)} min</span></div>
            <Muted>{time ? `Zadaný čas: ${time} min.` : 'Bez časového limitu.'} Odhad predpokladá {rules.time.workSecDefault} s na sériu.</Muted>
          </Card>
          {w.warning && <Notice tone="warn">{w.warning}</Notice>}
          {w.applied.length > 0 && <Muted>Skrátenie kvôli času: {w.applied.join(', ')}.</Muted>}
          {w.dropped.length > 0 && <Notice>Nezmestilo sa: {w.dropped.join(', ')}.</Notice>}
          {w.moved.map((m) => <Notice key={m} tone="warn">{m}</Notice>)}
          {w.warmupGeneral && <Card><b>Rozcvička</b><Muted>5 minút ľahkej aktivity. Pri prvom ťažšom cviku 1 až 2 rozcvičkové série s menšou váhou.</Muted></Card>}
          {w.blocks.map((b, bi) => (
            <Card key={bi} className={b.items.length > 1 ? 'ring-2 ring-sky-300 dark:ring-sky-800' : ''}>
              {b.items.length > 1 && <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-sky-700 dark:text-sky-300">Superséria · {b.why}</div>}
              {b.items.map((it, ii) => {
                const ex = byId.get(it.exerciseId)!
                const wn = wristNote(ex, limitations)
                return (
                  <div key={it.exerciseId} className={ii > 0 ? 'mt-3 border-t border-slate-200 pt-3 dark:border-slate-800' : ''}>
                    <div className="flex items-start justify-between gap-2">
                      <button type="button" className="min-w-0 text-left" onClick={() => setDetail(ex.id)}><div className="font-semibold underline decoration-dotted underline-offset-4">{ex.nameSk}</div><div className="text-xs text-slate-500 dark:text-slate-400">{ex.nameEn}</div></button>
                      <div className="flex shrink-0 gap-1"><Btn size="sm" variant="secondary" onClick={() => setSwap({ bi, ii })}>Vymeniť</Btn><Btn size="sm" variant="ghost" aria-label={`Odobrať ${ex.nameSk}`} onClick={() => remove(bi, ii)}>✕</Btn></div>
                    </div>
                    <div className="mt-1 text-base">{rxText(it.rx)}{b.items.length === 1 ? ` · prestávka ${it.rx.restSec} s` : ''}</div>
                    {ii === 0 && b.warmupSets > 0 && <Muted>{b.warmupSets} rozcvičková séria s 40 až 50 % pracovnej váhy.</Muted>}
                    {wn && <p className="mt-1 text-sm text-amber-700 dark:text-amber-300">Zápästie: {wn}</p>}
                    {it.note && <p className="mt-1 text-sm text-amber-700 dark:text-amber-300">{it.note}</p>}
                    {ex.pelvisNote && <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">Panva a trup: {ex.pelvisNote}</p>}
                  </div>
                )
              })}
            </Card>
          ))}
          {w.corrective.length > 0 && (
            <Card>
              <b>Korekčný blok</b>
              <ul className="mt-1 space-y-1 text-sm">{w.corrective.map((c) => <li key={c.exerciseId}>{byId.get(c.exerciseId)?.nameSk}: {c.sets} × {c.reps ? `${c.reps}` : ''}{c.reps && c.holdSec ? ' × ' : ''}{c.holdSec ? `${c.holdSec} s` : ''}{c.note ? ` (${c.note})` : ''}</li>)}</ul>
              <Muted className="mt-1">{fmtDuration(estimateSec({ blocks: [], warmupGeneral: false, corrective: w.corrective }, rules))} min. Je to mobilita a posilnenie, nie oprava panvy. Pri bolesti sa obráť na fyzioterapeuta.</Muted>
            </Card>
          )}
          <div className="sticky bottom-20 flex gap-2">
            <Btn size="lg" variant="secondary" onClick={make}>Znova</Btn>
            <Btn size="lg" className="flex-1" disabled={busy} onClick={start}>Začať tréning</Btn>
          </div>
        </>
      )}
      <Sheet open={!!swap} onClose={() => setSwap(null)} title="Vymeniť cvik">
        {current && <Muted className="mb-2">Náhrady za {byId.get(current.exerciseId)?.nameSk} dostupné na mieste a bez porušenia obmedzení.</Muted>}
        <ul className="space-y-1">
          {alts.map((a) => (
            <li key={a.ex.id}><button type="button" className="w-full rounded-xl p-3 text-left active:bg-slate-100 dark:active:bg-slate-800" onClick={() => doSwap(a.ex.id)}>
              <div className="font-medium">{a.ex.nameSk}{prefs[a.ex.id]?.favorite ? ' ★' : ''}</div>
              <div className="text-xs text-slate-500 dark:text-slate-400">{a.ex.nameEn}</div>
              {a.note && <div className="text-xs text-amber-700 dark:text-amber-300">Zápästie: {a.note}</div>}
            </button></li>
          ))}
          {!alts.length && <li className="text-sm text-slate-500 dark:text-slate-400">Žiadna vhodná náhrada.</li>}
        </ul>
      </Sheet>
      <Sheet open={!!detail} onClose={() => setDetail(null)} title="Detail cviku">
        {detail && byId.get(detail) && <ExerciseView ex={byId.get(detail)!} onOpen={setDetail} />}
      </Sheet>
    </Page>
  )
}
