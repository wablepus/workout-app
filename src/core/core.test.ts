import { describe, expect, it, vi } from 'vitest'
import exercisesJson from '../../data/exercises.json'
import rulesJson from '../../data/rules.json'
import type { Exercise, ExercisePref, ExerciseState, Limitation, Rules, Rx } from './types'
import { defaultGym, defaultHome, defaultLimitations } from '../db/defaults'
import { dumbbellWeights, loadOptions, nextAvailable, plateLoadedWeights } from './weights'
import { alternativesFor, buildCorrective, buildPool, estimateSec, generate, inheritTimeCut, prescribe, wristNote, wristOverlay, type Focus, type GenInput } from './generator'
import { baseRange, epley, repsAtLoad, updateState, type UpdateArgs } from './progression'
import { fractionalSets, volumeStatus } from './volume'

const exercises = (exercisesJson as unknown as { exercises: Exercise[] }).exercises
const rules = rulesJson as unknown as Rules
const byId = new Map(exercises.map((e) => [e.id, e]))
const home = defaultHome(rules)
const gym = defaultGym()
// limitations are on in tests (by default they are off until the user turns them on)
const limits: Limitation[] = defaultLimitations().map((l) => ({ ...l, status: 'active' }))
const noPrefs: Record<string, ExercisePref> = {}

const input = (over: Partial<GenInput> = {}): GenInput => ({ exercises, rules, location: home, focus: 'upper', budgetMin: 30, warmupGeneral: true, corrective: false, limitations: limits, prefs: noPrefs, states: {}, history: [], now: new Date('2026-12-10T12:00:00Z'), ...over })
const ids = (w: ReturnType<typeof generate>) => w.blocks.flatMap((b) => b.items.map((i) => i.exerciseId))

describe('dumbbell weights (plate-loaded, plates loaded symmetrically)', () => {
  it('two dumbbells, 3 kg handle, 2x1.25 and 2x2.5 kg per dumbbell', () => {
    expect(plateLoadedWeights(3, [{ kg: 1.25, count: 4 }, { kg: 2.5, count: 4 }], 2, 2, 4)).toEqual([3, 5.5, 8, 10.5])
  })
  it('a single dumbbell gets all the plates', () => {
    expect(plateLoadedWeights(3, [{ kg: 1.25, count: 4 }, { kg: 2.5, count: 4 }], 2, 1, 4)).toEqual([3, 5.5, 8, 10.5, 13, 15.5, 18])
  })
  it('plates per side limit', () => {
    const w = plateLoadedWeights(3, [{ kg: 1.25, count: 4 }, { kg: 2.5, count: 4 }], 2, 1, 2)
    expect(Math.max(...w)).toBeLessThan(18)
  })
  it('two-dumbbell vs one-dumbbell exercise has different weights', () => {
    const two = exercises.find((e) => e.implements === 2 && e.equipment.required.includes('dumbbells') && e.tier === 'home')!
    const one = exercises.find((e) => e.implements === 1 && e.equipment.required.includes('dumbbells') && e.tier === 'home')!
    expect(Math.max(...loadOptions(two, home).weights!)).toBe(10.5)
    expect(Math.max(...loadOptions(one, home).weights!)).toBe(18)
  })
  it('nextAvailable returns only existing weights', () => {
    expect(nextAvailable([3, 5.5, 8, 10.5], 8)).toBe(10.5)
    expect(nextAvailable([3, 5.5, 8, 10.5], 10.5)).toBeNull()
    expect(dumbbellWeights(gym.equipment, 2)[0]).toBe(2.5)
  })
})

describe('exercise filter: equipment and wrist', () => {
  it('with an active wrist limitation, never a palms-on-floor exercise without a wrist-friendly variant', () => {
    for (const loc of [home, gym]) for (const p of buildPool(exercises, loc, limits, noPrefs, rules)) {
      if (p.ex.wrist.palmsOnFloor) {
        expect(p.ex.restrictions.some((r) => r.limitation === 'wrist_extension_load' && r.effect === 'modify')).toBe(true)
        expect(p.ex.wrist.handlesOk || p.ex.wrist.forearmsOk).toBe(true)
        expect(p.note, `${p.ex.id} must have a wrist note`).toBeTruthy()
      }
    }
  })
  it('a resolved wrist limitation does not affect the filter', () => {
    const resolved: Limitation[] = limits.map((l) => (l.code === 'wrist_extension_load' ? { ...l, status: 'resolved' } : l))
    expect(buildPool(exercises, home, resolved, noPrefs, rules).length).toBeGreaterThan(buildPool(exercises, home, limits, noPrefs, rules).length)
  })
  it('nothing that needs missing equipment is offered at home (pull-up bar, bench, machines)', () => {
    const forbidden = ['pullup_bar', 'bench_flat', 'bench_adjustable', 'barbell', 'cable', 'leg_press', 'dip_bars', 'bands']
    for (const p of buildPool(exercises, home, limits, noPrefs, rules)) {
      const sets = [p.ex.equipment.required, ...p.ex.equipment.alternatives]
      expect(sets.some((s) => s.every((t) => !forbidden.includes(t))), p.ex.id).toBe(true)
    }
  })
  it('banned exercises are never offered and favorites take precedence', () => {
    const w = generate(input())
    const first = ids(w)[0]
    const banned = { [first]: { exerciseId: first, favorite: false, banned: true, updatedAt: '' } }
    expect(ids(generate(input({ prefs: banned })))).not.toContain(first)
    const alt = w.blocks[0].items[0].alternatives[0]
    const fav = { [alt]: { exerciseId: alt, favorite: true, banned: false, updatedAt: '' } }
    expect(ids(generate(input({ prefs: fav })))).toContain(alt)
  })
})

describe('generator', () => {
  const focuses: Focus[] = ['full', 'upper', 'lower', 'push', 'pull', 'legs']
  it('estimated duration fits the time budget or there is a warning (all combinations)', () => {
    for (const loc of [home, gym]) for (const focus of focuses) for (const budget of [20, 30, 45, 60, 90, null]) {
      const w = generate(input({ location: loc, focus, budgetMin: budget }))
      if (budget != null && !w.warning) expect(w.estimateSec, `${loc.id}/${focus}/${budget}`).toBeLessThanOrEqual(budget * 60)
      expect(w.blocks.length).toBeGreaterThan(0)
    }
  })
  it('main exercises (priority 1) stay even at 20 minutes', () => {
    const w = generate(input({ focus: 'full', budgetMin: 20 }))
    expect(w.blocks.some((b) => b.items.some((i) => i.priority === 1))).toBe(true)
  })
  it('no exercise appears twice and each is available at the location', () => {
    const w = generate(input({ location: gym, focus: 'full', budgetMin: 60 }))
    const list = ids(w)
    expect(new Set(list).size).toBe(list.length)
    const pool = new Set(buildPool(exercises, gym, limits, noPrefs, rules).map((p) => p.ex.id))
    list.forEach((id) => expect(pool.has(id)).toBe(true))
  })
  it('the prescribed weight is always one of the available weights at the location', () => {
    const states: Record<string, ExerciseState> = {}
    for (const e of exercises.filter((x) => x.tier === 'home' && x.implements)) states[e.id] = { exerciseId: e.id, lastLoadKg: 9, lastReps: [10], repMin: 8, repMax: 12, sets: 3, lowStreak: 0, stallCount: 0, bestE1rm: null, bestLoadKg: null, bestReps: null, lastPerformedAt: '', nextSuggestion: null }
    const w = generate(input({ states, focus: 'full', budgetMin: null }))
    for (const it of w.blocks.flatMap((b) => b.items)) {
      const opt = loadOptions(byId.get(it.exerciseId)!, home)
      if (it.rx.loadKg != null) expect(opt.weights).toContain(it.rx.loadKg)
    }
  })
  it('at home the vertical pull is moved to the gym (notice and movedPatterns)', () => {
    const w = generate(input({ focus: 'full', budgetMin: null, history: [{ endedAt: '2026-12-08T10:00:00Z', locationId: 'home', templateId: 'FB-A', muscleSets: {}, items: [] }] }))
    expect(w.templateId).toBe('FB-B')
    expect(w.movedPatterns).toContain('vertical_pull')
    const g = generate(input({ location: gym, focus: 'full', budgetMin: null, carryOver: w.movedPatterns }))
    expect(g.blocks.some((b) => b.items.some((i) => byId.get(i.exerciseId)!.pattern === 'vertical_pull'))).toBe(true)
  })
  it('FB-A and FB-B alternate based on history', () => {
    expect(generate(input({ focus: 'full' })).templateId).toBe('FB-A')
    const h = { endedAt: '2026-12-01T10:00:00Z', locationId: 'home', templateId: 'FB-A', muscleSets: {}, items: [] }
    expect(generate(input({ focus: 'full', history: [h] })).templateId).toBe('FB-B')
  })
  it('recovery: a muscle trained < 48 h ago gets a note and a higher RIR', () => {
    const recent = { endedAt: '2026-12-10T06:00:00Z', locationId: 'gym', templateId: 'UP-A', muscleSets: { chest: 6, triceps: 3 }, items: [] }
    const w = generate(input({ location: gym, focus: 'push', budgetMin: null, history: [recent] }))
    const chest = w.blocks.flatMap((b) => b.items).find((i) => byId.get(i.exerciseId)!.primaryMuscles.includes('chest'))
    expect(chest, 'push workout has a chest exercise').toBeTruthy()
    expect(chest!.note ?? '').toContain('48 h')
  })
  it('supersets: never the same primary muscle', () => {
    for (const focus of focuses) for (const loc of [home, gym]) {
      const w = generate(input({ location: loc, focus, budgetMin: 20 }))
      for (const b of w.blocks.filter((x) => x.items.length === 2)) {
        const [a, c] = b.items.map((i) => byId.get(i.exerciseId)!)
        expect(a.primaryMuscles.some((m) => c.primaryMuscles.includes(m))).toBe(false)
      }
    }
  })
  it('selected muscles: exercises target the chosen muscle', () => {
    const w = generate(input({ focus: 'muscles', muscles: ['biceps'], budgetMin: null }))
    expect(w.blocks.length).toBeGreaterThan(0)
    for (const id of ids(w)) expect(byId.get(id)!.primaryMuscles).toContain('biceps')
  })
  it('corrective block for an unknown tilt type is core work without weight on the palms', () => {
    const w = generate(input({ corrective: true }))
    expect(w.corrective.map((c) => c.exerciseId)).toEqual(['supine-pelvic-tilt', 'gluteus-mostik', 'dead-bug', 'plank'])
    expect(estimateSec(w, rules)).toBeGreaterThan(0)
    expect(w.corrective.length).toBeGreaterThan(0)
  })
  it('substitutes are available and not already in the workout', () => {
    const w = generate(input({ focus: 'upper' }))
    const first = w.blocks[0].items[0]
    const alts = alternativesFor(first.exerciseId, input(), ids(w))
    expect(alts.length).toBeGreaterThan(0)
    alts.forEach((a) => expect(ids(w)).not.toContain(a.ex.id))
  })
})

describe('progression (double, with a load ceiling)', () => {
  const ex = exercises.find((e) => e.id === 'one-arm-dumbbell-row')!
  const mk = (load: number, reps: number[], rir = 1) => reps.map((r) => ({ loadKg: load, reps: r, holdSec: null, rir }))
  const run = (state: ExerciseState | undefined, sets: ReturnType<typeof mk>, target = { repMin: 6, repMax: 12, rirHigh: 3, sets: 3 }) => updateState({ exercise: ex, state, workSets: sets, location: home, rules, target, nowIso: '2026-12-10T10:00:00Z', isAvailable: () => true })

  it('unless all sets are at the top of the range, the weight stays', () => {
    const { state } = run(undefined, mk(8, [12, 12, 9]))
    expect(state.nextSuggestion?.loadKg).toBe(8)
  })
  it('big jump (8 -> 10.5 kg, +31 %): not yet at 12 reps, more reps first', () => {
    const { state } = run(undefined, mk(8, [12, 12, 12]))
    expect(state.nextSuggestion?.loadKg).toBe(8)
    expect(state.nextSuggestion?.repMax).toBeGreaterThan(12)
  })
  it('the suggested weight is always one of the available weights', () => {
    const w = loadOptions(ex, home).weights!
    let st: ExerciseState | undefined
    let load = w[0]
    for (let i = 0; i < 40; i++) {
      const t = st?.nextSuggestion ? { repMin: st.nextSuggestion.repMin, repMax: st.nextSuggestion.repMax, rirHigh: 3, sets: st.nextSuggestion.sets ?? 3 } : { repMin: 6, repMax: 12, rirHigh: 3, sets: 3 }
      const sets = mk(load, Array(t.sets).fill(t.repMax))
      st = run(st, sets, t).state
      const sug = st.nextSuggestion?.loadKg
      if (sug != null) { expect(w).toContain(sug); load = sug }
    }
  })
  it('load ceiling: at the heaviest weight and top of the range, a harder variant or more reps, never a higher weight', () => {
    const max = Math.max(...loadOptions(ex, home).weights!)
    const { state } = run(undefined, mk(max, [30, 30, 30]), { repMin: 6, repMax: 30, rirHigh: 3, sets: 3 })
    expect(state.nextSuggestion?.loadKg).toBe(max)
    expect(state.nextSuggestion?.note ?? state.nextSuggestion?.variantId).toBeTruthy()
  })
  it('after two weak workouts the weight drops one step', () => {
    let { state } = run(undefined, mk(10.5, [4, 4, 4]))
    state = run(state, mk(10.5, [4, 5, 4]), { repMin: 6, repMax: 12, rirHigh: 3, sets: 3 }).state
    expect(state.nextSuggestion?.loadKg).toBe(8)
  })
  it('record: a higher weight and e1RM are flagged', () => {
    const first = run(undefined, mk(8, [10, 10, 10]))
    const second = run(first.state, mk(10.5, [8, 8, 8]))
    expect(second.prs).toContain('load')
  })
  it('Epley', () => expect(epley(100, 10)).toBeCloseTo(133.33, 1))
})

describe('volume', () => {
  it('fractional counting: direct 1.0, indirect 0.5, isometrics do not count', () => {
    const press = byId.get('pushups')!
    const v = fractionalSets([{ exercise: press, rir: 1, kind: 'work' }, { exercise: press, rir: 1, kind: 'work' }, { exercise: press, rir: 5, kind: 'work' }, { exercise: press, rir: 0, kind: 'warmup' }], rules)
    expect(v.chest).toBe(2)
    expect(v.triceps).toBe(1)
    expect(volumeStatus(3, rules)).toBe('under_min')
    expect(volumeStatus(12, rules)).toBe('in_target')
  })
})

describe('fixes after code review', () => {
  const findEx = (id: string) => byId.get(id)!
  it('the wrist note is computed from the exercise (also after a swap or addition)', () => {
    const pushups = findEx('pushups')
    expect(wristNote(pushups, limits)).toBeTruthy()
    const resolved: Limitation[] = limits.map((l) => ({ ...l, status: 'resolved' }))
    expect(wristNote(pushups, resolved)).toBeNull()
    // the generator does not put it in the item note, the screens compute it themselves
    const w = generate(input({ focus: 'push', budgetMin: null }))
    for (const it of w.blocks.flatMap((b) => b.items)) expect(it.note ?? '').not.toContain('Zápästie')
  })
  it('dumbbells are not push-up handles: a location without handles does not offer palms-on-floor push-ups', () => {
    const noHandles = { ...home, id: 'x', equipment: home.equipment.filter((e) => e.token !== 'pushup_handles') }
    const pool = buildPool(exercises, noHandles, limits, noPrefs, rules)
    expect(pool.some((p) => p.ex.wrist.palmsOnFloor && p.ex.pattern === 'horizontal_push')).toBe(false)
  })
  it('once the wrist limitation is resolved, push-ups are offered without handles too (F-25)', () => {
    const noHandles = { ...home, id: 'x', equipment: home.equipment.filter((e) => e.token !== 'pushup_handles') }
    const resolved: Limitation[] = limits.map((l) => ({ ...l, status: 'resolved' }))
    expect(buildPool(exercises, noHandles, resolved, noPrefs, rules).some((p) => p.ex.id === 'pushups')).toBe(true)
  })
  it('quadruped kneeling (bird dog) only after confirmation', () => {
    expect(buildPool(exercises, home, limits, noPrefs, rules).some((p) => p.ex.id === 'bird-dog')).toBe(false)
    const ok: Limitation[] = limits.map((l) => (l.code === 'wrist_extension_load' ? { ...l, quadrupedOk: true } : l))
    expect(buildPool(exercises, home, ok, noPrefs, rules).some((p) => p.ex.id === 'bird-dog')).toBe(true)
  })
  it('pullover (grip change, no weight on the palms) stays on offer with a note', () => {
    const p = buildPool(exercises, home, limits, noPrefs, rules).find((x) => x.ex.id === 'straight-arm-dumbbell-pullover')
    expect(p).toBeTruthy()
    expect(p!.note).toBeTruthy()
  })
  it('control exercises (motor_control) have no RIR and do not go to failure', () => {
    const rx = prescribe(findEx('dead-bug'), home, undefined, rules)
    expect(rx.rir).toBeNull()
    expect(rx.reps).toEqual([8, 15])
  })
  it('shortening for time does not change baseSets (progression uses the original set count)', () => {
    const w = generate(input({ focus: 'full', budgetMin: 20 }))
    const cut = w.blocks.flatMap((b) => b.items).filter((i) => i.rx.sets < (i.rx.baseSets ?? i.rx.sets))
    expect(cut.length).toBeGreaterThan(0)
    // baseSets is the set count prescribed before the cut (no state, so the class default from prescribe)
    for (const i of w.blocks.flatMap((b) => b.items)) expect(i.rx.baseSets, i.exerciseId).toBe(prescribe(byId.get(i.exerciseId)!, home, undefined, rules).sets)
  })
  it('at 90 min or with no limit, main exercises get an extra set (at most 4)', () => {
    const w = generate(input({ location: gym, focus: 'full', budgetMin: null }))
    const main = w.blocks.flatMap((b) => b.items).filter((i) => i.priority === 1 && i.rx.reps)
    expect(main.every((i) => i.rx.sets === 4)).toBe(true)
  })
  it('never two heavy free-weight compound exercises in a superset', () => {
    for (const focus of ['full', 'lower', 'legs', 'upper'] as Focus[]) for (const budget of [20, 30]) {
      const w = generate(input({ location: gym, focus, budgetMin: budget }))
      for (const b of w.blocks.filter((x) => x.items.length === 2)) {
        const heavy = b.items.map((i) => byId.get(i.exerciseId)!).filter((e) => e.repProfile === 'compound_main' && (e.equipment.required.includes('barbell') || e.equipment.required.includes('trap_bar')))
        expect(heavy.length).toBeLessThan(2)
      }
    }
  })
  it('English pattern names are not shown in notices', () => {
    const w = generate(input({ focus: 'full', budgetMin: null, history: [{ endedAt: '2026-12-08T10:00:00Z', locationId: 'home', templateId: 'FB-A', muscleSets: {}, items: [] }] }))
    for (const m of w.moved) expect(m).not.toMatch(/[a-z]+_[a-z]+/)
  })
})

describe('progression after review', () => {
  const ex = exercises.find((e) => e.id === 'one-arm-dumbbell-row')!
  const mk = (load: number, reps: number[], rir = 1) => reps.map((r) => ({ loadKg: load, reps: r, holdSec: null, rir }))
  const run = (state: ExerciseState | undefined, sets: ReturnType<typeof mk>, target = { repMin: 8, repMax: 15, rirHigh: 2, sets: 3 }, isAvailable: (id: string) => boolean = () => true, location = home) =>
    updateState({ exercise: ex, state, workSets: sets, location, rules, target, nowIso: '2026-12-10T10:00:00Z', isAvailable })

  it('an incomplete exercise (1 of 3 sets) does not trigger an increase', () => {
    const { state } = run(undefined, mk(8, [15]))
    expect(state.nextSuggestion?.loadKg).toBe(8)
    expect(state.nextSuggestion?.repMax).toBe(15)
  })
  it('new jump rule: 8 -> 10.5 kg with a lower bound of 8 jumps at 20 reps', () => {
    expect(repsAtLoad(8, 20, 10.5)).toBeGreaterThanOrEqual(8)
    expect(repsAtLoad(8, 19, 10.5)).toBeLessThan(8)
    const { state } = run(undefined, mk(8, [20, 20, 20]), { repMin: 8, repMax: 20, rirHigh: 2, sets: 3 })
    expect(state.nextSuggestion?.loadKg).toBe(10.5)
    expect(state.nextSuggestion?.repMin).toBe(baseRange(ex, rules)[0]) // base lower bound of the exercise class
  })
  it('a harder variant is suggested only when it is available at the location', () => {
    const max = Math.max(...loadOptions(ex, home).weights!)
    const t = { repMin: 8, repMax: 30, rirHigh: 2, sets: 3 }
    const no = run(undefined, mk(max, [30, 30, 30]), t, () => false).state.nextSuggestion
    expect(no?.variantId).toBeUndefined()
    expect(no?.note).toBeTruthy()
    const exWithHarder = exercises.find((e) => e.progression.harder && e.implements === 1 && e.tier === 'home')
    expect(exWithHarder, 'data has a one-dumbbell home exercise with a harder variant').toBeTruthy()
    const weights = loadOptions(exWithHarder!, home).weights
    expect(weights?.length).toBeGreaterThan(0)
    const r = updateState({ exercise: exWithHarder!, state: undefined, workSets: mk(Math.max(...weights!), [30, 30, 30]), location: home, rules, target: t, nowIso: '2026-12-10T10:00:00Z', isAvailable: () => true })
    expect(r.state.nextSuggestion?.variantId).toBe(exWithHarder!.progression.harder)
  })
  it('suggestions are stored per location: a home workout does not change the gym suggestion', () => {
    const atGym = run(undefined, mk(30, [10, 10, 10]), { repMin: 8, repMax: 15, rirHigh: 2, sets: 3 }, () => true, gym).state
    const atHome = run(atGym, mk(18, [12, 12, 12]), { repMin: 8, repMax: 15, rirHigh: 2, sets: 3 }, () => true, home).state
    expect(atHome.byLocation?.gym?.loadKg).toBe(30)
    expect(prescribe(ex, gym, atHome, rules).loadKg).toBe(30)
    expect(prescribe(ex, home, atHome, rules).loadKg).toBe(18)
  })
})

describe('progression with time cuts and extra sets', () => {
  const ex = exercises.find((e) => e.id === 'one-arm-dumbbell-row')!
  const mk = (load: number, reps: number[], rir = 1) => reps.map((r) => ({ loadKg: load, reps: r, holdSec: null, rir }))
  const run = (state: ExerciseState | undefined, sets: ReturnType<typeof mk>, target: UpdateArgs['target']) =>
    updateState({ exercise: ex, state, workSets: sets, location: home, rules, target, nowIso: '2026-12-10T10:00:00Z', isAvailable: () => true })

  it('2 of 2 time-cut sets at the top of the range advance (baseSets 3) and the suggestion keeps 3 sets', () => {
    const { state } = run(undefined, mk(8, [20, 20]), { repMin: 8, repMax: 20, rirHigh: 2, sets: 3, todaySets: 2 })
    expect(state.nextSuggestion?.loadKg).toBe(10.5)
    expect(state.nextSuggestion?.sets).toBe(3)
  })
  it('1 of 2 time-cut sets keeps the weight and the range', () => {
    const { state } = run(undefined, mk(8, [20]), { repMin: 8, repMax: 20, rirHigh: 2, sets: 3, todaySets: 2 })
    expect(state.nextSuggestion).toMatchObject({ loadKg: 8, repMin: 8, repMax: 20, sets: 3 })
  })
  it('an extra 4th set from a long workout (baseSets 3) neither blocks the increase nor counts as low', () => {
    const t = { repMin: 8, repMax: 20, rirHigh: 2, sets: 3, todaySets: 4 }
    const top = run(undefined, mk(8, [20, 20, 20, 5]), t).state
    expect(top.nextSuggestion?.loadKg).toBe(10.5)
    expect(top.lowStreak).toBe(0)
    // one weak workout before: a low 4th set must not make it the second weak workout in a row (which drops the weight)
    const weak = run(undefined, mk(8, [5, 5, 5]), { repMin: 8, repMax: 20, rirHigh: 2, sets: 3 }).state
    expect(weak.lowStreak).toBe(1)
    const after = run(weak, mk(8, [12, 12, 12, 5]), t).state
    expect(after.lowStreak).toBe(0)
    expect(after.nextSuggestion?.loadKg).toBe(8)
  })
})

describe('corrective block and swaps in a time-limited workout', () => {
  it('the corrective block never repeats an exercise from the main part', () => {
    let overlapsWithoutExclusion = 0
    for (const loc of [home, gym]) for (const focus of ['full', 'lower', 'legs', 'upper'] as Focus[]) for (const budget of [30, 45, null]) {
      const w = generate(input({ location: loc, focus, budgetMin: budget, corrective: true }))
      const main = new Set(ids(w))
      if (buildCorrective(rules, limits, exercises, loc, noPrefs).some((c) => main.has(c.exerciseId))) overlapsWithoutExclusion++
      for (const c of w.corrective) expect(main.has(c.exerciseId), `${loc.id}/${focus}/${budget}: ${c.exerciseId}`).toBe(false)
      expect(w.corrective.length).toBeGreaterThan(0)
    }
    expect(overlapsWithoutExclusion, 'some workouts pick a corrective exercise for the main part').toBeGreaterThan(0)
  })
  it('an excluded corrective item is replaced by its alternative from the block data, otherwise dropped', () => {
    const blocks = { ...(rules.corrective.blocks as Record<string, unknown>), core: [{ exercise: 'gluteus-mostik', alternatives: ['pelvic-tilt-into-bridge'], sets: 1, reps: 5, holdSec: 15, restSec: 15 }, { exercise: 'plank', sets: 3, holdSec: 30, restSec: 30 }] }
    const custom: Rules = { ...rules, corrective: { blocks } }
    expect(buildCorrective(custom, limits, exercises, home, noPrefs).map((c) => c.exerciseId)).toEqual(['gluteus-mostik', 'plank'])
    const out = buildCorrective(custom, limits, exercises, home, noPrefs, ['gluteus-mostik', 'plank'])
    expect(out).toEqual([{ exerciseId: 'pelvic-tilt-into-bridge', sets: 1, reps: 5, holdSec: 15, restSec: 15, note: undefined }])
  })
  it('inheritTimeCut keeps the time cut of the replaced exercise but the new exercise\'s own baseSets', () => {
    const old: Rx = { sets: 2, baseSets: 3, reps: [8, 15], rir: [1, 3], restSec: 90, loadKg: 8, implementsCount: 1 }
    const rx: Rx = { sets: 4, baseSets: 4, reps: [6, 12], rir: [1, 3], restSec: 120, loadKg: 20, implementsCount: 2 }
    expect(inheritTimeCut(rx, old)).toEqual({ ...rx, sets: 2, restSec: 90, baseSets: 4 })
    expect(rx.sets).toBe(4) // input not mutated
    const lighter: Rx = { ...rx, sets: 2, restSec: 60, baseSets: undefined }
    expect(inheritTimeCut(lighter, old)).toMatchObject({ sets: 2, restSec: 60, baseSets: 2 })
    // with a real generated workout: a cut accessory swapped for its first alternative
    const w = generate(input({ focus: 'full', budgetMin: 30 }))
    const cut = w.blocks.flatMap((b) => b.items).find((i) => i.rx.sets < (i.rx.baseSets ?? i.rx.sets) && i.alternatives.length)
    expect(cut, 'a 30 min workout has a time-cut exercise with alternatives').toBeTruthy()
    const alt = byId.get(cut!.alternatives[0])!
    const fresh = prescribe(alt, home, undefined, rules)
    const next = inheritTimeCut(fresh, cut!.rx)
    expect(next.sets).toBe(Math.min(fresh.sets, cut!.rx.sets))
    expect(next.baseSets).toBe(fresh.sets)
  })
})

describe('plain-language messages and the wrist overlay', () => {
  const LOWER_P = new Set(['squat', 'lunge', 'hinge', 'hip_thrust', 'knee_flexion', 'knee_extension', 'calf_raise', 'hip_abduction', 'hip_adduction'])
  const CORE_P = new Set(['core_flexion', 'core_anti_extension', 'core_rotation', 'core_lateral', 'back_extension'])
  const region = (p: string) => (LOWER_P.has(p) ? 'Dolná časť' : CORE_P.has(p) ? 'Brucho' : 'Horná časť')
  const all = () => {
    const out: ReturnType<typeof generate>[] = []
    for (const loc of [home, gym]) for (const focus of ['full', 'upper', 'lower', 'push', 'pull', 'legs'] as Focus[]) for (const budget of [20, 30, 45]) out.push(generate(input({ location: loc, focus, budgetMin: budget })))
    return out
  }
  it('generator messages are sentences with a capital letter and without priorities', () => {
    const ws = all()
    ws.push(generate(input({ focus: 'full', budgetMin: null, history: [{ endedAt: '2026-12-08T10:00:00Z', locationId: 'home', templateId: 'FB-A', muscleSets: {}, items: [] }] })))
    let moved = 0
    for (const w of ws) {
      for (const m of w.moved) { moved++; expect(m.charAt(0)).toBe(m.charAt(0).toLocaleUpperCase('sk')); expect(m).toMatch(/\.$/) }
      for (const a of w.applied) expect(a).not.toMatch(/priorit/)
    }
    expect(moved).toBeGreaterThan(0)
  })
  it('the superset reason names the body parts in the order of the exercises', () => {
    let checked = 0
    for (const w of all()) for (const b of w.blocks.filter((x) => x.items.length === 2 && x.why?.includes('každý cvik'))) {
      checked++
      const [a, c] = b.items.map((i) => byId.get(i.exerciseId)!.pattern)
      expect(b.why!.startsWith(region(a))).toBe(true)
      expect(b.why).toContain(` a ${region(c).toLowerCase()}:`)
    }
    expect(checked).toBeGreaterThan(0)
  })
  it('the overlay says how to do the exercise only when the wrist limitation changes it', () => {
    const off = defaultLimitations()
    expect(wristOverlay(byId.get('pushups')!, limits)).toBe('Opieraj sa o podpery, nie o dlane')
    expect(wristOverlay(byId.get('pushups')!, off)).toBeNull()
    expect(wristOverlay(byId.get('bird-dog')!, limits)).toBe('Opieraj sa o podpery alebo predlaktia, nie o dlane')
    expect(wristOverlay(byId.get('one-arm-dumbbell-row')!, limits)).toBe('Opieraj sa o predlaktia alebo päste, nie o dlane')
    expect(wristOverlay(byId.get('straight-arm-dumbbell-pullover')!, limits)).toMatch(/rukoväť/)
    const plain = exercises.find((e) => !e.wrist.palmsOnFloor && !e.restrictions.length)!
    expect(wristOverlay(plain, limits)).toBeNull()
  })
})

describe('time cuts reported as outcomes', () => {
  it('a superset cut is reported only when a superset is left in the plan', () => {
    for (const loc of [home, gym]) for (const focus of ['full', 'upper', 'lower', 'push', 'pull'] as Focus[]) for (const budget of [20, 30, 45]) {
      const w = generate(input({ location: loc, focus, budgetMin: budget }))
      if (w.applied.some((a) => a.includes('supersér'))) expect(w.blocks.some((b) => b.items.length > 1), `${loc.id}/${focus}/${budget}`).toBe(true)
    }
  })
})

describe('messages of the generator and of the progression in English', () => {
  // the label maps are built when a module loads, so the modules are loaded again as the app started in English loads them
  const english = async () => {
    vi.resetModules()
    ;(await import('./i18n')).setLang('en')
    return { ...(await import('./generator')), ...(await import('./progression')) }
  }
  const SLOVAK = /[áäčďéíĺľňóôŕšťúýž]/i
  const hist = (endedAt: string, templateId: string, muscleSets: Record<string, number> = {}) => ({ endedAt, locationId: 'home', templateId, muscleSets, items: [] })

  it('names of the focus', async () => {
    const en = await english()
    expect(en.FOCUS_LABEL).toEqual({ full: 'Full body', upper: 'Upper body', lower: 'Lower body', push: 'Push', pull: 'Pull', legs: 'Legs', muscles: 'Selected muscles' })
    expect(en.focusLabel('corrective')).toBe('Corrective block')
    expect(en.WRIST_LOAD_LABEL).toEqual({ 0: 'No hand support', 1: 'Forearm support', 2: null, 3: 'Hand support' })
  })
  it('a pattern that cannot be done at home', async () => {
    const en = await english()
    const w = en.generate(input({ focus: 'full', budgetMin: null, history: [hist('2026-12-08T10:00:00Z', 'FB-A')] }))
    expect(w.moved.length).toBeGreaterThan(0)
    expect(w.moved[0]).toMatch(/^Vertical pull cannot be done here, the plan has a substitute: [a-z ]+\. It will be added to a workout at the gym\.$/)
    const bare = en.generate(input({ location: { ...home, equipment: [] }, focus: 'pull', budgetMin: null }))
    expect(bare.moved.some((m) => /^There is no suitable exercise here for .+, so it is missing from the workout\. It will be added to a workout at the gym\.$/.test(m))).toBe(true)
  })
  it('notes are sentences divided by ". " and each names the reserve', async () => {
    const en = await english()
    const both = en.prescribeToday(byId.get('pushups')!, home, undefined, rules, [hist('2026-12-10T06:00:00Z', 'UP-A', { chest: 6 })], new Date('2026-12-10T12:00:00Z'), true)
    expect(both.note).toBe('This muscle was trained less than 48 h ago: not to failure today, the reserve is larger by 1 rep. The first workout after a break: keep a larger reserve.')
    expect(both.note!.split('. ')).toHaveLength(2)
    for (const s of both.note!.split('. ')) expect(s).toMatch(/reserve/)
  })
  it('time cuts, the warning and the reason of a superset', async () => {
    const en = await english()
    const applied = new Set<string>(), whys = new Set<string>(), warnings = new Set<string>()
    for (const loc of [home, gym]) for (const focus of ['full', 'upper', 'lower', 'push', 'pull', 'legs'] as Focus[]) for (const budget of [3, 20, 30, 45]) {
      const w = en.generate(input({ location: loc, focus, budgetMin: budget }))
      w.applied.forEach((a) => applied.add(a))
      w.blocks.forEach((b) => { if (b.why) whys.add(b.why) })
      if (w.warning) warnings.add(w.warning)
      if (w.applied.some((a) => a.includes('superset'))) expect(w.blocks.some((b) => b.items.length > 1), `${loc.id}/${focus}/${budget}`).toBe(true)
    }
    const known = ['no general warm-up', 'accessory exercises in supersets', 'accessory exercises with 2 sets', 'main exercises with 2 sets too', 'rest of at most 90 s', 'main exercises in supersets too']
    for (const a of applied) expect(known).toContain(a)
    expect(applied.has('no general warm-up')).toBe(true)
    expect([...warnings]).toEqual(['Even after the cuts the workout does not fit into the given time.'])
    expect([...whys].some((w) => /^(Upper body|Lower body|Core) and (upper body|lower body|core): each exercise works different muscles\.$/.test(w))).toBe(true)
    expect([...whys].some((w) => /^Opposite movements: .+ and .+\.$/.test(w))).toBe(true)
    for (const t of whys) expect(t).not.toMatch(SLOVAK)
  })
  it('the overlay for the wrist', async () => {
    const en = await english()
    expect(en.wristOverlay(byId.get('pushups')!, limits)).toBe('Support yourself on handles, not on your palms')
    expect(en.wristOverlay(byId.get('bird-dog')!, limits)).toBe('Support yourself on handles or forearms, not on your palms')
    expect(en.wristOverlay(byId.get('one-arm-dumbbell-row')!, limits)).toBe('Support yourself on forearms or fists, not on your palms')
  })
  it('notes of the progression', async () => {
    const en = await english()
    const ex = byId.get('one-arm-dumbbell-row')!
    const max = Math.max(...loadOptions(ex, home).weights!)
    const run = (state: ExerciseState | undefined, load: number, reps: number, target: UpdateArgs['target'], exercise = ex, isAvailable = false) => en.updateState({ exercise, state, workSets: [1, 2, 3].map(() => ({ loadKg: load, reps, holdSec: null, rir: 1 })), location: home, rules, target, nowIso: '2026-12-10T10:00:00Z', isAvailable: () => isAvailable }).state
    const base = { repMin: 6, repMax: 12, rirHigh: 3, sets: 3 }
    expect(run(run(undefined, 10.5, 4, base), 10.5, 4, base).nextSuggestion?.note).toBe('Two weaker workouts in a row: one step less weight.')
    const top = { ...base, repMax: 30 }
    const notes: (string | undefined)[] = []
    let st = run(undefined, max, 30, top)
    for (let i = 0; i < 4; i++) { notes.push(st.nextSuggestion?.note); st = run(st, max, 30, top) }
    expect(notes).toEqual([
      'Try a larger range of motion or a longer muscle length (for example a deficit on handles).',
      'Try a drop set: after failure go straight to an easier variant.',
      'Try slow lowering (3 to 4 s).',
      'Try rest-pause: a short break and then more reps.',
    ])
    const harder = exercises.find((e) => e.progression.harder && e.implements === 1 && e.tier === 'home')!
    expect(run(undefined, Math.max(...loadOptions(harder, home).weights!), 30, top, harder, true).nextSuggestion?.note).toBe('You have reached the ceiling of this exercise. Try a harder variant.')
    // 3 -> 5.5 kg is a big jump that more reps and sets do not reach
    expect(run(undefined, 3, 30, { ...base, repMin: 30, repMax: 30, sets: rules.progression.maxSets, todaySets: 3 }).nextSuggestion?.note).toBe('A jump to the next weight: start with fewer reps.')
  })
})
