// Double progression after a workout (docs/04, section 9; R06). Suggests only weights the location actually has.
import type { Exercise, ExerciseState, Location, Rules, Suggestion } from './types'
import { tr } from './i18n'
import { loadOptions, locationTokens, nextAvailable, prevAvailable } from './weights'

export interface WorkSet { loadKg: number | null; reps: number | null; holdSec: number | null; rir: number | null }
export const epley = (w: number, reps: number): number => w * (1 + reps / 30)
export const e1rmValid = (load: number | null, reps: number | null, rir: number | null): boolean => load != null && load > 0 && reps != null && reps >= 1 && reps <= 10 && (rir == null || rir <= 1)

/**
 * Estimated reps at the next weight (inverse Epley). Unlike e1RM for charts, actual reps are used here
 * up to 30: above 10 reps this is an extrapolation, so it is only a practical estimate for the jump decision (docs/04 section 9).
 */
export const repsAtLoad = (load: number, reps: number, nextLoad: number): number => Math.floor(30 * (epley(load, Math.min(30, reps)) / nextLoad - 1))

const METHODS = ['longer_rom', 'drop_set', 'eccentric_emphasis', 'rest_pause', 'loaded_backpack'] as const
const METHOD_NOTE: Record<(typeof METHODS)[number], string> = tr({
  longer_rom: 'Skús väčší rozsah pohybu alebo dlhšiu dĺžku svalu (napr. deficit na podperách).',
  drop_set: 'Skús drop set: po zlyhaní hneď ľahší variant.',
  eccentric_emphasis: 'Skús pomalé spúšťanie (3 až 4 s).',
  rest_pause: 'Skús rest-pause: krátka pauza a ďalšie opakovania.',
  loaded_backpack: 'Pridaj záťaž v batohu.',
}, {
  longer_rom: 'Try a larger range of motion or a longer muscle length (for example a deficit on handles).',
  drop_set: 'Try a drop set: after failure go straight to an easier variant.',
  eccentric_emphasis: 'Try slow lowering (3 to 4 s).',
  rest_pause: 'Try rest-pause: a short break and then more reps.',
  loaded_backpack: 'Add load in a backpack.',
})

export interface UpdateArgs {
  exercise: Exercise
  state: ExerciseState | undefined
  workSets: WorkSet[]
  location: Location
  rules: Rules
  /**
   * Target from the prescription. sets = number of sets before the time cut (baseSets), used for the stored suggestion;
   * todaySets = sets prescribed today (after a time cut or a long-workout extra set). Completion and the top/low checks
   * use the first min(todaySets, sets) work sets, so a time-cut exercise can still progress and an extra set does not raise the bar.
   */
  target: { repMin: number; repMax: number; rirHigh: number; sets: number; todaySets?: number }
  nowIso: string
  /** is the exercise (harder variant) available and allowed at this location? */
  isAvailable: (exerciseId: string) => boolean
}

export function baseRange(ex: Exercise, rules: Rules): [number, number] {
  const r = rules.repProfiles[ex.repProfile].hypertrophyReps
  return r ? [r[0], r[1]] : [8, 15]
}

export function updateState(a: UpdateArgs): { state: ExerciseState; prs: ('load' | 'e1rm' | 'reps')[] } {
  const { exercise: ex, rules, target } = a
  const prev = a.state
  const rep = a.workSets.filter((s) => s.reps != null) as (WorkSet & { reps: number })[]
  const [baseMin, baseMax] = baseRange(ex, rules)
  const empty: ExerciseState = { exerciseId: ex.id, lastLoadKg: null, lastReps: [], repMin: baseMin, repMax: baseMax, sets: target.sets, lowStreak: 0, stallCount: 0, bestE1rm: null, bestLoadKg: null, bestReps: null, lastPerformedAt: a.nowIso, nextSuggestion: null }
  const st: ExerciseState = { ...(prev ?? empty), lastPerformedAt: a.nowIso }
  if (!rep.length) return { state: st, prs: [] } // isometrics and mobility: no rep progression

  const loads = rep.map((s) => s.loadKg).filter((x): x is number => x != null)
  const load = loads.length ? Math.max(...loads) : null
  const topSets = load == null ? rep : rep.filter((s) => s.loadKg === load)
  st.lastLoadKg = load
  st.lastReps = rep.map((s) => s.reps)

  // records
  const prs: ('load' | 'e1rm' | 'reps')[] = []
  if (load != null && st.bestLoadKg != null && load > st.bestLoadKg) prs.push('load')
  const e1 = topSets.filter((s) => e1rmValid(s.loadKg, s.reps, s.rir)).map((s) => epley(s.loadKg as number, s.reps))
  const bestE = e1.length ? Math.max(...e1) : null
  if (bestE != null && st.bestE1rm != null && bestE > st.bestE1rm + 0.01) prs.push('e1rm')
  const maxReps = Math.max(...topSets.map((s) => s.reps))
  if (load == null && st.bestReps != null && maxReps > st.bestReps) prs.push('reps')
  const improved = !prev || (load != null ? ((st.bestLoadKg ?? 0) < load || (bestE != null && bestE > (st.bestE1rm ?? 0))) : maxReps > (st.bestReps ?? 0))
  if (load != null && (st.bestLoadKg == null || load > st.bestLoadKg)) st.bestLoadKg = load
  if (bestE != null && (st.bestE1rm == null || bestE > st.bestE1rm)) st.bestE1rm = bestE
  if (load == null && (st.bestReps == null || maxReps > st.bestReps)) st.bestReps = maxReps
  st.stallCount = improved ? 0 : st.stallCount + 1

  // advance only for a completed exercise: all sets prescribed today (at most baseSets) at the top of the range at the target RIR;
  // sets beyond that (an extra set from a long workout or added by the user) count neither for the top nor as low
  const need = Math.max(1, Math.min(target.todaySets ?? target.sets, target.sets))
  const counted = rep.slice(0, need)
  const complete = rep.length >= need
  const allTop = complete && counted.every((s) => s.reps >= target.repMax && (s.rir == null || s.rir <= target.rirHigh))
  const anyLow = counted.some((s) => s.reps < target.repMin)
  st.lowStreak = anyLow ? st.lowStreak + 1 : 0
  const weights = loadOptions(ex, a.location).weights

  const keep: Suggestion = { loadKg: load, repMin: target.repMin, repMax: target.repMax, sets: target.sets }
  if (load != null && weights && st.lowStreak >= rules.progression.dropAfterLowSessions) {
    const p = prevAvailable(weights, load)
    st.nextSuggestion = { loadKg: p ?? load, repMin: baseMin, repMax: baseMax, sets: Math.min(target.sets, 3), note: p != null ? tr('Dva slabšie tréningy po sebe: o stupeň nižšia váha.', 'Two weaker workouts in a row: one step less weight.') : undefined }
    st.lowStreak = 0
  } else if (!allTop) {
    st.nextSuggestion = keep
  } else {
    // the jump estimate also uses only the counted sets (a weaker extra set does not block the jump)
    const countedTop = load == null ? counted : counted.filter((s) => s.loadKg === load)
    st.nextSuggestion = onTop(a, load, weights, [baseMin, baseMax], countedTop.length ? countedTop : topSets, st)
  }
  st.repMin = st.nextSuggestion.repMin
  st.repMax = st.nextSuggestion.repMax
  st.sets = st.nextSuggestion.sets ?? st.sets
  st.byLocation = { ...prev?.byLocation, [a.location.id]: st.nextSuggestion }
  return { state: st, prs }
}

function onTop(a: UpdateArgs, load: number | null, weights: number[] | null, base: [number, number], topSets: (WorkSet & { reps: number })[], st: ExerciseState): Suggestion {
  const { exercise: ex, rules, target } = a
  const ceiling = rules.lightLoad.repCeiling
  const keep: Suggestion = { loadKg: load, repMin: target.repMin, repMax: target.repMax, sets: target.sets }
  const stuck = (): Suggestion => {
    // load ceiling: harder variant (only if available and allowed), then reps up to the cap, then a method; never a weight that does not exist
    const harder = ex.progression.harder
    if (harder && a.isAvailable(harder)) return { ...keep, variantId: harder, note: tr('Dosiahol si strop tohto cviku. Skús ťažší variant.', 'You have reached the ceiling of this exercise. Try a harder variant.') }
    if (target.repMax < ceiling) return { ...keep, repMax: Math.min(ceiling, target.repMax + 2) }
    const hasBackpack = locationTokens(a.location).has('backpack')
    const usable = METHODS.filter((m) => m !== 'loaded_backpack' || hasBackpack)
    return { ...keep, note: METHOD_NOTE[usable[Math.min(usable.length - 1, st.stallCount)]] }
  }
  if (load == null || !weights) return stuck()
  const next = nextAvailable(weights, load)
  if (next == null) return stuck()
  const jump = (next - load) / load
  if (jump <= rules.progression.stepPctMax / 100) return { loadKg: next, repMin: base[0], repMax: base[1], sets: Math.min(target.sets, 3) }
  // big jump (e.g. 8 -> 10.5 kg): jump when the estimate at the new weight reaches the bottom of the range; otherwise more reps, then a set
  const atNext = repsAtLoad(load, Math.min(...topSets.map((s) => s.reps)), next)
  if (atNext >= base[0]) return { loadKg: next, repMin: base[0], repMax: base[1], sets: Math.min(target.sets, 3) }
  if (target.repMax < ceiling) return { ...keep, repMax: Math.min(ceiling, target.repMax + 2) }
  if (target.sets < rules.progression.maxSets) return { ...keep, sets: target.sets + 1 }
  return { loadKg: next, repMin: Math.max(1, atNext), repMax: base[1], sets: 3, note: tr('Skok na ďalšiu váhu: začni od nižšieho počtu opakovaní.', 'A jump to the next weight: start with fewer reps.') }
}
