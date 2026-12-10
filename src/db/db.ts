// IndexedDB cez Dexie. Používateľské dáta sú výhradne tu (zadanie 3). Schéma: docs/07-datovy-model.md.
import Dexie, { type Table } from 'dexie'
import type { ExercisePref, ExerciseState, Limitation, Location, Profile, SessionExercise, SetLog, WorkoutSession } from '../core/types'

export interface WeightEntry { id: string; date: string; kg: number; note?: string; updatedAt: string }
export interface PersonalRecord { id: string; exerciseId: string; type: 'load' | 'e1rm' | 'reps'; value: number; loadKg?: number; reps?: number; sessionId: string; date: string }
export interface CorrectiveLog { id: string; date: string; type: 'anterior' | 'posterior' | 'unknown'; sessionId?: string; exerciseIds: string[] }
export interface SettingRow { key: string; value: unknown }

export const SCHEMA_VERSION = 1

class AppDB extends Dexie {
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

  constructor(name = 'workout-app') {
    super(name)
    // Ďalšie zmeny schémy: db.version(2).stores({...}).upgrade(...); staré verzie v kóde ponechať.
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
  }
}

export const db = new AppDB()

// ---------- nastavenia (kľúč-hodnota)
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
}
export const SETTINGS_DEFAULT: Settings = { theme: 'system', fontScale: 1, restSound: true, restVibrate: true, keepScreenOn: true, showImages: true, backupReminderDays: 14, lastBackupAt: null, backupSnoozedUntil: null, persistGranted: null, onboardingDone: false, disclaimerAcceptedAt: null, carryOver: [] }

export async function getSetting<K extends keyof Settings>(key: K): Promise<Settings[K]> {
  const row = await db.settings.get(key)
  return (row ? row.value : SETTINGS_DEFAULT[key]) as Settings[K]
}
export const setSetting = <K extends keyof Settings>(key: K, value: Settings[K]) => db.settings.put({ key, value })
