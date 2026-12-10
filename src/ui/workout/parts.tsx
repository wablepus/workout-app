// Building blocks of the workout screen: clock, rest strip, timers, progress by exercise, note chips, compact stepper.
import { type ReactNode, type RefObject, useEffect, useRef, useState } from 'react'
import type { ExerciseProgress } from '../../core/session'
import { fmtDuration } from '../../core/text'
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
 * Rest strip: its own timer (re-renders only itself), sound and vibration at the end.
 * After the end it stays and shows how long the rest has run over, so the content below does not jump.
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
  return (
    <div className={cx('mt-2 flex h-16 items-center gap-2 rounded-xl px-3', running ? 'bg-sky-100 dark:bg-sky-950' : 'bg-emerald-100 dark:bg-emerald-950')}>
      {running ? (
        <>
          <div className="min-w-0 flex-1">
            <div className="text-xs font-medium text-sky-800 dark:text-sky-200">Prestávka</div>
            <div className="text-3xl font-bold leading-none tabular-nums" aria-label="Zostávajúca prestávka">{fmtDuration(remaining)}</div>
          </div>
          <Btn size="sm" variant="secondary" aria-label="Skrátiť o 15 sekúnd" onClick={() => setRestEnd(restEnd - 15000)}>-15</Btn>
          <Btn size="sm" variant="secondary" aria-label="Predĺžiť o 15 sekúnd" onClick={() => setRestEnd(Math.max(restEnd, Date.now()) + 15000)}>+15</Btn>
          <Btn size="sm" onClick={() => setRestEnd(Date.now())}>Preskočiť</Btn>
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

export interface NoteItem { key: string; label: string; text: string; tone: 'warn' | 'info'; /** shown in full on the first set */ important?: boolean }

/** Notes as chips: important ones are written out on the first set of an exercise, everything else is a chip (a tap shows the text). */
export function NoteChips({ notes, expanded }: { notes: NoteItem[]; expanded: boolean }) {
  const [open, setOpen] = useState<string | null>(null)
  if (!notes.length) return null
  const full = expanded ? notes.filter((n) => n.important) : []
  const chips = notes.filter((n) => !full.includes(n))
  const shown = chips.find((n) => n.key === open)
  return (
    <div className="mt-2">
      {full.length > 0 && (
        <div className="space-y-1 text-sm">
          {full.map((n) => <p key={n.key} className={n.tone === 'warn' ? 'text-amber-800 dark:text-amber-200' : 'text-slate-600 dark:text-slate-300'}><b>{n.label}:</b> {n.text}</p>)}
        </div>
      )}
      <div className={cx('flex flex-wrap gap-1', full.length > 0 && 'mt-1')}>
        {chips.map((n) => (
          <button key={n.key} type="button" aria-expanded={open === n.key} onClick={() => setOpen(open === n.key ? null : n.key)}
            className={cx('min-h-9 rounded-full px-3 text-sm font-medium ring-1', n.tone === 'warn' ? 'bg-amber-50 text-amber-900 ring-amber-300 dark:bg-amber-950 dark:text-amber-100 dark:ring-amber-800' : 'bg-slate-50 text-slate-700 ring-slate-300 dark:bg-slate-800 dark:text-slate-200 dark:ring-slate-700', open === n.key && 'ring-2')}>
            {n.tone === 'warn' ? '! ' : ''}{n.label}
          </button>
        ))}
      </div>
      {shown && <p className="mt-1 text-sm text-slate-700 dark:text-slate-200">{shown.text}</p>}
    </div>
  )
}

/** Compact stepper for half the screen width: 48 px buttons, value in the middle (tap on the value can open a picker). */
export function HalfStepper({ label, value, unit, onMinus, onPlus, onValue, minusLabel, plusLabel }: { label: string; value: ReactNode; unit?: string; onMinus: () => void; onPlus: () => void; onValue?: () => void; minusLabel: string; plusLabel: string }) {
  const btn = 'h-14 w-12 shrink-0 rounded-xl bg-slate-200 text-2xl font-bold active:bg-slate-300 dark:bg-slate-700 dark:active:bg-slate-600'
  const val = <span className="flex flex-col items-center leading-none"><span className="text-2xl font-bold tabular-nums">{value}</span>{unit && <span className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{unit}</span>}</span>
  return (
    <div className="min-w-0 flex-1">
      <div className="mb-1 truncate text-xs font-medium text-slate-600 dark:text-slate-300">{label}</div>
      <div className="flex items-center gap-1" role="group" aria-label={label}>
        <button type="button" aria-label={minusLabel} className={btn} onClick={onMinus}>-</button>
        {onValue ? <button type="button" className="grid h-14 min-w-0 flex-1 place-items-center rounded-xl bg-slate-100 dark:bg-slate-800" onClick={onValue} aria-label={`${label}: vybrať`}>{val}</button> : <div className="grid h-14 min-w-0 flex-1 place-items-center" aria-live="polite">{val}</div>}
        <button type="button" aria-label={plusLabel} className={btn} onClick={onPlus}>+</button>
      </div>
    </div>
  )
}
