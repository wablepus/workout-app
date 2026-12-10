// Minimálny hash router (#/cesta): na GitHub Pages netreba nastavovať presmerovania a obnovenie stránky funguje.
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
export const nav = (to: string, replace = false) => { if (replace) location.replace('#' + to); else location.hash = to }
export const back = () => history.back()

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
