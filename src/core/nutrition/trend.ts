// Weight trend: 7-day average, trend line for the chart and the weekly rate (design doc 13, section 6.4).
// Pure and tested. A single weigh-in is never judged: sparse data gives null instead of a number.
import { tr } from '../i18n'
import { addDays } from '../text'
import type { Goal, TrendRules } from './types'

/** `updatedAt`: decides between two rows of one day (possible after a merge import); the newest wins. */
export interface WeighIn { date: string; kg: number; updatedAt?: string }
export interface Avg7 { kg: number; n: number; lowPrecision: boolean; from: string; to: string }

/** A new weigh-in that differs from the last one by more than this share of it is asked about once before it is saved. */
const WEIGHT_JUMP_SHARE = 0.1
/**
 * A typo guard for a new weigh-in, not a health rule: "28,5" typed for "82,5" passes the accepted range of a body weight
 * (WEIGHT_INPUT_KG) and would move the trend and the target. The share is an interface decision, chosen so that an ordinary
 * change between two weigh-ins does not trigger the question. The first weigh-in has nothing to be compared with.
 */
export const weightJump = (kg: number, lastKg: number | null | undefined): boolean => lastKg != null && Math.abs(kg - lastKg) > lastKg * WEIGHT_JUMP_SHARE

/** One weigh-in per day: of two rows of the same day the newest `updatedAt` wins (a later row wins a tie). */
function byDay(entries: WeighIn[]): WeighIn[] {
  const days = new Map<string, WeighIn>()
  for (const e of entries) {
    const cur = days.get(e.date)
    if (!cur || (e.updatedAt ?? '') >= (cur.updatedAt ?? '')) days.set(e.date, e)
  }
  return [...days.values()]
}

/**
 * Average of the weigh-ins in the window of `averageDays` days ending on `endDate`, one per day; null with fewer days than the
 * minimum for a rough average.
 */
export function avg7(entries: WeighIn[], endDate: string, t: TrendRules): Avg7 | null {
  const from = addDays(endDate, -(t.averageDays - 1))
  const inside = byDay(entries.filter((e) => e.date >= from && e.date <= endDate))
  if (inside.length < t.minWeighInsLowPrecision) return null
  const kg = inside.reduce((s, e) => s + e.kg, 0) / inside.length
  return { kg, n: inside.length, lowPrecision: inside.length < t.minWeighIns, from, to: endDate }
}

/** Exponential moving average for the line in the chart (display only), sorted by date. */
export function trendLine(entries: WeighIn[], alpha: number): { date: string; kg: number; trend: number }[] {
  const out: { date: string; kg: number; trend: number }[] = []
  for (const e of [...entries].sort((a, b) => a.date.localeCompare(b.date))) {
    const prev = out.length ? out[out.length - 1].trend : e.kg
    out.push({ date: e.date, kg: e.kg, trend: out.length ? prev + alpha * (e.kg - prev) : e.kg })
  }
  return out
}

export interface Rate { kgPerWeek: number; pctPerWeek: number; spanDays: number; lowPrecision: boolean; from: Avg7; to: Avg7 }

/**
 * Change of the 7-day average per week: today's average against the average k days earlier, k from the minimum span up to the
 * look-back limit (the first reference that exists wins). `excludeBefore` skips references whose window starts before that day
 * (the weeks right after an energy change).
 */
export function weeklyRate(entries: WeighIn[], today: string, t: TrendRules, excludeBefore?: string): Rate | null {
  const to = avg7(entries, today, t)
  if (!to) return null
  for (let k = t.rateMinSpanDays; k <= t.rateMaxLookbackDays; k++) {
    const from = avg7(entries, addDays(today, -k), t)
    if (!from || (excludeBefore && from.from < excludeBefore)) continue
    const kgPerWeek = ((to.kg - from.kg) / k) * 7
    return { kgPerWeek, pctPerWeek: (kgPerWeek / from.kg) * 100, spanDays: k, lowPrecision: to.lowPrecision || from.lowPrecision, from, to }
  }
  return null
}

export type RateStatus = 'below' | 'in' | 'above'
/** Where the rate lies against the band of the goal; both ends of the band belong to it. */
export const rateStatus = (pctPerWeek: number, band: [number, number]): RateStatus => (pctPerWeek < band[0] ? 'below' : pctPerWeek > band[1] ? 'above' : 'in')

const rateSentences = (): Record<Goal, Record<RateStatus, string>> => tr({
  gain: { below: 'Priberáš pomalšie, než je cieľ.', in: 'Tempo sedí s cieľom.', above: 'Priberáš rýchlejšie, než je cieľ.' },
  maintain: { below: 'Hmotnosť klesá.', in: 'Hmotnosť sa drží.', above: 'Hmotnosť rastie.' },
  lose: { below: 'Chudneš rýchlejšie, než je cieľ.', in: 'Tempo sedí s cieľom.', above: 'Chudneš pomalšie, než je cieľ.' },
}, {
  gain: { below: 'You are gaining more slowly than the target.', in: 'The pace matches the target.', above: 'You are gaining faster than the target.' },
  maintain: { below: 'Your weight is falling.', in: 'Your weight is holding steady.', above: 'Your weight is rising.' },
  lose: { below: 'You are losing faster than the target.', in: 'The pace matches the target.', above: 'You are losing more slowly than the target.' },
})
/**
 * How the rate compares to the band of the goal, in plain words. A weight that moves against the goal is said as it is
 * ("Priberáš pomalšie" would be wrong for a falling weight). Shared by the weight trend card and the weekly check-in.
 */
export function rateSentence(goal: Goal, status: RateStatus, pctPerWeek: number): string {
  if (goal === 'gain' && pctPerWeek < 0) return tr('Hmotnosť klesá, hoci cieľ je naberanie.', 'Your weight is falling although the goal is muscle gain.')
  if (goal === 'lose' && pctPerWeek > 0) return tr('Hmotnosť rastie, hoci cieľ je chudnutie.', 'Your weight is rising although the goal is fat loss.')
  return rateSentences()[goal][status]
}

/** The weight to calculate with: the 7-day average ending today, else the last weigh-in, else null. */
export function currentWeight(entries: WeighIn[], today: string, t: TrendRules): { kg: number; source: 'avg7' | 'last'; date: string } | null {
  const a = avg7(entries, today, t)
  if (a) return { kg: a.kg, source: 'avg7', date: today }
  const last = entries.reduce<WeighIn | null>((m, e) => (!m || e.date > m.date ? e : m), null)
  return last ? { kg: last.kg, source: 'last', date: last.date } : null
}
