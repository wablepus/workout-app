// The weekly check-in on the screens (design doc 13, section 6.8). Pure: the rows of the sheet, its one main button, the maintenance
// offer, the message after a save, the line of the history and the day of the first check-in. No kcal with hidden calories, no
// kilograms of the body with hidden weight.
import { tr } from '../../core/i18n'
import { checkinDue, type CheckinResult } from '../../core/nutrition/checkin'
import type { Checkin, Goal, NutritionRules, NutritionTarget } from '../../core/nutrition/types'
import { addDays, cap, count, countEn, fmtInt, fmtNum, fmtSigned, fromCount, parseDay, plural, WEEK_DAYS } from '../../core/text'
import { fmtAvgWeight, fmtDayMonth, fmtDayMonthYear, perDayText } from './texts'

/** `note`: the quiet second line under the label (the days a value is made of, the target rate), so the value stays on one line. */
export interface CheckinRow { label: string; value: string; note?: string }

const days = (n: number): string => tr(count(n, 'deň', 'dni', 'dní'), countEn(n, 'day', 'days'))
/** "za 7 dní, 6 zapísaných dní", "za 14 dní, 1 zapísaný deň" ("over 7 days, 6 days logged"); without a logged day only the period. */
const periodNote = (period: number, n: number): string => tr(
  `za ${days(period)}${n > 0 ? `, ${n} ${plural(n, 'zapísaný', 'zapísané', 'zapísaných')} ${plural(n, 'deň', 'dni', 'dní')}` : ''}`,
  `over ${days(period)}${n > 0 ? `, ${days(n)} logged` : ''}`,
)
/** "3 420 z 3 500", "3 zo 4". */
const of = (value: number, total: number): string => `${fmtInt(value)} ${tr(fromCount(Math.round(total)), 'of')} ${fmtInt(total)}`

/**
 * Label on the left with its days as a note, value on the right: the 7-day average weight, the rate against the target rate (kg with one decimal), the
 * intake, the protein and the workouts against the plan. The intake is the one the sentence talks about: the decision window
 * (14 days) for a proposal and a hold for the intake, else the 7 completed days before today; the protein is always the 7 days and
 * names them when the intake row above it does not. Hidden weight: no weight and no rate (both are kilograms of the body). The mode
 * 'weight_only': no intake, no protein.
 */
export function checkinRows(i: { result: CheckinResult; target: NutritionTarget; planned: number; hideCalories: boolean; hideWeight: boolean; mode: 'full' | 'light' | 'weight_only'; rules: NutritionRules }): CheckinRow[] {
  const { result: res, target: t } = i
  const rows: CheckinRow[] = []
  if (!i.hideWeight) {
    rows.push({ label: tr('Hmotnosť', 'Weight'), ...(res.avgWeight ? { value: fmtAvgWeight(res.avgWeight.kg), note: tr(`priemer za ${days(i.rules.trend.averageDays)}`, `${i.rules.trend.averageDays}-day average`) } : { value: tr('málo vážení', 'too few weigh-ins') }) })
    const paceKg = fmtSigned((t.ratePctPerWeek / 100) * (res.rate?.to.kg ?? 0), 1)
    const pace = t.ratePctPerWeek === 0 ? tr('cieľ bez zmeny', 'target: no change') : tr(`cieľ asi ${paceKg} kg`, `target about ${paceKg} kg`)
    rows.push({ label: tr('Tempo', 'Pace'), ...(res.rate ? { value: `${fmtSigned(res.rate.kgPerWeek, 1)} ${tr('kg týždenne', 'kg a week')}`, note: pace } : { value: tr('zatiaľ sa nedá určiť', 'not known yet') }) })
  }
  if (i.mode !== 'weight_only') {
    const fewLogs = tr('málo zápisov', 'too few logs')
    const w = res.week
    const decision = res.outcome === 'proposal' || res.outcome === 'hold_adherence'
    const intakeShown = !i.hideCalories
    if (intakeShown) {
      const [avg, n, period] = decision ? [res.intakeAvgKcal, res.intakeDays, i.rules.checkin.intakeWindowDays] : [w.avgKcal, w.kcalDays, WEEK_DAYS]
      rows.push({ label: tr('Príjem', 'Intake'), value: avg != null ? `${of(avg, t.kcal)} kcal` : fewLogs, note: periodNote(period, avg != null ? n : 0) })
    }
    const protein = w.avgProtein != null ? `${of(w.avgProtein, t.proteinG)} g` : fewLogs
    const label = tr('Bielkoviny', 'Protein')
    // the protein row names its days itself unless the intake row above it names the same 7 days
    rows.push(intakeShown && !decision
      ? { label, value: protein }
      : { label, value: protein, note: periodNote(WEEK_DAYS, w.avgProtein != null ? w.proteinDays : 0) })
  }
  rows.push({ label: tr('Tréningy', 'Workouts'), value: `${res.workouts} ${tr(fromCount(i.planned), 'of')} ${i.planned}` })
  return rows
}

export interface CheckinButton { label: string; decision?: 'accepted' | 'declined' }

/** The switch "Upraviť bielkoviny" starts off: the protein for the new weight changes only by the person's explicit choice (design doc 6.2). */
export const PROTEIN_RECALC_DEFAULT = false

/** What a pressed button of the sheet saves: its decision on the energy, and the offered protein only while the switch is on. */
export const checkinApplied = (b: CheckinButton, proteinOn: boolean, res: CheckinResult): { decision: CheckinButton['decision']; acceptProtein: boolean } =>
  ({ decision: b.decision, acceptProtein: proteinOn && !!res.proteinRecalc })

const changeLater = (): string => tr('Cieľ môžeš kedykoľvek upraviť vo Viac > Strava a cieľ.', 'You can change the target at any time in More > Food and goal.')
/** The quiet line above the buttons of a proposal: why the step is small, or why it is larger (a target raised to the safety floor). */
export const proposalNote = (res: CheckinResult, t: NutritionTarget, r: NutritionRules): string =>
  res.proposalKcal != null && Math.abs(res.proposalKcal - t.kcal) > r.checkin.stepKcal[1]
    ? `${tr('Súčasný cieľ je pod bezpečnou hranicou, preto je krok väčší.', 'The current target is below the safe limit, so the step is larger.')} ${changeLater()}`
    : `${tr('Prepočet je orientačný, preto je krok malý.', 'The calculation is approximate, so the step is small.')} ${changeLater()}`

/**
 * One main button per state (design doc 13, section 6.10): a proposal (also the safety one) is accepted with the main button or
 * the current energy is kept; every other result, and a safety result without room in the range, has only "Rozumiem".
 */
export function checkinActions(res: CheckinResult, t: NutritionTarget, hideCalories: boolean): { primary: CheckinButton; secondary?: CheckinButton; proposal: boolean } {
  if ((res.outcome === 'proposal' || res.outcome === 'safety') && res.proposalKcal != null) {
    if (hideCalories) return { primary: { label: res.proposalKcal > t.kcal ? tr('Zvýšiť cieľ', 'Raise target') : tr('Znížiť cieľ', 'Lower target'), decision: 'accepted' }, secondary: { label: tr('Nechať', 'Keep'), decision: 'declined' }, proposal: true }
    return { primary: { label: `${tr('Prijať', 'Accept')} ${fmtInt(res.proposalKcal)} kcal`, decision: 'accepted' }, secondary: { label: `${tr('Nechať', 'Keep')} ${fmtInt(t.kcal)} kcal`, decision: 'declined' }, proposal: true }
  }
  return { primary: { label: tr('Rozumiem', 'Got it') }, proposal: false }
}

/**
 * How maintenance is offered (never forced): 'offer' with its own sentence (long weight loss or stalled main exercises), 'floor'
 * only as a quiet button when the energy is at the lower edge of a lose or gain goal (the sentence already suggests maintenance).
 */
export function maintenanceChoice(res: CheckinResult, goal: Goal): 'offer' | 'floor' | null {
  if (res.offerMaintenance) return 'offer'
  return res.outcome === 'floor' && res.floorSide === 'low' && goal !== 'maintain' ? 'floor' : null
}

/** The block about the protein for the new weight, or null when it is not offered; no kilograms of the body with hidden weight. */
export function proteinRecalcText(res: CheckinResult, t: NutritionTarget, r: NutritionRules, hideWeight: boolean): string | null {
  if (!res.proteinRecalc) return null
  const grams = `${fmtInt(res.proteinRecalc.proteinG)} g (${tr('teraz', 'now')} ${fmtInt(t.proteinG)} g).`
  const kg = fmtNum(r.proteinRecalcKg)
  return hideWeight
    ? tr(`Bielkoviny podľa aktuálnej hmotnosti: ${grams}`, `Protein for your current weight: ${grams}`)
    : tr(`Hmotnosť sa ti zmenila o ${kg} kg alebo viac. Bielkoviny podľa novej hmotnosti: ${grams}`, `Your weight has changed by ${kg} kg or more. Protein for the new weight: ${grams}`)
}

/** The message after a save that changed the target (an accepted energy and/or the new protein), else null. */
export function checkinSavedText(i: { result: CheckinResult; target: NutritionTarget; decision?: 'accepted' | 'declined'; acceptProtein: boolean; hideCalories: boolean }): string | null {
  const kcal = i.decision === 'accepted' && i.result.proposalKcal != null ? i.result.proposalKcal : null
  const protein = i.acceptProtein && i.result.proteinRecalc ? i.result.proteinRecalc.proteinG : null
  if (kcal == null && protein == null) return null
  const changed = tr('Cieľ zmenený', 'Target changed')
  if (i.hideCalories) return protein != null ? `${changed}: ${fmtInt(protein)} ${tr('g bielkovín', 'g protein')}` : changed
  return `${changed}: ${perDayText({ kcal: kcal ?? i.target.kcal, proteinG: protein ?? i.target.proteinG }, false)}`
}

const outcomePhrases = (): Record<Exclude<Checkin['outcome'], 'proposal'>, string> => tr({
  safety: 'Rýchly úbytok hmotnosti', hidden: 'Bez návrhu kalórií', hold_data: 'Málo dát na úpravu', on_track: 'Tempo sedí',
  hold_adherence: 'Príjem sa líšil od cieľa', floor: 'Cieľ na hranici rozsahu',
}, {
  safety: 'Fast weight loss', hidden: 'No calorie proposal', hold_data: 'Too little data for a change', on_track: 'Pace is right',
  hold_adherence: 'Intake differed from the target', floor: 'Target at the edge of the range',
})

/** "21. 12. 2026 · Návrh 3 700 kcal · prijaté" (the history in the settings, in the format of the history of targets). */
export function checkinHistoryLine(c: Pick<Checkin, 'date' | 'outcome' | 'proposalKcal' | 'decision' | 'targetId'>, hideCalories: boolean): string {
  const change = tr('návrh úpravy cieľa', 'proposed change of the target')
  const proposal = c.proposalKcal != null ? (hideCalories ? change : `${tr('návrh', 'proposal')} ${fmtInt(c.proposalKcal)} kcal`) : null
  const parts = [fmtDayMonthYear(c.date), c.outcome === 'proposal' ? cap(proposal ?? change) : outcomePhrases()[c.outcome]]
  if (c.outcome !== 'proposal' && proposal) parts.push(proposal)
  if (proposal && c.decision) parts.push(c.decision === 'accepted' ? tr('prijaté', 'accepted') : tr('ponechané', 'kept'))
  // a target changed without an accepted energy: the protein for the new weight
  if (c.targetId && c.decision !== 'accepted') parts.push(tr('bielkoviny upravené', 'protein changed'))
  return parts.join(' · ')
}

/** The first day from today on when the check-in is due (the same rule as `checkinDue`), or null without a target. */
export function nextCheckinDate(i: { today: string; weekday: number; firstTargetDate: string | null; lastCheckinDate: string | null; minDaysWithTarget: number; minDaysBetweenCheckins: number }): string | null {
  if (!i.firstTargetDate) return null
  for (let k = 0; k <= 5 * WEEK_DAYS; k++) {
    const d = addDays(i.today, k)
    if (checkinDue({ ...i, today: d })) return d
  }
  return null
}

const onWeekdays = (): string[] => tr(
  ['v pondelok', 'v utorok', 'v stredu', 'vo štvrtok', 'v piatok', 'v sobotu', 'v nedeľu'],
  ['on Monday', 'on Tuesday', 'on Wednesday', 'on Thursday', 'on Friday', 'on Saturday', 'on Sunday'],
)
/** "v pondelok", "vo štvrtok", "on Monday" (1 = Monday ... 7 = Sunday). */
export const weekdayOn = (isoDay: number): string => onWeekdays()[isoDay - 1] ?? ''

/** "Príde v pondelok 28. 12." (the open step of the first steps; the date already ends with its period). */
export const firstCheckinText = (date: string): string => `${tr('Príde', 'Comes')} ${weekdayOn(((parseDay(date).getDay() + 6) % 7) + 1)} ${fmtDayMonth(date)}`
