// Texts of the nutrition screens (design doc 13, sections 6.2 to 6.4 and 6.10). Pure, so the wording and the number formats are tested.
// No abbreviations (BMR, TDEE, PAL, EWMA) and no kcal number when the calories are hidden.
import { locale, tr } from '../../core/i18n'
import { cap, count, countEn, fmtDec, fmtInt, fmtNum, fmtSigned, fromCount, parseDay, plural } from '../../core/text'
import { WEEKDAY_NAME } from '../../core/week'
import { amountText, stateLabel, type FoodItem } from '../../core/nutrition/foods'
import { errorText as sharedErrorText } from '../errors'
import type { DayTotals, Remaining, WeekStats } from '../../core/nutrition/intake'
import type { FirstStep } from '../../core/nutrition/intro'
import type { FoodAmount, FoodSnapshot, Goal, NutritionRules, Sex, TargetBasis, TargetNumbers, TrainingMealRules } from '../../core/nutrition/types'

/** The label maps are functions inside this file, so a text is built in the language of the moment; the exported constants are read once at start. */
const goalLabels = (): Record<Goal, string> => tr(
  { gain: 'Naberať svaly', maintain: 'Udržať hmotnosť a spevniť', lose: 'Schudnúť tuk' },
  { gain: 'Build muscle', maintain: 'Maintain weight and firm up', lose: 'Lose fat' },
)
export const GOAL_LABEL = goalLabels()
/** The goal in one word, for a row that has no room for the full label (Viac). */
export const GOAL_SHORT: Record<Goal, string> = tr(
  { gain: 'Naberanie', maintain: 'Udržiavanie', lose: 'Chudnutie' },
  { gain: 'Muscle gain', maintain: 'Maintenance', lose: 'Fat loss' },
)
/** The unit of protein in a compact row, next to the calories: the grams alone would not say what they are. */
const proteinGShort = (): string => tr('g bielk.', 'g protein')
/** The full unit of protein: "190 g bielkovín", "190 g protein". */
const proteinG = (): string => tr('g bielkovín', 'g protein')

/** Short English months; toLocaleDateString would give "Sept". */
const MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const WEEKDAYS_EN = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']

/** "20. 12." ("20 Dec") for a local day "YYYY-MM-DD". */
export const fmtDayMonth = (d: string): string => { const x = parseDay(d); return tr(`${x.getDate()}. ${x.getMonth() + 1}.`, `${x.getDate()} ${MONTHS_EN[x.getMonth()]}`) }
/** "20. 12. 2026" ("20 Dec 2026") for a local day. */
export const fmtDayMonthYear = (d: string): string => `${fmtDayMonth(d)} ${parseDay(d).getFullYear()}`

/** A body weight always with one decimal, e.g. "95,0 kg", "95,2 kg": a weigh-in, an average and the weight of the profile read the same. */
export const fmtWeight = (kg: number): string => `${fmtDec(kg, 1)} kg`
/** An average weight: the same format as every body weight (94,97 is "95,0 kg"). */
export const fmtAvgWeight = fmtWeight

/** Percent with up to two decimals and a sign, trailing zeros dropped, e.g. "+0,25", "+0,5", "-0,75", "0". */
export const fmtSignedPct = (n: number): string => fmtSigned(n, 2).replace(/[.,]?0+$/, '') || '0'

/** "Aplikácia počíta s týmito údajmi: muž, 26 rokov, 198 cm, 95,0 kg, sedavá práca, bežný pohyb a 2 až 4 tréningy." (hideWeight: no kg value) */
export function profileSentence(p: { sex: 'male' | 'female'; ageYears: number; heightCm: number; weightKg: number; activityLabel: string; hideWeight?: boolean; weightIsAverage?: boolean }): string {
  const activity = p.activityLabel.charAt(0).toLocaleLowerCase(locale()) + p.activityLabel.slice(1)
  const weight = p.hideWeight ? tr('aktuálna hmotnosť', 'current weight') : p.weightIsAverage ? fmtAvgWeight(p.weightKg) : fmtWeight(p.weightKg)
  return tr(
    `Aplikácia počíta s týmito údajmi: ${p.sex === 'male' ? 'muž' : 'žena'}, ${count(p.ageYears, 'rok', 'roky', 'rokov')}, ${fmtNum(p.heightCm)} cm, ${weight}, ${activity}.`,
    `The app calculates with this data: ${p.sex}, ${countEn(p.ageYears, 'year', 'years')} old, ${fmtNum(p.heightCm)} cm, ${weight}, ${activity}.`,
  )
}

/** "3 500 kcal · 190 g bielkovín", or only the protein when the calories are hidden. */
export const perDayText = (n: Pick<TargetNumbers, 'kcal' | 'proteinG'>, hideCalories: boolean): string =>
  hideCalories ? `${fmtInt(n.proteinG)} ${proteinG()}` : `${fmtInt(n.kcal)} kcal · ${fmtInt(n.proteinG)} ${proteinG()}`

/** "Tuky asi 97 g · sacharidy asi 467 g · vláknina aspoň 25 g". */
export const macroLine = (n: TargetNumbers): string => tr(
  `Tuky asi ${fmtInt(n.fatG)} g · sacharidy asi ${fmtInt(n.carbsG)} g · vláknina aspoň ${fmtInt(n.fiberG)} g`,
  `Fat about ${fmtInt(n.fatG)} g · carbs about ${fmtInt(n.carbsG)} g · fibre at least ${fmtInt(n.fiberG)} g`,
)

/** The sentence under the two numbers of the result. */
export const eatSentence = (n: Pick<TargetNumbers, 'kcal' | 'proteinG'>, hideCalories: boolean): string => tr(
  `Jedz približne ${hideCalories ? '' : `${fmtInt(n.kcal)} kcal a `}${fmtInt(n.proteinG)} g bielkovín denne. Netreba to trafiť presne, dôležitý je priemer za týždeň.`,
  `Eat about ${hideCalories ? '' : `${fmtInt(n.kcal)} kcal and `}${fmtInt(n.proteinG)} g protein a day. There is no need to hit it exactly, the average over the week is what matters.`,
)

/** Lines of "Ako sa to počíta" (never shown with hidden calories; hideWeight: no kg value of the body). */
export function breakdownLines(i: { numbers: TargetNumbers; basis: TargetBasis; proteinGPerKg: number; rules: NutritionRules; hideWeight?: boolean }): string[] {
  const { numbers, basis, rules } = i
  const perKg = fmtDec(i.proteinGPerKg, 1), protein = fmtInt(numbers.proteinG)
  return [
    `${tr('Pokojový výdaj (telo v pokoji)', 'Resting expenditure (body at rest)')}: ${fmtInt(basis.bmr)} kcal`,
    `${tr('Denný výdaj s tvojou aktivitou', 'Daily expenditure with your activity')} (× ${fmtDec(rules.pal[basis.activityLevel], 2)}): ${fmtInt(basis.tdee)} kcal`,
    `${tr('Úprava podľa cieľa', 'Adjustment for the goal')} (× ${fmtDec(basis.factor, 2)}): ${fmtInt(numbers.kcal)} kcal ${tr('po zaokrúhlení', 'after rounding')}`,
    i.hideWeight
      ? tr(`Bielkoviny: ${perKg} g na kg telesnej hmotnosti = ${protein} g`, `Protein: ${perKg} g per kg of body weight = ${protein} g`)
      : tr(`Bielkoviny: ${perKg} g na kg × ${fmtWeight(basis.weightKg)} = ${protein} g`, `Protein: ${perKg} g per kg × ${fmtWeight(basis.weightKg)} = ${protein} g`),
    tr(`Tuky: ${fmtNum(rules.fatPctEnergy)} % kalórií, sacharidy: zvyšok`, `Fat: ${fmtNum(rules.fatPctEnergy)}% of calories, carbs: the rest`),
  ]
}

/** What the goal means, with the planned pace in the person's kilograms (step 2 of the setup); without kilograms with hidden weight. */
export function goalSentence(goal: Goal, paceKg: number, hideWeight: boolean): string {
  const pace = fmtDec(Math.abs(paceKg), 1)
  const kg = hideWeight ? '' : tr(`, asi ${pace} kg týždenne`, `, by about ${pace} kg a week`)
  if (goal === 'gain') return tr(`Ješ o niečo viac, než spáliš. Hmotnosť ide pomaly hore${kg}.`, `You eat slightly more than you burn. Your weight goes up slowly${kg}.`)
  if (goal === 'lose') return tr(`Ješ o niečo menej, než spáliš. Hmotnosť ide pomaly dole${kg}. Vyššie bielkoviny pomáhajú udržať svaly.`, `You eat slightly less than you burn. Your weight goes down slowly${kg}. Higher protein helps to keep muscle.`)
  return tr('Ješ približne toľko, koľko spáliš. Hmotnosť ostáva, zlepšuješ sa tréningom.', 'You eat about as much as you burn. Your weight stays, you improve through training.')
}

/** Why the weight loss goal is not available in the setup; the eating disorder answer is referred to, not named. */
export const loseBlockedText = (by: 'bmi' | 'ed', minBmi: number): string =>
  by === 'bmi'
    ? tr(`Nedostupné: hmotnosť je na tvoju výšku nízka (BMI pod ${fmtNum(minBmi)}). Poraď sa s lekárom.`, `Not available: your weight is low for your height (BMI under ${fmtNum(minBmi)}). Talk to a doctor.`)
    : tr('Nedostupné podľa tvojej odpovede v prvom kroku.', 'Not available because of your answer in the first step.')

/** The card of a stored lose target that is no longer allowed (Strava and its settings); the BMI reason with the advice of 6.3. */
export const blockedTargetText = (by: 'bmi' | 'ed' | null, minBmi: number): string => tr(
  `Cieľ chudnutie už nie je dostupný.${by === 'bmi' ? ` Hmotnosť je na tvoju výšku už nízka (BMI pod ${fmtNum(minBmi)}). Poraď sa s lekárom.` : ''} Vyber udržiavanie alebo naberanie.`,
  `Fat loss is no longer available as a goal.${by === 'bmi' ? ` Your weight is already low for your height (BMI under ${fmtNum(minBmi)}). Talk to a doctor.` : ''} Choose maintenance or muscle gain.`,
)

/** A stored target under the safety floor at the current profile and weight (design doc 6.3); no kcal words with hidden calories. */
export const targetBelowFloorText = (hideCalories: boolean): string =>
  hideCalories
    ? tr('Cieľ treba prepočítať podľa aktuálneho profilu.', 'The target needs to be recalculated for your current profile.')
    : tr('Cieľ je pod bezpečnou hranicou pre tvoj súčasný výdaj. Prepočítaj ho.', 'The target is below the safe limit for your current expenditure. Recalculate it.')

/** The warning of a large deficit (setup and manual edit): the fact and its sourced reason, no advice how long to keep it. */
export const deficitWarningText = (warnPct: number): string => tr(
  `Cieľ je viac než ${fmtNum(warnPct)} % pod tvojím denným výdajom. Pri veľkom deficite sa svaly udržia ťažšie.`,
  `The target is more than ${fmtNum(warnPct)}% below your daily expenditure. In a large deficit, muscle is harder to keep.`,
)

/** The range of the manual edit; with hidden calories the range of protein per kg (never a kcal number). */
export const manualRangeText = (kcal: { min: number; max: number }, protein: readonly [number, number], hideCalories: boolean): string =>
  hideCalories
    ? tr(`Bielkoviny môžeš meniť od ${fmtDec(protein[0], 1)} do ${fmtDec(protein[1], 1)} g na kg telesnej hmotnosti.`, `You can set protein from ${fmtDec(protein[0], 1)} to ${fmtDec(protein[1], 1)} g per kg of body weight.`)
    : tr(`Kalórie môžeš meniť od ${fmtInt(kcal.min)} do ${fmtInt(kcal.max)} kcal.`, `You can set calories from ${fmtInt(kcal.min)} to ${fmtInt(kcal.max)} kcal.`)

/** The note of the hidden weight; after the eating disorder answer only the fact, without the invitation to show it again. */
export const hiddenWeightText = (edHistory: boolean): string => edHistory
  ? tr('Hmotnosť je skrytá.', 'Weight is hidden.')
  : tr('Hmotnosť je skrytá. Zobraziť ju môžeš vo Viac > Strava a cieľ.', 'Weight is hidden. You can show it in More > Food and goal.')

/** The target would fall under the safety floor; without the number when the calories are hidden. */
export function belowFloorText(goal: Goal, minKcal: number, hideCalories: boolean): string {
  const under = hideCalories ? tr('príliš nízko', 'too low') : tr(`pod ${fmtInt(minKcal)} kcal`, `under ${fmtInt(minKcal)} kcal`)
  return goal === 'lose'
    ? tr(
      `Pre chudnutie by cieľ vyšiel ${under}. Taký cieľ aplikácia nenavrhuje. Zvoľ udržiavanie alebo sa poraď s odborníkom na výživu.`,
      `For fat loss the target would come out ${under}. The app does not suggest such a target. Choose maintenance or talk to a nutrition professional.`,
    )
    : tr(
      `Pre tento cieľ by výpočet vyšiel ${under}. Taký cieľ aplikácia nenavrhuje. Poraď sa s odborníkom na výživu.`,
      `For this goal the target would come out ${under}. The app does not suggest such a target. Talk to a nutrition professional.`,
    )
}

/**
 * "Tempo za posledné 3 týždne: +0,2 kg týždenne (+0,21 %). Cieľ je asi +0,2 až +0,5 kg týždenne (+0,25 až +0,5 %)." (without a
 * goal only the rate): kg with one decimal first, the percent second; the band in kg is the band times `weightKg`.
 */
export function rateLine(r: { kgPerWeek: number; pctPerWeek: number; spanDays: number }, band: [number, number] | null, weightKg: number): string {
  const weeks = Math.round(r.spanDays / 7)
  const kgText = fmtSigned(r.kgPerWeek, 1), pctText = fmtSigned(r.pctPerWeek, 2)
  const rate = tr(
    `Tempo za ${plural(weeks, 'posledný', 'posledné', 'posledných')} ${count(weeks, 'týždeň', 'týždne', 'týždňov')}: ${kgText} kg týždenne (${pctText} %).`,
    `Pace over the last ${weeks === 1 ? 'week' : `${weeks} weeks`}: ${kgText} kg a week (${pctText}%).`,
  )
  if (!band) return rate
  const kg = (pct: number) => fmtSigned((pct / 100) * weightKg, 1)
  return `${rate} ${tr(
    `Cieľ je asi ${kg(band[0])} až ${kg(band[1])} kg týždenne (${fmtSignedPct(band[0])} až ${fmtSignedPct(band[1])} %).`,
    `The target is about ${kg(band[0])} to ${kg(band[1])} kg a week (${fmtSignedPct(band[0])} to ${fmtSignedPct(band[1])}%).`,
  )}`
}

/** Shown while there is no rate yet. */
export const noRateText = (minSpanDays: number): string => tr(
  `Tempo aplikácia ukáže, keď budeš mať váženia aspoň z ${count(Math.round(minSpanDays / 7), 'týždňa', 'týždňov', 'týždňov')}.`,
  `The app will show the pace once your weigh-ins cover at least ${countEn(Math.round(minSpanDays / 7), 'week', 'weeks')}.`,
)

/** "Naberať svaly · 3 500 kcal · 190 g bielkovín" (hub row), without kcal when hidden. */
export const goalSummary = (t: { goal: Goal; kcal: number; proteinG: number }, hideCalories: boolean): string => `${goalLabels()[t.goal]} · ${perDayText(t, hideCalories)}`

/** "Cieľ: Naberať svaly", the label of the goal row of the day (its value is `perDayText`, so neither is cut). */
export const goalRowLabel = (goal: Goal): string => `${tr('Cieľ', 'Goal')}: ${goalLabels()[goal]}`

const reasonLabels = () => tr(
  { initial: 'výpočet', manual: 'ručná úprava', checkin: 'týždenné hodnotenie' },
  { initial: 'calculation', manual: 'manual change', checkin: 'weekly check-in' },
)
export const REASON_LABEL = reasonLabels()

/**
 * "20. 12. 2026 · Naberať svaly · 3 500 kcal · 190 g bielk. · výpočet" (history of targets). `hideNumbers`: a target whose numbers
 * may not be shown (a lose target while weight loss is blocked) keeps only its day, goal and reason.
 */
export function historyLine(t: { validFrom: string; goal: Goal; kcal: number; proteinG: number; reason: keyof typeof REASON_LABEL }, hideCalories: boolean, hideNumbers = false): string {
  const numbers = hideNumbers ? [] : [!hideCalories && `${fmtInt(t.kcal)} kcal`, `${fmtInt(t.proteinG)} ${proteinGShort()}`]
  return [fmtDayMonthYear(t.validFrom), goalLabels()[t.goal], ...numbers, reasonLabels()[t.reason]].filter(Boolean).join(' · ')
}

// ---------- food logging (N2)

/** Protein and other grams with one decimal at most, e.g. "38", "6,7". */
export const fmtG = (g: number): string => fmtNum(Math.round(g * 10) / 10)

/** Header of the day view: "Dnes" or "Sobota 19. 12." ("Today", "Saturday 19 Dec"). */
export function dayTitle(date: string, today: string): string {
  if (date === today) return tr('Dnes', 'Today')
  const day = (parseDay(date).getDay() + 6) % 7
  return `${tr(cap(WEEKDAY_NAME[day]), WEEKDAYS_EN[day])} ${fmtDayMonth(date)}`
}

/**
 * Calories and protein of a meal or an item in a compact row: "520 kcal · 38 g bielk.", "kcal neznáme · 38 g bielk."; with hidden
 * calories "38 g bielkovín".
 */
export const energyProteinText = (v: { kcal: number | null; protein: number }, hideCalories: boolean): string => energyProteinParts(v, hideCalories).join(' · ')

/**
 * The same values apart, for a column that stacks them (a meal of the day): ["520 kcal", "38 g bielk."], ["kcal neznáme", "38 g bielk."];
 * with hidden calories only ["38 g bielkovín"].
 */
export function energyProteinParts(v: { kcal: number | null; protein: number }, hideCalories: boolean): string[] {
  if (hideCalories) return [`${fmtG(v.protein)} ${proteinG()}`]
  return [v.kcal == null ? kcalUnknown() : `${fmtInt(v.kcal)} kcal`, `${fmtG(v.protein)} ${proteinGShort()}`]
}

/**
 * The switch of a day that is not logged whole (the day on Strava, and its sample in the walkthrough). The label is an action, so
 * it reads right in both positions of the switch; the hint says what an incomplete day means.
 */
export const INCOMPLETE_DAY = tr(
  { label: 'Označiť deň ako neúplný', hint: 'Neúplný deň sa nepočíta do priemerov.' },
  { label: 'Mark day as incomplete', hint: 'An incomplete day does not count towards the averages.' },
)

/** The one word for calories that are not known (an item without calories); "neúplný" is only the day the person marks. */
const kcalUnknown = (): string => tr('kcal neznáme', 'kcal unknown')
export const KCAL_UNKNOWN = kcalUnknown()
/** The suffix of a sum where some items have no calories. */
export const kcalMissing = (): string => tr('chýbajú kcal', 'kcal missing')
export const KCAL_MISSING = kcalMissing()

/** The values of a row in the add sheet and in "Čo sa ešte zmestí": "168 kcal · 30 g bielkovín", with hidden calories "30 g bielkovín". */
export const listValueText = (v: { kcal: number | null; protein: number }, hideCalories: boolean): string =>
  [hideCalories ? null : v.kcal == null ? kcalUnknown() : `${fmtInt(v.kcal)} kcal`, `${fmtG(v.protein)} ${proteinG()}`].filter(Boolean).join(' · ')

/** Energy and protein of several snapshots; the energy is null (unknown) when any of them has no energy. */
export function sumSnapshots(s: FoodSnapshot[]): { kcal: number | null; protein: number } {
  let kcal: number | null = 0, protein = 0
  for (const x of s) { kcal = kcal == null || x.kcal == null ? null : kcal + x.kcal; protein += x.protein }
  return { kcal, protein: Math.round(protein * 10) / 10 }
}

/** The amount of an entry as text; the unit is stored with the amount (millilitres), grams otherwise. */
export const entryAmountText = (a: FoodAmount | undefined): string => amountText(a, a?.unit ?? 'g')

/** The amount as its total alone, without the portion: "101 g", "330 ml"; empty text when there is no amount. */
const totalAmountText = (a: FoodAmount | undefined): string => (a?.grams != null ? `${fmtNum(a.grams)} ${a.unit ?? 'g'}` : '')

/** The amount in a one-line list: several portions only as the total ("500 g"), so the line has no ", spolu" inside it. */
const shortAmountText = (a: FoodAmount | undefined): string =>
  a?.portionLabel && a.portionCount != null && a.portionCount !== 1 ? totalAmountText(a) : entryAmountText(a)

/**
 * An item in the "Vrátiť" bar: its name and the amount as grams (millilitres) alone, "Banán, čerstvý (bez šupky) 101 g". The bar
 * has two lines, so the text of the portion stays in the meal sheet; an estimate has no amount.
 */
export const itemBarText = (e: { snapshot: Pick<FoodSnapshot, 'name'>; amount?: FoodAmount }): string =>
  [e.snapshot.name, totalAmountText(e.amount)].filter(Boolean).join(' ')

/** The status after "Vrátiť" names what was taken back: "Vrátené: Banán". */
export const undoneText = (what: string): string => `${tr('Vrátené', 'Restored')}: ${what}`
/** The same status when the caller did not name the thing. */
export const UNDONE = tr('Vrátené.', 'Restored.')

/** "s" before a number, "so" where the spoken number starts with s, z, š or ž (so 4, so 6, so 7, so 14): the same numbers as "zo". */
const withCount = (n: number): 's' | 'so' => (fromCount(n) === 'zo' ? 'so' : 's')

/**
 * The question before a logged meal is deleted names what goes with it: "Zmazať jedlo Raňajky s 3 položkami?", "Zmazať jedlo Obed
 * s 1 položkou?", "Zmazať jedlo Večera so 7 položkami?". The word "jedlo" carries the case, so any name reads right after it.
 */
export const deleteMealQuestion = (name: string, items: number): string => tr(
  `Zmazať jedlo ${name}${items > 0 ? ` ${withCount(items)} ${items} ${plural(items, 'položkou', 'položkami', 'položkami')}` : ''}?`,
  `Delete the meal ${name}${items > 0 ? ` with ${countEn(items, 'item', 'items')}` : ''}?`,
)

/** The items of a meal in one line: "Ovsené vločky 80 g · Jogurt 500 g" (the meal sheet shows the full amount). */
export const itemsLine = (items: { snapshot: FoodSnapshot; amount?: FoodAmount }[]): string =>
  items.map((e) => [e.snapshot.name, shortAmountText(e.amount)].filter(Boolean).join(' ')).join(' · ')

/** The intake of a day without a target to compare with: "Zapísané: 1 240 kcal · 82 g bielkovín" (never "0 kcal" for unknown calories). */
export function dayIntakeText(t: Pick<DayTotals, 'kcal' | 'kcalUnknown' | 'protein'>, hideCalories: boolean): string {
  const kcal = hideCalories ? null : t.kcalUnknown && t.kcal === 0 ? kcalUnknown() : `${fmtInt(t.kcal)} kcal${t.kcalUnknown ? ` · ${kcalMissing()}` : ''}`
  return `${tr('Zapísané', 'Logged')}: ${[kcal, `${fmtInt(t.protein)} ${proteinG()}`].filter(Boolean).join(' · ')}`
}

/** "Tuky 41 g · sacharidy 150 g · vláknina 12 g" (what was eaten, mode "Všetko"). */
export const dayMacroLine = (t: Pick<DayTotals, 'fat' | 'carbs' | 'fiber'>): string => tr(
  `Tuky ${fmtInt(t.fat)} g · sacharidy ${fmtInt(t.carbs)} g · vláknina ${fmtInt(t.fiber)} g`,
  `Fat ${fmtInt(t.fat)} g · carbs ${fmtInt(t.carbs)} g · fibre ${fmtInt(t.fiber)} g`,
)

/** "3 420 z 3 500", "3 120 zo 4 000" (a value against its target). */
const ofTarget = (value: number, target: number): string => `${fmtInt(value)} ${tr(fromCount(Math.round(target)), 'of')} ${fmtInt(target)}`

/**
 * "Priemer za 7 dní: 3 120 z 3 500 kcal · 172 z 190 g bielkovín" (the section "Posledných 7 dní"). The window is the 7 completed
 * days before today: today is still in progress and would pull the average down after the first meal. Without a day to average
 * the sentence says when the average comes and that today does not count.
 */
export function weekAverageText(s: WeekStats, target: Pick<TargetNumbers, 'kcal' | 'proteinG'>, hideCalories: boolean, days = 7): string {
  if (s.avgProtein == null) {
    const when = s.loggedDays === 0 ? tr('od zajtra', 'from tomorrow') : tr('po prvom celom zapísanom dni', 'after the first fully logged day')
    return tr(
      `Priemer za ${count(days, 'deň', 'dni', 'dní')} aplikácia ukáže ${when}, dnešok sa do neho nepočíta.`,
      `The app will show the ${days}-day average ${when}, today does not count towards it.`,
    )
  }
  const energy = hideCalories ? null : s.avgKcal == null ? kcalUnknown() : `${ofTarget(s.avgKcal, target.kcal)} kcal`
  return `${tr(`Priemer za ${count(days, 'deň', 'dni', 'dní')}`, `Average over ${countEn(days, 'day', 'days')}`)}: ${[energy, `${ofTarget(s.avgProtein, target.proteinG)} ${proteinG()}`].filter(Boolean).join(' · ')}`
}

/** "Zapísané 5 zo 7 dní" (its own line under the average). */
export const loggedDaysText = (s: Pick<WeekStats, 'loggedDays'>, days = 7): string => tr(`Zapísané ${s.loggedDays} ${fromCount(days)} ${days} dní`, `Logged ${s.loggedDays} of ${countEn(days, 'day', 'days')}`)

/** The quieter line under the average while fewer days than the goal are logged (the goal of logged days is practice). */
export const weekAverageNote = (s: WeekStats, goalDays: number, days = 7): string | null =>
  s.avgProtein != null && s.loggedDays < goalDays
    ? tr(
      `Cieľ ${plural(goalDays, 'je', 'sú', 'je')} aspoň ${goalDays} ${plural(goalDays, 'zapísaný deň', 'zapísané dni', 'zapísaných dní')} ${fromCount(days)} ${days}, nie všetkých ${days}.`,
      `The goal is at least ${countEn(goalDays, 'logged day', 'logged days')} out of ${days}, not all ${days}.`,
    )
    : null

/** "na 100 g: 130 kcal · 2,7 g bielkovín" (search results); with hidden calories only the protein. */
export const per100Text = (item: Pick<FoodItem, 'unit' | 'per100'>, hideCalories: boolean): string =>
  `${tr('na', 'per')} 100 ${item.unit}: ${hideCalories ? '' : `${fmtInt(item.per100.kcal)} kcal · `}${fmtG(item.per100.protein)} ${proteinG()}`

/** The small line under a search result: the state (raw, cooked...) unless the name says it, and the values per 100 g. */
export const foodDetailText = (item: Pick<FoodItem, 'name' | 'unit' | 'per100' | 'state'>, hideCalories: boolean): string =>
  [stateLabel(item), per100Text(item, hideCalories)].filter(Boolean).join(' · ')

/** Live preview of an amount: "325 kcal · 6,7 g bielkovín", in the mode "Všetko" also fat and carbs (when known). */
export function amountPreview(s: FoodSnapshot, hideCalories: boolean, full: boolean): string {
  const parts = [hideCalories || s.kcal == null ? null : `${fmtInt(s.kcal)} kcal`, `${fmtG(s.protein)} ${proteinG()}`]
  if (full) parts.push(s.fat != null ? `${tr('tuky', 'fat')} ${fmtG(s.fat)} g` : null, s.carbs != null ? `${tr('sacharidy', 'carbs')} ${fmtG(s.carbs)} g` : null)
  return parts.filter(Boolean).join(' · ')
}

/** "V tomto jedle: 2 položky · 845 kcal · 51 g bielk."; an empty meal (the add sheet before its first item) says so instead of zeros. */
export const mealSummaryText = (n: number, sum: { kcal: number | null; protein: number }, hideCalories: boolean): string =>
  n === 0
    ? tr('V tomto jedle zatiaľ nič nie je.', 'Nothing in this meal yet.')
    : `${tr(`V tomto jedle: ${count(n, 'položka', 'položky', 'položiek')}`, `In this meal: ${countEn(n, 'item', 'items')}`)} · ${energyProteinText(sum, hideCalories)}`

/** "Skopírované 2 jedlá", "Skopírovaných 5 jedál". */
export const copiedMealsText = (n: number): string =>
  tr(`${plural(n, 'Skopírované', 'Skopírované', 'Skopírovaných')} ${count(n, 'jedlo', 'jedlá', 'jedál')}`, `Copied ${countEn(n, 'meal', 'meals')}`)

/** "použité 7 ráz", "použité 1 raz"; a saved meal never logged: "zatiaľ nepoužité". */
export const usedText = (n: number): string => n > 0
  ? tr(`použité ${count(n, 'raz', 'razy', 'ráz')}`, n === 1 ? 'used once' : `used ${n} times`)
  : tr('zatiaľ nepoužité', 'not used yet')

/** The line of a saved meal in the settings: "720 kcal · 44 g bielk. · použité 7 ráz" (energy of one serving). */
export const savedMealLine = (s: { items: { snapshot: FoodSnapshot }[]; useCount: number }, hideCalories: boolean): string =>
  `${energyProteinText(sumSnapshots(s.items.map((i) => i.snapshot)), hideCalories)} · ${usedText(s.useCount)}`

/** Short values of an own food: "na 100 g: 130 kcal · 2,7 g bielk."; with hidden calories "na 100 g: 2,7 g bielkovín". */
export const per100Short = (item: Pick<FoodItem, 'unit' | 'per100'>, hideCalories: boolean): string =>
  `${tr('na', 'per')} 100 ${item.unit}: ${energyProteinText({ kcal: item.per100.kcal, protein: item.per100.protein }, hideCalories)}`

/** Longest prefilled name of a saved meal. */
export const SAVED_NAME_MAX = 40

/** Cuts a text to `max` characters at the end of a word when there is one (no half words, no trailing comma). */
export function shorten(s: string, max: number): string {
  const t = s.trim()
  if (t.length <= max) return t
  const cut = t.slice(0, max)
  const space = cut.lastIndexOf(' ')
  const word = t[max] === ' ' || space <= 0 ? cut : cut.slice(0, space)
  return word.replace(/[\s,]+$/, '')
}

/** The message of a failed write on the nutrition screens: the shared mapping (src/ui/errors.ts) with the general sentence about a write. */
export const errorText = (e: unknown): string => sharedErrorText(e, tr('Zápis sa nepodaril. Skús to znova.', 'It could not be saved. Try again.'))

/** Prefilled name for "Uložiť ako moje jedlo": the meal's own name, else the names of its first two items ("Ovsené vločky, Tvaroh"). */
export const savedNameFor = (label: string | undefined, names: string[]): string =>
  shorten(label?.trim() || names.slice(0, 2).join(', '), SAVED_NAME_MAX)

// ---------- training and feedback (N3). Practice is never worded as a proven fact.

/**
 * The advice of the card after a workout (design doc 13, section 6.6); "si mal" or "si mala" by the profile, and a wording that
 * fixes no gender while the profile does not say.
 */
export function postWorkoutText(a: { kind: 'no_rush' } | { kind: 'eat'; proteinG: number }, tm: TrainingMealRules, sex: Sex | null): string {
  if (a.kind === 'no_rush') return tr(
    sex ? `S jedlom sa neponáhľaj, bielkoviny si ${sex === 'female' ? 'mala' : 'mal'} pred tréningom.` : 'S jedlom sa neponáhľaj, bielkoviny máš z jedla pred tréningom.',
    'There is no rush to eat, you had protein before the workout.',
  )
  const [lo, hi] = tm.postAdviceHours
  return tr(
    `Ideálne sa najedz do ${lo} až ${hi} hodín, napríklad jedlo s približne ${fmtInt(a.proteinG)} g bielkovín.`,
    `Ideally eat within ${lo} to ${hi} hours, for example a meal with about ${fmtInt(a.proteinG)} g protein.`,
  )
}
export const POST_WORKOUT_NOTE = tr('Je to bežná porcia, nie dávka navyše.', 'It is a usual serving, not an extra dose.')
export const POST_WORKOUT_LOGGED = tr('Jedlo po tréningu zapísané.', 'Meal after workout logged.')
/** The single hint before a workout (design doc 13, section 6.6, point 3). */
export const PRE_WORKOUT_TEXT = tr('Jedlo so sacharidmi 1 až 3 hodiny vopred môže pomôcť výkonu.', 'A meal with carbs 1 to 3 hours before can help performance.')

/** The gentle hint under today's bars (design doc 13, section 6.7). */
export const proteinSpreadText = (meals: number, perMealG: number): string => tr(
  `Bielkoviny ľahšie doplníš, keď ich rozložíš aspoň do ${meals} jedál, v každom aspoň ${fmtInt(perMealG)} g.`,
  `Protein is easier to reach when you spread it over at least ${countEn(meals, 'meal', 'meals')}, with at least ${fmtInt(perMealG)} g in each.`,
)

/** What the sheet "Čo sa ešte zmestí" shows: the list, or why it is empty. */
export type FitsState = 'list' | 'met' | 'protein_met' | 'energy_met' | 'energy_unknown' | 'none_fit' | 'no_history'

/** `fits`: the items that fit; `candidates`: the items the person logs often (before the fit). */
export function fitsState(rem: Remaining, fits: number, candidates: number): FitsState {
  if (fits > 0) return 'list'
  if (rem.kcal == null) return 'energy_unknown'
  const energyMet = rem.kcal <= 0
  if (rem.protein <= 0) return energyMet ? 'met' : 'protein_met'
  if (energyMet) return 'energy_met'
  return candidates > 0 ? 'none_fit' : 'no_history'
}

export const FITS_TEXT: Record<Exclude<FitsState, 'list'>, string> = tr({
  met: 'Dnešný cieľ máš splnený.',
  protein_met: 'Bielkoviny máš na dnes splnené. Zvyšok kalórií doplň, čím chceš.',
  energy_met: 'Kalórie na dnes máš splnené.',
  energy_unknown: 'Niektorá položka dnes nemá kalórie, preto aplikácia nevie, čo sa ešte zmestí.',
  none_fit: 'Z jedál, ktoré zapisuješ často, sa dnes už nič nezmestí.',
  no_history: 'Aplikácia zatiaľ nemá z čoho vyberať. Návrhy sa objavia, keď budeš mať zapísaných pár jedál.',
}, {
  met: "You have met today's target.",
  protein_met: "You have met today's protein. Fill the rest of the calories with whatever you like.",
  energy_met: "You have met today's calories.",
  energy_unknown: 'At least one item today has no calories, so the app cannot tell what still fits.',
  none_fit: 'None of the meals you log often fits in today any more.',
  no_history: 'The app has nothing to choose from yet. Suggestions will appear once you have a few meals logged.',
})

// ---------- first steps (design doc 13, section 6.10)

const stepLabels = (): Record<Exclude<FirstStep['id'], 'weigh_3_days'>, string> => tr({
  target: 'Nastaviť cieľ', weigh_today: 'Zapísať dnešnú hmotnosť', first_meal: 'Zapísať prvé jedlo', first_saved_meal: 'Uložiť si jedlo, ktoré ješ často',
  first_checkin: 'Pozrieť si prvé týždenné hodnotenie',
}, {
  target: 'Set a target', weigh_today: "Log today's weight", first_meal: 'Log the first meal', first_saved_meal: 'Save a meal you eat often',
  first_checkin: 'See the first weekly check-in',
})

/** The label of a step: "Odvážiť sa 3 dni v týždni (1 zo 3)" carries its count. */
export function firstStepLabel(s: FirstStep): string {
  if (s.id !== 'weigh_3_days') return stepLabels()[s.id]
  const need = s.need ?? 0
  const have = Math.min(s.have ?? 0, need)
  return tr(`Odvážiť sa ${need} dni v týždni (${have} ${fromCount(need)} ${need})`, `Weigh in on ${countEn(need, 'day', 'days')} a week (${have} of ${need})`)
}

/** The line that opens the whole list of the first steps: "Ďalšie kroky (2 zo 6)" (done of all). */
export const moreStepsText = (done: number, total: number): string => tr(`Ďalšie kroky (${done} ${fromCount(total)} ${total})`, `More steps (${done} of ${total})`)
