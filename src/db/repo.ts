// Database operations: starting and finishing a workout, logging sets, recomputing derived state, history for the generator.
import { db, setSetting, getSetting, type PersonalRecord } from './db'
import { updateState, type WorkSet } from '../core/progression'
import { fractionalSets, type CountedSet } from '../core/volume'
import { buildPool, type HistorySession } from '../core/generator'
import { fmtKg, todayStr, uid } from '../core/text'
import type { CorrectiveItem, Exercise, ExercisePref, ExerciseState, Limitation, Location, Rules, Rx, SessionExercise, SetLog, Workout, WorkoutSession } from '../core/types'

export async function startSession(w: Workout, byId: Map<string, Exercise>, origin: 'plan' | 'manual'): Promise<string> {
  const id = uid()
  const now = new Date()
  const session: WorkoutSession = {
    id, date: todayStr(now), startedAt: now.toISOString(), locationId: w.locationId, origin, templateId: w.templateId, focus: w.focus,
    timeBudgetMin: w.budgetMin, status: 'in_progress', warmupGeneral: w.warmupGeneral, corrective: { included: w.corrective.length > 0, done: false },
    movedPatterns: w.movedPatterns, updatedAt: now.toISOString(),
  }
  const items: SessionExercise[] = []
  let order = 0
  let letter = 0
  for (const b of w.blocks) {
    const group = b.items.length > 1 ? String.fromCharCode(65 + letter++) : undefined // supersets A, B, C...
    b.items.forEach((it, i) => items.push({ id: uid(), sessionId: id, order: order++, exerciseId: it.exerciseId, exerciseNameSk: byId.get(it.exerciseId)?.nameSk ?? it.exerciseId, slotKey: it.slotKey, priority: it.priority, role: it.role, prescription: it.rx, supersetGroup: group, warmupSets: i === 0 ? b.warmupSets : 0, status: 'planned', note: it.note }))
  }
  for (const c of w.corrective) items.push(correctiveToItem(c, id, order++, byId))
  await db.transaction('rw', db.workoutSessions, db.sessionExercises, async () => {
    if (await db.workoutSessions.where('status').equals('in_progress').count()) throw new Error('Už máš rozpracovaný tréning. Najprv ho ukonči.')
    await db.workoutSessions.add(session)
    await db.sessionExercises.bulkAdd(items)
  })
  return id
}

function correctiveToItem(c: CorrectiveItem, sessionId: string, order: number, byId: Map<string, Exercise>): SessionExercise {
  return {
    id: uid(), sessionId, order, exerciseId: c.exerciseId, exerciseNameSk: byId.get(c.exerciseId)?.nameSk ?? c.exerciseId, slotKey: `corr-${c.exerciseId}`, priority: 3, role: 'core', isCorrective: true, status: 'planned', note: c.note,
    prescription: { sets: c.sets, baseSets: c.sets, reps: c.reps ? [c.reps, c.reps] : undefined, hold: c.holdSec ? [c.holdSec, c.holdSec] : undefined, rir: null, restSec: c.restSec, loadKg: null, implementsCount: null },
  }
}

export async function addExerciseToSession(sessionId: string, ex: Exercise, rx: Rx): Promise<void> {
  const last = await db.sessionExercises.where('sessionId').equals(sessionId).toArray()
  const order = Math.floor(Math.max(-1, ...last.map((s) => s.order))) + 1
  await db.sessionExercises.add({ id: uid(), sessionId, order, exerciseId: ex.id, exerciseNameSk: ex.nameSk, slotKey: `extra-${ex.id}`, priority: 2, role: 'accessory', prescription: rx, status: 'planned' })
}

/**
 * Exercise swap. If it already has logged sets, the original row is marked 'swapped' and its sets stay with it;
 * the new exercise gets a new row in the same position (otherwise the old sets would be credited to the new exercise).
 */
export async function swapExercise(se: SessionExercise, ex: Exercise, rx: Rx, note?: string): Promise<string> {
  return db.transaction('rw', db.sessionExercises, db.setLogs, async () => {
    const hasSets = (await db.setLogs.where('sessionExerciseId').equals(se.id).count()) > 0
    if (!hasSets) {
      await db.sessionExercises.update(se.id, { exerciseId: ex.id, exerciseNameSk: ex.nameSk, prescription: rx, note, status: 'planned', swappedFromExerciseId: se.swappedFromExerciseId ?? se.exerciseId })
      return se.id
    }
    await db.sessionExercises.update(se.id, { status: 'swapped' })
    const id = uid()
    await db.sessionExercises.add({ ...se, id, order: se.order + 0.01, exerciseId: ex.id, exerciseNameSk: ex.nameSk, prescription: rx, note, status: 'planned', warmupSets: 0, swappedFromExerciseId: se.exerciseId })
    return id
  })
}

export async function logSet(se: SessionExercise, v: { loadKg: number | null; reps: number | null; holdSec: number | null; rir: number | null; kind?: 'warmup' | 'work' }): Promise<SetLog> {
  return db.transaction('rw', db.setLogs, db.sessionExercises, async () => {
    const done = await db.setLogs.where('sessionExerciseId').equals(se.id).toArray()
    const kind = v.kind ?? 'work'
    const setIndex = done.filter((s) => s.kind === kind).length + 1
    const log: SetLog = { id: uid(), sessionId: se.sessionId, sessionExerciseId: se.id, exerciseId: se.exerciseId, setIndex, kind, loadKg: v.loadKg, reps: v.reps, holdSec: v.holdSec, rir: v.rir, completedAt: new Date().toISOString() }
    await db.setLogs.add(log)
    await db.sessionExercises.update(se.id, { status: 'done' })
    return log
  })
}

export async function updateSet(id: string, patch: Partial<Pick<SetLog, 'loadKg' | 'reps' | 'holdSec' | 'rir'>>): Promise<void> { await db.setLogs.update(id, patch) }
/** Deletes a set; an exercise left without sets goes back to 'planned' (also used to undo a just-logged set). */
export async function deleteSet(id: string): Promise<void> {
  await db.transaction('rw', db.setLogs, db.sessionExercises, async () => {
    const s = await db.setLogs.get(id)
    await db.setLogs.delete(id)
    if (!s) return
    const left = await db.setLogs.where('sessionExerciseId').equals(s.sessionExerciseId).count()
    const se = await db.sessionExercises.get(s.sessionExerciseId)
    if (!left && se?.status === 'done') await db.sessionExercises.update(se.id, { status: 'planned' })
  })
}
export async function skipExercise(seId: string): Promise<void> { await db.sessionExercises.update(seId, { status: 'skipped' }) }
/** Brings a skipped exercise back into the workout ('done' if it already has sets, otherwise 'planned'). */
export async function restoreExercise(seId: string): Promise<void> {
  await db.transaction('rw', db.setLogs, db.sessionExercises, async () => {
    const se = await db.sessionExercises.get(seId)
    if (!se || se.status !== 'skipped') return
    const n = await db.setLogs.where('sessionExerciseId').equals(seId).count()
    await db.sessionExercises.update(seId, { status: n ? 'done' : 'planned' })
  })
}

export async function abandonSession(id: string): Promise<void> {
  await db.workoutSessions.update(id, { status: 'abandoned', endedAt: new Date().toISOString(), updatedAt: new Date().toISOString() })
}

/** Time of the last set of a workout (for finishing a forgotten workout). */
export async function lastActivity(sessionId: string): Promise<string | null> {
  const sets = await db.setLogs.where('sessionId').equals(sessionId).toArray()
  return sets.length ? sets.map((s) => s.completedAt).sort().at(-1)! : null
}

export interface ProgressCtx { byId: Map<string, Exercise>; rules: Rules; locations: Location[]; limitations: Limitation[]; prefs: Record<string, ExercisePref> }

/**
 * Progression, records and volume of one workout. No DB access: used both by finishing and by the history recompute.
 * Progression runs once per exercise even when the exercise has several rows in the workout (swap A -> B -> A, an added
 * duplicate), so streaks, stall counts and records are not counted twice.
 */
export function computeSessionProgress(session: WorkoutSession, items: SessionExercise[], sets: SetLog[], states: Record<string, ExerciseState>, ctx: ProgressCtx, endedAt: string) {
  const loc = ctx.locations.find((l) => l.id === session.locationId)
  const available = loc ? new Set(buildPool([...ctx.byId.values()], loc, ctx.limitations, ctx.prefs, ctx.rules).map((p) => p.ex.id)) : new Set<string>()
  const prTexts: string[] = []
  const records: PersonalRecord[] = []
  const counted: CountedSet[] = []
  let volume = 0
  const ordered = [...items].sort((a, b) => a.order - b.order)
  const rowIndex = new Map(ordered.map((it, i) => [it.id, i]))
  // work sets in the order they were done (ties: row order, then set number)
  const byTime = (a: SetLog, b: SetLog) => (a.completedAt < b.completedAt ? -1 : a.completedAt > b.completedAt ? 1 : 0) || (rowIndex.get(a.sessionExerciseId) ?? 0) - (rowIndex.get(b.sessionExerciseId) ?? 0) || a.setIndex - b.setIndex
  const groups = new Map<string, { ex: Exercise; first: SessionExercise; work: SetLog[] }>()
  for (const it of ordered) {
    const ex = ctx.byId.get(it.exerciseId)
    // sets belong to the exercise they were logged under (also for swapped rows)
    const work = sets.filter((s) => s.sessionExerciseId === it.id && s.kind === 'work')
    if (!ex || it.isCorrective || !work.length) continue
    const impl = it.prescription.implementsCount ?? 1
    for (const s of work) { counted.push({ exercise: ex, rir: s.rir, kind: 'work', isHold: s.holdSec != null && s.reps == null }); if (s.loadKg != null && s.reps != null) volume += s.loadKg * s.reps * impl }
    // the target comes from the first row of the exercise that has work sets
    const g = groups.get(ex.id)
    if (g) g.work.push(...work)
    else groups.set(ex.id, { ex, first: it, work: [...work] })
  }
  if (loc) for (const { ex, first, work } of groups.values()) {
    const rx = first.prescription
    const target = { repMin: rx.reps?.[0] ?? 8, repMax: rx.reps?.[1] ?? 15, rirHigh: rx.rir?.[1] ?? 3, sets: rx.baseSets ?? rx.sets, todaySets: rx.sets }
    const ws: WorkSet[] = work.sort(byTime).map((s) => ({ loadKg: s.loadKg, reps: s.reps, holdSec: s.holdSec, rir: s.rir }))
    const res = updateState({ exercise: ex, state: states[ex.id], workSets: ws, location: loc, rules: ctx.rules, target, nowIso: endedAt, isAvailable: (id) => available.has(id) })
    states[ex.id] = res.state
    for (const t of res.prs) {
      const value = t === 'load' ? res.state.bestLoadKg! : t === 'e1rm' ? res.state.bestE1rm! : res.state.bestReps!
      records.push({ id: uid(), exerciseId: ex.id, type: t, value, loadKg: res.state.bestLoadKg ?? undefined, reps: res.state.bestReps ?? undefined, sessionId: session.id, date: session.date })
      prTexts.push(t === 'load' ? `${ex.nameSk}: nová najvyššia váha ${fmtKg(value)}` : t === 'e1rm' ? `${ex.nameSk}: nový odhad 1RM ${fmtKg(Math.round(value * 2) / 2)}` : `${ex.nameSk}: nový rekord ${value} opakovaní`)
    }
  }
  return { states, records, prTexts, volume: Math.round(volume), hardSets: fractionalSets(counted, ctx.rules) }
}

const PROGRESS_TABLES = () => [db.workoutSessions, db.sessionExercises, db.setLogs, db.exerciseState, db.personalRecords, db.correctiveLogs, db.settings, db.limitations, db.exercisePrefs, db.locations]

/** Locations from the caller plus every stored one: the UI passes only active locations, but workouts at archived ones still count. */
async function withStoredLocations(locations: Location[]): Promise<Location[]> {
  const known = new Set(locations.map((l) => l.id))
  return [...locations, ...(await db.locations.toArray()).filter((l) => !known.has(l.id))]
}

const groupBySession = <T extends { sessionId: string }>(rows: T[]): Map<string, T[]> => {
  const out = new Map<string, T[]>()
  for (const r of rows) { const list = out.get(r.sessionId); if (list) list.push(r); else out.set(r.sessionId, [r]) }
  return out
}

/** Finishing a workout: summary, records, per-exercise progression and pattern carry-over. All in one transaction; a second call changes nothing. */
export async function finishSession(sessionId: string, ctx: Omit<ProgressCtx, 'limitations' | 'prefs'>, opts: { endedAt?: string } = {}): Promise<WorkoutSession> {
  return db.transaction('rw', PROGRESS_TABLES(), async () => {
    const session = await db.workoutSessions.get(sessionId)
    if (!session) throw new Error('Tréning sa nenašiel')
    if (session.status !== 'in_progress') return session // already finished (e.g. double tap)
    const items = await db.sessionExercises.where('sessionId').equals(sessionId).toArray()
    const sets = await db.setLogs.where('sessionId').equals(sessionId).toArray()
    const limitations = await db.limitations.toArray()
    const prefs = Object.fromEntries((await db.exercisePrefs.toArray()).map((p) => [p.exerciseId, p]))
    const locations = await withStoredLocations(ctx.locations)
    const endedAt = opts.endedAt ?? new Date().toISOString()
    const ids = [...new Set(items.map((i) => i.exerciseId))]
    const prevStates: Record<string, ExerciseState> = {}
    for (const s of await db.exerciseState.bulkGet(ids)) if (s) prevStates[s.exerciseId] = s
    const res = computeSessionProgress(session, items, sets, prevStates, { ...ctx, locations, limitations, prefs }, endedAt)
    for (const it of items) if (it.status === 'planned' && !sets.some((s) => s.sessionExerciseId === it.id)) await db.sessionExercises.update(it.id, { status: 'skipped' })
    await db.exerciseState.bulkPut(Object.values(res.states))
    if (res.records.length) await db.personalRecords.bulkAdd(res.records)

    const correctiveItems = items.filter((i) => i.isCorrective)
    const correctiveDone = correctiveItems.length > 0 && correctiveItems.every((i) => sets.some((s) => s.sessionExerciseId === i.id))
    const tilt = limitations.find((l) => l.code === 'pelvic_tilt' && l.status === 'active')?.pelvicTiltType ?? 'unknown'
    if (correctiveDone) await db.correctiveLogs.add({ id: uid(), date: session.date, type: tilt, sessionId, exerciseIds: correctiveItems.map((i) => i.exerciseId) })

    const durationMin = Math.max(1, Math.round((new Date(endedAt).getTime() - new Date(session.startedAt).getTime()) / 60000))
    const done: WorkoutSession = { ...session, status: 'done', endedAt, corrective: { included: session.corrective.included, done: correctiveDone }, updatedAt: new Date().toISOString(), summary: { durationMin, totalVolumeKg: res.volume, hardSets: res.hardSets, prs: res.prTexts } }
    await db.workoutSessions.put(done)

    // pattern carry-over: not doable at home -> next gym workout; those done at the gym are removed
    const loc = locations.find((l) => l.id === session.locationId)
    const carry = new Set(await getSetting('carryOver'))
    if (loc?.kind === 'gym') for (const it of items) { const p = ctx.byId.get(it.exerciseId)?.pattern; if (p && sets.some((s) => s.sessionExerciseId === it.id && s.kind === 'work')) carry.delete(p) }
    else for (const p of session.movedPatterns ?? []) carry.add(p)
    await setSetting('carryOver', [...carry])
    return done
  })
}

/**
 * Closes a forgotten unfinished workout: with at least one logged set it is finished at the time of the last set
 * (so its duration is right), without sets it is abandoned. A workout that is no longer in progress is left as it is.
 */
export async function closeStaleSession(sessionId: string, ctx: Omit<ProgressCtx, 'limitations' | 'prefs'>): Promise<'finished' | 'abandoned'> {
  const lastSet = await lastActivity(sessionId)
  if (lastSet) return (await finishSession(sessionId, ctx, { endedAt: lastSet })).status === 'abandoned' ? 'abandoned' : 'finished'
  const status = await db.transaction('rw', db.workoutSessions, db.setLogs, async () => {
    const session = await db.workoutSessions.get(sessionId)
    if (!session) throw new Error('Tréning sa nenašiel')
    if (session.status !== 'in_progress') return session.status
    if (await db.setLogs.where('sessionId').equals(sessionId).count()) return 'has_sets' as const // a set was logged meanwhile
    const now = new Date().toISOString()
    await db.workoutSessions.update(sessionId, { status: 'abandoned', endedAt: now, updatedAt: now })
    return 'abandoned' as const
  })
  if (status === 'has_sets') return closeStaleSession(sessionId, ctx)
  return status === 'done' ? 'finished' : 'abandoned'
}

/** Recomputes progression and records from the whole history (after deleting a workout, after an import, after a rules change). */
export async function rebuildDerived(ctx: Omit<ProgressCtx, 'limitations' | 'prefs'>): Promise<void> {
  await db.transaction('rw', PROGRESS_TABLES(), async () => {
    const limitations = await db.limitations.toArray()
    const prefs = Object.fromEntries((await db.exercisePrefs.toArray()).map((p) => [p.exerciseId, p]))
    const locations = await withStoredLocations(ctx.locations) // archived locations keep their history
    const sessions = (await db.workoutSessions.where('status').equals('done').toArray()).sort((a, b) => (a.endedAt ?? '').localeCompare(b.endedAt ?? ''))
    const ids = sessions.map((s) => s.id)
    // one query per table instead of two per workout
    const itemsBy = groupBySession(ids.length ? await db.sessionExercises.where('sessionId').anyOf(ids).toArray() : [])
    const setsBy = groupBySession(ids.length ? await db.setLogs.where('sessionId').anyOf(ids).toArray() : [])
    const full: ProgressCtx = { ...ctx, locations, limitations, prefs }
    const states: Record<string, ExerciseState> = {}
    const records: PersonalRecord[] = []
    for (const s of sessions) records.push(...computeSessionProgress(s, itemsBy.get(s.id) ?? [], setsBy.get(s.id) ?? [], states, full, s.endedAt ?? s.startedAt).records)
    await db.exerciseState.clear()
    await db.personalRecords.clear()
    await db.exerciseState.bulkPut(Object.values(states))
    await db.personalRecords.bulkAdd(records)
  })
}

export async function deleteSession(id: string, ctx: Omit<ProgressCtx, 'limitations' | 'prefs'>): Promise<void> {
  await db.transaction('rw', db.workoutSessions, db.sessionExercises, db.setLogs, async () => {
    await db.setLogs.where('sessionId').equals(id).delete()
    await db.sessionExercises.where('sessionId').equals(id).delete()
    await db.workoutSessions.delete(id)
  })
  await rebuildDerived(ctx)
}

/** History for the generator: recent finished workouts with muscles, location and exercises used. */
export async function loadHistory(limit = 30): Promise<HistorySession[]> {
  const sessions = (await db.workoutSessions.where('status').equals('done').toArray()).sort((a, b) => (b.endedAt ?? '').localeCompare(a.endedAt ?? '')).slice(0, limit)
  const out: HistorySession[] = []
  for (const s of sessions) {
    const items = await db.sessionExercises.where('sessionId').equals(s.id).toArray()
    out.push({ endedAt: s.endedAt!, locationId: s.locationId, templateId: s.templateId, muscleSets: s.summary?.hardSets ?? {}, items: items.filter((i) => !i.isCorrective && i.status !== 'swapped').map((i) => ({ slotKey: i.slotKey, exerciseId: i.exerciseId })) })
  }
  return out
}

export async function loadExerciseStates(): Promise<Record<string, ExerciseState>> {
  return Object.fromEntries((await db.exerciseState.toArray()).map((s) => [s.exerciseId, s]))
}
