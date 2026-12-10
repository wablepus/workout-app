// Dvojitá progresia po tréningu (docs/04, časť 9; R06). Navrhuje len váhy, ktoré miesto naozaj má.
import type { Exercise, ExerciseState, Location, Rules, Suggestion } from './types'
import { loadOptions, locationTokens, nextAvailable, prevAvailable } from './weights'

export interface WorkSet { loadKg: number | null; reps: number | null; holdSec: number | null; rir: number | null }
export const epley = (w: number, reps: number): number => w * (1 + reps / 30)
export const e1rmValid = (load: number | null, reps: number | null, rir: number | null): boolean => load != null && load > 0 && reps != null && reps >= 1 && reps <= 10 && (rir == null || rir <= 1)

/**
 * Odhad počtu opakovaní pri ďalšej váhe (inverzný Epley). Na rozdiel od e1RM pre grafy sa tu berú skutočné opakovania
 * až do 30: nad 10 opakovaní je to extrapolácia, preto len ako praktický odhad pre rozhodnutie o skoku (docs/04 časť 9).
 */
export const repsAtLoad = (load: number, reps: number, nextLoad: number): number => Math.floor(30 * (epley(load, Math.min(30, reps)) / nextLoad - 1))

const METHODS = ['longer_rom', 'drop_set', 'eccentric_emphasis', 'rest_pause', 'loaded_backpack'] as const
const METHOD_NOTE: Record<(typeof METHODS)[number], string> = {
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
  /** cieľ z predpisu; sets = počet sérií pred skrátením kvôli času (baseSets) */
  target: { repMin: number; repMax: number; rirHigh: number; sets: number }
  nowIso: string
  /** je cvik (ťažší variant) na tomto mieste dostupný a povolený? */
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

  // posun len pri dokončenom cviku: všetky predpísané série na hornom okraji pri cieľovom RIR
  const complete = rep.length >= target.sets
  const allTop = complete && rep.every((s) => s.reps >= target.repMax && (s.rir == null || s.rir <= target.rirHigh))
  const anyLow = rep.some((s) => s.reps < target.repMin)
  st.lowStreak = anyLow ? st.lowStreak + 1 : 0
  const weights = loadOptions(ex, a.location).weights

  const keep: Suggestion = { loadKg: load, repMin: target.repMin, repMax: target.repMax, sets: target.sets }
  if (load != null && weights && st.lowStreak >= rules.progression.dropAfterLowSessions) {
    const p = prevAvailable(weights, load)
    st.nextSuggestion = { loadKg: p ?? load, repMin: baseMin, repMax: baseMax, sets: Math.min(target.sets, 3), note: p != null ? 'Dva slabšie tréningy po sebe: o stupeň nižšia váha.' : undefined }
    st.lowStreak = 0
  } else if (!allTop) {
    st.nextSuggestion = keep
  } else {
    st.nextSuggestion = onTop(a, load, weights, [baseMin, baseMax], topSets, st)
  }
  st.repMin = st.nextSuggestion.repMin
  st.repMax = st.nextSuggestion.repMax
  st.sets = st.nextSuggestion.sets ?? st.sets
  st.byLocation = { ...(prev?.byLocation ?? {}), [a.location.id]: st.nextSuggestion }
  return { state: st, prs }
}

function onTop(a: UpdateArgs, load: number | null, weights: number[] | null, base: [number, number], topSets: (WorkSet & { reps: number })[], st: ExerciseState): Suggestion {
  const { exercise: ex, rules, target } = a
  const ceiling = rules.lightLoad.repCeiling
  const keep: Suggestion = { loadKg: load, repMin: target.repMin, repMax: target.repMax, sets: target.sets }
  const stuck = (): Suggestion => {
    // strop záťaže: ťažší variant (len dostupný a povolený), potom opakovania do stropu, potom metóda; nikdy neexistujúca váha
    const harder = ex.progression.harder
    if (harder && a.isAvailable(harder)) return { ...keep, variantId: harder, note: 'Dosiahol si strop tohto cviku. Skús ťažší variant.' }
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
  // veľký skok (napr. 8 -> 10,5 kg): skok, keď odhad pri novej váhe dosiahne spodný okraj; inak viac opakovaní, potom séria
  const atNext = repsAtLoad(load, Math.min(...topSets.map((s) => s.reps)), next)
  if (atNext >= base[0]) return { loadKg: next, repMin: base[0], repMax: base[1], sets: Math.min(target.sets, 3) }
  if (target.repMax < ceiling) return { ...keep, repMax: Math.min(ceiling, target.repMax + 2) }
  if (target.sets < rules.progression.maxSets) return { ...keep, sets: target.sets + 1 }
  return { loadKg: next, repMin: Math.max(1, atNext), repMax: base[1], sets: 3, note: 'Skok na ďalšiu váhu: začni od nižšieho počtu opakovaní.' }
}
