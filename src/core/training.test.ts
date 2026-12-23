// Phase B1 training features: wrist (hidden exercises, sensitive wrist, pain substitutes), warm-up, plates, supersets at home,
// bands at the gym, "Iný návrh", "Navrhni mi tréning" and the standalone corrective block.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import exercisesJson from '../../data/exercises.json'
import rulesJson from '../../data/rules.json'
import { setLang } from './i18n'
import type { Exercise, ExercisePref, Limitation, Location, PlanItem, Rules } from './types'
import { defaultGym, defaultHome, defaultLimitations } from '../db/defaults'
import {
  CORRECTIVE_TEMPLATE, buildCorrective, buildPool, correctiveOnly, correctiveSec, estimateSec, focusLabel, generate, prescribe, replates,
  alternativesFor, sensitiveWristOk, supersetPartner, swapOptions, wristAlternatives, wristLoad, wristPainAdvice, type Focus, type GenInput, type HistorySession,
} from './generator'
import { loadOptions, loadingFor, locationTokens, platesPerSide, warmupLoads } from './weights'
import { loadingParts, loadingShort, loadingText, warmupText } from './text'
import { suggestWorkout, type SuggestInput } from './suggest'

const exercises = (exercisesJson as unknown as { exercises: Exercise[] }).exercises
const rules = rulesJson as unknown as Rules
const byId = new Map(exercises.map((e) => [e.id, e]))
const ex = (id: string) => byId.get(id) as Exercise
const home = defaultHome(rules)
const gym = defaultGym()
const limits: Limitation[] = defaultLimitations().map((l) => ({ ...l, status: 'active' }))
const noPrefs: Record<string, ExercisePref> = {}
const NOW = new Date('2026-12-10T12:00:00Z')
const input = (over: Partial<GenInput> = {}): GenInput => ({ exercises, rules, location: home, focus: 'upper', budgetMin: 30, warmupGeneral: true, corrective: false, limitations: limits, prefs: noPrefs, states: {}, history: [], now: NOW, ...over })
const ids = (w: ReturnType<typeof generate>) => w.blocks.flatMap((b) => b.items.map((i) => i.exerciseId))
const FOCI: Focus[] = ['full', 'upper', 'lower', 'push', 'pull', 'legs']

describe('plates per side of a plate-loaded dumbbell', () => {
  const plates = [{ kg: 1.25, count: 4 }, { kg: 2.5, count: 4 }]
  it('a pair gets half of the plates each, a single dumbbell all of them', () => {
    expect(platesPerSide(10.5, 3, plates, 2, 2, 4)).toEqual([2.5, 1.25])
    expect(platesPerSide(15.5, 3, plates, 2, 1, 4)).toEqual([2.5, 2.5, 1.25])
    expect(platesPerSide(18, 3, plates, 2, 1, 4)).toEqual([2.5, 2.5, 1.25, 1.25])
  })
  it('the handle alone has no plates; a weight that cannot be loaded gives null', () => {
    expect(platesPerSide(3, 3, plates, 2, 2, 4)).toEqual([])
    expect(platesPerSide(13, 3, plates, 2, 2, 4)).toBeNull() // a pair has only one pair of each plate per dumbbell
    expect(platesPerSide(4, 3, plates, 2, 1, 4)).toBeNull()
  })
  it('the fewest plates win (8 kg = one 2,5 kg plate per side, not two of 1,25 kg)', () => {
    expect(platesPerSide(8, 3, plates, 2, 1, 4)).toEqual([2.5])
  })
  it('the plates per side limit is kept', () => {
    expect(platesPerSide(18, 3, plates, 2, 1, 3)).toBeNull()
  })
})

describe('how to load a weight (under the weight and in the weight grid)', () => {
  it('home: one dumbbell or a pair of plate-loaded dumbbells', () => {
    const one = loadingFor(ex('one-arm-dumbbell-row'), home, 15.5)
    expect(one).toEqual({ kind: 'dumbbell', perSide: [2.5, 2.5, 1.25], pair: false })
    expect(loadingText(one!)).toBe('Kotúče na každú stranu: 2,5 + 2,5 + 1,25 kg')
    expect(loadingParts(one!)).toEqual({ words: 'Kotúče na každú stranu', value: '2,5 + 2,5 + 1,25 kg' })
    const pair = loadingFor(ex('hammer-curls'), home, 8)
    expect(pair).toEqual({ kind: 'dumbbell', perSide: [2.5], pair: true })
    expect(loadingShort(pair!)).toBe('2,5')
    expect(loadingText(pair!)).toBe('Na každej činke na stranu: 2,5 kg')
    const bare = loadingFor(ex('hammer-curls'), home, 3)!
    expect(loadingText(bare)).toBe('Len rukoväte, bez kotúčov')
    expect(loadingParts(bare)).toEqual({ words: 'Len rukoväte, bez kotúčov' })
    expect(loadingShort(bare)).toBe('bez kotúčov')
  })
  it('gym: fixed dumbbells need nothing, a barbell gets the load per side', () => {
    expect(loadingFor(ex('hammer-curls'), gym, 10)).toBeNull()
    const bar = loadingFor(ex('barbell-bench-press-medium-grip'), gym, 60)!
    expect(bar).toEqual({ kind: 'barbell', perSideKg: 20 })
    expect(loadingText(bar)).toBe('Na každú stranu tyče: 20 kg')
    expect(loadingText(loadingFor(ex('barbell-bench-press-medium-grip'), gym, 20)!)).toBe('Len tyč, bez kotúčov')
  })
  it('bodyweight, no weight or holds: nothing to load', () => {
    expect(loadingFor(ex('pushups'), home, null)).toBeNull()
    expect(loadingFor(ex('plank'), home, 10)).toBeNull()
    expect(loadingFor(ex('one-arm-dumbbell-row'), home, null)).toBeNull()
  })
  it('every weight offered for a home dumbbell exercise can be loaded', () => {
    for (const e of exercises) {
      const o = loadOptions(e, home)
      if (o.kind !== 'dumbbells' || !o.weights || e.loadType === 'bodyweight') continue
      for (const w of o.weights) expect(loadingFor(e, home, w), `${e.id} ${w}`).not.toBeNull()
    }
  })
})

describe('specific warm-up sets with available weights (rules.json warmupSpecific, R04)', () => {
  const spec = rules.warmupSpecific
  it('the share comes from the rules', () => {
    expect(spec.sets[0]).toEqual({ reps: 6, pctWorkLoad: [40, 50] })
    expect(spec.sets[1]).toEqual({ reps: [3, 6], pctWorkLoad: 80 })
  })
  it('home pair: the available weight nearest to 40-50 %, lighter than the work load', () => {
    const pair = [3, 5.5, 8, 10.5]
    expect(warmupLoads(10.5, pair, 1, spec)).toEqual([{ loadKg: 5.5, reps: 6 }])
    expect(warmupLoads(8, pair, 1, spec)).toEqual([{ loadKg: 3, reps: 6 }])
    expect(warmupLoads(3, pair, 1, spec)).toEqual([]) // nothing lighter: the text without a weight stays
  })
  it('gym barbell: two sets, the second at about 80 % and heavier than the first', () => {
    const bar = Array.from({ length: 73 }, (_, i) => 20 + i * 2.5)
    const sets = warmupLoads(60, bar, 2, spec)
    expect(sets).toEqual([{ loadKg: 27.5, reps: 6 }, { loadKg: 47.5, reps: [3, 6] }])
    expect(warmupText(sets)).toBe('27,5 kg × 6, potom 47,5 kg × 3-6')
  })
  it('a second set without a weight between the first one and the work load is left out', () => {
    expect(warmupLoads(8, [3, 5.5, 8], 2, spec)).toEqual([{ loadKg: 3, reps: 6 }, { loadKg: 5.5, reps: [3, 6] }])
    expect(warmupLoads(5.5, [3, 5.5], 2, spec)).toEqual([{ loadKg: 3, reps: 6 }])
  })
})

describe('general warm-up refill after the time cuts (U-2)', () => {
  it('45 min at home: the warm-up comes back when the plan fits with it', () => {
    const w = generate(input({ focus: 'full', budgetMin: 45 }))
    expect(w.warmupGeneral).toBe(true)
    expect(w.applied).not.toContain('bez všeobecnej rozcvičky')
    expect(w.estimateSec).toBeLessThanOrEqual(45 * 60)
  })
  it('the warm-up is left out only when it would not fit', () => {
    for (const loc of [home, gym]) for (const focus of FOCI) for (const budget of [20, 30, 45, 60]) {
      const w = generate(input({ location: loc, focus, budgetMin: budget }))
      if (!w.warmupGeneral) expect(estimateSec({ ...w, warmupGeneral: true }, rules), `${loc.id}/${focus}/${budget}`).toBeGreaterThan(budget * 60)
    }
  })
  it('without a wish for the warm-up it never comes back', () => {
    expect(generate(input({ focus: 'full', budgetMin: 45, warmupGeneral: false })).warmupGeneral).toBe(false)
  })
})

describe('bands at a gym with cables and machines (U-9)', () => {
  const bandOnlyAt = (e: Exercise, loc: Location) => {
    const t = locationTokens(loc)
    return [e.equipment.required, ...e.equipment.alternatives].filter((s) => s.every((x) => t.has(x))).every((s) => s.includes('bands'))
  }
  it('the default gym plans use cables and machines, not bands', () => {
    for (const focus of FOCI) for (const budget of [30, 60, null]) {
      const w = generate(input({ location: gym, focus, budgetMin: budget }))
      for (const id of ids(w)) expect(bandOnlyAt(ex(id), gym), `${focus}/${budget}: ${id}`).toBe(false)
    }
  })
  it('without cables or machines bands are offered as before', () => {
    const bandsHome: Location = { ...home, id: 'bands', equipment: [...home.equipment, { token: 'bands' }] }
    const w = generate(input({ location: bandsHome, focus: 'pull', budgetMin: 60 }))
    expect(ids(w).some((id) => bandOnlyAt(ex(id), bandsHome))).toBe(true)
  })
})

describe('supersets at home without re-plating (U-8)', () => {
  const item = (id: string, loadKg: number | null): PlanItem => ({ exerciseId: id, slotKey: id, priority: 2, role: 'accessory', rx: { ...prescribe(ex(id), home, undefined, rules), loadKg }, alternatives: [] })
  const row = item('one-arm-dumbbell-row', 15.5)
  it('two dumbbell exercises at different weights re-plate; the same weight or a bodyweight exercise does not', () => {
    expect(replates(row, item('dumbbell-floor-press', 8), ex, home)).toBe(true)
    expect(replates(row, item('dumbbell-floor-press', null), ex, home)).toBe(true) // weight not known yet
    expect(replates(item('one-arm-dumbbell-row', 10.5), item('dumbbell-floor-press', 10.5), ex, home)).toBe(false)
    expect(replates(row, item('pushups', null), ex, home)).toBe(false)
    expect(replates(row, item('dumbbell-floor-press', 8), ex, gym)).toBe(false) // fixed dumbbells
  })
  it('the partner that needs no re-plating wins, otherwise the first one that may pair', () => {
    const press = item('dumbbell-floor-press', 8), push = item('pushups', null)
    expect(supersetPartner(row, [press, push], ex, rules, home)).toBe(push)
    expect(supersetPartner(row, [press, push], ex, rules, gym)).toBe(press)
    expect(supersetPartner(row, [press], ex, rules, home)).toBe(press)
    expect(supersetPartner(row, [item('hammer-curls', 8)], ex, rules, home)).toBeNull() // no allowed pair (R06)
  })
})

describe('"Iný návrh": another valid plan', () => {
  it('each slot takes another candidate where it has one, and the plan keeps all rules', () => {
    for (const loc of [home, gym]) for (const focus of FOCI) {
      const first = generate(input({ location: loc, focus, budgetMin: 45 }))
      const again = generate(input({ location: loc, focus, budgetMin: 45, avoid: ids(first) }))
      expect(ids(again), `${loc.id}/${focus}`).not.toEqual(ids(first))
      const pool = new Set(buildPool(exercises, loc, limits, noPrefs, rules).map((p) => p.ex.id))
      expect(new Set(ids(again)).size).toBe(ids(again).length)
      for (const id of ids(again)) expect(pool.has(id)).toBe(true)
      if (!again.warning) expect(again.estimateSec).toBeLessThanOrEqual(45 * 60)
      // the same inputs give the same plan (deterministic)
      expect(ids(generate(input({ location: loc, focus, budgetMin: 45, avoid: ids(first) })))).toEqual(ids(again))
    }
  })
  it('a slot without another candidate keeps its exercise', () => {
    const first = generate(input({ focus: 'upper', budgetMin: null }))
    const all = buildPool(exercises, home, limits, noPrefs, rules).map((p) => p.ex.id)
    expect(ids(generate(input({ focus: 'upper', budgetMin: null, avoid: all })))).toEqual(ids(first))
  })
})

describe('wrist: load levels, sensitive wrist, pain substitutes (F-3, U-1, U-11)', () => {
  it('wrist load from the data: none, forearms, wrist work or grip, support on the hands', () => {
    expect(wristLoad(ex('dumbbell-floor-press'))).toBe(0)
    expect(wristLoad(ex('plank'))).toBe(1)
    expect(wristLoad(ex('one-arm-dumbbell-row'))).toBe(1)
    expect(wristLoad(ex('straight-arm-dumbbell-pullover'))).toBe(2)
    expect(wristLoad(ex('seated-dumbbell-palms-up-wrist-curl'))).toBe(2)
    expect(wristLoad(ex('pushups'))).toBe(3)
    expect(wristLoad(ex('pseudo-planche-push-up-on-handles'))).toBe(3)
    expect(wristLoad(ex('dips-chest-version'))).toBe(3)
  })
  it('"Dnes citlivé zápästie": no push-ups, no support on the hands, no wrist work, also in the corrective block', () => {
    for (const loc of [home, gym]) for (const focus of FOCI) {
      const w = generate(input({ location: loc, focus, budgetMin: 60, corrective: true, sensitiveWrist: true }))
      expect(w.sensitiveWrist).toBe(true)
      for (const id of [...ids(w), ...w.corrective.map((c) => c.exerciseId)]) expect(sensitiveWristOk(ex(id)), `${loc.id}/${focus}: ${id}`).toBe(true)
    }
    const pool = buildPool(exercises, home, limits, noPrefs, rules, { sensitiveWrist: true }).map((p) => p.ex.id)
    expect(pool).not.toContain('pushups')
    expect(pool).not.toContain('pike-push-up-on-handles')
    expect(pool).toContain('dumbbell-floor-press')
    expect(generate(input()).sensitiveWrist).toBeUndefined()
  })
  it('pain substitutes go from no wrist load to more, never with the palms on the floor', () => {
    const alts = wristAlternatives('pushups', { exercises, location: home, limitations: limits, prefs: noPrefs, history: [], rules }, [], NOW)
    expect(alts.length).toBeGreaterThan(2)
    expect(wristLoad(alts[0].ex)).toBe(0)
    const loads = alts.map((a) => wristLoad(a.ex))
    expect(loads).toEqual([...loads].sort((a, b) => a - b))
    expect(alts.some((a) => a.ex.wrist.palmsOnFloor)).toBe(false)
    const ord = alts.map((a) => a.ex.id)
    expect(ord.indexOf('dumbbell-floor-press')).toBeLessThan(ord.indexOf('pseudo-planche-push-up-on-handles'))
  })
  it('the advice fits how the exercise is done (already on handles, on the palms, without support)', () => {
    const noHandles: Location = { ...home, id: 'x', equipment: home.equipment.filter((e) => e.token !== 'pushup_handles') }
    expect(wristPainAdvice(ex('pushups'), home)).toMatch(/^Ak bolí aj na podperách, cvik ukonči a vyber náhradu bez opory o ruky\./)
    expect(wristPainAdvice(ex('pushups'), noHandles)).toMatch(/^Cvik ukonči a vyber náhradu bez opory o dlane\./)
    expect(wristPainAdvice(ex('dips-chest-version'), gym)).toMatch(/na bradlách/)
    expect(wristPainAdvice(ex('dumbbell-floor-press'), home)).toMatch(/^Cvik ukonči a vyber náhradu\. Cviky bez opory o ruky/)
    for (const id of ['pushups', 'dumbbell-floor-press', 'pseudo-planche-push-up-on-handles']) {
      const t = wristPainAdvice(ex(id), home)
      expect(t).toMatch(/obráť sa na fyzioterapeuta alebo lekára\.$/)
      expect(t).not.toMatch(/[\u2013\u2014]/)
    }
  })
  it('a hidden (banned) exercise is never planned nor a substitute', () => {
    const first = ids(generate(input()))[0]
    const prefs = { [first]: { exerciseId: first, favorite: false, banned: true, bannedReason: 'wrist_pain' as const, updatedAt: '' } }
    expect(ids(generate(input({ prefs })))).not.toContain(first)
    expect(wristAlternatives('pushups', { exercises, location: home, limitations: limits, prefs, history: [], rules }, []).map((a) => a.ex.id)).not.toContain(first)
  })
})

describe('what "Vymeniť cvik" offers: the variants first, then the other substitutes', () => {
  const inp = (prefs: Record<string, ExercisePref> = noPrefs) => ({ exercises, location: home, limitations: limits, prefs, history: [], rules })
  const CUR = 'drep-v-strihu', EASIER = 'drep-s-vlastnou-vahou', HARDER = 'bulharsky-drep-s-jednoruckami'
  it('the easier and the harder variant lead the list and are not repeated among the substitutes', () => {
    const { options, unavailable } = swapOptions(CUR, inp(), [CUR], NOW)
    expect(options.slice(0, 2).map((o) => [o.ex.id, o.variant])).toEqual([[EASIER, 'easier'], [HARDER, 'harder']])
    expect(unavailable).toEqual([])
    const rest = options.slice(2)
    expect(rest.length).toBeGreaterThan(0)
    expect(rest.every((o) => o.variant === undefined)).toBe(true)
    expect(rest.map((o) => o.ex.id)).toEqual(alternativesFor(CUR, inp(), [CUR], NOW).map((a) => a.ex.id).filter((id) => id !== EASIER && id !== HARDER))
  })
  it('a variant is offered also when it is already in the workout, a substitute is not', () => {
    const other = alternativesFor(CUR, inp(), [CUR], NOW).map((a) => a.ex.id).find((id) => id !== EASIER && id !== HARDER) as string
    const ids = swapOptions(CUR, inp(), [CUR, EASIER, other], NOW).options.map((o) => o.ex.id)
    expect(ids).toContain(EASIER)
    expect(ids).not.toContain(other)
  })
  it('a variant ruled out by a ban is named as unavailable and not offered', () => {
    const banned = { [HARDER]: { exerciseId: HARDER, favorite: false, banned: true, updatedAt: '' } }
    const { options, unavailable } = swapOptions(CUR, inp(banned), [CUR], NOW)
    expect(options[0]).toMatchObject({ variant: 'easier' })
    expect(options.filter((o) => o.variant).length).toBe(1)
    expect(options.map((o) => o.ex.id)).not.toContain(HARDER)
    expect(unavailable.map((u) => [u.kind, u.ex.id])).toEqual([['harder', HARDER]])
  })
  it('a variant the place has no equipment for is unavailable too', () => {
    const bare: Location = { ...home, id: 'bare', equipment: home.equipment.filter((e) => e.token === 'bodyweight') }
    const { options, unavailable } = swapOptions(CUR, { ...inp(), location: bare }, [CUR], NOW)
    expect(options.map((o) => o.ex.id)).not.toContain(HARDER)
    expect(unavailable.map((u) => u.ex.id)).toEqual([HARDER])
  })
  it('an exercise without variants gets the substitutes alone', () => {
    const plain = buildPool(exercises, home, limits, noPrefs, rules).map((p) => p.ex).find((e) => !e.progression.easier && !e.progression.harder) as Exercise
    const { options, unavailable } = swapOptions(plain.id, inp(), [plain.id], NOW)
    expect(unavailable).toEqual([])
    expect(options.map((o) => [o.ex.id, o.variant])).toEqual(alternativesFor(plain.id, inp(), [plain.id], NOW).map((a) => [a.ex.id, undefined]))
  })
})

describe('standalone corrective block ("Len korekčný blok", F-7)', () => {
  it('the corrective block of the rules on its own, with its time', () => {
    const w = correctiveOnly({ exercises, rules, location: home, limitations: limits, prefs: noPrefs })
    expect(w.blocks).toEqual([])
    expect(w.templateId).toBe(CORRECTIVE_TEMPLATE)
    expect(focusLabel(w.focus)).toBe('Korekčný blok')
    expect(w.corrective).toEqual(buildCorrective(rules, limits, exercises, home, noPrefs))
    expect(w.corrective.length).toBeGreaterThan(0)
    expect(w.estimateSec).toBe(correctiveSec(w.corrective))
    expect(w.warmupGeneral).toBe(false)
  })
  it('a standalone corrective block is not the last workout before a break', () => {
    const hist = (endedAt: string, templateId: string): HistorySession => ({ endedAt, locationId: 'home', templateId, muscleSets: {}, items: [] })
    const w = generate(input({ history: [hist('2026-11-01T10:00:00Z', 'UP-A'), hist('2026-12-09T10:00:00Z', CORRECTIVE_TEMPLATE)] }))
    expect(w.blocks[0].items[0].note).toMatch(/Prvý tréning po pauze/)
    expect(focusLabel('upper')).toBe('Horná časť')
  })
})

describe('"Navrhni mi tréning": the body part by the recovery rule (F-4)', () => {
  const session = (hoursAgo: number, muscleSets: Record<string, number>, locationId = 'home'): HistorySession => ({ endedAt: new Date(NOW.getTime() - hoursAgo * 36e5).toISOString(), locationId, templateId: 'X', muscleSets, items: [] })
  const sug = (over: Partial<SuggestInput> = {}) => suggestWorkout({ history: [], locations: [home, gym], last: {}, defaultBudgetMin: 45, now: NOW, rules, ...over })
  const upper = { chest: 3, lats: 3 }, lower = { quadriceps: 3, glutes: 2 }
  it('no workout yet: the whole body at home with the default time', () => {
    expect(sug()).toEqual({ locationId: 'home', budgetMin: 45, focus: 'full', reason: 'Zatiaľ nemáš odcvičený žiadny tréning, začni celým telom.' })
  })
  it('the part not trained for 48 h and more wins, with the reason', () => {
    const s = sug({ history: [session(20, upper), session(4 * 24 + 2, lower)] })
    expect(s.focus).toBe('lower')
    expect(s.reason).toBe('Nohy sú bez tréningu 4 dni, horná časť mala tréning pred 20 hodinami. Dnes preto dolná časť.')
    expect(sug({ history: [session(30, lower), session(3 * 24, upper)] }).focus).toBe('upper')
  })
  it('both recovered: the whole body; neither: the one trained longer ago, with a larger reserve', () => {
    const both = sug({ history: [session(3 * 24, upper), session(4 * 24, lower)] })
    expect(both.focus).toBe('full')
    expect(both.reason).toBe('Horná časť je bez tréningu 3 dni a nohy sú bez tréningu 4 dni. Obe partie sú oddýchnuté, preto celé telo.')
    const neither = sug({ history: [session(40, upper), session(20, lower)] })
    expect(neither.focus).toBe('upper')
    expect(neither.reason).toMatch(/väčšou rezervou/)
    const tie = sug({ history: [session(30, { ...upper, ...lower })] })
    expect(tie.focus).toBe('full')
    expect(tie.reason).toBe('Celé telo malo tréning pred 30 hodinami. Dnes s väčšou rezervou, bez zlyhania.')
  })
  it('a workout less than an hour ago is "pred chvíľou", from one hour on it is counted in hours', () => {
    const both = { ...upper, ...lower }
    const reason = (hoursAgo: number) => sug({ history: [session(hoursAgo, both)] }).reason
    expect(reason(0.01)).toBe('Celé telo malo tréning pred chvíľou. Dnes s väčšou rezervou, bez zlyhania.')
    expect(reason(0.9)).toBe('Celé telo malo tréning pred chvíľou. Dnes s väčšou rezervou, bez zlyhania.')
    expect(reason(1)).toBe('Celé telo malo tréning pred hodinou. Dnes s väčšou rezervou, bez zlyhania.')
    expect(reason(1.4)).toBe('Celé telo malo tréning pred hodinou. Dnes s väčšou rezervou, bez zlyhania.')
    expect(reason(2)).toBe('Celé telo malo tréning pred 2 hodinami. Dnes s väčšou rezervou, bez zlyhania.')
    // the same for one part: the upper body minutes ago, the legs yesterday
    expect(sug({ history: [session(0.2, upper), session(26, lower)] }).reason).toBe('Nohy mali tréning pred 26 hodinami, horná časť mala tréning pred chvíľou. Dnes dolná časť s väčšou rezervou, bez zlyhania.')
  })
  it('fewer than 2 sets on a muscle do not count as training it', () => {
    const s = sug({ history: [session(10, { chest: 1.5, quadriceps: 1 })] })
    expect(s.focus).toBe('full')
    expect(s.reason).toBe('Horná časť ani nohy zatiaľ nemali tréning, začni celým telom.')
  })
  it('the last chosen location and time, else the location of the last workout', () => {
    expect(sug({ last: { locId: 'gym', time: null } })).toMatchObject({ locationId: 'gym', budgetMin: null })
    expect(sug({ last: { locId: 'gone' }, history: [session(80, upper, 'gym')] }).locationId).toBe('gym')
  })
  it('the reason is Slovak without dashes', () => {
    for (const h of [[session(20, upper)], [session(100, lower)], []]) expect(sug({ history: h }).reason).not.toMatch(/[\u2013\u2014]/)
  })
})

describe('the suggestion and the wrist advice in English', () => {
  beforeEach(() => setLang('en'))
  afterEach(() => setLang('sk'))
  const session = (hoursAgo: number, muscleSets: Record<string, number>): HistorySession => ({ endedAt: new Date(NOW.getTime() - hoursAgo * 36e5).toISOString(), locationId: 'home', templateId: 'X', muscleSets, items: [] })
  const reason = (...history: HistorySession[]) => suggestWorkout({ history, locations: [home, gym], last: {}, defaultBudgetMin: 45, now: NOW, rules }).reason
  const upper = { chest: 3, lats: 3 }, lower = { quadriceps: 3, glutes: 2 }
  it('without a workout to go by', () => {
    expect(reason()).toBe('There are no workouts yet, start with the full body.')
    expect(reason(session(10, { chest: 1 }))).toBe('Neither the upper body nor the legs have been trained yet, start with the full body.')
  })
  it('the part that is recovered', () => {
    expect(reason(session(20, upper), session(98, lower))).toBe('The legs have gone 4 days without a workout, the upper body was trained 20 hours ago. So today is lower body.')
    expect(reason(session(30, lower))).toBe('The upper body has not been trained yet, the legs were trained 30 hours ago. So today is upper body.')
    expect(reason(session(72, upper), session(96, lower))).toBe('The upper body has gone 3 days without a workout and the legs have gone 4 days without a workout. Both are rested, so today is full body.')
  })
  it('neither is recovered: a larger reserve', () => {
    expect(reason(session(1, { ...upper, ...lower }))).toBe('The full body was trained an hour ago. Today with a larger reserve, not to failure.')
    expect(reason(session(0.2, upper), session(26, lower))).toBe('The legs were trained 26 hours ago, the upper body was trained a moment ago. Today is lower body with a larger reserve, not to failure.')
    expect(reason(session(40, upper), session(20, lower))).toBe('The upper body was trained 40 hours ago, the legs were trained 20 hours ago. Today is upper body with a larger reserve, not to failure.')
  })
  it('the advice when the wrist hurts', () => {
    const noHandles: Location = { ...home, id: 'x', equipment: home.equipment.filter((e) => e.token !== 'pushup_handles') }
    const end = ' If the pain lasts or comes back, see a physiotherapist or a doctor.'
    expect(wristPainAdvice(ex('pushups'), home)).toBe(`If it hurts even on handles, end the exercise and choose a substitute without hand support. Such exercises are at the top of the list.${end}`)
    expect(wristPainAdvice(ex('dips-chest-version'), gym)).toMatch(/^If it hurts even on dip bars, /)
    expect(wristPainAdvice(ex('pushups'), noHandles)).toBe(`End the exercise and choose a substitute without palm support. Such exercises are at the top of the list.${end}`)
    expect(wristPainAdvice(ex('dumbbell-floor-press'), home)).toBe(`End the exercise and choose a substitute. Exercises without hand support are at the top of the list.${end}`)
  })
})
