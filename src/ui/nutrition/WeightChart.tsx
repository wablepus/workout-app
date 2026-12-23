// Weight chart in plain SVG: dots are the weigh-ins (muted), the line is the trend (ink). Axis labels are HTML,
// so they follow the text size and the dark mode. One weigh-in or equal values never divide by zero.
import { tr } from '../../core/i18n'
import { addDays, daysBetween, fmtDec, countEn } from '../../core/text'
import { useToday } from '../../hooks/today'
import { trendLine, type WeighIn } from '../../core/nutrition/trend'
import { Muted } from '../kit'
import { fmtDayMonth, fmtWeight } from './texts'

const W = 300
const H = 120
const PAD = 8 // room for the dots at the edges
const MIN_PAD_KG = 0.5 // the range is widened by at least this much on each side
const MIN_TICK_GAP = 30 // in chart units: closer labels of the lowest and the highest value (14 px text) would overlap

/** `days`: the window ending today (null = everything). */
export function WeightChart({ entries, alpha, days }: { entries: WeighIn[]; alpha: number; days: number | null }) {
  const today = useToday()
  const from = days == null ? null : addDays(today, -(days - 1))
  // the trend runs over the whole history, so the line in a short window starts at the right level
  const points = trendLine(entries, alpha).filter((p) => from == null || p.date >= from)
  if (!entries.length) return null
  if (!points.length) return <Muted>{tr('V tomto období nie je žiadne váženie.', 'There is no weigh-in in this period.')}</Muted>

  const first = points[0], last = points[points.length - 1]
  const values = points.flatMap((p) => [p.kg, p.trend])
  const lo = Math.min(...values) - MIN_PAD_KG, hi = Math.max(...values) + MIN_PAD_KG
  const span = daysBetween(first.date, last.date)
  const x = (d: string) => (span === 0 ? W / 2 : PAD + (daysBetween(first.date, d) / span) * (W - 2 * PAD))
  const y = (kg: number) => PAD + ((hi - kg) / (hi - lo)) * (H - 2 * PAD)
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(p.date).toFixed(1)} ${y(p.trend).toFixed(1)}`).join(' ')
  const diff = last.trend - first.trend
  const direction = points.length < 2 ? '' : diff > 0.1 ? tr(' Čiara trendu stúpa.', ' The trend line is rising.') : diff < -0.1 ? tr(' Čiara trendu klesá.', ' The trend line is falling.') : tr(' Čiara trendu je vyrovnaná.', ' The trend line is level.')
  const label = points.length < 2
    ? tr(`Graf hmotnosti: zatiaľ jedno váženie, ${fmtWeight(last.kg)} (${fmtDayMonth(last.date)}).`, `Weight chart: one weigh-in so far, ${fmtWeight(last.kg)} (${fmtDayMonth(last.date)}).`)
    : tr(`Graf hmotnosti: ${points.length} vážení, posledné ${fmtWeight(last.kg)} (${fmtDayMonth(last.date)}).${direction}`,
      `Weight chart: ${countEn(points.length, 'weigh-in', 'weigh-ins')}, the last one ${fmtWeight(last.kg)} (${fmtDayMonth(last.date)}).${direction}`)

  const minKg = Math.min(...points.map((p) => p.kg)), maxKg = Math.max(...points.map((p) => p.kg))
  const ticks = y(minKg) - y(maxKg) < MIN_TICK_GAP ? [maxKg] : [maxKg, minKg] // two labels that would overlap become one

  return (
    <figure className="m-0">
      {/* the labels sit in a gutter on the left, each at the height of its value (top in % of the chart height) */}
      <div className="relative pl-12">
        {ticks.map((v) => (
          <span key={v} aria-hidden="true" className="absolute left-0 w-11 -translate-y-1/2 text-right text-sm tabular-nums text-muted" style={{ top: `${(y(v) / H) * 100}%` }}>{fmtDec(v, 1)}</span>
        ))}
        <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" role="img" aria-label={label}>
          {ticks.map((v) => <line key={v} x1="0" x2={W} y1={y(v)} y2={y(v)} className="stroke-line " strokeWidth="1" strokeDasharray="4 4" />)}
          {points.map((p) => <circle key={p.date} cx={x(p.date)} cy={y(p.kg)} r="3.5" className="fill-muted " />)}
          {points.length > 1 && <path d={line} fill="none" className="stroke-ink " strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />}
        </svg>
      </div>
      <figcaption className="mt-1 flex justify-between gap-2 pl-12 text-sm text-muted" aria-hidden="true">
        <span>{fmtDayMonth(first.date)}</span>
        {span > 0 && <span>{fmtDayMonth(last.date)}</span>}
      </figcaption>
    </figure>
  )
}
