// First use of the nutrition module: the intro cards a person has not seen yet, the "first steps" checklist, the one-time hints
// and the one-time offer of a lighter mode (design doc 13, sections 6.9 and 6.10).
import { addDays } from '../text'
import type { TrendRules } from './types'

/**
 * The walkthrough: five cards, one idea each (two numbers a day, three ways to log, weighing, the weekly check-in, food and
 * training). A person who saw the earlier cards gets only the cards that are new to them.
 */
export const INTRO_CARDS = ['goal', 'log', 'weight', 'checkin', 'training'] as const
export type IntroCardId = (typeof INTRO_CARDS)[number]

/**
 * Cards of the earlier walkthrough of 8 cards that were merged into a current one: having seen them counts as having seen it
 * ("the target is an estimate" is part of "two numbers a day", "a rough estimate is enough" and "my meals" of "three ways to log").
 */
const MERGED_CARDS: Record<string, IntroCardId> = { estimate: 'goal', rough: 'log', mymeals: 'log' }

/** Cards about logged food: not shown in the mode 'weight_only' (nothing is logged there, so no meal gets a label either). */
export const LOGGING_CARDS: readonly IntroCardId[] = ['log', 'training']

/** The cards of the intro for a mode; `logging` is false in the mode 'weight_only'. */
export const introCards = (logging: boolean): IntroCardId[] => INTRO_CARDS.filter((c) => logging || !LOGGING_CARDS.includes(c))

/** Cards not seen yet, in the order of the intro (ids of merged cards count for their current card, unknown ids are ignored). */
export function unseenIntro(seen: string[], logging = true): IntroCardId[] {
  const known = new Set<string>(seen.map((id) => MERGED_CARDS[id] ?? id))
  return introCards(logging).filter((c) => !known.has(c))
}

export interface FirstStep { id: 'target' | 'weigh_today' | 'weigh_3_days' | 'first_meal' | 'first_saved_meal' | 'first_checkin'; done: boolean; have?: number; need?: number }

/**
 * `checkins`: the stored weekly check-ins; the check-in step is last and in every mode (the check-in also works without logging).
 * After the eating disorder answer (`edHistory`) no step asks for several weigh-ins, and none asks for a weigh-in at all while the
 * weight is hidden (design doc 6.3: a neutral tone, no push to weigh).
 */
export function firstSteps(i: { hasTarget: boolean; weighInDates: string[]; today: string; t: TrendRules; entries: number; savedMeals: number; checkins: number; logging: boolean; edHistory: boolean; hideWeight: boolean }): FirstStep[] {
  const from = addDays(i.today, -(i.t.averageDays - 1))
  const have = new Set(i.weighInDates.filter((d) => d >= from && d <= i.today)).size
  const need = i.t.minWeighInsLowPrecision
  const steps: FirstStep[] = [{ id: 'target', done: i.hasTarget }]
  if (!(i.edHistory && i.hideWeight)) steps.push({ id: 'weigh_today', done: i.weighInDates.includes(i.today) })
  if (!i.edHistory) steps.push({ id: 'weigh_3_days', done: have >= need, have, need })
  if (i.logging) steps.push({ id: 'first_meal', done: i.entries > 0 }, { id: 'first_saved_meal', done: i.savedMeals > 0 })
  steps.push({ id: 'first_checkin', done: i.checkins > 0 })
  return steps
}

/** Ids of the one-time hints (stored in the setting `nutritionHintsSeen`). */
export const HINT_SAVE_MEAL = 'save_meal'

/** The protein hint of a day, closed for that day only (it may be useful again tomorrow). */
export const proteinSpreadHintId = (date: string): string => `protein_spread:${date}`

/**
 * The hint "Ješ to často? Ulož si to ako moje jedlo." after the add sheet was closed: once, for a meal of at least 2 items,
 * while the person has no saved meal yet.
 */
export const showSaveMealHint = (i: { seen: string[]; mealEntries: number; savedMeals: number }): boolean =>
  !i.seen.includes(HINT_SAVE_MEAL) && i.mealEntries >= 2 && i.savedMeals === 0

/** The days the lighter mode offer looks at: the last `afterDays` days up to today. */
export const lighterModeWindow = (today: string, afterDays: number): { from: string; to: string } => ({ from: addDays(today, -(afterDays - 1)), to: today })

/**
 * The lighter mode is offered once (design doc 13, section 6.9): in the mode 'full', never offered before, the first target is older than
 * the window (the person had all those days to log) and the window has no entry. `entries` null = not counted (yet).
 */
export function offerLighterMode(i: { mode: 'full' | 'light' | 'weight_only'; offeredAt: string | null; firstTargetFrom: string | null; today: string; afterDays: number; entries: number | null }): boolean {
  if (i.mode !== 'full' || i.offeredAt != null || i.firstTargetFrom == null || i.entries == null) return false
  return i.firstTargetFrom < lighterModeWindow(i.today, i.afterDays).from && i.entries === 0
}
