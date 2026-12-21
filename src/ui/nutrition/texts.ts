// Texts of the nutrition screens (design doc 13, sections 6.2 to 6.4 and 6.10). Pure, so the wording and the number formats are tested.
// No abbreviations (BMR, TDEE, PAL, EWMA) and no kcal number when the calories are hidden.
import { cap, count, fmtDec, fmtInt, fmtNum, fmtSigned, fromCount, parseDay, plural } from '../../core/text'
import { WEEKDAY_NAME } from '../../core/week'
import { amountText, STATE_LABEL, type FoodItem } from '../../core/nutrition/foods'
import type { DayTotals, Remaining, WeekStats } from '../../core/nutrition/intake'
import type { FirstStep } from '../../core/nutrition/intro'
import type { FoodAmount, FoodSnapshot, Goal, NutritionRules, Sex, TargetBasis, TargetNumbers, TrainingMealRules } from '../../core/nutrition/types'

export const GOAL_LABEL: Record<Goal, string> = { gain: 'Naberať svaly', maintain: 'Udržať hmotnosť a spevniť', lose: 'Schudnúť tuk' }

/** "20. 12." for a local day "YYYY-MM-DD". */
export const fmtDayMonth = (d: string): string => { const x = parseDay(d); return `${x.getDate()}. ${x.getMonth() + 1}.` }
/** "20. 12. 2026" for a local day. */
export const fmtDayMonthYear = (d: string): string => `${fmtDayMonth(d)} ${parseDay(d).getFullYear()}`

/** A single weigh-in with one decimal at most, e.g. "95 kg", "95,2 kg". */
export const fmtWeight = (kg: number): string => `${fmtNum(Math.round(kg * 10) / 10)} kg`
/** An average weight always with one decimal (94,97 is "95,0 kg", never "95 kg", which would look like a weigh-in). */
export const fmtAvgWeight = (kg: number): string => `${fmtDec(kg, 1)} kg`

/** Percent with up to two decimals and a sign, trailing zeros dropped, e.g. "+0,25", "+0,5", "-0,75", "0". */
export const fmtSignedPct = (n: number): string => fmtSigned(n, 2).replace(/,?0+$/, '') || '0'

/** "Počítam s týmito údajmi: muž, 26 rokov, 198 cm, 95 kg, sedavá práca, bežný pohyb a 2 až 4 tréningy." (hideWeight: no kg value) */
export function profileSentence(p: { sex: 'male' | 'female'; ageYears: number; heightCm: number; weightKg: number; activityLabel: string; hideWeight?: boolean; weightIsAverage?: boolean }): string {
  const activity = p.activityLabel.charAt(0).toLocaleLowerCase('sk') + p.activityLabel.slice(1)
  return `Počítam s týmito údajmi: ${p.sex === 'male' ? 'muž' : 'žena'}, ${count(p.ageYears, 'rok', 'roky', 'rokov')}, ${fmtNum(p.heightCm)} cm, ${p.hideWeight ? 'aktuálna hmotnosť' : p.weightIsAverage ? fmtAvgWeight(p.weightKg) : fmtWeight(p.weightKg)}, ${activity}.`
}

/** "3 500 kcal · 190 g bielkovín", or only the protein when the calories are hidden. */
export const perDayText = (n: Pick<TargetNumbers, 'kcal' | 'proteinG'>, hideCalories: boolean): string =>
  hideCalories ? `${fmtInt(n.proteinG)} g bielkovín` : `${fmtInt(n.kcal)} kcal · ${fmtInt(n.proteinG)} g bielkovín`

/** "Tuky asi 97 g · sacharidy asi 467 g · vláknina aspoň 25 g". */
export const macroLine = (n: TargetNumbers): string => `Tuky asi ${fmtInt(n.fatG)} g · sacharidy asi ${fmtInt(n.carbsG)} g · vláknina aspoň ${fmtInt(n.fiberG)} g`

/** The sentence under the two numbers of the result. */
export const eatSentence = (n: Pick<TargetNumbers, 'kcal' | 'proteinG'>, hideCalories: boolean): string =>
  `Jedz približne ${hideCalories ? `${fmtInt(n.proteinG)} g bielkovín` : `${fmtInt(n.kcal)} kcal a ${fmtInt(n.proteinG)} g bielkovín`} denne. Netreba to trafiť presne, dôležitý je priemer za týždeň.`

/** Lines of "Ako sa to počíta" (never shown with hidden calories; hideWeight: no kg value of the body). */
export function breakdownLines(i: { numbers: TargetNumbers; basis: TargetBasis; proteinGPerKg: number; rules: NutritionRules; hideWeight?: boolean }): string[] {
  const { numbers, basis, rules } = i
  return [
    `Pokojový výdaj (telo v pokoji): ${fmtInt(basis.bmr)} kcal`,
    `Denný výdaj s tvojou aktivitou (× ${fmtDec(rules.pal[basis.activityLevel], 2)}): ${fmtInt(basis.tdee)} kcal`,
    `Úprava podľa cieľa (× ${fmtDec(basis.factor, 2)}): ${fmtInt(numbers.kcal)} kcal po zaokrúhlení`,
    i.hideWeight
      ? `Bielkoviny: ${fmtDec(i.proteinGPerKg, 1)} g na kg telesnej hmotnosti = ${fmtInt(numbers.proteinG)} g`
      : `Bielkoviny: ${fmtDec(i.proteinGPerKg, 1)} g na kg × ${fmtWeight(basis.weightKg)} = ${fmtInt(numbers.proteinG)} g`,
    `Tuky: ${fmtNum(rules.fatPctEnergy)} % kalórií, sacharidy: zvyšok`,
  ]
}

/** What the goal means, with the planned pace in the person's kilograms (step 2 of the setup); without kilograms with hidden weight. */
export function goalSentence(goal: Goal, paceKg: number, hideWeight: boolean): string {
  const kg = hideWeight ? '' : `, asi ${fmtDec(Math.abs(paceKg), 1)} kg týždenne`
  if (goal === 'gain') return `Ješ o niečo viac, než spáliš. Hmotnosť ide pomaly hore${kg}.`
  if (goal === 'lose') return `Ješ o niečo menej, než spáliš. Hmotnosť ide pomaly dole${kg}. Vyššie bielkoviny pomáhajú udržať svaly.`
  return 'Ješ približne toľko, koľko spáliš. Hmotnosť ostáva, zlepšuješ sa tréningom.'
}

/** Why the weight loss goal is not available in the setup; the eating disorder answer is referred to, not named. */
export const loseBlockedText = (by: 'bmi' | 'ed', minBmi: number): string =>
  by === 'bmi' ? `Nedostupné: hmotnosť je na tvoju výšku nízka (BMI pod ${fmtNum(minBmi)}). Poraď sa s lekárom.` : 'Nedostupné podľa tvojej odpovede v prvom kroku.'

/** The card of a stored lose target that is no longer allowed (Strava and its settings); the BMI reason with the advice of 6.3. */
export const blockedTargetText = (by: 'bmi' | 'ed' | null, minBmi: number): string =>
  `Cieľ chudnutie už nie je dostupný.${by === 'bmi' ? ` Hmotnosť je na tvoju výšku už nízka (BMI pod ${fmtNum(minBmi)}). Poraď sa s lekárom.` : ''} Vyber udržiavanie alebo naberanie.`

/** A stored target under the safety floor at the current profile and weight (design doc 6.3); no kcal words with hidden calories. */
export const targetBelowFloorText = (hideCalories: boolean): string =>
  hideCalories ? 'Cieľ treba prepočítať podľa aktuálneho profilu.' : 'Cieľ je pod bezpečnou hranicou pre tvoj súčasný výdaj. Prepočítaj ho.'

/** The warning of a large deficit (setup and manual edit): the fact and its sourced reason, no advice how long to keep it. */
export const deficitWarningText = (warnPct: number): string => `Cieľ je viac než ${fmtNum(warnPct)} % pod tvojím denným výdajom. Pri veľkom deficite sa svaly udržia ťažšie.`

/** The range of the manual edit; with hidden calories the range of protein per kg (never a kcal number). */
export const manualRangeText = (kcal: { min: number; max: number }, protein: readonly [number, number], hideCalories: boolean): string =>
  hideCalories
    ? `Bielkoviny môžeš meniť od ${fmtDec(protein[0], 1)} do ${fmtDec(protein[1], 1)} g na kg telesnej hmotnosti.`
    : `Kalórie môžeš meniť od ${fmtInt(kcal.min)} do ${fmtInt(kcal.max)} kcal.`

/** The note of the hidden weight; after the eating disorder answer only the fact, without the invitation to show it again. */
export const hiddenWeightText = (edHistory: boolean): string => (edHistory ? 'Hmotnosť je skrytá.' : 'Hmotnosť je skrytá. Zobraziť ju môžeš vo Viac > Strava a cieľ.')

/** The target would fall under the safety floor; without the number when the calories are hidden. */
export function belowFloorText(goal: Goal, minKcal: number, hideCalories: boolean): string {
  const under = hideCalories ? 'príliš nízko' : `pod ${fmtInt(minKcal)} kcal`
  return goal === 'lose'
    ? `Pre chudnutie by cieľ vyšiel ${under}. Taký cieľ aplikácia nenavrhuje. Zvoľ udržiavanie alebo sa poraď s odborníkom na výživu.`
    : `Pre tento cieľ by výpočet vyšiel ${under}. Taký cieľ aplikácia nenavrhuje. Poraď sa s odborníkom na výživu.`
}

/**
 * "Tempo za posledné 3 týždne: +0,2 kg týždenne (+0,21 %). Cieľ je asi +0,2 až +0,5 kg týždenne (+0,25 až +0,5 %)." (without a
 * goal only the rate): kg with one decimal first, the percent second; the band in kg is the band times `weightKg`.
 */
export function rateLine(r: { kgPerWeek: number; pctPerWeek: number; spanDays: number }, band: [number, number] | null, weightKg: number): string {
  const weeks = Math.round(r.spanDays / 7)
  const last = weeks >= 2 && weeks <= 4 ? 'posledné' : weeks === 1 ? 'posledný' : 'posledných'
  const rate = `Tempo za ${last} ${count(weeks, 'týždeň', 'týždne', 'týždňov')}: ${fmtSigned(r.kgPerWeek, 1)} kg týždenne (${fmtSigned(r.pctPerWeek, 2)} %).`
  if (!band) return rate
  const kg = (pct: number) => fmtSigned((pct / 100) * weightKg, 1)
  return `${rate} Cieľ je asi ${kg(band[0])} až ${kg(band[1])} kg týždenne (${fmtSignedPct(band[0])} až ${fmtSignedPct(band[1])} %).`
}

/** Shown while there is no rate yet. */
export const noRateText = (minSpanDays: number): string => `Tempo ukážem, keď budeš mať váženia aspoň z ${count(Math.round(minSpanDays / 7), 'týždňa', 'týždňov', 'týždňov')}.`

/** "Naberať svaly · 3 500 kcal · 190 g bielkovín" (hub row), without kcal when hidden. */
export const goalSummary = (t: { goal: Goal; kcal: number; proteinG: number }, hideCalories: boolean): string => `${GOAL_LABEL[t.goal]} · ${perDayText(t, hideCalories)}`

/** "Cieľ: Naberať svaly", the label of the goal row of the day (its value is `perDayText`, so neither is cut). */
export const goalRowLabel = (goal: Goal): string => `Cieľ: ${GOAL_LABEL[goal]}`

export const REASON_LABEL = { initial: 'výpočet', manual: 'ručná úprava', checkin: 'týždenné hodnotenie' } as const

/**
 * "20. 12. 2026 · Naberať svaly · 3 500 kcal · 190 g · výpočet" (history of targets). `hideNumbers`: a target whose numbers may not
 * be shown (a lose target while weight loss is blocked) keeps only its day, goal and reason.
 */
export function historyLine(t: { validFrom: string; goal: Goal; kcal: number; proteinG: number; reason: keyof typeof REASON_LABEL }, hideCalories: boolean, hideNumbers = false): string {
  const numbers = hideNumbers ? [] : [!hideCalories && `${fmtInt(t.kcal)} kcal`, `${fmtInt(t.proteinG)} g`]
  return [fmtDayMonthYear(t.validFrom), GOAL_LABEL[t.goal], ...numbers, REASON_LABEL[t.reason]].filter(Boolean).join(' · ')
}

// ---------- food logging (N2)

/** Protein and other grams with one decimal at most, e.g. "38", "6,7". */
export const fmtG = (g: number): string => fmtNum(Math.round(g * 10) / 10)

/** Header of the day view: "Dnes" or "Sobota 19. 12.". */
export const dayTitle = (date: string, today: string): string =>
  date === today ? 'Dnes' : `${cap(WEEKDAY_NAME[(parseDay(date).getDay() + 6) % 7])} ${fmtDayMonth(date)}`

/** Calories and protein of a meal or an item: "520 kcal · 38 g", "kcal neznáme · 38 g"; with hidden calories "38 g bielkovín". */
export function energyProteinText(v: { kcal: number | null; protein: number }, hideCalories: boolean): string {
  if (hideCalories) return `${fmtG(v.protein)} g bielkovín`
  return `${v.kcal == null ? KCAL_UNKNOWN : `${fmtInt(v.kcal)} kcal`} · ${fmtG(v.protein)} g`
}

/** The one word for calories that are not known (an item without calories); "neúplný" is only the day the person marks. */
export const KCAL_UNKNOWN = 'kcal neznáme'
/** The suffix of a sum where some items have no calories. */
export const KCAL_MISSING = 'chýbajú kcal'

/** The values of a row in the add sheet and in "Čo sa ešte zmestí": "168 kcal · bielkoviny 30 g", with hidden calories "bielkoviny 30 g". */
export const listValueText = (v: { kcal: number | null; protein: number }, hideCalories: boolean): string =>
  [hideCalories ? null : v.kcal == null ? KCAL_UNKNOWN : `${fmtInt(v.kcal)} kcal`, `bielkoviny ${fmtG(v.protein)} g`].filter(Boolean).join(' · ')

/** The calorie bar of the day: "1 240 / 3 500", "· chýbajú kcal" when some items have none, never "0 kcal" for an unknown day. */
export function kcalBar(t: Pick<DayTotals, 'kcal' | 'kcalUnknown'>, targetKcal: number): { value: string; sr: string } {
  if (t.kcalUnknown && t.kcal === 0) return { value: `${KCAL_UNKNOWN} · cieľ ${fmtInt(targetKcal)}`, sr: `Kalórie: neznáme, cieľ ${fmtInt(targetKcal)} kcal` }
  return {
    value: `${fmtInt(t.kcal)} / ${fmtInt(targetKcal)}${t.kcalUnknown ? ` · ${KCAL_MISSING}` : ''}`,
    sr: `Kalórie: ${fmtInt(t.kcal)} ${fromCount(targetKcal)} ${fmtInt(targetKcal)} kcal${t.kcalUnknown ? ', niektorá položka nemá kalórie' : ''}`,
  }
}

/** Energy and protein of several snapshots; the energy is null (unknown) when any of them has no energy. */
export function sumSnapshots(s: FoodSnapshot[]): { kcal: number | null; protein: number } {
  let kcal: number | null = 0, protein = 0
  for (const x of s) { kcal = kcal == null || x.kcal == null ? null : kcal + x.kcal; protein += x.protein }
  return { kcal, protein: Math.round(protein * 10) / 10 }
}

/** The amount of an entry as text; the unit is stored with the amount (millilitres), grams otherwise. */
export const entryAmountText = (a: FoodAmount | undefined): string => amountText(a, a?.unit ?? 'g')

/** The amount in a one-line list: several portions only as the total ("500 g"), so the line has no ", spolu" inside it. */
const shortAmountText = (a: FoodAmount | undefined): string =>
  a?.grams != null && a.portionLabel && a.portionCount != null && a.portionCount !== 1 ? `${fmtNum(a.grams)} ${a.unit ?? 'g'}` : entryAmountText(a)

/** The items of a meal in one line: "Ovsené vločky 80 g · Jogurt 500 g" (the meal sheet shows the full amount). */
export const itemsLine = (items: { snapshot: FoodSnapshot; amount?: FoodAmount }[]): string =>
  items.map((e) => [e.snapshot.name, shortAmountText(e.amount)].filter(Boolean).join(' ')).join(' · ')

/** The intake of a day without a target to compare with: "Zapísané: 1 240 kcal · 82 g bielkovín" (never "0 kcal" for unknown calories). */
export function dayIntakeText(t: Pick<DayTotals, 'kcal' | 'kcalUnknown' | 'protein'>, hideCalories: boolean): string {
  const kcal = hideCalories ? null : t.kcalUnknown && t.kcal === 0 ? KCAL_UNKNOWN : `${fmtInt(t.kcal)} kcal${t.kcalUnknown ? ` · ${KCAL_MISSING}` : ''}`
  return `Zapísané: ${[kcal, `${fmtInt(t.protein)} g bielkovín`].filter(Boolean).join(' · ')}`
}

/** "Tuky 41 g · sacharidy 150 g · vláknina 12 g" (what was eaten, mode "Všetko"). */
export const dayMacroLine = (t: Pick<DayTotals, 'fat' | 'carbs' | 'fiber'>): string => `Tuky ${fmtInt(t.fat)} g · sacharidy ${fmtInt(t.carbs)} g · vláknina ${fmtInt(t.fiber)} g`

/** "3 420 z 3 500", "3 120 zo 4 000" (a value against its target). */
const ofTarget = (value: number, target: number): string => `${fmtInt(value)} ${fromCount(Math.round(target))} ${fmtInt(target)}`

/**
 * "Priemer za 7 dní: 3 120 z 3 500 kcal · 172 z 190 g bielkovín" (the card "Tento týždeň"). The window is the 7 completed days
 * before today: today is still in progress and would pull the average down after the first meal. Without a day to average the
 * sentence says when the average comes and that today does not count.
 */
export function weekAverageText(s: WeekStats, target: Pick<TargetNumbers, 'kcal' | 'proteinG'>, hideCalories: boolean, days = 7): string {
  if (s.avgProtein == null) {
    const when = s.loggedDays === 0 ? 'od zajtra' : 'po prvom celom zapísanom dni'
    return `Priemer za ${count(days, 'deň', 'dni', 'dní')} ukážem ${when}, dnešok sa do neho nepočíta.`
  }
  const energy = hideCalories ? null : s.avgKcal == null ? KCAL_UNKNOWN : `${ofTarget(s.avgKcal, target.kcal)} kcal`
  return `Priemer za ${count(days, 'deň', 'dni', 'dní')}: ${[energy, `${ofTarget(s.avgProtein, target.proteinG)} g bielkovín`].filter(Boolean).join(' · ')}`
}

/** "Zapísané 5 zo 7 dní" (its own line under the average). */
export const loggedDaysText = (s: Pick<WeekStats, 'loggedDays'>, days = 7): string => `Zapísané ${s.loggedDays} ${fromCount(days)} ${days} dní`

/** The quieter line under the average while fewer days than the goal are logged (the goal of logged days is practice). */
export const weekAverageNote = (s: WeekStats, goalDays: number, days = 7): string | null =>
  s.avgProtein != null && s.loggedDays < goalDays
    ? `Cieľ ${plural(goalDays, 'je', 'sú', 'je')} aspoň ${goalDays} ${plural(goalDays, 'zapísaný deň', 'zapísané dni', 'zapísaných dní')} ${fromCount(days)} ${days}, nie všetkých ${days}.`
    : null

/** "na 100 g: 130 kcal · 2,7 g bielkovín" (search results); with hidden calories only the protein. */
export const per100Text = (item: Pick<FoodItem, 'unit' | 'per100'>, hideCalories: boolean): string =>
  `na 100 ${item.unit}: ${hideCalories ? '' : `${fmtInt(item.per100.kcal)} kcal · `}${fmtG(item.per100.protein)} g bielkovín`

/** The small line under a search result: the state (raw, cooked...) and the values per 100 g. */
export const foodDetailText = (item: Pick<FoodItem, 'unit' | 'per100' | 'state'>, hideCalories: boolean): string =>
  [item.state ? STATE_LABEL[item.state] : null, per100Text(item, hideCalories)].filter(Boolean).join(' · ')

/** Live preview of an amount: "325 kcal · 6,7 g bielkovín", in the mode "Všetko" also fat and carbs (when known). */
export function amountPreview(s: FoodSnapshot, hideCalories: boolean, full: boolean): string {
  const parts = [hideCalories || s.kcal == null ? null : `${fmtInt(s.kcal)} kcal`, `${fmtG(s.protein)} g bielkovín`]
  if (full) parts.push(s.fat != null ? `tuky ${fmtG(s.fat)} g` : null, s.carbs != null ? `sacharidy ${fmtG(s.carbs)} g` : null)
  return parts.filter(Boolean).join(' · ')
}

/** "V tomto jedle: 2 položky · 845 kcal · 51 g". */
export const mealSummaryText = (n: number, sum: { kcal: number | null; protein: number }, hideCalories: boolean): string =>
  `V tomto jedle: ${count(n, 'položka', 'položky', 'položiek')} · ${energyProteinText(sum, hideCalories)}`

/** "Skopírované 2 jedlá", "Skopírovaných 5 jedál". */
export const copiedMealsText = (n: number): string => `${plural(n, 'Skopírované', 'Skopírované', 'Skopírovaných')} ${count(n, 'jedlo', 'jedlá', 'jedál')}`

/** "použité 7 ráz", "použité 1 raz"; a saved meal never logged: "zatiaľ nepoužité". */
export const usedText = (n: number): string => (n > 0 ? `použité ${count(n, 'raz', 'razy', 'ráz')}` : 'zatiaľ nepoužité')

/** The line of a saved meal in the settings: "720 kcal · 44 g · použité 7 ráz" (energy of one serving). */
export const savedMealLine = (s: { items: { snapshot: FoodSnapshot }[]; useCount: number }, hideCalories: boolean): string =>
  `${energyProteinText(sumSnapshots(s.items.map((i) => i.snapshot)), hideCalories)} · ${usedText(s.useCount)}`

/** Short values of an own food: "na 100 g: 130 kcal · 2,7 g"; with hidden calories "na 100 g: 2,7 g bielkovín". */
export const per100Short = (item: Pick<FoodItem, 'unit' | 'per100'>, hideCalories: boolean): string =>
  `na 100 ${item.unit}: ${energyProteinText({ kcal: item.per100.kcal, protein: item.per100.protein }, hideCalories)}`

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

/**
 * The message of a failed write, in plain Slovak and in one place: a meal or an entry deleted meanwhile (code 'not_found'),
 * a name already taken (code 'duplicate_name', the repository's own Slovak message), anything else a general sentence.
 */
export function errorText(e: unknown): string {
  const code = (e as { code?: unknown } | null)?.code
  if (code === 'not_found') return 'Toto jedlo už neexistuje. Obnov obrazovku.'
  if (code === 'duplicate_name' && e instanceof Error) return e.message
  return 'Zápis sa nepodaril. Skús to znova.'
}

/** Prefilled name for "Uložiť ako moje jedlo": the meal's own name, else the names of its first two items ("Ovsené vločky, Tvaroh"). */
export const savedNameFor = (label: string | undefined, names: string[]): string =>
  shorten(label?.trim() || names.slice(0, 2).join(', '), SAVED_NAME_MAX)

// ---------- training and feedback (N3). Practice is never worded as a proven fact.

/** The advice of the card after a workout (design doc 13, section 6.6); "si mal" or "si mala" by the profile. */
export function postWorkoutText(a: { kind: 'no_rush' } | { kind: 'eat'; proteinG: number }, tm: TrainingMealRules, sex: Sex | null): string {
  if (a.kind === 'no_rush') return `S jedlom sa neponáhľaj, bielkoviny si ${sex === 'female' ? 'mala' : 'mal'} pred tréningom.`
  const [lo, hi] = tm.postAdviceHours
  return `Ideálne sa najedz do ${lo} až ${hi} hodín, napríklad jedlo s približne ${fmtInt(a.proteinG)} g bielkovín.`
}
export const POST_WORKOUT_NOTE = 'Je to bežná porcia, nie dávka navyše.'
export const POST_WORKOUT_LOGGED = '✓ Jedlo po tréningu zapísané.'
/** The single hint before a workout (design doc 13, section 6.6, point 3). */
export const PRE_WORKOUT_TEXT = 'Jedlo so sacharidmi 1 až 3 hodiny vopred môže pomôcť výkonu.'

/** The gentle hint under today's bars (design doc 13, section 6.7). */
export const proteinSpreadText = (meals: number, perMealG: number): string =>
  `Bielkoviny ľahšie doplníš, keď ich rozložíš aspoň do ${meals} jedál, v každom aspoň ${fmtInt(perMealG)} g.`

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

export const FITS_TEXT: Record<Exclude<FitsState, 'list'>, string> = {
  met: 'Dnešný cieľ máš splnený.',
  protein_met: 'Bielkoviny máš na dnes splnené. Zvyšok kalórií doplň, čím chceš.',
  energy_met: 'Kalórie na dnes máš splnené.',
  energy_unknown: 'Niektorá položka dnes nemá kalórie, preto neviem, čo sa ešte zmestí.',
  none_fit: 'Z jedál, ktoré zapisuješ často, sa dnes už nič nezmestí.',
  no_history: 'Zatiaľ nemám z čoho vyberať. Návrhy sa objavia, keď budeš mať zapísaných pár jedál.',
}

// ---------- first steps (design doc 13, section 6.10)

const STEP_LABEL: Record<Exclude<FirstStep['id'], 'weigh_3_days'>, string> = {
  target: 'Nastaviť cieľ', weigh_today: 'Zapísať dnešnú hmotnosť', first_meal: 'Zapísať prvé jedlo', first_saved_meal: 'Uložiť si jedlo, ktoré ješ často',
  first_checkin: 'Pozrieť si prvé týždenné hodnotenie',
}

/** The label of a step: "Odvážiť sa 3 dni v týždni (1 zo 3)" carries its count. */
export function firstStepLabel(s: FirstStep): string {
  if (s.id !== 'weigh_3_days') return STEP_LABEL[s.id]
  const need = s.need ?? 0
  return `Odvážiť sa ${need} dni v týždni (${Math.min(s.have ?? 0, need)} ${fromCount(need)} ${need})`
}

/** The line that opens the whole list of the first steps: "Ďalšie kroky (2 zo 6)" (done of all). */
export const moreStepsText = (done: number, total: number): string => `Ďalšie kroky (${done} ${fromCount(total)} ${total})`
