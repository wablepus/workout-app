// Two bars of the day against the target: calories and protein (design doc 13, section 6.7). One neutral colour, never red;
// above the target the bar is simply full. With hidden calories only the protein bar. Spans only: it also sits inside a link button.
import type { DayTotals } from '../../core/nutrition/intake'
import type { TargetNumbers } from '../../core/nutrition/types'
import { fmtInt, fromCount } from '../../core/text'
import { kcalBar } from './texts'

function Bar({ label, value, sr, pct }: { label: string; value: string; sr: string; pct: number }) {
  return (
    <span className="block">
      <span className="flex flex-wrap items-baseline justify-between gap-x-2">
        <span className="text-sm font-medium text-slate-600 dark:text-slate-300" aria-hidden="true">{label}</span>
        <span className="font-semibold tabular-nums" aria-hidden="true">{value}</span>
        <span className="sr-only">{sr}</span>
      </span>
      <span className="mt-1 block h-3 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800" aria-hidden="true">
        <span className="block h-full rounded-full bg-sky-600 dark:bg-sky-500" style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} />
      </span>
    </span>
  )
}

export function IntakeBars({ totals, target, hideCalories }: { totals: DayTotals; target: TargetNumbers; hideCalories: boolean }) {
  const pct = (v: number, of: number) => (of > 0 ? (v / of) * 100 : 0)
  const kcal = kcalBar(totals, target.kcal)
  return (
    <span className="block space-y-3">
      {!hideCalories && <Bar label="Kalórie" value={kcal.value} pct={pct(totals.kcal, target.kcal)} sr={kcal.sr} />}
      <Bar label="Bielkoviny" value={`${fmtInt(totals.protein)} / ${fmtInt(target.proteinG)} g`} pct={pct(totals.protein, target.proteinG)}
        sr={`Bielkoviny: ${fmtInt(totals.protein)} ${fromCount(target.proteinG)} ${fmtInt(target.proteinG)} g`} />
    </span>
  )
}
