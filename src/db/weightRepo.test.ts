// Weigh-ins: one entry per day, the list for the trend and the undo of a delete.
import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { todayStr } from '../core/text'
import { db } from './db'
import { deleteWeight, loadWeighIns, restoreWeight, saveWeight } from './weightRepo'

beforeEach(async () => { await db.delete(); await db.open() })

describe('weight entries', () => {
  it('one entry per day: a second save of the same day updates the row', async () => {
    await saveWeight(95, '2026-12-20')
    await saveWeight(95.4, '2026-12-20')
    const rows = await loadWeighIns()
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ date: '2026-12-20', kg: 95.4 })
  })
  it('another day adds a row and the list is ascending by date', async () => {
    await saveWeight(95.4, '2026-12-20')
    await saveWeight(94.8, '2026-12-18')
    await saveWeight(95.1, '2026-12-19')
    expect((await loadWeighIns()).map((w) => w.date)).toEqual(['2026-12-18', '2026-12-19', '2026-12-20'])
  })
  it('the date defaults to today (local day)', async () => {
    await saveWeight(90)
    expect((await loadWeighIns())[0].date).toBe(todayStr())
  })
  it('an update keeps the id and refreshes updatedAt', async () => {
    await saveWeight(95, '2026-12-20')
    const first = (await loadWeighIns())[0]
    await new Promise((r) => setTimeout(r, 5))
    await saveWeight(95.4, '2026-12-20')
    const second = (await loadWeighIns())[0]
    expect(second.id).toBe(first.id)
    expect(second.updatedAt > first.updatedAt).toBe(true)
  })
  it('deleteWeight removes the entry', async () => {
    await saveWeight(95, '2026-12-20')
    await deleteWeight((await loadWeighIns())[0].id)
    expect(await loadWeighIns()).toEqual([])
  })
})

describe('restoring a deleted weigh-in', () => {
  it('puts the entry back', async () => {
    await saveWeight(95, '2026-12-20')
    const [row] = await loadWeighIns()
    await deleteWeight(row.id)
    await restoreWeight(row)
    expect(await loadWeighIns()).toEqual([expect.objectContaining({ id: row.id, date: '2026-12-20', kg: 95 })])
  })
  it('keeps one entry per day when the day got a new entry in the meantime', async () => {
    await saveWeight(95, '2026-12-20')
    const [row] = await loadWeighIns()
    await deleteWeight(row.id)
    await saveWeight(96, '2026-12-20')
    await restoreWeight(row)
    const rows = await loadWeighIns()
    expect(rows).toHaveLength(1)
    expect(rows[0].kg).toBe(95)
  })
})

describe('a weigh-in that replaces the one of the same day', () => {
  it('saving returns the entry it replaced, and nothing for the first entry of a day', async () => {
    expect(await saveWeight(82, '2026-12-20')).toBeNull()
    const replaced = await saveWeight(28.5, '2026-12-20')
    expect(replaced).toMatchObject({ date: '2026-12-20', kg: 82 })
    expect(await saveWeight(81.6, '2026-12-21')).toBeNull()
  })
  it('the replaced entry can be put back, so a typo does not cost the first value', async () => {
    await saveWeight(82, '2026-12-20')
    const replaced = await saveWeight(28.5, '2026-12-20')
    await restoreWeight(replaced!)
    const rows = await loadWeighIns()
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ date: '2026-12-20', kg: 82 })
  })
})
