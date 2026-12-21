import { Component, type ErrorInfo, lazy, type ReactNode, Suspense } from 'react'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { useApp } from './context'
import { match, nav, usePath, useScrollMemory } from './router'
import { Btn, cx, Muted, Page } from '../ui/kit'
import { Onboarding } from '../ui/screens/Onboarding'
import { Today } from '../ui/screens/Today'
import { Generate } from '../ui/screens/Generate'
import { Workout } from '../ui/screens/Workout'
import { Summary } from '../ui/screens/Summary'
import { History, HistoryDetail } from '../ui/screens/History'
import { Exercises, ExerciseScreen } from '../ui/screens/Exercises'
import { Settings } from '../ui/screens/Settings'
import { Nutrition } from '../ui/screens/Nutrition'

// screens opened less often are loaded on their first opening (a smaller first download)
const NutritionSetup = lazy(() => import('../ui/screens/NutritionSetup').then((m) => ({ default: m.NutritionSetup })))
const Weight = lazy(() => import('../ui/screens/Weight').then((m) => ({ default: m.Weight })))

const ICON: Record<string, string> = {
  home: 'M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10',
  play: 'M7 4l13 8-13 8z',
  clock: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18zM12 7v5l3 2',
  // fork and knife, line style like the others
  food: 'M5 3v6a2 2 0 0 0 4 0V3M7 3v18M17 21V3c-2 1-3 4-3 8h3',
  cog: 'M12 8a4 4 0 100 8 4 4 0 000-8zM19 12l2-1-1-3-2 .5a7 7 0 00-1.5-1L16 5h-3l-.5 2.5a7 7 0 00-1.5 1L8 8 7 11l2 1a7 7 0 000 2l-2 1 1 3 2.5-.5a7 7 0 001.5 1L13 19h3l.5-2.5a7 7 0 001.5-1l2 .5 1-3-2-1a7 7 0 000-2z',
}
// the exercise library lives under Viac (design doc 13, section 7); a tab is highlighted for every path it owns
const NAV = [
  { to: '/', label: 'Dnes', icon: 'home', owns: ['/'] },
  { to: '/generate', label: 'Tréning', icon: 'play', owns: ['/generate'] },
  { to: '/strava', label: 'Strava', icon: 'food', owns: ['/strava', '/hmotnost'] },
  { to: '/history', label: 'História', icon: 'clock', owns: ['/history'] },
  { to: '/settings', label: 'Viac', icon: 'cog', owns: ['/settings', '/exercises'] },
]

/** On an unexpected error, offers a reload instead of a white screen. Data in the database is kept. */
class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null }
  static getDerivedStateFromError(error: Error) { return { error } }
  componentDidCatch(error: Error, info: ErrorInfo) { console.error(error, info.componentStack) }
  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="mx-auto max-w-xl space-y-3 p-6">
        <h1 className="text-xl font-bold">Niečo sa pokazilo</h1>
        <p>Tvoje dáta ostali uložené. Skús obrazovku obnoviť alebo sa vráť domov.</p>
        <pre className="overflow-x-auto rounded-lg bg-slate-100 p-2 text-xs dark:bg-slate-800">{this.state.error.message}</pre>
        <div className="flex gap-2"><Btn onClick={() => location.reload()}>Obnoviť</Btn><Btn variant="secondary" onClick={() => { this.setState({ error: null }); nav('/') }}>Domov</Btn></div>
      </div>
    )
  }
}

export function App() {
  return <ErrorBoundary><Shell /></ErrorBoundary>
}

function Shell() {
  const { settings, activeSession } = useApp()
  const path = usePath()
  useScrollMemory(path)
  const { needRefresh: [needRefresh], updateServiceWorker } = useRegisterSW()

  if (!settings.onboardingDone) return <Onboarding />

  let m: Record<string, string> | null
  let screen
  if (path === '/') screen = <Today />
  else if (path === '/generate') screen = <Generate />
  else if ((m = match('/workout/:id', path))) screen = <Workout key={m.id} id={m.id} />
  else if ((m = match('/summary/:id', path))) screen = <Summary id={m.id} />
  else if (path === '/history') screen = <History />
  else if ((m = match('/history/:id', path))) screen = <HistoryDetail id={m.id} />
  else if (path === '/strava') screen = <Nutrition />
  else if (path === '/strava/nastavenie') screen = <NutritionSetup />
  else if (path === '/hmotnost') screen = <Weight />
  else if (path === '/exercises') screen = <Exercises />
  else if ((m = match('/exercises/:id', path))) screen = <ExerciseScreen key={m.id} id={m.id} />
  else if (path === '/settings') screen = <Settings />
  else if ((m = match('/settings/:section', path))) screen = <Settings section={m.section} />
  else if ((m = match('/settings/strava/:sub', path))) screen = <Settings section="strava" sub={m.sub} />
  else screen = <Today />

  const inWorkout = path.startsWith('/workout/')
  const hideNav = inWorkout || path === '/strava/nastavenie' // the setup wizard has its own buttons, like the first-run setup
  return (
    <>
      {needRefresh && !inWorkout && (
        <div className="sticky top-0 z-40 flex items-center justify-between gap-2 bg-amber-100 px-4 py-2 text-sm text-amber-900">
          <span>Je dostupná nová verzia aplikácie.</span>
          <Btn size="sm" onClick={() => updateServiceWorker(true)}>Obnoviť</Btn>
        </div>
      )}
      <Suspense fallback={<Page title=""><Muted>Načítavam…</Muted></Page>}>{screen}</Suspense>
      {!hideNav && (
        <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur dark:border-slate-800 dark:bg-slate-900/95" aria-label="Hlavná navigácia">
          <ul className="mx-auto grid max-w-xl grid-cols-5">
            {NAV.map((n) => {
              const on = n.owns.some((o) => (o === '/' ? path === '/' : path === o || path.startsWith(o + '/')))
              // a workout in progress: "Tréning" goes straight to it (a dot on the icon says so)
              const running = n.to === '/generate' && activeSession
              return (
                <li key={n.to}>
                  <button type="button" onClick={() => nav(running ? `/workout/${running.id}` : n.to)} className={cx('flex h-16 w-full flex-col items-center justify-center gap-0.5 text-xs', on ? 'font-bold text-sky-700 dark:text-sky-300' : 'text-slate-500 dark:text-slate-400')} aria-current={on ? 'page' : undefined} aria-label={running ? `${n.label}, rozpracovaný` : undefined}>
                    <span className="relative">
                      <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={ICON[n.icon]} /></svg>
                      {running && <span className="absolute -right-1 -top-0.5 h-2.5 w-2.5 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-slate-900" aria-hidden />}
                    </span>
                    {n.label}
                  </button>
                </li>
              )
            })}
          </ul>
        </nav>
      )}
    </>
  )
}
