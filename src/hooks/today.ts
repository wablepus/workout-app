// The local day 'YYYY-MM-DD' that follows midnight while the app stays open: re-checked when the app becomes visible,
// on window focus and once a minute; a re-render happens only when the date string changes.
import { useEffect, useState } from 'react'
import { todayStr } from '../core/text'

const CHECK_MS = 60_000

export function useToday(): string {
  const [today, setToday] = useState(todayStr)
  useEffect(() => {
    const check = () => setToday((prev) => { const now = todayStr(); return now === prev ? prev : now })
    const onVisible = () => { if (document.visibilityState === 'visible') check() }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('focus', check)
    const timer = setInterval(check, CHECK_MS)
    return () => { document.removeEventListener('visibilitychange', onVisible); window.removeEventListener('focus', check); clearInterval(timer) }
  }, [])
  return today
}
