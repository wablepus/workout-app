// Set order during a workout (pure functions, tested). A superset alternates exercises in rounds and the rest comes only after the last exercise of a round.
import type { Exercise, Rx, SessionExercise, SetLog, WorkoutSession } from './types'

export interface Target { item: SessionExercise; setNo: number; restSec: number }

const workDone = (sets: SetLog[], id: string) => sets.filter((s) => s.sessionExerciseId === id && s.kind === 'work').length
const inactive = (it: SessionExercise) => it.status === 'skipped' || it.status === 'swapped'
const byOrder = (a: SessionExercise, b: SessionExercise) => a.order - b.order
/** A stand-in for the set that is about to be logged (only the row and the kind matter to the functions below). */
const pendingSet = (it: SessionExercise): SetLog => ({ id: '', sessionId: it.sessionId, sessionExerciseId: it.id, exerciseId: it.exerciseId, setIndex: 0, kind: 'work', loadKg: null, reps: null, holdSec: null, rir: null, completedAt: '' })

/** Blocks: consecutive items with the same superset form one block. */
export function blocksOf(items: SessionExercise[]): SessionExercise[][] {
  const blocks: SessionExercise[][] = []
  for (const it of [...items].sort(byOrder)) {
    if (inactive(it)) continue
    const prev = blocks[blocks.length - 1]
    if (it.supersetGroup && prev && prev[0].supersetGroup === it.supersetGroup) prev.push(it)
    else blocks.push([it])
  }
  return blocks
}

/** Rest after a round of a block: the longest rest of its exercises. The preview shows the same number ("prestávka po kole"). */
export const roundRestSec = (rxs: Pick<Rx, 'restSec'>[]): number => (rxs.length ? Math.max(...rxs.map((r) => r.restSec)) : 0)

/** Superset letters for the blocks of a plan in order (A, B, C...); null for a block with one exercise. */
export function supersetLetters(blocks: { items: unknown[] }[]): (string | null)[] {
  let n = 0
  return blocks.map((b) => (b.items.length > 1 ? String.fromCharCode(65 + n++) : null))
}

function nextInBlockList(b: SessionExercise[], sets: SetLog[]): Target | null {
  const max = Math.max(...b.map((i) => i.prescription.sets))
  for (let r = 0; r < max; r++) for (let k = 0; k < b.length; k++) {
    const it = b[k]
    if (r < it.prescription.sets && workDone(sets, it.id) <= r) {
      const lastInRound = !b.slice(k + 1).some((o) => r < o.prescription.sets)
      return { item: it, setNo: r + 1, restSec: lastInRound ? roundRestSec(b.map((o) => o.prescription)) : 0 }
    }
  }
  return null
}

export function nextTarget(items: SessionExercise[], sets: SetLog[]): Target | null {
  for (const b of blocksOf(items)) { const t = nextInBlockList(b, sets); if (t) return t }
  return null
}

/** Next set in the block of a manually selected exercise (so the app does not jump back to the start of the plan after logging). */
export function nextInBlock(selectedId: string, items: SessionExercise[], sets: SetLog[]): Target | null {
  const block = blocksOf(items).find((b) => b.some((i) => i.id === selectedId))
  return block ? nextInBlockList(block, sets) : null
}

/**
 * Rest after logging a set: 0 inside a superset before the last exercise of the round, the round rest after it
 * (roundRestSec, the same number as in the preview), and 0 after the last set of the whole workout.
 */
export function restAfter(itemId: string, items: SessionExercise[], setsBefore: SetLog[]): number {
  const it = items.find((i) => i.id === itemId)
  if (!it) return 0
  if (!nextTarget(items, [...setsBefore, pendingSet(it)])) return 0 // nothing left to do: no rest after the last set
  const block = blocksOf(items).find((b) => b.some((i) => i.id === itemId))
  if (!block) return it.prescription.restSec
  const round = workDone(setsBefore, itemId) // round in which the set is being logged (from 0)
  const k = block.findIndex((i) => i.id === itemId)
  const lastInRound = !block.slice(k + 1).some((o) => round < o.prescription.sets)
  return lastInRound ? roundRestSec(block.map((o) => o.prescription)) : 0
}

/** In a superset: the exercise that follows right away, without a rest, after a set of this one (A2 after A1); otherwise null. */
export function chainedNext(itemId: string, items: SessionExercise[], setsBefore: SetLog[]): SessionExercise | null {
  const it = items.find((i) => i.id === itemId)
  if (!it?.supersetGroup || restAfter(itemId, items, setsBefore) !== 0) return null
  const t = nextInBlock(itemId, items, [...setsBefore, pendingSet(it)])
  return t && t.item.id !== itemId ? t.item : null
}

/**
 * What the main button does for the exercise on screen: 'log' = log its next set; 'next' = its prescribed work sets are all
 * logged, so the button leads to the first exercise in plan order that still has a set to do; 'finish' = they are all logged and
 * no exercise has a set left. `extraSet`: the person asked for one more set than prescribed. A corrective item always logs.
 */
export type ExerciseStep = { kind: 'log' } | { kind: 'next'; item: SessionExercise } | { kind: 'finish' }
export function exerciseStep(item: SessionExercise, items: SessionExercise[], sets: SetLog[], extraSet = false): ExerciseStep {
  if (item.isCorrective || extraSet || workDone(sets, item.id) < item.prescription.sets) return { kind: 'log' }
  const t = nextTarget(items, sets)
  return t ? { kind: 'next', item: t.item } : { kind: 'finish' }
}

/**
 * The exercise the screen moves to once a set of `item` is logged, when that is another exercise; null when the screen stays on
 * the same one or nothing is left to do. With an exercise selected by the person (`selectedId`) the screen stays in its block
 * while the block has a set to do, otherwise it follows the plan order. `setsAfter`: the sets with the one just logged.
 */
export function exerciseAfterSet(item: SessionExercise, selectedId: string | null, items: SessionExercise[], setsAfter: SetLog[]): SessionExercise | null {
  const t = (selectedId ? nextInBlock(selectedId, items, setsAfter) : null) ?? nextTarget(items, setsAfter)
  return t && t.item.id !== item.id ? t.item : null
}

/** A workout counts as forgotten when its last set (or its start, without a set) is at least this many hours old. */
export const STALE_HOURS = 3
/** Nothing has been logged since `sinceIso` for STALE_HOURS or longer (`nowMs`: the current time in milliseconds). */
export const isStale = (sinceIso: string, nowMs: number): boolean => (nowMs - new Date(sinceIso).getTime()) / 36e5 >= STALE_HOURS

/**
 * The time a workout was really open, in milliseconds: from its start to `untilMs`, without the stretches it stayed closed between
 * its end and the moment it was opened again (WorkoutSession.pauses). A pause counts only where it lies before `untilMs`, so a
 * workout closed at the time of a set logged before the pause keeps the time up to that set.
 */
export function activeMs(s: Pick<WorkoutSession, 'startedAt' | 'pauses'>, untilMs: number): number {
  const start = new Date(s.startedAt).getTime()
  let open = untilMs - start
  for (const p of s.pauses ?? []) open -= Math.max(0, Math.min(new Date(p.to).getTime(), untilMs) - Math.max(new Date(p.from).getTime(), start))
  return Math.max(0, open)
}

const DOUBLE_TAP_MS = 800
const SET_LOCK_MS = 2000
/**
 * The main button ignores taps for a moment after it logged something (`sinceMs`). A slip of the thumb right after a tap is
 * ignored everywhere (`brief`: the items of the corrective block, which are ticked off one after another, and the step to the
 * next exercise). After a set of an exercise the lock is longer: no set is done within two seconds, and the screen may have moved
 * to another exercise (a superset), where a second tap would log a set nobody did. The lengths are interface decisions.
 */
export const logLocked = (sinceMs: number, nowMs: number, brief: boolean): boolean => nowMs - sinceMs < (brief ? DOUBLE_TAP_MS : SET_LOCK_MS)

/** Superset badge such as "A1": the letter and the place of the exercise in the superset (a swapped row is replaced by its new row). */
export function supersetBadge(items: SessionExercise[], item: SessionExercise): string | null {
  if (!item.supersetGroup) return null
  const group = items.filter((i) => i.supersetGroup === item.supersetGroup && i.status !== 'swapped').sort(byOrder)
  const k = group.findIndex((i) => i.id === item.id)
  return k >= 0 ? `${item.supersetGroup}${k + 1}` : item.supersetGroup
}

/**
 * "Cvik X z Y" in the workout header: positions of the plan, stable during the workout. A swapped row is replaced by its new row,
 * skipped exercises keep their place and the whole corrective block is one position. at = 0 when the item is not in the plan.
 */
export function planPosition(items: SessionExercise[], activeId: string | null | undefined): { at: number; total: number } {
  const keys: string[] = []
  let at = 0
  const onlyCorrective = items.length > 0 && items.every((i) => i.isCorrective) // a standalone corrective block counts its exercises
  for (const it of [...items].sort(byOrder)) {
    if (it.status === 'swapped') continue
    const key = it.isCorrective && !onlyCorrective ? 'corrective' : it.id
    if (!keys.includes(key)) keys.push(key)
    if (it.id === activeId) at = keys.indexOf(key) + 1
  }
  return { at, total: keys.length }
}

/**
 * "Minule" comes from the exercise's progression state, which only work sets on reps of the main part feed. A corrective item
 * or a hold is another kind of prescription, so the reps of a regular set would mislead there (U-13).
 */
export const showsLastTime = (item: Pick<SessionExercise, 'isCorrective' | 'prescription'>): boolean => !item.isCorrective && !!item.prescription.reps && !item.prescription.hold

/** Interval hold timer (e.g. 10 holds of 6 s): holds done and the end of the running hold. */
export interface HoldRun { done: number; endAt: number | null }
export const HOLD_IDLE: HoldRun = { done: 0, endAt: null }
/** Starts the next hold when none is running and some are left; the pause between holds is up to the user (a tap). */
export const startHold = (r: HoldRun, total: number, holdSec: number, now: number): HoldRun => (r.endAt != null || r.done >= total ? r : { done: r.done, endAt: now + holdSec * 1000 })
/** At time now: a running hold whose time is up counts as done; ended = it has just ended (sound and vibration). */
export function tickHold(r: HoldRun, now: number): { run: HoldRun; ended: boolean } {
  if (r.endAt == null || now < r.endAt) return { run: r, ended: false }
  return { run: { done: r.done + 1, endAt: null }, ended: true }
}
/** Stops the running hold without counting it. */
export const cancelHold = (r: HoldRun): HoldRun => ({ done: r.done, endAt: null })

export interface ExerciseProgress { item: SessionExercise; done: number; total: number }

/** Progress by exercise for the workout header: active exercises in plan order, plus set totals (logged sets of skipped or swapped exercises count too). */
export function progressOf(items: SessionExercise[], sets: SetLog[]): { list: ExerciseProgress[]; doneSets: number; totalSets: number } {
  const list = blocksOf(items).flat().map((item) => ({ item, done: workDone(sets, item.id), total: item.prescription.sets }))
  const inactiveSets = items.filter(inactive).reduce((n, it) => n + workDone(sets, it.id), 0)
  const doneSets = sets.filter((s) => s.kind === 'work').length
  return { list, doneSets, totalSets: list.reduce((n, p) => n + Math.max(p.total, p.done), 0) + inactiveSets }
}

export interface PrefillInput {
  rx: Rx
  /** last work set of this exercise in the current workout */
  lastInSession: Pick<SetLog, 'loadKg' | 'reps' | 'holdSec'> | null
  /** suggested load for this location (progression) */
  suggestedLoad?: number | null
  /** load and reps of the previous workout with this exercise */
  lastLoadKg?: number | null
  lastReps?: number[]
  /** load the person picked themselves for this exercise in this workout; used only when nothing above is known */
  chosenLoad?: number | null
  /** the person made that choice, also when it was "no load" (chosenLoad null) */
  loadChosen?: boolean
  /** how many work sets are already logged (index of the set being prefilled) */
  setIndex: number
  /** loads available at the location (null = bodyweight); empty when the exercise has no load */
  options: (number | null)[]
  includeBodyweight: boolean
}

/** The load the inputs should start with, before it is matched to the loads of the location; null = nothing is known yet. */
const wantedLoad = (p: PrefillInput): number | null =>
  p.lastInSession ? p.lastInSession.loadKg : p.rx.loadKg ?? p.suggestedLoad ?? p.lastLoadKg ?? p.chosenLoad ?? null

/**
 * The person has to pick the weight before the set can be logged (one tap must not log a weight nobody chose):
 * - an exercise with an external load, when nothing is known about the weight (no prescription, suggestion, previous workout,
 *   set of this workout or choice);
 * - an exercise that can be done with a weight or without one ('bodyweight_plus_external' with weights at the location), under the
 *   same conditions; "no load" counts as known once the exercise was done or chosen that way (the picker offers "Bez záťaže").
 * A pure bodyweight exercise (also with an optional backpack), isometrics and mobility keep their honest default: no load.
 */
export function needsLoadChoice(ex: Pick<Exercise, 'loadType'>, p: PrefillInput): boolean {
  if (!p.options.some((o) => o != null) || wantedLoad(p) != null) return false
  if (ex.loadType === 'external') return true
  return ex.loadType === 'bodyweight_plus_external' && !p.lastInSession && !p.lastReps?.length && !p.loadChosen
}

/**
 * Values the set inputs start with: the last set of this workout, else the suggestion for this location, else the previous workout, else the prescription.
 * Reps from the previous workout are reused only with the same load (after a load jump the bottom of the range is the honest start). RIR is never prefilled.
 * `ex`: on the first use of an exercise the weight is the person's own choice by the rule of the first weight, which names the top
 * of the rep range (firstLoadRule in core/text.ts); the reps then start at that top, so confirming the set logs what the rule asked for.
 */
export function prefillFor(p: PrefillInput, ex?: Pick<Exercise, 'loadType'>): { load: number | null; reps: number; hold: number } {
  const last = p.lastInSession
  const want = wantedLoad(p)
  const nums = p.options.filter((o): o is number => o != null)
  let load: number | null = null
  if (p.options.length) {
    if (want == null) load = p.includeBodyweight || !nums.length ? null : nums[0]
    else if (p.options.includes(want)) load = want
    else load = nums.length ? nums.reduce((b, w) => (Math.abs(w - want) < Math.abs(b - want) ? w : b), nums[0]) : null
  }
  const sameLoad = (p.lastLoadKg ?? null) === load
  // would the weight have to be chosen if the person had not chosen yet: then it is (or will be) their choice by that rule
  const byFirstLoadRule = !!ex && needsLoadChoice(ex, { ...p, chosenLoad: null, loadChosen: false })
  const reps = last?.reps ?? (sameLoad ? p.lastReps?.[p.setIndex] : undefined) ?? p.rx.reps?.[byFirstLoadRule ? 1 : 0] ?? 10
  const hold = last?.holdSec ?? (p.rx.hold ? Math.round((p.rx.hold[0] + p.rx.hold[1]) / 2) : 30)
  return { load, reps, hold }
}
