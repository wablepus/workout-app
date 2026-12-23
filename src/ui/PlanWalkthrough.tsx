// Walkthrough of a workout one exercise at a time: large image, prescription, notes and technique.
// Used before the start (Generate preview) and during a workout (look ahead during a rest).
// A full-screen layer of its own: rendered next to the app root, which is inert meanwhile, so keyboard focus and a screen reader
// stay inside it. The back gesture and Escape close it.
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useApp } from '../app/context'
import { wristNote } from '../core/generator'
import { tr } from '../core/i18n'
import { MUSCLE_SK, exName, rirSentence, type RxFact } from '../core/text'
import type { Exercise } from '../core/types'
import { ExerciseHero } from './ExerciseImage'
import { RirHelp } from './Help'
import { Disclosure } from './Section'
import { Btn, RxFacts, cx, useBackClose, useEscape, useModalLayer } from './kit'
import { Icon } from './icons'

export interface WalkEntry {
  key: string
  ex: Exercise
  /** the prescription as labelled values (rxFacts in core/text.ts) */
  facts?: RxFact[]
  /** target reserve (RIR), explained in words under the prescription */
  rir?: [number, number] | null
  /** superset or block label */
  group?: string
  /** note from the plan (e.g. the generator's reason for a choice) */
  note?: string
  /** state during a workout, e.g. "hotové 2/3" */
  status?: string
}

export function PlanWalkthrough({ entries, start = 0, onClose, actions, finalAction, banner, title = tr('Prehľad tréningu', 'Workout overview') }: {
  entries: WalkEntry[]
  start?: number
  onClose: () => void
  /** extra buttons for the current exercise (e.g. swap or remove in the preview) */
  actions?: (entry: WalkEntry, index: number) => ReactNode
  /** main button on the last card (e.g. start the workout) */
  finalAction?: ReactNode
  /** message above the footer buttons (e.g. an undo snackbar of the screen below) */
  banner?: ReactNode
  title?: string
}) {
  const { limitations, prefs } = useApp()
  const [i, setI] = useState(Math.min(start, Math.max(0, entries.length - 1)))
  const root = useRef<HTMLDivElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const touch = useRef<{ x: number; y: number } | null>(null)
  const e = entries[i]
  useBackClose(true, onClose)
  // only the topmost layer hears Escape: a sheet opened over the walkthrough (swap, help) closes first
  useEscape(true, onClose)
  // Focus, in three effects whose order matters. First the control to return to is read: after a sheet that closed in the same
  // commit has handed the focus back (its clean-up runs before these effects), and before the page is switched off, which may
  // take the focus away. Then the page under the walkthrough goes inert. Then the walkthrough takes the focus.
  // On close the order is the same: the page is switched back on first, then the focus returns to that control.
  const opener = useRef<HTMLElement | null>(null)
  useEffect(() => { opener.current = document.activeElement as HTMLElement | null }, [])
  useModalLayer(root, !!e)
  useEffect(() => {
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden' // the page under it does not scroll
    root.current?.focus()
    return () => { document.body.style.overflow = overflow; opener.current?.focus?.() }
  }, [])
  useEffect(() => { scroller.current?.scrollTo({ top: 0 }) }, [i])
  useEffect(() => { if (i > entries.length - 1) setI(Math.max(0, entries.length - 1)) }, [entries.length, i]) // an exercise was removed

  if (!e) return null
  const go = (d: number) => setI((x) => Math.min(entries.length - 1, Math.max(0, x + d)))
  const last = i === entries.length - 1
  const wn = wristNote(e.ex, limitations)
  const own = prefs[e.ex.id]?.note
  const muscles = e.ex.primaryMuscles.map((m) => MUSCLE_SK[m] ?? m).join(', ')

  // rendered at the end of the body, like a sheet: next to the app root, which useModalLayer switches off meanwhile.
  // React events still bubble to the screen that opened it.
  return createPortal(
    <div ref={root} tabIndex={-1} className="fixed inset-0 z-50 flex flex-col bg-ground text-ink outline-none" role="dialog" aria-modal="true" aria-label={title}>
      <header className="mx-auto w-full max-w-xl px-4 pt-3">
        <div className="flex items-center justify-between gap-2">
          <button type="button" aria-label={tr('Späť', 'Back')} onClick={onClose} className="-ml-2 grid h-12 w-12 shrink-0 place-items-center rounded-xl active:bg-well-press"><Icon name="chevron-left" /></button>
          <span className="font-semibold">{title}</span>
          <span className="min-w-12 text-right text-sm tabular-nums text-muted">{i + 1} / {entries.length}</span>
        </div>
        {/* where in the plan this exercise is: a picture only, too thin to be tapped (the buttons below and a swipe move between exercises) */}
        <div className="mt-2 flex gap-1" aria-hidden="true">
          {entries.map((x, k) => <span key={x.key} className={cx('h-2 flex-1 rounded-full', k === i ? 'bg-coal' : k < i ? 'bg-edge' : 'bg-well-press')} />)}
        </div>
      </header>

      <div ref={scroller} className="mx-auto w-full max-w-xl flex-1 overflow-y-auto px-4 pb-4 pt-3"
        onTouchStart={(ev) => { const t = ev.touches[0]; touch.current = { x: t.clientX, y: t.clientY } }}
        onTouchEnd={(ev) => {
          const s = touch.current; touch.current = null
          if (!s) return
          const t = ev.changedTouches[0], dx = t.clientX - s.x, dy = t.clientY - s.y
          if (Math.abs(dx) > 60 && Math.abs(dy) < 50) go(dx < 0 ? 1 : -1) // horizontal swipe
        }}>
        <ExerciseHero key={e.key} ex={e.ex} />
        <div className="mt-3">
          {e.group && <div className="text-sm font-semibold text-ink">{e.group}</div>}
          <h2 className="text-xl font-bold leading-tight">{exName(e.ex)}</h2>
          {e.facts && <RxFacts facts={e.facts} big className="mt-2" />}
          {e.rir && <div className="flex items-center gap-1 text-sm text-muted"><span className="min-w-0">{rirSentence(e.rir)}</span><RirHelp /></div>}
          {e.status && <div className="text-sm text-muted">{e.status}</div>}
        </div>
        <div className="mt-3 space-y-2 text-sm">
          {wn && <p className="rounded-xl bg-warn-soft p-3 text-warn-ink ring-1 ring-warn-line"><b>{tr('Zápästie:', 'Wrist:')}</b> {wn}</p>}
          {e.note && <p className="rounded-xl bg-warn-soft p-3 text-warn-ink ring-1 ring-warn-line">{e.note}</p>}
          {e.ex.pelvisNote && <p className="rounded-xl bg-well p-3 text-ink ring-1 ring-line"><b>{tr('Panva a trup:', 'Pelvis and core:')}</b> {e.ex.pelvisNote}</p>}
          {own && <p className="rounded-xl bg-surface p-3 ring-1 ring-line"><b>{tr('Moja poznámka:', 'My note:')}</b> {own}</p>}
          {muscles && <p className="text-muted"><b>{tr('Svaly:', 'Muscles:')}</b> {muscles}</p>}
        </div>
        {e.ex.technique.length > 0 && (
          <section className="mt-3">
            <h3 className="mb-1 font-semibold">{tr('Technika', 'Technique')}</h3>
            <ol className="list-decimal space-y-1 pl-5">{e.ex.technique.map((s, k) => <li key={k}>{s}</li>)}</ol>
          </section>
        )}
        {e.ex.commonMistakes.length > 0 && (
          // the shared row that opens in place (chevron down, up when open); once open it stays open for the next exercise too
          <div className="mt-3">
            <Disclosure label={tr('Časté chyby', 'Common mistakes')}>
              <ul className="list-disc space-y-1 pl-5">{e.ex.commonMistakes.map((s, k) => <li key={k}>{s}</li>)}</ul>
            </Disclosure>
          </div>
        )}
        {actions && <div className="mt-4 flex gap-2">{actions(e, i)}</div>}
      </div>

      <footer className="border-t border-line bg-surface/95 px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3">
        {banner && <div className="mx-auto mb-2 max-w-xl">{banner}</div>}
        <div className="mx-auto flex max-w-xl gap-2">
          <Btn size="lg" variant="secondary" className="w-16" disabled={i === 0} aria-label={tr('Predošlý cvik', 'Previous exercise')} onClick={() => go(-1)}><Icon name="chevron-left" /></Btn>
          {last ? (finalAction ?? <Btn size="lg" className="flex-1" onClick={onClose}>{tr('Hotovo', 'Done')}</Btn>) : <Btn size="lg" className="flex-1" onClick={() => go(1)}>{tr('Ďalší cvik', 'Next exercise')}<Icon name="chevron-right" className="ml-1 h-5 w-5 align-[-0.2em]" /></Btn>}
        </div>
      </footer>
    </div>,
    document.body,
  )
}
