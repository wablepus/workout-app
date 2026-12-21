// Weight chart in plain SVG: dots are the weigh-ins (slate), the line is the trend (sky). Axis labels are HTML,
// so they follow the text size and the dark mode. One weigh-in or equal values never divide by zero.
import { addDays, daysBetween, fmtDec } from '../../core/text'
import { useToday } from '../../hooks/today'
import { trendLine, type WeighIn } from '../../core/nutrition/trend'
import { Muted } from '../kit'
import { fmtDayMonth, fmtWeight } from './texts'

const W = 300
const H = 120
const PAD = 8 // room for the dots at the edges
const MIN_PAD_KG = 0.5 // the range is widened by at least this much on each side
const MIN_TICK_GAP = 26 // in chart units: closer labels of the lowest and the highest value would overlap

/** `days`: the window ending today (null = everything). */
export function WeightChart({ entries, alpha, days }: { entries: WeighIn[]; alpha: number; days: number | null }) {
  const today = useToday()
  const from = days == null ? null : addDays(today, -(days - 1))
  // the trend runs over the whole history, so the line in a short window starts at the right level
  const points = trendLine(entries, alpha).filter((p) => from == null || p.date >= from)
  if (!entries.length) return null
  if (!points.length) return <Muted>V tomto období nie je žiadne váženie.</Muted>

  const first = points[0], last = points[points.length - 1]
  const values = points.flatMap((p) => [p.kg, p.trend])
  const lo = Math.min(...values) - MIN_PAD_KG, hi = Math.max(...values) + MIN_PAD_KG
  const span = daysBetween(first.date, last.date)
  const x = (d: string) => (span === 0 ? W / 2 : PAD + (daysBetween(first.date, d) / span) * (W - 2 * PAD))
  const y = (kg: number) => PAD + ((hi - kg) / (hi - lo)) * (H - 2 * PAD)
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(p.date).toFixed(1)} ${y(p.trend).toFixed(1)}`).join(' ')
  const diff = last.trend - first.trend
  const direction = points.length < 2 ? '' : diff > 0.1 ? ' Čiara trendu stúpa.' : diff < -0.1 ? ' Čiara trendu klesá.' : ' Čiara trendu je vyrovnaná.'
  const label = points.length < 2
    ? `Graf hmotnosti: zatiaľ jedno váženie, ${fmtWeight(last.kg)} (${fmtDayMonth(last.date)}).`
    : `Graf hmotnosti: ${points.length} vážení, posledné ${fmtWeight(last.kg)} (${fmtDayMonth(last.date)}).${direction}`

  const minKg = Math.min(...points.map((p) => p.kg)), maxKg = Math.max(...points.map((p) => p.kg))
  const ticks = y(minKg) - y(maxKg) < MIN_TICK_GAP ? [maxKg] : [maxKg, minKg] // two labels that would overlap become one

  return (
    <figure className="m-0">
      {/* the labels sit in a gutter on the left, each at the height of its value (top in % of the chart height) */}
      <div className="relative pl-10">
        {ticks.map((v) => (
          <span key={v} aria-hidden="true" className="absolute left-0 w-9 -translate-y-1/2 text-right text-xs tabular-nums text-slate-500 dark:text-slate-400" style={{ top: `${(y(v) / H) * 100}%` }}>{fmtDec(v, 1)}</span>
        ))}
        <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" role="img" aria-label={label}>
          {ticks.map((v) => <line key={v} x1="0" x2={W} y1={y(v)} y2={y(v)} className="stroke-slate-200 dark:stroke-slate-800" strokeWidth="1" strokeDasharray="4 4" />)}
          {points.map((p) => <circle key={p.date} cx={x(p.date)} cy={y(p.kg)} r="3.5" className="fill-slate-400 dark:fill-slate-500" />)}
          {points.length > 1 && <path d={line} fill="none" className="stroke-sky-700 dark:stroke-sky-400" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />}
        </svg>
      </div>
      <figcaption className="mt-1 flex justify-between gap-2 pl-10 text-xs text-slate-500 dark:text-slate-400" aria-hidden="true">
        <span>{fmtDayMonth(first.date)}</span>
        {span > 0 && <span>{fmtDayMonth(last.date)}</span>}
      </figcaption>
    </figure>
  )
}
