// "Navrhni mi tréning": location, time and body part for today in one tap (pure, tested).
// The body part follows the recovery rule the generator already uses (rules.json recovery, R04; docs/04 sections 7 and 8):
// a muscle counts as trained by a workout with at least 2 fractional sets on it, and it is recovered after minHoursSameMuscle.
// Both parts recovered: the whole body (the default rotation is full body, R04). One recovered: that one ("iné svaly", R04).
// Neither: the one trained longer ago, with the larger reserve the generator adds below 48 h.
import type { HistorySession } from './generator'
import type { Location, Rules } from './types'
import { cap, count } from './text'

export type SuggestFocus = 'full' | 'upper' | 'lower'
export interface WorkoutSuggestion { locationId: string; budgetMin: number | null; focus: SuggestFocus; reason: string }
export interface SuggestInput {
  history: HistorySession[]
  locations: Location[]
  /** what the user chose last time in the generator (location id, time; null time = no limit) */
  last: { locId?: string; time?: number | null }
  /** time when nothing was chosen yet (the generator form default) */
  defaultBudgetMin: number | null
  now: Date
  rules: Pick<Rules, 'recovery'>
}

const UPPER = ['chest', 'lats', 'middle back', 'shoulders', 'biceps', 'triceps']
const LOWER = ['quadriceps', 'hamstrings', 'glutes', 'calves', 'abductors', 'adductors']
const HARD_SETS = 2 // a workout trains a muscle with at least 2 fractional sets on it (the generator's recovery rule)

/** Hours since the last workout that trained any of the muscles (Infinity = never). */
function hoursSince(history: HistorySession[], muscles: string[], now: Date): number {
  let h = Infinity
  for (const s of history) if (muscles.some((m) => (s.muscleSets[m] ?? 0) >= HARD_SETS)) h = Math.min(h, (now.getTime() - new Date(s.endedAt).getTime()) / 36e5)
  return Math.max(0, h)
}

/** "si netrénoval 4 dni" (recovered), "si trénoval pred 20 hodinami" (not yet), "si ešte netrénoval"; after the name of the part. */
function since(h: number, recoveredAfter: number): string {
  if (h === Infinity) return 'si ešte netrénoval'
  if (h >= recoveredAfter) return `si netrénoval ${count(Math.floor(h / 24), 'deň', 'dni', 'dní')}`
  const n = Math.max(1, Math.round(h))
  return `si trénoval pred ${n === 1 ? 'hodinou' : `${n} hodinami`}`
}

export function suggestWorkout(inp: SuggestInput): WorkoutSuggestion {
  const ids = inp.locations.map((l) => l.id)
  const lastSession = [...inp.history].sort((a, b) => b.endedAt.localeCompare(a.endedAt))[0]
  const locationId = (inp.last.locId && ids.includes(inp.last.locId) ? inp.last.locId : undefined)
    ?? (lastSession && ids.includes(lastSession.locationId) ? lastSession.locationId : undefined)
    ?? inp.locations.find((l) => l.kind === 'home')?.id ?? ids[0] ?? ''
  const budgetMin = inp.last.time !== undefined ? inp.last.time : inp.defaultBudgetMin

  const hU = hoursSince(inp.history, UPPER, inp.now)
  const hL = hoursSince(inp.history, LOWER, inp.now)
  const min = inp.rules.recovery.minHoursSameMuscle
  const upper = `hornú časť ${since(hU, min)}`, lower = `nohy ${since(hL, min)}`
  let focus: SuggestFocus
  let reason: string
  if (hU === Infinity && hL === Infinity) {
    focus = 'full'
    // workouts with fewer than 2 sets on every muscle (or only corrective blocks) do not count as training a part
    reason = inp.history.length ? 'Hornú časť ani nohy si zatiaľ netrénoval, začni celým telom.' : 'Zatiaľ nemáš odcvičený žiadny tréning, začni celým telom.'
  } else if (hU >= min && hL >= min) {
    focus = 'full'
    reason = `${cap(upper)} a ${lower}. Obe partie sú oddýchnuté, preto celé telo.`
  } else if (hU >= min) {
    focus = 'upper'
    reason = `${cap(upper)}, ${lower}. Dnes preto horná časť.`
  } else if (hL >= min) {
    focus = 'lower'
    reason = `${cap(lower)}, ${upper}. Dnes preto dolná časť.`
  } else {
    // neither part is recovered: the one trained longer ago (a tie, e.g. after a full-body workout: the whole body again)
    focus = Math.abs(hU - hL) < 1 ? 'full' : hU > hL ? 'upper' : 'lower'
    reason = focus === 'full'
      ? `Celé telo ${since(Math.min(hU, hL), min)}. Dnes s väčšou rezervou, bez zlyhania.`
      : `${cap(focus === 'upper' ? upper : lower)}, ${focus === 'upper' ? lower : upper}. Dnes ${focus === 'upper' ? 'horná' : 'dolná'} časť s väčšou rezervou, bez zlyhania.`
  }
  return { locationId, budgetMin, focus, reason }
}
