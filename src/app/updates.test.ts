import { describe, expect, it, vi } from 'vitest'
import { checkForUpdateOnReturn } from './updates'

const fakeDoc = (visibilityState: DocumentVisibilityState) => Object.assign(new EventTarget(), { visibilityState })

describe('asking for a newer version when the app comes back to the screen', () => {
  it('asks when the page becomes visible, not when it is hidden', () => {
    const doc = fakeDoc('hidden')
    const update = vi.fn(() => Promise.resolve())
    checkForUpdateOnReturn({ update }, doc)
    expect(update).not.toHaveBeenCalled() // registering the app already checks once on its own
    doc.dispatchEvent(new Event('visibilitychange'))
    expect(update).not.toHaveBeenCalled()
    doc.visibilityState = 'visible'
    doc.dispatchEvent(new Event('visibilitychange'))
    doc.dispatchEvent(new Event('visibilitychange'))
    expect(update).toHaveBeenCalledTimes(2)
  })

  it('a check that fails (no connection) is not an error of the app', async () => {
    const doc = fakeDoc('visible')
    const update = vi.fn(() => Promise.reject(new TypeError('Failed to update a ServiceWorker')))
    const unhandled: unknown[] = []
    const on = (e: unknown) => { unhandled.push(e) }
    process.on('unhandledRejection', on)
    checkForUpdateOnReturn({ update }, doc)
    doc.dispatchEvent(new Event('visibilitychange'))
    await new Promise((r) => setTimeout(r, 20))
    process.off('unhandledRejection', on)
    expect(update).toHaveBeenCalledTimes(1)
    expect(unhandled).toEqual([])
  })

  it('stops asking when told to', () => {
    const doc = fakeDoc('visible')
    const update = vi.fn(() => Promise.resolve())
    checkForUpdateOnReturn({ update }, doc)()
    doc.dispatchEvent(new Event('visibilitychange'))
    expect(update).not.toHaveBeenCalled()
  })
})
