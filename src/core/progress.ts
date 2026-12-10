// Progress per exercise from the logged sets (pure, tested): "Moje tréningy" in the exercise detail (F-1) and the
// comparison with the previous time in the summary (F-9, U-10).
// The best set needs no formula: on reps the highest load (none counts as 0 kg), then the most reps at that load;
// on holds the longest hold. Records with e1RM stay where they are computed (progression.ts, Epley with its limits).
import type { SessionExercise, SetLog, WorkoutSession } from './types'

export type Trend = 'up' | 'same' | 'down'
export interface BestSet { loadKg: number | null; reps: number | null; holdSec: number | null }
type SetValues = Pick<SetLog, 'loadKg' | 'reps' | 'holdSec'>

const kindOf = (s: SetValues): 'reps' | 'hold' | null => (s.reps != null ? 'reps' : s.holdSec != null ? 'hold' : null)

/** Compares two sets of the same kind: > 0 when a is better (load first, then reps; holds by length). */
export function compareSets(a: SetValues, b: SetValues): number {
  if (a.reps != null && b.reps != null) return (a.loadKg ?? 0) - (b.loadKg ?? 0) || a.reps - b.reps
  return (a.holdSec ?? 0) - (b.holdSec ?? 0)
}

/** The best work set of a list (sets on reps win over holds of the same exercise); null when nothing was logged. */
export function bestSet(sets: SetValues[]): BestSet | null {
  const reps = sets.filter((s) => s.reps != null)
  const pool = reps.length ? reps : sets.filter((s) => s.holdSec != null)
  if (!pool.length) return null
  const b = pool.reduce((best, s) => (compareSets(s, best) > 0 ? s : best))
  return { loadKg: b.loadKg, reps: b.reps, holdSec: b.holdSec }
}

/** Trend of a best set against an earlier one; null when they cannot be compared (reps against a hold). */
export function trendOf(now: BestSet, before: BestSet | null): Trend | null {
  if (!before || kindOf(now) !== kindOf(before) || !kindOf(now)) return null
  const c = compareSets(now, before)
  return c > 0 ? 'up' : c < 0 ? 'down' : 'same'
}

export interface LogEntry {
  sessionId: string
  /** start of the workout (ISO) */
  date: string
  locationId: string
  best: BestSet
  /** work sets of the exercise in that workout */
  workSets: number
  implementsCount: 1 | 2 | null
  /** done in the corrective block: a fixed dose, so it is not compared */
  corrective: boolean
  /** the best set of the previous workout it is compared with, and the result */
  prev: BestSet | null
  trend: Trend | null
}

type SessionLike = Pick<WorkoutSession, 'id' | 'startedAt' | 'status' | 'locationId'>
type ItemLike = Pick<SessionExercise, 'id' | 'isCorrective' | 'prescription'>

/**
 * "Moje tréningy": one entry per finished workout with the exercise, newest first. The sets of every row of the exercise
 * in a workout count together (a swap back and forth, an added duplicate). Each entry is compared with the previous
 * workout of the same kind (reps or holds); exercises from the corrective block are listed without a comparison.
 */
export function exerciseLog(exerciseId: string, sessions: SessionLike[], items: ItemLike[], sets: SetLog[]): LogEntry[] {
  const itemById = new Map(items.map((i) => [i.id, i]))
  const done = sessions.filter((s) => s.status === 'done').sort((a, b) => a.startedAt.localeCompare(b.startedAt))
  const out: LogEntry[] = []
  const latest: Record<'reps' | 'hold', BestSet | null> = { reps: null, hold: null } // the latest best set of each kind
  for (const s of done) {
    const mine = sets.filter((l) => l.sessionId === s.id && l.exerciseId === exerciseId && l.kind === 'work')
    const regular = mine.filter((l) => !itemById.get(l.sessionExerciseId)?.isCorrective)
    const corrective = !regular.length
    const used = corrective ? mine : regular
    const best = bestSet(used)
    const kind = best ? kindOf(best) : null
    if (!best || !kind) continue
    const prev = corrective ? null : latest[kind]
    out.push({
      sessionId: s.id, date: s.startedAt, locationId: s.locationId, best, workSets: used.length,
      implementsCount: itemById.get(used[0].sessionExerciseId)?.prescription.implementsCount ?? null, corrective,
      prev, trend: prev ? trendOf(best, prev) : null,
    })
    if (!corrective) latest[kind] = best
  }
  return out.reverse()
}

export interface ExerciseChange { exerciseId: string; name: string; entry: LogEntry }

/**
 * Changes against the previous time for the summary: each exercise of the workout (main part, with work sets) in plan order
 * with its entry from exerciseLog. trend null with prev null = the first time.
 */
export function sessionChanges(sessionId: string, sessions: SessionLike[], items: (ItemLike & Pick<SessionExercise, 'sessionId' | 'exerciseId' | 'exerciseNameSk' | 'order'>)[], sets: SetLog[]): ExerciseChange[] {
  const rows = items.filter((i) => i.sessionId === sessionId && !i.isCorrective).sort((a, b) => a.order - b.order)
  const out: ExerciseChange[] = []
  const seen = new Set<string>()
  for (const r of rows) {
    if (seen.has(r.exerciseId)) continue
    const entry = exerciseLog(r.exerciseId, sessions, items, sets).find((e) => e.sessionId === sessionId)
    if (!entry || entry.corrective) continue
    seen.add(r.exerciseId)
    out.push({ exerciseId: r.exerciseId, name: r.exerciseNameSk, entry })
  }
  return out
}
