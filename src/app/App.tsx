import { lazy, Suspense, useLayoutEffect } from 'react'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { applyArea, areaOf } from './area'
import { useApp } from './context'
import { ErrorBoundary } from './ErrorBoundary'
import { match, nav, usePath, useScrollMemory } from './router'
import { checkForUpdateOnReturn } from './updates'
import { tr } from '../core/i18n'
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
  // "Viac" holds the exercise library, the settings and the data: a neutral menu mark, not a cog
  menu: 'M4 7h16M4 12h16M4 17h16',
}
// the exercise library lives under Viac (design doc 13, section 7); a tab is highlighted for every path it owns
const NAV = [
  { to: '/', label: tr('Dnes', 'Today'), icon: 'home', owns: ['/'] },
  { to: '/generate', label: tr('Tréning', 'Workout'), icon: 'play', owns: ['/generate'] },
  { to: '/strava', label: tr('Strava', 'Food'), icon: 'food', owns: ['/strava', '/hmotnost'] },
  { to: '/history', label: tr('História', 'History'), icon: 'clock', owns: ['/history'] },
  { to: '/settings', label: tr('Viac', 'More'), icon: 'menu', owns: ['/settings', '/exercises'] },
]

export function App() {
  // an error of a screen stops here, so the app data stay loaded; main.tsx has a second boundary around the provider itself
  return <ErrorBoundary><Shell /></ErrorBoundary>
}

function Shell() {
  const { settings, activeSession } = useApp()
  const path = usePath()
  useScrollMemory(path)
  // before paint, so the bar never shows one frame in the colour of the screen that was left
  const area = areaOf(path)
  useLayoutEffect(() => applyArea(area), [area])
  // an installed app mostly comes back from the background, where the browser does not look for a new version on its own
  const { needRefresh: [needRefresh], updateServiceWorker } = useRegisterSW({ onRegisteredSW: (_url, registration) => { if (registration) checkForUpdateOnReturn(registration) } })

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
        <div className="sticky top-0 z-40 flex items-center justify-between gap-2 bg-warn-soft px-4 py-2 text-sm text-warn-ink">
          <span>{tr('Je dostupná nová verzia aplikácie.', 'A new version of the app is available.')}</span>
          <Btn size="sm" onClick={() => updateServiceWorker(true)}>{tr('Obnoviť', 'Reload')}</Btn>
        </div>
      )}
      <Suspense fallback={<Page title=""><Muted>{tr('Načítava sa…', 'Loading…')}</Muted></Page>}>{screen}</Suspense>
      {!hideNav && (
        <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)]" aria-label={tr('Hlavná navigácia', 'Main navigation')}>
          <ul className="mx-auto grid max-w-xl grid-cols-5">
            {NAV.map((n) => {
              const on = n.owns.some((o) => (o === '/' ? path === '/' : path === o || path.startsWith(o + '/')))
              // a workout in progress: the workout tab goes straight to it (a dot on the icon says so)
              const running = n.to === '/generate' && activeSession
              return (
                <li key={n.to}>
                  <button type="button" onClick={() => nav(running ? `/workout/${running.id}` : n.to)} className={cx('flex h-16 w-full flex-col items-center justify-center gap-0.5 text-xs', on ? 'font-bold text-ink' : 'text-muted')} aria-current={on ? 'page' : undefined} aria-label={running ? tr(`${n.label}, rozpracovaný`, `${n.label}, in progress`) : undefined}>
                    {/* the current tab: its icon sits in a coal pill, the same sign as a selected option anywhere else */}
                    <span className={cx('relative grid h-8 w-14 place-items-center rounded-full', on && 'bg-coal text-on-coal')}>
                      <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={ICON[n.icon]} /></svg>
                      {running && <span className="absolute right-2 top-0 h-2.5 w-2.5 rounded-full bg-ink ring-2 ring-surface" aria-hidden />}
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
