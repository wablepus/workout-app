// The weekly check-in on the screens (design doc 13, section 6.8). Pure: the rows of the sheet, its one main button, the maintenance
// offer, the message after a save, the line of the history and the day of the first check-in. No kcal with hidden calories, no
// kilograms of the body with hidden weight.
import { checkinDue, type CheckinResult } from '../../core/nutrition/checkin'
import type { Checkin, Goal, NutritionRules, NutritionTarget } from '../../core/nutrition/types'
import { addDays, cap, count, fmtInt, fmtNum, fmtSigned, fromCount, parseDay, plural, WEEK_DAYS } from '../../core/text'
import { fmtAvgWeight, fmtDayMonth, fmtDayMonthYear, perDayText } from './texts'

/** `note`: the quiet second line under the label (the days a value is made of, the target rate), so the value stays on one line. */
export interface CheckinRow { label: string; value: string; note?: string }

const days = (n: number): string => count(n, 'deň', 'dni', 'dní')
/** "za 7 dní, 6 zapísaných dní", "za 14 dní, 1 zapísaný deň"; without a logged day only the period. */
const periodNote = (period: number, n: number): string =>
  `za ${days(period)}${n > 0 ? `, ${n} ${plural(n, 'zapísaný', 'zapísané', 'zapísaných')} ${plural(n, 'deň', 'dni', 'dní')}` : ''}`
/** "3 420 z 3 500", "3 zo 4". */
const of = (value: number, total: number): string => `${fmtInt(value)} ${fromCount(Math.round(total))} ${fmtInt(total)}`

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
    rows.push({ label: 'Hmotnosť', ...(res.avgWeight ? { value: fmtAvgWeight(res.avgWeight.kg), note: `priemer za ${days(i.rules.trend.averageDays)}` } : { value: 'málo vážení' }) })
    const pace = t.ratePctPerWeek === 0 ? 'cieľ bez zmeny' : `cieľ asi ${fmtSigned((t.ratePctPerWeek / 100) * (res.rate?.to.kg ?? 0), 1)} kg`
    rows.push({ label: 'Tempo', ...(res.rate ? { value: `${fmtSigned(res.rate.kgPerWeek, 1)} kg týždenne`, note: pace } : { value: 'zatiaľ sa nedá určiť' }) })
  }
  if (i.mode !== 'weight_only') {
    const w = res.week
    const decision = res.outcome === 'proposal' || res.outcome === 'hold_adherence'
    const intakeShown = !i.hideCalories
    if (intakeShown) {
      const [avg, n, period] = decision ? [res.intakeAvgKcal, res.intakeDays, i.rules.checkin.intakeWindowDays] : [w.avgKcal, w.kcalDays, WEEK_DAYS]
      rows.push({ label: 'Príjem', value: avg != null ? `${of(avg, t.kcal)} kcal` : 'málo zápisov', note: periodNote(period, avg != null ? n : 0) })
    }
    const protein = w.avgProtein != null ? `${of(w.avgProtein, t.proteinG)} g` : 'málo zápisov'
    // the protein row names its days itself unless the intake row above it names the same 7 days
    rows.push(intakeShown && !decision
      ? { label: 'Bielkoviny', value: protein }
      : { label: 'Bielkoviny', value: protein, note: periodNote(WEEK_DAYS, w.avgProtein != null ? w.proteinDays : 0) })
  }
  rows.push({ label: 'Tréningy', value: `${res.workouts} ${fromCount(i.planned)} ${i.planned}` })
  return rows
}

export interface CheckinButton { label: string; decision?: 'accepted' | 'declined' }

/** The switch "Upraviť bielkoviny" starts off: the protein for the new weight changes only by the person's explicit choice (design doc 6.2). */
export const PROTEIN_RECALC_DEFAULT = false

/** What a pressed button of the sheet saves: its decision on the energy, and the offered protein only while the switch is on. */
export const checkinApplied = (b: CheckinButton, proteinOn: boolean, res: CheckinResult): { decision: CheckinButton['decision']; acceptProtein: boolean } =>
  ({ decision: b.decision, acceptProtein: proteinOn && !!res.proteinRecalc })

const CHANGE_LATER = 'Cieľ môžeš kedykoľvek upraviť vo Viac > Strava a cieľ.'
/** The quiet line above the buttons of a proposal: why the step is small, or why it is larger (a target raised to the safety floor). */
export const proposalNote = (res: CheckinResult, t: NutritionTarget, r: NutritionRules): string =>
  res.proposalKcal != null && Math.abs(res.proposalKcal - t.kcal) > r.checkin.stepKcal[1]
    ? `Súčasný cieľ je pod bezpečnou hranicou, preto je krok väčší. ${CHANGE_LATER}`
    : `Prepočet je orientačný, preto je krok malý. ${CHANGE_LATER}`

/**
 * One main button per state (design doc 13, section 6.10): a proposal (also the safety one) is accepted with the main button or
 * the current energy is kept; every other result, and a safety result without room in the range, has only "Rozumiem".
 */
export function checkinActions(res: CheckinResult, t: NutritionTarget, hideCalories: boolean): { primary: CheckinButton; secondary?: CheckinButton; proposal: boolean } {
  if ((res.outcome === 'proposal' || res.outcome === 'safety') && res.proposalKcal != null) {
    if (hideCalories) return { primary: { label: res.proposalKcal > t.kcal ? 'Zvýšiť cieľ' : 'Znížiť cieľ', decision: 'accepted' }, secondary: { label: 'Nechať', decision: 'declined' }, proposal: true }
    return { primary: { label: `Prijať ${fmtInt(res.proposalKcal)} kcal`, decision: 'accepted' }, secondary: { label: `Nechať ${fmtInt(t.kcal)} kcal`, decision: 'declined' }, proposal: true }
  }
  return { primary: { label: 'Rozumiem' }, proposal: false }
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
  const grams = `${fmtInt(res.proteinRecalc.proteinG)} g (teraz ${fmtInt(t.proteinG)} g).`
  return hideWeight ? `Bielkoviny podľa aktuálnej hmotnosti: ${grams}` : `Hmotnosť sa ti zmenila o ${fmtNum(r.proteinRecalcKg)} kg alebo viac. Bielkoviny podľa novej hmotnosti: ${grams}`
}

/** The message after a save that changed the target (an accepted energy and/or the new protein), else null. */
export function checkinSavedText(i: { result: CheckinResult; target: NutritionTarget; decision?: 'accepted' | 'declined'; acceptProtein: boolean; hideCalories: boolean }): string | null {
  const kcal = i.decision === 'accepted' && i.result.proposalKcal != null ? i.result.proposalKcal : null
  const protein = i.acceptProtein && i.result.proteinRecalc ? i.result.proteinRecalc.proteinG : null
  if (kcal == null && protein == null) return null
  if (i.hideCalories) return protein != null ? `Cieľ zmenený: ${fmtInt(protein)} g bielkovín` : 'Cieľ zmenený'
  return `Cieľ zmenený: ${perDayText({ kcal: kcal ?? i.target.kcal, proteinG: protein ?? i.target.proteinG }, false)}`
}

const OUTCOME_PHRASE: Record<Exclude<Checkin['outcome'], 'proposal'>, string> = {
  safety: 'Rýchly úbytok hmotnosti', hidden: 'Bez návrhu kalórií', hold_data: 'Málo dát na úpravu', on_track: 'Tempo sedí',
  hold_adherence: 'Príjem sa líšil od cieľa', floor: 'Cieľ na hranici rozsahu',
}

/** "21. 12. 2026 · Návrh 3 700 kcal · prijaté" (the history in the settings, in the format of the history of targets). */
export function checkinHistoryLine(c: Pick<Checkin, 'date' | 'outcome' | 'proposalKcal' | 'decision' | 'targetId'>, hideCalories: boolean): string {
  const proposal = c.proposalKcal != null ? (hideCalories ? 'návrh úpravy cieľa' : `návrh ${fmtInt(c.proposalKcal)} kcal`) : null
  const parts = [fmtDayMonthYear(c.date), c.outcome === 'proposal' ? cap(proposal ?? 'návrh úpravy cieľa') : OUTCOME_PHRASE[c.outcome]]
  if (c.outcome !== 'proposal' && proposal) parts.push(proposal)
  if (proposal && c.decision) parts.push(c.decision === 'accepted' ? 'prijaté' : 'ponechané')
  // a target changed without an accepted energy: the protein for the new weight
  if (c.targetId && c.decision !== 'accepted') parts.push('bielkoviny upravené')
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

const ON_WEEKDAY = ['v pondelok', 'v utorok', 'v stredu', 'vo štvrtok', 'v piatok', 'v sobotu', 'v nedeľu']
/** "v pondelok", "vo štvrtok" (1 = Monday ... 7 = Sunday). */
export const weekdayOn = (isoDay: number): string => ON_WEEKDAY[isoDay - 1] ?? ''

/** "Príde v pondelok 28. 12." (the open step of the first steps; the date already ends with its period). */
export const firstCheckinText = (date: string): string => `Príde ${weekdayOn(((parseDay(date).getDay() + 6) % 7) + 1)} ${fmtDayMonth(date)}`
