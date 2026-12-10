// Dvojitá progresia po tréningu (docs/04, časť 9; R06). Navrhuje len váhy, ktoré miesto naozaj má.
import type { Exercise, ExerciseState, Location, Rules } from './types'
import { loadOptions, nextAvailable, prevAvailable } from './weights'

export interface WorkSet { loadKg: number | null; reps: number | null; holdSec: number | null; rir: number | null }
export const epley = (w: number, reps: number): number => w * (1 + reps / 30)
export const e1rmValid = (load: number | null, reps: number | null, rir: number | null): boolean => load != null && load > 0 && reps != null && reps >= 1 && reps <= 10 && (rir == null || rir <= 1)

const METHOD_NOTE: Record<string, string> = {
  longer_rom: 'Skús väčší rozsah pohybu alebo dlhšiu dĺžku svalu (napr. deficit na podperách).',
  drop_set: 'Skús drop set: po zlyhaní hneď ľahší variant.',
  eccentric_emphasis: 'Skús pomalé spúšťanie (3 až 4 s).',
  rest_pause: 'Skús rest-pause: krátka pauza a ďalšie opakovania.',
  loaded_backpack: 'Pridaj záťaž v batohu.',
}

export interface UpdateArgs {
  exercise: Exercise
  state: ExerciseState | undefined
  workSets: WorkSet[]
  location: Location
  rules: Rules
  target: { repMin: number; repMax: number; rirHigh: number; sets: number }
  nowIso: string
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
  const ceiling = rules.lightLoad.repCeiling
  const empty: ExerciseState = { exerciseId: ex.id, lastLoadKg: null, lastReps: [], repMin: baseMin, repMax: baseMax, sets: target.sets, lowStreak: 0, stallCount: 0, bestE1rm: null, bestLoadKg: null, bestReps: null, lastPerformedAt: a.nowIso, nextSuggestion: null }
  const st: ExerciseState = { ...(prev ?? empty), lastPerformedAt: a.nowIso }
  if (!rep.length) return { state: st, prs: [] } // izometrie a mobilita: bez progresie opakovaní

  const loads = rep.map((s) => s.loadKg).filter((x): x is number => x != null)
  const load = loads.length ? Math.max(...loads) : null
  const topSets = load == null ? rep : rep.filter((s) => s.loadKg === load)
  st.lastLoadKg = load
  st.lastReps = rep.map((s) => s.reps)

  // rekordy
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

  const allTop = rep.every((s) => s.reps >= target.repMax && (s.rir == null || s.rir <= target.rirHigh))
  const anyLow = rep.some((s) => s.reps < target.repMin)
  st.lowStreak = anyLow ? st.lowStreak + 1 : 0
  const weights = loadOptions(ex, a.location).weights

  const keep = { loadKg: load, repMin: target.repMin, repMax: target.repMax, sets: target.sets }
  if (load != null && weights && st.lowStreak >= rules.progression.dropAfterLowSessions) {
    const p = prevAvailable(weights, load)
    st.nextSuggestion = { loadKg: p ?? load, repMin: baseMin, repMax: baseMax, sets: Math.min(target.sets, 3), note: p != null ? 'Dva slabšie tréningy po sebe: o stupeň nižšia váha.' : undefined }
    st.lowStreak = 0
  } else if (!allTop) {
    st.nextSuggestion = keep
  } else {
    st.nextSuggestion = onTop(ex, load, weights, target, [baseMin, baseMax], ceiling, rules, topSets, st)
  }
  st.repMin = st.nextSuggestion?.repMin ?? st.repMin
  st.repMax = st.nextSuggestion?.repMax ?? st.repMax
  st.sets = st.nextSuggestion?.sets ?? st.sets
  return { state: st, prs }
}

function onTop(ex: Exercise, load: number | null, weights: number[] | null, target: UpdateArgs['target'], base: [number, number], ceiling: number, rules: Rules, topSets: (WorkSet & { reps: number })[], st: ExerciseState): NonNullable<ExerciseState['nextSuggestion']> {
  const keep = { loadKg: load, repMin: target.repMin, repMax: target.repMax, sets: target.sets }
  const stuck = () => {
    // strop záťaže: ťažší variant, potom viac opakovaní do stropu, potom iná metóda (nikdy neexistujúca váha)
    if (ex.progression.harder) return { ...keep, variantId: ex.progression.harder, note: 'Dosiahol si strop tohto cviku. Skús ťažší variant.' }
    if (target.repMax < ceiling) return { ...keep, repMax: Math.min(ceiling, target.repMax + 2) }
    const m = rules && ['longer_rom', 'drop_set', 'eccentric_emphasis', 'rest_pause', 'loaded_backpack'][Math.min(4, st.stallCount)]
    return { ...keep, note: METHOD_NOTE[m] ?? METHOD_NOTE.longer_rom }
  }
  if (load == null || !weights) return stuck()
  const next = nextAvailable(weights, load)
  if (next == null) return stuck()
  const jump = (next - load) / load
  if (jump <= rules.progression.stepPctMax / 100) return { loadKg: next, repMin: base[0], repMax: base[1], sets: Math.min(target.sets, 3) }
  // veľký skok (napr. 8 -> 10,5 kg): najprv viac opakovaní, potom séria, skok až keď to odhad dovolí
  const e1 = epley(load, Math.min(10, Math.max(...topSets.map((s) => s.reps))))
  const repsAtNext = Math.floor(30 * (e1 / next - 1))
  if (repsAtNext >= base[0]) return { loadKg: next, repMin: base[0], repMax: base[1], sets: Math.min(target.sets, 3) }
  if (target.repMax < ceiling) return { ...keep, repMax: Math.min(ceiling, target.repMax + 2) }
  if (target.sets < rules.progression.maxSets) return { ...keep, sets: target.sets + 1 }
  return { loadKg: next, repMin: Math.max(1, repsAtNext), repMax: base[1], sets: 3, note: 'Skok na ďalšiu váhu: začni od nižšieho počtu opakovaní.' }
}
