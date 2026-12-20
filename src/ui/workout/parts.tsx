// Building blocks of the workout screen: clock, rest strip, timers, progress by exercise, note chips, stepper rows, superset badge,
// the "Neponúkať tento cvik" action (also used in the preview's swap sheet).
import { type ReactNode, type RefObject, useEffect, useRef, useState } from 'react'
import { useApp } from '../../app/context'
import { HOLD_IDLE, cancelHold, startHold, tickHold, type ExerciseProgress, type HoldRun } from '../../core/session'
import { count, fmtDuration } from '../../core/text'
import type { BanReason, Exercise, ExercisePref } from '../../core/types'
import { hideExercise, restorePref } from '../../db/repo'
import { beep, vibrate } from '../../hooks/device'
import { Btn, cx } from '../kit'

export function Clock({ since }: { since: string }) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t) }, [])
  return <>{fmtDuration(Math.max(0, Math.floor((now - new Date(since).getTime()) / 1000)))}</>
}

/** Alert at the end of a countdown (sound needs an AudioContext unlocked by an earlier tap). */
function alertEnd(sound: boolean, vibration: boolean, audio: RefObject<AudioContext | null>) {
  if (vibration) vibrate([250, 120, 250])
  if (sound && audio.current) beep(audio.current)
}

/**
 * Rest strip: its own timer (re-renders only itself), sound and vibration at the end. It sits right above the main button (thumb reach);
 * all its buttons are secondary, so it does not compete with the main button. After the end it stays and shows how long the rest has run over.
 */
export function RestStrip({ restEnd, setRestEnd, sound, vibration, audio }: { restEnd: number; setRestEnd: (v: number) => void; sound: boolean; vibration: boolean; audio: RefObject<AudioContext | null> }) {
  const [now, setNow] = useState(Date.now())
  const alerted = useRef<number | null>(null)
  const running = now < restEnd
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), running ? 250 : 1000); return () => clearInterval(t) }, [running, restEnd])
  useEffect(() => {
    if (now >= restEnd && alerted.current !== restEnd) {
      alerted.current = restEnd
      if (now - restEnd < 20000) alertEnd(sound, vibration, audio) // not after returning to an old rest
    }
  }, [now, restEnd, sound, vibration, audio])
  const remaining = Math.max(0, Math.ceil((restEnd - now) / 1000))
  // secondary look (the main button stays the only primary action); tight padding, so the row fits up to the "Väčšia" text size
  const btn = 'min-h-12 select-none rounded-xl bg-slate-200 px-2.5 text-sm font-semibold text-slate-900 active:bg-slate-300 dark:bg-slate-700 dark:text-slate-100 dark:active:bg-slate-600'
  return (
    // the time never gets cut: with the largest text the buttons wrap to a second row instead
    <div className={cx('mb-2 flex min-h-16 flex-wrap items-center gap-x-2 gap-y-1 rounded-xl px-3 py-1.5', running ? 'bg-sky-100 dark:bg-sky-950' : 'bg-emerald-100 dark:bg-emerald-950')}>
      {running ? (
        <>
          <div className="mr-auto shrink-0">
            <div className="text-xs font-medium text-sky-800 dark:text-sky-200">Prestávka</div>
            <div className="text-3xl font-bold leading-none tabular-nums" aria-label="Zostávajúca prestávka">{fmtDuration(remaining)}</div>
          </div>
          <div className="ml-auto flex gap-2">
            <button type="button" className={btn} aria-label="Skrátiť o 15 sekúnd" onClick={() => setRestEnd(restEnd - 15000)}>-15</button>
            <button type="button" className={btn} aria-label="Predĺžiť o 15 sekúnd" onClick={() => setRestEnd(Math.max(restEnd, Date.now()) + 15000)}>+15</button>
            <button type="button" className={btn} onClick={() => setRestEnd(Date.now())}>Preskočiť</button>
          </div>
        </>
      ) : (
        <div className="flex-1 text-base font-medium text-emerald-900 dark:text-emerald-100" aria-live="polite">
          Prestávka skončila <span className="text-sm font-normal tabular-nums">· navyše {fmtDuration(Math.floor((now - restEnd) / 1000))}</span>
        </div>
      )}
    </div>
  )
}

/** Stopwatch for holds of a variable length (logs how long the hold lasted). */
export function HoldTimer({ onStop }: { onStop: (sec: number) => void }) {
  const [start, setStart] = useState<number | null>(null)
  const [now, setNow] = useState(Date.now())
  useEffect(() => { if (!start) return; const t = setInterval(() => setNow(Date.now()), 200); return () => clearInterval(t) }, [start])
  if (!start) return <Btn variant="secondary" className="mt-2 w-full" onClick={() => { setStart(Date.now()); setNow(Date.now()) }}>Spustiť stopky</Btn>
  const sec = Math.floor((now - start) / 1000)
  return <Btn className="mt-2 w-full" onClick={() => { onStop(Math.max(1, sec)); setStart(null) }}>Stop · {sec} s</Btn>
}

/** Countdown for fixed holds (corrective block): alerts at the end. */
export function Countdown({ sec, sound, vibration, audio }: { sec: number; sound: boolean; vibration: boolean; audio: RefObject<AudioContext | null> }) {
  const [end, setEnd] = useState<number | null>(null)
  const [now, setNow] = useState(Date.now())
  useEffect(() => { if (!end) return; const t = setInterval(() => setNow(Date.now()), 200); return () => clearInterval(t) }, [end])
  useEffect(() => { if (end && now >= end) { alertEnd(sound, vibration, audio); setEnd(null) } }, [now, end, sound, vibration, audio])
  if (!end) return <Btn variant="secondary" className="mt-2 w-full" onClick={() => { setEnd(Date.now() + sec * 1000); setNow(Date.now()) }}>Odpočítať {sec} s</Btn>
  return <Btn variant="secondary" className="mt-2 w-full text-2xl tabular-nums" onClick={() => setEnd(null)}>{Math.max(0, Math.ceil((end - now) / 1000))} s · zrušiť</Btn>
}

/**
 * Interval hold timer for holds with a count (e.g. 10 holds of 6 s, U-13 and F-11): a large counter, a countdown per hold,
 * sound and vibration at the end of each hold. The next hold starts on a tap: the prescription has no pause between holds,
 * so the app does not invent one. When all are done it says so; the set is logged with the main button.
 */
export function HoldIntervals({ total, holdSec, sound, vibration, audio }: { total: number; holdSec: number; sound: boolean; vibration: boolean; audio: RefObject<AudioContext | null> }) {
  const [run, setRun] = useState<HoldRun>(HOLD_IDLE)
  const [now, setNow] = useState(Date.now())
  const running = run.endAt != null
  useEffect(() => { if (!running) return; const t = setInterval(() => setNow(Date.now()), 200); return () => clearInterval(t) }, [running])
  useEffect(() => {
    const t = tickHold(run, now)
    if (t.ended) { alertEnd(sound, vibration, audio); setRun(t.run) }
  }, [now, run, sound, vibration, audio])
  const all = run.done >= total
  const start = () => { const n = Date.now(); setNow(n); setRun((r) => startHold(r, total, holdSec, n)) }
  return (
    <div className="mt-2">
      <div className="flex items-baseline justify-center gap-2" aria-live="polite">
        <span className="text-5xl font-bold tabular-nums">{Math.min(run.done + (running ? 1 : 0), total)}</span>
        <span className="text-2xl text-slate-500 dark:text-slate-400">/ {total}</span>
      </div>
      <div className="mb-2 text-center text-sm text-slate-600 dark:text-slate-300">{running ? 'výdrž práve beží' : all ? 'všetky výdrže sú hotové' : `${count(run.done, 'výdrž hotová', 'výdrže hotové', 'výdrží hotových')}`}</div>
      {running ? (
        <Btn variant="secondary" className="w-full text-2xl tabular-nums" onClick={() => setRun(cancelHold)}>{Math.max(0, Math.ceil(((run.endAt ?? now) - now) / 1000))} s · zrušiť</Btn>
      ) : all ? (
        <>
          <p className="rounded-xl bg-emerald-100 p-3 text-center font-medium text-emerald-900 dark:bg-emerald-950 dark:text-emerald-100">Hotovo. Zapíš to tlačidlom ✓ Hotovo dole.</p>
          <Btn variant="ghost" size="sm" className="mt-1 w-full" onClick={() => setRun(HOLD_IDLE)}>Začať odznova</Btn>
        </>
      ) : (
        <Btn size="lg" className="w-full" onClick={start}>{run.done ? `Ďalšia výdrž (${run.done + 1}. z ${total})` : `Spustiť 1. výdrž (${holdSec} s)`}</Btn>
      )}
    </div>
  )
}

/**
 * "Neponúkať tento cvik": the exercise is banned until the user cancels it in Nastavenia > Obmedzenia. Once hidden, the
 * button turns into a short confirmation with an undo (only for a hide done here).
 */
export function HideExercise({ ex, reason, label }: { ex: Exercise; reason: BanReason; label: string }) {
  const { prefs } = useApp()
  const [undo, setUndo] = useState<{ prev: ExercisePref | undefined } | null>(null)
  const [busy, setBusy] = useState(false)
  const act = async (fn: () => Promise<void>) => { if (busy) return; setBusy(true); try { await fn() } finally { setBusy(false) } }
  if (prefs[ex.id]?.banned) {
    return (
      <div className="flex items-center gap-2 rounded-xl bg-slate-100 py-1 pl-3 pr-1 text-sm dark:bg-slate-800" role="status">
        <span className="min-w-0 flex-1">Cvik {ex.nameSk} sa ti už neponúkne. Zrušíš to v nastaveniach, časť Obmedzenia.</span>
        {undo && <Btn size="sm" variant="ghost" disabled={busy} onClick={() => void act(async () => { await restorePref(ex.id, undo.prev); setUndo(null) })}>Späť</Btn>}
      </div>
    )
  }
  return <Btn variant="secondary" className="w-full" disabled={busy} onClick={() => void act(async () => setUndo({ prev: await hideExercise(ex.id, reason) }))}>{label}</Btn>
}

/** One segment per exercise, filled by the logged sets; the current exercise is highlighted. */
export function ProgressSegments({ list, activeId }: { list: ExerciseProgress[]; activeId?: string }) {
  return (
    <div className="mt-2 flex gap-1" aria-hidden="true">
      {list.map((p) => (
        <div key={p.item.id} className={cx('h-2 flex-1 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800', p.item.id === activeId && 'ring-2 ring-sky-500 ring-offset-1 ring-offset-slate-50 dark:ring-offset-slate-950')}>
          <div className={cx('h-full', p.done >= p.total ? 'bg-emerald-500' : 'bg-sky-500')} style={{ width: `${Math.min(100, (p.done / Math.max(1, p.total)) * 100)}%` }} />
        </div>
      ))}
    </div>
  )
}

export interface NoteItem { key: string; label: string; text: string; tone: 'warn' | 'info'; /** may be written out on the first set; the first such note in the list wins */ important?: boolean }

/** Notes as chips (a tap shows the text). On the first set of an exercise the most important note (the first marked important) is written out, never more than one. */
/** Chip colours: an open chip is filled, so it is clear which note is shown. */
function chipTone(tone: NoteItem['tone'], open: boolean): string {
  if (tone === 'warn') return open ? 'bg-amber-600 text-white ring-amber-600 dark:bg-amber-400 dark:text-amber-950 dark:ring-amber-400' : 'bg-amber-50 text-amber-900 ring-amber-300 dark:bg-amber-950 dark:text-amber-100 dark:ring-amber-800'
  return open ? 'bg-slate-700 text-white ring-slate-700 dark:bg-slate-200 dark:text-slate-900 dark:ring-slate-200' : 'bg-slate-50 text-slate-700 ring-slate-300 dark:bg-slate-800 dark:text-slate-200 dark:ring-slate-700'
}

export function NoteChips({ notes, expanded }: { notes: NoteItem[]; expanded: boolean }) {
  const [open, setOpen] = useState<string | null>(null)
  const text = useRef<HTMLParagraphElement>(null)
  // an opened note scrolls into view above the fixed bottom panel (scroll-margin keeps it clear of the panel)
  useEffect(() => { if (open) text.current?.scrollIntoView({ block: 'nearest' }) }, [open])
  if (!notes.length) return null
  const full = expanded ? notes.find((n) => n.important) ?? null : null
  const chips = notes.filter((n) => n !== full)
  const shown = chips.find((n) => n.key === open)
  return (
    <div>
      {full && <p className={cx('text-sm', full.tone === 'warn' ? 'text-amber-800 dark:text-amber-200' : 'text-slate-600 dark:text-slate-300')}><b>{full.label}:</b> {full.text}</p>}
      {chips.length > 0 && (
        <div className={cx('flex flex-wrap gap-1', full && 'mt-2')}>
          {chips.map((n) => (
            <button key={n.key} type="button" aria-expanded={open === n.key} onClick={() => setOpen(open === n.key ? null : n.key)}
              className={cx('inline-flex min-h-9 items-center gap-1 rounded-full px-3 text-sm font-medium ring-1', chipTone(n.tone, open === n.key))}>
              {n.tone === 'warn' ? '! ' : ''}{n.label}
              <span aria-hidden="true" className="text-xs">{open === n.key ? '▴' : '▾'}</span>
            </button>
          ))}
        </div>
      )}
      {shown && <p ref={text} className={cx('mt-2 scroll-mb-60 rounded-xl p-3 text-sm ring-1', shown.tone === 'warn' ? 'bg-amber-50 text-amber-900 ring-amber-300 dark:bg-amber-950 dark:text-amber-100 dark:ring-amber-800' : 'bg-slate-100 text-slate-800 ring-slate-300 dark:bg-slate-800 dark:text-slate-100 dark:ring-slate-600')}>{shown.text}</p>}
    </div>
  )
}

const HOLD_DELAY_MS = 400 // press and hold: repeating starts after this
const REPEAT_MS = 110 // first repeat interval, it speeds up to REPEAT_MIN_MS
const REPEAT_MIN_MS = 50

/** - / + button: a tap is one step, press and hold repeats (faster the longer it is held). */
function RepeatButton({ onStep, label, children }: { onStep: () => void; label: string; children: ReactNode }) {
  const step = useRef(onStep)
  useEffect(() => { step.current = onStep })
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const repeated = useRef(false)
  const stop = () => { if (timer.current) clearTimeout(timer.current); timer.current = null }
  useEffect(() => stop, [])
  const start = () => {
    stop(); repeated.current = false
    const tick = (ms: number) => { timer.current = setTimeout(() => { repeated.current = true; step.current(); tick(Math.max(REPEAT_MIN_MS, ms * 0.85)) }, ms) }
    timer.current = setTimeout(() => { repeated.current = true; step.current(); tick(REPEAT_MS) }, HOLD_DELAY_MS)
  }
  return (
    <button type="button" aria-label={label} className="min-h-16 touch-manipulation select-none rounded-xl bg-slate-200 text-3xl font-bold active:bg-slate-300 dark:bg-slate-700 dark:active:bg-slate-600"
      onPointerDown={(e) => { if (e.button === 0) start() }} onPointerUp={stop} onPointerLeave={stop} onPointerCancel={stop}
      onContextMenu={(e) => e.preventDefault()}
      onClick={() => { if (repeated.current) { repeated.current = false; return } step.current() }}>
      {children}
    </button>
  )
}

/**
 * Full-width stepper row: - and + (press and hold repeats) around the value. The value is a button that opens a picker,
 * marked with ▾. The value never gets cut: it does not wrap and longer values get a smaller font. `sub`: a small line under
 * the value (how to load the weight); a row that has one keeps it for every value, so the controls do not move.
 */
export function StepRow({ label, value, unit, onMinus, onPlus, onValue, minusLabel, plusLabel, sub }: { label: string; value: string; unit?: string; onMinus: () => void; onPlus: () => void; onValue: () => void; minusLabel: string; plusLabel: string; sub?: string }) {
  const len = value.length + (unit ? unit.length : 0)
  const size = len > 9 ? 'text-xl' : len > 6 ? 'text-2xl' : 'text-3xl'
  const row = (
    <div className="grid grid-cols-[3.5rem_minmax(0,1fr)_3.5rem] items-stretch gap-2" role="group" aria-label={label}>
      <RepeatButton label={minusLabel} onStep={onMinus}>-</RepeatButton>
      <button type="button" onClick={onValue} aria-label={`${label}: ${value}${unit ? ` ${unit}` : ''}${sub ? `, ${sub}` : ''}, ťuknutím vyberieš`}
        className="flex min-h-16 min-w-0 flex-col items-center justify-center rounded-xl bg-slate-100 px-1 py-1 ring-1 ring-slate-300 active:bg-slate-200 dark:bg-slate-800 dark:ring-slate-600 dark:active:bg-slate-700">
        <span className="max-w-full truncate text-xs font-medium text-slate-600 dark:text-slate-300">{label}</span>
        <span className="flex items-baseline gap-1 whitespace-nowrap leading-tight" aria-live="polite">
          <span className={cx(size, 'font-bold tabular-nums')}>{value}</span>
          {unit && <span className="text-sm text-slate-600 dark:text-slate-300">{unit}</span>}
          <span aria-hidden="true" className="text-sm text-sky-700 dark:text-sky-300">▾</span>
        </span>
      </button>
      <RepeatButton label={plusLabel} onStep={onPlus}>+</RepeatButton>
    </div>
  )
  if (sub == null) return row
  // full width under the row (more room than inside the value), one line, kept even when empty
  return <div>{row}<div className="mt-1 truncate text-center text-sm text-slate-600 dark:text-slate-300" aria-hidden="true">{sub || ' '}</div></div>
}

/** Superset badge such as "A1" (the same look in the preview, the plan and the workout). Violet = structure, not an action. */
export const SupersetBadge = ({ text }: { text: string }) => (
  <span className="inline-block shrink-0 rounded-md bg-violet-100 px-1.5 py-0.5 text-xs font-bold leading-none text-violet-800 dark:bg-violet-900 dark:text-violet-100">{text}</span>
)

