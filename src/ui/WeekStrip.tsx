// Monday to Sunday, the one week strip of the app (Today: workouts, Strava: logged food). The same marks mean the same everywhere:
// a filled circle = done, an empty circle = not (yet), a date without a circle = a day in the future, a ring around the circle and a
// bold weekday = today, a dot under a day = the second fact. The legend under the strip names both facts of the screen.
import type { WeekCell, WeekWords } from '../core/weekCells'
import { tr } from '../core/i18n'
import { cx } from './kit'

const DOT = 'h-1.5 w-1.5 shrink-0 rounded-full bg-ink'
const FILLED = 'bg-done text-on-done' // a done day is green, like every done mark (DESIGN.md)

function Day({ cell }: { cell: WeekCell }) {
  return (
    <>
      <span aria-hidden="true" className={cx('text-xs', cell.today ? 'font-bold text-ink' : 'text-muted')}>{cell.weekday}</span>
      <span aria-hidden="true" className={cx('grid aspect-square w-full max-w-8 place-items-center rounded-full text-sm font-semibold tabular-nums',
        cell.state === 'done' ? FILLED : cell.state === 'open' ? 'text-ink ring-1 ring-inset ring-edge' : 'font-normal text-muted',
        cell.today && 'outline outline-2 outline-offset-2 outline-coal')}>
        {cell.day}
      </span>
      {/* below the ring of today (2 px with an offset of 2 px); the empty place keeps the days level */}
      <span aria-hidden="true" className={cx('mt-0.5', cell.marked ? DOT : 'h-1.5 w-1.5')} />
    </>
  )
}

/** `onPick`: the days are buttons and `picked` is the day the screen shows (a tinted cell); without it the strip is only read. */
export function WeekStrip({ cells, words, picked, onPick }: { cells: WeekCell[]; words: WeekWords; picked?: string; onPick?: (date: string) => void }) {
  const box = 'flex min-h-12 w-full min-w-0 flex-col items-center gap-1 rounded-xl px-0.5 py-1.5'
  return (
    <div>
      <ol className="-mx-1 grid grid-cols-7" aria-label={tr('Dni týždňa', 'Days of the week')}>
        {cells.map((c) => (
          <li key={c.date} className="flex justify-center">
            {onPick ? (
              <button type="button" disabled={c.state === 'future'} aria-pressed={c.date === picked} aria-label={c.label} onClick={() => onPick(c.date)}
                className={cx(box, 'enabled:active:bg-well-press', c.date === picked && 'bg-well')}><Day cell={c} /></button>
            ) : (
              <span className={box}><Day cell={c} /><span className="sr-only">{c.label}</span></span>
            )}
          </li>
        ))}
      </ol>
      {/* a screen reader hears the facts in the label of each day */}
      <p aria-hidden="true" className="mt-1 flex flex-wrap gap-x-4 text-sm text-muted">
        <span className="flex items-center gap-1.5"><span className={cx('h-3 w-3 shrink-0 rounded-full', FILLED)} />{words.done}</span>
        {cells.some((c) => c.state === 'open') && <span className="flex items-center gap-1.5"><span className="h-3 w-3 shrink-0 rounded-full ring-1 ring-inset ring-edge" />{words.open}</span>}
        {cells.some((c) => c.marked) && <span className="flex items-center gap-1.5"><span className={DOT} />{words.mark}</span>}
      </p>
    </div>
  )
}
