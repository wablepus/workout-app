// Static app data (JSON in the repository). Loaded lazily and cached by Workbox (offline).
import type { Exercise, Rules } from '../core/types'

let cache: Promise<{ exercises: Exercise[]; rules: Rules; byId: Map<string, Exercise> }> | null = null

export function loadStatic() {
  cache ??= Promise.all([import('@data/exercises.json'), import('@data/rules.json')]).then(([e, r]) => {
    const exercises = (e.default as unknown as { exercises: Exercise[] }).exercises
    return { exercises, rules: r.default as unknown as Rules, byId: new Map(exercises.map((x) => [x.id, x])) }
  })
  return cache
}
