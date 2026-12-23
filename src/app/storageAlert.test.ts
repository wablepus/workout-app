import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '../db/db'
import { storageAlert, watchUnhandledStorageFailures } from './storageAlert'

// what the browser (and Dexie, for its own promises) dispatches when nobody handled a rejection
const rejection = (reason: unknown) => Object.assign(new Event('unhandledrejection'), { reason })

describe('a storage failure that no screen reported', () => {
  beforeEach(() => storageAlert.clear())

  it('a rejected write nobody waited for raises the alert', () => {
    const target = new EventTarget()
    const stop = watchUnhandledStorageFailures(target)
    target.dispatchEvent(rejection(new Dexie.OpenFailedError('Internal error opening backing store')))
    expect(storageAlert.get()).toEqual({ kind: 'failed', detail: 'OpenFailedError: Internal error opening backing store' })
    stop()
  })

  it('a full storage is named as such', () => {
    const target = new EventTarget()
    const stop = watchUnhandledStorageFailures(target)
    target.dispatchEvent(rejection(new Dexie.AbortError('Transaction aborted', new DOMException('q', 'QuotaExceededError'))))
    expect(storageAlert.get()?.kind).toBe('full')
    stop()
  })

  it('other rejections are left alone: they are not about stored data', () => {
    const target = new EventTarget()
    const stop = watchUnhandledStorageFailures(target)
    for (const e of [new TypeError('x is undefined'), new DOMException('Share canceled', 'AbortError'), new Error('boom'), undefined]) target.dispatchEvent(rejection(e))
    expect(storageAlert.get()).toBeNull()
    stop()
  })

  it('whoever shows the alert hears about it and about its closing', () => {
    const heard = vi.fn()
    const off = storageAlert.subscribe(heard)
    expect(storageAlert.report(new Dexie.QuotaExceededError('full'))).toBe(true)
    expect(heard).toHaveBeenCalledTimes(1)
    storageAlert.clear()
    expect(heard).toHaveBeenCalledTimes(2)
    expect(storageAlert.get()).toBeNull()
    storageAlert.clear() // nothing to close: nobody is told again
    expect(heard).toHaveBeenCalledTimes(2)
    off()
    storageAlert.report(new Dexie.QuotaExceededError('full'))
    expect(heard).toHaveBeenCalledTimes(2)
  })

  it('reporting something that is not a storage failure changes nothing', () => {
    expect(storageAlert.report(new Error('boom'))).toBe(false)
    expect(storageAlert.get()).toBeNull()
  })

  it('stops listening when asked', () => {
    const target = new EventTarget()
    watchUnhandledStorageFailures(target)()
    target.dispatchEvent(rejection(new Dexie.QuotaExceededError('full')))
    expect(storageAlert.get()).toBeNull()
  })

  it('goes quiet once the whole screen says that the stored data cannot be reached', () => {
    const heard = vi.fn()
    const off = storageAlert.subscribe(heard)
    storageAlert.report(new Dexie.QuotaExceededError('full'))
    storageAlert.silence()
    expect(storageAlert.get()).toBeNull() // the alert that was up is taken down
    expect(heard).toHaveBeenCalledTimes(2)
    // every query fails from now on; the screen already says so, and "the last change may be lost" would be wrong
    expect(storageAlert.report(new Dexie.DatabaseClosedError())).toBe(false)
    expect(storageAlert.get()).toBeNull()
    expect(heard).toHaveBeenCalledTimes(2)
    off()
    storageAlert.silence(false)
    expect(storageAlert.report(new Dexie.DatabaseClosedError())).toBe(true)
  })
})

// Dexie has a promise of its own. A rejected one that nobody handles never becomes an event of the browser: Dexie hands it to a hook
// of its root scope, which does nothing by default. Most writes started without waiting are exactly that. These tests run the real
// Dexie, so they fail when a new version stops calling the hook the app relies on.
describe('a write of Dexie that nobody waited for', () => {
  beforeEach(async () => { storageAlert.clear(); await db.delete(); await db.open() })
  const settle = () => new Promise((r) => setTimeout(r, 30))
  const refused = () => db.settings.add({ key: 'theme', value: 'light' }) // a second row of the same key

  it('raises the alert, although no event of the browser ever comes', async () => {
    const browser = new EventTarget()
    const events = vi.fn()
    browser.addEventListener('unhandledrejection', events)
    const stop = watchUnhandledStorageFailures(browser)
    await db.settings.add({ key: 'theme', value: 'dark' })
    void refused()
    await settle()
    expect(events).not.toHaveBeenCalled()
    expect(storageAlert.get()?.kind).toBe('failed')
    expect(storageAlert.get()?.detail).toMatch(/^ConstraintError/)
    stop()
  })

  it('a write somebody waits for is theirs to report', async () => {
    const stop = watchUnhandledStorageFailures(new EventTarget())
    await db.settings.add({ key: 'theme', value: 'dark' })
    await refused().catch(() => {})
    const guarded = async () => { try { await refused(); return 'saved' } catch { return 'told the person' } }
    expect(await guarded()).toBe('told the person')
    // one transaction with a refused write inside: the caller hears of it once, from the transaction
    const whole = await db.transaction('rw', db.settings, async () => { await refused() }).then(() => 'saved', () => 'told the person')
    expect(whole).toBe('told the person')
    await settle()
    expect(storageAlert.get()).toBeNull()
    stop()
  })

  it('a write that succeeds says nothing', async () => {
    const stop = watchUnhandledStorageFailures(new EventTarget())
    void db.settings.put({ key: 'theme', value: 'dark' })
    await settle()
    expect(storageAlert.get()).toBeNull()
    expect((await db.settings.get('theme'))?.value).toBe('dark')
    stop()
  })

  it('after stopping, Dexie is left as it was', async () => {
    watchUnhandledStorageFailures(new EventTarget())()
    await db.settings.add({ key: 'theme', value: 'dark' })
    void refused()
    await settle()
    expect(storageAlert.get()).toBeNull()
  })
})
