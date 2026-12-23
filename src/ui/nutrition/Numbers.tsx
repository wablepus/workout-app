// The large numerals of the nutrition screens: a label, the value with its unit, a thin bar and the target under it. The day leads the
// screen ('lg'), the averages of the week use the same style one step smaller ('md'). Each number has its own colour (calories
// orange, protein teal: DESIGN.md), shown by a dot at the label and by the bar; never red, above the target the bar is simply
// full. Two columns that stack when the text is enlarged. Spans only: it also sits inside a link button.
import { cx } from '../kit'
import type { NumberItem, NumbersView } from './numbersView'

const TONE: Record<NumberItem['id'], string> = { kcal: 'bg-kcal', protein: 'bg-protein' }

/** `loading`: keeps the place without showing zeros as if they were the day. */
export function Numbers({ view, size = 'lg', loading }: { view: NumbersView; size?: 'lg' | 'md'; loading?: boolean }) {
  const big = size === 'lg'
  return (
    <span className={cx('block', loading && 'invisible')}>
      <span className="sr-only">{view.sr}</span>
      <span aria-hidden="true" className="flex flex-wrap gap-x-6 gap-y-4">
        {view.items.map((i) => (
          <span key={i.id} className="block flex-1 basis-32 tabular-nums">
            <span className="block text-sm text-muted"><span className={cx('mr-1.5 inline-block h-2 w-2 rounded-full align-[0.05em]', TONE[i.id])} />{i.label}</span>
            {/* one line height for a number and for the word "neznáme", so the bars of both columns stay level */}
            <span className={cx('block whitespace-nowrap font-bold', big ? 'leading-11' : 'leading-8', !i.unit ? 'text-xl' : big ? 'text-4xl' : 'text-2xl')}>
              {i.value}{i.unit && <span className={cx('ml-1 font-semibold', big ? 'text-lg' : 'text-base')}>{i.unit}</span>}
            </span>
            {i.pct != null && (
              // the track is one step darker than the well: on the page ground a well track could not be told from the page
              <span className="mb-1 mt-0.5 block h-2 overflow-hidden rounded-full bg-well-press">
                <span className={cx('block h-full rounded-full', TONE[i.id])} style={{ width: `${i.pct}%` }} />
              </span>
            )}
            {i.of && <span className="block text-sm text-muted">{i.of}</span>}
            {i.note && <span className="block text-sm text-muted">{i.note}</span>}
          </span>
        ))}
      </span>
    </span>
  )
}
