// Set order during a workout (pure functions, tested). A superset alternates exercises in rounds and the rest comes only after the last exercise of a round.
import type { SessionExercise, SetLog } from './types'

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
