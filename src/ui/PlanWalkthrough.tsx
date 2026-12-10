// Walkthrough of a workout one exercise at a time: large image, prescription, notes and technique.
// Used before the start (Generate preview) and during a workout (look ahead during a rest).
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { useApp } from '../app/context'
import { wristNote } from '../core/generator'
import { MUSCLE_SK, rirSentence } from '../core/text'
import type { Exercise } from '../core/types'
import { ExerciseHero } from './ExerciseImage'
import { RirHelp } from './Help'
import { Btn, NoWrapParts, cx, useBackClose } from './kit'

export interface WalkEntry {
  key: string
  ex: Exercise
  /** prescription line, e.g. "3 × 8-12 · rezerva 1-2 · pauza 90 s" */
  rx: string
  /** target reserve (RIR), explained in words under the prescription */
  rir?: [number, number] | null
  /** superset or block label */
  group?: string
  /** note from the plan (e.g. the generator's reason for a choice) */
  note?: string
  /** state during a workout, e.g. "hotové 2/3" */
  status?: string
}

export function PlanWalkthrough({ entries, start = 0, onClose, actions, finalAction, banner, title = 'Prehľad tréningu' }: {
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
  const scroller = useRef<HTMLDivElement>(null)
  const touch = useRef<{ x: number; y: number } | null>(null)
  useBackClose(true, onClose)
  useEffect(() => { const o = document.body.style.overflow; document.body.style.overflow = 'hidden'; return () => { document.body.style.overflow = o } }, [])
  useEffect(() => { scroller.current?.scrollTo({ top: 0 }) }, [i])
  useEffect(() => { if (i > entries.length - 1) setI(Math.max(0, entries.length - 1)) }, [entries.length, i]) // an exercise was removed

  const e = entries[i]
  if (!e) return null
  const go = (d: number) => setI((x) => Math.min(entries.length - 1, Math.max(0, x + d)))
  const last = i === entries.length - 1
  const wn = wristNote(e.ex, limitations)
  const own = prefs[e.ex.id]?.note
  const muscles = e.ex.primaryMuscles.map((m) => MUSCLE_SK[m] ?? m).join(', ')

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-slate-50 dark:bg-slate-950" role="dialog" aria-modal="true" aria-label={title}>
      <header className="mx-auto w-full max-w-xl px-4 pt-3">
        <div className="flex items-center justify-between gap-2">
          <Btn variant="ghost" size="sm" onClick={onClose}>‹ Späť</Btn>
          <span className="font-semibold">{title}</span>
          <span className="min-w-12 text-right text-sm tabular-nums text-slate-500 dark:text-slate-400">{i + 1} / {entries.length}</span>
        </div>
        <div className="mt-2 flex gap-1" aria-hidden="true">
          {entries.map((x, k) => <button key={x.key} type="button" tabIndex={-1} className={cx('h-2 flex-1 rounded-full', k === i ? 'bg-sky-700 dark:bg-sky-500' : k < i ? 'bg-sky-300 dark:bg-sky-800' : 'bg-slate-200 dark:bg-slate-800')} onClick={() => setI(k)} />)}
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
          {e.group && <div className="text-sm font-semibold text-violet-800 dark:text-violet-300">{e.group}</div>}
          <h2 className="text-xl font-bold leading-tight">{e.ex.nameSk}</h2>
          <div className="text-sm text-slate-500 dark:text-slate-400">{e.ex.nameEn}</div>
          <div className="mt-2 text-lg font-semibold"><NoWrapParts text={e.rx} /></div>
          {e.rir && <div className="flex items-center gap-1 text-sm text-slate-600 dark:text-slate-300"><span className="min-w-0">{rirSentence(e.rir)}</span><RirHelp /></div>}
          {e.status && <div className="text-sm text-slate-500 dark:text-slate-400">{e.status}</div>}
        </div>
        <div className="mt-3 space-y-2 text-sm">
          {wn && <p className="rounded-xl bg-amber-50 p-3 text-amber-900 ring-1 ring-amber-200 dark:bg-amber-950 dark:text-amber-100 dark:ring-amber-900"><b>Zápästie:</b> {wn}</p>}
          {e.note && <p className="rounded-xl bg-amber-50 p-3 text-amber-900 ring-1 ring-amber-200 dark:bg-amber-950 dark:text-amber-100 dark:ring-amber-900">{e.note}</p>}
          {e.ex.pelvisNote && <p className="rounded-xl bg-sky-50 p-3 text-sky-900 ring-1 ring-sky-200 dark:bg-sky-950 dark:text-sky-100 dark:ring-sky-900"><b>Panva a trup:</b> {e.ex.pelvisNote}</p>}
          {own && <p className="rounded-xl bg-white p-3 ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800"><b>Moja poznámka:</b> {own}</p>}
          {muscles && <p className="text-slate-600 dark:text-slate-300"><b>Svaly:</b> {muscles}</p>}
        </div>
        {e.ex.technique.length > 0 && (
          <section className="mt-3">
            <h3 className="mb-1 font-semibold">Technika</h3>
            <ol className="list-decimal space-y-1 pl-5">{e.ex.technique.map((s, k) => <li key={k}>{s}</li>)}</ol>
          </section>
        )}
        {e.ex.commonMistakes.length > 0 && (
          <details className="mt-3">
            <summary className="min-h-12 cursor-pointer py-3 font-semibold">Časté chyby</summary>
            <ul className="list-disc space-y-1 pl-5">{e.ex.commonMistakes.map((s, k) => <li key={k}>{s}</li>)}</ul>
          </details>
        )}
        {actions && <div className="mt-4 flex gap-2">{actions(e, i)}</div>}
      </div>

      <footer className="border-t border-slate-200 bg-white/95 px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3 dark:border-slate-800 dark:bg-slate-900/95">
        {banner && <div className="mx-auto mb-2 max-w-xl">{banner}</div>}
        <div className="mx-auto flex max-w-xl gap-2">
          <Btn size="lg" variant="secondary" className="w-16" disabled={i === 0} aria-label="Predošlý cvik" onClick={() => go(-1)}>‹</Btn>
          {last ? (finalAction ?? <Btn size="lg" className="flex-1" onClick={onClose}>Hotovo</Btn>) : <Btn size="lg" className="flex-1" onClick={() => go(1)}>Ďalší cvik ›</Btn>}
        </div>
      </footer>
    </div>
  )
}
