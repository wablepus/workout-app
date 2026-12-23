// Building blocks of the workout screen: clock, rest strip, timers, progress by exercise, note chips, the repeating - / + button,
// superset badge, the "Neponúkať tento cvik" action (also used in the preview's swap sheet).
import { type ReactNode, type RefObject, useEffect, useId, useRef, useState } from 'react'
import { useApp } from '../../app/context'
import { HOLD_IDLE, activeMs, cancelHold, startHold, tickHold, type ExerciseProgress, type HoldRun } from '../../core/session'
import { tr } from '../../core/i18n'
import { count, countEn, exName, fmtDuration } from '../../core/text'
import type { BanReason, Exercise, ExercisePref, WorkoutSession } from '../../core/types'
import { hideExercise, restorePref } from '../../db/repo'
import { beep, vibrate } from '../../hooks/device'
import { Icon } from '../icons'
import { Btn, cx } from '../kit'

/** The time the workout has been open: one that was finished and opened again does not count the hours it stayed closed. */
export function Clock({ session }: { session: Pick<WorkoutSession, 'startedAt' | 'pauses'> }) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t) }, [])
  return <>{fmtDuration(Math.floor(activeMs(session, now) / 1000))}</>
}

/** Alert at the end of a countdown (sound needs an AudioContext unlocked by an earlier tap). */
function alertEnd(sound: boolean, vibration: boolean, audio: RefObject<AudioContext | null>) {
  if (vibration) vibrate([250, 120, 250])
  if (sound && audio.current) beep(audio.current)
}

const OVERRUN_SHOWN_SEC = 300 // how long after the end of a rest the strip still counts the time over it

/**
 * Rest strip: its own timer (re-renders only itself), sound and vibration at the end. It sits right above the main button (thumb reach);
 * all its buttons are secondary, so it does not compete with the main button. After the end it stays and, for the first minutes,
 * shows how long the rest has run over; then it only says that the rest is over. `onSkip` removes the strip (a skipped rest has
 * nothing to count).
 * `status`: what has just happened ("Séria 1 zapísaná") with its undo, as the first line of the strip, so there is never a second layer
 * above it. The undo follows the text at the left end of the line, away from the rest buttons, which sit at the right end under it.
 * The strip grows upwards: the countdown and its buttons keep their place when the line comes and goes.
 */
export function RestStrip({ restEnd, setRestEnd, onSkip, sound, vibration, audio, status, onUndo }: { restEnd: number; setRestEnd: (v: number) => void; onSkip: () => void; sound: boolean; vibration: boolean; audio: RefObject<AudioContext | null>; status?: string; onUndo?: () => void }) {
  const [now, setNow] = useState(Date.now())
  // a new or changed rest is counted from the current time at once: the clock below may have stopped long ago (it stops a few
  // minutes after a rest ends), and its old time would show the first frame of the new rest too long
  const [seenEnd, setSeenEnd] = useState(restEnd)
  if (seenEnd !== restEnd) { setSeenEnd(restEnd); setNow(Date.now()) }
  const alerted = useRef<number | null>(null)
  const running = now < restEnd
  const overSec = Math.max(0, Math.floor((now - restEnd) / 1000))
  const showOver = overSec < OVERRUN_SHOWN_SEC
  // the clock stops once there is nothing left to count
  useEffect(() => {
    if (!running && !showOver) return
    const t = setInterval(() => setNow(Date.now()), running ? 250 : 1000)
    return () => clearInterval(t)
  }, [running, showOver, restEnd])
  useEffect(() => {
    if (now >= restEnd && alerted.current !== restEnd) {
      alerted.current = restEnd
      if (now - restEnd < 20000) alertEnd(sound, vibration, audio) // not after returning to an old rest
    }
  }, [now, restEnd, sound, vibration, audio])
  const remaining = Math.max(0, Math.ceil((restEnd - now) / 1000))
  // secondary look (the main button stays the only filled action); tight padding, so the row fits up to the "Väčšia" text size
  const btn = 'min-h-12 min-w-12 select-none rounded-xl bg-well text-sm font-semibold text-ink active:bg-well-press'
  return (
    // the time never gets cut: with the largest text the buttons wrap to a second row instead
    <div className="mb-2 flex min-h-12 flex-wrap items-center gap-x-2 gap-y-1">
      {/* the live region is there also when it is empty, so a message that comes during the rest is read out */}
      <div role="status" className={status ? 'flex min-h-9 w-full items-center gap-1 text-sm font-medium' : 'sr-only'}>
        {/* two lines at most, as in the snackbar: they fit the height of the undo button, so a long name of the next exercise
            (shown in full on the screen itself) never makes the panel taller */}
        {status && <span className="line-clamp-2 min-w-0 break-words">{status}</span>}
        {status && onUndo && <button type="button" className="min-h-12 shrink-0 select-none rounded-xl px-3 text-base font-semibold underline decoration-edge decoration-1 underline-offset-4 active:bg-well-press" onClick={onUndo}>{tr('Vrátiť', 'Undo')}</button>}
      </div>
      {running ? (
        <>
          <div className="mr-auto flex shrink-0 items-baseline gap-2">
            <span className="text-sm font-medium text-muted">{tr('Prestávka', 'Rest')}</span>
            <span className="text-3xl font-bold leading-none" aria-label={tr('Zostávajúca prestávka', 'Rest left')}>{fmtDuration(remaining)}</span>
          </div>
          <div className="ml-auto flex gap-2">
            {/* the two time buttons are narrower, so the row with the unit still fits on one line of a 390 px phone */}
            <button type="button" className={cx(btn, 'whitespace-nowrap px-2')} aria-label={tr('Skrátiť o 15 sekúnd', 'Shorten by 15 seconds')} onClick={() => setRestEnd(restEnd - 15000)}>-15 s</button>
            <button type="button" className={cx(btn, 'whitespace-nowrap px-2')} aria-label={tr('Predĺžiť o 15 sekúnd', 'Extend by 15 seconds')} onClick={() => setRestEnd(Math.max(restEnd, Date.now()) + 15000)}>+15 s</button>
            <button type="button" className={cx(btn, 'px-3')} onClick={onSkip}>{tr('Preskočiť', 'Skip')}</button>
          </div>
        </>
      ) : (
        // the running count is not read out every second: a screen reader hears only that the rest is over
        <div className="flex-1 text-base font-semibold" aria-live="polite">
          {tr('Prestávka skončila', 'Rest is over')}{showOver && <span className="text-sm font-normal text-muted" aria-hidden="true">{tr(` · navyše ${fmtDuration(overSec)}`, ` · ${fmtDuration(overSec)} over`)}</span>}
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
  if (!start) return <Btn variant="secondary" className="w-full bg-surface ring-1 ring-inset ring-line" onClick={() => { setStart(Date.now()); setNow(Date.now()) }}>{tr('Spustiť stopky', 'Start stopwatch')}</Btn>
  const sec = Math.floor((now - start) / 1000)
  return <Btn className="w-full" onClick={() => { onStop(Math.max(1, sec)); setStart(null) }}>Stop · {sec} s</Btn> // i18n-ok
}

/** Countdown for fixed holds (corrective block): alerts at the end. */
export function Countdown({ sec, sound, vibration, audio }: { sec: number; sound: boolean; vibration: boolean; audio: RefObject<AudioContext | null> }) {
  const [end, setEnd] = useState<number | null>(null)
  const [now, setNow] = useState(Date.now())
  useEffect(() => { if (!end) return; const t = setInterval(() => setNow(Date.now()), 200); return () => clearInterval(t) }, [end])
  useEffect(() => { if (end && now >= end) { alertEnd(sound, vibration, audio); setEnd(null) } }, [now, end, sound, vibration, audio])
  if (!end) return <Btn variant="secondary" className="mt-2 w-full" onClick={() => { setEnd(Date.now() + sec * 1000); setNow(Date.now()) }}>{tr(`Odpočítať ${sec} s`, `Count down ${sec} s`)}</Btn>
  return <Btn variant="secondary" className="mt-2 w-full text-2xl" onClick={() => setEnd(null)}>{Math.max(0, Math.ceil((end - now) / 1000))} s · {tr('zrušiť', 'cancel')}</Btn>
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
        <span className="text-5xl font-bold">{Math.min(run.done + (running ? 1 : 0), total)}</span>
        <span className="text-2xl text-muted">/ {total}</span>
      </div>
      <div className="mb-2 text-center text-sm text-muted">{running ? tr('výdrž práve beží', 'hold in progress') : all ? tr('všetky výdrže sú hotové', 'all holds are done') : tr(count(run.done, 'výdrž hotová', 'výdrže hotové', 'výdrží hotových'), countEn(run.done, 'hold done', 'holds done'))}</div>
      {running ? (
        <Btn variant="secondary" className="w-full text-2xl" onClick={() => setRun(cancelHold)}>{Math.max(0, Math.ceil(((run.endAt ?? now) - now) / 1000))} s · {tr('zrušiť', 'cancel')}</Btn>
      ) : all ? (
        <>
          <p className="rounded-xl bg-well p-3 text-center font-semibold">{tr('Hotovo. Zapíš to tlačidlom Hotovo dole.', 'Done. Log it with the Done button below.')}</p>
          <Btn variant="ghost" size="sm" className="mt-1 w-full" onClick={() => setRun(HOLD_IDLE)}>{tr('Začať odznova', 'Start again')}</Btn>
        </>
      ) : (
        <Btn size="lg" className="w-full" onClick={start}>{run.done ? tr(`Ďalšia výdrž (${run.done + 1}. z ${total})`, `Next hold (${run.done + 1} of ${total})`) : tr(`Spustiť 1. výdrž (${holdSec} s)`, `Start hold 1 (${holdSec} s)`)}</Btn>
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
      <div className="flex items-center gap-2 rounded-xl bg-well py-1 pl-3 pr-1 text-sm" role="status">
        <span className="min-w-0 flex-1">{tr(`Cvik ${ex.nameSk} sa ti už neponúkne. Zrušíš to v nastaveniach, časť Obmedzenia.`, `${exName(ex)} will not be offered any more. You can undo this in the settings, under Limitations.`)}</span>
        {undo && <Btn size="sm" variant="ghost" disabled={busy} onClick={() => void act(async () => { await restorePref(ex.id, undo.prev); setUndo(null) })}>{tr('Vrátiť', 'Undo')}</Btn>}
      </div>
    )
  }
  return <Btn variant="secondary" className="w-full" disabled={busy} onClick={() => void act(async () => setUndo({ prev: await hideExercise(ex.id, reason) }))}>{label}</Btn>
}

/** One segment per exercise, filled by the logged sets; the current exercise has an outline. Drawn on the dark top bar. */
export function ProgressSegments({ list, activeId }: { list: ExerciseProgress[]; activeId?: string }) {
  return (
    <div className="mt-2.5 flex gap-1.5" aria-hidden="true">
      {list.map((p) => (
        <div key={p.item.id} className={cx('h-1.5 flex-1 overflow-hidden rounded-full bg-well-press', p.item.id === activeId && 'ring-2 ring-coal ring-offset-2 ring-offset-ground')}>
          <div className="h-full bg-done" style={{ width: `${Math.min(100, (p.done / Math.max(1, p.total)) * 100)}%` }} />
        </div>
      ))}
    </div>
  )
}

export interface NoteItem { key: string; label: string; text: string; tone: 'warn' | 'info'; /** may be written out on the first set; the first such note in the list wins */ important?: boolean }

/** Chip colours: an open chip is filled, so it is clear which note is shown. */
function chipTone(tone: NoteItem['tone'], open: boolean): string {
  if (tone === 'warn') return open ? 'bg-warn-solid text-on-warn ring-warn-solid' : 'bg-warn-soft text-warn-ink ring-warn-line'
  return open ? 'bg-coal text-on-coal ring-coal' : 'bg-well text-ink ring-line'
}

/**
 * Notes as chips (a tap shows the text). On the first set of an exercise the most important note (the first marked important) is
 * written out, never more than one. `clearance`: height of the fixed bottom panel (px), an opened note scrolls clear of it.
 */
export function NoteChips({ notes, expanded, clearance }: { notes: NoteItem[]; expanded: boolean; clearance: number }) {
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
      {full && <p className={cx('text-sm', full.tone === 'warn' ? 'text-warn-ink' : 'text-muted')}><b>{full.label}:</b> {full.text}</p>}
      {chips.length > 0 && (
        <div className={cx('flex flex-wrap gap-2', full && 'mt-2')}>
          {chips.map((n) => (
            <button key={n.key} type="button" aria-expanded={open === n.key} onClick={() => setOpen(open === n.key ? null : n.key)}
              className={cx('inline-flex min-h-12 items-center gap-1 rounded-xl pl-3 pr-2 text-sm font-semibold ring-1 ring-inset', chipTone(n.tone, open === n.key))}>
              {n.tone === 'warn' && <Icon name="alert" className="h-4 w-4" />}{n.label}
              <Icon name={open === n.key ? 'chevron-up' : 'chevron-down'} className="h-4 w-4" />
            </button>
          ))}
        </div>
      )}
      {shown && <p ref={text} style={{ scrollMarginBottom: clearance }} className={cx('mt-2 rounded-xl p-3 text-sm ring-1 ring-inset', shown.tone === 'warn' ? 'bg-warn-soft text-warn-ink ring-warn-line' : 'bg-well text-ink ring-line')}>{shown.text}</p>}
    </div>
  )
}

const HOLD_DELAY_MS = 400 // press and hold: repeating starts after this
const REPEAT_MS = 110 // first repeat interval, it speeds up to REPEAT_MIN_MS
const REPEAT_MIN_MS = 50

/**
 * - / + button: a tap is one step, press and hold repeats (faster the longer it is held).
 * `disabled`: the value is at its limit, a step would do nothing. The button says so (aria-disabled) and ignores taps, but it
 * stays in the tab order and keeps the focus, so a hold that reaches the limit does not drop the focus to the page.
 * The caller gives it the disabled look through `className`.
 */
export function RepeatButton({ onStep, label, children, className, disabled }: { onStep: () => void; label: string; children: ReactNode; className?: string; disabled?: boolean }) {
  const step = useRef(onStep)
  useEffect(() => { step.current = onStep })
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const repeated = useRef(false)
  const stop = () => { if (timer.current) clearTimeout(timer.current); timer.current = null }
  useEffect(() => stop, [])
  // a hold that reaches the limit stops repeating
  useEffect(() => { if (disabled && timer.current) { clearTimeout(timer.current); timer.current = null } }, [disabled])
  const start = () => {
    stop(); repeated.current = false
    if (disabled) return
    const tick = (ms: number) => { timer.current = setTimeout(() => { repeated.current = true; step.current(); tick(Math.max(REPEAT_MIN_MS, ms * 0.85)) }, ms) }
    timer.current = setTimeout(() => { repeated.current = true; step.current(); tick(REPEAT_MS) }, HOLD_DELAY_MS)
  }
  return (
    <button type="button" aria-label={label} aria-disabled={disabled || undefined} className={cx('grid touch-manipulation select-none place-items-center rounded-xl', className)}
      onPointerDown={(e) => { if (e.button === 0) start() }} onPointerUp={stop} onPointerLeave={stop} onPointerCancel={stop}
      onContextMenu={(e) => e.preventDefault()}
      onClick={() => { if (repeated.current) { repeated.current = false; return } if (!disabled) step.current() }}>
      {children}
    </button>
  )
}

/** Superset badge such as "A1" (the same look in the preview, the plan and the workout): an outlined mark, structure and not an action. */
export const SupersetBadge = ({ text }: { text: string }) => (
  <span className="inline-block shrink-0 rounded-md px-1.5 py-0.5 text-xs font-bold leading-none text-ink ring-1 ring-inset ring-edge">{text}</span>
)

/** A few related actions of a sheet as list rows under a small heading. */
export function ActionGroup({ title, children }: { title: string; children: ReactNode }) {
  const id = useId()
  return (
    <section aria-labelledby={id}>
      <h3 id={id} className="mb-1.5 text-sm font-semibold text-muted">{title}</h3>
      <div className="divide-y divide-line overflow-hidden rounded-xl ring-1 ring-inset ring-line">{children}</div>
    </section>
  )
}
