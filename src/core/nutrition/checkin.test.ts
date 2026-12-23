// The weekly check-in (design doc 13, section 6.8): the decision table row by row, the limits of a proposal, the fast loss rule,
// the protein recalculation, the maintenance offer, when the check-in is due, its sentence and what an accepted check-in changes.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import rulesJson from '../../../data/rules.json'
import { setLang } from '../i18n'
import { addDays } from '../text'
import type { Rules } from '../types'
import { checkinDue, checkinTargetChange, checkinText, evaluateCheckin, isFastLoss, type CheckinInput, type CheckinResult } from './checkin'
import type { DaySummary } from './intake'
import { macros } from './targets'
import type { WeighIn } from './trend'
import type { BodyInput, Goal, NutritionTarget } from './types'

const r = (rulesJson as unknown as Rules).nutrition
const today = '2026-12-20' // a Sunday
const body: Omit<BodyInput, 'weightKg'> = { sex: 'male', ageYears: 26, heightCm: 198, activityLevel: 'default' }
const DASHES = /[\u2013\u2014]/
const NB = '\u00a0'

/** A stored target of the sample profile calculated at 95 kg with the default protein of the goal. */
function target(goal: Goal, kcal: number, validFrom: string, extra: Partial<NutritionTarget> = {}): NutritionTarget {
  const g = r.goals[goal]
  return {
    id: `${goal}-${kcal}-${validFrom}`, validFrom, goal, ratePctPerWeek: g.ratePctPerWeek, proteinGPerKg: g.proteinGPerKg.default, ...macros(kcal, g.proteinGPerKg.default, 95, r),
    basis: { bmr: 2063, tdee: 3197, factor: Math.round((kcal / 3197) * 100) / 100, activityLevel: 'default', weightKg: 95 }, reason: 'initial', createdAt: '', updatedAt: '', ...extra,
  }
}
const T = target('gain', 3500, '2026-10-01')

/** 50 daily weigh-ins from 2026-11-01 to today changing by `perWeekKg` a week from `baseKg`. */
const w = (perWeekKg: number, baseKg = 95): WeighIn[] => Array.from({ length: 50 }, (_, d) => ({ date: addDays('2026-11-01', d), kg: baseKg + (perWeekKg / 7) * d }))

/** Logged completed days: `n1` of the last week (counted back from yesterday) and `n2` of the week before, each with `kcal` and 180 g protein. */
function logged(kcal: number, n1: number, n2: number, opts: { incompleteLastWeek?: number; unknownLastWeek?: number } = {}): DaySummary[] {
  const day = (date: string, incomplete: boolean, unknown: boolean): DaySummary => ({ date, incomplete, totals: { kcal, kcalUnknown: unknown, protein: 180, carbs: 0, fat: 0, fiber: 0, entries: 1 } })
  const last = Array.from({ length: n1 }, (_, k) => day(addDays(today, -1 - k), k < (opts.incompleteLastWeek ?? 0), k < (opts.unknownLastWeek ?? 0)))
  const prev = Array.from({ length: n2 }, (_, k) => day(addDays(today, -8 - k), false, false))
  return [...prev.reverse(), ...last.reverse()]
}

const run = (over: Partial<CheckinInput> = {}): CheckinResult => evaluateCheckin({
  today, target: over.target ?? T, targets: [over.target ?? T], weighIns: [], days: [], mode: 'full', hideCalories: false, body,
  workouts: 3, planned: 3, stalled: { main: 0, stalledMain: 0 }, rules: r, ...over,
})
const text = (res: CheckinResult, t = T, hide = false, view: { hideWeight?: boolean; mode?: CheckinInput['mode'] } = {}): string =>
  checkinText(res, t, { hideCalories: hide, hideWeight: view.hideWeight ?? false, mode: view.mode ?? 'full' }, r)

describe('decision table (design doc 6.8), first row that applies wins', () => {
  it('row 4: 0.28 kg a week from a reference average of 96.0 kg (0.29 %) is inside the band', () => {
    const res = run({ weighIns: w(0.28), days: logged(3450, 6, 6) })
    expect(res).toMatchObject({ outcome: 'on_track', status: 'in' })
    expect(res.proposalKcal).toBeUndefined()
  })
  it('row 6: 0.1 kg a week with the intake on plan -> +200 kcal', () => {
    // target pace 0.3 % of 95.66 kg = 0.287 kg; (0.287 - 0.1) * 7700 / 7 = 206 -> 200; 3700 is inside 3250 to 3800
    const res = run({ weighIns: w(0.1), days: logged(3450, 6, 6) })
    expect(res).toMatchObject({ outcome: 'proposal', stepKcal: 200, proposalKcal: 3700, noIntakeNote: false, status: 'below', intakeAvgKcal: 3450, intakeDays: 12 })
    expect(res.rate?.kgPerWeek).toBeCloseTo(0.1, 9)
  })
  it('row 5: slow gain explained by eating under 90 % of the target', () => {
    expect(run({ weighIns: w(0.1), days: logged(3000, 6, 6) })).toMatchObject({ outcome: 'hold_adherence', intakeAvgKcal: 3000 })
    expect(run({ weighIns: w(0.1), days: logged(3149, 6, 6) }).outcome).toBe('hold_adherence')
    expect(run({ weighIns: w(0.1), days: logged(3150, 6, 6) }).outcome).toBe('proposal') // exactly 90 % is not under it
  })
  it('row 5: fast gain explained by eating over 110 % of the target', () => {
    expect(run({ weighIns: w(0.6), days: logged(3900, 6, 6) })).toMatchObject({ outcome: 'hold_adherence', status: 'above', intakeAvgKcal: 3900 })
    expect(run({ weighIns: w(0.6), days: logged(3850, 6, 6) }).outcome).toBe('proposal') // exactly 110 % is not over it
  })
  it('row 6: slow gain although the intake was above 110 % (differs in the opposite direction)', () => {
    expect(run({ weighIns: w(0.1), days: logged(3900, 6, 6) }).outcome).toBe('proposal')
  })
  it('row 6: fast gain with the intake on plan -> -250 kcal, clamped to the lower edge of the gain range', () => {
    // 0.6 kg a week, target 0.3 % of 98.94 kg = 0.297 kg; (0.297 - 0.6) * 1100 = -333 -> -350 -> -250; 3250 is under 3300 (TDEE at 98.94 kg)
    expect(run({ weighIns: w(0.6), days: logged(3450, 6, 6) })).toMatchObject({ outcome: 'proposal', stepKcal: -250, proposalKcal: 3300, status: 'above' })
  })
  it('row 8: only 3 logged days in the last week', () => {
    expect(run({ weighIns: w(0.1), days: logged(3450, 3, 6) })).toMatchObject({ outcome: 'hold_data', reason: 'logs' })
    expect(run({ weighIns: w(0.1), days: logged(3450, 6, 3) })).toMatchObject({ outcome: 'hold_data', reason: 'logs' })
    expect(run({ weighIns: w(0.1), days: logged(3450, 4, 4) }).outcome).toBe('proposal')
  })
  it('row 7: too few logs and only the weight is tracked -> a proposal with the note', () => {
    expect(run({ weighIns: w(0.1), days: [], mode: 'weight_only' })).toMatchObject({ outcome: 'proposal', proposalKcal: 3700, noIntakeNote: true, intakeAvgKcal: null })
  })
  it('rows 5 and 6 apply in the weight only mode too when there are enough logs', () => {
    expect(run({ weighIns: w(0.1), days: logged(3450, 6, 6), mode: 'weight_only' })).toMatchObject({ outcome: 'proposal', noIntakeNote: false })
    expect(run({ weighIns: w(0.1), days: logged(3000, 6, 6), mode: 'weight_only' }).outcome).toBe('hold_adherence')
  })
  it('only completed days count: today in progress (800 kcal so far) does not pull the intake down', () => {
    const partial = (kcal: number): DaySummary => ({ date: today, incomplete: false, totals: { kcal, kcalUnknown: false, protein: 60, carbs: 0, fat: 0, fiber: 0, entries: 1 } })
    const res = run({ weighIns: w(0.1), days: [...logged(3450, 4, 4), partial(800)] })
    expect(res).toMatchObject({ outcome: 'proposal', intakeAvgKcal: 3450, week: { loggedDays: 4, avgKcal: 3450 } })
    // with today counted, 500 kcal would give (8 x 3450 + 500) / 9 = 3122 < 3150 and a hold_adherence
    expect(run({ weighIns: w(0.1), days: [...logged(3450, 4, 4), partial(500)] }).outcome).toBe('proposal')
    // the windows are today-7 .. today-1 and today-14 .. today-8: a day 14 days ago counts, 15 days ago does not
    const edge = logged(3450, 4, 3).concat([{ ...partial(3450), date: addDays(today, -14) }])
    expect(run({ weighIns: w(0.1), days: edge }).outcome).toBe('proposal')
    const outside = logged(3450, 4, 3).concat([{ ...partial(3450), date: addDays(today, -15) }])
    expect(run({ weighIns: w(0.1), days: outside })).toMatchObject({ outcome: 'hold_data', reason: 'logs' })
  })
  it('incomplete days and days with unknown energy do not count as logged', () => {
    expect(run({ weighIns: w(0.1), days: logged(3450, 6, 6, { incompleteLastWeek: 3 }) }).reason).toBe('logs')
    expect(run({ weighIns: w(0.1), days: logged(3450, 6, 6, { unknownLastWeek: 3 }) }).reason).toBe('logs')
    expect(run({ weighIns: w(0.1), days: logged(3450, 6, 6, { incompleteLastWeek: 2 }) }).outcome).toBe('proposal')
  })
  it('the intake average skips incomplete days and days with unknown energy', () => {
    const days = logged(3450, 6, 6)
    days[days.length - 1] = { ...days[days.length - 1], totals: { ...days[days.length - 1].totals, kcal: 100 }, incomplete: true }
    days[days.length - 2] = { ...days[days.length - 2], totals: { ...days[days.length - 2].totals, kcal: 0, kcalUnknown: true } }
    expect(run({ weighIns: w(0.1), days }).intakeAvgKcal).toBe(3450)
  })
  it('row 3: too few weigh-ins for the rate', () => {
    expect(run({ weighIns: w(0.1).slice(-10), days: logged(3450, 6, 6) })).toMatchObject({ outcome: 'hold_data', reason: 'weighins', rate: null, status: null })
    expect(run({ days: logged(3450, 6, 6) })).toMatchObject({ outcome: 'hold_data', reason: 'weighins', avgWeight: null })
  })
  it('row 3: an energy change less than 14 days ago', () => {
    const targets = [target('gain', 3300, '2026-10-01'), target('gain', 3500, '2026-12-10')]
    expect(run({ targets, weighIns: w(0.1), days: logged(3450, 6, 6) })).toMatchObject({ outcome: 'hold_data', reason: 'recent_change', daysSinceChange: 10 })
  })
  it('row 3: after the 14 days the weeks after the change still stay out of the rate (weighins)', () => {
    const targets = [target('gain', 3300, '2026-10-01'), target('gain', 3500, '2026-11-20')]
    expect(run({ targets, weighIns: w(0.1), days: logged(3450, 6, 6) })).toMatchObject({ outcome: 'hold_data', reason: 'weighins', daysSinceChange: 30 })
  })
  it('a goal change with the same energy restarts the wait (design 6.8: after setting or changing the goal)', () => {
    const targets = [target('gain', 3200, '2026-10-01'), target('maintain', 3200, '2026-12-10')]
    expect(run({ target: targets[1], targets, weighIns: w(0.38), days: logged(3200, 6, 6) })).toMatchObject({ outcome: 'hold_data', reason: 'recent_change', daysSinceChange: 10, sinceSetup: false })
    const older = [target('gain', 3200, '2026-10-01'), target('maintain', 3200, '2026-12-01')]
    expect(run({ target: older[1], targets: older, weighIns: w(0.38), days: logged(3200, 6, 6) })).toMatchObject({ outcome: 'hold_data', reason: 'weighins', daysSinceChange: 19, rate: null })
  })
  it('a protein-only change of the target is not an energy change', () => {
    const targets = [target('gain', 3500, '2026-10-01'), target('gain', 3500, '2026-12-15', { proteinG: 195 })]
    expect(run({ targets, weighIns: w(0.1), days: logged(3450, 6, 6) })).toMatchObject({ outcome: 'proposal', daysSinceChange: 80 })
  })
  it('row 2: hidden calories never propose energy', () => {
    for (const [weighIns, days] of [[w(0.1), logged(3450, 6, 6)], [w(0.6), logged(3450, 6, 6)], [w(0.1), logged(3000, 6, 6)], [w(0.28), []], [w(0.1).slice(-10), []]] as const) {
      const res = run({ weighIns: [...weighIns], days: [...days], hideCalories: true })
      expect(res.outcome).toBe('hidden')
      expect(res.proposalKcal).toBeUndefined()
      expect(res.stepKcal).toBeUndefined()
    }
    expect(run({ weighIns: w(0.1), days: [], hideCalories: true, mode: 'weight_only' }).outcome).toBe('hidden')
  })
  it('row 1: lose goal 2700 kcal, weight falling 1.2 kg a week (about 1.3 %) -> safety +250, also with hidden calories and without logs', () => {
    const lose = target('lose', 2700, '2026-10-01')
    expect(run({ target: lose, weighIns: w(-1.2), days: [] })).toMatchObject({ outcome: 'safety', stepKcal: 250, proposalKcal: 2950 })
    expect(run({ target: lose, weighIns: w(-1.2), days: [], hideCalories: true })).toMatchObject({ outcome: 'safety', proposalKcal: 2950 })
  })
  it('row 1 applies to every goal: gain 3500 + 250 is clamped to 3650, the top of the gain range at 87.1 kg', () => {
    expect(run({ weighIns: w(-1.2), days: logged(3450, 6, 6) })).toMatchObject({ outcome: 'safety', stepKcal: 250, proposalKcal: 3650 })
  })
  it('row 1 does not need the rate: 30 days after an energy change the rate is not known yet, the fast loss is', () => {
    const targets = [target('lose', 2450, '2026-10-01'), target('lose', 2700, '2026-11-20')]
    expect(run({ target: targets[1], targets, weighIns: w(-1.2) })).toMatchObject({ outcome: 'safety', rate: null })
  })
  it('row 1 with less than 100 kcal of room (3000 + 250 is clamped to 3050): safety without a proposal', () => {
    const res = run({ target: target('lose', 3000, '2026-10-01'), weighIns: w(-1.2) })
    expect(res.outcome).toBe('safety')
    expect(res.proposalKcal).toBeUndefined()
  })
  it('row 1 never ends under the safety floor of 6.3: lose 2000 under the floor (2305 kcal at 87.1 kg, 2350 rounded up) -> 2350, more than the safety step', () => {
    expect(run({ target: target('lose', 2000, '2026-10-01'), weighIns: w(-1.2) })).toMatchObject({ outcome: 'safety', stepKcal: 250, proposalKcal: 2350 })
  })
  it('row 1 still moves by at most the safety step above the floor: gain 3000 under its range (bottom 3100 at 87.1 kg) -> 3250', () => {
    expect(run({ target: target('gain', 3000, '2026-10-01'), weighIns: w(-1.2) })).toMatchObject({ outcome: 'safety', proposalKcal: 3250 })
  })
  it('row 1 with no range at all: safety without a proposal', () => {
    const small = { sex: 'female', ageYears: 70, heightCm: 145, activityLevel: 'sedentary' } as const
    const res = run({ target: target('lose', 1200, '2026-10-01'), body: small, weighIns: w(-0.6, 40) }) // -1.6 % a week
    expect(res.outcome).toBe('safety')
    expect(res.proposalKcal).toBeUndefined()
  })
  it('row 1 without room in the range: safety without a proposal', () => {
    const top = target('lose', 3050, '2026-10-01') // the top of the lose range at 87.1 kg
    const res = run({ target: top, weighIns: w(-1.2) })
    expect(res.outcome).toBe('safety')
    expect(res.proposalKcal).toBeUndefined()
    expect(res.stepKcal).toBeUndefined()
  })
})

describe('limits of a proposal', () => {
  it('floor: lose goal already at the lower edge of the range, weight not moving', () => {
    const res = run({ target: target('lose', 2400, '2026-10-01'), weighIns: w(0), days: logged(2400, 6, 6) })
    expect(res).toMatchObject({ outcome: 'floor', floorSide: 'low' })
    expect(res.proposalKcal).toBeUndefined()
  })
  it('a step clamped by the range stays a proposal when at least 100 kcal remain', () => {
    expect(run({ target: target('lose', 2550, '2026-10-01'), weighIns: w(0), days: logged(2550, 6, 6) })).toMatchObject({ outcome: 'proposal', stepKcal: -250, proposalKcal: 2400 })
  })
  it('less than 100 kcal left after the clamp is a floor, not a proposal of 50 kcal', () => {
    expect(run({ target: target('lose', 2450, '2026-10-01'), weighIns: w(0), days: logged(2450, 6, 6) })).toMatchObject({ outcome: 'floor', floorSide: 'low' })
  })
  it('the clamp never turns the direction: a gain target above the range at 70.7 kg is a floor, not a cut of 150 kcal', () => {
    // slow gain (0.14 %) asks for +200, but the top of the gain range at 70.7 kg is 3350 (under the stale 3500)
    const light = Array.from({ length: 50 }, (_, d) => ({ date: addDays('2026-11-01', d), kg: 70 + (0.1 / 7) * d }))
    const res = run({ weighIns: light, days: logged(3450, 6, 6) })
    expect(res).toMatchObject({ outcome: 'floor', floorSide: 'high', status: 'below' })
    expect(res.proposalKcal).toBeUndefined()
  })
  it('after the range clamp the energy moves by at most 250 kcal: maintain 2900 with an active profile and a falling weight -> +250, not +350', () => {
    // -0.4 kg a week from 93.57 kg = -0.43 %; raw 0.4 x 1100 = 440 -> 450 -> 250; 3150 is under 3250 (0.9 x TDEE 3563 at 92.37 kg, active), capped back to 3150
    const m = target('maintain', 2900, '2026-10-01')
    expect(run({ target: m, body: { ...body, activityLevel: 'active' }, weighIns: w(-0.4), days: logged(2900, 6, 6) })).toMatchObject({ outcome: 'proposal', stepKcal: 250, proposalKcal: 3150 })
  })
  it('the cap works downwards too: gain 4200 above the range (top 3900 at 98.94 kg) -> 3950, not 3900', () => {
    expect(run({ target: target('gain', 4200, '2026-10-01'), weighIns: w(0.6), days: logged(4200, 6, 6) })).toMatchObject({ outcome: 'proposal', stepKcal: -250, proposalKcal: 3950 })
  })
  it('no range at all (the safety floor is above the expenditure): a floor, never a proposal', () => {
    // female, 70 years, 145 cm, sedentary, 40 kg: expenditure 1113 kcal is under the floor of 1200 kcal, so the lose range is empty
    const small = { sex: 'female', ageYears: 70, heightCm: 145, activityLevel: 'sedentary' } as const
    const res = run({ target: target('lose', 1200, '2026-10-01'), body: small, weighIns: w(0, 40), days: logged(1200, 6, 6) })
    expect(res).toMatchObject({ outcome: 'floor', floorSide: 'low' })
    expect(res.proposalKcal).toBeUndefined()
  })
  it('floor at the top: gain goal at the upper edge, weight not moving', () => {
    expect(run({ target: target('gain', 3800, '2026-10-01'), weighIns: w(0), days: logged(3800, 6, 6) })).toMatchObject({ outcome: 'floor', floorSide: 'high' })
  })
  it('a proposal never ends under the safety floor of 6.3: lose 2000 losing 0.85 kg a week (not a fast loss) -> 2350 (+350), the floor overrides the 250 kcal cap', () => {
    // at 89.4 kg the floor is 0.75 x 3110 = 2333 kcal, rounded up to 2350; +250 would end at 2250, under it
    expect(run({ target: target('lose', 2000, '2026-10-01'), weighIns: w(-0.85), days: logged(2000, 6, 6) })).toMatchObject({ outcome: 'proposal', status: 'below', stepKcal: 250, proposalKcal: 2350 })
  })
  it('a target under the safety floor is never lowered: lose 2000 with a stable weight is a floor, not a cut', () => {
    const res = run({ target: target('lose', 2000, '2026-10-01'), weighIns: w(0), days: logged(2000, 6, 6) })
    expect(res).toMatchObject({ outcome: 'floor', floorSide: 'low', status: 'above' })
    expect(res.proposalKcal).toBeUndefined()
  })
  it('a small step is raised to 100 kcal: 0.23 kg a week (0.24 %), (0.290 - 0.23) * 1100 = 65 -> 50 -> 100', () => {
    expect(run({ weighIns: w(0.23), days: logged(3450, 6, 6) })).toMatchObject({ outcome: 'proposal', status: 'below', stepKcal: 100, proposalKcal: 3600 })
  })
  it('maintain: weight rising 0.38 kg a week -> -250 kcal', () => {
    expect(run({ target: target('maintain', 3200, '2026-10-01'), weighIns: w(0.38), days: logged(3200, 6, 6) })).toMatchObject({ outcome: 'proposal', stepKcal: -250, proposalKcal: 2950 })
  })
})

describe('isFastLoss', () => {
  it('two weekly drops of the 7-day average both under -1 %', () => {
    expect(isFastLoss(w(-1.2), today, '2026-10-01', r)).toBe(true)
    expect(isFastLoss(w(-1.2), today, null, r)).toBe(true)
  })
  it('the oldest window must not start in the first 7 days after the energy change', () => {
    expect(isFastLoss(w(-1.2), today, '2026-12-01', r)).toBe(false)
    expect(isFastLoss(w(-1.2), today, '2026-11-23', r)).toBe(true) // the oldest window starts on 11-30, day 8 after the change
    expect(isFastLoss(w(-1.2), today, '2026-11-24', r)).toBe(false)
  })
  it('a slower loss is not fast', () => {
    expect(isFastLoss(w(-0.8), today, '2026-10-01', r)).toBe(false)
  })
  it('each of the three averages needs at least 3 weigh-ins', () => {
    const all = w(-1.2)
    const sparse = all.filter((x) => !(x.date >= '2026-11-30' && x.date <= '2026-12-06') || x.date <= '2026-12-01') // 2 in the oldest window
    expect(isFastLoss(sparse, today, null, r)).toBe(false)
    const three = all.filter((x) => !(x.date >= '2026-11-30' && x.date <= '2026-12-06') || x.date <= '2026-12-02')
    expect(isFastLoss(three, today, null, r)).toBe(true)
  })
})

describe('protein recalculation', () => {
  it('offered when the 7-day average is 2 kg or more away from the weight of the last calculation', () => {
    const res = run({ weighIns: w(0.35), days: logged(3450, 6, 6) }) // the average ends at 97.3 kg
    expect(res.proteinRecalc?.proteinG).toBe(195)
    expect(res.proteinRecalc?.weightKg).toBeCloseTo(97.3, 9)
  })
  it('offered with every outcome, also with hidden calories', () => {
    expect(run({ weighIns: w(0.35), hideCalories: true }).proteinRecalc?.proteinG).toBe(195)
    expect(run({ weighIns: w(0.35).slice(-10) }).proteinRecalc?.proteinG).toBe(195)
  })
  it('not offered near the weight of the last calculation', () => {
    expect(run({ weighIns: w(0.07), days: logged(3450, 6, 6) }).proteinRecalc).toBeUndefined() // about 95.5 kg
  })
  it('not offered from a single weigh-in (no 7-day average)', () => {
    expect(run({ weighIns: [{ date: today, kg: 99 }] }).proteinRecalc).toBeUndefined()
  })
  it('uses the protein per kg of the target (a manual edit stays)', () => {
    expect(run({ target: target('gain', 3500, '2026-10-01', { proteinGPerKg: 1.8 }), weighIns: w(0.35) }).proteinRecalc?.proteinG).toBe(175)
  })
})

describe('maintenance offer', () => {
  const lose = (validFrom: string) => target('lose', 2700, validFrom)
  it('a lose goal for 12 weeks or more', () => {
    expect(run({ target: lose('2026-09-20') }).offerMaintenance).toBe(true)
    expect(run({ target: lose('2026-09-27') }).offerMaintenance).toBe(true) // exactly 84 days
    expect(run({ target: lose('2026-09-28') }).offerMaintenance).toBe(false) // 83 days
  })
  it('counts the whole run of lose targets, not only the current one', () => {
    const run1 = [target('lose', 2800, '2026-09-20'), lose('2026-11-01')]
    expect(run({ target: run1[1], targets: run1 }).offerMaintenance).toBe(true)
    const broken = [target('lose', 2800, '2026-09-01'), target('gain', 3500, '2026-09-20'), lose('2026-11-01')]
    expect(run({ target: broken[2], targets: broken }).offerMaintenance).toBe(false)
  })
  it('at least half of the main exercises stalled', () => {
    expect(run({ target: lose('2026-11-01'), stalled: { main: 4, stalledMain: 2 } }).offerMaintenance).toBe(true)
    expect(run({ target: lose('2026-11-01'), stalled: { main: 4, stalledMain: 1 } }).offerMaintenance).toBe(false)
    expect(run({ target: lose('2026-11-01'), stalled: { main: 0, stalledMain: 0 } }).offerMaintenance).toBe(false)
  })
  it('never for other goals', () => {
    expect(run({ target: target('gain', 3500, '2026-01-01'), stalled: { main: 4, stalledMain: 4 } }).offerMaintenance).toBe(false)
    expect(run({ target: target('maintain', 3200, '2026-01-01'), stalled: { main: 4, stalledMain: 4 } }).offerMaintenance).toBe(false)
  })
})

describe('week stats and the stored values', () => {
  it('the week is the last 7 days; workouts and the days since the change are kept', () => {
    const res = run({ weighIns: w(0.1), days: logged(3450, 5, 6), workouts: 2 })
    expect(res.week).toMatchObject({ loggedDays: 5, avgKcal: 3450, avgProtein: 180 })
    expect(res).toMatchObject({ workouts: 2, daysSinceChange: 80 })
  })
  it('little data does not crash: no weigh-ins, no logs, a target set yesterday', () => {
    const res = run({ target: target('gain', 3500, '2026-12-19') })
    expect(res).toMatchObject({ outcome: 'hold_data', reason: 'recent_change', avgWeight: null, rate: null, status: null, intakeAvgKcal: null, intakeDays: 0, daysSinceChange: 1, sinceSetup: true })
    expect(res.week).toMatchObject({ loggedDays: 0, avgKcal: null })
    expect(text(res)).toBe('Cieľ ostáva. Spoľahlivé tempo potrebuje váženia z dlhšieho obdobia. Prvý návrh príde najskôr 6 týždňov po nastavení cieľa.')
  })
})

describe('checkinDue (weekday 1 = Monday; 2026-12-20 is a Sunday, so the due date is 2026-12-14)', () => {
  const due = (over: Partial<Parameters<typeof checkinDue>[0]>) => checkinDue({ today, weekday: 1, lastCheckinDate: null, firstTargetDate: null, minDaysWithTarget: r.checkin.minDaysWithTarget, minDaysBetweenCheckins: r.checkin.minDaysBetweenCheckins, ...over })
  it('due once a week after the due day', () => {
    expect(due({ lastCheckinDate: '2026-12-07', firstTargetDate: '2026-11-01' })).toBe(true)
    expect(due({ lastCheckinDate: '2026-12-14', firstTargetDate: '2026-11-01' })).toBe(false)
    expect(due({ lastCheckinDate: '2026-12-16', firstTargetDate: '2026-11-01' })).toBe(false)
  })
  it('the first one comes a week after the first target', () => {
    expect(due({ lastCheckinDate: null, firstTargetDate: '2026-12-10' })).toBe(false)
    expect(due({ lastCheckinDate: null, firstTargetDate: '2026-12-07' })).toBe(true)
    expect(due({ lastCheckinDate: null, firstTargetDate: null })).toBe(false)
  })
  it('on the due day itself', () => {
    expect(due({ today: '2026-12-21', lastCheckinDate: '2026-12-14', firstTargetDate: '2026-11-01' })).toBe(true)
    expect(due({ today: '2026-12-21', lastCheckinDate: '2026-12-21', firstTargetDate: '2026-11-01' })).toBe(false)
  })
  it('at least 6 days since the last check-in, also after the weekday was changed', () => {
    // last check-in Monday 12-14, the weekday switched to Wednesday (3): the latest Wednesday is 12-16 in both cases
    expect(due({ today: '2026-12-17', weekday: 3, lastCheckinDate: '2026-12-14', firstTargetDate: '2026-11-01' })).toBe(false) // 3 days
    expect(due({ today: '2026-12-19', weekday: 3, lastCheckinDate: '2026-12-14', firstTargetDate: '2026-11-01' })).toBe(false) // 5 days
    expect(due({ today: '2026-12-20', weekday: 3, lastCheckinDate: '2026-12-14', firstTargetDate: '2026-11-01' })).toBe(true) // 6 days
    expect(due({ today: '2026-12-22', weekday: 3, lastCheckinDate: '2026-12-14', firstTargetDate: '2026-11-01' })).toBe(true) // 8 days
  })
  it('another weekday (7 = Sunday is today)', () => {
    expect(due({ weekday: 7, lastCheckinDate: '2026-12-14', firstTargetDate: '2026-11-01' })).toBe(true)
    expect(due({ weekday: 6, lastCheckinDate: '2026-12-19', firstTargetDate: '2026-11-01' })).toBe(false)
  })
})

describe('checkinText', () => {
  it('the examples of the plan', () => {
    expect(text(run({ weighIns: w(0.1), days: logged(3000, 6, 6) }))).toBe(`Priemerný príjem za posledné 2 týždne bol 3${NB}000 z 3${NB}500 kcal. Cieľ ostáva, skús sa mu najprv priblížiť.`)
    expect(text(run({ weighIns: w(0.1), days: logged(3450, 6, 6) }))).toBe('Priberáš pomalšie, než je cieľ. Návrh: +200 kcal denne (orientačne).')
    expect(text(run({ weighIns: w(0.28), days: [] }))).toBe('Tempo sedí, cieľ ostáva.')
  })
  it('safety with and without numbers', () => {
    const lose = target('lose', 2700, '2026-10-01')
    expect(text(run({ target: lose, weighIns: w(-1.2) }), lose)).toBe('Hmotnosť klesá o viac než 1 % týždenne už 2 týždne. Návrh: zvýšiť príjem o 250 kcal denne.')
    const hiddenSafety = 'Hmotnosť klesá rýchlejšie, než je pre telo dobré. Návrh: jesť o niečo viac. Zváž aj podporu odborníka.'
    expect(text(run({ target: lose, weighIns: w(-1.2), hideCalories: true }), lose, true)).toBe(hiddenSafety)
    // hidden weight: no percentage of the body weight either, also with the calories shown
    expect(text(run({ target: lose, weighIns: w(-1.2) }), lose, false, { hideWeight: true })).toBe(hiddenSafety)
    expect(text(run({ weighIns: w(-1.2) }))).toBe('Hmotnosť klesá o viac než 1 % týždenne už 2 týždne. Návrh: zvýšiť príjem o 150 kcal denne.') // clamped 3650
    const top = target('lose', 3050, '2026-10-01')
    expect(text(run({ target: top, weighIns: w(-1.2) }), top)).toBe('Hmotnosť klesá o viac než 1 % týždenne už 2 týždne. Poraď sa s odborníkom na výživu.')
    expect(text(run({ target: top, weighIns: w(-1.2) }), top, true)).toBe('Hmotnosť klesá rýchlejšie, než je pre telo dobré. Poraď sa s odborníkom na výživu.')
    expect(text(run({ target: top, weighIns: w(-1.2) }), top, false, { hideWeight: true })).toBe('Hmotnosť klesá rýchlejšie, než je pre telo dobré. Poraď sa s odborníkom na výživu.')
  })
  it('hidden: the target stays and what is followed instead (no promise of a proposal)', () => {
    expect(text(run({ weighIns: w(0.1), hideCalories: true }), T, true)).toBe('Cieľ ostáva rovnaký. Sledujem bielkoviny a tréningy.')
    expect(text(run({ weighIns: w(0.1), hideCalories: true, mode: 'weight_only' }), T, true, { mode: 'weight_only' })).toBe('Cieľ ostáva rovnaký. Sledujem hmotnosť a tréningy.')
  })
  it('hold_data: the wait for the first proposal never blames missing weigh-ins; missing weigh-ins only after it', () => {
    const missing = 'Cieľ ostáva. Na tempo chýbajú váženia, stačí sa vážiť aspoň 3 razy týždenne.'
    const waitSetup = 'Cieľ ostáva. Spoľahlivé tempo potrebuje váženia z dlhšieho obdobia. Prvý návrh príde najskôr 6 týždňov po nastavení cieľa.'
    const waitChange = 'Cieľ ostáva. Spoľahlivé tempo potrebuje váženia z dlhšieho obdobia. Prvý návrh príde najskôr 6 týždňov po nastavení alebo zmene cieľa.'
    expect(text(run({ weighIns: w(0.1).slice(-10) }))).toBe(missing)
    const recent = target('gain', 3500, '2026-11-20')
    expect(text(run({ target: recent, weighIns: w(0.1) }), recent)).toBe(waitSetup)
    const d41 = target('gain', 3500, '2026-11-09') // 41 days: still before the first possible proposal day 42
    expect(text(run({ target: d41 }), d41)).toBe(waitSetup)
    const d42 = target('gain', 3500, '2026-11-08')
    expect(text(run({ target: d42 }), d42)).toBe(missing)
    // an earlier target: "after setting or changing the target", also in the first 14 days after the change
    const targets = [target('gain', 3300, '2026-10-01'), target('gain', 3500, '2026-12-10')]
    expect(text(run({ targets, weighIns: w(0.1) }))).toBe(waitChange)
    const later = [target('gain', 3300, '2026-10-01'), target('gain', 3500, '2026-11-20')]
    expect(text(run({ targets: later, weighIns: w(0.1) }))).toBe(waitChange)
    const proteinOnly = [target('gain', 3500, '2026-12-10'), target('gain', 3500, '2026-12-15', { proteinG: 195 })]
    expect(text(run({ target: proteinOnly[1], targets: proteinOnly }), proteinOnly[1])).toBe(waitSetup)
    expect(text(run({ weighIns: w(0.1), days: logged(3450, 3, 6) }))).toBe('Cieľ ostáva. Zapísaných dní je málo, preto sa nedá povedať, koľko naozaj ješ.')
  })
  it('proposal: the rate sentence, the signed change actually proposed and the note without intake data', () => {
    expect(text(run({ weighIns: w(0.1), mode: 'weight_only' }))).toBe('Priberáš pomalšie, než je cieľ. Návrh: +200 kcal denne (orientačne). Tvoj skutočný príjem aplikácia nepozná, ber to ako odhad.')
    const m = target('maintain', 3200, '2026-10-01')
    expect(text(run({ target: m, weighIns: w(0.38), days: logged(3200, 6, 6) }), m)).toBe('Hmotnosť rastie. Návrh: -250 kcal denne (orientačne).')
    const l = target('lose', 2550, '2026-10-01')
    expect(text(run({ target: l, weighIns: w(0), days: logged(2550, 6, 6) }), l)).toBe('Chudneš pomalšie, než je cieľ. Návrh: -150 kcal denne (orientačne).') // 2550 -> 2400
  })
  it('floor', () => {
    const low = target('lose', 2400, '2026-10-01')
    expect(text(run({ target: low, weighIns: w(0), days: logged(2400, 6, 6) }), low)).toBe('Nižšie už cieľ neznižujem. Zváž udržiavanie alebo sa poraď s odborníkom na výživu.')
    const m = target('maintain', 2900, '2026-10-01') // under the bottom of the maintain range at 98.29 kg (0.9 x 3248 = 2923 -> 2950): only +50 is left, and in the wrong direction
    const mRes = run({ target: m, weighIns: w(0.5), days: logged(2900, 6, 6) })
    expect(mRes).toMatchObject({ outcome: 'floor', floorSide: 'low' })
    expect(text(mRes, m)).toBe('Nižšie už cieľ neznižujem. Poraď sa s odborníkom na výživu.')
    const high = target('gain', 3800, '2026-10-01')
    expect(text(run({ target: high, weighIns: w(0), days: logged(3800, 6, 6) }), high)).toBe('Vyššie už cieľ nezvyšujem. Poraď sa s odborníkom na výživu.')
  })
  it('with hidden calories no text contains kcal or a number of energy', () => {
    const results = [run({ weighIns: w(0.1), days: logged(3000, 6, 6) }), run({ weighIns: w(0.1), days: logged(3450, 6, 6) }), run({ target: target('lose', 2400, '2026-10-01'), weighIns: w(0), days: logged(2400, 6, 6) })]
    for (const res of results) {
      const s = text(res, T, true)
      expect(s).not.toMatch(/kcal/)
      expect(s).toBe('Cieľ ostáva rovnaký. Sledujem bielkoviny a tréningy.')
    }
  })
  it('never contains an en dash or an em dash', () => {
    const lose = target('lose', 2700, '2026-10-01')
    const all = [
      run({ weighIns: w(0.1), days: logged(3000, 6, 6) }), run({ weighIns: w(0.1), days: logged(3450, 6, 6) }), run({ weighIns: w(0.28) }), run({ weighIns: w(0.1).slice(-10) }),
      run({ weighIns: w(0.1), days: logged(3450, 3, 6) }), run({ target: lose, weighIns: w(-1.2) }), run({ weighIns: w(0.6), days: logged(3450, 6, 6) }),
    ]
    for (const res of all) for (const hide of [false, true]) for (const hideWeight of [false, true]) expect(text(res, T, hide, { hideWeight })).not.toMatch(DASHES)
  })
})

describe('checkinTargetChange: what an accepted check-in changes', () => {
  const proposal = run({ weighIns: w(0.1), days: logged(3450, 6, 6) })
  const change = (result: CheckinResult, over: Partial<Parameters<typeof checkinTargetChange>[0]> = {}) => checkinTargetChange({ result, target: T, body, rules: r, ...over })

  it('nothing changes without a decision or with a decline', () => {
    expect(change(proposal)).toBeNull()
    expect(change(proposal, { decision: 'declined' })).toBeNull()
  })
  it('an accepted proposal sets the energy; protein and the weight of the calculation stay', () => {
    const t = change(proposal, { decision: 'accepted' })
    expect(t).toMatchObject({ goal: 'gain', kcal: 3700, proteinG: 190, proteinGPerKg: 2, ratePctPerWeek: 0.3, reason: 'checkin', basis: { weightKg: 95, activityLevel: 'default' } })
    expect(t?.carbsG).toBeGreaterThan(T.carbsG)
  })
  it('accepted without a proposal (on track, hold, floor, hidden) changes nothing', () => {
    for (const res of [run({ weighIns: w(0.28) }), run({ weighIns: w(0.1).slice(-10) }), run({ weighIns: w(0.1), hideCalories: true })]) expect(change(res, { decision: 'accepted' })).toBeNull()
  })
  it('accepted protein recalculation: same energy, new protein and weight, the rest goes to carbs', () => {
    const res = run({ weighIns: w(0.35).slice(-10) }) // hold_data, average 97.3 kg
    const t = change(res, { acceptProtein: true })
    expect(t).toMatchObject({ kcal: 3500, proteinG: 195, fatG: T.fatG, reason: 'checkin' })
    expect(t?.basis.weightKg).toBeCloseTo(97.3, 9)
    expect(t?.carbsG).toBe(T.carbsG - 5)
    expect(change(run({ weighIns: w(0.07) }), { acceptProtein: true })).toBeNull() // nothing offered, nothing changes
  })
  it('both accepted', () => {
    const res = run({ weighIns: w(0.35) })
    expect(res.proteinRecalc).toBeDefined()
    const both = { ...proposal, proteinRecalc: res.proteinRecalc }
    expect(change(both, { decision: 'accepted', acceptProtein: true })).toMatchObject({ kcal: 3700, proteinG: 195 })
  })
  it('an accepted safety proposal with hidden calories raises the energy', () => {
    const lose = target('lose', 2700, '2026-10-01')
    expect(change(run({ target: lose, weighIns: w(-1.2), hideCalories: true }), { target: lose, decision: 'accepted' })).toMatchObject({ kcal: 2950, goal: 'lose', proteinGPerKg: 2.2 })
  })
})

describe('checkinText in English', () => {
  beforeEach(() => setLang('en'))
  afterEach(() => setLang('sk'))
  it('the intake, the proposal and a pace that is right', () => {
    expect(text(run({ weighIns: w(0.1), days: logged(3000, 6, 6) }))).toBe('Your average intake over the last 2 weeks was 3,000 of 3,500 kcal. The target stays, try to get closer to it first.')
    expect(text(run({ weighIns: w(0.1), days: logged(3450, 6, 6) }))).toBe('You are gaining more slowly than the target. Proposal: +200 kcal a day (approximate).')
    expect(text(run({ weighIns: w(0.1), mode: 'weight_only' }))).toBe('You are gaining more slowly than the target. Proposal: +200 kcal a day (approximate). The app does not know your real intake, so take this as an estimate.')
    expect(text(run({ weighIns: w(0.28), days: [] }))).toBe('The pace is right, the target stays.')
  })
  it('safety with and without numbers', () => {
    const lose = target('lose', 2700, '2026-10-01'), top = target('lose', 3050, '2026-10-01')
    expect(text(run({ target: lose, weighIns: w(-1.2) }), lose)).toBe('Your weight has been falling by more than 1% a week for 2 weeks. Proposal: raise your intake by 250 kcal a day.')
    expect(text(run({ target: lose, weighIns: w(-1.2), hideCalories: true }), lose, true)).toBe('Your weight is falling faster than is good for the body. Proposal: eat slightly more. Consider support from a professional as well.')
    expect(text(run({ target: top, weighIns: w(-1.2) }), top)).toBe('Your weight has been falling by more than 1% a week for 2 weeks. Talk to a nutrition professional.')
  })
  it('hidden: the target stays and what the app follows', () => {
    expect(text(run({ weighIns: w(0.1), hideCalories: true }), T, true)).toBe('The target stays the same. The app follows your protein and workouts.')
    expect(text(run({ weighIns: w(0.1), hideCalories: true, mode: 'weight_only' }), T, true, { mode: 'weight_only' })).toBe('The target stays the same. The app follows your weight and workouts.')
  })
  it('hold_data', () => {
    const wait = 'The target stays. A reliable pace needs weigh-ins over a longer period. The first proposal will come 6 weeks after'
    const recent = target('gain', 3500, '2026-11-20')
    expect(text(run({ target: recent, weighIns: w(0.1) }), recent)).toBe(`${wait} setting the target at the earliest.`)
    expect(text(run({ targets: [target('gain', 3300, '2026-10-01'), target('gain', 3500, '2026-12-10')], weighIns: w(0.1) }))).toBe(`${wait} setting or changing the target at the earliest.`)
    expect(text(run({ weighIns: w(0.1).slice(-10) }))).toBe('The target stays. There are too few weigh-ins to tell the pace, weighing in at least 3 times a week is enough.')
    expect(text(run({ weighIns: w(0.1), days: logged(3450, 3, 6) }))).toBe('The target stays. Too few days are logged to tell how much you really eat.')
    expect(text({ ...run({ weighIns: w(0.1).slice(-10) }), reason: 'recent_change' })).toBe('The target stays. Less than 2 weeks have passed since the last change.')
  })
  it('floor', () => {
    const floor: CheckinResult = { ...run({ weighIns: w(0.28) }), outcome: 'floor', floorSide: 'low' }
    expect(text(floor, target('lose', 2400, '2026-10-01'))).toBe('The app does not lower the target any further. Consider maintenance or talk to a nutrition professional.')
    expect(text(floor, target('maintain', 2900, '2026-10-01'))).toBe('The app does not lower the target any further. Talk to a nutrition professional.')
    expect(text({ ...floor, floorSide: 'high' })).toBe('The app does not raise the target any further. Talk to a nutrition professional.')
  })
})
