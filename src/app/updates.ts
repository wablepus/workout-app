// The app asks for a newer version itself. The browser checks on its own only when the app is opened afresh, and an installed app
// usually comes back from the background instead, so without this it could stay on an old version for days. A found version is
// only offered (the "Je dostupná nová verzia" bar in App.tsx): the page never reloads on its own, a workout may be in progress.

/**
 * Each time the page becomes visible again, asks the service worker registration for an update. A check that fails (no connection)
 * is not an error of the app, the next return tries again. Returns the way to stop.
 */
export function checkForUpdateOnReturn(
  registration: { update(): Promise<unknown> },
  doc: Pick<Document, 'addEventListener' | 'removeEventListener' | 'visibilityState'> = document,
): () => void {
  const on = () => { if (doc.visibilityState === 'visible') registration.update().catch(() => {}) }
  doc.addEventListener('visibilitychange', on)
  return () => doc.removeEventListener('visibilitychange', on)
}
