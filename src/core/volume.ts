// Weekly and per-workout volume: fractional set counting (primary muscle 1.0, secondary 0.5), R03.
import type { Exercise, Rules } from './types'

export interface CountedSet { exercise: Exercise; rir: number | null; kind: 'warmup' | 'work'; isHold?: boolean }

/** Hard set: a work set with RIR <= 3 (or with no RIR logged). Isometric holds and mobility do not count. */
export function isHardSet(s: CountedSet, rules: Rules): boolean {
  if (s.kind !== 'work' || s.isHold) return false
  if (['isometric_hold', 'mobility', 'motor_control'].includes(s.exercise.repProfile)) return false
  return s.rir == null || s.rir <= rules.volume.hardSetMaxRir
}

export function fractionalSets(sets: CountedSet[], rules: Rules): Record<string, number> {
  const out: Record<string, number> = {}
  for (const s of sets) {
    if (!isHardSet(s, rules)) continue
    for (const m of s.exercise.primaryMuscles) out[m] = (out[m] ?? 0) + rules.volume.directSet
    for (const m of s.exercise.secondaryMuscles) out[m] = (out[m] ?? 0) + rules.volume.indirectSet
  }
  return out
}

/** Weekly volume status per muscle against the recommendation (R03: target 10-20, minimum 4). */
export function volumeStatus(sets: number, rules: Rules): 'under_min' | 'below_target' | 'in_target' | 'above' {
  const [lo, hi] = rules.volume.weeklyTarget
  if (sets < rules.volume.weeklyMinimum) return 'under_min'
  if (sets < lo) return 'below_target'
  return sets > hi ? 'above' : 'in_target'
}
