// Minimal hash router (#/path): no redirects are needed on GitHub Pages and page reload works.
import { useEffect, useState } from 'react'

const read = () => (location.hash.slice(1) || '/').split('?')[0]
export function usePath(): string {
  const [p, setP] = useState(read)
  useEffect(() => {
    const f = () => setP(read())
    window.addEventListener('hashchange', f)
    return () => window.removeEventListener('hashchange', f)
  }, [])
  return p
}
let pushed = 0 // in-app navigations since the page was loaded: only after one does Back have an app screen to return to
export const nav = (to: string, replace = false) => { if (replace) location.replace('#' + to); else { pushed++; location.hash = to } }
/**
 * Back in history. With a fallback, a screen opened directly (reload, link) goes to the fallback instead of leaving the app.
 * An overlay entry on top (useBackClose) always goes back, so the overlay can handle it.
 */
export const back = (fallback?: string) => {
  const overlay = (history.state as { overlay?: number } | null)?.overlay != null
  if (fallback && !pushed && !overlay) nav(fallback, true)
  else history.back()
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
