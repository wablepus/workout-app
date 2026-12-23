// Types of the nutrition module: rules from data/rules.json, targets and the rows of the module tables (design doc 13, sections 6 and 8).
import type { Profile } from '../types'

export type Goal = 'gain' | 'maintain' | 'lose'
export type Sex = 'male' | 'female'
export type ActivityLevel = Profile['activityLevel']

export interface GoalRules { energyFactor: number; energyRange: [number, number]; ratePctPerWeek: number; rateBandPct: [number, number]; warnRatePct?: number; proteinGPerKg: { default: number; range: [number, number] }; fatPctRange: [number, number] }
export interface TrendRules { averageDays: number; minWeighIns: number; minWeighInsLowPrecision: number; ewmaAlpha: number; rateMinSpanDays: number; rateMaxLookbackDays: number; excludeDaysAfterEnergyChange: number; weighInsPerWeek: number; staleWeighInDays: number }
export interface SuggestRules { recentDays: number; limit: number; hourWindow: number; hourWeight: number; recency: { days: number; bonus: number }[] }
/** Meals around a workout (design doc 13, section 6.6); the windows are practice. */
export interface TrainingMealRules { preWorkoutHours: number; postWorkoutHours: number; proteinMealMinGPerKg: number; postAdviceHours: [number, number]; preHintMinWorkoutMin: number; preHintLastMealHours: [number, number] }
/** The weekly check-in (design doc 13, section 6.8). */
export interface CheckinRules {
  weekdayDefault: number; minDaysWithTarget: number; minDaysBetweenCheckins: number; intakeWindowDays: number; minLoggedDaysPerWeek: number; adherencePct: [number, number]
  kcalPerKg: number; stepKcal: [number, number]; safetyStepKcal: number; minDaysBetweenEnergyChanges: number
  fastLoss: { pctPerWeek: number; weeks: number; ignoreDaysAfterEnergyChange: number }
  maintenanceOffer: { loseWeeks: number; stallCount: number; stalledShare: number; lookbackWeeks: number }
}
/** Protein spread over the meals of a day (design doc 13, section 6.7). */
export interface ProteinDistributionRules { meals: number; minGPerKgPerMeal: number; remainingMealsWorth: number }
/** "What still fits" (R07, docs/02 section 8): `frequentUses` uses give the full bonus for frequent items. */
export interface FitsRules { max: number; overshootPct: number; frequentBonus: number; frequentUses: number }
export interface NutritionRules {
  bmrMaleConst: number; bmrFemaleConst: number
  pal: Record<ActivityLevel, number>
  roundKcal: number
  kcalPerG: { protein: number; carbs: number; fat: number }
  goals: Record<Goal, GoalRules>
  fatPctEnergy: number; fatMinGPerKg: number; fiberG: number; proteinPerMealGPerKg: number
  safety: { minAgeYears: number; minBmi: number; minKcal: Record<Sex, number>; maxDeficitPct: number; warnDeficitPct: number }
  trend: TrendRules
  manual: { kcalStep: number; proteinStepGPerKg: number }
  proteinRecalcKg: number
  tdeeErrorPct: number
  mealNames: { bounds: { from: string; name: string; nameEn?: string }[] }
  /** `lastAmountDays`: how far back the last amount of a food is looked up */
  logging: { loggedDaysGoalPerWeek: number; lighterModeAfterDays: number; lastAmountDays: number }
  suggest: SuggestRules
  trainingMeals: TrainingMealRules
  checkin: CheckinRules
  proteinDistribution: ProteinDistributionRules
  fits: FitsRules
}

/** Accepted range of a typed body weight in kg (all weight fields use it). */
export const WEIGHT_INPUT_KG = { min: 20, max: 400 } as const

export interface BodyInput { sex: Sex; ageYears: number; heightCm: number; activityLevel: ActivityLevel; weightKg: number }
export interface TargetNumbers { kcal: number; proteinG: number; fatG: number; carbsG: number; fiberG: number }
export interface TargetBasis { bmr: number; tdee: number; factor: number; activityLevel: ActivityLevel; weightKg: number }
export interface NutritionTarget extends TargetNumbers { id: string; validFrom: string; goal: Goal; ratePctPerWeek: number; proteinGPerKg: number; basis: TargetBasis; reason: 'initial' | 'checkin' | 'manual'; note?: string; createdAt: string; updatedAt: string }
export interface SafetyAnswers { pregnancy: boolean; edHistory: boolean; answeredAt: string }

// rows of the tables used from N2 on (data model: design doc section 8); every row has updatedAt for the backup merge
export interface FoodRef { source: 'usda' | 'off' | 'custom'; id: string }
/** `grams`: the total amount (millilitres when `unit` is 'ml'); the portion fields are set when a portion was chosen */
export interface FoodAmount { grams?: number; portionLabel?: string; portionCount?: number; unit?: 'g' | 'ml' }
export interface FoodSnapshot { name: string; kcal: number | null; protein: number; carbs?: number; fat?: number; fiber?: number }
export interface FoodEntry { id: string; date: string; mealId: string; kind: 'quick' | 'food'; ref?: FoodRef; amount?: FoodAmount; snapshot: FoodSnapshot; estimated: boolean; createdAt: string; updatedAt: string }
export interface Meal { id: string; date: string; time: string; label?: string; savedMealId?: string; servings?: number; updatedAt: string }
export interface SavedMeal { id: string; name: string; items: { ref?: FoodRef; amount?: FoodAmount; snapshot: FoodSnapshot }[]; useCount: number; lastUsedAt: string | null; hours: number[]; servings?: number; cookedWeightG?: number; updatedAt: string }
export interface CustomFood { id: string; origin: 'custom' | 'off'; barcode?: string; nameSk: string; brand?: string; per100g: { kcal: number; protein: number; carbs: number; sugars?: number; fat: number; fiber?: number }; portions: { labelSk: string; grams: number }[]; off?: { productName: string; fetchedAt: string; url: string }; favorite: boolean; updatedAt: string }
export interface NutritionDay { date: string; incomplete: boolean; note?: string; updatedAt: string }
export interface Checkin { id: string; date: string; window: { from: string; to: string }; avgWeightKg: number | null; rateKgPerWeek: number | null; avgKcal?: number; avgProteinG?: number; loggedDays: number; workouts: number; outcome: 'safety' | 'hidden' | 'hold_data' | 'on_track' | 'hold_adherence' | 'proposal' | 'floor'; proposalKcal?: number; decision?: 'accepted' | 'declined'; targetId?: string; updatedAt: string }
