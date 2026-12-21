// The daily target as shown on the nutrition screen, in the setup and in the settings: two large numbers, the breakdown and the
// warning of a stored target under the safety floor.
import { useApp } from '../../app/context'
import { nav } from '../../app/router'
import { belowFloor } from '../../core/nutrition/targets'
import type { BodyInput, Goal, NutritionRules, TargetBasis, TargetNumbers } from '../../core/nutrition/types'
import { fmtInt } from '../../core/text'
import { Btn, Muted, Notice } from '../kit'
import { breakdownLines, targetBelowFloorText } from './texts'

export { GOAL_LABEL } from './texts'

function Big({ value, unit, label }: { value: string; unit: string; label: string }) {
  return (
    <div className="min-w-0">
      <div className="whitespace-nowrap text-3xl font-bold tabular-nums leading-tight text-slate-900 dark:text-slate-100">{value} <span className="text-lg font-semibold">{unit}</span></div>
      <div className="text-sm text-slate-500 dark:text-slate-400">{label}</div>
    </div>
  )
}

/** Two large numbers (energy and protein per day), or the protein only when the calories are hidden. */
export function GoalNumbers({ target, hideCalories }: { target: Pick<TargetNumbers, 'kcal' | 'proteinG'>; hideCalories: boolean }) {
  return (
    <div className="flex flex-wrap gap-x-8 gap-y-2">
      {!hideCalories && <Big value={fmtInt(target.kcal)} unit="kcal" label="kalórie na deň" />}
      <Big value={fmtInt(target.proteinG)} unit="g" label="bielkoviny na deň" />
    </div>
  )
}

/**
 * A stored target under the safety floor at the current profile and weight (design doc 6.3): a warning and "Prepočítať", which opens
 * the setup; the target never changes by itself. Nothing without the body (incomplete profile) or when the target is above the floor.
 */
export function TargetFloorNotice({ target, body }: { target: Pick<TargetNumbers, 'kcal'>; body: BodyInput | null }) {
  const { settings, rules } = useApp()
  if (!body || !belowFloor(target, body, rules.nutrition)) return null
  return (
    <div className="space-y-2">
      <Notice tone="warn">{targetBelowFloorText(settings.hideCalories)}</Notice>
      <Btn variant="secondary" className="w-full" onClick={() => nav('/strava/nastavenie')}>Prepočítať</Btn>
    </div>
  )
}

/** "Ako sa to počíta": closed by default. Never rendered with hidden calories (the callers check it). */
export function Breakdown(p: { numbers: TargetNumbers; basis: TargetBasis; proteinGPerKg: number; goal: Goal; rules: NutritionRules; hideWeight?: boolean }) {
  return (
    <details className="group">
      <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 font-medium text-sky-700 dark:text-sky-300">
        <span aria-hidden="true" className="inline-block transition-transform group-open:rotate-90">›</span>
        Ako sa to počíta
      </summary>
      <ul className="space-y-1 text-sm">
        {breakdownLines(p).map((l) => <li key={l}>{l}</li>)}
      </ul>
      <Muted className="mt-2">Výpočet podľa vzorca Mifflin-St Jeor.</Muted>
    </details>
  )
}
