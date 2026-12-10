// Operácie nad databázou: štart a ukončenie tréningu, zápis sérií, história pre generátor.
import { db, setSetting, getSetting, type PersonalRecord } from './db'
import { updateState, type WorkSet } from '../core/progression'
import { fractionalSets, type CountedSet } from '../core/volume'
import { fmtKg, todayStr, uid } from '../core/text'
import type { CorrectiveItem, Exercise, ExerciseState, Location, Rules, SessionExercise, SetLog, Workout, WorkoutSession } from '../core/types'
import type { HistorySession } from '../core/generator'

export async function startSession(w: Workout, byId: Map<string, Exercise>, origin: 'plan' | 'manual', correctiveType: 'anterior' | 'posterior' | 'unknown'): Promise<string> {
  const id = uid()
  const now = new Date()
  const session: WorkoutSession = {
    id, date: todayStr(now), startedAt: now.toISOString(), locationId: w.locationId, origin, templateId: w.templateId, focus: w.focus,
    timeBudgetMin: w.budgetMin, status: 'in_progress', warmupGeneral: w.warmupGeneral, corrective: { included: w.corrective.length > 0, done: false },
    movedPatterns: w.movedPatterns, updatedAt: now.toISOString(),
  }
  const items: SessionExercise[] = []
  let order = 0
  w.blocks.forEach((b, bi) => {
    const group = b.items.length > 1 ? String.fromCharCode(65 + bi) : undefined
    for (const it of b.items) items.push({ id: uid(), sessionId: id, order: order++, exerciseId: it.exerciseId, exerciseNameSk: byId.get(it.exerciseId)?.nameSk ?? it.exerciseId, slotKey: it.slotKey, priority: it.priority, role: it.role, prescription: it.rx, supersetGroup: group, status: 'planned', note: it.note })
  })
  for (const c of w.corrective) items.push(correctiveToItem(c, id, order++, byId))
  void correctiveType
  await db.transaction('rw', db.workoutSessions, db.sessionExercises, async () => { await db.workoutSessions.add(session); await db.sessionExercises.bulkAdd(items) })
  return id
}

function correctiveToItem(c: CorrectiveItem, sessionId: string, order: number, byId: Map<string, Exercise>): SessionExercise {
  return {
    id: uid(), sessionId, order, exerciseId: c.exerciseId, exerciseNameSk: byId.get(c.exerciseId)?.nameSk ?? c.exerciseId, slotKey: `corr-${c.exerciseId}`, priority: 3, role: 'core', isCorrective: true, status: 'planned',
    prescription: { sets: c.sets, reps: c.reps ? [c.reps, c.reps] : undefined, hold: c.holdSec ? [c.holdSec, c.holdSec] : undefined, rir: null, restSec: c.restSec, loadKg: null, implementsCount: null },
  }
}

export async function addExerciseToSession(sessionId: string, ex: Exercise, rx: SessionExercise['prescription']): Promise<void> {
  const last = await db.sessionExercises.where('sessionId').equals(sessionId).toArray()
  const order = Math.max(-1, ...last.map((s) => s.order)) + 1
  await db.sessionExercises.add({ id: uid(), sessionId, order, exerciseId: ex.id, exerciseNameSk: ex.nameSk, slotKey: `extra-${ex.id}`, priority: 2, role: 'accessory', prescription: rx, status: 'planned' })
}

export async function swapExercise(se: SessionExercise, ex: Exercise, rx: SessionExercise['prescription'], note?: string): Promise<void> {
  await db.sessionExercises.update(se.id, { exerciseId: ex.id, exerciseNameSk: ex.nameSk, prescription: rx, note, status: 'planned', swappedFromExerciseId: se.swappedFromExerciseId ?? se.exerciseId })
}

export async function logSet(se: SessionExercise, v: { loadKg: number | null; reps: number | null; holdSec: number | null; rir: number | null; kind?: 'warmup' | 'work' }): Promise<SetLog> {
  const done = await db.setLogs.where('sessionExerciseId').equals(se.id).toArray()
  const setIndex = done.filter((s) => s.kind === (v.kind ?? 'work')).length + 1
  const log: SetLog = { id: uid(), sessionId: se.sessionId, sessionExerciseId: se.id, exerciseId: se.exerciseId, setIndex, kind: v.kind ?? 'work', loadKg: v.loadKg, reps: v.reps, holdSec: v.holdSec, rir: v.rir, completedAt: new Date().toISOString() }
  await db.setLogs.add(log)
  await db.sessionExercises.update(se.id, { status: 'done' })
  return log
}

export async function deleteSet(id: string): Promise<void> { await db.setLogs.delete(id) }
export async function skipExercise(seId: string): Promise<void> { await db.sessionExercises.update(seId, { status: 'skipped' }) }

export async function abandonSession(id: string): Promise<void> {
  await db.workoutSessions.update(id, { status: 'abandoned', endedAt: new Date().toISOString(), updatedAt: new Date().toISOString() })
}

export async function deleteSession(id: string): Promise<void> {
  await db.transaction('rw', db.workoutSessions, db.sessionExercises, db.setLogs, async () => {
    await db.setLogs.where('sessionId').equals(id).delete()
    await db.sessionExercises.where('sessionId').equals(id).delete()
    await db.workoutSessions.delete(id)
  })
}

/** Ukončenie tréningu: súhrn, rekordy, progresia pre každý cvik zvlášť a prenos vzorov, ktoré sa doma nedajú. */
export async function finishSession(sessionId: string, byId: Map<string, Exercise>, rules: Rules, locations: Location[]): Promise<WorkoutSession> {
  const session = await db.workoutSessions.get(sessionId)
  if (!session) throw new Error('Tréning sa nenašiel')
  const items = await db.sessionExercises.where('sessionId').equals(sessionId).toArray()
  const sets = await db.setLogs.where('sessionId').equals(sessionId).toArray()
  const loc = locations.find((l) => l.id === session.locationId)
  const endedAt = new Date()
  const prs: string[] = []
  const counted: CountedSet[] = []
  let volume = 0

  for (const it of items) {
    const ex = byId.get(it.exerciseId)
    const mine = sets.filter((s) => s.sessionExerciseId === it.id)
    const work = mine.filter((s) => s.kind === 'work')
    if (!work.length) { if (it.status === 'planned') await db.sessionExercises.update(it.id, { status: 'skipped' }); continue }
    if (!ex || it.isCorrective) continue
    for (const s of work) { counted.push({ exercise: ex, rir: s.rir, kind: 'work', isHold: s.holdSec != null && s.reps == null }); if (s.loadKg != null && s.reps != null) volume += s.loadKg * s.reps }
    if (!loc) continue
    const rx = it.prescription
    const target = { repMin: rx.reps?.[0] ?? 8, repMax: rx.reps?.[1] ?? 15, rirHigh: rx.rir?.[1] ?? 3, sets: rx.sets }
    const ws: WorkSet[] = work.map((s) => ({ loadKg: s.loadKg, reps: s.reps, holdSec: s.holdSec, rir: s.rir }))
    const prev = await db.exerciseState.get(ex.id)
    const res = updateState({ exercise: ex, state: prev, workSets: ws, location: loc, rules, target, nowIso: endedAt.toISOString() })
    await db.exerciseState.put(res.state)
    for (const t of res.prs) {
      const value = t === 'load' ? res.state.bestLoadKg! : t === 'e1rm' ? res.state.bestE1rm! : res.state.bestReps!
      const rec: PersonalRecord = { id: uid(), exerciseId: ex.id, type: t, value, loadKg: res.state.bestLoadKg ?? undefined, reps: res.state.bestReps ?? undefined, sessionId, date: session.date }
      await db.personalRecords.add(rec)
      prs.push(t === 'load' ? `${ex.nameSk}: nová najvyššia váha ${fmtKg(value)}` : t === 'e1rm' ? `${ex.nameSk}: nový odhad 1RM ${fmtKg(Math.round(value * 2) / 2)}` : `${ex.nameSk}: nový rekord ${value} opakovaní`)
    }
  }

  const correctiveItems = items.filter((i) => i.isCorrective)
  const correctiveDone = correctiveItems.length > 0 && correctiveItems.every((i) => sets.some((s) => s.sessionExerciseId === i.id))
  if (correctiveDone) await db.correctiveLogs.add({ id: uid(), date: session.date, type: 'unknown', sessionId, exerciseIds: correctiveItems.map((i) => i.exerciseId) })

  const hardSets = fractionalSets(counted, rules)
  const done: WorkoutSession = { ...session, status: 'done', endedAt: endedAt.toISOString(), corrective: { included: session.corrective.included, done: correctiveDone }, updatedAt: endedAt.toISOString(),
    summary: { durationMin: Math.max(1, Math.round((endedAt.getTime() - new Date(session.startedAt).getTime()) / 60000)), totalVolumeKg: Math.round(volume), hardSets, prs } }
  await db.workoutSessions.put(done)

  // prenos vzorov: doma sa nedajú -> do ďalšieho tréningu v posilňovni; hotové v posilňovni sa odoberú
  const carry = new Set(await getSetting('carryOver'))
  if (loc?.kind === 'gym') for (const it of items) { const p = byId.get(it.exerciseId)?.pattern; if (p && sets.some((s) => s.sessionExerciseId === it.id && s.kind === 'work')) carry.delete(p) }
  else for (const p of session.movedPatterns ?? []) carry.add(p)
  await setSetting('carryOver', [...carry])
  return done
}

/** História pre generátor: posledné dokončené tréningy so svalmi, miestom a použitými cvikmi. */
export async function loadHistory(limit = 30): Promise<HistorySession[]> {
  const sessions = (await db.workoutSessions.where('status').equals('done').toArray()).sort((a, b) => (b.endedAt ?? '').localeCompare(a.endedAt ?? '')).slice(0, limit)
  const out: HistorySession[] = []
  for (const s of sessions) {
    const items = await db.sessionExercises.where('sessionId').equals(s.id).toArray()
    out.push({ endedAt: s.endedAt!, locationId: s.locationId, templateId: s.templateId, muscleSets: s.summary?.hardSets ?? {}, items: items.filter((i) => !i.isCorrective).map((i) => ({ slotKey: i.slotKey, exerciseId: i.exerciseId })) })
  }
  return out
}

export async function loadExerciseStates(): Promise<Record<string, ExerciseState>> {
  return Object.fromEntries((await db.exerciseState.toArray()).map((s) => [s.exerciseId, s]))
}
