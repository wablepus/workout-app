// One live read of everything the nutrition screens share: weigh-ins, targets, the body for the calculation and the safety gates.
import { useLiveQuery } from 'dexie-react-hooks'
import { useApp } from '../../app/context'
import type { WeightEntry } from '../../db/db'
import { listTargets } from '../../db/targetRepo'
import { loadWeighIns } from '../../db/weightRepo'
import { gates as computeGates, latestTarget, visibleTarget, type Gates } from '../../core/nutrition/targets'
import { currentWeight } from '../../core/nutrition/trend'
import type { BodyInput, NutritionTarget } from '../../core/nutrition/types'
import { useToday } from '../../hooks/today'

export interface NutritionState {
  loading: boolean
  weighIns: WeightEntry[]
  weight: ReturnType<typeof currentWeight>
  body: BodyInput | null
  gates: Gates
  /** the target valid today */
  target: NutritionTarget | null
  /** all targets, oldest first */
  targets: NutritionTarget[]
  /** the target whose numbers may be shown (visibleTarget): null when the module is closed or the target is a blocked lose goal */
  visibleTarget: NutritionTarget | null
  /** the valid target is weight loss while weight loss is not allowed (the numbers are not shown) */
  targetBlocked: boolean
  today: string
}

const NO_WEIGH_INS: WeightEntry[] = []
const NO_TARGETS: NutritionTarget[] = []

export function useNutrition(): NutritionState {
  const { profile, settings, rules } = useApp()
  const weighInsQ = useLiveQuery(() => loadWeighIns(), [], undefined)
  const targetsQ = useLiveQuery(() => listTargets(), [], undefined)
  const today = useToday()
  const weighIns = weighInsQ ?? NO_WEIGH_INS
  const targets = targetsQ ?? NO_TARGETS
  const r = rules.nutrition
  const weight = currentWeight(weighIns, today, r.trend)
  const p = { sex: profile?.sex ?? null, ageYears: profile?.ageYears ?? 0, heightCm: profile?.heightCm ?? 0 }
  const gates = computeGates(p, weight?.kg ?? null, settings.nutritionSafety, r)
  const body: BodyInput | null = profile && p.sex && p.ageYears > 0 && p.heightCm > 0 && weight
    ? { sex: p.sex, ageYears: p.ageYears, heightCm: p.heightCm, activityLevel: profile.activityLevel, weightKg: weight.kg }
    : null
  const target = latestTarget(targets, today)
  const visible = visibleTarget(target, gates)
  return {
    loading: weighInsQ === undefined || targetsQ === undefined,
    weighIns, weight, body, gates, target, targets, today,
    visibleTarget: visible,
    // derived from visibleTarget, so the two cannot drift: an open module with a target whose numbers may not be shown
    targetBlocked: !!target && gates.module === 'ok' && !visible,
  }
}
