// Shared UI elements: large touch buttons, cards, bottom sheet, toggles.
import { type ButtonHTMLAttributes, type ReactNode, useEffect, useId, useRef, useState } from 'react'
import { back } from '../app/router'

export const cx = (...a: (string | false | null | undefined)[]) => a.filter(Boolean).join(' ')

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'danger' | 'ghost'; size?: 'sm' | 'md' | 'lg' | 'xl' }
export function Btn({ variant = 'primary', size = 'md', className, ...p }: BtnProps) {
  const v = {
    primary: 'bg-sky-600 text-white active:bg-sky-700 disabled:bg-slate-300 disabled:text-slate-500 dark:disabled:bg-slate-700',
    secondary: 'bg-slate-200 text-slate-900 active:bg-slate-300 dark:bg-slate-700 dark:text-slate-100 dark:active:bg-slate-600',
    danger: 'bg-red-600 text-white active:bg-red-700',
    ghost: 'text-sky-700 active:bg-slate-200/70 dark:text-sky-300 dark:active:bg-slate-800',
  }[variant]
  const s = { sm: 'min-h-12 px-3 text-sm', md: 'min-h-12 px-4 text-base', lg: 'min-h-14 px-5 text-lg', xl: 'min-h-16 px-6 text-xl' }[size] // at least 48 px (docs/08)
  return <button type="button" {...p} className={cx('select-none rounded-xl font-semibold transition-colors disabled:opacity-60', v, s, className)} />
}

export const Card = ({ children, className }: { children: ReactNode; className?: string }) => (
  <div className={cx('rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800', className)}>{children}</div>
)

export function Chip({ active, children, onClick, className }: { active?: boolean; children: ReactNode; onClick?: () => void; className?: string }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={active} className={cx('h-11 select-none whitespace-nowrap rounded-full px-4 text-base font-medium ring-1 transition-colors', active ? 'bg-sky-600 text-white ring-sky-600' : 'bg-white text-slate-700 ring-slate-300 active:bg-slate-100 dark:bg-slate-900 dark:text-slate-200 dark:ring-slate-700', className)}>
      {children}
    </button>
  )
}

export function Toggle({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <label className="flex min-h-12 cursor-pointer items-center justify-between gap-3 py-1">
      <span><span className="block text-base">{label}</span>{hint && <span className="block text-sm text-slate-500 dark:text-slate-400">{hint}</span>}</span>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="h-6 w-6 shrink-0" />
    </label>
  )
}

export function Notice({ tone = 'info', children }: { tone?: 'info' | 'warn' | 'danger'; children: ReactNode }) {
  const t = { info: 'bg-sky-50 text-sky-900 ring-sky-200 dark:bg-sky-950 dark:text-sky-100 dark:ring-sky-900', warn: 'bg-amber-50 text-amber-900 ring-amber-200 dark:bg-amber-950 dark:text-amber-100 dark:ring-amber-900', danger: 'bg-red-50 text-red-900 ring-red-200 dark:bg-red-950 dark:text-red-100 dark:ring-red-900' }[tone]
  return <div className={cx('rounded-xl p-3 text-sm ring-1', t)}>{children}</div>
}

// Overlays (sheets, image viewer, walkthrough) add a history entry, so the Android back gesture closes the overlay instead of leaving the screen.
let pendingBack: ReturnType<typeof setTimeout> | null = null
let overlaySeq = 0
export function useBackClose(open: boolean, onClose: () => void): void {
  const close = useRef(onClose)
  useEffect(() => { close.current = onClose })
  const token = useRef(0)
  if (!token.current) token.current = ++overlaySeq
  useEffect(() => {
    if (!open) return
    const me = token.current
    // an overlay that just closed in the same commit (switching sheets, StrictMode) hands its entry over instead of going back
    if (pendingBack) { clearTimeout(pendingBack); pendingBack = null; history.replaceState({ overlay: me }, '') }
    else history.pushState({ overlay: me }, '')
    const onPop = (e: PopStateEvent) => { if ((e.state as { overlay?: number } | null)?.overlay !== me) close.current() }
    window.addEventListener('popstate', onPop)
    return () => {
      window.removeEventListener('popstate', onPop)
      if ((history.state as { overlay?: number } | null)?.overlay !== me) return // closed by the back gesture or replaced by navigation
      pendingBack = setTimeout(() => { pendingBack = null; if ((history.state as { overlay?: number } | null)?.overlay === me) history.back() }, 0)
    }
  }, [open])
}

export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title?: string; children: ReactNode }) {
  const titleId = useId()
  const ref = useRef<HTMLDivElement>(null)
  const close = useRef(onClose)
  useEffect(() => { close.current = onClose })
  useBackClose(open, onClose)
  // depends only on open: a new onClose on every render must not steal focus from a text field inside the sheet
  useEffect(() => {
    if (!open) return
    const prevFocus = document.activeElement as HTMLElement | null
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden' // the background does not scroll
    ref.current?.focus()
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close.current() }
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = overflow; prevFocus?.focus?.() }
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
        {onBack && <Btn variant="ghost" size="sm" onClick={typeof onBack === 'function' ? onBack : back} aria-label="Späť">‹ Späť</Btn>}
        <h1 className="min-w-0 flex-1 truncate text-xl font-bold">{title}</h1>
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
      <div className={cx('min-w-16 flex-1 text-center font-semibold tabular-nums', big ? 'text-3xl' : 'text-xl')} aria-live="polite" aria-label={label}>{format ? format(value) : value}</div>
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

/** Number field that can be cleared while typing (the value is committed once the number is valid). Supports a decimal comma. */
export function NumInput({ value, onChange, className, step, min, max, placeholder, ariaLabel }: { value: number | null; onChange: (v: number | null) => void; className?: string; step?: number; min?: number; max?: number; placeholder?: string; ariaLabel?: string }) {
  const [text, setText] = useState(value == null || value === 0 ? '' : String(value).replace('.', ','))
  useEffect(() => { const n = Number(text.replace(',', '.')); if (value !== (text === '' ? null : n)) setText(value == null || value === 0 ? '' : String(value).replace('.', ',')) }, [value]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <input inputMode={step && step < 1 ? 'decimal' : 'numeric'} className={className} placeholder={placeholder} aria-label={ariaLabel} value={text}
      onBlur={() => setText(value == null || value === 0 ? '' : String(value).replace('.', ','))}
      onChange={(e) => {
        const t = e.target.value.replace(/[^0-9.,]/g, '')
        setText(t)
        if (t === '') return onChange(null)
        const n = Number(t.replace(',', '.'))
        if (Number.isFinite(n) && (min == null || n >= min) && (max == null || n <= max)) onChange(n)
      }} />
  )
}

/** Short message above the bottom bar with an optional action (e.g. undo). Disappears after `ms`. */
export function Snackbar({ text, action, onAction, onDone, ms = 5000 }: { text: string; action?: string; onAction?: () => void; onDone: () => void; ms?: number }) {
  const done = useRef(onDone)
  useEffect(() => { done.current = onDone })
  useEffect(() => { const t = setTimeout(() => done.current(), ms); return () => clearTimeout(t) }, [text, ms])
  return (
    <div className="fixed inset-x-0 bottom-[calc(7rem+env(safe-area-inset-bottom))] z-30 px-4" role="status" aria-live="polite">
      <div className="mx-auto flex max-w-xl items-center gap-3 rounded-xl bg-slate-900 py-1 pl-4 pr-1 text-white shadow-lg dark:bg-slate-100 dark:text-slate-900">
        <span className="min-w-0 flex-1 truncate text-sm">{text}</span>
        {action && <button type="button" className="min-h-12 rounded-lg px-4 font-semibold text-sky-300 active:bg-white/10 dark:text-sky-700 dark:active:bg-black/10" onClick={onAction}>{action}</button>}
      </div>
    </div>
  )
}
