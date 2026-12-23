// The weekly check-in on the screens (design doc 13, section 6.8): its rows, its one main button, the maintenance offer, the
// message after a save, the history line and when the first check-in comes.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import rulesJson from '../../../data/rules.json'
import { setLang } from '../../core/i18n'
import type { CheckinResult } from '../../core/nutrition/checkin'
import type { WeekStats } from '../../core/nutrition/intake'
import type { Avg7 } from '../../core/nutrition/trend'
import type { NutritionTarget } from '../../core/nutrition/types'
import type { Rules } from '../../core/types'
import {
  checkinActions, checkinApplied, checkinHistoryLine, checkinRows, checkinSavedText, firstCheckinText, maintenanceChoice, nextCheckinDate, PROTEIN_RECALC_DEFAULT, proposalNote,
  proteinRecalcText, weekdayOn, type CheckinButton,
} from './checkinView'

const r = (rulesJson as unknown as Rules).nutrition
const NB = '\u00a0'
const DASHES = /[\u2013\u2014]/
const avg = (kg: number): Avg7 => ({ kg, n: 7, lowPrecision: false, from: '2026-12-14', to: '2026-12-20' })
const week = (o: Partial<WeekStats> = {}): WeekStats => ({ loggedDays: 6, avgKcal: 3420, avgProtein: 181, kcalDays: 6, proteinDays: 6, ...o })
const target = (o: Partial<NutritionTarget> = {}): NutritionTarget => ({
  id: 't1', validFrom: '2026-10-01', goal: 'gain', ratePctPerWeek: 0.3, proteinGPerKg: 2, kcal: 3500, proteinG: 190, fatG: 97, carbsG: 500, fiberG: 25,
  basis: { bmr: 2063, tdee: 3197, factor: 1.1, activityLevel: 'default', weightKg: 95 }, reason: 'initial', createdAt: '2026-10-01T08:00:00.000Z', updatedAt: '2026-10-01T08:00:00.000Z', ...o,
})
const result = (o: Partial<CheckinResult> = {}): CheckinResult => ({
  outcome: 'proposal', avgWeight: avg(95.4), rate: { kgPerWeek: 0.1, pctPerWeek: 0.105, spanDays: 21, lowPrecision: false, from: avg(95.1), to: avg(95.657) }, status: 'below',
  week: week(), intakeAvgKcal: 3420, intakeDays: 12, stepKcal: 200, proposalKcal: 3700, noIntakeNote: false, offerMaintenance: false, daysSinceChange: 80, sinceSetup: true, workouts: 3, ...o,
})
const view = { hideCalories: false, hideWeight: false, mode: 'full' as const, planned: 3, rules: r }

describe('checkinRows', () => {
  const onTrack = { outcome: 'on_track' as const, stepKcal: undefined, proposalKcal: undefined }
  it('weight, rate (kg first, the target rate in kg), intake of the 7 days, protein and workouts', () => {
    expect(checkinRows({ ...view, result: result(onTrack), target: target() })).toEqual([
      { label: 'Hmotnosť', value: '95,4 kg', note: 'priemer za 7 dní' },
      { label: 'Tempo', value: '+0,1 kg týždenne', note: 'cieľ asi +0,3 kg' },
      { label: 'Príjem', value: `3${NB}420 z 3${NB}500 kcal`, note: 'za 7 dní, 6 zapísaných dní' },
      { label: 'Bielkoviny', value: '181 zo 190 g' },
      { label: 'Tréningy', value: '3 z 3' },
    ])
  })
  it('a proposal and a hold for the intake show the intake of the decision window (14 days), so the row and the sentence agree', () => {
    for (const outcome of ['proposal', 'hold_adherence'] as const) {
      const rows = checkinRows({ ...view, result: result({ outcome, intakeAvgKcal: 3050, intakeDays: 11 }), target: target() })
      expect(rows[2]).toEqual({ label: 'Príjem', value: `3${NB}050 z 3${NB}500 kcal`, note: 'za 14 dní, 11 zapísaných dní' })
      expect(rows[3]).toEqual({ label: 'Bielkoviny', value: '181 zo 190 g', note: 'za 7 dní, 6 zapísaných dní' }) // the protein row names its own days
    }
  })
  it('little data: few weigh-ins, no rate yet, no complete logged day', () => {
    const rows = checkinRows({ ...view, result: result({ outcome: 'hold_data', stepKcal: undefined, proposalKcal: undefined, avgWeight: null, rate: null, status: null, intakeAvgKcal: null, intakeDays: 0, week: week({ loggedDays: 0, avgKcal: null, avgProtein: null, kcalDays: 0, proteinDays: 0 }) }), target: target() })
    expect(rows.map((x) => x.value)).toEqual(['málo vážení', 'zatiaľ sa nedá určiť', 'málo zápisov', 'málo zápisov', '3 z 3'])
    expect(rows.map((x) => x.note)).toEqual([undefined, undefined, 'za 7 dní', undefined, undefined])
  })
  it('maintenance: the target rate is "no change"; one logged day is "1 zapísaný deň"', () => {
    const rows = checkinRows({ ...view, result: result({ ...onTrack, rate: { kgPerWeek: -0.14, pctPerWeek: -0.15, spanDays: 21, lowPrecision: false, from: avg(95), to: avg(94.9) }, week: week({ kcalDays: 1 }) }), target: target({ goal: 'maintain', ratePctPerWeek: 0 }) })
    expect(rows[1]).toMatchObject({ value: '-0,1 kg týždenne', note: 'cieľ bez zmeny' })
    expect(rows[2].note).toBe('za 7 dní, 1 zapísaný deň')
  })
  it('workouts against the plan with the right preposition', () => {
    expect(checkinRows({ ...view, planned: 4, result: result(onTrack), target: target() }).at(-1)).toEqual({ label: 'Tréningy', value: '3 zo 4' })
  })
  it('hidden calories: no kcal anywhere; the protein row then names its days', () => {
    const rows = checkinRows({ ...view, hideCalories: true, result: result({ outcome: 'hidden', stepKcal: undefined, proposalKcal: undefined }), target: target() })
    expect(rows.map((x) => x.label)).toEqual(['Hmotnosť', 'Tempo', 'Bielkoviny', 'Tréningy'])
    expect(rows[2]).toMatchObject({ value: '181 zo 190 g', note: 'za 7 dní, 6 zapísaných dní' })
    expect(JSON.stringify(rows)).not.toMatch(/kcal/)
  })
  it('hidden weight: no weight and no rate in kilograms', () => {
    const rows = checkinRows({ ...view, hideWeight: true, result: result(), target: target() })
    expect(rows.map((x) => x.label)).toEqual(['Príjem', 'Bielkoviny', 'Tréningy'])
    expect(JSON.stringify(rows)).not.toMatch(/kg/)
  })
  it('weight only mode: no intake and no protein rows', () => {
    expect(checkinRows({ ...view, mode: 'weight_only', result: result({ noIntakeNote: true }), target: target() }).map((x) => x.label)).toEqual(['Hmotnosť', 'Tempo', 'Tréningy'])
  })
})

describe('checkinActions (one main button)', () => {
  it('a proposal: accept the new energy (main) or keep the current one', () => {
    expect(checkinActions(result(), target(), false)).toEqual({
      primary: { label: `Prijať 3${NB}700 kcal`, decision: 'accepted' }, secondary: { label: `Nechať 3${NB}500 kcal`, decision: 'declined' }, proposal: true,
    })
  })
  it('the safety proposal works the same; with hidden calories the buttons say the direction without numbers', () => {
    expect(checkinActions(result({ outcome: 'safety', stepKcal: 250, proposalKcal: 3750 }), target(), false).primary.label).toBe(`Prijať 3${NB}750 kcal`)
    expect(checkinActions(result({ outcome: 'safety', stepKcal: 250, proposalKcal: 3750 }), target(), true)).toEqual({
      primary: { label: 'Zvýšiť cieľ', decision: 'accepted' }, secondary: { label: 'Nechať', decision: 'declined' }, proposal: true,
    })
    expect(checkinActions(result({ stepKcal: -250, proposalKcal: 3250 }), target(), true).primary.label).toBe('Znížiť cieľ')
  })
  it('every other result (and a safety result without room) has the single button "Rozumiem"', () => {
    const one = { primary: { label: 'Rozumiem' }, proposal: false }
    for (const outcome of ['on_track', 'hold_data', 'hold_adherence', 'hidden', 'floor'] as const) {
      expect(checkinActions(result({ outcome, stepKcal: undefined, proposalKcal: undefined }), target(), false)).toEqual(one)
    }
    expect(checkinActions(result({ outcome: 'safety', stepKcal: undefined, proposalKcal: undefined }), target(), false)).toEqual(one)
  })
})

describe('maintenanceChoice', () => {
  it('the offer of the check-in (long weight loss or stalled main exercises)', () => {
    expect(maintenanceChoice(result({ offerMaintenance: true }), 'lose')).toBe('offer')
  })
  it('the lower edge of the range of a lose or gain goal offers maintenance too; not to a person who maintains', () => {
    const floor = result({ outcome: 'floor', floorSide: 'low', stepKcal: undefined, proposalKcal: undefined })
    expect(maintenanceChoice(floor, 'lose')).toBe('floor')
    expect(maintenanceChoice(floor, 'gain')).toBe('floor')
    expect(maintenanceChoice(floor, 'maintain')).toBeNull()
    expect(maintenanceChoice({ ...floor, floorSide: 'high' }, 'gain')).toBeNull()
    expect(maintenanceChoice(result(), 'gain')).toBeNull()
  })
})

describe('proteinRecalcText', () => {
  it('the new protein for the new weight against the current one', () => {
    expect(proteinRecalcText(result({ proteinRecalc: { proteinG: 194, weightKg: 97.3 } }), target(), r, false)).toBe('Hmotnosť sa ti zmenila o 2 kg alebo viac. Bielkoviny podľa novej hmotnosti: 194 g (teraz 190 g).')
    expect(proteinRecalcText(result(), target(), r, false)).toBeNull()
  })
  it('hidden weight: no kilograms of the body', () => {
    expect(proteinRecalcText(result({ proteinRecalc: { proteinG: 194, weightKg: 97.3 } }), target(), r, true)).toBe('Bielkoviny podľa aktuálnej hmotnosti: 194 g (teraz 190 g).')
  })
})

describe('what a button of the check-in applies (the protein only by the person\'s explicit choice)', () => {
  const offer = result({ proteinRecalc: { proteinG: 194, weightKg: 97.3 } })
  const keep: CheckinButton = { label: 'Nechať', decision: 'declined' }, accept: CheckinButton = { label: 'Prijať', decision: 'accepted' }, ok: CheckinButton = { label: 'Rozumiem' }
  it('the switch "Upraviť bielkoviny" is off by default', () => {
    expect(PROTEIN_RECALC_DEFAULT).toBe(false)
  })
  it('with the switch off no button applies the protein', () => {
    for (const b of [keep, accept, ok]) expect(checkinApplied(b, PROTEIN_RECALC_DEFAULT, offer)).toEqual({ decision: b.decision, acceptProtein: false })
  })
  it('with the switch on the pressed button applies it, whatever the decision on the energy', () => {
    for (const b of [keep, accept, ok]) expect(checkinApplied(b, true, offer)).toEqual({ decision: b.decision, acceptProtein: true })
  })
  it('nothing to apply without an offer', () => {
    expect(checkinApplied(accept, true, result())).toEqual({ decision: 'accepted', acceptProtein: false })
  })
})

describe('proposalNote', () => {
  it('a usual step is small; a target raised to the safety floor says why the step is larger', () => {
    const note = 'Cieľ môžeš kedykoľvek upraviť vo Viac > Strava a cieľ.'
    expect(proposalNote(result(), target(), r)).toBe(`Prepočet je orientačný, preto je krok malý. ${note}`)
    expect(proposalNote(result({ stepKcal: 250, proposalKcal: 3850 }), target(), r)).toBe(`Súčasný cieľ je pod bezpečnou hranicou, preto je krok väčší. ${note}`)
  })
})

describe('checkinSavedText', () => {
  const base = { result: result({ proteinRecalc: { proteinG: 194, weightKg: 97.3 } }), target: target(), hideCalories: false }
  it('says the new target only when the target changed', () => {
    expect(checkinSavedText({ ...base, decision: 'accepted', acceptProtein: false })).toBe(`Cieľ zmenený: 3${NB}700 kcal · 190 g bielkovín`)
    expect(checkinSavedText({ ...base, decision: 'accepted', acceptProtein: true })).toBe(`Cieľ zmenený: 3${NB}700 kcal · 194 g bielkovín`)
    expect(checkinSavedText({ ...base, decision: 'declined', acceptProtein: true })).toBe(`Cieľ zmenený: 3${NB}500 kcal · 194 g bielkovín`)
    expect(checkinSavedText({ ...base, decision: 'declined', acceptProtein: false })).toBeNull()
    expect(checkinSavedText({ ...base, acceptProtein: false })).toBeNull()
    expect(checkinSavedText({ ...base, result: result(), acceptProtein: true })).toBeNull() // nothing offered, nothing changes
  })
  it('without kcal when the calories are hidden', () => {
    expect(checkinSavedText({ ...base, hideCalories: true, decision: 'accepted', acceptProtein: false })).toBe('Cieľ zmenený')
    expect(checkinSavedText({ ...base, hideCalories: true, decision: 'accepted', acceptProtein: true })).toBe('Cieľ zmenený: 194 g bielkovín')
  })
})

describe('checkinHistoryLine', () => {
  const line = (o: { outcome: CheckinResult['outcome']; proposalKcal?: number; decision?: 'accepted' | 'declined'; targetId?: string }, hide = false) => checkinHistoryLine({ date: '2026-12-21', ...o }, hide)
  it('the day and a short phrase per result; a proposal with "prijaté" or "ponechané"', () => {
    expect(line({ outcome: 'proposal', proposalKcal: 3700, decision: 'accepted' })).toBe(`21. 12. 2026 · Návrh 3${NB}700 kcal · prijaté`)
    expect(line({ outcome: 'proposal', proposalKcal: 3700, decision: 'declined' })).toBe(`21. 12. 2026 · Návrh 3${NB}700 kcal · ponechané`)
    expect(line({ outcome: 'safety', proposalKcal: 2950, decision: 'accepted' })).toBe(`21. 12. 2026 · Rýchly úbytok hmotnosti · návrh 2${NB}950 kcal · prijaté`)
    expect(line({ outcome: 'safety' })).toBe('21. 12. 2026 · Rýchly úbytok hmotnosti')
    expect(line({ outcome: 'on_track' })).toBe('21. 12. 2026 · Tempo sedí')
    expect(line({ outcome: 'hold_data' })).toBe('21. 12. 2026 · Málo dát na úpravu')
    expect(line({ outcome: 'hold_adherence' })).toBe('21. 12. 2026 · Príjem sa líšil od cieľa')
    expect(line({ outcome: 'hidden' })).toBe('21. 12. 2026 · Bez návrhu kalórií')
    expect(line({ outcome: 'floor' })).toBe('21. 12. 2026 · Cieľ na hranici rozsahu')
  })
  it('a protein change without an accepted energy is named; no kcal with hidden calories', () => {
    expect(line({ outcome: 'on_track', targetId: 't2' })).toBe('21. 12. 2026 · Tempo sedí · bielkoviny upravené')
    expect(line({ outcome: 'proposal', proposalKcal: 3700, decision: 'declined', targetId: 't2' })).toBe(`21. 12. 2026 · Návrh 3${NB}700 kcal · ponechané · bielkoviny upravené`)
    expect(line({ outcome: 'proposal', proposalKcal: 3700, decision: 'accepted', targetId: 't2' })).toBe(`21. 12. 2026 · Návrh 3${NB}700 kcal · prijaté`)
    expect(line({ outcome: 'safety', proposalKcal: 2950, decision: 'accepted' }, true)).toBe('21. 12. 2026 · Rýchly úbytok hmotnosti · návrh úpravy cieľa · prijaté')
    expect(line({ outcome: 'proposal', proposalKcal: 3700, decision: 'declined' }, true)).toBe('21. 12. 2026 · Návrh úpravy cieľa · ponechané')
  })
})

describe('when the first check-in comes', () => {
  const rules = { minDaysWithTarget: r.checkin.minDaysWithTarget, minDaysBetweenCheckins: r.checkin.minDaysBetweenCheckins }
  it('the first chosen weekday once the target is a week old', () => {
    // 2026-12-20 is a Sunday; target set that day: Monday 12-21 is too early, Monday 12-28 is the first
    expect(nextCheckinDate({ ...rules, today: '2026-12-20', weekday: 1, firstTargetDate: '2026-12-20', lastCheckinDate: null })).toBe('2026-12-28')
    expect(nextCheckinDate({ ...rules, today: '2026-12-20', weekday: 1, firstTargetDate: '2026-12-10', lastCheckinDate: null })).toBe('2026-12-21')
    expect(nextCheckinDate({ ...rules, today: '2026-12-20', weekday: 4, firstTargetDate: '2026-12-01', lastCheckinDate: null })).toBe('2026-12-20') // due since Thursday
    expect(nextCheckinDate({ ...rules, today: '2026-12-20', weekday: 1, firstTargetDate: null, lastCheckinDate: null })).toBeNull()
  })
  it('the weekday with its preposition and the sentence of the first steps', () => {
    expect([1, 2, 3, 4, 5, 6, 7].map(weekdayOn)).toEqual(['v pondelok', 'v utorok', 'v stredu', 'vo štvrtok', 'v piatok', 'v sobotu', 'v nedeľu'])
    expect(firstCheckinText('2026-12-28')).toBe('Príde v pondelok 28. 12.')
    expect(firstCheckinText('2026-12-24')).toBe('Príde vo štvrtok 24. 12.')
  })
})

describe('check-in view texts', () => {
  it('never use an en or em dash', () => {
    const all = [
      ...checkinRows({ ...view, result: result(), target: target() }).map((x) => x.value), checkinActions(result(), target(), false).primary.label,
      proteinRecalcText(result({ proteinRecalc: { proteinG: 194, weightKg: 97.3 } }), target(), r, false) ?? '', checkinHistoryLine({ date: '2026-12-21', outcome: 'safety', proposalKcal: 2950, decision: 'declined' }, false),
      proposalNote(result({ proposalKcal: 3850 }), target(), r),
    ]
    for (const s of all) expect(s).not.toMatch(DASHES)
  })
})

describe('the check-in in English', () => {
  beforeEach(() => setLang('en'))
  afterEach(() => setLang('sk'))
  it('the rows', () => {
    expect(checkinRows({ ...view, result: result({ outcome: 'on_track' }), target: target() })).toEqual([
      { label: 'Weight', value: '95.4 kg', note: '7-day average' },
      { label: 'Pace', value: '+0.1 kg a week', note: 'target about +0.3 kg' },
      { label: 'Intake', value: '3,420 of 3,500 kcal', note: 'over 7 days, 6 days logged' },
      { label: 'Protein', value: '181 of 190 g' },
      { label: 'Workouts', value: '3 of 3' },
    ])
    const little = checkinRows({ ...view, result: result({ outcome: 'hold_data', avgWeight: null, rate: null, status: null, week: week({ avgKcal: null, avgProtein: null, kcalDays: 0, proteinDays: 0 }) }), target: target() })
    expect(little.map((x) => x.value)).toEqual(['too few weigh-ins', 'not known yet', 'too few logs', 'too few logs', '3 of 3'])
    expect(little[2].note).toBe('over 7 days')
    const one = checkinRows({ ...view, result: result({ outcome: 'on_track', week: week({ kcalDays: 1 }) }), target: target({ goal: 'maintain', ratePctPerWeek: 0 }) })
    expect([one[1].note, one[2].note]).toEqual(['target: no change', 'over 7 days, 1 day logged'])
  })
  it('the buttons', () => {
    const a = checkinActions(result(), target(), false)
    expect([a.primary.label, a.secondary?.label]).toEqual(['Accept 3,700 kcal', 'Keep 3,500 kcal'])
    const up = checkinActions(result(), target(), true)
    expect([up.primary.label, up.secondary?.label]).toEqual(['Raise target', 'Keep'])
    expect(checkinActions(result({ proposalKcal: 3250 }), target(), true).primary.label).toBe('Lower target')
    expect(checkinActions(result({ outcome: 'on_track', proposalKcal: undefined }), target(), false).primary.label).toBe('Got it')
  })
  it('the notes and the message after a save', () => {
    const later = 'You can change the target at any time in More > Food and goal.'
    expect(proposalNote(result(), target(), r)).toBe(`The calculation is approximate, so the step is small. ${later}`)
    expect(proposalNote(result({ proposalKcal: 3850 }), target(), r)).toBe(`The current target is below the safe limit, so the step is larger. ${later}`)
    const offer = result({ proteinRecalc: { proteinG: 194, weightKg: 97.3 } })
    expect(proteinRecalcText(offer, target(), r, false)).toBe('Your weight has changed by 2 kg or more. Protein for the new weight: 194 g (now 190 g).')
    expect(proteinRecalcText(offer, target(), r, true)).toBe('Protein for your current weight: 194 g (now 190 g).')
    const saved = { result: offer, target: target(), decision: 'accepted' as const }
    expect(checkinSavedText({ ...saved, acceptProtein: true, hideCalories: false })).toBe('Target changed: 3,700 kcal · 194 g protein')
    expect(checkinSavedText({ ...saved, acceptProtein: true, hideCalories: true })).toBe('Target changed: 194 g protein')
    expect(checkinSavedText({ ...saved, acceptProtein: false, hideCalories: true })).toBe('Target changed')
  })
  it('the history', () => {
    const line = (o: { outcome: CheckinResult['outcome']; proposalKcal?: number; decision?: 'accepted' | 'declined'; targetId?: string }, hide = false) => checkinHistoryLine({ date: '2026-12-21', ...o }, hide)
    expect(line({ outcome: 'proposal', proposalKcal: 3700, decision: 'accepted' })).toBe('21 Dec 2026 · Proposal 3,700 kcal · accepted')
    expect(line({ outcome: 'proposal', proposalKcal: 3700, decision: 'declined', targetId: 't2' })).toBe('21 Dec 2026 · Proposal 3,700 kcal · kept · protein changed')
    expect(line({ outcome: 'proposal', proposalKcal: 3700, decision: 'declined' }, true)).toBe('21 Dec 2026 · Proposed change of the target · kept')
    expect(line({ outcome: 'safety', proposalKcal: 2950, decision: 'accepted' })).toBe('21 Dec 2026 · Fast weight loss · proposal 2,950 kcal · accepted')
    expect((['hidden', 'hold_data', 'on_track', 'hold_adherence', 'floor'] as const).map((outcome) => line({ outcome }).slice(14))).toEqual([
      'No calorie proposal', 'Too little data for a change', 'Pace is right', 'Intake differed from the target', 'Target at the edge of the range',
    ])
  })
  it('when the first check-in comes', () => {
    expect([1, 2, 3, 4, 5, 6, 7].map(weekdayOn)).toEqual(['on Monday', 'on Tuesday', 'on Wednesday', 'on Thursday', 'on Friday', 'on Saturday', 'on Sunday'])
    expect(firstCheckinText('2026-12-28')).toBe('Comes on Monday 28 Dec')
  })
})
