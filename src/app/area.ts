// Areas of the app (DESIGN.md, Colour): the Tréning and Strava screens tint the top bar and the coal fill with a dark shade of their
// area; Dnes, História and Viac stay charcoal. The class sits on <html>, so a sheet drawn in a portal gets the tint as well.
export type Area = 'training' | 'food'

export const AREA_CLASS: Record<Area, string> = { training: 'area-training', food: 'area-food' }

/** The area of a path: a workout from its proposal to its summary is training; the day of food, its setup and the weight are food. */
export function areaOf(path: string): Area | null {
  if (path === '/generate' || path.startsWith('/workout/') || path.startsWith('/summary/')) return 'training'
  if (path === '/strava' || path.startsWith('/strava/') || path === '/hmotnost') return 'food'
  return null
}

/** The status bar of the phone continues the top bar: its colour is the --band of the theme and of the area in effect (index.css). */
export function syncStatusBar(): void {
  const band = getComputedStyle(document.documentElement).getPropertyValue('--band').trim()
  if (band) document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute('content', band))
}

/** Switches the tint of the whole app to the given area (none: charcoal). */
export function applyArea(area: Area | null): void {
  const root = document.documentElement
  for (const a of Object.keys(AREA_CLASS) as Area[]) root.classList.toggle(AREA_CLASS[a], a === area)
  syncStatusBar()
}
