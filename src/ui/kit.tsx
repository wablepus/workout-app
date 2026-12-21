// Shared UI elements: large touch buttons, cards, bottom sheet, switches, choice chips, list rows, help sheets.
// Colours: primary action = sky-700 (contrast with white text above 4.5:1), structure (superset, corrective block) = violet,
// warning and wrist safety = amber, information = slate.
import { type ButtonHTMLAttributes, type ReactNode, useEffect, useId, useRef, useState } from 'react'
import { back } from '../app/router'

export const cx = (...a: (string | false | null | undefined)[]) => a.filter(Boolean).join(' ')

// 'danger' (full red) only in the confirm step of a destructive action; the first step is the quieter 'danger-ghost'
type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'danger' | 'danger-ghost' | 'ghost'; size?: 'sm' | 'md' | 'lg' | 'xl' }
export function Btn({ variant = 'primary', size = 'md', className, ...p }: BtnProps) {
  // disabled: a readable label on a flat background (no opacity), so it is clear what the button does once enabled
  const v = {
    primary: 'bg-sky-700 text-white active:bg-sky-800 disabled:bg-slate-200 disabled:text-slate-600 dark:disabled:bg-slate-800 dark:disabled:text-slate-400',
    secondary: 'bg-slate-200 text-slate-900 active:bg-slate-300 disabled:bg-slate-100 disabled:text-slate-400 dark:bg-slate-700 dark:text-slate-100 dark:active:bg-slate-600 dark:disabled:bg-slate-800 dark:disabled:text-slate-500',
    danger: 'bg-red-700 text-white active:bg-red-800 disabled:bg-slate-200 disabled:text-slate-600 dark:disabled:bg-slate-800 dark:disabled:text-slate-400',
    'danger-ghost': 'text-red-700 active:bg-red-50 disabled:text-slate-400 dark:text-red-300 dark:active:bg-red-950',
    ghost: 'text-sky-700 active:bg-slate-200/70 disabled:text-slate-400 dark:text-sky-300 dark:active:bg-slate-800',
  }[variant]
  const s = { sm: 'min-h-12 px-3 text-sm', md: 'min-h-12 px-4 text-base', lg: 'min-h-14 px-5 text-lg', xl: 'min-h-16 px-6 text-xl' }[size] // at least 48 px (docs/08)
  return <button type="button" {...p} className={cx('select-none rounded-xl font-semibold transition-colors', v, s, className)} />
}

export const Card = ({ children, className }: { children: ReactNode; className?: string }) => (
  <div className={cx('rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800', className)}>{children}</div>
)

/** Title of a card or of a section inside a card: the same size and weight everywhere. */
export const CardTitle = ({ children, className, id }: { children: ReactNode; className?: string; id?: string }) => (
  <h2 id={id} className={cx('text-base font-semibold leading-snug', className)}>{children}</h2>
)

/**
 * `dense`: for grids of equal cells (RIR, reps, weights), small padding and allowed to shrink, so it never overflows its cell.
 * `radio`: one option of a ChoiceChips group (role radio instead of a toggle button).
 */
export function Chip({ active, children, onClick, className, dense, radio }: { active?: boolean; children: ReactNode; onClick?: () => void; className?: string; dense?: boolean; radio?: boolean }) {
  return (
    <button type="button" onClick={onClick} role={radio ? 'radio' : undefined} aria-checked={radio ? !!active : undefined} aria-pressed={radio ? undefined : active}
      className={cx('min-h-11 select-none whitespace-nowrap rounded-full text-base font-medium ring-1 transition-colors', dense ? 'min-w-0 px-1' : 'px-4', active ? 'bg-sky-700 text-white ring-sky-700' : 'bg-white text-slate-700 ring-slate-300 active:bg-slate-100 dark:bg-slate-900 dark:text-slate-200 dark:ring-slate-700', className)}>
      {children}
    </button>
  )
}

/** One choice from a few options as chips (a radio group with a visible name). Wraps to more rows at a large text size. */
export function ChoiceChips<T extends string | number>({ label, options, value, onChange, hint }: { label: string; options: readonly (readonly [T, string])[]; value: T | null | undefined; onChange: (v: T) => void; hint?: ReactNode }) {
  const id = useId()
  return (
    <div>
      <div id={id} className="mb-1 text-sm font-medium text-slate-600 dark:text-slate-300">{label}</div>
      <div role="radiogroup" aria-labelledby={id} className="flex flex-wrap gap-2">
        {options.map(([v, l]) => <Chip key={String(v)} radio active={v === value} onClick={() => onChange(v)}>{l}</Chip>)}
      </div>
      {hint && <div className="mt-1 text-sm text-slate-500 dark:text-slate-400">{hint}</div>}
    </div>
  )
}

/** On/off switch (role switch). Use Toggle for a labelled row. */
export function Switch({ checked, onChange, disabled, labelledBy, describedBy }: { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean; labelledBy?: string; describedBy?: string }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-labelledby={labelledBy} aria-describedby={describedBy} disabled={disabled} onClick={() => onChange(!checked)}
      className={cx('relative inline-flex h-8 w-14 shrink-0 items-center rounded-full ring-2 ring-inset transition-colors', disabled ? 'bg-slate-100 ring-slate-300 dark:bg-slate-900 dark:ring-slate-700' : checked ? 'bg-sky-700 ring-sky-700 dark:bg-sky-600 dark:ring-sky-600' : 'bg-slate-100 ring-slate-500 dark:bg-slate-800 dark:ring-slate-400')}>
      {/* off: an outlined track with a small dark knob, on: a filled track with a large white knob (readable without colour) */}
      <span aria-hidden="true" className={cx('inline-block rounded-full transition-all', checked ? 'h-6 w-6 translate-x-7 shadow' : 'h-4 w-4 translate-x-2', disabled ? 'bg-slate-300 dark:bg-slate-700' : checked ? 'bg-white' : 'bg-slate-500 dark:bg-slate-400')} />
    </button>
  )
}

/** A labelled row with a switch; the whole row is the tap target. */
export function Toggle({ checked, onChange, label, hint, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: ReactNode; disabled?: boolean }) {
  const id = useId()
  return (
    <div className={cx('flex min-h-12 items-center justify-between gap-3 py-1', !disabled && 'cursor-pointer')} onClick={() => { if (!disabled) onChange(!checked) }}>
      <span className="min-w-0"><span id={`${id}-l`} className={cx('block text-base', disabled && 'text-slate-500 dark:text-slate-400')}>{label}</span>{hint && <span id={`${id}-h`} className="block text-sm text-slate-500 dark:text-slate-400">{hint}</span>}</span>
      {/* the row handles the tap; the switch itself stops it, so it does not toggle twice */}
      <span onClick={(e) => e.stopPropagation()} className="shrink-0"><Switch checked={checked} onChange={onChange} disabled={disabled} labelledBy={`${id}-l`} describedBy={hint ? `${id}-h` : undefined} /></span>
    </div>
  )
}

/** Row of a settings list: icon, label, current value under it and a chevron. `wrap`: the value wraps instead of being cut. */
export function ListRow({ icon, label, value, onClick, wrap }: { icon?: string; label: string; value?: string; onClick: () => void; wrap?: boolean }) {
  return (
    <button type="button" onClick={onClick} className="flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left active:bg-slate-100 dark:active:bg-slate-800">
      {icon && <svg viewBox="0 0 24 24" className="h-6 w-6 shrink-0 text-slate-500 dark:text-slate-400" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={icon} /></svg>}
      <span className="min-w-0 flex-1">
        <span className="block break-words text-base font-medium">{label}</span>
        {value && <span className={cx('block text-sm text-slate-500 dark:text-slate-400', wrap ? 'break-words' : 'truncate')}>{value}</span>}
      </span>
      <span aria-hidden="true" className="shrink-0 text-xl text-slate-400 dark:text-slate-500">›</span>
    </button>
  )
}

/** Small round "?" that opens an explanation in a sheet (terms are explained in one place, not repeated in every line). */
export function HelpButton({ title, label, children }: { title: string; label?: string; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label={label ?? `Vysvetlenie: ${title}`}
        className="inline-flex h-11 min-w-11 shrink-0 items-center justify-center rounded-full align-middle text-sky-700 active:bg-slate-200/70 dark:text-sky-300 dark:active:bg-slate-800">
        <span aria-hidden="true" className="grid h-6 w-6 place-items-center rounded-full text-sm font-bold ring-2 ring-current">?</span>
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title={title}>
        <div className="space-y-2 text-base">{children}</div>
      </Sheet>
    </>
  )
}

export function Notice({ tone = 'info', children }: { tone?: 'info' | 'warn' | 'danger'; children: ReactNode }) {
  const t = { info: 'bg-sky-50 text-sky-900 ring-sky-200 dark:bg-sky-950 dark:text-sky-100 dark:ring-sky-900', warn: 'bg-amber-50 text-amber-900 ring-amber-200 dark:bg-amber-950 dark:text-amber-100 dark:ring-amber-900', danger: 'bg-red-50 text-red-900 ring-red-200 dark:bg-red-950 dark:text-red-100 dark:ring-red-900' }[tone]
  return <div className={cx('rounded-xl p-3 text-sm ring-1', t)}>{children}</div>
}

// Escape closes only the topmost overlay: open overlays stack up in the order they opened and one document listener calls the top
// one (with a listener per overlay, a sheet over a sheet would close both).
const escapeStack: { current: () => void }[] = []
let escapeListening = false
function onEscapeKey(e: KeyboardEvent): void {
  if (e.key === 'Escape') escapeStack.at(-1)?.current()
}
/** While `active`, Escape calls `onEscape`, but only for the overlay that opened last. */
export function useEscape(active: boolean, onEscape: () => void): void {
  const handler = useRef(onEscape)
  useEffect(() => { handler.current = onEscape })
  useEffect(() => {
    if (!active) return
    const entry = handler
    escapeStack.push(entry)
    if (!escapeListening) { document.addEventListener('keydown', onEscapeKey); escapeListening = true }
    return () => { const i = escapeStack.lastIndexOf(entry); if (i >= 0) escapeStack.splice(i, 1) }
  }, [active])
}

// Overlays (sheets, image viewer, walkthrough) add a history entry, so the Android back gesture closes the overlay instead of leaving the screen.
let pendingBack: ReturnType<typeof setTimeout> | null = null
let overlaySeq = 0
/**
 * `onBack`: set while an inner step of the overlay is open; the back gesture then calls it (back to the list of the overlay)
 * and puts the history entry of the overlay back, so the next back gesture closes the overlay.
 */
export function useBackClose(open: boolean, onClose: () => void, onBack?: () => void): void {
  const close = useRef(onClose)
  const step = useRef(onBack)
  useEffect(() => { close.current = onClose; step.current = onBack })
  const token = useRef(0)
  if (!token.current) token.current = ++overlaySeq
  useEffect(() => {
    if (!open) return
    const me = token.current
    // an overlay that just closed in the same commit (switching sheets, StrictMode) hands its entry over instead of going back
    if (pendingBack) { clearTimeout(pendingBack); pendingBack = null; history.replaceState({ overlay: me }, '') }
    else history.pushState({ overlay: me }, '')
    const onPop = (e: PopStateEvent) => {
      if ((e.state as { overlay?: number } | null)?.overlay === me) return
      const back = step.current
      if (back) { history.pushState({ overlay: me }, ''); back() } else close.current()
    }
    window.addEventListener('popstate', onPop)
    return () => {
      window.removeEventListener('popstate', onPop)
      if ((history.state as { overlay?: number } | null)?.overlay !== me) return // closed by the back gesture or replaced by navigation
      pendingBack = setTimeout(() => { pendingBack = null; if ((history.state as { overlay?: number } | null)?.overlay === me) history.back() }, 0)
    }
  }, [open])
}

/**
 * Bottom sheet. Escape closes only the topmost sheet. `onBack`: set while an inner step of the sheet is open (an amount, a form);
 * the back gesture and Escape then return to the list of the sheet instead of closing it (the header "Zavrieť" still closes).
 */
export function Sheet({ open, onClose, onBack, title, children }: { open: boolean; onClose: () => void; onBack?: () => void; title?: ReactNode; children: ReactNode }) {
  const titleId = useId()
  const ref = useRef<HTMLDivElement>(null)
  useBackClose(open, onClose, onBack)
  useEscape(open, onBack ?? onClose)
  // depends only on open: a new onClose on every render must not steal focus from a text field inside the sheet
  useEffect(() => {
    if (!open) return
    const prevFocus = document.activeElement as HTMLElement | null
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden' // the background does not scroll
    ref.current?.focus()
    return () => { document.body.style.overflow = overflow; prevFocus?.focus?.() }
  }, [open])
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-end bg-black/50" onClick={onClose}>
      <div ref={ref} tabIndex={-1} className="max-h-[88vh] w-full overflow-y-auto rounded-t-2xl bg-white p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] outline-none dark:bg-slate-900" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 id={titleId} className="text-lg font-semibold">{title}</h2>
          <Btn variant="ghost" size="sm" onClick={onClose}>Zavrieť</Btn>
        </div>
        {children}
      </div>
    </div>
  )
}

export function Page({ title, onBack, right, children, wide }: { title: string; onBack?: boolean | (() => void); right?: ReactNode; children: ReactNode; wide?: boolean }) {
  return (
    <div className={cx('mx-auto w-full px-4 pb-28 pt-3', wide ? 'max-w-3xl' : 'max-w-xl')}>
      <header className="mb-3 flex items-center gap-2">
        {onBack && <Btn variant="ghost" size="sm" onClick={typeof onBack === 'function' ? onBack : () => back()} aria-label="Späť">‹ Späť</Btn>}
        {/* the title wraps instead of being cut ("Tréning n…") next to the back button and the header actions */}
        <h1 className="min-w-0 flex-1 break-words text-xl font-bold leading-tight">{title}</h1>
        {right}
      </header>
      <div className="space-y-3">{children}</div>
    </div>
  )
}

export function Stepper({ value, onChange, step = 1, min = 0, max = 999, format, label, big }: { value: number; onChange: (v: number) => void; step?: number; min?: number; max?: number; format?: (v: number) => string; label?: string; big?: boolean }) {
  const set = (v: number) => onChange(Math.min(max, Math.max(min, Math.round(v * 100) / 100)))
  const b = big ? 'h-16 w-16 text-3xl' : 'h-12 w-12 text-2xl'
  return (
    <div className="flex items-center gap-2" role="group" aria-label={label}>
      <button type="button" aria-label="Menej" className={cx(b, 'rounded-xl bg-slate-200 font-bold active:bg-slate-300 dark:bg-slate-700')} onClick={() => set(value - step)}>-</button>
      {/* the group carries the name; the value is read as it is (no second label that would hide it) */}
      <div className={cx('min-w-16 flex-1 text-center font-semibold tabular-nums', big ? 'text-3xl' : 'text-xl')} aria-live="polite">{format ? format(value) : value}</div>
      <button type="button" aria-label="Viac" className={cx(b, 'rounded-xl bg-slate-200 font-bold active:bg-slate-300 dark:bg-slate-700')} onClick={() => set(value + step)}>+</button>
    </div>
  )
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium text-slate-600 dark:text-slate-300">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-slate-500 dark:text-slate-400">{hint}</span>}
    </label>
  )
}

export const Muted = ({ children, className }: { children: ReactNode; className?: string }) => <p className={cx('text-sm text-slate-500 dark:text-slate-400', className)}>{children}</p>

import { nav } from '../app/router'
export function Redirect({ to }: { to: string }) {
  useEffect(() => { nav(to, true) }, [to])
  return null
}

/**
 * Number field that can be cleared while typing (the value is committed once the number is valid). Supports a decimal comma.
 * `onOutOfRange`: told on every change whether the typed text is a number outside min..max (or not a number at all); such a text
 * then stays on blur instead of being silently replaced by the last valid value, so the parent can say so and block its confirm.
 */
export function NumInput({ value, onChange, className, step, min, max, placeholder, ariaLabel, onOutOfRange, describedBy }: { value: number | null; onChange: (v: number | null) => void; className?: string; step?: number; min?: number; max?: number; placeholder?: string; ariaLabel?: string; onOutOfRange?: (out: boolean) => void; describedBy?: string }) {
  const [text, setText] = useState(value == null || value === 0 ? '' : String(value).replace('.', ','))
  useEffect(() => { const n = Number(text.replace(',', '.')); if (value !== (text === '' ? null : n)) setText(value == null || value === 0 ? '' : String(value).replace('.', ',')) }, [value]) // eslint-disable-line react-hooks/exhaustive-deps
  const inRange = (t: string): boolean => { const n = Number(t.replace(',', '.')); return Number.isFinite(n) && (min == null || n >= min) && (max == null || n <= max) }
  return (
    <input inputMode={step && step < 1 ? 'decimal' : 'numeric'} className={className} placeholder={placeholder} aria-label={ariaLabel} aria-describedby={describedBy} value={text}
      aria-invalid={onOutOfRange && text !== '' && !inRange(text) ? true : undefined}
      onBlur={() => { if (onOutOfRange && text !== '' && !inRange(text)) return; setText(value == null || value === 0 ? '' : String(value).replace('.', ',')) }}
      onChange={(e) => {
        const t = e.target.value.replace(/[^0-9.,]/g, '')
        setText(t)
        if (t === '') { onOutOfRange?.(false); return onChange(null) }
        const ok = inRange(t)
        onOutOfRange?.(!ok)
        if (ok) onChange(Number(t.replace(',', '.')))
      }} />
  )
}

/** How long an undo stays offered. */
export const UNDO_MS = 8000

/**
 * Short message with an optional action (e.g. undo). Disappears after `ms`.
 * Fixed above the bottom bar by default; `inline` renders it in place (a screen stacks it above its own bottom controls, so nothing overlaps).
 */
export function Snackbar({ text, action, onAction, onDone, ms = UNDO_MS, inline }: { text: string; action?: string; onAction?: () => void; onDone: () => void; ms?: number; inline?: boolean }) {
  const done = useRef(onDone)
  useEffect(() => { done.current = onDone })
  useEffect(() => { const t = setTimeout(() => done.current(), ms); return () => clearTimeout(t) }, [text, ms])
  return (
    <div className={inline ? '' : 'fixed inset-x-0 bottom-[calc(7rem+env(safe-area-inset-bottom))] z-30 px-4'} role="status" aria-live="polite">
      <div className="pointer-events-auto mx-auto flex max-w-xl items-center gap-3 rounded-xl bg-slate-900 py-1 pl-4 pr-1 text-white shadow-lg dark:bg-slate-100 dark:text-slate-900">
        {/* two lines at most: a long meal name stays readable instead of being cut to nothing */}
        <span className="line-clamp-2 min-w-0 flex-1 break-words text-sm">{text}</span>
        {action && <button type="button" className="min-h-12 rounded-lg px-4 font-semibold text-sky-300 active:bg-white/10 dark:text-sky-700 dark:active:bg-black/10" onClick={onAction}>{action}</button>}
      </div>
    </div>
  )
}

/**
 * Destructive action in two steps, set apart from the other actions by a line: a quiet red text button first,
 * then the question with "Nechať" and the full red confirm button. `direct` skips the question (nothing would be lost).
 */
/** `armed` / `onArmedChange`: optional control from the parent, which hides its other actions while the question is shown. */
export function DangerAction({ label, question, confirm, onConfirm, disabled, direct, armed: armedProp, onArmedChange }: { label: string; question: string; confirm: string; onConfirm: () => void; disabled?: boolean; direct?: boolean; armed?: boolean; onArmedChange?: (armed: boolean) => void }) {
  const [armedOwn, setArmedOwn] = useState(false)
  const armed = armedProp ?? armedOwn
  const setArmed = (v: boolean) => { setArmedOwn(v); onArmedChange?.(v) }
  return (
    <div className="mt-4 border-t border-slate-200 pt-4 dark:border-slate-800">
      {armed ? (
        <div className="space-y-2">
          <p className="text-sm font-medium">{question}</p>
          <div className="flex gap-2">
            <Btn variant="secondary" size="lg" className="flex-1" onClick={() => setArmed(false)}>Nechať</Btn>
            <Btn variant="danger" size="lg" className="flex-1" disabled={disabled} onClick={onConfirm}>{confirm}</Btn>
          </div>
        </div>
      ) : (
        <Btn variant="danger-ghost" size="lg" className="w-full" disabled={disabled} onClick={() => (direct ? onConfirm() : setArmed(true))}>{label}</Btn>
      )}
    </div>
  )
}

/** Text such as "3 × 8-12 · RIR 1-2" that may wrap only between its parts, never inside one ("RIR 1-" / "2"). */
export function NoWrapParts({ text, sep = ' · ' }: { text: string; sep?: string }) {
  return <>{text.split(sep).map((p, i) => <span key={i}>{i > 0 && sep}<span className="whitespace-nowrap">{p}</span></span>)}</>
}
