// Monday to Sunday of the week of the shown day, looks like "Tento týždeň" on Today: a filled circle = a day with food logged,
// an outline = the shown day, future days cannot be picked, a violet dot under a day = a workout (design doc 13, section 6.6,
// point 4: the link between food and training stays visible). A tap shows that day.
import { WEEKDAY_NAME, WEEKDAY_SHORT } from '../../core/week'
import { addDays, parseDay, todayStr, weekStart } from '../../core/text'
import { useToday } from '../../hooks/today'
import { cx } from '../kit'
import { fmtDayMonth } from './texts'
import { useDaySummaries, useWorkoutDays } from './useDay'

const Dot = ({ on, className }: { on: boolean; className?: string }) => <span aria-hidden="true" className={cx('h-1.5 w-1.5 shrink-0 rounded-full', on ? 'bg-violet-600 dark:bg-violet-400' : 'bg-transparent', className)} />

export function WeekStrip({ date, onPick }: { date: string; onPick: (date: string) => void }) {
  const today = useToday()
  const monday = todayStr(weekStart(parseDay(date)))
  const sunday = addDays(monday, 6)
  const days = useDaySummaries(monday, sunday)
  const workouts = useWorkoutDays(monday, sunday)
  return (
    <div>
      {/* no gap and a little of the card padding: each day stays at least 44 px wide at 375 px, also with a larger text size */}
      <ol className="-mx-2 grid grid-cols-7" aria-label="Dni týždňa">
        {Array.from({ length: 7 }, (_, i) => {
          const d = addDays(monday, i)
          const logged = (days?.[i]?.totals.entries ?? 0) > 0
          const future = d > today
          const picked = d === date
          const workout = workouts.has(d)
          return (
            <li key={d} className="flex justify-center">
              <button type="button" disabled={future} onClick={() => onPick(d)} aria-pressed={picked}
                aria-label={`${WEEKDAY_NAME[i]} ${fmtDayMonth(d)}${d === today ? ' (dnes)' : ''}: ${future ? 'budúci deň' : logged ? 'zapísané' : 'nič nezapísané'}${workout ? ', tréning' : ''}`}
                className="flex min-h-12 w-full min-w-0 flex-col items-center gap-1 rounded-xl px-0.5 py-1 active:bg-slate-100 disabled:active:bg-transparent dark:active:bg-slate-800">
                <span aria-hidden="true" className={cx('text-xs', d === today ? 'font-bold text-slate-900 dark:text-slate-100' : 'text-slate-500 dark:text-slate-400')}>{WEEKDAY_SHORT[i]}</span>
                <span aria-hidden="true" className={cx('grid aspect-square w-full max-w-8 place-items-center rounded-full text-xs font-semibold tabular-nums',
                  logged ? 'bg-sky-700 text-white dark:bg-sky-500 dark:text-slate-950' : future ? 'bg-slate-100 text-slate-400 dark:bg-slate-800/60 dark:text-slate-600' : 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
                  picked && 'outline outline-2 outline-offset-2 outline-sky-600 dark:outline-sky-400')}>
                  {parseDay(d).getDate()}
                </span>
                {/* below the outline of the picked day (outline 2 px with an offset of 2 px) */}
                <Dot on={workout} className="mt-0.5" />
              </button>
            </li>
          )
        })}
      </ol>
      {/* the legend only when the week has a dot to explain (the day labels already say "tréning" to a screen reader) */}
      {workouts.size > 0 && (
        <p aria-hidden="true" className="mt-1 flex items-center justify-center gap-1.5 text-xs text-slate-500 dark:text-slate-400"><Dot on /> bodka pod dňom = tréning</p>
      )}
    </div>
  )
}
