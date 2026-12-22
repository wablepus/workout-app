// Database operations of the weekly check-in (design doc 13, section 6.8): what it needs, read through the indexes (only the tiny
// tables, the targets and the exercise state, are read whole), and its save together with a changed target in one transaction, and the undo of it.
import { checkinTargetChange, checkinText, type CheckinInput, type CheckinResult } from '../core/nutrition/checkin'
import { summarizeDays, type DaySummary } from '../core/nutrition/intake'
import { gates, latestTarget, visibleTarget } from '../core/nutrition/targets'
import { currentWeight } from '../core/nutrition/trend'
import type { BodyInput, Checkin, NutritionRules, NutritionTarget } from '../core/nutrition/types'
import { addDays, todayStr, uid, WEEK_DAYS } from '../core/text'
import type { Profile, Rules } from '../core/types'
import { isWorkout } from '../core/week'
import { db, getSetting, type Settings } from './db'
import { listTargets, saveTarget, undoTarget, type TargetUndo } from './targetRepo'

const nowIso = (): string => new Date().toISOString()

/** One summary per day from `from` to `to` (both included, oldest first), through the `date` indexes. */
async function daySummaries(from: string, to: string): Promise<DaySummary[]> {
  const [entries, days] = await Promise.all([
    db.foodEntries.where('date').between(from, to, true, true).toArray(),
    db.nutritionDays.where('date').between(from, to, true, true).toArray(),
  ])
  return summarizeDays(from, to, entries, days)
}

/**
 * Everything the check-in needs, or null without a target valid today whose numbers may be shown: the safety gates of design doc 6.3
 * (an incomplete profile or no weigh-in, under 18, pregnancy, a lose goal blocked by the BMI or the eating disorder answer) hold
 * here too, not only on the screens. Weigh-ins: the windows of the
 * rate and of the fast loss rule, plus the last weigh-in before them (the weight to calculate with when there is no average).
 * Intake and workouts: the completed days before today (today is still in progress), the same days for both. Stalled: distinct exercises with the role main that have a work set in done workouts of
 * the look-back, and how many of them have stallCount at or above the limit.
 */
export async function loadCheckinInput(ctx: { rules: Rules; profile: Profile | null; settings: Settings; today?: string }): Promise<CheckinInput | null> {
  const today = ctx.today ?? todayStr()
  const r = ctx.rules.nutrition, p = ctx.profile
  if (!p || !p.sex || p.ageYears < 1 || p.heightCm < 1) return null
  const targets = await listTargets()
  const target = latestTarget(targets, today)
  if (!target) return null

  const weighDays = Math.max(r.trend.rateMaxLookbackDays, r.checkin.fastLoss.weeks * WEEK_DAYS) + r.trend.averageDays - 1
  const weighFrom = addDays(today, -weighDays)
  const [inWindow, before] = await Promise.all([db.weightEntries.where('date').between(weighFrom, today, true, true).sortBy('date'), db.weightEntries.where('date').below(weighFrom).last()])
  const weighIns = [...(before ? [before] : []), ...inWindow].map((e) => ({ date: e.date, kg: e.kg, updatedAt: e.updatedAt }))
  const g = gates({ sex: p.sex, ageYears: p.ageYears, heightCm: p.heightCm }, currentWeight(weighIns, today, r.trend)?.kg ?? null, ctx.settings.nutritionSafety, r)
  if (!visibleTarget(target, g)) return null

  const lookbackDays = r.checkin.maintenanceOffer.lookbackWeeks * WEEK_DAYS
  const sessions = (await db.workoutSessions.where('date').between(addDays(today, -Math.max(lookbackDays, WEEK_DAYS)), today, true, true).toArray()).filter(isWorkout)
  const workouts = sessions.filter((s) => s.date >= addDays(today, -WEEK_DAYS) && s.date < today).length
  const ids = sessions.filter((s) => s.date >= addDays(today, -(lookbackDays - 1))).map((s) => s.id)
  const [items, sets] = await Promise.all([db.sessionExercises.where('sessionId').anyOf(ids).toArray(), db.setLogs.where('sessionId').anyOf(ids).toArray()])
  const mainItems = new Map(items.filter((it) => it.role === 'main').map((it) => [it.id, it.exerciseId]))
  const main = [...new Set(sets.filter((x) => x.kind === 'work' && mainItems.has(x.sessionExerciseId)).map((x) => mainItems.get(x.sessionExerciseId) as string))]
  const states = await db.exerciseState.bulkGet(main)
  const stalledMain = states.filter((st) => st && st.stallCount >= r.checkin.maintenanceOffer.stallCount).length

  return {
    today, target, targets, weighIns,
    days: await daySummaries(addDays(today, -r.checkin.intakeWindowDays), addDays(today, -1)),
    mode: ctx.settings.nutritionMode, hideCalories: ctx.settings.hideCalories,
    body: { sex: p.sex, ageYears: p.ageYears, heightCm: p.heightCm, activityLevel: p.activityLevel },
    workouts, planned: p.plannedSessionsPerWeek, stalled: { main: main.length, stalledMain }, rules: r,
  }
}

interface SaveCheckinOptions {
  today: string; decision?: 'accepted' | 'declined'; acceptProtein?: boolean; target: NutritionTarget; rules: NutritionRules; body: Omit<BodyInput, 'weightKg'>
}

/** What `undoCheckin` needs: the stored row, the row the day had before (null: none) and the change of the target (null: none). */
export interface CheckinUndo { checkinId: string; previous: Checkin | null; target: TargetUndo | null }

/**
 * Stores the check-in of a day, one row per day. A second save of the same day merges into the row: the outcome, the proposal, the
 * decision and the changed target of the day stay unless the new save carries a new decision (a decline never replaces an accepted
 * change, which is already applied). The target changes only with `decision: 'accepted'` of a proposal (new energy) or
 * `acceptProtein` of an offered protein recalculation (same energy); the new target is valid from that day (`reason: 'checkin'`),
 * so a second change of the same day replaces the target of the day with both changes and keeps its note. The target and the
 * check-in are written in one transaction. The decision is stored only for a check-in that had a proposal. `undo` is what
 * `undoCheckin` needs for "Späť".
 */
export async function saveCheckinWithUndo(result: CheckinResult, i: SaveCheckinOptions): Promise<{ checkin: Checkin; undo: CheckinUndo }> {
  const view = { hideCalories: await getSetting('hideCalories'), hideWeight: await getSetting('hideWeight'), mode: await getSetting('nutritionMode') }
  const change = checkinTargetChange({ result, target: i.target, decision: i.decision, acceptProtein: i.acceptProtein, body: i.body, rules: i.rules })
  return db.transaction('rw', db.checkins, db.nutritionTargets, async () => {
    const existing = await db.checkins.where('date').equals(i.today).first()
    let targetId = existing?.targetId
    let targetUndo: TargetUndo | null = null
    if (change) {
      // the note explains an energy change with the sentence of the check-in (without numbers when the calories are hidden);
      // a second change of the same day replaces the target of the day and keeps its note
      const note = change.kcal !== i.target.kcal ? checkinText(result, i.target, view, i.rules) : i.target.validFrom === i.today ? i.target.note : undefined
      const previous = (await db.nutritionTargets.where('validFrom').equals(i.today).first()) ?? null
      const written = await saveTarget(note ? { ...change, note } : change, i.today)
      targetUndo = { written, previous }
      targetId = written.id
    }
    const decided = i.decision != null && result.proposalKcal != null
    const keep = existing?.decision != null && (!decided || (existing.decision === 'accepted' && i.decision === 'declined'))
    const row: Checkin = {
      id: existing?.id ?? uid(), date: i.today, window: { from: addDays(i.today, -WEEK_DAYS), to: addDays(i.today, -1) }, avgWeightKg: result.avgWeight?.kg ?? null,
      rateKgPerWeek: result.rate?.kgPerWeek ?? null, loggedDays: result.week.loggedDays, workouts: result.workouts, outcome: result.outcome, updatedAt: nowIso(),
    }
    if (result.week.avgKcal != null) row.avgKcal = result.week.avgKcal
    if (result.week.avgProtein != null) row.avgProteinG = result.week.avgProtein
    if (keep && existing) {
      row.outcome = existing.outcome
      if (existing.proposalKcal != null) row.proposalKcal = existing.proposalKcal
      row.decision = existing.decision
    } else if (result.proposalKcal != null) {
      row.proposalKcal = result.proposalKcal
      if (i.decision) row.decision = i.decision
    }
    if (targetId) row.targetId = targetId
    await db.checkins.put(row)
    return { checkin: row, undo: { checkinId: row.id, previous: existing ?? null, target: targetUndo } }
  })
}

/** `saveCheckinWithUndo` for a caller that offers no undo. */
export const saveCheckin = async (result: CheckinResult, i: SaveCheckinOptions): Promise<Checkin> => (await saveCheckinWithUndo(result, i)).checkin

/**
 * Undo of a saved check-in in one transaction: the target goes back and the check-in returns to the row the day had before, or is
 * removed, so it is due again with the same proposal. When the target changed meanwhile, nothing is undone (a UserError says so).
 */
export async function undoCheckin(u: CheckinUndo): Promise<void> {
  await db.transaction('rw', db.checkins, db.nutritionTargets, async () => {
    if (u.target) await undoTarget(u.target)
    if (u.previous) await db.checkins.put({ ...u.previous, updatedAt: nowIso() })
    else await db.checkins.delete(u.checkinId)
  })
}

/** The newest check-in, or null. */
export const lastCheckin = async (): Promise<Checkin | null> => (await db.checkins.orderBy('date').last()) ?? null

/** All check-ins, newest first. */
export const listCheckins = (): Promise<Checkin[]> => db.checkins.orderBy('date').reverse().toArray()
