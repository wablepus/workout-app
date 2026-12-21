// IndexedDB via Dexie. User data lives only here (spec 3). Schema: docs/07-datovy-model.md.
import Dexie, { type Table } from 'dexie'
import type { Checkin, CustomFood, FoodEntry, Meal, NutritionDay, NutritionTarget, SafetyAnswers, SavedMeal } from '../core/nutrition/types'
import type { ExercisePref, ExerciseState, Limitation, Location, Profile, SessionExercise, SetLog, WorkoutSession } from '../core/types'

export interface WeightEntry { id: string; date: string; kg: number; note?: string; updatedAt: string }
export interface PersonalRecord { id: string; exerciseId: string; type: 'load' | 'e1rm' | 'reps'; value: number; loadKg?: number; reps?: number; sessionId: string; date: string }
export interface CorrectiveLog { id: string; date: string; type: 'anterior' | 'posterior' | 'unknown'; sessionId?: string; exerciseIds: string[] }
export interface SettingRow { key: string; value: unknown }

export const SCHEMA_VERSION = 2

/** Exported for the upgrade test; the app uses the single instance `db`. */
export class AppDB extends Dexie {
  profile!: Table<Profile, string>
  weightEntries!: Table<WeightEntry, string>
  limitations!: Table<Limitation, string>
  locations!: Table<Location, string>
  exercisePrefs!: Table<ExercisePref, string>
  workoutSessions!: Table<WorkoutSession, string>
  sessionExercises!: Table<SessionExercise, string>
  setLogs!: Table<SetLog, string>
  exerciseState!: Table<ExerciseState, string>
  personalRecords!: Table<PersonalRecord, string>
  correctiveLogs!: Table<CorrectiveLog, string>
  settings!: Table<SettingRow, string>
  // nutrition module (schema 2); the tables of N2 to N4 are created together so the schema changes only once
  nutritionTargets!: Table<NutritionTarget, string>
  foodEntries!: Table<FoodEntry, string>
  meals!: Table<Meal, string>
  savedMeals!: Table<SavedMeal, string>
  customFoods!: Table<CustomFood, string>
  nutritionDays!: Table<NutritionDay, string>
  checkins!: Table<Checkin, string>

  constructor(name = 'workout-app') {
    super(name)
    // Further schema changes: db.version(3).stores({...}).upgrade(...); keep the old versions in the code.
    this.version(1).stores({
      profile: 'id',
      weightEntries: 'id, date',
      limitations: 'id, code, status',
      locations: 'id, kind, archived',
      exercisePrefs: 'exerciseId, favorite, banned',
      workoutSessions: 'id, date, status, locationId',
      sessionExercises: 'id, sessionId, exerciseId',
      setLogs: 'id, sessionId, sessionExerciseId, [exerciseId+completedAt]',
      exerciseState: 'exerciseId',
      personalRecords: 'id, exerciseId, date',
      correctiveLogs: 'id, date',
      settings: 'key',
    })
    // version 2: the nutrition module; the existing tables do not change, so there is nothing to upgrade
    this.version(2).stores({
      nutritionTargets: 'id, validFrom',
      foodEntries: 'id, date, mealId',
      meals: 'id, date',
      savedMeals: 'id, lastUsedAt',
      customFoods: 'id, barcode',
      nutritionDays: 'date',
      checkins: 'id, date',
    })
  }
}

export const db = new AppDB()

// ---------- settings (key-value)
export interface Settings {
  theme: 'system' | 'light' | 'dark'
  fontScale: number
  restSound: boolean
  restVibrate: boolean
  keepScreenOn: boolean
  showImages: boolean
  backupReminderDays: number
  lastBackupAt: string | null
  backupSnoozedUntil: string | null
  persistGranted: boolean | null
  onboardingDone: boolean
  disclaimerAcceptedAt: string | null
  carryOver: string[]
  /** one-time "Všetko je nastavené" card on Today after the setup wizard (with the storage protection result) */
  welcomePending: boolean
  /** nutrition module: on/off (the data stays when off) */
  nutritionEnabled: boolean
  /** no calorie number is shown anywhere (protein only) */
  hideCalories: boolean
  /** no weight values or chart are shown (logging stays possible) */
  hideWeight: boolean
  /** answers of the safety questions; null until answered */
  nutritionSafety: SafetyAnswers | null
  /** ids of the intro cards the person has seen */
  nutritionIntroSeen: string[]
  /** the promo card on Today was dismissed */
  nutritionPromoDismissed: boolean
  /** the first steps card was hidden */
  nutritionFirstStepsHidden: boolean
  /** how much the person logs: everything, only protein and calories estimates, or only weight */
  nutritionMode: 'full' | 'light' | 'weight_only'
  /** when the lighter mode was offered (it is offered once); null = never */
  lighterModeOfferedAt: string | null
  /** ids of the one-time hints already shown */
  nutritionHintsSeen: string[]
  /** day of the weekly check-in, 1 = Monday ... 7 = Sunday (the default is rules.nutrition.checkin.weekdayDefault; a test keeps them equal) */
  checkinWeekday: number
}
export const SETTINGS_DEFAULT: Settings = { theme: 'system', fontScale: 1, restSound: true, restVibrate: true, keepScreenOn: true, showImages: true, backupReminderDays: 14, lastBackupAt: null, backupSnoozedUntil: null, persistGranted: null, onboardingDone: false, disclaimerAcceptedAt: null, carryOver: [], welcomePending: false, nutritionEnabled: true, hideCalories: false, hideWeight: false, nutritionSafety: null, nutritionIntroSeen: [], nutritionPromoDismissed: false, nutritionFirstStepsHidden: false, nutritionMode: 'full', lighterModeOfferedAt: null, nutritionHintsSeen: [], checkinWeekday: 1 }

/**
 * Settings of the nutrition module (schema 2). A replace import of a backup made before the module (schema 1) keeps them, so for
 * example a yes to the eating disorder question and the hidden calories survive the restore. NEW NUTRITION SETTINGS MUST BE ADDED HERE.
 */
export const NUTRITION_SETTING_KEYS: readonly (keyof Settings)[] = [
  'nutritionEnabled', 'hideCalories', 'hideWeight', 'nutritionSafety', 'nutritionIntroSeen', 'nutritionPromoDismissed', 'nutritionFirstStepsHidden',
  'nutritionMode', 'lighterModeOfferedAt', 'nutritionHintsSeen', 'checkinWeekday',
]
/** First schema version that knows the nutrition settings. */
export const NUTRITION_SCHEMA_VERSION = 2

export async function getSetting<K extends keyof Settings>(key: K): Promise<Settings[K]> {
  const row = await db.settings.get(key)
  return (row ? row.value : SETTINGS_DEFAULT[key]) as Settings[K]
}
export const setSetting = <K extends keyof Settings>(key: K, value: Settings[K]) => db.settings.put({ key, value })
