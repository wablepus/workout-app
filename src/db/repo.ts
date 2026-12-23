// Database operations: starting and finishing a workout, logging sets, recomputing derived state, history for the generator.
import Dexie, { type Table } from 'dexie'
import { db, setSetting, getSetting, type PersonalRecord } from './db'
import { updateState, type WorkSet } from '../core/progression'
import { fractionalSets, type CountedSet } from '../core/volume'
import { buildPool, type HistorySession } from '../core/generator'
import { activeMs, supersetLetters } from '../core/session'
import { tr } from '../core/i18n'
import { countEn, exName, fmtKg, todayStr, uid } from '../core/text'
import { UserError } from '../core/errors'
import type { BanReason, CorrectiveItem, Exercise, ExercisePref, ExerciseState, Limitation, Location, Rules, Rx, SessionExercise, SetLog, Workout, WorkoutSession } from '../core/types'

/** The name stored with a workout row: in the language the workout is started in (the field keeps its old name). */
const storedName = (byId: Map<string, Exercise>, id: string): string => { const ex = byId.get(id); return ex ? exName(ex) : id }

export async function startSession(w: Workout, byId: Map<string, Exercise>, origin: 'plan' | 'manual'): Promise<string> {
  const id = uid()
  const now = new Date()
  const session: WorkoutSession = {
    id, date: todayStr(now), startedAt: now.toISOString(), locationId: w.locationId, origin, templateId: w.templateId, focus: w.focus,
    timeBudgetMin: w.budgetMin, status: 'in_progress', warmupGeneral: w.warmupGeneral, corrective: { included: w.corrective.length > 0, done: false },
    movedPatterns: w.movedPatterns, ...(w.sensitiveWrist ? { sensitiveWrist: true } : {}), updatedAt: now.toISOString(),
  }
  const items: SessionExercise[] = []
  let order = 0
  const letters = supersetLetters(w.blocks) // supersets A, B, C... (the preview shows the same letters)
  for (const [bi, b] of w.blocks.entries()) {
    const group = letters[bi] ?? undefined
    b.items.forEach((it, i) => items.push({ id: uid(), sessionId: id, order: order++, exerciseId: it.exerciseId, exerciseNameSk: storedName(byId, it.exerciseId), slotKey: it.slotKey, priority: it.priority, role: it.role, prescription: it.rx, supersetGroup: group, warmupSets: i === 0 ? b.warmupSets : 0, status: 'planned', note: it.note }))
  }
  for (const c of w.corrective) items.push(correctiveToItem(c, id, order++, byId))
  await db.transaction('rw', db.workoutSessions, db.sessionExercises, async () => {
    if (await db.workoutSessions.where('status').equals('in_progress').count()) throw new UserError(tr('Už máš rozpracovaný tréning. Najprv ho ukonči.', 'You already have a workout in progress. Finish it first.'))
    await db.workoutSessions.add(session)
    await db.sessionExercises.bulkAdd(items)
  })
  return id
}

function correctiveToItem(c: CorrectiveItem, sessionId: string, order: number, byId: Map<string, Exercise>): SessionExercise {
  return {
    id: uid(), sessionId, order, exerciseId: c.exerciseId, exerciseNameSk: storedName(byId, c.exerciseId), slotKey: `corr-${c.exerciseId}`, priority: 3, role: 'core', isCorrective: true, status: 'planned', note: c.note,
    prescription: { sets: c.sets, baseSets: c.sets, reps: c.reps ? [c.reps, c.reps] : undefined, hold: c.holdSec ? [c.holdSec, c.holdSec] : undefined, rir: null, restSec: c.restSec, loadKg: null, implementsCount: null },
  }
}

/**
 * Order of an exercise added during a workout: after the main part, before the corrective block at the end (UX-18), so the
 * block stays last. Between the last main row and the first corrective row; appended when there is no such pair.
 */
export function addedOrder(rows: Pick<SessionExercise, 'order' | 'isCorrective'>[]): number {
  const main = rows.filter((r) => !r.isCorrective).map((r) => r.order)
  const corr = rows.filter((r) => r.isCorrective).map((r) => r.order)
  const lastMain = main.length ? Math.max(...main) : null
  const firstCorr = corr.length ? Math.min(...corr) : null
  if (lastMain != null && firstCorr != null && firstCorr > lastMain) return (lastMain + firstCorr) / 2
  return Math.floor(Math.max(-1, ...rows.map((s) => s.order))) + 1
}

/** Adds an exercise to a running workout (before the corrective block); returns the id of the new row (for undo). */
export async function addExerciseToSession(sessionId: string, ex: Exercise, rx: Rx): Promise<string> {
  const order = addedOrder(await db.sessionExercises.where('sessionId').equals(sessionId).toArray())
  const id = uid()
  await db.sessionExercises.add({ id, sessionId, order, exerciseId: ex.id, exerciseNameSk: exName(ex), slotKey: `extra-${ex.id}`, priority: 2, role: 'accessory', prescription: rx, status: 'planned' })
  return id
}

/** Undo of adding an exercise: removes the row, but only while it has no logged sets (returns false otherwise). */
export async function removeEmptyExercise(seId: string): Promise<boolean> {
  return db.transaction('rw', db.sessionExercises, db.setLogs, async () => {
    if (await db.setLogs.where('sessionExerciseId').equals(seId).count()) return false
    await db.sessionExercises.delete(seId)
    return true
  })
}

/**
 * Exercise swap. If it already has logged sets, the original row is marked 'swapped' and its sets stay with it;
 * the new exercise gets a new row in the same position (otherwise the old sets would be credited to the new exercise).
 */
export async function swapExercise(se: SessionExercise, ex: Exercise, rx: Rx, note?: string): Promise<string> {
  return db.transaction('rw', db.sessionExercises, db.setLogs, async () => {
    const hasSets = (await db.setLogs.where('sessionExerciseId').equals(se.id).count()) > 0
    if (!hasSets) {
      await db.sessionExercises.update(se.id, { exerciseId: ex.id, exerciseNameSk: exName(ex), prescription: rx, note, status: 'planned', swappedFromExerciseId: se.swappedFromExerciseId ?? se.exerciseId })
      return se.id
    }
    await db.sessionExercises.update(se.id, { status: 'swapped' })
    const id = uid()
    await db.sessionExercises.add({ ...se, id, order: se.order + 0.01, exerciseId: ex.id, exerciseNameSk: exName(ex), prescription: rx, note, status: 'planned', warmupSets: 0, swappedFromExerciseId: se.exerciseId })
    return id
  })
}

/**
 * Undo of a swap: `before` is the row as it was before swapExercise, `newId` what swapExercise returned. A swap in place puts the old row back,
 * a swap that created a new row removes it and gives the original row its status back. Refused (false) once a set is logged on the new exercise.
 */
export async function revertSwap(before: SessionExercise, newId: string): Promise<boolean> {
  return db.transaction('rw', db.sessionExercises, db.setLogs, async () => {
    if (await db.setLogs.where('sessionExerciseId').equals(newId).count()) return false
    if (newId === before.id) { await db.sessionExercises.put(before); return true }
    await db.sessionExercises.delete(newId)
    await db.sessionExercises.update(before.id, { status: before.status })
    return true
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

/**
 * The sets of one exercise row keep the numbers 1..n per kind in the order they were logged. Called after a delete (inside its
 * transaction): logSet numbers a new set by the count of the sets, so a gap left by a deleted set would give two sets one number.
 */
async function renumberSets(sessionExerciseId: string): Promise<void> {
  const sets = (await db.setLogs.where('sessionExerciseId').equals(sessionExerciseId).toArray()).sort((a, b) => a.completedAt.localeCompare(b.completedAt) || a.setIndex - b.setIndex)
  const next: Partial<Record<SetLog['kind'], number>> = {}
  for (const s of sets) {
    const n = (next[s.kind] = (next[s.kind] ?? 0) + 1)
    if (s.setIndex !== n) await db.setLogs.update(s.id, { setIndex: n })
  }
}

/** Deletes a set; the sets after it move up by one number; an exercise left without sets goes back to 'planned' (also used to undo a just-logged set). */
export async function deleteSet(id: string): Promise<void> {
  await db.transaction('rw', db.setLogs, db.sessionExercises, async () => {
    const s = await db.setLogs.get(id)
    await db.setLogs.delete(id)
    if (!s) return
    await renumberSets(s.sessionExerciseId)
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
      const e1rm = fmtKg(Math.round(value * 2) / 2)
      prTexts.push(`${exName(ex)}: ${t === 'load' ? tr(`nová najvyššia váha ${fmtKg(value)}`, `new highest weight ${fmtKg(value)}`)
        : t === 'e1rm' ? tr(`nový odhad 1RM ${e1rm}`, `new 1RM estimate ${e1rm}`)
          : tr(`nový rekord ${value} opakovaní`, `new record of ${countEn(value, 'rep', 'reps')}`)}`)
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

/**
 * A row that finishing marked skipped: it was still planned and had no set. The mark is a plain property of the stored row (not an
 * index, so the database schema stays as it is). reopenSession puts back exactly these rows and leaves the exercises the person
 * skipped by hand as they are. A workout finished before the mark existed has none: reopened, its skipped rows stay skipped and
 * the person puts them back in the plan of the workout.
 */
type FinishedRow = SessionExercise
const finishedRows = (): Table<FinishedRow, string> => db.sessionExercises as Table<FinishedRow, string>

/** Finishing a workout: summary, records, per-exercise progression and pattern carry-over. All in one transaction; a second call changes nothing. */
export async function finishSession(sessionId: string, ctx: Omit<ProgressCtx, 'limitations' | 'prefs'>, opts: { endedAt?: string } = {}): Promise<WorkoutSession> {
  return db.transaction('rw', PROGRESS_TABLES(), async () => {
    const session = await db.workoutSessions.get(sessionId)
    if (!session) throw new UserError(tr('Tréning sa nenašiel.', 'The workout was not found.'))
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
    for (const it of items) if (it.status === 'planned' && !sets.some((s) => s.sessionExerciseId === it.id)) await finishedRows().update(it.id, { status: 'skipped', skippedByFinish: true })
    await db.exerciseState.bulkPut(Object.values(res.states))
    if (res.records.length) await db.personalRecords.bulkAdd(res.records)

    const correctiveItems = items.filter((i) => i.isCorrective)
    const correctiveDone = correctiveItems.length > 0 && correctiveItems.every((i) => sets.some((s) => s.sessionExerciseId === i.id))
    const tilt = limitations.find((l) => l.code === 'pelvic_tilt' && l.status === 'active')?.pelvicTiltType ?? 'unknown'
    if (correctiveDone) await db.correctiveLogs.add({ id: uid(), date: session.date, type: tilt, sessionId, exerciseIds: correctiveItems.map((i) => i.exerciseId) })

    // the time the workout was open: a workout opened again does not count the hours it stayed closed
    const durationMin = Math.max(1, Math.round(activeMs(session, new Date(endedAt).getTime()) / 60000))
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
 * A finished workout that ended today: the only kind whose finishing can be taken back (reopenSession). The day is the local
 * day of the end, not of the start; `today` is the local day 'YYYY-MM-DD' (a screen passes the one it re-renders on).
 */
export const endedToday = (s: Pick<WorkoutSession, 'status' | 'endedAt'>, today: string = todayStr()): boolean =>
  s.status === 'done' && !!s.endedAt && todayStr(new Date(s.endedAt)) === today

/**
 * Takes finishing back ("Pokračovať v tréningu" in the summary and in the history detail). Only for a workout that is done and
 * ended today (local date), and only while no other workout is in progress. The workout is in progress again, without its end
 * time and summary; the exercises that finishing marked skipped are planned again; the corrective log written for this workout is
 * removed; progression, records and the summaries of the other workouts are recomputed from the rest of the history
 * (rebuildDerived), so they are what they were before this workout was finished.
 * The stretch it stayed closed (from its end to now) is kept in `pauses`, so its duration counts only the time it was open.
 * The carry-over setting stays as finishing left it: finishing the workout again derives the same change from the same workout.
 * A workout that is already in progress is returned as it is (a double tap).
 */
export async function reopenSession(sessionId: string, ctx: Omit<ProgressCtx, 'limitations' | 'prefs'>): Promise<WorkoutSession> {
  return db.transaction('rw', PROGRESS_TABLES(), async () => {
    const session = await db.workoutSessions.get(sessionId)
    if (!session) throw new UserError(tr('Tréning sa nenašiel.', 'The workout was not found.'))
    if (session.status === 'in_progress') return session
    if (!endedToday(session)) throw new UserError(tr('Pokračovať sa dá len v tréningu ukončenom dnes.', 'Only a workout finished today can be continued.'))
    if (await db.workoutSessions.where('status').equals('in_progress').count()) throw new UserError(tr('Už máš rozpracovaný tréning. Najprv ho ukonči.', 'You already have a workout in progress. Finish it first.'))
    const { endedAt, summary: _summary, ...rest } = session
    void _summary
    const now = new Date().toISOString()
    const pauses = endedAt ? [...(session.pauses ?? []), { from: endedAt, to: now }] : session.pauses
    const open: WorkoutSession = { ...rest, status: 'in_progress', corrective: { included: session.corrective.included, done: false }, ...(pauses ? { pauses } : {}), updatedAt: now }
    await db.workoutSessions.put(open)
    const withSets = new Set((await db.setLogs.where('sessionId').equals(sessionId).toArray()).map((s) => s.sessionExerciseId))
    for (const it of await finishedRows().where('sessionId').equals(sessionId).toArray()) {
      if (it.skippedByFinish && it.status === 'skipped' && !withSets.has(it.id)) await finishedRows().update(it.id, { status: 'planned', skippedByFinish: undefined })
    }
    await db.correctiveLogs.filter((c) => c.sessionId === sessionId).delete()
    await rebuildDerived(ctx)
    return open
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
    if (!session) throw new UserError(tr('Tréning sa nenašiel.', 'The workout was not found.'))
    if (session.status !== 'in_progress') return session.status
    if (await db.setLogs.where('sessionId').equals(sessionId).count()) return 'has_sets' as const // a set was logged meanwhile
    const now = new Date().toISOString()
    await db.workoutSessions.update(sessionId, { status: 'abandoned', endedAt: now, updatedAt: now })
    return 'abandoned' as const
  })
  if (status === 'has_sets') return closeStaleSession(sessionId, ctx)
  return status === 'done' ? 'finished' : 'abandoned'
}

/**
 * Recomputes progression and records from the whole history (after deleting a workout, after an import, after a rules change,
 * after editing a finished workout). The summary of each workout (volume, sets per muscle, records) follows the same history;
 * its duration stays, and the records of a workout at a location that no longer exists are kept as they were.
 */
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
    const changed: WorkoutSession[] = []
    for (const s of sessions) {
      const res = computeSessionProgress(s, itemsBy.get(s.id) ?? [], setsBy.get(s.id) ?? [], states, full, s.endedAt ?? s.startedAt)
      records.push(...res.records)
      if (!s.summary) continue
      const located = locations.some((l) => l.id === s.locationId)
      const summary = { ...s.summary, totalVolumeKg: res.volume, hardSets: res.hardSets, prs: located ? res.prTexts : s.summary.prs }
      if (JSON.stringify(summary) !== JSON.stringify(s.summary)) changed.push({ ...s, summary, updatedAt: new Date().toISOString() })
    }
    await db.exerciseState.clear()
    await db.personalRecords.clear()
    await db.exerciseState.bulkPut(Object.values(states))
    await db.personalRecords.bulkAdd(records)
    if (changed.length) await db.workoutSessions.bulkPut(changed)
  })
}

/** Corrects a set of a finished workout (history); progression, records and summaries are recomputed in the same transaction. */
export async function updateFinishedSet(id: string, patch: Partial<Pick<SetLog, 'loadKg' | 'reps' | 'holdSec' | 'rir'>>, ctx: Omit<ProgressCtx, 'limitations' | 'prefs'>): Promise<void> {
  await db.transaction('rw', PROGRESS_TABLES(), async () => {
    await db.setLogs.update(id, patch)
    await rebuildDerived(ctx)
  })
}

/** Deletes a set of a finished workout; the sets after it move up by one number; an exercise left without sets counts as skipped. Then the same recompute. */
export async function deleteFinishedSet(id: string, ctx: Omit<ProgressCtx, 'limitations' | 'prefs'>): Promise<void> {
  await db.transaction('rw', PROGRESS_TABLES(), async () => {
    const s = await db.setLogs.get(id)
    if (!s) return
    await db.setLogs.delete(id)
    await renumberSets(s.sessionExerciseId)
    const left = await db.setLogs.where('sessionExerciseId').equals(s.sessionExerciseId).count()
    const se = await db.sessionExercises.get(s.sessionExerciseId)
    if (!left && se?.status === 'done') await db.sessionExercises.update(se.id, { status: 'skipped' })
    await rebuildDerived(ctx)
  })
}

/** Everything "Moje tréningy" and the summary comparison need for some exercises: their sets, the rows and the workouts. */
export async function loadExerciseLogData(exerciseIds: string[]): Promise<{ sessions: WorkoutSession[]; items: SessionExercise[]; sets: SetLog[] }> {
  const sets = (await Promise.all(exerciseIds.map((id) => db.setLogs.where('[exerciseId+completedAt]').between([id, Dexie.minKey], [id, Dexie.maxKey]).toArray()))).flat()
  const sessionIds = [...new Set(sets.map((s) => s.sessionId))]
  const rowIds = [...new Set(sets.map((s) => s.sessionExerciseId))]
  const sessions = (await db.workoutSessions.bulkGet(sessionIds)).filter((s): s is WorkoutSession => !!s)
  const items = (await db.sessionExercises.bulkGet(rowIds)).filter((s): s is SessionExercise => !!s)
  return { sessions, items, sets }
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

/**
 * "Neponúkať tento cvik": the exercise is banned (never in a plan or among substitutes) until the user cancels it; the reason
 * and the date are shown in the list of hidden exercises. Favourite is cleared (a banned exercise cannot be a favourite),
 * the own note stays. Returns the previous preference, so the change can be undone with restorePref.
 */
export async function hideExercise(exerciseId: string, reason?: BanReason): Promise<ExercisePref | undefined> {
  return db.transaction('rw', db.exercisePrefs, async () => {
    const prev = await db.exercisePrefs.get(exerciseId)
    const now = new Date().toISOString()
    await db.exercisePrefs.put({ exerciseId, favorite: false, banned: true, ...(prev?.note ? { note: prev.note } : {}), ...(reason ? { bannedReason: reason } : {}), bannedAt: now, updatedAt: now })
    return prev
  })
}

/** Cancels hiding: the exercise is offered again (the own note stays). */
export async function unhideExercise(exerciseId: string): Promise<void> {
  await db.transaction('rw', db.exercisePrefs, async () => {
    const prev = await db.exercisePrefs.get(exerciseId)
    if (!prev) return
    const { bannedReason: _r, bannedAt: _a, ...rest } = prev
    void _r; void _a
    await db.exercisePrefs.put({ ...rest, banned: false, updatedAt: new Date().toISOString() })
  })
}

/**
 * Saves the favourite mark or the own note of an exercise and keeps the rest of the preference (why and since when it is
 * hidden). Marking a hidden exercise as a favourite offers it again. An empty note is removed.
 */
export async function savePref(exerciseId: string, patch: { favorite?: boolean; note?: string }): Promise<void> {
  await db.transaction('rw', db.exercisePrefs, async () => {
    const prev = await db.exercisePrefs.get(exerciseId)
    const next: ExercisePref = { exerciseId, favorite: false, banned: false, ...prev, updatedAt: new Date().toISOString() }
    if (patch.favorite !== undefined) next.favorite = patch.favorite
    if (patch.favorite) { next.banned = false; delete next.bannedReason; delete next.bannedAt }
    if (patch.note !== undefined) { const t = patch.note.trim(); if (t) next.note = t; else delete next.note }
    await db.exercisePrefs.put(next)
  })
}

/** Undo of hideExercise: puts the previous preference back (none = no preference row). */
export async function restorePref(exerciseId: string, prev: ExercisePref | undefined): Promise<void> {
  if (prev) await db.exercisePrefs.put(prev)
  else await db.exercisePrefs.delete(exerciseId)
}

export async function loadExerciseStates(): Promise<Record<string, ExerciseState>> {
  return Object.fromEntries((await db.exerciseState.toArray()).map((s) => [s.exerciseId, s]))
}
