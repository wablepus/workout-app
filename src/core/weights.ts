// Available weights based on location equipment. The app never suggests a weight the user does not have at the location (spec 4.2, 4.5).
import type { EquipmentItem, Exercise, Location, PlateSpec, Rules } from './types'

const round = (n: number) => Math.round(n * 1000) / 1000
const uniqSorted = (a: number[]) => [...new Set(a.map(round))].sort((x, y) => x - y)

/** Weights of one plate-loaded dumbbell. Plates are loaded symmetrically (in pairs, one on each side). */
export function plateLoadedWeights(barKg: number, plates: PlateSpec[], dumbbellCount: number, implementsCount: 1 | 2, maxPlatesPerSide: number | null): number[] {
  const share = Math.max(1, Math.min(implementsCount, dumbbellCount))
  const maxPairs = plates.map((p) => Math.floor(Math.floor(p.count / 2) / share)) // plate pairs per dumbbell
  const sums: number[] = []
  const rec = (i: number, perSideKg: number, perSidePlates: number) => {
    if (i === plates.length) { sums.push(barKg + 2 * perSideKg); return }
    for (let n = 0; n <= maxPairs[i]; n++) {
      if (maxPlatesPerSide != null && perSidePlates + n > maxPlatesPerSide) break
      rec(i + 1, perSideKg + n * plates[i].kg, perSidePlates + n)
    }
  }
  rec(0, 0, 0)
  return uniqSorted(sums)
}

export function dumbbellWeights(items: EquipmentItem[], implementsCount: 1 | 2): number[] {
  const out: number[] = []
  for (const it of items) {
    if (it.token !== 'dumbbells') continue
    if ('kind' in it && it.kind === 'fixed') out.push(...it.weightsKg)
    else if ('kind' in it && it.kind === 'plate_loaded' && it.count >= implementsCount) out.push(...plateLoadedWeights(it.barKg, it.platesKg, it.count, implementsCount, it.maxPlatesPerSide))
  }
  return uniqSorted(out)
}

function stepped(barKg: number, stepKg: number, maxKg: number): number[] {
  const out: number[] = []
  for (let w = barKg; w <= maxKg + 1e-9; w += stepKg) out.push(round(w))
  return out
}

export type LoadKind = 'dumbbells' | 'kettlebell' | 'barbell' | 'stack' | 'bands' | 'backpack' | 'none'

/** Which equipment set of the exercise is satisfied at the location (the first match). */
export function satisfiedSet(ex: Exercise, tokens: Set<string>): string[] | null {
  for (const s of [ex.equipment.required, ...ex.equipment.alternatives]) if (s.every((t) => tokens.has(t))) return s
  return null
}

export const IMPLICIT_TOKENS = ['bodyweight', 'elevated_surface', 'wall', 'towel']
export const locationTokens = (loc: Location): Set<string> => new Set([...loc.equipment.map((e) => e.token), ...IMPLICIT_TOKENS, 'mat'])

/** Cables and machines (weight stack). */
export const STACK_TOKENS = ['cable', 'lat_pulldown', 'leg_press', 'leg_extension', 'leg_curl_machine', 'hack_squat', 'chest_press_machine', 'pec_deck', 'shoulder_press_machine', 'row_machine', 'calf_machine', 'hip_abduction_machine', 'hip_adduction_machine', 'assisted_pullup_machine']

export function loadKindOf(set: string[]): LoadKind {
  if (set.includes('dumbbells')) return 'dumbbells'
  if (set.includes('kettlebell')) return 'kettlebell'
  if (set.some((t) => ['barbell', 'ez_bar', 'trap_bar', 'smith_machine'].includes(t))) return 'barbell'
  if (set.includes('bands')) return 'bands'
  if (set.includes('backpack')) return 'backpack'
  if (set.some((t) => STACK_TOKENS.includes(t))) return 'stack'
  return 'none'
}

export interface LoadOptions {
  kind: LoadKind
  weights: number[] | null   // null = no external load (bodyweight, isometrics, bands without kg)
  includeBodyweight: boolean // 0 kg = bodyweight only
  implementsCount: 1 | 2 | null
}

/** Weights the user can choose from for the exercise at the given location. */
export function loadOptions(ex: Exercise, loc: Location): LoadOptions {
  const set = satisfiedSet(ex, locationTokens(loc))
  const none: LoadOptions = { kind: 'none', weights: null, includeBodyweight: false, implementsCount: null }
  if (!set || ex.loadType === 'isometric' || ex.loadType === 'mobility') return none
  const kind = loadKindOf(set)
  const impl: 1 | 2 = ex.implements === 1 ? 1 : 2
  let weights: number[] | null = null
  if (kind === 'dumbbells') weights = dumbbellWeights(loc.equipment, impl)
  else if (kind === 'kettlebell') weights = uniqSorted(loc.equipment.flatMap((e) => (e.token === 'kettlebell' && 'weightsKg' in e ? e.weightsKg : [])))
  else if (kind === 'barbell') {
    const b = loc.equipment.find((e): e is Extract<EquipmentItem, { token: 'barbell' }> => e.token === 'barbell')
    weights = b ? stepped(b.barKg, b.stepKg, b.maxKg) : null
  } else if (kind === 'stack') {
    const s = loc.equipment.find((e): e is Extract<EquipmentItem, { token: 'stack' }> => e.token === 'stack')
    weights = s ? stepped(s.stepKg, s.stepKg, s.maxKg) : null
  }
  if (ex.loadType === 'bodyweight') {
    // bodyweight: optional backpack load if the location has one (docs/08)
    if (locationTokens(loc).has('backpack')) return { kind: 'backpack', weights: stepped(2.5, 2.5, 30), includeBodyweight: true, implementsCount: null }
    return { kind: 'none', weights: null, includeBodyweight: true, implementsCount: null }
  }
  if (!weights || !weights.length) return { kind, weights: null, includeBodyweight: ex.loadType === 'bodyweight_plus_external', implementsCount: kind === 'dumbbells' || kind === 'kettlebell' ? impl : null }
  return { kind, weights, includeBodyweight: ex.loadType === 'bodyweight_plus_external', implementsCount: kind === 'dumbbells' || kind === 'kettlebell' ? impl : null }
}

/**
 * Plates on each side of one plate-loaded dumbbell for a total weight, heaviest first ([] = the handle alone), or null when the
 * weight cannot be loaded. Same limits as plateLoadedWeights: plates in pairs, shared between the dumbbells used together,
 * at most maxPlatesPerSide per side. Of the possible loadings the one with the fewest plates wins (then heavier plates first).
 */
export function platesPerSide(totalKg: number, barKg: number, plates: PlateSpec[], dumbbellCount: number, implementsCount: 1 | 2, maxPlatesPerSide: number | null): number[] | null {
  const share = Math.max(1, Math.min(implementsCount, dumbbellCount))
  const sorted = [...plates].sort((a, b) => b.kg - a.kg)
  const maxPairs = sorted.map((p) => Math.floor(Math.floor(p.count / 2) / share))
  const side = (totalKg - barKg) / 2
  let best: number[] | null = null
  const rec = (i: number, left: number, picked: number[]) => {
    if (Math.abs(left) < 1e-6) { if (!best || picked.length < best.length) best = [...picked]; return }
    if (i === sorted.length || left < -1e-6) return
    // heavier plates first: the first loading found with a given count is the one with the heaviest plates
    for (let n = maxPairs[i]; n >= 0; n--) {
      if (maxPlatesPerSide != null && picked.length + n > maxPlatesPerSide) continue
      rec(i + 1, left - n * sorted[i].kg, [...picked, ...Array<number>(n).fill(sorted[i].kg)])
    }
  }
  if (side < -1e-6) return null
  rec(0, round(side), [])
  return best
}

/** How to load a weight: plates per side of a plate-loaded dumbbell, or the load per side of a barbell. */
export type Loading = { kind: 'dumbbell'; perSide: number[]; pair: boolean } | { kind: 'barbell'; perSideKg: number }

/**
 * Loading of a weight for the exercise at the location, or null when there is nothing to load (fixed dumbbells, machines,
 * bodyweight). A barbell has no plate inventory in the app, so only the load per side is given (the bar weight of the location);
 * an EZ, trap or Smith bar may weigh something else, so it gets none.
 */
export function loadingFor(ex: Exercise, loc: Location, totalKg: number | null): Loading | null {
  if (totalKg == null) return null
  const set = satisfiedSet(ex, locationTokens(loc))
  if (!set || ex.loadType === 'isometric' || ex.loadType === 'mobility' || ex.loadType === 'bodyweight') return null
  const kind = loadKindOf(set)
  if (kind === 'dumbbells') {
    const impl: 1 | 2 = ex.implements === 1 ? 1 : 2
    const fixed = loc.equipment.some((e) => e.token === 'dumbbells' && 'kind' in e && e.kind === 'fixed' && e.weightsKg.some((w) => Math.abs(w - totalKg) < 1e-6))
    if (fixed) return null // a fixed dumbbell of this weight needs no plates
    for (const e of loc.equipment) {
      if (e.token !== 'dumbbells' || !('kind' in e) || e.kind !== 'plate_loaded' || e.count < impl) continue
      const perSide = platesPerSide(totalKg, e.barKg, e.platesKg, e.count, impl, e.maxPlatesPerSide)
      if (perSide) return { kind: 'dumbbell', perSide, pair: impl === 2 }
    }
    return null
  }
  if (kind === 'barbell' && set.includes('barbell')) {
    const b = loc.equipment.find((e): e is Extract<EquipmentItem, { token: 'barbell' }> => e.token === 'barbell')
    if (!b || totalKg < b.barKg - 1e-6) return null
    return { kind: 'barbell', perSideKg: round((totalKg - b.barKg) / 2) }
  }
  return null
}

export interface WarmupSet { loadKg: number; reps: number | [number, number] }

/**
 * Specific warm-up sets with weights the location has (rules.json warmupSpecific, R04: about 6 reps at 40-50 % and 3-6 reps
 * at about 80 % of the work load). Each set takes the available weight inside its share closest to the middle of it, or the nearest
 * one outside it, always lighter than the work load and heavier than the set before. A set with no such weight is left out.
 */
export function warmupLoads(workKg: number, weights: number[], count: number, spec: Pick<Rules['warmupSpecific'], 'sets'>): WarmupSet[] {
  const out: WarmupSet[] = []
  let floor = -Infinity
  for (const s of spec.sets.slice(0, Math.max(0, count))) {
    const [lo, hi] = Array.isArray(s.pctWorkLoad) ? [s.pctWorkLoad[0], s.pctWorkLoad[1] ?? s.pctWorkLoad[0]] : [s.pctWorkLoad, s.pctWorkLoad]
    const min = (workKg * lo) / 100, max = (workKg * hi) / 100, mid = (min + max) / 2
    const cands = weights.filter((w) => w < workKg - 1e-9 && w > floor + 1e-9)
    if (!cands.length) break
    const dist = (w: number) => (w < min - 1e-9 ? min - w : w > max + 1e-9 ? w - max : 0)
    const pick = cands.reduce((b, w) => (dist(w) < dist(b) - 1e-9 || (Math.abs(dist(w) - dist(b)) < 1e-9 && Math.abs(w - mid) < Math.abs(b - mid)) ? w : b), cands[0])
    out.push({ loadKg: pick, reps: Array.isArray(s.reps) ? [s.reps[0], s.reps[1] ?? s.reps[0]] : s.reps })
    floor = pick
  }
  return out
}

export const nextAvailable = (weights: number[], load: number): number | null => weights.find((w) => w > load + 1e-9) ?? null
export const prevAvailable = (weights: number[], load: number): number | null => [...weights].reverse().find((w) => w < load - 1e-9) ?? null
export const nearestAvailable = (weights: number[], load: number): number =>
  weights.reduce((best, w) => (Math.abs(w - load) < Math.abs(best - load) ? w : best), weights[0])

/**
 * A window of the available loads around the current one (radius on each side, kept at full size near the ends), so a picker
 * does not start with dozens of weights. A value that is not in the list centres the window on the nearest load.
 */
export function nearbyOptions<T extends number | null>(options: T[], value: T, radius: number): T[] {
  if (options.length <= radius * 2 + 1) return options
  let i = options.indexOf(value)
  if (i < 0) {
    const nums = options.map((o, k) => [o, k] as const).filter((x): x is readonly [number & T, number] => x[0] != null)
    i = value == null || !nums.length ? 0 : nums.reduce((b, x) => (Math.abs(x[0] - value) < Math.abs(b[0] - value) ? x : b), nums[0])[1]
  }
  const start = Math.min(Math.max(0, i - radius), options.length - (radius * 2 + 1))
  return options.slice(start, start + radius * 2 + 1)
}
