// Daily target from the body, the goal and the rules, and the safety gates (design doc 13, sections 6.2 and 6.3).
// Pure and tested; every number comes from rules.nutrition. All results are proposals for a person to confirm.
import type { BodyInput, Goal, NutritionRules, NutritionTarget, SafetyAnswers, Sex, TargetBasis, TargetNumbers } from './types'

export const bmi = (weightKg: number, heightCm: number): number => weightKg / (heightCm / 100) ** 2

/** Mifflin-St Jeor resting energy in kcal; not rounded. */
export function bmr(b: BodyInput, r: NutritionRules): number {
  return 10 * b.weightKg + 6.25 * b.heightCm - 5 * b.ageYears + (b.sex === 'male' ? r.bmrMaleConst : r.bmrFemaleConst)
}

/** Daily energy expenditure: resting energy times the activity factor; not rounded. */
export const tdee = (b: BodyInput, r: NutritionRules): number => bmr(b, r) * r.pal[b.activityLevel]

export const ceilTo = (x: number, step: number): number => Math.ceil(x / step - 1e-9) * step
const floorTo = (x: number, step: number): number => Math.floor(x / step + 1e-9) * step
const roundTo = (x: number, step: number): number => Math.round(x / step) * step

/** Lowest energy the app ever proposes (design doc 13, section 6.3): the floor of the sex and the largest allowed deficit (not rounded). */
export const energyFloor = (b: BodyInput, r: NutritionRules): number => Math.max(r.safety.minKcal[b.sex], tdee(b, r) * (1 - r.safety.maxDeficitPct / 100))

/**
 * A stored target under the safety floor at the current profile and weight (after a change of the profile or a rise of the weight):
 * the screens warn and offer a new calculation; the target never changes by itself.
 */
export const belowFloor = (target: { kcal: number }, b: BodyInput, r: NutritionRules): boolean => target.kcal < energyFloor(b, r)

/** Protein, fat and carbs for an energy target; fat is a share of energy but at least a minimum per kg, carbs are the rest. */
export function macros(kcal: number, proteinGPerKg: number, weightKg: number, r: NutritionRules): TargetNumbers {
  const proteinG = Math.round(proteinGPerKg * weightKg)
  const fatG = Math.round(Math.max((kcal * r.fatPctEnergy) / 100 / r.kcalPerG.fat, r.fatMinGPerKg * weightKg))
  const carbsG = Math.max(0, Math.round((kcal - proteinG * r.kcalPerG.protein - fatG * r.kcalPerG.fat) / r.kcalPerG.carbs))
  return { kcal, proteinG, fatG, carbsG, fiberG: r.fiberG }
}

/** Allowed energy for a goal in multiples of the rounding step; null when the safety floor leaves no room. */
export function kcalRange(b: BodyInput, goal: Goal, r: NutritionRules): { min: number; max: number } | null {
  const t = tdee(b, r)
  const [lo, hi] = r.goals[goal].energyRange
  const min = ceilTo(Math.max(t * lo, energyFloor(b, r)), r.roundKcal)
  const max = floorTo(t * hi, r.roundKcal)
  return min > max ? null : { min, max }
}

export type TargetResult =
  | { ok: true; numbers: TargetNumbers; proteinGPerKg: number; basis: TargetBasis; range: { min: number; max: number }; deficitWarning: boolean }
  | { ok: false; reason: 'below_floor' }

/** The target for a goal. A manual override of energy is rounded and clamped to the range, protein to the range of the goal. */
export function computeTarget(b: BodyInput, goal: Goal, r: NutritionRules, override?: { kcal?: number; proteinGPerKg?: number }): TargetResult {
  const g = r.goals[goal]
  const t = tdee(b, r)
  const range = kcalRange(b, goal, r)
  if (!range) return { ok: false, reason: 'below_floor' }
  const start = roundTo(t * g.energyFactor, r.roundKcal)
  if (goal === 'lose' && override?.kcal == null && start < energyFloor(b, r)) return { ok: false, reason: 'below_floor' }
  const wanted = override?.kcal != null ? roundTo(override.kcal, r.roundKcal) : start
  const kcal = Math.min(range.max, Math.max(range.min, wanted))
  const [pLo, pHi] = g.proteinGPerKg.range
  const proteinGPerKg = override?.proteinGPerKg != null ? Math.min(pHi, Math.max(pLo, override.proteinGPerKg)) : g.proteinGPerKg.default
  const basis: TargetBasis = {
    bmr: Math.round(bmr(b, r)), tdee: Math.round(t), factor: override?.kcal != null ? Math.round((kcal / t) * 100) / 100 : g.energyFactor,
    activityLevel: b.activityLevel, weightKg: b.weightKg,
  }
  return { ok: true, numbers: macros(kcal, proteinGPerKg, b.weightKg, r), proteinGPerKg, basis, range, deficitWarning: kcal < t * (1 - r.safety.warnDeficitPct / 100) }
}

export interface Gates { module: 'ok' | 'profile_incomplete' | 'under18' | 'pregnancy'; loseAllowed: boolean; loseBlockedBy: 'bmi' | 'ed' | null }

/** Safety gates from the profile, the weight and the answers; evaluated on every display, not only at setup. */
export function gates(p: { sex: Sex | null; ageYears: number; heightCm: number }, weightKg: number | null, answers: SafetyAnswers | null, r: NutritionRules): Gates {
  const incomplete = p.sex == null || p.ageYears < 1 || p.heightCm < 1 || weightKg == null
  const module: Gates['module'] = incomplete ? 'profile_incomplete' : p.ageYears < r.safety.minAgeYears ? 'under18' : p.sex === 'female' && answers?.pregnancy ? 'pregnancy' : 'ok'
  const loseBlockedBy: Gates['loseBlockedBy'] = answers?.edHistory ? 'ed' : !incomplete && bmi(weightKg, p.heightCm) < r.safety.minBmi ? 'bmi' : null
  return { module, loseAllowed: loseBlockedBy === null, loseBlockedBy }
}

/**
 * The target whose numbers may be shown: null when the module is not open to the person (incomplete profile, under 18, pregnancy)
 * and when the target is weight loss while weight loss is not allowed. Every surface that shows target numbers uses this.
 */
export function visibleTarget(target: NutritionTarget | null, g: Gates): NutritionTarget | null {
  if (!target || g.module !== 'ok') return null
  return target.goal === 'lose' && !g.loseAllowed ? null : target
}

/** Order of targets: by validFrom, two of the same day (possible after a merge import) by updatedAt. */
export const byValidity = (a: NutritionTarget, b: NutritionTarget): number => a.validFrom.localeCompare(b.validFrom) || a.updatedAt.localeCompare(b.updatedAt)

/** The target valid on a day from a list: the latest validFrom on or before it, the newest updatedAt on a tie; null before the first one. */
export function latestTarget(targets: NutritionTarget[], date: string): NutritionTarget | null {
  return targets.filter((t) => t.validFrom <= date).sort(byValidity).at(-1) ?? null
}

/** The target whose numbers may be shown for a day: the one valid on that day, through the same gates as `visibleTarget`. */
export const visibleTargetOn = (targets: NutritionTarget[], date: string, g: Gates): NutritionTarget | null => visibleTarget(latestTarget(targets, date), g)

/** Planned change of weight in kg per week for a goal (negative for weight loss). */
export const paceKgPerWeek = (goal: Goal, weightKg: number, r: NutritionRules): number => (r.goals[goal].ratePctPerWeek / 100) * weightKg

/** Start day of the latest run of targets with the same energy (a protein edit alone is not an energy change); null without targets. */
export function lastEnergyChange(targets: NutritionTarget[]): string | null {
  const sorted = [...targets].sort((a, b) => a.validFrom.localeCompare(b.validFrom))
  if (!sorted.length) return null
  let i = sorted.length - 1
  while (i > 0 && sorted[i - 1].kcal === sorted[i].kcal) i--
  return sorted[i].validFrom
}

/**
 * Start of the current energy and goal: the later of the last energy change and the start of the latest run of the same goal, so
 * a goal change with the same energy also restarts the wait of the weekly check-in (design doc 6.8: "after setting or changing the
 * goal"); a protein edit alone changes neither. Null without targets.
 */
export function energyOrGoalChangedAt(targets: NutritionTarget[]): string | null {
  const energy = lastEnergyChange(targets)
  if (!energy) return null
  const sorted = [...targets].sort((a, b) => a.validFrom.localeCompare(b.validFrom))
  let i = sorted.length - 1
  while (i > 0 && sorted[i - 1].goal === sorted[i].goal) i--
  return sorted[i].validFrom > energy ? sorted[i].validFrom : energy
}
