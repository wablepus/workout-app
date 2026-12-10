import { describe, expect, it } from 'vitest'
import { nextInBlock, nextTarget, restAfter } from './session'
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
