// App context: static data (exercises, rules) and live data from the database.
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, SETTINGS_DEFAULT, type Settings } from '../db/db'
import { loadStatic } from '../data'
import type { Exercise, ExercisePref, Limitation, Location, Profile, Rules, WorkoutSession } from '../core/types'

export interface AppCtx {
  exercises: Exercise[]
  rules: Rules
  byId: Map<string, Exercise>
  profile: Profile | null
  locations: Location[]
  limitations: Limitation[]
  settings: Settings
  prefs: Record<string, ExercisePref>
  activeSession: WorkoutSession | null
}
const Ctx = createContext<AppCtx | null>(null)
// the status bar of the phone continues the dark top bar of the app (--band in index.css)
const THEME_LIGHT = '#1d1f22'
const THEME_DARK = '#08090a'
export const useApp = (): AppCtx => {
  const c = useContext(Ctx)
  if (!c) throw new Error('useApp mimo AppProvider')
  return c
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [stat, setStat] = useState<Awaited<ReturnType<typeof loadStatic>> | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => { loadStatic().then(setStat).catch((e) => setError(String(e))) }, [])

  const settings = useLiveQuery(async () => {
    const s: Settings = { ...SETTINGS_DEFAULT }
    for (const r of await db.settings.toArray()) (s as unknown as Record<string, unknown>)[r.key] = r.value
    return s
  }, [], null)
  const profile = useLiveQuery(async () => (await db.profile.get('me')) ?? null, [], undefined)
  const locations = useLiveQuery(() => db.locations.filter((l) => !l.archived).toArray(), [], undefined)
  const limitations = useLiveQuery(() => db.limitations.toArray(), [], [] as Limitation[])
  const prefsArr = useLiveQuery(() => db.exercisePrefs.toArray(), [], [] as ExercisePref[])
  const active = useLiveQuery(async () => (await db.workoutSessions.where('status').equals('in_progress').first()) ?? null, [], undefined)

  const theme = settings?.theme, scale = settings?.fontScale
  useEffect(() => {
    if (!theme || !scale) return
    const root = document.documentElement
    const mq = matchMedia('(prefers-color-scheme: dark)')
    const apply = () => {
      const dark = theme === 'dark' || (theme === 'system' && mq.matches)
      root.classList.toggle('dark', dark); root.style.colorScheme = dark ? 'dark' : 'light'
      // status bar colour follows the chosen theme, not only the system one (index.html has a light and a dark tag)
      document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute('content', dark ? THEME_DARK : THEME_LIGHT))
    }
    apply()
    root.style.fontSize = `${16 * scale}px`
    mq.addEventListener('change', apply)
    return () => mq.removeEventListener('change', apply)
  }, [theme, scale])

  if (error) return <div className="p-6 text-danger-ink">Nepodarilo sa načítať dáta aplikácie: {error}</div>
  if (!stat || !settings || profile === undefined || active === undefined || locations === undefined) return <div className="grid h-dvh place-items-center text-muted">Načítava sa…</div>

  const prefs = Object.fromEntries(prefsArr.map((p) => [p.exerciseId, p]))
  return <Ctx.Provider value={{ ...stat, profile, locations, limitations, settings, prefs, activeSession: active }}>{children}</Ctx.Provider>
}
