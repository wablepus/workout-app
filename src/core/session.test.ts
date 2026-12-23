import { describe, expect, it } from 'vitest'
import { HOLD_IDLE, STALE_HOURS, activeMs, cancelHold, logLocked, chainedNext, exerciseAfterSet, exerciseStep, isStale, needsLoadChoice, nextInBlock, nextTarget, planPosition, prefillFor, progressOf, restAfter, roundRestSec, showsLastTime, startHold, supersetBadge, supersetLetters, tickHold } from './session'
import { fmtRir, setSummary } from './text'
import { nearbyOptions } from './weights'
import type { SessionExercise, SetLog } from './types'

const item = (id: string, order: number, sets: number, extra: Partial<SessionExercise> = {}, restSec = 90): SessionExercise => ({
  id, sessionId: 's', order, exerciseId: id, exerciseNameSk: id, slotKey: id, priority: 1, role: 'main', status: 'planned',
  prescription: { sets, baseSets: sets, reps: [8, 12], rir: [1, 2], restSec, loadKg: null, implementsCount: null }, ...extra,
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

describe('what the main button does for the exercise on screen', () => {
  const items = [item('a', 0, 2), item('b', 1, 2), item('c', 2, 1)]
  const doneA = [log('a', 1), log('a', 2)]
  it('logs a set while prescribed sets are left', () => {
    expect(exerciseStep(items[0], items, [])).toEqual({ kind: 'log' })
    expect(exerciseStep(items[0], items, [log('a', 1)])).toEqual({ kind: 'log' })
  })
  it('leads to the first open exercise in plan order once the prescription is logged', () => {
    expect(exerciseStep(items[0], items, doneA)).toEqual({ kind: 'next', item: items[1] })
    // an exercise done ahead of the plan leads back to the first one that still has a set
    expect(exerciseStep(items[2], items, [log('c', 1)])).toEqual({ kind: 'next', item: items[0] })
    expect(exerciseStep(items[0], items, [...doneA, log('a', 3)])).toEqual({ kind: 'next', item: items[1] })
  })
  it('skipped and swapped exercises are not offered as the next one', () => {
    const it2 = [item('a', 0, 1), item('b', 1, 2, { status: 'skipped' }), item('x', 1.01, 2, { status: 'swapped' }), item('c', 2, 1)]
    expect(exerciseStep(it2[0], it2, [log('a', 1)])).toEqual({ kind: 'next', item: it2[3] })
  })
  it('offers to finish the workout when no exercise has a set left', () => {
    expect(exerciseStep(items[0], items, [...doneA, log('b', 1), log('b', 2), log('c', 1)])).toEqual({ kind: 'finish' })
  })
  it('one more set than prescribed is logged only when asked for', () => {
    expect(exerciseStep(items[0], items, doneA, true)).toEqual({ kind: 'log' })
    expect(exerciseStep(items[0], items, doneA, false).kind).toBe('next')
  })
  it('a corrective item keeps logging', () => {
    const corr = [item('k', 0, 1, { isCorrective: true }), item('a', 1, 1)]
    expect(exerciseStep(corr[0], corr, [log('k', 1)])).toEqual({ kind: 'log' })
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

describe('rest after a superset round matches the preview', () => {
  // main exercise with a long rest paired with a core exercise with a short one (the preview shows the longest rest of the block)
  const items = [item('a', 0, 2, { supersetGroup: 'A' }, 120), item('b', 1, 2, { supersetGroup: 'A' }, 60), item('c', 2, 2)]
  const previewRest = roundRestSec(items.slice(0, 2).map((i) => i.prescription))
  it('the round rest is the longest rest in the block', () => {
    expect(previewRest).toBe(120)
  })
  it('rest after the last exercise of a round equals the rest shown in the preview', () => {
    expect(restAfter('a', items, [])).toBe(0)
    expect(restAfter('b', items, [log('a', 1)])).toBe(previewRest)
  })
})

describe('no rest after the last set of the workout', () => {
  it('the last set of the whole workout starts no rest, earlier sets do', () => {
    const items = [item('a', 0, 1), item('b', 1, 2)]
    expect(restAfter('a', items, [])).toBe(90)
    expect(restAfter('b', items, [log('a', 1)])).toBe(90)
    expect(restAfter('b', items, [log('a', 1), log('b', 1)])).toBe(0)
  })
  it('an extra set beyond the prescription keeps the rest while other exercises remain', () => {
    const items = [item('a', 0, 1), item('b', 1, 1)]
    expect(restAfter('a', items, [log('a', 1)])).toBe(90)
  })
  it('skipped exercises do not count as remaining work', () => {
    const items = [item('a', 0, 1), item('b', 1, 2, { status: 'skipped' })]
    expect(restAfter('a', items, [])).toBe(0)
  })
})

describe('superset flow', () => {
  const items = [item('a', 0, 2, { supersetGroup: 'A' }), item('b', 1, 2, { supersetGroup: 'A' }), item('c', 2, 1)]
  it('after A1 the next exercise comes right away, after A2 there is a rest', () => {
    expect(chainedNext('a', items, [])?.id).toBe('b')
    expect(chainedNext('b', items, [log('a', 1)])).toBeNull()
    expect(chainedNext('c', items, [])).toBeNull()
  })
  it('badges follow the order in the superset and a replacement keeps the place of the swapped row', () => {
    const swapped = [item('a', 0, 2, { supersetGroup: 'A', status: 'swapped' }), item('x', 0.01, 2, { supersetGroup: 'A' }), item('b', 1, 2, { supersetGroup: 'A' })]
    expect(supersetBadge(items, items[0])).toBe('A1')
    expect(supersetBadge(items, items[1])).toBe('A2')
    expect(supersetBadge(items, items[2])).toBeNull()
    expect(supersetBadge(swapped, swapped[1])).toBe('A1')
    expect(supersetBadge(swapped, swapped[2])).toBe('A2')
  })
  it('letters are given to blocks with more than one exercise, in plan order', () => {
    expect(supersetLetters([{ items: [1] }, { items: [1, 2] }, { items: [1] }, { items: [1, 2] }])).toEqual([null, 'A', null, 'B'])
  })
})

describe('exercise counter in the header', () => {
  it('a skipped exercise keeps its place and a swap does not change the count', () => {
    const items = [item('a', 0, 2), item('b', 1, 2, { status: 'swapped' }), item('x', 1.01, 2, { status: 'skipped' }), item('c', 2, 2)]
    expect(planPosition(items, 'c')).toEqual({ at: 3, total: 3 })
    expect(planPosition(items, 'a')).toEqual({ at: 1, total: 3 })
  })
  it('the corrective block counts as one position', () => {
    const corr = (id: string, order: number) => item(id, order, 1, { isCorrective: true })
    const items = [item('a', 0, 2), item('b', 1, 2), corr('k1', 2), corr('k2', 3), corr('k3', 4), corr('k4', 5)]
    expect(planPosition(items, 'k3')).toEqual({ at: 3, total: 3 })
    expect(planPosition(items, 'b')).toEqual({ at: 2, total: 3 })
  })
  it('no active exercise gives position 0', () => {
    expect(planPosition([item('a', 0, 1)], null)).toEqual({ at: 0, total: 1 })
  })
})

describe('set summary on the main button', () => {
  it('load and reps, reps only, hold, with the reserve (RIR)', () => {
    expect(setSummary({ loadKg: 102.5, reps: 6, holdSec: null })).toBe('102,5 kg × 6')
    expect(setSummary({ loadKg: null, reps: 12, holdSec: null })).toBe('12 opak.')
    expect(setSummary({ loadKg: null, reps: null, holdSec: 30 })).toBe('30 s')
    expect(setSummary({ loadKg: 20, reps: 8, holdSec: null, rir: 4 })).toBe('20 kg × 8 · rezerva 4+')
    expect(fmtRir(2)).toBe('2')
  })
})

describe('weights around the current one', () => {
  const opts = Array.from({ length: 20 }, (_, i) => 20 + i * 2.5)
  it('keeps the window size near the ends and centres it on the value', () => {
    expect(nearbyOptions(opts, 30, 2)).toEqual([25, 27.5, 30, 32.5, 35])
    expect(nearbyOptions(opts, 20, 2)).toEqual([20, 22.5, 25, 27.5, 30])
    expect(nearbyOptions(opts, opts[19], 2)).toEqual(opts.slice(15))
  })
  it('a value that is not available centres on the nearest load; a short list is returned whole', () => {
    expect(nearbyOptions(opts, 31, 1)).toEqual([27.5, 30, 32.5])
    expect(nearbyOptions([null, 3, 5.5], 5.5, 4)).toEqual([null, 3, 5.5])
    expect(nearbyOptions<number | null>([null, 2.5, 5, 7.5, 10], null, 1)).toEqual([null, 2.5, 5])
  })
})

describe('standalone corrective block, "Minule" and the interval hold timer', () => {
  const corr = (id: string, order: number) => item(id, order, 1, { isCorrective: true })
  it('a standalone corrective block counts its exercises one by one', () => {
    const items = [corr('k1', 0), corr('k2', 1), corr('k3', 2)]
    expect(planPosition(items, 'k2')).toEqual({ at: 2, total: 3 })
  })
  it('"Minule" only for reps of the main part (not a corrective item, not a hold)', () => {
    expect(showsLastTime(item('a', 0, 3))).toBe(true)
    expect(showsLastTime(corr('k', 0))).toBe(false)
    expect(showsLastTime(item('h', 0, 3, { prescription: { sets: 3, hold: [20, 60], rir: null, restSec: 60, loadKg: null, implementsCount: null } }))).toBe(false)
  })
  it('holds run one by one: each starts on a tap and counts when its time is up', () => {
    let r = startHold(HOLD_IDLE, 2, 6, 1000)
    expect(r).toEqual({ done: 0, endAt: 7000 })
    expect(startHold(r, 2, 6, 2000)).toBe(r) // a running hold is not restarted
    expect(tickHold(r, 6999)).toEqual({ run: r, ended: false })
    let t = tickHold(r, 7000)
    expect(t).toEqual({ run: { done: 1, endAt: null }, ended: true })
    expect(tickHold(t.run, 9000).ended).toBe(false) // no pause is timed: the next hold waits for a tap
    r = startHold(t.run, 2, 6, 9000)
    expect(cancelHold(r)).toEqual({ done: 1, endAt: null }) // a cancelled hold does not count
    t = tickHold(r, 15000)
    expect(t.run).toEqual({ done: 2, endAt: null })
    expect(startHold(t.run, 2, 6, 16000)).toBe(t.run) // all done
  })
})

describe('first weight of an exercise with an external load', () => {
  const rx = item('a', 0, 3).prescription
  const input = { rx, lastInSession: null, setIndex: 0, options: [5, 7.5, 10], includeBodyweight: false }
  const external = { loadType: 'external' as const }
  it('must be chosen when nothing is known about the load', () => {
    expect(needsLoadChoice(external, input)).toBe(true)
    expect(needsLoadChoice(external, { ...input, lastLoadKg: null, suggestedLoad: null })).toBe(true)
  })
  it('is known from the prescription, the suggestion, the previous workout or a set of this workout', () => {
    expect(needsLoadChoice(external, { ...input, rx: { ...rx, loadKg: 7.5 } })).toBe(false)
    expect(needsLoadChoice(external, { ...input, suggestedLoad: 7.5 })).toBe(false)
    expect(needsLoadChoice(external, { ...input, lastLoadKg: 7.5 })).toBe(false)
    expect(needsLoadChoice(external, { ...input, lastInSession: { loadKg: 7.5, reps: 10, holdSec: null }, setIndex: 1 })).toBe(false)
  })
  it('is settled by an explicit choice, which the prefill then keeps (also after an undone first set)', () => {
    expect(needsLoadChoice(external, { ...input, chosenLoad: 5, loadChosen: true })).toBe(false)
    expect(prefillFor({ ...input, chosenLoad: 10 }).load).toBe(10)
    expect(prefillFor({ ...input, suggestedLoad: 7.5, chosenLoad: 10 }).load).toBe(7.5)
  })
  it('is not asked for without weights to choose from, nor for load types whose default is no load', () => {
    expect(needsLoadChoice(external, { ...input, options: [] })).toBe(false)
    // a pure bodyweight exercise with an optional backpack, isometrics and mobility
    for (const loadType of ['bodyweight', 'isometric', 'mobility'] as const) {
      expect(needsLoadChoice({ loadType }, { ...input, options: [null, 5, 7.5], includeBodyweight: true })).toBe(false)
    }
  })
})

describe('first weight of an exercise that can be done with a weight or without one', () => {
  const rx = item('a', 0, 3).prescription
  const optional = { loadType: 'bodyweight_plus_external' as const }
  const input = { rx, lastInSession: null, setIndex: 0, options: [null, 5, 7.5], includeBodyweight: true }
  it('must be chosen when the exercise has no history, suggestion or choice', () => {
    expect(needsLoadChoice(optional, input)).toBe(true)
    expect(needsLoadChoice(optional, { ...input, lastLoadKg: null, lastReps: [], suggestedLoad: null })).toBe(true)
  })
  it('is known from the prescription, the suggestion or the previous workout, also when that one was done without a load', () => {
    expect(needsLoadChoice(optional, { ...input, rx: { ...rx, loadKg: 5 } })).toBe(false)
    expect(needsLoadChoice(optional, { ...input, suggestedLoad: 5 })).toBe(false)
    expect(needsLoadChoice(optional, { ...input, lastLoadKg: 7.5, lastReps: [10, 9] })).toBe(false)
    expect(needsLoadChoice(optional, { ...input, lastLoadKg: null, lastReps: [12, 12] })).toBe(false)
  })
  it('is settled by a set of this workout or by a choice, "no load" included', () => {
    expect(needsLoadChoice(optional, { ...input, lastInSession: { loadKg: null, reps: 12, holdSec: null }, setIndex: 1 })).toBe(false)
    expect(needsLoadChoice(optional, { ...input, chosenLoad: null, loadChosen: true })).toBe(false)
    expect(needsLoadChoice(optional, { ...input, chosenLoad: 5, loadChosen: true })).toBe(false)
    expect(prefillFor({ ...input, chosenLoad: null, loadChosen: true }).load).toBeNull()
    expect(prefillFor({ ...input, chosenLoad: 5, loadChosen: true }).load).toBe(5)
  })
  it('is not asked for when the location has no weights for it', () => {
    expect(needsLoadChoice(optional, { ...input, options: [null] })).toBe(false)
    expect(needsLoadChoice(optional, { ...input, options: [] })).toBe(false)
  })
})

describe('the exercise the screen moves to after a logged set', () => {
  const items = [item('a', 0, 2), item('b', 1, 2), item('c', 2, 1)]
  it('stays while the exercise has sets left and follows the plan order after its last set', () => {
    expect(exerciseAfterSet(items[0], null, items, [log('a', 1)])).toBeNull()
    expect(exerciseAfterSet(items[0], null, items, [log('a', 1), log('a', 2)])?.id).toBe('b')
  })
  it('returns to the first unfinished exercise after an exercise done ahead of the plan', () => {
    expect(exerciseAfterSet(items[2], 'c', items, [log('a', 1), log('c', 1)])?.id).toBe('a')
  })
  it('stays in the block of a selected exercise while the block has a set to do', () => {
    const sup = [item('a', 0, 2), item('b', 1, 2, { supersetGroup: 'A' }), item('c', 2, 2, { supersetGroup: 'A' })]
    expect(exerciseAfterSet(sup[1], 'b', sup, [log('b', 1)])?.id).toBe('c')
    expect(exerciseAfterSet(sup[2], 'c', sup, [log('b', 1), log('c', 1)])?.id).toBe('b')
    expect(exerciseAfterSet(sup[2], 'c', sup, [log('b', 1), log('c', 1), log('b', 2), log('c', 2)])?.id).toBe('a')
  })
  it('names nothing after the last set of the workout and leaves out skipped exercises', () => {
    expect(exerciseAfterSet(items[2], null, items, [log('a', 1), log('a', 2), log('b', 1), log('b', 2), log('c', 1)])).toBeNull()
    const skipped = [item('a', 0, 1), item('b', 1, 2, { status: 'skipped' }), item('c', 2, 1)]
    expect(exerciseAfterSet(skipped[0], null, skipped, [log('a', 1)])?.id).toBe('c')
  })
})

describe('a forgotten workout', () => {
  const at = (iso: string) => new Date(iso).getTime()
  it('is one whose last set is at least the limit of hours old', () => {
    expect(STALE_HOURS).toBe(3)
    expect(isStale('2026-12-10T10:00:00Z', at('2026-12-10T12:59:59Z'))).toBe(false)
    expect(isStale('2026-12-10T10:00:00Z', at('2026-12-10T13:00:00Z'))).toBe(true)
    expect(isStale('2026-12-10T10:00:00Z', at('2026-12-11T08:00:00Z'))).toBe(true)
  })
})

describe('the time a workout was really open', () => {
  const at = (hm: string) => new Date(`2026-12-10T${hm}:00Z`).getTime()
  const MIN = 60000
  it('is the time since the start for a workout that was never closed', () => {
    expect(activeMs({ startedAt: '2026-12-10T09:00:00Z' }, at('10:00'))).toBe(60 * MIN)
  })
  it('leaves out the hours a finished workout stayed closed before it was opened again', () => {
    const s = { startedAt: '2026-12-10T09:00:00Z', pauses: [{ from: '2026-12-10T10:00:00Z', to: '2026-12-10T19:00:00Z' }] }
    expect(activeMs(s, at('19:10'))).toBe(70 * MIN)
  })
  it('counts a pause only up to the moment asked about (closing at a set logged before the pause)', () => {
    const s = { startedAt: '2026-12-10T09:00:00Z', pauses: [{ from: '2026-12-10T10:00:00Z', to: '2026-12-10T19:00:00Z' }] }
    expect(activeMs(s, at('09:50'))).toBe(50 * MIN)
    expect(activeMs(s, at('12:00'))).toBe(60 * MIN) // a moment inside the pause: the clock stood still at the first end
  })
  it('adds up several pauses and never goes below zero', () => {
    const s = { startedAt: '2026-12-10T09:00:00Z', pauses: [{ from: '2026-12-10T09:30:00Z', to: '2026-12-10T10:00:00Z' }, { from: '2026-12-10T10:20:00Z', to: '2026-12-10T11:00:00Z' }] }
    expect(activeMs(s, at('11:15'))).toBe(65 * MIN) // 30 + 20 + 15
    expect(activeMs(s, at('08:00'))).toBe(0)
  })
})

describe('the first weight of an exercise is chosen by the rule that names the top of the rep range', () => {
  const rx = { sets: 3, reps: [8, 12] as [number, number], rir: [1, 2] as [number, number], restSec: 90, loadKg: null, implementsCount: 2 as const }
  const base = { rx, lastInSession: null, setIndex: 0, options: [3, 5.5, 8, 10.5], includeBodyweight: false }
  const external = { loadType: 'external' as const }
  it('the reps start at that top, before the weight is chosen and after it', () => {
    expect(prefillFor(base, external).reps).toBe(12)
    expect(prefillFor({ ...base, chosenLoad: 8, loadChosen: true }, external).reps).toBe(12)
  })
  it('a weight the app knows (a suggestion, the previous workout, a set of this workout) keeps the reps it had', () => {
    expect(prefillFor({ ...base, suggestedLoad: 10.5, lastLoadKg: 8, lastReps: [12, 12, 12] }, external).reps).toBe(8) // a heavier weight: the bottom of the range
    expect(prefillFor({ ...base, suggestedLoad: 8, lastLoadKg: 8, lastReps: [11, 10, 9] }, external).reps).toBe(11)
    expect(prefillFor({ ...base, lastInSession: { loadKg: 8, reps: 9, holdSec: null }, setIndex: 1, chosenLoad: 8, loadChosen: true }, external).reps).toBe(9)
  })
  it('an exercise without a first-weight rule (bodyweight, no weights at the location) keeps the bottom of the range', () => {
    expect(prefillFor({ ...base, options: [null, 5], includeBodyweight: true }, { loadType: 'bodyweight' }).reps).toBe(8)
    expect(prefillFor({ ...base, options: [] }, external).reps).toBe(8)
  })
  it('an exercise that can be done with a weight or without one follows the same rule on its first use', () => {
    const optional = { loadType: 'bodyweight_plus_external' as const }
    const input = { ...base, options: [null, 5, 7.5], includeBodyweight: true }
    expect(prefillFor({ ...input, chosenLoad: null, loadChosen: true }, optional).reps).toBe(12)
    expect(prefillFor({ ...input, lastLoadKg: null, lastReps: [10, 9] }, optional).reps).toBe(10) // done before without a load: its own reps
  })
})

describe('taps on the main button right after it logged something', () => {
  const t = 1_000_000
  it('a second tap one second after a logged set is ignored (the screen may have moved to another exercise), three seconds after it it logs', () => {
    expect(logLocked(t, t + 300, false)).toBe(true)
    expect(logLocked(t, t + 1000, false)).toBe(true)
    expect(logLocked(t, t + 3000, false)).toBe(false)
  })
  it('the items of the corrective block can be ticked off one per second; only a double tap is ignored', () => {
    expect(logLocked(t, t + 300, true)).toBe(true)
    expect(logLocked(t, t + 1000, true)).toBe(false)
  })
})
