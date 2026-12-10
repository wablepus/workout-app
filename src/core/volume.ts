// Týždenný a tréningový objem: frakčné počítanie sérií (hlavný sval 1,0, pomocný 0,5), R03.
import type { Exercise, Rules } from './types'

export interface CountedSet { exercise: Exercise; rir: number | null; kind: 'warmup' | 'work'; isHold?: boolean }

/** Tvrdá séria: pracovná séria s RIR <= 3 (alebo bez zapísaného RIR). Izometrické výdrže a mobilita sa nepočítajú. */
export function isHardSet(s: CountedSet, rules: Rules): boolean {
  if (s.kind !== 'work' || s.isHold) return false
  if (s.exercise.repProfile === 'isometric_hold' || s.exercise.repProfile === 'mobility') return false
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

/** Stav týždenného objemu na sval oproti odporúčaniu (R03: cieľ 10-20, minimum 4). */
export function volumeStatus(sets: number, rules: Rules): 'under_min' | 'below_target' | 'in_target' | 'above' {
  const [lo, hi] = rules.volume.weeklyTarget
  if (sets < rules.volume.weeklyMinimum) return 'under_min'
  if (sets < lo) return 'below_target'
  return sets > hi ? 'above' : 'in_target'
}
