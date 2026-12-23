// "Navrhni mi tréning": location, time and body part for today in one tap (pure, tested).
// The body part follows the recovery rule the generator already uses (rules.json recovery, R04; docs/04 sections 7 and 8):
// a muscle counts as trained by a workout with at least 2 fractional sets on it, and it is recovered after minHoursSameMuscle.
// Both parts recovered: the whole body (the default rotation is full body, R04). One recovered: that one ("iné svaly", R04).
// Neither: the one trained longer ago, with the larger reserve the generator adds below 48 h.
import type { HistorySession } from './generator'
import type { Location, Rules } from './types'
import { tr } from './i18n'
import { cap, count, countEn } from './text'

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

/**
 * "je bez tréningu 4 dni" (recovered), "mala tréning pred 20 hodinami" (not yet), "mala tréning pred chvíľou" (less than an hour
 * ago), "ešte nemala tréning"; after the name of the part, which is the subject of the sentence, so the wording does not depend
 * on who is reading it. `form`: the grammatical form of the part ('f' horná časť, 'pl' nohy, 'n' celé telo).
 */
function since(h: number, recoveredAfter: number, form: 'f' | 'pl' | 'n'): string {
  return tr(sinceSk(h, recoveredAfter, form), sinceEn(h, recoveredAfter, form === 'pl'))
}
function sinceSk(h: number, recoveredAfter: number, form: 'f' | 'pl' | 'n'): string {
  const had = { f: 'mala', pl: 'mali', n: 'malo' }[form]
  if (h === Infinity) return `ešte ne${had} tréning` // i18n-ok
  if (h >= recoveredAfter) return `${form === 'pl' ? 'sú' : 'je'} bez tréningu ${count(Math.floor(h / 24), 'deň', 'dni', 'dní')}` // i18n-ok
  if (h < 1) return `${had} tréning pred chvíľou` /* minutes after a workout "pred hodinou" would be wrong */ // i18n-ok
  const n = Math.round(h)
  return `${had} tréning pred ${n === 1 ? 'hodinou' : `${n} hodinami`}` // i18n-ok
}
/** "has gone 4 days without a workout", "was trained 20 hours ago", "was trained a moment ago", "has not been trained yet". */
function sinceEn(h: number, recoveredAfter: number, many: boolean): string {
  const has = many ? 'have' : 'has', was = many ? 'were' : 'was'
  if (h === Infinity) return `${has} not been trained yet`
  if (h >= recoveredAfter) return `${has} gone ${countEn(Math.floor(h / 24), 'day', 'days')} without a workout`
  if (h < 1) return `${was} trained a moment ago`
  const n = Math.round(h)
  return `${was} trained ${n === 1 ? 'an hour' : `${n} hours`} ago`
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
  const upper = `${tr('horná časť', 'the upper body')} ${since(hU, min, 'f')}`, lower = `${tr('nohy', 'the legs')} ${since(hL, min, 'pl')}`
  let focus: SuggestFocus
  let reason: string
  if (hU === Infinity && hL === Infinity) {
    focus = 'full'
    // workouts with fewer than 2 sets on every muscle (or only corrective blocks) do not count as training a part
    reason = inp.history.length
      ? tr('Horná časť ani nohy zatiaľ nemali tréning, začni celým telom.', 'Neither the upper body nor the legs have been trained yet, start with the full body.')
      : tr('Zatiaľ nemáš odcvičený žiadny tréning, začni celým telom.', 'There are no workouts yet, start with the full body.')
  } else if (hU >= min && hL >= min) {
    focus = 'full'
    reason = tr(`${cap(upper)} a ${lower}. Obe partie sú oddýchnuté, preto celé telo.`, `${cap(upper)} and ${lower}. Both are rested, so today is full body.`)
  } else if (hU >= min) {
    focus = 'upper'
    reason = tr(`${cap(upper)}, ${lower}. Dnes preto horná časť.`, `${cap(upper)}, ${lower}. So today is upper body.`)
  } else if (hL >= min) {
    focus = 'lower'
    reason = tr(`${cap(lower)}, ${upper}. Dnes preto dolná časť.`, `${cap(lower)}, ${upper}. So today is lower body.`)
  } else {
    // neither part is recovered: the one trained longer ago (a tie, e.g. after a full-body workout: the whole body again)
    focus = Math.abs(hU - hL) < 1 ? 'full' : hU > hL ? 'upper' : 'lower'
    reason = focus === 'full'
      ? tr(`Celé telo ${since(Math.min(hU, hL), min, 'n')}. Dnes s väčšou rezervou, bez zlyhania.`, `The full body ${since(Math.min(hU, hL), min, 'n')}. Today with a larger reserve, not to failure.`)
      : tr(
        `${cap(focus === 'upper' ? upper : lower)}, ${focus === 'upper' ? lower : upper}. Dnes ${focus === 'upper' ? 'horná' : 'dolná'} časť s väčšou rezervou, bez zlyhania.`,
        `${cap(focus === 'upper' ? upper : lower)}, ${focus === 'upper' ? lower : upper}. Today is ${focus === 'upper' ? 'upper' : 'lower'} body with a larger reserve, not to failure.`,
      )
  }
  return { locationId, budgetMin, focus, reason }
}
