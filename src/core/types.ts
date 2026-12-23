// Types shared by the core, the database and the screens. Shape of the static data: docs/07-datovy-model.md, data/exercises.json.
import type { NutritionRules } from './nutrition/types'

export type RepProfile = 'compound_main' | 'compound_accessory' | 'isolation' | 'bodyweight_reps' | 'isometric_hold' | 'mobility' | 'motor_control'
export type Tier = 'home' | 'future' | 'gym'
export type LimitationCode = 'wrist_extension_load' | 'pelvic_tilt' | 'custom'

export interface Exercise {
  id: string
  sourceId: string | null
  nameSk: string
  nameEn: string
  aliases: string[]
  primaryMuscles: string[]
  secondaryMuscles: string[]
  mechanic: 'compound' | 'isolation'
  force: 'push' | 'pull' | 'static'
  pattern: string
  tier: Tier
  equipment: { required: string[]; alternatives: string[][] }
  difficulty: 'beginner' | 'intermediate' | 'expert'
  unilateral: boolean
  implements: 1 | 2 | null
  progression: { easier: string | null; harder: string | null }
  loadType: 'external' | 'bodyweight' | 'bodyweight_plus_external' | 'isometric' | 'mobility'
  repProfile: RepProfile
  wrist: { palmsOnFloor: boolean; handlesOk: boolean; forearmsOk: boolean; fistsOk: boolean; note: string | null }
  restrictions: { limitation: string; effect: 'avoid' | 'modify'; substituteId: string | null; note: string }[]
  pelvisNote: string | null
  corrective?: string[]
  technique: string[]
  commonMistakes: string[]
  safety: string[]
  media: { images: string[]; imagesProvenance?: string; video: string | null }
  sources: { what: string; title: string; url: string; licence?: string }[]
  substitutes: string[]
}

export interface Rules {
  repProfiles: Record<RepProfile, {
    sets?: number; setsRange?: number[]; hypertrophyReps?: number[]; strengthReps?: number[] | null
    restHypertrophySec?: number; restStrengthSec?: number; restSec?: number; rir?: number[] | null; holdSec?: number[]
  }>
  lightLoad: { repsAbove: number; rirAbove: number[]; rirAtOrBelow: number[]; repCeiling: number }
  volume: { directSet: number; indirectSet: number; hardSetMaxRir: number; weeklyTarget: number[]; weeklyMinimum: number; perSessionSoftCap: number }
  recovery: { minHoursSameMuscle: number; returnAfterDaysOff: number; returnRirBonus: number }
  time: { workSecDefault: number; transitionSec: number; generalWarmupSec: number }
  /** specific warm-up before the first heavy exercise of a muscle group (R04): set i has its reps and a share of the work load in % */
  warmupSpecific: { sets: { reps: number | number[]; pctWorkLoad: number | number[] }[]; homeLightLoadSets: number[] }
  progression: { stepPctMax: number; maxSets: number; dropAfterLowSessions: number; plateauSessions: number }
  supersets: { antagonistPairs: string[][]; allowUpperLower: boolean }
  wrist: { quadrupedExercises: string[] }
  meta: { version: string }
  corrective: { blocks: Record<string, unknown> }
  nutrition: NutritionRules
  defaultHomeEquipment: Record<string, unknown>[]
  defaults: { plannedSessionsPerWeek: number }
}

// ---------- location equipment (data model 2.3)
export interface PlateSpec { kg: number; count: number } // count = total number of pieces (not pairs)
export type EquipmentItem =
  | { token: 'dumbbells'; kind: 'fixed'; weightsKg: number[] }
  | { token: 'dumbbells'; kind: 'plate_loaded'; count: number; barKg: number; platesKg: PlateSpec[]; maxPlatesPerSide: number | null }
  | { token: 'kettlebell'; weightsKg: number[] }
  | { token: 'barbell'; barKg: number; stepKg: number; maxKg: number }
  | { token: 'stack'; stepKg: number; maxKg: number } // machines and cables: shared step and maximum
  | { token: string; note?: string }

export interface Location {
  id: string
  name: string
  kind: 'home' | 'gym' | 'other'
  equipment: EquipmentItem[]
  archived: boolean
  updatedAt: string
}

export interface Limitation {
  id: string
  code: LimitationCode
  bodyPart: string
  cannot: string
  can: string
  pelvicTiltType: 'anterior' | 'posterior' | 'unknown' | null
  quadrupedOk?: boolean // wrist: quadruped kneeling on forearms or fists confirmed by the user
  status: 'active' | 'resolved'
  createdAt: string
  resolvedAt?: string
  updatedAt: string
}

export interface Profile {
  id: 'me'
  sex: 'male' | 'female' | null
  ageYears: number
  heightCm: number
  /** deprecated: body weight lives in weightEntries (docs/07); kept for older data */
  weightKg?: number
  plannedSessionsPerWeek: 2 | 3 | 4
  activityLevel: 'sedentary' | 'default' | 'active' | 'veryActive'
  createdAt: string
  updatedAt: string
}

/** Why an exercise is not offered: hidden after wrist pain or from the swap sheet; none = banned in the exercise list. */
export type BanReason = 'wrist_pain' | 'swap'
export interface ExercisePref { exerciseId: string; favorite: boolean; banned: boolean; note?: string; bannedReason?: BanReason; bannedAt?: string; updatedAt: string }

// ---------- workout
export interface Rx {
  sets: number
  /** number of sets before the time cut; progression is computed from it */
  baseSets?: number
  reps?: [number, number]
  hold?: [number, number]
  rir: [number, number] | null
  restSec: number
  loadKg: number | null
  implementsCount: 1 | 2 | null
}

export interface PlanItem {
  exerciseId: string
  slotKey: string
  priority: number
  role: 'main' | 'accessory' | 'isolation' | 'core'
  rx: Rx
  alternatives: string[]
  note?: string
}
export interface PlanBlock { items: PlanItem[]; warmupSets: number; why?: string }

export interface CorrectiveItem { exerciseId: string; sets: number; reps?: number; holdSec?: number; restSec: number; note?: string }

export interface Workout {
  locationId: string
  focus: string
  templateId: string
  budgetMin: number | null
  blocks: PlanBlock[]
  warmupGeneral: boolean
  corrective: CorrectiveItem[]
  estimateSec: number
  moved: string[]          // patterns that cannot be done at this location
  movedPatterns: string[]
  applied: string[]        // shortening steps
  dropped: string[]        // exercises dropped due to time
  warning?: string
  /** "Dnes citlivé zápästie": no exercise with wrist load or support on the hands in this workout (swaps included) */
  sensitiveWrist?: boolean
  /** why this workout was suggested ("Navrhni mi tréning", "Zopakovať tréning"), shown in the preview */
  reason?: string
  /** "Zopakovať tréning": the finished workout this plan repeats (the preview offers no "Znova" for it) */
  repeatOf?: string
}

export interface ExerciseState {
  exerciseId: string
  lastLoadKg: number | null
  lastReps: number[]
  repMin: number
  repMax: number
  sets: number
  lowStreak: number
  stallCount: number
  bestE1rm: number | null
  bestLoadKg: number | null
  bestReps: number | null
  lastPerformedAt: string
  nextSuggestion: Suggestion | null
  /** last suggestion per location, so a home workout does not change the gym suggestion and vice versa */
  byLocation?: Record<string, Suggestion>
}
export interface Suggestion { loadKg: number | null; repMin: number; repMax: number; sets?: number; variantId?: string; note?: string }

export interface SetLog {
  id: string
  sessionId: string
  sessionExerciseId: string
  exerciseId: string
  setIndex: number
  kind: 'warmup' | 'work'
  loadKg: number | null
  reps: number | null
  holdSec: number | null
  rir: number | null
  completedAt: string
}

export type SessionStatus = 'in_progress' | 'done' | 'abandoned'
export interface WorkoutSession {
  id: string
  date: string
  startedAt: string
  endedAt?: string
  locationId: string
  origin: 'plan' | 'manual'
  templateId: string
  focus: string
  timeBudgetMin: number | null
  status: SessionStatus
  warmupGeneral: boolean
  corrective: { included: boolean; done: boolean }
  movedPatterns?: string[]
  /** started with "Dnes citlivé zápästie": swaps and added exercises keep the same filter */
  sensitiveWrist?: boolean
  note?: string
  summary?: { durationMin: number; totalVolumeKg: number; hardSets: Record<string, number>; prs: string[] }
  /**
   * The stretches this workout stayed closed: each from its end to the moment it was opened again ("Pokračovať v tréningu").
   * They do not count into its duration (activeMs in core/session.ts). A plain property of the stored row, not an index.
   */
  pauses?: { from: string; to: string }[]
  updatedAt: string
}
export interface SessionExercise {
  id: string
  sessionId: string
  order: number
  exerciseId: string
  exerciseNameSk: string
  slotKey: string
  priority: number
  role: string
  prescription: Rx
  supersetGroup?: string
  warmupSets?: number
  status: 'planned' | 'done' | 'skipped' | 'swapped'
  /** set by finishing a workout on the rows it marked skipped (no logged set), so reopening the workout restores exactly those */
  skippedByFinish?: true
  isCorrective?: boolean
  note?: string
  swappedFromExerciseId?: string
}
