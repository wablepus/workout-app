// The double-tap guard of the nutrition screens: one write at a time. The guard is a ref, so two taps in the same frame cannot both
// pass (a state would still read false for the second tap); `busy` is state only to show it (disabled buttons).
import { useCallback, useRef, useState } from 'react'

/** `run(fn, onError)`: false without running when a write is in progress; false after an error (given to `onError`, else rethrown). */
export type RunGuarded = (fn: () => Promise<unknown>, onError?: (e: unknown) => void) => Promise<boolean>

export function useBusy(): { busy: boolean; run: RunGuarded } {
  const guard = useRef(false)
  const [busy, setBusy] = useState(false)
  const run = useCallback<RunGuarded>(async (fn, onError) => {
    if (guard.current) return false
    guard.current = true
    setBusy(true)
    try {
      await fn()
      return true
    } catch (e) {
      if (!onError) throw e
      onError(e)
      return false
    } finally {
      guard.current = false
      setBusy(false)
    }
  }, [])
  return { busy, run }
}
