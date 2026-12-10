// Poradie sérií počas tréningu (čisté funkcie, testované). Superséria strieda cviky po kolách a prestávka je až po poslednom cviku kola.
import type { SessionExercise, SetLog } from './types'

export interface Target { item: SessionExercise; setNo: number; restSec: number }

const workDone = (sets: SetLog[], id: string) => sets.filter((s) => s.sessionExerciseId === id && s.kind === 'work').length
const inactive = (it: SessionExercise) => it.status === 'skipped' || it.status === 'swapped'

/** Bloky: po sebe idúce položky s rovnakou superséria tvoria jeden blok. */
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

/** Ďalšia séria v bloku ručne vybraného cviku (aby po zápise aplikácia nepreskočila na začiatok plánu). */
export function nextInBlock(selectedId: string, items: SessionExercise[], sets: SetLog[]): Target | null {
  const block = blocksOf(items).find((b) => b.some((i) => i.id === selectedId))
  return block ? nextInBlockList(block, sets) : null
}

/** Prestávka po zápise série cviku: 0 v superséria pred posledným cvikom kola. */
export function restAfter(itemId: string, items: SessionExercise[], setsBefore: SetLog[]): number {
  const block = blocksOf(items).find((b) => b.some((i) => i.id === itemId))
  const it = items.find((i) => i.id === itemId)
  if (!block || !it) return it?.prescription.restSec ?? 0
  const round = workDone(setsBefore, itemId) // kolo, v ktorom sa séria práve zapisuje (od 0)
  const k = block.findIndex((i) => i.id === itemId)
  const lastInRound = !block.slice(k + 1).some((o) => round < o.prescription.sets)
  return lastInRound ? it.prescription.restSec : 0
}
