// Which errors come from the browser storage (IndexedDB through Dexie), and whether the storage is full. The phone holds the
// only copy of the data, so a storage failure gets a sentence of its own instead of the general "that did not work".
import Dexie from 'dexie'

/** 'full': the browser has no room left for the app (a write was refused). 'failed': any other error of the storage. */
export type StorageFailure = 'full' | 'failed'

const QUOTA = 'QuotaExceededError'

/**
 * The database did not open. The provider of the app data throws it (app/context.tsx), so the screen for stored data that cannot
 * be reached is shown whatever the browser called the cause; the cause decides only between "full" and "failed".
 */
export class DatabaseUnreachable extends Error {
  readonly reason: unknown
  constructor(reason: unknown) {
    super(storageDetail(reason))
    this.name = 'DatabaseUnreachable'
    this.reason = reason
  }
}

/** The error itself, its cause (Dexie keeps the original in `inner`) and the single failures of a bulk write. */
function chain(e: unknown, depth = 0): unknown[] {
  if (!e || typeof e !== 'object' || depth > 4) return []
  const x = e as { inner?: unknown; failures?: unknown }
  const failures = x.failures && typeof x.failures === 'object' ? Object.values(x.failures as Record<string, unknown>) : []
  return [e, ...chain(x.inner, depth + 1), ...failures.flatMap((f) => chain(f, depth + 1))]
}

/**
 * What kind of storage failure an error is, or null when it is not one. Only what Dexie raised counts, plus a full storage by its
 * name wherever it comes from: other DOM errors share names with the storage ones (a cancelled share is an AbortError too) and
 * say nothing about stored data.
 */
export function storageFailure(e: unknown): StorageFailure | null {
  if (e instanceof DatabaseUnreachable) return storageFailure(e.reason) ?? 'failed'
  if (chain(e).some((x) => (x as { name?: unknown }).name === QUOTA)) return 'full'
  return e instanceof Dexie.DexieError ? 'failed' : null
}

/**
 * The technical side of an error for whoever looks into it, on one line: "OpenFailedError: Internal error opening backing store".
 * Dexie puts the cause on further lines of its message ("Transaction aborted\n QuotaExceededError: ...") and a wrapped error
 * repeats what it wraps, so each part is kept once.
 */
export function storageDetail(e: unknown): string {
  if (e instanceof DatabaseUnreachable) return e.message // already the detail of its cause
  if (!(e instanceof Error || (typeof DOMException !== 'undefined' && e instanceof DOMException))) return String(e)
  const parts: string[] = []
  for (const line of (e.message || '').split('\n').map((l) => l.trim()).filter(Boolean)) {
    // the first line gets the name of the error, unless Dexie already started it with that name ("QuotaExceededError The quota ...")
    const named = line.startsWith(e.name) && /^[:\s]/.test(line.slice(e.name.length))
    const part = parts.length ? line : `${e.name}: ${named ? line.slice(e.name.length).replace(/^[:\s]+/, '') : line}`
    if (!parts.includes(part)) parts.push(part)
  }
  return parts.length ? parts.join(' · ') : e.name
}
