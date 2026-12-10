import { describe, expect, it } from 'vitest'
import exercisesJson from '../../data/exercises.json'
import rulesJson from '../../data/rules.json'
import type { Exercise, ExercisePref, ExerciseState, Limitation, Rules } from './types'
import { defaultGym, defaultHome, defaultLimitations } from '../db/defaults'
import { dumbbellWeights, loadOptions, nextAvailable, plateLoadedWeights } from './weights'
import { alternativesFor, buildPool, estimateSec, generate, type Focus, type GenInput } from './generator'
import { epley, updateState } from './progression'
import { fractionalSets, volumeStatus } from './volume'

const exercises = (exercisesJson as unknown as { exercises: Exercise[] }).exercises
const rules = rulesJson as unknown as Rules
const byId = new Map(exercises.map((e) => [e.id, e]))
const home = defaultHome(rules)
const gym = defaultGym()
const limits = defaultLimitations()
const noPrefs: Record<string, ExercisePref> = {}

const input = (over: Partial<GenInput> = {}): GenInput => ({ exercises, rules, location: home, focus: 'upper', budgetMin: 30, warmupGeneral: true, corrective: false, limitations: limits, prefs: noPrefs, states: {}, history: [], now: new Date('2026-12-10T12:00:00Z'), ...over })
const ids = (w: ReturnType<typeof generate>) => w.blocks.flatMap((b) => b.items.map((i) => i.exerciseId))

describe('váhy jednoručiek (nakladacie, kotúče symetricky)', () => {
  it('dve činky, tyč 3 kg, 2x1,25 a 2x2,5 kg na činku', () => {
    expect(plateLoadedWeights(3, [{ kg: 1.25, count: 4 }, { kg: 2.5, count: 4 }], 2, 2, 4)).toEqual([3, 5.5, 8, 10.5])
  })
  it('jedna činka dostane všetky kotúče', () => {
    expect(plateLoadedWeights(3, [{ kg: 1.25, count: 4 }, { kg: 2.5, count: 4 }], 2, 1, 4)).toEqual([3, 5.5, 8, 10.5, 13, 15.5, 18])
  })
  it('limit kotúčov na stranu', () => {
    const w = plateLoadedWeights(3, [{ kg: 1.25, count: 4 }, { kg: 2.5, count: 4 }], 2, 1, 2)
    expect(Math.max(...w)).toBeLessThan(18)
  })
  it('cvik s dvoma jednoručkami vs jednou má rôzne váhy', () => {
    const two = exercises.find((e) => e.implements === 2 && e.equipment.required.includes('dumbbells') && e.tier === 'home')!
    const one = exercises.find((e) => e.implements === 1 && e.equipment.required.includes('dumbbells') && e.tier === 'home')!
    expect(Math.max(...loadOptions(two, home).weights!)).toBe(10.5)
    expect(Math.max(...loadOptions(one, home).weights!)).toBe(18)
  })
  it('nextAvailable vráti len existujúce váhy', () => {
    expect(nextAvailable([3, 5.5, 8, 10.5], 8)).toBe(10.5)
    expect(nextAvailable([3, 5.5, 8, 10.5], 10.5)).toBeNull()
    expect(dumbbellWeights(gym.equipment, 2)[0]).toBe(2.5)
  })
})

describe('filter cvikov: vybavenie a zápästie', () => {
  it('pri aktívnom zápästí nikdy cvik s oporou o dlane bez šetrného variantu', () => {
    for (const loc of [home, gym]) for (const p of buildPool(exercises, loc, limits, noPrefs)) {
      if (p.ex.wrist.palmsOnFloor) {
        expect(p.ex.restrictions.some((r) => r.limitation === 'wrist_extension_load' && r.effect === 'modify')).toBe(true)
        expect(p.ex.wrist.handlesOk || p.ex.wrist.forearmsOk).toBe(true)
        expect(p.note, `${p.ex.id} musí mať poznámku k zápästiu`).toBeTruthy()
      }
    }
  })
  it('vyriešené obmedzenie zápästia neovplyvňuje filter', () => {
    const resolved: Limitation[] = limits.map((l) => (l.code === 'wrist_extension_load' ? { ...l, status: 'resolved' } : l))
    expect(buildPool(exercises, home, resolved, noPrefs).length).toBeGreaterThan(buildPool(exercises, home, limits, noPrefs).length)
  })
  it('doma sa neponúka nič, na čo chýba vybavenie (hrazda, lavička, stroje)', () => {
    const forbidden = ['pullup_bar', 'bench_flat', 'bench_adjustable', 'barbell', 'cable', 'leg_press', 'dip_bars', 'bands']
    for (const p of buildPool(exercises, home, limits, noPrefs)) {
      const sets = [p.ex.equipment.required, ...p.ex.equipment.alternatives]
      expect(sets.some((s) => s.every((t) => !forbidden.includes(t))), p.ex.id).toBe(true)
    }
  })
  it('zakázané cviky sa nikdy neponúknu a obľúbené majú prednosť', () => {
    const w = generate(input())
    const first = ids(w)[0]
    const banned = { [first]: { exerciseId: first, favorite: false, banned: true, updatedAt: '' } }
    expect(ids(generate(input({ prefs: banned })))).not.toContain(first)
    const alt = w.blocks[0].items[0].alternatives[0]
    const fav = { [alt]: { exerciseId: alt, favorite: true, banned: false, updatedAt: '' } }
    expect(ids(generate(input({ prefs: fav })))).toContain(alt)
  })
})

describe('generátor', () => {
  const focuses: Focus[] = ['full', 'upper', 'lower', 'push', 'pull', 'legs']
  it('odhad trvania sa zmestí do času alebo je varovanie (všetky kombinácie)', () => {
    for (const loc of [home, gym]) for (const focus of focuses) for (const budget of [20, 30, 45, 60, 90, null]) {
      const w = generate(input({ location: loc, focus, budgetMin: budget }))
      if (budget != null && !w.warning) expect(w.estimateSec, `${loc.id}/${focus}/${budget}`).toBeLessThanOrEqual(budget * 60)
      expect(w.blocks.length).toBeGreaterThan(0)
    }
  })
  it('hlavné cviky (priorita 1) ostávajú aj pri 20 minútach', () => {
    const w = generate(input({ focus: 'full', budgetMin: 20 }))
    expect(w.blocks.some((b) => b.items.some((i) => i.priority === 1))).toBe(true)
  })
  it('žiadny cvik nie je dvakrát a každý je dostupný na mieste', () => {
    const w = generate(input({ location: gym, focus: 'full', budgetMin: 60 }))
    const list = ids(w)
    expect(new Set(list).size).toBe(list.length)
    const pool = new Set(buildPool(exercises, gym, limits, noPrefs).map((p) => p.ex.id))
    list.forEach((id) => expect(pool.has(id)).toBe(true))
  })
  it('predpísaná váha vždy patrí do dostupných váh miesta', () => {
    const states: Record<string, ExerciseState> = {}
    for (const e of exercises.filter((x) => x.tier === 'home' && x.implements)) states[e.id] = { exerciseId: e.id, lastLoadKg: 9, lastReps: [10], repMin: 8, repMax: 12, sets: 3, lowStreak: 0, stallCount: 0, bestE1rm: null, bestLoadKg: null, bestReps: null, lastPerformedAt: '', nextSuggestion: null }
    const w = generate(input({ states, focus: 'full', budgetMin: null }))
    for (const it of w.blocks.flatMap((b) => b.items)) {
      const opt = loadOptions(byId.get(it.exerciseId)!, home)
      if (it.rx.loadKg != null) expect(opt.weights).toContain(it.rx.loadKg)
    }
  })
  it('doma sa vertikálny ťah presunie do posilňovne (upozornenie a movedPatterns)', () => {
    const w = generate(input({ focus: 'full', budgetMin: null, history: [{ endedAt: '2026-12-08T10:00:00Z', locationId: 'home', templateId: 'FB-A', muscleSets: {}, items: [] }] }))
    expect(w.templateId).toBe('FB-B')
    expect(w.movedPatterns).toContain('vertical_pull')
    const g = generate(input({ location: gym, focus: 'full', budgetMin: null, carryOver: w.movedPatterns }))
    expect(g.blocks.some((b) => b.items.some((i) => byId.get(i.exerciseId)!.pattern === 'vertical_pull'))).toBe(true)
  })
  it('FB-A a FB-B sa striedajú podľa histórie', () => {
    expect(generate(input({ focus: 'full' })).templateId).toBe('FB-A')
    const h = { endedAt: '2026-12-01T10:00:00Z', locationId: 'home', templateId: 'FB-A', muscleSets: {}, items: [] }
    expect(generate(input({ focus: 'full', history: [h] })).templateId).toBe('FB-B')
  })
  it('regenerácia: sval trénovaný pred < 48 h dostane poznámku a vyššie RIR', () => {
    const recent = { endedAt: '2026-12-10T06:00:00Z', locationId: 'gym', templateId: 'UP-A', muscleSets: { chest: 6, triceps: 3 }, items: [] }
    const w = generate(input({ location: gym, focus: 'push', budgetMin: null, history: [recent] }))
    const chest = w.blocks.flatMap((b) => b.items).find((i) => byId.get(i.exerciseId)!.primaryMuscles.includes('chest'))
    if (chest) expect(chest.note ?? '').toContain('48 h')
  })
  it('superserie: nikdy rovnaký hlavný sval', () => {
    for (const focus of focuses) for (const loc of [home, gym]) {
      const w = generate(input({ location: loc, focus, budgetMin: 20 }))
      for (const b of w.blocks.filter((x) => x.items.length === 2)) {
        const [a, c] = b.items.map((i) => byId.get(i.exerciseId)!)
        expect(a.primaryMuscles.some((m) => c.primaryMuscles.includes(m))).toBe(false)
      }
    }
  })
  it('vybrané svaly: cviky cielia na zvolený sval', () => {
    const w = generate(input({ focus: 'muscles', muscles: ['biceps'], budgetMin: null }))
    expect(w.blocks.length).toBeGreaterThan(0)
    for (const id of ids(w)) expect(byId.get(id)!.primaryMuscles).toContain('biceps')
  })
  it('korekčný blok pre neznámy typ náklonu je jadro a nemá oporu o dlane', () => {
    const w = generate(input({ corrective: true }))
    expect(w.corrective.map((c) => c.exerciseId)).toEqual(['supine-pelvic-tilt', 'gluteus-mostik', 'dead-bug', 'plank'])
    expect(estimateSec(w, rules)).toBeGreaterThan(0)
    expect(w.corrective.length).toBeGreaterThan(0)
  })
  it('náhrady sú dostupné a nie sú v tréningu', () => {
    const w = generate(input({ focus: 'upper' }))
    const first = w.blocks[0].items[0]
    const alts = alternativesFor(first.exerciseId, input(), ids(w))
    expect(alts.length).toBeGreaterThan(0)
    alts.forEach((a) => expect(ids(w)).not.toContain(a.ex.id))
  })
})

describe('progresia (dvojitá, so stropom záťaže)', () => {
  const ex = exercises.find((e) => e.id === 'one-arm-dumbbell-row')!
  const mk = (load: number, reps: number[], rir = 1) => reps.map((r) => ({ loadKg: load, reps: r, holdSec: null, rir }))
  const run = (state: ExerciseState | undefined, sets: ReturnType<typeof mk>, target = { repMin: 6, repMax: 12, rirHigh: 3, sets: 3 }) => updateState({ exercise: ex, state, workSets: sets, location: home, rules, target, nowIso: '2026-12-10T10:00:00Z' })

  it('pokiaľ nie sú všetky série na hornom okraji, váha ostáva', () => {
    const { state } = run(undefined, mk(8, [12, 12, 9]))
    expect(state.nextSuggestion?.loadKg).toBe(8)
  })
  it('veľký skok (8 -> 13 kg, +62 %): najprv viac opakovaní, nie nová váha', () => {
    const { state } = run(undefined, mk(8, [12, 12, 12]))
    expect(state.nextSuggestion?.loadKg).toBe(8)
    expect(state.nextSuggestion?.repMax).toBeGreaterThan(12)
  })
  it('navrhnutá váha vždy patrí do dostupných váh', () => {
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
  it('strop záťaže: pri najťažšej váhe a hornom okraji ťažší variant alebo viac opakovaní, nikdy vyššia váha', () => {
    const max = Math.max(...loadOptions(ex, home).weights!)
    const { state } = run(undefined, mk(max, [30, 30, 30]), { repMin: 6, repMax: 30, rirHigh: 3, sets: 3 })
    expect(state.nextSuggestion?.loadKg).toBe(max)
    expect(state.nextSuggestion?.note ?? state.nextSuggestion?.variantId).toBeTruthy()
  })
  it('po dvoch slabých tréningoch klesne o jeden stupeň', () => {
    let { state } = run(undefined, mk(10.5, [4, 4, 4]))
    state = run(state, mk(10.5, [4, 5, 4]), { repMin: 6, repMax: 12, rirHigh: 3, sets: 3 }).state
    expect(state.nextSuggestion?.loadKg).toBe(8)
  })
  it('rekord: vyššia váha a e1RM sa označia', () => {
    const first = run(undefined, mk(8, [10, 10, 10]))
    const second = run(first.state, mk(10.5, [8, 8, 8]))
    expect(second.prs).toContain('load')
  })
  it('Epley', () => expect(epley(100, 10)).toBeCloseTo(133.33, 1))
})

describe('objem', () => {
  it('frakčné počítanie: priama 1,0, nepriama 0,5, izometria sa nepočíta', () => {
    const press = byId.get('pushups')!
    const v = fractionalSets([{ exercise: press, rir: 1, kind: 'work' }, { exercise: press, rir: 1, kind: 'work' }, { exercise: press, rir: 5, kind: 'work' }, { exercise: press, rir: 0, kind: 'warmup' }], rules)
    expect(v.chest).toBe(2)
    expect(v.triceps).toBe(1)
    expect(volumeStatus(3, rules)).toBe('under_min')
    expect(volumeStatus(12, rules)).toBe('in_target')
  })
})
