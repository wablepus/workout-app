import { describe, expect, it } from 'vitest'
import { nextInBlock, nextTarget, prefillFor, progressOf, restAfter } from './session'
import type { SessionExercise, SetLog } from './types'

const item = (id: string, order: number, sets: number, extra: Partial<SessionExercise> = {}): SessionExercise => ({
  id, sessionId: 's', order, exerciseId: id, exerciseNameSk: id, slotKey: id, priority: 1, role: 'main', status: 'planned',
  prescription: { sets, baseSets: sets, reps: [8, 12], rir: [1, 2], restSec: 90, loadKg: null, implementsCount: null }, ...extra,
})
const log = (seId: string, i: number): SetLog => ({ id: `${seId}-${i}`, sessionId: 's', sessionExerciseId: seId, exerciseId: seId, setIndex: i, kind: 'work', loadKg: null, reps: 10, holdSec: null, rir: null, completedAt: `2026-12-10T10:0${i}:00Z` })

describe('set order', () => {
  const items = [item('a', 0, 2), item('b', 1, 2, { supersetGroup: 'A' }), item('c', 2, 2, { supersetGroup: 'A' }), item('d', 3, 1)]
  it('first all of exercise a, then superset b/c in rounds', () => {
    expect(nextTarget(items, [])!.item.id).toBe('a')
    expect(nextTarget(items, [log('a', 1), log('a', 2)])!.item.id).toBe('b')
    expect(nextTarget(items, [log('a', 1), log('a', 2), log('b', 1)])!.item.id).toBe('c')
    expect(nextTarget(items, [log('a', 1), log('a', 2), log('b', 1), log('c', 1)])!.item.id).toBe('b')
  })
  it('rest in a superset comes only after the last exercise of the round', () => {
    expect(restAfter('b', items, [])).toBe(0)
    expect(restAfter('c', items, [log('b', 1)])).toBe(90)
    expect(restAfter('a', items, [])).toBe(90)
  })
  it('skipped and swapped items are left out', () => {
    const it2 = [item('a', 0, 1, { status: 'skipped' }), item('x', 0.01, 1, { status: 'swapped' }), item('d', 1, 1)]
    expect(nextTarget(it2, [])!.item.id).toBe('d')
  })
  it('manual selection: after a set it stays in the block of the selected exercise', () => {
    expect(nextInBlock('c', items, [log('c', 1)])!.item.id).toBe('b')
    expect(nextInBlock('d', items, [log('d', 1)])).toBeNull()
  })
})

describe('progress by exercise', () => {
  it('lists active exercises in plan order and counts sets of skipped exercises too', () => {
    const items = [item('a', 0, 3), item('b', 1, 2, { status: 'skipped' }), item('c', 2, 2)]
    const p = progressOf(items, [log('a', 1), log('a', 2), log('b', 1)])
    expect(p.list.map((x) => [x.item.id, x.done, x.total])).toEqual([['a', 2, 3], ['c', 0, 2]])
    expect(p.doneSets).toBe(3)
    expect(p.totalSets).toBe(3 + 2 + 1)
  })
  it('extra sets beyond the prescription raise the total', () => {
    const p = progressOf([item('a', 0, 1)], [log('a', 1), log('a', 2)])
    expect(p.totalSets).toBe(2)
  })
})

describe('prefill of the set inputs', () => {
  const rx = { sets: 3, reps: [8, 12] as [number, number], rir: [1, 2] as [number, number], restSec: 90, loadKg: null, implementsCount: 2 as const }
  const options = [3, 5.5, 8, 10.5]
  const base = { rx, lastInSession: null, setIndex: 0, options, includeBodyweight: false }
  it('the last set of this workout wins', () => {
    expect(prefillFor({ ...base, lastInSession: { loadKg: 8, reps: 11, holdSec: null }, suggestedLoad: 10.5, setIndex: 1 })).toEqual({ load: 8, reps: 11, hold: 30 })
  })
  it('the suggestion for this location comes before the previous load and is snapped to an available weight', () => {
    expect(prefillFor({ ...base, suggestedLoad: 9, lastLoadKg: 5.5 }).load).toBe(8)
  })
  it('reps of the previous workout only with the same load, otherwise the bottom of the range', () => {
    expect(prefillFor({ ...base, suggestedLoad: 8, lastLoadKg: 8, lastReps: [12, 11, 10], setIndex: 1 }).reps).toBe(11)
    expect(prefillFor({ ...base, suggestedLoad: 10.5, lastLoadKg: 8, lastReps: [12, 12, 12] }).reps).toBe(8)
  })
  it('bodyweight option and exercises without load', () => {
    expect(prefillFor({ ...base, options: [null, 2.5, 5], includeBodyweight: true }).load).toBeNull()
    expect(prefillFor({ ...base, options: [], lastReps: [15], lastLoadKg: null }).reps).toBe(15)
  })
  it('hold defaults to the middle of the prescribed range', () => {
    expect(prefillFor({ ...base, rx: { ...rx, reps: undefined, hold: [20, 40] }, options: [] }).hold).toBe(30)
  })
})
