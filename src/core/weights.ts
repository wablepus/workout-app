// Available weights based on location equipment. The app never suggests a weight the user does not have at the location (spec 4.2, 4.5).
import type { EquipmentItem, Exercise, Location, PlateSpec } from './types'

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

export function loadKindOf(set: string[]): LoadKind {
  if (set.includes('dumbbells')) return 'dumbbells'
  if (set.includes('kettlebell')) return 'kettlebell'
  if (set.some((t) => ['barbell', 'ez_bar', 'trap_bar', 'smith_machine'].includes(t))) return 'barbell'
  if (set.includes('bands')) return 'bands'
  if (set.includes('backpack')) return 'backpack'
  if (set.some((t) => ['cable', 'lat_pulldown', 'leg_press', 'leg_extension', 'leg_curl_machine', 'hack_squat', 'chest_press_machine', 'pec_deck', 'shoulder_press_machine', 'row_machine', 'calf_machine', 'hip_abduction_machine', 'hip_adduction_machine', 'assisted_pullup_machine'].includes(t))) return 'stack'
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

export const nextAvailable = (weights: number[], load: number): number | null => weights.find((w) => w > load + 1e-9) ?? null
export const prevAvailable = (weights: number[], load: number): number | null => [...weights].reverse().find((w) => w < load - 1e-9) ?? null
export const nearestAvailable = (weights: number[], load: number): number =>
  weights.reduce((best, w) => (Math.abs(w - load) < Math.abs(best - load) ? w : best), weights[0])
