// Minimal hash router (#/path): no redirects are needed on GitHub Pages and page reload works.
import { useEffect, useLayoutEffect, useRef, useState } from 'react'

const read = () => (location.hash.slice(1) || '/').split('?')[0]
const positions = new Map<string, number>() // scroll position of each screen when it was left
let shown = read()
export function usePath(): string {
  const [p, setP] = useState(read)
  useEffect(() => {
    // the old screen is still rendered when the hash changes, so this is exactly where the user left it
    const f = () => { positions.set(shown, window.scrollY); shown = read(); setP(shown) }
    window.addEventListener('hashchange', f)
    return () => window.removeEventListener('hashchange', f)
  }, [])
  return p
}
let pushed = 0 // in-app navigations since the page was loaded: only after one does Back have an app screen to return to
// how the next screen change should scroll: a screen opened by nav() starts at the top, Back (button or gesture) restores
let scrollIntent: 'top' | 'restore' = 'top'
export const nav = (to: string, replace = false) => { scrollIntent = 'top'; if (replace) location.replace('#' + to); else { pushed++; location.hash = to } }
/**
 * Back in history. With a fallback, a screen opened directly (reload, link) goes to the fallback instead of leaving the app.
 * An overlay entry on top (useBackClose) always goes back, so the overlay can handle it.
 */
export const back = (fallback?: string) => {
  const overlay = (history.state as { overlay?: number } | null)?.overlay != null
  if (fallback && !pushed && !overlay) nav(fallback, true)
  else history.back()
}

const RESTORE_FRAMES = 30 // a screen whose data loads asynchronously may be too short at first: keep trying for about half a second

/**
 * Scroll position per screen: a newly opened screen starts at the top (it no longer opens halfway down because the
 * previous list was scrolled), and Back returns to the place where that screen was left.
 */
export function useScrollMemory(path: string): void {
  const current = useRef(path)
  useEffect(() => { if ('scrollRestoration' in history) history.scrollRestoration = 'manual' }, [])
  useLayoutEffect(() => {
    if (current.current === path) return
    current.current = path
    const intent = scrollIntent
    scrollIntent = 'restore' // a change not made by nav() is the browser's Back or Forward
    const want = intent === 'top' ? 0 : positions.get(path) ?? 0
    let tries = 0
    const apply = () => {
      window.scrollTo(0, want)
      if (Math.abs(window.scrollY - want) > 2 && tries++ < RESTORE_FRAMES) setTimeout(apply, 16)
    }
    apply()
  }, [path])
}

/** match('/workout/:id', '/workout/abc') -> { id: 'abc' } */
export function match(pattern: string, path: string): Record<string, string> | null {
  const a = pattern.split('/').filter(Boolean), b = path.split('/').filter(Boolean)
  if (a.length !== b.length) return null
  const out: Record<string, string> = {}
  for (let i = 0; i < a.length; i++) {
    if (a[i].startsWith(':')) out[a[i].slice(1)] = decodeURIComponent(b[i])
    else if (a[i] !== b[i]) return null
  }
  return out
}
