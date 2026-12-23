// The sets of the current exercise as one table: the warm-up sets before the first set (shown, never logged), the sets already
// done (a tap corrects one), the current set with its inputs in a tinted block, and the sets still to come. The loaded bar is
// drawn under the current set in the colours of its plates.
import type { ReactNode } from 'react'
import { tr } from '../../core/i18n'
import { mirrored, plateColour, type PlateColour } from '../../core/plates'
import { cx } from '../cx'
import { Icon } from '../icons'
import { RepeatButton } from './parts'

export interface SetCol { key: string; label: string }

export interface DoneSet {
  id: string
  index: number
  /** one text per column */
  cells: string[]
  /** a small line under the values, e.g. "rezerva 2" */
  note?: string
  /** name of the row for a screen reader, e.g. "Upraviť sériu 1: 62,5 kg × 8" */
  label: string
  /** logged a moment ago: its mark settles in */
  fresh?: boolean
  onEdit: () => void
}

/** Warm-up sets before the first set of the exercise: the first rows of the table. They are an instruction, not a record. */
export interface WarmupRows {
  /** one row per set with a known weight: a text per column, and the row as a sentence for a screen reader */
  rows: { cells: string[]; label: string }[]
  /** under the rows: what they are; without rows: the whole instruction as a sentence */
  note: string
}

export interface ActiveCell {
  /** name of the value for a screen reader, e.g. "Váha na činku" */
  label: string
  /** null = not chosen yet (a dash) */
  value: string | null
  unit?: string
  /** a tap on the value opens a picker */
  onTap?: () => void
  onMinus: () => void
  onPlus: () => void
  minusLabel: string
  plusLabel: string
  /** the value is at its lowest / highest: the button looks and reads as disabled */
  minusDisabled?: boolean
  plusDisabled?: boolean
}

// class names must be written out: the number of value columns is one or two
// narrow outer columns: with the largest text on a 390 px phone each - / + button is still 48 px wide
const GRID = { 1: 'grid grid-cols-[1.5rem_minmax(0,1fr)_2rem] gap-x-2 px-3', 2: 'grid grid-cols-[1.5rem_minmax(0,1fr)_minmax(0,1fr)_2rem] gap-x-2 px-3' } as const

/**
 * Font size of the value in the current set: 2 rem, or less when the value would not fit its box (a long weight, the words of
 * the no-load option, the largest text). The box is a size container, so the limit follows the real width of the box and not
 * the width of the phone. The box keeps its height: the line height of the value is its font size.
 */
function fitSize(value: string, unit?: string): string {
  const em = 0.62 * value.length + (unit ? 0.25 + 0.36 * unit.length : 0) // estimated width in em: bold digits, a unit at 0,58 em
  return `min(2rem, ${Math.floor(920 / Math.max(1, em)) / 10}cqw)`
}

// where a set has its number, a warm-up set has the first letter of its name ("rozcvička")
const WARMUP_LETTER = tr('R', 'W')

// - / + of the current set: the outline of a control on the surface; at a limit a muted sign on the flat tint of the row
const stepClass = (off?: boolean) => cx('min-h-12 ring-1 ring-inset', off ? 'bg-well text-muted ring-line' : 'bg-surface ring-edge active:bg-well-press')

// an empty mark is a place to be filled, not a button: an unfilled ring in a quiet neutral (a little stronger on the tint of the
// current set, where the divider colour would vanish), never a filled disc and never the full outline of a control
export const Mark = ({ done, fresh, current }: { done?: boolean; fresh?: boolean; current?: boolean }) => (
  <span className="grid shrink-0 justify-items-end" aria-hidden="true">
    {done
      ? <span className={cx('grid h-8 w-8 place-items-center rounded-full bg-done text-on-done', fresh && 'animate-mark-in')}><Icon name="check" className="h-5 w-5" /></span>
      : <span className={cx('h-8 w-8 rounded-full ring-2 ring-inset', current ? 'ring-edge/45' : 'ring-line')} />}
  </span>
)

/**
 * `warmup`: the warm-up sets, shown until the first set is logged. Plain values without the box of a logged value and without
 * a mark: they cannot be tapped and nothing is stored. The letter in the first column stands where a set has its number.
 * `active`: the cells of the current set (none when all sets are done or the exercise has no inputs).
 * `below`: what belongs to the current set under its inputs (the loaded bar, a stopwatch, a hint).
 * `belowWide`: `below` is a sentence, so it takes the whole width of the table and needs fewer lines.
 * `waiting`: how many sets come after the current one.
 * `hint`: one quiet line at the end of the table (how the values are changed), shown by the screen only until it is known.
 */
export function SetTable({ cols, warmup, done, activeIndex, active, below, belowWide, waiting, hint }: { cols: SetCol[]; warmup?: WarmupRows; done: DoneSet[]; activeIndex: number; active: ActiveCell[] | null; below?: ReactNode; belowWide?: boolean; waiting: number; hint?: ReactNode }) {
  const grid = GRID[cols.length === 1 ? 1 : 2]
  return (
    <div className="overflow-hidden rounded-2xl bg-surface shadow-card ring-1 ring-card-edge">
      {/* the heading of the table for a screen reader; the visible column heads below are a picture of it */}
      <h2 className="sr-only">{tr('Série', 'Sets')}</h2>
      <div className={cx(grid, 'items-end pb-1.5 pt-2.5 text-sm font-semibold leading-tight text-muted')} aria-hidden="true">
        <span>{tr('Séria', 'Set')}</span>
        {cols.map((c) => <span key={c.key} className="text-center">{c.label}</span>)}
        <span />
      </div>
      <ol>
        {warmup?.rows.map((w, k) => (
          <li key={`r${k}`} className={cx(grid, 'items-center border-t border-line pt-2')}>
            <span className="sr-only">{w.label}</span>
            <span className="text-lg font-semibold text-muted" aria-hidden="true">{WARMUP_LETTER}</span>
            {w.cells.map((c, i) => <span key={cols[i]?.key ?? i} className="text-center text-lg font-semibold leading-tight" aria-hidden="true">{c}</span>)}
            <span />
          </li>
        ))}
        {warmup && (warmup.rows.length
          ? <li className={cx(grid, 'pb-2 pt-0.5')}><span className="text-center text-xs text-muted" style={{ gridColumn: '2 / -2' }}>{warmup.note}</span></li>
          : (
            <li className={cx(grid, 'items-baseline border-t border-line py-2.5')}>
              <span className="text-lg font-semibold text-muted" aria-hidden="true">{WARMUP_LETTER}</span>
              <span className="text-sm" style={{ gridColumn: '2 / -1' }}>{warmup.note}</span>
            </li>
          ))}
        {done.map((s) => (
          <li key={s.id}>
            <button type="button" aria-label={s.label} onClick={s.onEdit} className={cx(grid, 'min-h-12 w-full items-center border-t border-line py-1.5 text-left focus-visible:-outline-offset-2 active:bg-well')}>
              <span className="text-lg font-semibold text-muted">{s.index}</span>
              {s.cells.map((c, i) => (
                <span key={cols[i]?.key ?? i} className="grid justify-items-center">
                  <span className="grid min-h-9 w-full max-w-28 place-items-center rounded-lg bg-well px-1 text-center text-lg font-semibold leading-tight">{c}</span>
                </span>
              ))}
              <Mark done fresh={s.fresh} />
              {s.note && <span className="col-span-full col-start-2 pt-1 text-center text-xs text-muted" style={{ gridColumnEnd: -2 }}>{s.note}</span>}
            </button>
          </li>
        ))}
        {active && (
          <li className="border-t border-line bg-well pb-2.5">
            <div className={cx(grid, 'items-center pt-2.5')}>
              <span className="text-lg font-bold" aria-label={tr(`Séria ${activeIndex}`, `Set ${activeIndex}`)}>{activeIndex}</span>
              {active.map((c, i) => {
                const text = c.value ?? '-'
                const inner = (
                  <span className="flex items-baseline gap-[0.25em] whitespace-nowrap font-bold leading-none" style={{ fontSize: fitSize(text, c.unit) }}>
                    {text}
                    {c.unit && <span className="text-[0.58em] font-medium text-muted">{c.unit}</span>}
                  </span>
                )
                const box = '@container grid min-h-14 w-full place-items-center rounded-xl bg-surface px-1 ring-2 ring-inset ring-coal'
                return c.onTap
                  ? <button key={cols[i]?.key ?? i} type="button" onClick={c.onTap} aria-label={`${c.label}: ${c.value == null ? tr('nevybraná', 'not chosen') : `${text}${c.unit ? ` ${c.unit}` : ''}`}${tr(', ťuknutím vyberieš', ', tap to choose')}`} className={cx(box, 'active:bg-well-press')}>{inner}</button>
                  : <span key={cols[i]?.key ?? i} role="status" aria-label={`${c.label}: ${text}${c.unit ? ` ${c.unit}` : ''}`} className={box}>{inner}</span>
              })}
              <Mark current />
            </div>
            <div className={cx(grid, 'mt-2')}>
              <span />
              {active.map((c, i) => (
                <span key={cols[i]?.key ?? i} className="grid grid-cols-2 gap-1.5" role="group" aria-label={c.label}>
                  <RepeatButton label={c.minusLabel} onStep={c.onMinus} disabled={c.minusDisabled} className={stepClass(c.minusDisabled)}><Icon name="minus" /></RepeatButton>
                  <RepeatButton label={c.plusLabel} onStep={c.onPlus} disabled={c.plusDisabled} className={stepClass(c.plusDisabled)}><Icon name="plus" /></RepeatButton>
                </span>
              ))}
              <span />
            </div>
            {/* under the value columns, so the picture of the bar is as wide as the numbers it belongs to; a sentence gets the whole row */}
            {below && <div className={cx(grid, 'pt-2')}><div style={{ gridColumn: belowWide ? '1 / -1' : '2 / -2' }}>{below}</div></div>}
          </li>
        )}
        {Array.from({ length: waiting }, (_, k) => (
          <li key={`w${k}`} className={cx(grid, 'min-h-12 items-center border-t border-line text-muted')}>
            <span className="text-lg">{activeIndex + k + 1}</span>
            <span className="text-center text-sm" style={{ gridColumn: '2 / -2' }}>{tr('čaká', 'to do')}</span>
            <Mark />
          </li>
        ))}
      </ol>
      {hint && <p className="border-t border-line px-3 py-2.5 text-sm text-muted">{hint}</p>}
    </div>
  )
}

// every plate has a thin outline, so a white, a yellow and a steel plate keep their shape on a light ground
const PLATE = 'shrink-0 rounded-[3px] ring-1 ring-inset ring-ink/25'
const PLATE_FILL: Record<PlateColour, string> = { red: 'bg-plate-red', blue: 'bg-plate-blue', yellow: 'bg-plate-yellow', green: 'bg-plate-green', white: 'bg-plate-white', steel: 'bg-steel' }

/** Size of a drawn plate (px): heavier plates are taller and thicker, a 20 kg plate and above is the full size; the lightest is still a clear block. */
function plateSize(kg: number): { height: number; width: number } {
  const t = Math.min(1, Math.sqrt(Math.max(0, kg) / 20))
  return { height: Math.round(30 + 14 * t), width: Math.round(10 + 6 * t) }
}

/**
 * A loaded dumbbell from end to end, each plate in the colour of its weight (core/plates.ts). A picture only: the line under it
 * says the same in words, so it is hidden from a screen reader. Drawn only where the app knows the plates (plate-loaded dumbbells).
 */
export function PlateAxis({ perSide }: { perSide: readonly number[] }) {
  const { left, right } = mirrored(perSide)
  const plate = (kg: number, key: string) => <span key={key} style={plateSize(kg)} className={cx(PLATE, PLATE_FILL[plateColour(kg)])} />
  return (
    // the grip takes the room that is left: the picture is as wide as the two values above it, up to the length of a real handle
    <div className="mx-auto flex h-11 w-full max-w-72 items-center justify-center gap-[3px]" aria-hidden="true">
      <span className="h-2 w-5 shrink-0 rounded-full bg-steel" />
      {left.map((kg, i) => plate(kg, `l${i}`))}
      <span className="h-2 min-w-10 flex-1 rounded-full bg-steel" />
      {right.map((kg, i) => plate(kg, `r${i}`))}
      <span className="h-2 w-5 shrink-0 rounded-full bg-steel" />
    </div>
  )
}

/** The plates of one side as small marks, heaviest first: next to a weight in the picker, where the full picture would not fit. */
export function PlateMarks({ perSide }: { perSide: readonly number[] }) {
  if (!perSide.length) return null
  return (
    <span className="inline-flex items-center gap-[2px]" aria-hidden="true">
      {perSide.map((kg, i) => { const s = plateSize(kg); return <span key={i} style={{ height: Math.round(s.height * 0.36), width: Math.max(4, Math.round(s.width * 0.5)) }} className={cx(PLATE, 'rounded-[2px]', PLATE_FILL[plateColour(kg)])} /> })}
    </span>
  )
}
