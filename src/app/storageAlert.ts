// A storage failure that no screen reported. Many small writes are started without waiting for their result (a switch in the
// settings, a note saved on leaving its field): when the browser storage refuses one, the promise rejects on its own and nothing on
// the screen would say that the change is not stored. The rejections nobody handled are watched in the two places they end in,
// the storage failures are picked out of them, and the latest is kept for the alert at the top of the screen (StorageAlertBar).
// Kept free of React, so it is tested as plain code.
import Dexie from 'dexie'
import { storageDetail, storageFailure, type StorageFailure } from '../db/storageErrors'

export interface StorageAlert { kind: StorageFailure; detail: string }

let current: StorageAlert | null = null
let silenced = false
const listeners = new Set<() => void>()
const tell = () => { for (const l of listeners) l() }

export const storageAlert = {
  get: (): StorageAlert | null => current,
  subscribe(listener: () => void): () => void {
    listeners.add(listener)
    return () => { listeners.delete(listener) }
  },
  /** Takes an error and raises the alert when it is a storage failure; says whether it was one. */
  report(e: unknown): boolean {
    const kind = storageFailure(e)
    if (!kind || silenced) return false
    current = { kind, detail: storageDetail(e) }
    tell()
    return true
  },
  clear(): void {
    if (!current) return
    current = null
    tell()
  },
  /**
   * Keeps the alert down while the whole screen says that the stored data cannot be reached (ErrorBoundary): every query fails
   * then, the screen already says so, and "the last change may not have been saved" would be wrong for a failed read.
   */
  silence(on = true): void {
    silenced = on
    if (on) this.clear()
  },
}

/** The scope of Dexie's own promises: a rejected promise that nobody handled by the end of its tick is handed to `onunhandled` of the scope it was made in. */
interface DexieScope { global?: boolean; onunhandled?: (reason: unknown, promise?: unknown) => void }

/**
 * Dexie returns promises of its own kind, and a rejected one that nobody handles never becomes an event of the browser: Dexie hands
 * it to a hook of its root scope, which does nothing by default. A write started without waiting (`void db.settings.put(...)`) is
 * exactly that, so without this the commonest silent failure would stay silent. The hook is not part of the documented interface
 * of Dexie: storageAlert.test.ts runs the real library and fails when a new version stops calling it.
 */
function watchDexiePromises(): () => void {
  const root = (Dexie.Promise as unknown as { PSD?: DexieScope }).PSD
  if (!root?.global || typeof root.onunhandled !== 'function') return () => {}
  const before = root.onunhandled
  root.onunhandled = (reason, promise) => { storageAlert.report(reason); before(reason, promise) }
  return () => { root.onunhandled = before }
}

/**
 * Watches the rejections nobody handled: the event the browser dispatches on the window (the promise of an async function), and
 * Dexie's own list (a promise Dexie returned directly). A storage failure among them raises the alert; the event is left as it is,
 * so the console still shows it. Returns the way to stop.
 */
export function watchUnhandledStorageFailures(target: Pick<EventTarget, 'addEventListener' | 'removeEventListener'> = window): () => void {
  const on = (ev: Event) => { storageAlert.report((ev as Partial<PromiseRejectionEvent>).reason) }
  target.addEventListener('unhandledrejection', on)
  const stopDexie = watchDexiePromises()
  return () => { target.removeEventListener('unhandledrejection', on); stopDexie() }
}
