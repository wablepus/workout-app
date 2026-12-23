// The seven cells of the shared week strip (ui/WeekStrip.tsx). One grammar on every screen: a day is done, still open or in the
// future, and may carry a mark for a second fact. The screen supplies the facts and their words. Pure and tested.
import { tr } from './i18n'
import { addDays, dayMonthEn, parseDay } from './text'
import { WEEKDAY_NAME, WEEKDAY_SHORT } from './week'

/** `done`: the fact of the strip (filled), `open`: the day without it, `mark`: the second fact (the dot under the day). */
export interface WeekWords { done: string; open: string; mark: string }
export interface WeekCell { date: string; day: number; weekday: string; state: 'done' | 'open' | 'future'; marked: boolean; today: boolean; label: string }

const NONE: ReadonlySet<string> = new Set()

/** Days are local "YYYY-MM-DD"; `monday` is the first day of the shown week. */
export function weekCells(i: { monday: string; today: string; done: ReadonlySet<string>; marked?: ReadonlySet<string>; words: WeekWords }): WeekCell[] {
  const markedDays = i.marked ?? NONE
  return WEEKDAY_SHORT.map((weekday, n) => {
    const date = addDays(i.monday, n)
    const d = parseDay(date)
    const today = date === i.today
    const marked = markedDays.has(date)
    const state = i.done.has(date) ? 'done' : date > i.today ? 'future' : 'open'
    const said = state === 'done' ? i.words.done : state === 'future' ? tr('budúci deň', 'future day') : i.words.open
    return {
      date, day: d.getDate(), weekday, state, marked, today,
      label: `${WEEKDAY_NAME[n]} ${tr(`${d.getDate()}. ${d.getMonth() + 1}.`, dayMonthEn(d))}${today ? tr(' (dnes)', ' (today)') : ''}: ${said}${marked ? `, ${i.words.mark}` : ''}`,
    }
  })
}
