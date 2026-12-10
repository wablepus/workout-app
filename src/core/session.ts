// Set order during a workout (pure functions, tested). A superset alternates exercises in rounds and the rest comes only after the last exercise of a round.
import type { Rx, SessionExercise, SetLog } from './types'

export interface Target { item: SessionExercise; setNo: number; restSec: number }

const workDone = (sets: SetLog[], id: string) => sets.filter((s) => s.sessionExerciseId === id && s.kind === 'work').length
const inactive = (it: SessionExercise) => it.status === 'skipped' || it.status === 'swapped'

/** Blocks: consecutive items with the same superset form one block. */
export function blocksOf(items: SessionExercise[]): SessionExercise[][] {
  const blocks: SessionExercise[][] = []
  for (const it of [...items].sort((a, b) => a.order - b.order)) {
    if (inactive(it)) continue
    const prev = blocks[blocks.length - 1]
    if (it.supersetGroup && prev && prev[0].supersetGroup === it.supersetGroup) prev.push(it)
    else blocks.push([it])
  }
  return blocks
}

function nextInBlockList(b: SessionExercise[], sets: SetLog[]): Target | null {
  const max = Math.max(...b.map((i) => i.prescription.sets))
  for (let r = 0; r < max; r++) for (let k = 0; k < b.length; k++) {
    const it = b[k]
    if (r < it.prescription.sets && workDone(sets, it.id) <= r) {
      const lastInRound = !b.slice(k + 1).some((o) => r < o.prescription.sets)
      return { item: it, setNo: r + 1, restSec: lastInRound ? it.prescription.restSec : 0 }
    }
  }
  return null
}

export function nextTarget(items: SessionExercise[], sets: SetLog[]): Target | null {
  for (const b of blocksOf(items)) { const t = nextInBlockList(b, sets); if (t) return t }
  return null
}

/** Next set in the block of a manually selected exercise (so the app does not jump back to the start of the plan after logging). */
export function nextInBlock(selectedId: string, items: SessionExercise[], sets: SetLog[]): Target | null {
  const block = blocksOf(items).find((b) => b.some((i) => i.id === selectedId))
  return block ? nextInBlockList(block, sets) : null
}

/** Rest after logging a set: 0 inside a superset before the last exercise of the round. */
export function restAfter(itemId: string, items: SessionExercise[], setsBefore: SetLog[]): number {
  const block = blocksOf(items).find((b) => b.some((i) => i.id === itemId))
  const it = items.find((i) => i.id === itemId)
  if (!block || !it) return it?.prescription.restSec ?? 0
  const round = workDone(setsBefore, itemId) // round in which the set is being logged (from 0)
  const k = block.findIndex((i) => i.id === itemId)
  const lastInRound = !block.slice(k + 1).some((o) => round < o.prescription.sets)
  return lastInRound ? it.prescription.restSec : 0
}

export interface ExerciseProgress { item: SessionExercise; done: number; total: number }

/** Progress by exercise for the workout header: active exercises in plan order, plus set totals (logged sets of skipped or swapped exercises count too). */
export function progressOf(items: SessionExercise[], sets: SetLog[]): { list: ExerciseProgress[]; doneSets: number; totalSets: number } {
  const list = blocksOf(items).flat().map((item) => ({ item, done: workDone(sets, item.id), total: item.prescription.sets }))
  const inactiveSets = items.filter(inactive).reduce((n, it) => n + workDone(sets, it.id), 0)
  const doneSets = sets.filter((s) => s.kind === 'work').length
  return { list, doneSets, totalSets: list.reduce((n, p) => n + Math.max(p.total, p.done), 0) + inactiveSets }
}

export interface PrefillInput {
  rx: Rx
  /** last work set of this exercise in the current workout */
  lastInSession: Pick<SetLog, 'loadKg' | 'reps' | 'holdSec'> | null
  /** suggested load for this location (progression) */
  suggestedLoad?: number | null
  /** load and reps of the previous workout with this exercise */
  lastLoadKg?: number | null
  lastReps?: number[]
  /** how many work sets are already logged (index of the set being prefilled) */
  setIndex: number
  /** loads available at the location (null = bodyweight); empty when the exercise has no load */
  options: (number | null)[]
  includeBodyweight: boolean
}

/**
 * Values the set inputs start with: the last set of this workout, else the suggestion for this location, else the previous workout, else the prescription.
 * Reps from the previous workout are reused only with the same load (after a load jump the bottom of the range is the honest start). RIR is never prefilled.
 */
export function prefillFor(p: PrefillInput): { load: number | null; reps: number; hold: number } {
  const last = p.lastInSession
  const want = last ? last.loadKg : p.rx.loadKg ?? p.suggestedLoad ?? p.lastLoadKg ?? null
  const nums = p.options.filter((o): o is number => o != null)
  let load: number | null = null
  if (p.options.length) {
    if (want == null) load = p.includeBodyweight || !nums.length ? null : nums[0]
    else if (p.options.includes(want)) load = want
    else load = nums.length ? nums.reduce((b, w) => (Math.abs(w - want) < Math.abs(b - want) ? w : b), nums[0]) : null
  }
  const sameLoad = (p.lastLoadKg ?? null) === load
  const reps = last?.reps ?? (sameLoad ? p.lastReps?.[p.setIndex] : undefined) ?? p.rx.reps?.[0] ?? 10
  const hold = last?.holdSec ?? (p.rx.hold ? Math.round((p.rx.hold[0] + p.rx.hold[1]) / 2) : 30)
  return { load, reps, hold }
}
