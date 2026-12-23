import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { beforeEach, describe, expect, it } from 'vitest'
import { UserError } from '../core/errors'
import { db } from './db'
import { DatabaseUnreachable, storageDetail, storageFailure } from './storageErrors'

describe('which errors come from the browser storage', () => {
  beforeEach(async () => { await db.delete(); await db.open() })

  it('an error raised by Dexie is a storage failure', () => {
    expect(storageFailure(new Dexie.OpenFailedError('Internal error opening backing store'))).toBe('failed')
    expect(storageFailure(new Dexie.DatabaseClosedError())).toBe('failed')
    expect(storageFailure(new Dexie.VersionError('The requested version (20) is less than the existing version (30).'))).toBe('failed')
  })

  it('a write the database refuses is recognised as it really arrives', async () => {
    await db.settings.add({ key: 'theme', value: 'dark' })
    const e = await db.settings.add({ key: 'theme', value: 'light' }).catch((x: unknown) => x)
    expect(storageFailure(e)).toBe('failed')
  })

  it('a full storage is told apart, also when it is the cause inside another error', () => {
    expect(storageFailure(new Dexie.QuotaExceededError('full'))).toBe('full')
    expect(storageFailure(new DOMException('The quota has been exceeded.', 'QuotaExceededError'))).toBe('full')
    // a transaction that the browser aborted for lack of space arrives as an abort with the quota error inside
    expect(storageFailure(new Dexie.AbortError('Transaction aborted', new DOMException('q', 'QuotaExceededError')))).toBe('full')
    expect(storageFailure(new Dexie.BulkError('2 of 3 failed', { 0: new Dexie.QuotaExceededError('full') }))).toBe('full')
  })

  it('anything else is not a storage failure', () => {
    // a cancelled share and a refused wake lock are DOM errors too, and have nothing to do with stored data
    for (const e of [new UserError('Už máš rozpracovaný tréning.'), new TypeError('x is undefined'), new Error('boom'), new DOMException('Share canceled', 'AbortError'), new DOMException('denied', 'NotAllowedError'), 'boom', 0, null, undefined]) {
      expect(storageFailure(e), String(e)).toBeNull()
    }
  })

  it('a sentence of the app thrown inside a transaction stays what it is', async () => {
    const e = await db.transaction('rw', db.settings, async () => { throw new UserError('Už máš rozpracovaný tréning.') }).catch((x: unknown) => x)
    expect(e).toBeInstanceOf(UserError)
    expect(storageFailure(e)).toBeNull()
  })

  it('the detail names the error for whoever looks into it', () => {
    expect(storageDetail(new Dexie.OpenFailedError('Internal error opening backing store'))).toBe('OpenFailedError: Internal error opening backing store')
    expect(storageDetail(new DOMException('The quota has been exceeded.', 'QuotaExceededError'))).toBe('QuotaExceededError: The quota has been exceeded.')
    expect(storageDetail('boom')).toBe('boom')
  })

  it('a database that did not open is a storage failure whatever the browser called the cause', () => {
    // the app throws this itself when opening fails (app/context.tsx); the cause decides between "full" and "failed"
    expect(storageFailure(new DatabaseUnreachable(new Dexie.OpenFailedError('Internal error opening backing store')))).toBe('failed')
    expect(storageFailure(new DatabaseUnreachable(new DOMException('Internal error', 'UnknownError')))).toBe('failed')
    expect(storageFailure(new DatabaseUnreachable(new TypeError('indexedDB is undefined')))).toBe('failed')
    expect(storageFailure(new DatabaseUnreachable(new Dexie.QuotaExceededError('full')))).toBe('full')
    expect(storageDetail(new DatabaseUnreachable(new Dexie.OpenFailedError('Internal error opening backing store')))).toBe('OpenFailedError: Internal error opening backing store')
    expect(new DatabaseUnreachable('x')).toBeInstanceOf(Error)
  })

  it('the detail says each thing once: Dexie repeats the cause on a second line of its message', async () => {
    const quota = new DOMException('The quota has been exceeded.', 'QuotaExceededError')
    expect(storageDetail(new Dexie.QuotaExceededError(quota))).toBe('QuotaExceededError: The quota has been exceeded.')
    expect(storageDetail(new Dexie.AbortError('Transaction aborted', quota))).toBe('AbortError: Transaction aborted · QuotaExceededError: The quota has been exceeded.')
    await db.settings.add({ key: 'theme', value: 'dark' })
    const refused = await db.settings.add({ key: 'theme', value: 'light' }).catch((x: unknown) => x)
    expect(storageDetail(refused)).toMatch(/^ConstraintError: /)
    expect(storageDetail(refused)).not.toMatch(/\n/)
  })
})
