// The weekly check-in (design doc 13, section 6.8): compares the weight, the intake and the workouts and proposes a small change of
// the target that the person confirms. Pure and tested; every number comes from rules.nutrition. A proposal is only a proposal:
// nothing here changes a target, `checkinTargetChange` only describes what an accepted check-in would store.
import { tr } from '../i18n'
import { addDays, count, countEn, daysBetween, fmtInt, fmtNum, parseDay, plural, WEEK_DAYS } from '../text'
import { weekStats, type DaySummary, type WeekStats } from './intake'
import { bmr, ceilTo, energyFloor, energyOrGoalChangedAt, kcalRange, macros, tdee } from './targets'
import { avg7, currentWeight, rateSentence, rateStatus, weeklyRate, type Avg7, type Rate, type RateStatus, type WeighIn } from './trend'
import type { BodyInput, Checkin, NutritionRules, NutritionTarget } from './types'

export interface CheckinInput {
  today: string
  /** the target valid today */
  target: NutritionTarget
  /** the whole history of targets, ascending */
  targets: NutritionTarget[]
  weighIns: WeighIn[]
  /** at least the intakeWindowDays completed days before today; a missing day has no entries (today itself is not used) */
  days: DaySummary[]
  mode: 'full' | 'light' | 'weight_only'
  hideCalories: boolean
  body: Omit<BodyInput, 'weightKg'>
  /** done workouts of the 7 completed days before today (a standalone corrective block is not a workout) and the planned count per week */
  workouts: number; planned: number
  /** main exercises done in the look-back and how many of them have stallCount at or above the limit */
  stalled: { main: number; stalledMain: number }
  rules: NutritionRules
}

export interface CheckinResult {
  outcome: Checkin['outcome']
  /** why the target stays for hold_data */
  reason?: 'weighins' | 'recent_change' | 'logs'
  avgWeight: Avg7 | null; rate: Rate | null; status: RateStatus | null
  /** the 7 completed days before today, for display (the same days as the weekly average of the day card) */
  week: WeekStats
  /** average energy of the decision window (the intakeWindowDays completed days before today): days with an entry, known energy and not marked incomplete; null without such days */
  intakeAvgKcal: number | null
  /** how many days of the decision window the average is made of */
  intakeDays: number
  /** signed step of the proposal (before the range of the goal) and the new target energy (clamped to the range, then moved by at most one step); only with a proposal */
  stepKcal?: number; proposalKcal?: number
  /** the proposal was made without knowing the intake (weight only mode) */
  noIntakeNote: boolean
  floorSide?: 'low' | 'high'
  /** new protein for the 7-day average when it moved far enough from the weight of the last calculation */
  proteinRecalc?: { proteinG: number; weightKg: number }
  offerMaintenance: boolean
  /** days since the energy or the goal of the target last changed (or since the first target) */
  daysSinceChange: number
  /** neither the energy nor the goal changed since the first target ("since setting the target" in the texts) */
  sinceSetup: boolean
  /** done workouts in the last 7 days, stored with the check-in */
  workouts: number
}

/** Days after an energy or goal change before the first proposal is possible: the skipped days, one average and the minimum span. */
export const firstProposalDays = (r: NutritionRules): number => r.trend.excludeDaysAfterEnergyChange + r.trend.averageDays + r.trend.rateMinSpanDays

/**
 * Fast loss (design doc 6.3 and 6.8): the 7-day averages ending today and each of the `weeks` weeks before (each from at least the
 * minimum of weigh-ins for a rough average) fall by more than the limit every week. Not judged while the oldest window starts in
 * the first days after an energy change (water and glycogen).
 */
export function isFastLoss(weighIns: WeighIn[], today: string, energyChangedAt: string | null, r: NutritionRules): boolean {
  const f = r.checkin.fastLoss
  const avgs: Avg7[] = []
  for (let k = 0; k <= f.weeks; k++) {
    const a = avg7(weighIns, addDays(today, -WEEK_DAYS * k), r.trend)
    if (!a) return false
    avgs.push(a)
  }
  if (energyChangedAt && avgs[avgs.length - 1].from < addDays(energyChangedAt, f.ignoreDaysAfterEnergyChange)) return false
  for (let k = 0; k < f.weeks; k++) if (!(((avgs[k].kg - avgs[k + 1].kg) / avgs[k + 1].kg) * 100 < f.pctPerWeek)) return false
  return true
}

/** Start of the current run of lose targets (the current target when the history does not show it). */
function loseSince(i: CheckinInput): string {
  const sorted = i.targets.filter((t) => t.validFrom <= i.today).sort((a, b) => a.validFrom.localeCompare(b.validFrom))
  let start = i.target.validFrom
  for (let k = sorted.length - 1; k >= 0 && sorted[k].goal === 'lose'; k--) start = sorted[k].validFrom
  return start
}

/** The offer (never forced) to switch to maintenance: a long run of weight loss, or at least the share of main exercises stalled. */
function offerMaintenance(i: CheckinInput): boolean {
  if (i.target.goal !== 'lose') return false
  const m = i.rules.checkin.maintenanceOffer
  const long = daysBetween(loseSince(i), i.today) >= m.loseWeeks * WEEK_DAYS
  const stalled = i.stalled.main > 0 && i.stalled.stalledMain / i.stalled.main >= m.stalledShare
  return long || stalled
}

/** Row 5: the intake explains the rate: below the band and eating under the target, or above the band and eating over it. */
function explainedByIntake(status: RateStatus, intakeAvgKcal: number | null, targetKcal: number, [lo, hi]: [number, number]): boolean {
  if (intakeAvgKcal == null) return false
  return (status === 'below' && intakeAvgKcal * 100 < lo * targetKcal) || (status === 'above' && intakeAvgKcal * 100 > hi * targetKcal)
}

/**
 * The decision table of design doc 6.8; the first row that applies wins. The intake uses completed days only (the days before
 * today): today is still in progress and would pull the average down after the first meal.
 */
export function evaluateCheckin(i: CheckinInput): CheckinResult {
  const r = i.rules, c = r.checkin, t = i.target
  const valid = i.targets.filter((x) => x.validFrom <= i.today)
  const changedAt = energyOrGoalChangedAt(valid) ?? t.validFrom
  const daysSinceChange = daysBetween(changedAt, i.today)
  const sinceSetup = changedAt <= valid.reduce((m, x) => (x.validFrom < m ? x.validFrom : m), t.validFrom)
  const avgWeight = avg7(i.weighIns, i.today, r.trend)
  const rate = weeklyRate(i.weighIns, i.today, r.trend, addDays(changedAt, r.trend.excludeDaysAfterEnergyChange))
  const status = rate ? rateStatus(rate.pctPerWeek, r.goals[t.goal].rateBandPct) : null
  // weight for the limits of the energy: the 7-day average, else the last weigh-in, else the weight of the last calculation
  const weightKg = currentWeight(i.weighIns.filter((x) => x.date <= i.today), i.today, r.trend)?.kg ?? t.basis.weightKg

  // completed days only: the decision window, the last week and the week before it end yesterday
  const stats = (fromDaysAgo: number, toDaysAgo: number): WeekStats =>
    weekStats(i.days.filter((d) => d.date >= addDays(i.today, -fromDaysAgo) && d.date <= addDays(i.today, -toDaysAgo)))
  const window = stats(c.intakeWindowDays, 1)
  const intakeAvgKcal = window.avgKcal
  const week = stats(WEEK_DAYS, 1)
  const enoughLogs = week.kcalDays >= c.minLoggedDaysPerWeek && stats(2 * WEEK_DAYS, WEEK_DAYS + 1).kcalDays >= c.minLoggedDaysPerWeek

  // the protein offer follows the 7-day average only (a single weigh-in is never judged)
  const proteinRecalc = avgWeight && Math.abs(avgWeight.kg - t.basis.weightKg) >= r.proteinRecalcKg
    ? { proteinG: Math.round(t.proteinGPerKg * avgWeight.kg), weightKg: avgWeight.kg } : undefined
  const base: CheckinResult = {
    outcome: 'hold_data', avgWeight, rate, status, week, intakeAvgKcal, intakeDays: window.kcalDays, noIntakeNote: false,
    offerMaintenance: offerMaintenance(i), daysSinceChange, sinceSetup, workouts: i.workouts, ...(proteinRecalc ? { proteinRecalc } : {}),
  }
  const range = kcalRange({ ...i.body, weightKg }, t.goal, r)
  // the safety floor of 6.3 at the current weight, in multiples of the rounding step
  const floor = ceilTo(energyFloor({ ...i.body, weightKg }, r), r.roundKcal)
  /**
   * The new energy: clamped to the range of the goal, then moved by at most `maxMove` from the current energy (a target outside its
   * range moves towards it one step at a time), and never under the safety floor: a target under it is raised at least to the floor,
   * even by more than `maxMove` (safety has priority over the cap, design doc 6.3 and 6.8). Without a range (the safety floor leaves
   * no room) the energy cannot move.
   */
  const next = (kcal: number, maxMove: number): number => {
    if (!range) return t.kcal
    const inRange = Math.min(range.max, Math.max(range.min, kcal))
    return Math.max(floor, t.kcal + Math.max(-maxMove, Math.min(maxMove, inRange - t.kcal)))
  }
  const [minStep, maxStep] = c.stepKcal

  // 1. fast loss: for every goal, also with hidden calories, without the log condition and without the 14-day wait
  if (isFastLoss(i.weighIns, i.today, changedAt, r)) {
    const proposalKcal = next(t.kcal + c.safetyStepKcal, c.safetyStepKcal)
    return proposalKcal - t.kcal >= minStep ? { ...base, outcome: 'safety', stepKcal: c.safetyStepKcal, proposalKcal } : { ...base, outcome: 'safety' }
  }
  // 2. hidden calories: no energy proposal
  if (i.hideCalories) return { ...base, outcome: 'hidden' }
  // 3. no rate yet, or the energy changed less than 14 days ago
  const recent = daysSinceChange < c.minDaysBetweenEnergyChanges
  if (!rate || !status || recent) return { ...base, outcome: 'hold_data', reason: recent ? 'recent_change' : 'weighins' }
  // 4. inside the band
  if (status === 'in') return { ...base, outcome: 'on_track' }
  // 5. the intake explains the rate: below the band and eating under the target, or above it and eating over it
  if (enoughLogs && explainedByIntake(status, intakeAvgKcal, t.kcal, c.adherencePct)) return { ...base, outcome: 'hold_adherence' }
  // 6. and 7. a proposal (7: without the intake in the weight only mode); 8. too few logs
  if (!enoughLogs && i.mode !== 'weight_only') return { ...base, outcome: 'hold_data', reason: 'logs' }
  const noIntakeNote = !enoughLogs
  const raw = ((t.ratePctPerWeek / 100) * rate.to.kg - rate.kgPerWeek) * c.kcalPerKg / WEEK_DAYS
  const sign = raw < 0 ? -1 : 1
  const stepKcal = sign * Math.min(maxStep, Math.max(minStep, Math.round(Math.abs(raw) / r.roundKcal) * r.roundKcal))
  const proposalKcal = next(t.kcal + stepKcal, maxStep)
  // less than the minimum step left in the wanted direction (also when a target outside the range would be clamped the other way)
  if ((proposalKcal - t.kcal) * sign < minStep) return { ...base, outcome: 'floor', floorSide: sign < 0 ? 'low' : 'high', noIntakeNote }
  return { ...base, outcome: 'proposal', stepKcal, proposalKcal, noIntakeNote }
}

/**
 * Due on the chosen weekday (1 = Monday ... 7 = Sunday) once the first target is a week old, once per week, and never sooner than
 * `minDaysBetweenCheckins` after the last check-in (a changed weekday must not bring two check-ins in a few days).
 */
export function checkinDue(i: { today: string; weekday: number; lastCheckinDate: string | null; firstTargetDate: string | null; minDaysWithTarget: number; minDaysBetweenCheckins: number }): boolean {
  if (!i.firstTargetDate) return false
  const isoDay = ((parseDay(i.today).getDay() + 6) % 7) + 1
  const dueDate = addDays(i.today, -((isoDay - i.weekday + WEEK_DAYS) % WEEK_DAYS))
  if (daysBetween(i.firstTargetDate, dueDate) < i.minDaysWithTarget) return false
  return i.lastCheckinDate == null || (i.lastCheckinDate < dueDate && daysBetween(i.lastCheckinDate, i.today) >= i.minDaysBetweenCheckins)
}

/** What the person sees and hides, for the sentence of the check-in. */
export interface CheckinTextView { hideCalories: boolean; hideWeight: boolean; mode: CheckinInput['mode'] }

/** With hidden calories: the target stays and what the check-in follows instead (it never promises a proposal it will not make). */
const hiddenText = (mode: CheckinInput['mode']): string => tr(
  `Cieľ ostáva rovnaký. Sledujem ${mode === 'weight_only' ? 'hmotnosť' : 'bielkoviny'} a tréningy.`,
  `The target stays the same. The app follows your ${mode === 'weight_only' ? 'weight' : 'protein'} and workouts.`,
)
const weeks = (n: number): string => tr(count(n, 'týždeň', 'týždne', 'týždňov'), countEn(n, 'week', 'weeks'))
const askProfessional = (): string => tr('Poraď sa s odborníkom na výživu.', 'Talk to a nutrition professional.')
const signedKcal = (n: number): string => `${n > 0 ? '+' : ''}${fmtInt(n)}`
/** "za posledné 2 týždne", "za posledný týždeň", "za posledných 10 dní" (whole weeks when the days make them); "over the last 2 weeks". */
function lastPeriod(days: number): string {
  const [n, unit] = days % WEEK_DAYS === 0 ? [days / WEEK_DAYS, weeks(days / WEEK_DAYS)] : [days, tr(count(days, 'deň', 'dni', 'dní'), countEn(days, 'day', 'days'))]
  return tr(`za ${plural(n, 'posledný', 'posledné', 'posledných')} ${unit}`, `over the last ${n === 1 ? unit.replace(/^1 /, '') : unit}`)
}

/**
 * The sentence of the check-in. With hidden calories it never contains an energy number: an energy outcome gives the hidden
 * sentence, the fast loss a sentence without numbers. With hidden calories or hidden weight the fast loss names no percentage of the
 * body weight. The change in the text is the change actually proposed (after the range). Before the first proposal is possible the
 * hold never blames missing weigh-ins: the rate needs weigh-ins over a longer time anyway (design doc 6.8).
 */
export function checkinText(res: CheckinResult, target: NutritionTarget, view: CheckinTextView, r: NutritionRules): string {
  const c = r.checkin
  const hideCalories = view.hideCalories
  switch (res.outcome) {
    case 'safety': {
      const plain = hideCalories || view.hideWeight
      const head = plain
        ? tr('Hmotnosť klesá rýchlejšie, než je pre telo dobré.', 'Your weight is falling faster than is good for the body.')
        : tr(`Hmotnosť klesá o viac než ${fmtNum(Math.abs(c.fastLoss.pctPerWeek))} % týždenne už ${weeks(c.fastLoss.weeks)}.`, `Your weight has been falling by more than ${fmtNum(Math.abs(c.fastLoss.pctPerWeek))}% a week for ${weeks(c.fastLoss.weeks)}.`)
      if (res.proposalKcal == null) return `${head} ${askProfessional()}`
      const more = fmtInt(res.proposalKcal - target.kcal)
      return plain
        ? `${head} ${tr('Návrh: jesť o niečo viac. Zváž aj podporu odborníka.', 'Proposal: eat slightly more. Consider support from a professional as well.')}`
        : `${head} ${tr(`Návrh: zvýšiť príjem o ${more} kcal denne.`, `Proposal: raise your intake by ${more} kcal a day.`)}`
    }
    case 'hidden': return hiddenText(view.mode)
    case 'hold_data': {
      if (res.reason === 'logs') return tr('Cieľ ostáva. Zapísaných dní je málo, preto sa nedá povedať, koľko naozaj ješ.', 'The target stays. Too few days are logged to tell how much you really eat.') // no verb form that fixes a gender
      const first = firstProposalDays(r)
      if (res.daysSinceChange < first) {
        const since = res.sinceSetup ? tr('po nastavení cieľa', 'after setting the target') : tr('po nastavení alebo zmene cieľa', 'after setting or changing the target')
        const wait = weeks(Math.round(first / WEEK_DAYS))
        return tr(
          `Cieľ ostáva. Spoľahlivé tempo potrebuje váženia z dlhšieho obdobia. Prvý návrh príde najskôr ${wait} ${since}.`,
          `The target stays. A reliable pace needs weigh-ins over a longer period. The first proposal will come ${wait} ${since} at the earliest.`,
        )
      }
      if (res.reason === 'recent_change') {
        const n = Math.round(c.minDaysBetweenEnergyChanges / WEEK_DAYS)
        return tr(`Cieľ ostáva. Od poslednej zmeny ${plural(n, 'neprešiel', 'neprešli', 'neprešlo')} ${weeks(n)}.`, `The target stays. Less than ${weeks(n)} ${n === 1 ? 'has' : 'have'} passed since the last change.`)
      }
      return tr(
        `Cieľ ostáva. Na tempo chýbajú váženia, stačí sa vážiť aspoň ${count(r.trend.weighInsPerWeek, 'raz', 'razy', 'ráz')} týždenne.`,
        `The target stays. There are too few weigh-ins to tell the pace, weighing in at least ${countEn(r.trend.weighInsPerWeek, 'time', 'times')} a week is enough.`,
      )
    }
    case 'on_track': return tr('Tempo sedí, cieľ ostáva.', 'The pace is right, the target stays.')
    case 'hold_adherence':
      return hideCalories || res.intakeAvgKcal == null ? hiddenText(view.mode) : tr(
        `Priemerný príjem ${lastPeriod(c.intakeWindowDays)} bol ${fmtInt(res.intakeAvgKcal)} z ${fmtInt(target.kcal)} kcal. Cieľ ostáva, skús sa mu najprv priblížiť.`,
        `Your average intake ${lastPeriod(c.intakeWindowDays)} was ${fmtInt(res.intakeAvgKcal)} of ${fmtInt(target.kcal)} kcal. The target stays, try to get closer to it first.`,
      )
    case 'proposal': {
      if (hideCalories || res.proposalKcal == null) return hiddenText(view.mode)
      const pace = res.rate && res.status ? `${rateSentence(target.goal, res.status, res.rate.pctPerWeek)} ` : ''
      const note = res.noIntakeNote ? tr(' Tvoj skutočný príjem aplikácia nepozná, ber to ako odhad.', ' The app does not know your real intake, so take this as an estimate.') : ''
      const change = signedKcal(res.proposalKcal - target.kcal)
      return `${pace}${tr(`Návrh: ${change} kcal denne (orientačne).`, `Proposal: ${change} kcal a day (approximate).`)}${note}`
    }
    case 'floor':
      if (hideCalories) return hiddenText(view.mode)
      if (res.floorSide === 'high') return `${tr('Vyššie už cieľ nezvyšujem.', 'The app does not raise the target any further.')} ${askProfessional()}`
      // maintenance is offered only where it is a change of the goal (not to a person who already maintains)
      return `${tr('Nižšie už cieľ neznižujem.', 'The app does not lower the target any further.')} ${target.goal === 'maintain' ? askProfessional() : tr('Zváž udržiavanie alebo sa poraď s odborníkom na výživu.', 'Consider maintenance or talk to a nutrition professional.')}`
  }
}

/**
 * The target an accepted check-in stores, or null when nothing changes (no decision, a decline, nothing offered). The energy is the
 * accepted proposal as shown (already rounded and clamped to the range at the current weight); protein follows the 7-day average
 * only when that offer was accepted, otherwise protein and the weight of the calculation stay. Fat follows the energy, carbs are
 * the rest. Built with `macros` and not `computeTarget`, whose clamp at another weight could store an energy the person did not see.
 */
export function checkinTargetChange(i: {
  result: CheckinResult; target: NutritionTarget; decision?: 'accepted' | 'declined'; acceptProtein?: boolean; body: Omit<BodyInput, 'weightKg'>; rules: NutritionRules
}): Omit<NutritionTarget, 'id' | 'validFrom' | 'createdAt' | 'updatedAt'> | null {
  const { result, target: t, rules: r } = i
  const energy = i.decision === 'accepted' && result.proposalKcal != null ? result.proposalKcal : null
  const protein = i.acceptProtein ? result.proteinRecalc ?? null : null
  if (energy == null && !protein) return null
  const kcal = energy ?? t.kcal
  const b: BodyInput = { ...i.body, weightKg: protein ? protein.weightKg : t.basis.weightKg }
  const expenditure = tdee(b, r)
  return {
    goal: t.goal, ratePctPerWeek: t.ratePctPerWeek, proteinGPerKg: t.proteinGPerKg, ...macros(kcal, t.proteinGPerKg, b.weightKg, r),
    basis: { bmr: Math.round(bmr(b, r)), tdee: Math.round(expenditure), factor: Math.round((kcal / expenditure) * 100) / 100, activityLevel: b.activityLevel, weightKg: b.weightKg },
    reason: 'checkin',
  }
}
