// Shared UI elements: large touch buttons, cards, bottom sheet, switches, choice chips, list rows, help sheets.
// Colours are roles (src/index.css, DESIGN.md): every control is charcoal on chalk, the selected option and the main button are
// filled with coal, warnings are amber and destructive actions red. Saturated colour is kept for the plates.
import { type ButtonHTMLAttributes, type ReactNode, type RefObject, useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AREA_CLASS, type Area } from '../app/area'
import { back } from '../app/router'
import { tr } from '../core/i18n'
import { cx } from './cx'
import { Icon } from './icons'

export { cx }

// 'danger' (full red) only in the confirm step of a destructive action; the first step is the quieter 'danger-ghost'
type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'danger' | 'danger-ghost' | 'ghost'; size?: 'sm' | 'md' | 'lg' | 'xl' }
export function Btn({ variant = 'primary', size = 'md', className, ...p }: BtnProps) {
  // disabled: a readable label on a flat background (no opacity), so it is clear what the button does once enabled
  const v = {
    primary: 'bg-coal text-on-coal active:bg-coal-press disabled:bg-well disabled:text-muted',
    secondary: 'bg-well text-ink active:bg-well-press disabled:bg-well disabled:text-muted',
    danger: 'bg-danger text-on-danger active:bg-danger-press disabled:bg-well disabled:text-muted',
    'danger-ghost': 'text-danger-ink active:bg-danger-soft disabled:text-muted',
    // a text action: with one ink for text and actions, the underline is what says "this can be tapped"
    ghost: 'text-ink underline decoration-edge decoration-1 underline-offset-4 active:bg-well-press disabled:text-muted disabled:no-underline',
  }[variant]
  const s = { sm: 'min-h-12 px-3 text-sm', md: 'min-h-12 px-4 text-base', lg: 'min-h-14 px-5 text-lg', xl: 'min-h-16 px-6 text-xl' }[size] // at least 48 px (docs/08)
  return <button type="button" {...p} className={cx('select-none rounded-xl font-semibold transition-colors', v, s, className)} />
}

export const Card = ({ children, className }: { children: ReactNode; className?: string }) => (
  <div className={cx('rounded-2xl bg-surface p-4 shadow-card ring-1 ring-card-edge', className)}>{children}</div>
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
      className={cx('min-h-12 select-none whitespace-nowrap rounded-xl text-base font-semibold ring-1 ring-inset transition-colors', dense ? 'min-w-0 px-1' : 'px-4', active ? 'bg-coal text-on-coal ring-coal' : 'bg-well text-ink ring-edge active:bg-well-press', className)}>
      {children}
    </button>
  )
}

/** One choice from a few options as chips (a radio group with a visible name). Wraps to more rows at a large text size. */
export function ChoiceChips<T extends string | number>({ label, options, value, onChange, hint }: { label: string; options: readonly (readonly [T, string])[]; value: T | null | undefined; onChange: (v: T) => void; hint?: ReactNode }) {
  const id = useId()
  return (
    <div>
      <div id={id} className="mb-1 text-sm font-medium text-muted">{label}</div>
      <div role="radiogroup" aria-labelledby={id} className="flex flex-wrap gap-2">
        {options.map(([v, l]) => <Chip key={String(v)} radio active={v === value} onClick={() => onChange(v)}>{l}</Chip>)}
      </div>
      {hint && <div className="mt-1 text-sm text-muted">{hint}</div>}
    </div>
  )
}

/** On/off switch (role switch). Use Toggle for a labelled row. */
export function Switch({ checked, onChange, disabled, labelledBy, describedBy }: { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean; labelledBy?: string; describedBy?: string }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-labelledby={labelledBy} aria-describedby={describedBy} disabled={disabled} onClick={() => onChange(!checked)}
      className={cx('relative inline-flex h-8 w-14 shrink-0 items-center rounded-full ring-2 ring-inset transition-colors', disabled ? 'bg-well ring-line' : checked ? 'bg-coal ring-coal' : 'bg-surface ring-edge')}>
      {/* off: an outlined track with a small dark knob, on: a filled track with a large white knob (readable without colour) */}
      <span aria-hidden="true" className={cx('inline-block rounded-full transition-all', checked ? 'h-6 w-6 translate-x-7' : 'h-4 w-4 translate-x-2', disabled ? 'bg-well-press' : checked ? 'bg-on-coal' : 'bg-edge')} />
    </button>
  )
}

/** A labelled row with a switch; the whole row is the tap target. */
export function Toggle({ checked, onChange, label, hint, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: ReactNode; disabled?: boolean }) {
  const id = useId()
  return (
    <div className={cx('flex min-h-12 items-center justify-between gap-3 py-1', !disabled && 'cursor-pointer')} onClick={() => { if (!disabled) onChange(!checked) }}>
      <span className="min-w-0"><span id={`${id}-l`} className={cx('block text-base', disabled && 'text-muted')}>{label}</span>{hint && <span id={`${id}-h`} className="block text-sm text-muted">{hint}</span>}</span>
      {/* the row handles the tap; the switch itself stops it, so it does not toggle twice */}
      <span onClick={(e) => e.stopPropagation()} className="shrink-0"><Switch checked={checked} onChange={onChange} disabled={disabled} labelledBy={`${id}-l`} describedBy={hint ? `${id}-h` : undefined} /></span>
    </div>
  )
}

/**
 * Row of a list: icon, label, current value (or a hint) under it and a chevron. `wrap`: the value wraps instead of being cut.
 * `warn`: an amber label (wrist safety). `disabled`: no chevron, the value says why.
 */
export function ListRow({ icon, label, value, onClick, wrap, warn, disabled }: { icon?: string; label: string; value?: string; onClick: () => void; wrap?: boolean; warn?: boolean; disabled?: boolean }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} className="flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left focus-visible:-outline-offset-2 enabled:active:bg-well">
      {icon && <svg viewBox="0 0 24 24" className="h-6 w-6 shrink-0 text-muted" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={icon} /></svg>}
      <span className="min-w-0 flex-1">
        <span className={cx('block break-words text-base font-medium', disabled ? 'text-muted' : warn && 'text-warn-ink')}>{label}</span>
        {value && <span className={cx('block text-sm text-muted', wrap ? 'break-words' : 'truncate')}>{value}</span>}
      </span>
      {!disabled && <Icon name="chevron-right" className="h-5 w-5 text-muted" />}
    </button>
  )
}

/** Small round question mark that opens an explanation in a sheet (terms are explained in one place, not repeated in every line). */
export function HelpButton({ title, label, children }: { title: string; label?: string; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label={label ?? tr(`Vysvetlenie: ${title}`, `Explanation: ${title}`)}
        className="inline-flex h-12 min-w-12 shrink-0 items-center justify-center rounded-full align-middle text-ink active:bg-well-press">
        <Icon name="help" className="h-7 w-7" />
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title={title}>
        <div className="space-y-2 text-base">{children}</div>
      </Sheet>
    </>
  )
}

export function Notice({ tone = 'info', children }: { tone?: 'info' | 'warn' | 'danger'; children: ReactNode }) {
  const t = { info: 'bg-well text-ink ring-line', warn: 'bg-warn-soft text-warn-ink ring-warn-line', danger: 'bg-danger-soft text-danger-ink ring-danger-line' }[tone]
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
 * While `open`, everything on the page except this overlay is inert, so keyboard focus and a screen reader stay inside it.
 * The overlay (the element in `ref`) must be rendered with createPortal into document.body, next to the app root.
 * Overlays nest: each one switches back on only what it switched off itself.
 */
export function useModalLayer(ref: RefObject<HTMLElement | null>, open: boolean): void {
  useEffect(() => {
    if (!open) return
    const self = ref.current
    if (!self) return
    const off: HTMLElement[] = []
    for (const el of Array.from(document.body.children)) {
      if (!(el instanceof HTMLElement) || el === self || el.inert) continue
      el.inert = true
      off.push(el)
    }
    return () => { for (const el of off) el.inert = false }
  }, [open, ref])
}

/**
 * Bottom sheet. Escape closes only the topmost sheet. `onBack`: set while an inner step of the sheet is open (an amount, a form);
 * the back gesture and Escape then return to the list of the sheet instead of closing it (the header "Zavrieť" still closes).
 */
/** `area`: a sheet of one area that also opens outside it (a meal added from Dnes) keeps the tint of its area. */
export function Sheet({ open, onClose, onBack, title, children, area }: { open: boolean; onClose: () => void; onBack?: () => void; title?: ReactNode; children: ReactNode; area?: Area }) {
  const titleId = useId()
  const ref = useRef<HTMLDivElement>(null)
  const layer = useRef<HTMLDivElement>(null)
  useBackClose(open, onClose, onBack)
  useEscape(open, onBack ?? onClose)
  // before the focus effect below: on close the page is switched back on first, then focus returns to the control that opened the sheet
  useModalLayer(layer, open)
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
  // rendered at the end of the body: a sheet opened from the dark top bar must not inherit the colours of the bar, and no
  // ancestor (sticky, blurred) can clip it. React events still bubble to the component that opened it.
  return createPortal(
    <div ref={layer} className={cx('fixed inset-0 z-50 flex items-end bg-black/50', area && AREA_CLASS[area])} onClick={onClose}>
      <div ref={ref} tabIndex={-1} className="mx-auto max-h-[88vh] w-full max-w-xl animate-sheet-in overflow-y-auto rounded-t-2xl bg-surface p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] text-ink outline-none" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 id={titleId} className="min-w-0 break-words text-lg font-semibold leading-tight">{title}</h2>
          <Btn variant="ghost" size="sm" className="-mr-2 shrink-0" onClick={onClose}>{tr('Zavrieť', 'Close')}</Btn>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  )
}

/**
 * The dark top bar of a screen. Everything inside takes the colours of the bar (class on-band in src/index.css), so the shared
 * buttons can be used on it as they are.
 */
export function Band({ children, className, sticky, innerRef }: { children: ReactNode; className?: string; sticky?: boolean; innerRef?: React.Ref<HTMLElement> }) {
  return <header ref={innerRef} className={cx('on-band bg-band pt-[env(safe-area-inset-top)] text-ink', sticky && 'sticky top-0 z-20', className)}>{children}</header>
}

/** Square icon button of 48 px (the back arrow, the close cross). */
export function IconBtn({ icon, label, onClick, className }: { icon: Parameters<typeof Icon>[0]['name']; label: string; onClick: () => void; className?: string }) {
  return <button type="button" aria-label={label} onClick={onClick} className={cx('grid h-12 w-12 shrink-0 place-items-center rounded-xl text-ink active:bg-well-press', className)}><Icon name={icon} /></button>
}

/**
 * `board`: what leads the screen, shown on the dark top bar under the title (the next workout on Dnes, the numbers of the day on
 * Strava). Everything in it takes the colours of the bar (class on-band), so the shared components are used there as they are.
 */
export function Page({ title, onBack, right, children, wide, board }: { title: string; onBack?: boolean | (() => void); right?: ReactNode; children: ReactNode; wide?: boolean; board?: ReactNode }) {
  const width = wide ? 'max-w-3xl' : 'max-w-xl'
  return (
    <div className="pb-28">
      <Band>
        <div className={cx('mx-auto flex min-h-14 w-full items-center gap-1 py-1', width, onBack ? 'pl-1 pr-2' : 'pl-4 pr-2')}>
          {onBack && <IconBtn icon="chevron-left" label={tr('Späť', 'Back')} onClick={typeof onBack === 'function' ? onBack : () => back()} />}
          {/* the title wraps instead of being cut ("Tréning n…") next to the back button and the header actions */}
          <h1 className="min-w-0 flex-1 break-words text-xl font-semibold leading-tight">{title}</h1>
          {right}
        </div>
        {board && <div className={cx('mx-auto w-full px-4 pb-4', width)}>{board}</div>}
      </Band>
      {/* under a board the first block starts right away: the edge of the board is the divider, so a section loses its own hairline */}
      <div className={cx('mx-auto w-full space-y-3 px-4', board ? 'pt-4 [&>:first-child]:mt-0 [&>section:first-child]:border-t-0 [&>section:first-child]:pt-0' : 'pt-3', width)}>{children}</div>
    </div>
  )
}

export function Stepper({ value, onChange, step = 1, min = 0, max = 999, format, label, big }: { value: number; onChange: (v: number) => void; step?: number; min?: number; max?: number; format?: (v: number) => string; label?: string; big?: boolean }) {
  const set = (v: number) => onChange(Math.min(max, Math.max(min, Math.round(v * 100) / 100)))
  // at a limit the button stays focusable and says so (aria-disabled), with a muted sign on a flat ground
  const b = (off: boolean) => cx(big ? 'h-16 w-16' : 'h-12 w-12', 'grid place-items-center rounded-xl', off ? 'bg-well text-muted ring-1 ring-inset ring-line' : 'bg-well active:bg-well-press')
  return (
    <div className="flex items-center gap-2" role="group" aria-label={label}>
      <button type="button" aria-label={tr('Menej', 'Less')} aria-disabled={value <= min || undefined} className={b(value <= min)} onClick={() => set(value - step)}><Icon name="minus" className={big ? 'h-7 w-7' : 'h-6 w-6'} /></button>
      {/* the group carries the name; the value is read as it is (no second label that would hide it) */}
      <div className={cx('min-w-16 flex-1 text-center font-semibold tabular-nums', big ? 'text-3xl' : 'text-xl')} aria-live="polite">{format ? format(value) : value}</div>
      <button type="button" aria-label={tr('Viac', 'More')} aria-disabled={value >= max || undefined} className={b(value >= max)} onClick={() => set(value + step)}><Icon name="plus" className={big ? 'h-7 w-7' : 'h-6 w-6'} /></button>
    </div>
  )
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium text-muted">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-sm text-muted">{hint}</span>}
    </label>
  )
}

export const Muted = ({ children, className }: { children: ReactNode; className?: string }) => <p className={cx('text-sm text-muted', className)}>{children}</p>

import { nav } from '../app/router'
export function Redirect({ to }: { to: string }) {
  useEffect(() => { nav(to, true) }, [to])
  return null
}

/**
 * An end of the range the way the language writes numbers: decimal comma and thousands separated by a non-breaking space in
 * Slovak, decimal point and a comma between thousands in English.
 */
const fmtRangeEnd = (n: number): string => { const [int, dec] = String(n).split('.'); return int.replace(/\B(?=(\d{3})+(?!\d))/g, tr('\u00a0', ',')) + (dec ? `${tr(',', '.')}${dec}` : '') }

/**
 * Number field that can be cleared while typing (the value is committed once the number is valid). Accepts a decimal comma or point.
 * A typed text outside min..max (or not a number at all) is never silently replaced by the last valid value: it stays in the field.
 * By default the field says so itself: the parent gets null, as for an empty field, and a note under the field names the range
 * ("Zadaj 100 až 250 cm.", `unit` is the unit in it). The note comes once the field is left, or at once for a number above the
 * maximum, which typing on cannot fix. The note is a block under the input, so the field belongs in a block (Field, a label).
 * `onOutOfRange`: the parent writes the note instead. It is told on every change whether the text is out of range, it keeps the
 * last valid value and the field renders no note, so the parent can say so and block its confirm.
 */
export function NumInput({ value, onChange, className, step, min, max, placeholder, ariaLabel, onOutOfRange, describedBy, unit }: { value: number | null; onChange: (v: number | null) => void; className?: string; step?: number; min?: number; max?: number; placeholder?: string; ariaLabel?: string; onOutOfRange?: (out: boolean) => void; describedBy?: string; unit?: string }) {
  const shown = (v: number | null): string => (v == null || v === 0 ? '' : String(v).replace('.', tr(',', '.')))
  const num = (t: string): number => Number(t.replace(',', '.'))
  const inRange = (t: string): boolean => { const n = num(t); return Number.isFinite(n) && (min == null || n >= min) && (max == null || n <= max) }
  const [text, setText] = useState(shown(value))
  const [left, setLeft] = useState(false) // the field was left with a text out of range: the note stays until the text is valid
  const noteId = useId()
  const own = !onOutOfRange // the field writes the note itself
  const out = text !== '' && !inRange(text)
  // the text follows the value, except a text out of range that the parent holds as null: that one stays in the field
  useEffect(() => { if (own && out && value == null) return; if (value !== (text === '' ? null : num(text))) setText(shown(value)) }, [value]) // eslint-disable-line react-hooks/exhaustive-deps
  const note = own && out && (left || (max != null && num(text) > max))
  const range = min != null && max != null ? tr(`${fmtRangeEnd(min)} až ${fmtRangeEnd(max)}`, `${fmtRangeEnd(min)} to ${fmtRangeEnd(max)}`)
    : min != null ? tr(`aspoň ${fmtRangeEnd(min)}`, `at least ${fmtRangeEnd(min)}`)
    : max != null ? tr(`najviac ${fmtRangeEnd(max)}`, `at most ${fmtRangeEnd(max)}`) : null
  return (
    <>
      <input inputMode={step && step < 1 ? 'decimal' : 'numeric'} className={className} placeholder={placeholder} aria-label={ariaLabel} aria-describedby={note ? cx(describedBy, noteId) : describedBy} value={text}
        aria-invalid={(own ? note : out) ? true : undefined}
        // a prefilled number is replaced by typing: without this "80" typed into "100" becomes "10080"
        onFocus={(e) => e.currentTarget.select()}
        onBlur={() => { if (out) { setLeft(true); return } setText(shown(value)) }}
        onChange={(e) => {
          const t = e.target.value.replace(/[^0-9.,]/g, '')
          setText(t)
          if (t === '') { setLeft(false); onOutOfRange?.(false); return onChange(null) }
          const ok = inRange(t)
          onOutOfRange?.(!ok)
          if (ok) { setLeft(false); onChange(num(t)) } else if (own) onChange(null)
        }} />
      {note && <span id={noteId} role="alert" className="mt-1 block text-sm font-medium text-warn-ink">{range ? tr(`Zadaj ${range}${unit ? ` ${unit}` : ''}.`, `Enter ${range}${unit ? ` ${unit}` : ''}.`) : tr('Zadaj číslo.', 'Enter a number.')}</span>}
    </>
  )
}

/** How long an undo stays offered. */
export const UNDO_MS = 15000

/**
 * Short message with an optional action (e.g. undo). Disappears after `ms`.
 * Without `onDone` the parent owns the time and removes the message itself.
 * Fixed above the bottom bar by default; `inline` renders it in place (a screen stacks it above its own bottom controls, so nothing overlaps).
 */
export function Snackbar({ text, action, onAction, onDone, ms = UNDO_MS, inline }: { text: string; action?: string; onAction?: () => void; onDone?: () => void; ms?: number; inline?: boolean }) {
  const done = useRef(onDone)
  useEffect(() => { done.current = onDone })
  useEffect(() => { const t = setTimeout(() => done.current?.(), ms); return () => clearTimeout(t) }, [text, ms])
  return (
    <div className={inline ? '' : 'fixed inset-x-0 bottom-[calc(7rem+env(safe-area-inset-bottom))] z-30 px-4'} role="status" aria-live="polite">
      <div className="pointer-events-auto mx-auto flex max-w-xl items-center gap-3 rounded-xl bg-coal py-1 pl-4 pr-1 text-on-coal shadow-float">
        {/* two lines at most: a long meal name stays readable instead of being cut to nothing */}
        <span className="line-clamp-2 min-w-0 flex-1 break-words text-sm">{text}</span>
        {action && <button type="button" className="min-h-12 rounded-lg px-4 font-semibold text-on-coal underline decoration-1 underline-offset-4 active:opacity-70" onClick={onAction}>{action}</button>}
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
    <div className="mt-4 border-t border-line pt-4">
      {armed ? (
        <div className="space-y-2">
          <p className="text-sm font-medium">{question}</p>
          <div className="flex gap-2">
            <Btn variant="secondary" size="lg" className="flex-1" onClick={() => setArmed(false)}>{tr('Nechať', 'Keep')}</Btn>
            <Btn variant="danger" size="lg" className="flex-1" disabled={disabled} onClick={onConfirm}>{confirm}</Btn>
          </div>
        </div>
      ) : (
        <Btn variant="danger-ghost" size="lg" className="w-full" disabled={disabled} onClick={() => (direct ? onConfirm() : setArmed(true))}>{label}</Btn>
      )}
    </div>
  )
}

/**
 * A prescription as labelled values (rxFacts in core/text.ts). The values wrap only as whole units and there is no separator that could
 * end up at the edge of a line. Spans only, so it can sit inside a button. `big`: the walkthrough, where the values lead.
 */
export function RxFacts({ facts, big, className }: { facts: readonly { label: string; value: string }[]; big?: boolean; className?: string }) {
  return (
    <span className={cx('flex flex-wrap gap-x-4 gap-y-1', className)}>
      {facts.map((f) => (
        <span key={f.label} className="block">
          <span className="block text-sm leading-tight text-muted">{f.label}</span>{' '}
          <span className={cx('block font-semibold leading-snug tabular-nums', big ? 'text-xl' : 'text-base')}>{f.value}</span>
        </span>
      ))}
    </span>
  )
}

/** Text such as "3 × 8-12 · RIR 1-2" that may wrap only between its parts, never inside one ("RIR 1-" / "2"). */
export function NoWrapParts({ text, sep = ' · ' }: { text: string; sep?: string }) {
  return <>{text.split(sep).map((p, i) => <span key={i}>{i > 0 && sep}<span className="whitespace-nowrap">{p}</span></span>)}</>
}
