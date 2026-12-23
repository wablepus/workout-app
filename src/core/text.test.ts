import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setLang } from './i18n'
import { addDays, bestSetText, cap, count, daysBetween, distinctAliases, doseText, firstLoadRule, fmtDate, fmtDateTime, fmtDec, fmtDuration, fromCount, fmtInt, fmtKg, fmtLoad, fmtRange, fmtSigned, lastTimeText, loadGainText, loadingParts, loadingShort, loadingText, noLoadText, parseDay, plural, rirSentence, rirText, rxFacts, rxText, setLoggedText, setSummary, setTargetParts, setsDoneText, setsLeftText, setsOfText, swapHint, warmupCells, warmupText } from './text'
import type { Rx } from './types'

const rx = (over: Partial<Rx> = {}): Rx => ({ sets: 3, reps: [8, 12], rir: [1, 2], restSec: 90, loadKg: null, implementsCount: null, ...over })

describe('Slovak counts', () => {
  it('one, two to four and five or more take different forms', () => {
    expect(count(1, 'séria', 'série', 'sérií')).toBe('1 séria')
    expect(count(3, 'séria', 'série', 'sérií')).toBe('3 série')
    expect(count(5, 'séria', 'série', 'sérií')).toBe('5 sérií')
    expect(count(0, 'tréning', 'tréningy', 'tréningov')).toBe('0 tréningov')
    expect(count(2, 'rozcvičková séria', 'rozcvičkové série', 'rozcvičkových sérií')).toBe('2 rozcvičkové série')
    expect(plural(12, 'cvik', 'cviky', 'cvikov')).toBe('cvikov')
  })
  it('numbers use a decimal comma and messages start with a capital letter', () => {
    expect(fmtDec(0.14)).toBe('0,1')
    expect(fmtDec(6.08)).toBe('6,1')
    expect(cap('ťah zhora sa tu nedá urobiť')).toBe('Ťah zhora sa tu nedá urobiť')
    expect(cap('')).toBe('')
  })
})

describe('prescriptions in plain words', () => {
  it('the reserve replaces the RIR abbreviation', () => {
    expect(rirText([1, 2])).toBe('rezerva 1-2')
    expect(rxText(rx())).toBe('3 × 8-12 · rezerva 1-2')
    expect(fmtRange([10, 10])).toBe('10')
  })
  it('unilateral exercises say the count is per side', () => {
    expect(rxText(rx(), { unilateral: true })).toBe('3 × 8-12 na každú stranu · rezerva 1-2')
    expect(rxText(rx({ reps: undefined, hold: [20, 40], rir: null }), { unilateral: true })).toBe('3 × výdrž 20-40 s na každú stranu')
    expect(setTargetParts(rx(), { unilateral: true })).toEqual(['8-12 opak. na každú stranu', 'rezerva 1-2'])
  })
  it('reps with a hold are written out instead of "1 × 10 × 6 s"', () => {
    expect(rxText(rx({ sets: 1, reps: [10, 10], hold: [6, 6], rir: null }))).toBe('10 opakovaní, každé s výdržou 6 s')
    expect(rxText(rx({ sets: 2, reps: [3, 3], hold: [5, 5], rir: null }))).toBe('2 série: 3 opakovania, každé s výdržou 5 s')
    expect(setTargetParts(rx({ sets: 1, reps: [10, 10], hold: [6, 6], rir: null }))).toEqual(['10 opakovaní, každé s výdržou 6 s'])
    expect(doseText({ sets: 1, reps: 10, holdSec: 6 })).toBe('10 opakovaní, každé s výdržou 6 s')
    expect(doseText({ sets: 1, reps: 15 })).toBe('15 opakovaní')
    expect(doseText({ sets: 2, reps: 1 })).toBe('2 × 1 opak.')
    expect(doseText({ sets: 1, holdSec: 30 })).toBe('výdrž 30 s')
  })
  it('load of two dumbbells is always "na činku"', () => {
    expect(rxText(rx({ loadKg: 8, implementsCount: 2 }))).toBe('3 × 8-12 · rezerva 1-2 · 8 kg na činku')
    expect(fmtLoad(10.5, 2)).toBe('10,5 kg na činku')
    expect(fmtLoad(13, 1)).toBe('13 kg')
    expect(fmtLoad(null, 2)).toBe('vlastná váha')
  })
  it('the reserve as an instruction agrees in number', () => {
    expect(rirSentence([1, 2])).toBe('Sériu ukonči, keď cítiš, že zvládneš ešte 1-2 opakovania.')
    expect(rirSentence([0, 1])).toBe('Sériu ukonči, keď cítiš, že zvládneš ešte najviac 1 opakovanie.')
    expect(rirSentence([3, 5])).toBe('Sériu ukonči, keď cítiš, že zvládneš ešte 3-5 opakovaní.')
    expect(rirSentence([0, 0])).toBe('Sériu ukonči, keď cítiš, že ďalšie opakovanie už nezvládneš.')
  })
})

describe('a running time', () => {
  it('is minutes and seconds up to an hour', () => {
    expect(fmtDuration(0)).toBe('0:00')
    expect(fmtDuration(5)).toBe('0:05')
    expect(fmtDuration(90)).toBe('1:30')
    expect(fmtDuration(59 * 60 + 59)).toBe('59:59')
  })
  it('gets hours from 60 minutes on, with minutes in two digits', () => {
    expect(fmtDuration(3600)).toBe('1:00:00')
    expect(fmtDuration(75 * 60 + 12)).toBe('1:15:12')
    expect(fmtDuration(372 * 60 + 45)).toBe('6:12:45')
    expect(fmtDuration(10 * 3600 + 5 * 60 + 7)).toBe('10:05:07')
  })
  it('rounds to whole seconds without ever showing 60 seconds, and a negative time is zero', () => {
    expect(fmtDuration(59.6)).toBe('1:00')
    expect(fmtDuration(3599.5)).toBe('1:00:00')
    expect(fmtDuration(-3)).toBe('0:00')
  })
})

describe('how to choose the first weight', () => {
  it('names the top of the rep range and the target reserve', () => {
    expect(firstLoadRule(rx())).toBe('Vyber váhu, s ktorou zvládneš 12 opakovaní a ešte ti ostanú 1-2 v rezerve.')
    expect(firstLoadRule(rx({ reps: [6, 10], rir: [1, 3] }))).toBe('Vyber váhu, s ktorou zvládneš 10 opakovaní a ešte ti ostanú 1-3 v rezerve.')
  })
  it('the words agree with the numbers', () => {
    expect(firstLoadRule(rx({ reps: [1, 1], rir: [1, 1] }))).toBe('Vyber váhu, s ktorou zvládneš 1 opakovanie a ešte ti ostane 1 v rezerve.')
    expect(firstLoadRule(rx({ reps: [3, 4], rir: [2, 2] }))).toBe('Vyber váhu, s ktorou zvládneš 4 opakovania a ešte ti ostanú 2 v rezerve.')
    expect(firstLoadRule(rx({ reps: [15, 20], rir: [3, 5] }))).toBe('Vyber váhu, s ktorou zvládneš 20 opakovaní a ešte ti ostane 3-5 v rezerve.')
  })
  it('a reserve from zero is an upper limit and a reserve of zero is said in words', () => {
    expect(firstLoadRule(rx({ rir: [0, 2] }))).toBe('Vyber váhu, s ktorou zvládneš 12 opakovaní a ešte ti ostanú najviac 2 v rezerve.')
    expect(firstLoadRule(rx({ rir: [0, 1] }))).toBe('Vyber váhu, s ktorou zvládneš 12 opakovaní a ešte ti ostane najviac 1 v rezerve.')
    expect(firstLoadRule(rx({ rir: [0, 0] }))).toBe('Vyber váhu, s ktorou zvládneš 12 opakovaní a ďalšie by už nešlo.')
  })
  it('without a reserve only the repetitions are named, and a unilateral exercise counts per side', () => {
    expect(firstLoadRule(rx({ rir: null }))).toBe('Vyber váhu, s ktorou zvládneš 12 opakovaní.')
    expect(firstLoadRule(rx(), { unilateral: true })).toBe('Vyber váhu, s ktorou zvládneš 12 opakovaní na každú stranu a ešte ti ostanú 1-2 v rezerve.')
  })
  it('without a rep range there is no number to aim at', () => {
    expect(firstLoadRule(rx({ reps: undefined, hold: [20, 40], rir: null }))).toBe('Vyber váhu, s ktorou začneš.')
  })
})

describe('status after a logged set', () => {
  it('names the set, or just says it is logged for a corrective item', () => {
    expect(setLoggedText({ setIndex: 1 })).toBe('Séria 1 zapísaná')
    expect(setLoggedText({ setIndex: 1, corrective: true })).toBe('Zapísané')
  })
  it('names the exercise the screen moves to', () => {
    expect(setLoggedText({ setIndex: 3, nextName: 'Kľuk so širokým úchopom' })).toBe('Séria 3 zapísaná · ďalej Kľuk so širokým úchopom')
    expect(setLoggedText({ setIndex: 1, corrective: true, nextName: 'Mačka a krava' })).toBe('Zapísané · ďalej Mačka a krava')
    expect(setLoggedText({ setIndex: 2, nextName: null })).toBe('Séria 2 zapísaná')
  })
})

describe('warm-up sets as rows of the set table', () => {
  it('one row per set: the weight and the reps, a range of reps as written in the rule', () => {
    expect(warmupCells([{ loadKg: 27.5, reps: 6 }, { loadKg: 47.5, reps: [3, 6] }])).toEqual([['27,5 kg', '6'], ['47,5 kg', '3-6']])
    expect(warmupCells([])).toEqual([])
  })
})

describe('what "Vymeniť cvik" offers, as the line under it in the menu', () => {
  it('names the variants the exercise has', () => {
    expect(swapHint({ easier: 'a', harder: 'b' })).toBe('Ľahší alebo ťažší variant, alebo iný cvik')
    expect(swapHint({ easier: 'a', harder: null })).toBe('Ľahší variant alebo iný cvik')
    expect(swapHint({ easier: null, harder: 'b' })).toBe('Ťažší variant alebo iný cvik')
  })
  it('says nothing for an exercise without variants', () => {
    expect(swapHint({ easier: null, harder: null })).toBe('')
  })
})

describe('sets left in the plan', () => {
  it('the verb and the noun follow the count', () => {
    expect(setsLeftText(1)).toBe('Zostáva 1 séria.')
    expect(setsLeftText(3)).toBe('Zostávajú 3 série.')
    expect(setsLeftText(11)).toBe('Zostáva 11 sérií.')
  })
})

describe('prescription as labelled values', () => {
  const facts = (...a: Parameters<typeof rxFacts>) => rxFacts(...a).map((f) => `${f.label}: ${f.value}`)
  it('sets, reps, load, reserve and rest are separate values', () => {
    expect(facts(rx({ loadKg: 8, implementsCount: 2 }), { rest: { sec: 90 } })).toEqual(['Série: 3', 'Opakovania: 8-12', 'Váha: 8 kg na činku', 'Rezerva: 1-2', 'Prestávka: 90 s'])
  })
  it('the rest of a superset is after the round, and without a rest there is no value for it', () => {
    expect(facts(rx(), { rest: { sec: 60, round: true } }).at(-1)).toBe('Prestávka po kole: 60 s')
    expect(facts(rx({ rir: null }))).toEqual(['Série: 3', 'Opakovania: 8-12'])
  })
  it('unilateral exercises say the count is per side', () => {
    expect(facts(rx({ rir: null }), { unilateral: true })).toEqual(['Série: 3', 'Opakovania na každú stranu: 8-12'])
    expect(facts(rx({ reps: undefined, hold: [20, 40], rir: null }), { unilateral: true })).toEqual(['Série: 3', 'Výdrž na každú stranu: 20-40 s'])
  })
  it('reps with a hold name both values', () => {
    expect(facts(rx({ sets: 1, reps: [10, 10], hold: [6, 6], rir: null }))).toEqual(['Séria: 1', 'Opakovania: 10', 'Každé s výdržou: 6 s'])
  })
  it('no label or value carries a separator', () => {
    for (const f of rxFacts(rx({ loadKg: 8, implementsCount: 2 }), { unilateral: true, rest: { sec: 90 } })) expect(`${f.label}${f.value}`).not.toContain('·')
  })
})

describe('what was done the previous time', () => {
  it('a load comes with its unit and the repetitions with theirs', () => {
    expect(lastTimeText({ loadKg: 60, values: [8, 8, 7] })).toBe('60 kg × 8, 8, 7 opak.')
    expect(lastTimeText({ loadKg: 10.5, values: [10, 9], implementsCount: 2 })).toBe('10,5 kg na činku × 10, 9 opak.')
    expect(lastTimeText({ loadKg: 60, values: [6], noLoad: noLoadText() })).toBe('60 kg × 6 opak.')
  })
  it('an optional load that was left out is named, a backpack by its own name', () => {
    expect(lastTimeText({ loadKg: null, values: [6], noLoad: noLoadText() })).toBe('bez záťaže × 6 opak.')
    expect(lastTimeText({ loadKg: null, values: [12, 10], noLoad: noLoadText(true) })).toBe('bez batohu × 12, 10 opak.')
  })
  it('an exercise with no load to choose shows the repetitions only, holds are in seconds', () => {
    expect(lastTimeText({ loadKg: null, values: [8, 8, 7] })).toBe('8, 8, 7 opak.')
    expect(lastTimeText({ loadKg: null, values: [30, 25], unit: 'hold' })).toBe('30, 25 s')
    expect(lastTimeText({ loadKg: 5, values: [40], unit: 'hold' })).toBe('5 kg × 40 s')
  })
  it('nothing done gives no text, and no number is left without a unit', () => {
    expect(lastTimeText({ loadKg: 60, values: [] })).toBe('')
    for (const t of [lastTimeText({ loadKg: null, values: [6] }), lastTimeText({ loadKg: null, values: [6], noLoad: noLoadText() }), lastTimeText({ loadKg: 20, values: [6] })]) expect(t).toMatch(/ opak\.$/)
  })
  it('the no-load option is never a bare "Bez"', () => {
    expect(noLoadText()).toBe('Bez záťaže')
    expect(noLoadText(true)).toBe('Bez batohu')
  })
})

describe('logged sets of the prescribed ones', () => {
  it('the preposition and the noun follow the prescribed count', () => {
    expect(setsOfText(2, 3)).toBe('2 z 3 sérií')
    expect(setsOfText(1, 4)).toBe('1 zo 4 sérií')
    expect(setsOfText(0, 1)).toBe('0 z 1 série')
  })
  it('the statement agrees with the number of logged sets', () => {
    expect(setsDoneText(3, 3)).toBe('3 z 3 sérií hotové')
    expect(setsDoneText(1, 1)).toBe('1 z 1 série hotová')
    expect(setsDoneText(5, 5)).toBe('5 z 5 sérií hotových')
    expect(setsDoneText(4, 4)).toBe('4 zo 4 sérií hotové')
  })
  it('more sets than prescribed are counted as they are', () => {
    expect(setsDoneText(4, 3)).toBe('4 série hotové, v pláne 3')
    expect(setsDoneText(2, 1)).toBe('2 série hotové, v pláne 1')
  })
})

describe('what went well in the summary', () => {
  const change = (name: string, now: number | null, before: number | null, trend: 'up' | 'same' | 'down' | null = 'up') =>
    ({ name, entry: { trend, best: { loadKg: now }, prev: { loadKg: before } } })
  it('names the exercise whose weight went up, or counts them', () => {
    expect(loadGainText([change('Drep', 62.5, 60), change('Tlak', 40, 40)])).toBe('Oproti minulému tréningu stúpla váha pri cviku Drep.')
    expect(loadGainText([change('Drep', 62.5, 60), change('Tlak', 42.5, 40)])).toBe('Oproti minulému tréningu stúpla váha pri 2 cvikoch.')
  })
  it('says nothing when no weight went up', () => {
    expect(loadGainText([])).toBeNull()
    expect(loadGainText([change('Drep', 60, 60), change('Tlak', 40, 42.5, 'down'), change('Kľuk', null, null)])).toBeNull()
    expect(loadGainText([{ name: 'Drep', entry: { trend: null, best: { loadKg: 60 }, prev: null } }])).toBeNull()
  })
})

describe('aliases shown with the names', () => {
  it('drops aliases that repeat a name or each other', () => {
    expect(distinctAliases(['Drep s jednoručkami', 'Dumbbell Squat'], ['dumbbell squat', 'Goblet', 'goblet', 'Drep s jednoručkami', 'DB squat'])).toEqual(['Goblet', 'DB squat'])
  })
})

describe('numbers and dates for nutrition', () => {
  it('fmtInt rounds and separates thousands with a non-breaking space', () => {
    expect(fmtInt(3500)).toBe('3\u00a0500')
    expect(fmtInt(950)).toBe('950')
    expect(fmtInt(12345.6)).toBe('12\u00a0346')
  })
  it('fmtSigned writes a sign, a decimal comma and a plain hyphen as the minus', () => {
    expect(fmtSigned(0.3)).toBe('+0,3')
    expect(fmtSigned(-0.46)).toBe('-0,5')
    expect(fmtSigned(0)).toBe('0,0')
    expect(fmtSigned(0.285, 2)).toBe('+0,29')
    expect(fmtSigned(-0.04)).toBe('0,0') // no "-0,0"
  })
  it('addDays crosses the end of a month, a year and a daylight saving change', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28')
    expect(addDays('2027-03-28', 1)).toBe('2027-03-29') // DST change in Europe
  })
  it('daysBetween counts whole days, also over a daylight saving change', () => {
    expect(daysBetween('2026-12-20', '2027-01-10')).toBe(21)
    expect(daysBetween('2027-03-27', '2027-03-29')).toBe(2)
    expect(daysBetween('2026-12-20', '2026-12-19')).toBe(-1)
  })
  it('parseDay reads a day as a local date', () => {
    const d = parseDay('2026-12-20')
    expect([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours()]).toEqual([2026, 11, 20, 0])
  })
})

describe('fromCount', () => {
  it('uses zo before numbers spoken with s, z, š or ž', () => {
    // štyroch, šiestich, siedmich, štrnástich, šestnástich, sedemnástich, štyridsiatich, šesťdesiatich, sedemdesiatich
    for (const n of [4, 6, 7, 14, 16, 17, 40, 47, 60, 66, 70, 79]) expect(fromCount(n)).toBe('zo')
    for (const n of [1, 2, 3, 5, 8, 9, 10, 12, 13, 20, 24, 30, 50, 80, 90, 99]) expect(fromCount(n)).toBe('z')
  })
  it('hundreds and thousands follow their first spoken word (sto, štyristo, tisíc, štyritisíc)', () => {
    for (const n of [100, 101, 190, 400, 650, 700, 4000, 4200, 6000, 7999, 14000, 100000]) expect(fromCount(n)).toBe('zo')
    for (const n of [200, 250, 300, 500, 800, 1000, 1500, 2000, 3500, 5000, 8000, 21000]) expect(fromCount(n)).toBe('z')
  })
})

/** The modules as they load when the app starts in English: the label maps are built when a module loads. */
async function inEnglish<T>(load: () => Promise<T>): Promise<T> {
  vi.resetModules()
  ;(await import('./i18n')).setLang('en')
  return load()
}

describe('texts of the workout in English', () => {
  beforeEach(() => setLang('en'))
  afterEach(() => setLang('sk'))

  it('prescriptions name the reserve, the hold, each side and the weight per dumbbell', () => {
    expect(rirText([1, 2])).toBe('reserve 1-2')
    expect(rxText(rx({ loadKg: 8, implementsCount: 2 }))).toBe('3 × 8-12 · reserve 1-2 · 8 kg per dumbbell')
    expect(rxText(rx(), { unilateral: true })).toBe('3 × 8-12 each side · reserve 1-2')
    expect(rxText(rx({ reps: undefined, hold: [20, 40], rir: null }), { unilateral: true })).toBe('3 × 20-40 s hold each side')
    expect(rxText(rx({ sets: 1, reps: [10, 10], hold: [6, 6], rir: null }))).toBe('10 reps, each held for 6 s')
    expect(rxText(rx({ sets: 2, reps: [3, 3], hold: [5, 5], rir: null }), { unilateral: true })).toBe('2 sets: 3 reps each side, each held for 5 s')
    expect(rxText(rx({ sets: 1, reps: undefined, rir: null }))).toBe('1 set')
  })
  it('the target of a set and the dose of a corrective item', () => {
    expect(setTargetParts(rx(), { unilateral: true })).toEqual(['8-12 reps each side', 'reserve 1-2'])
    expect(setTargetParts(rx({ reps: [1, 1], rir: null }))).toEqual(['1 rep'])
    expect(setTargetParts(rx({ reps: undefined, hold: [20, 40], rir: null }))).toEqual(['20-40 s hold'])
    expect(setTargetParts(rx({ reps: [10, 10], hold: [6, 6], rir: null }))).toEqual(['10 reps, each held for 6 s'])
    expect(doseText({ sets: 1, reps: 1, holdSec: 6 })).toBe('1 rep, held for 6 s')
    expect(doseText({ sets: 2, reps: 10, holdSec: 6 })).toBe('2 sets: 10 reps, each held for 6 s')
    expect(doseText({ sets: 1, reps: 15 })).toBe('15 reps')
    expect(doseText({ sets: 2, reps: 15 })).toBe('2 × 15 reps')
    expect(doseText({ sets: 2, reps: 1 })).toBe('2 × 1 rep')
    expect(doseText({ sets: 1, holdSec: 30 })).toBe('30 s hold')
    expect(doseText({ sets: 3, holdSec: 30 })).toBe('3 × 30 s hold')
    expect(doseText({ sets: 3 })).toBe('3 sets')
  })
  it('the reserve as an instruction', () => {
    expect(rirSentence([1, 2])).toBe('End the set when you feel you could do 1-2 more reps.')
    expect(rirSentence([1, 1])).toBe('End the set when you feel you could do 1 more rep.')
    expect(rirSentence([0, 1])).toBe('End the set when you feel you could do at most 1 more rep.')
    expect(rirSentence([0, 0])).toBe('End the set when you feel you could not do another rep.')
  })
  it('how to choose the first weight', () => {
    expect(firstLoadRule(rx())).toBe('Choose a weight you can lift for 12 reps with 1-2 left in reserve.')
    expect(firstLoadRule(rx(), { unilateral: true })).toBe('Choose a weight you can lift for 12 reps each side with 1-2 left in reserve.')
    expect(firstLoadRule(rx({ reps: [1, 1], rir: [0, 2] }))).toBe('Choose a weight you can lift for 1 rep with at most 2 left in reserve.')
    expect(firstLoadRule(rx({ rir: [0, 0] }))).toBe('Choose a weight you can lift for 12 reps, but not one more.')
    expect(firstLoadRule(rx({ rir: null }))).toBe('Choose a weight you can lift for 12 reps.')
    expect(firstLoadRule(rx({ reps: undefined, rir: null }))).toBe('Choose a weight to start with.')
  })
  it('the prescription as labelled values', () => {
    const facts = (...a: Parameters<typeof rxFacts>) => rxFacts(...a).map((f) => `${f.label}: ${f.value}`)
    expect(facts(rx({ loadKg: 8, implementsCount: 2 }), { rest: { sec: 90 } })).toEqual(['Sets: 3', 'Reps: 8-12', 'Weight: 8 kg per dumbbell', 'Reserve: 1-2', 'Rest: 90 s'])
    expect(facts(rx({ rir: null }), { unilateral: true, rest: { sec: 60, round: true } })).toEqual(['Sets: 3', 'Reps each side: 8-12', 'Rest after a round: 60 s'])
    expect(facts(rx({ sets: 1, reps: [10, 10], hold: [6, 6], rir: null }))).toEqual(['Set: 1', 'Reps: 10', 'Each held for: 6 s'])
    expect(facts(rx({ reps: undefined, hold: [20, 40], rir: null }), { unilateral: true })).toEqual(['Sets: 3', 'Hold each side: 20-40 s'])
  })
  it('weights: bodyweight, per dumbbell, no load', () => {
    expect(fmtKg(null)).toBe('bodyweight')
    expect(fmtLoad(null, 2)).toBe('bodyweight')
    expect(fmtLoad(10.5, 2)).toBe('10.5 kg per dumbbell')
    expect(noLoadText()).toBe('No load')
    expect(noLoadText(true)).toBe('No backpack')
  })
  it('how to load a weight', () => {
    expect(loadingText({ kind: 'dumbbell', perSide: [2.5, 1.25], pair: false })).toBe('Plates on each side: 2.5 + 1.25 kg')
    expect(loadingParts({ kind: 'dumbbell', perSide: [2.5], pair: true })).toEqual({ words: 'On each side of each dumbbell', value: '2.5 kg' })
    expect(loadingText({ kind: 'dumbbell', perSide: [], pair: true })).toBe('Handles only, no plates')
    expect(loadingText({ kind: 'dumbbell', perSide: [], pair: false })).toBe('Handle only, no plates')
    expect(loadingText({ kind: 'barbell', perSideKg: 21.25 })).toBe('On each side of the bar: 21.25 kg')
    expect(loadingText({ kind: 'barbell', perSideKg: 0 })).toBe('Bar only, no plates')
    expect(loadingShort({ kind: 'barbell', perSideKg: 20 })).toBe('20 each side')
    expect(loadingShort({ kind: 'barbell', perSideKg: 0 })).toBe('bar only')
    expect(loadingShort({ kind: 'dumbbell', perSide: [], pair: true })).toBe('no plates')
    expect(warmupText([{ loadKg: 27.5, reps: 6 }, { loadKg: 47.5, reps: [3, 6] }])).toBe('27.5 kg × 6, then 47.5 kg × 3-6')
    expect(warmupCells([{ loadKg: 27.5, reps: 6 }])).toEqual([['27.5 kg', '6']])
  })
  it('what was done: the previous time, the best set, a logged set', () => {
    expect(lastTimeText({ loadKg: 10.5, values: [10, 9], implementsCount: 2 })).toBe('10.5 kg per dumbbell × 10, 9 reps')
    expect(lastTimeText({ loadKg: null, values: [6], noLoad: noLoadText() })).toBe('no load × 6 reps')
    expect(lastTimeText({ loadKg: 60, values: [1] })).toBe('60 kg × 1 rep')
    expect(lastTimeText({ loadKg: null, values: [30, 25], unit: 'hold' })).toBe('30, 25 s')
    expect(bestSetText({ loadKg: 8, reps: 10, holdSec: null }, 2)).toBe('8 kg per dumbbell × 10')
    expect(bestSetText({ loadKg: null, reps: 1, holdSec: null })).toBe('1 rep')
    expect(bestSetText({ loadKg: null, reps: null, holdSec: 40 })).toBe('40 s hold')
    expect(setSummary({ loadKg: 102.5, reps: 6, holdSec: null, rir: 4 })).toBe('102.5 kg × 6 · reserve 4+')
    expect(setSummary({ loadKg: null, reps: 12, holdSec: null })).toBe('12 reps')
    expect(setSummary({ loadKg: null, reps: 1, holdSec: null })).toBe('1 rep')
  })
  it('logged sets and what comes next', () => {
    expect(setsOfText(2, 3)).toBe('2 of 3 sets')
    expect(setsOfText(0, 1)).toBe('0 of 1 set')
    expect(setsDoneText(3, 3)).toBe('3 of 3 sets done')
    expect(setsDoneText(4, 3)).toBe('4 sets done, 3 planned')
    expect(setsLeftText(1)).toBe('1 set left.')
    expect(setsLeftText(3)).toBe('3 sets left.')
    expect(setLoggedText({ setIndex: 2 })).toBe('Set 2 logged')
    expect(setLoggedText({ setIndex: 1, corrective: true, nextName: 'Cat Stretch' })).toBe('Logged · next Cat Stretch')
    expect(swapHint({ easier: 'a', harder: 'b' })).toBe('An easier or a harder variant, or another exercise')
    expect(swapHint({ easier: 'a', harder: null })).toBe('An easier variant or another exercise')
    expect(swapHint({ easier: null, harder: 'b' })).toBe('A harder variant or another exercise')
  })
  it('the weight that went up', () => {
    const up = (name: string) => ({ name, entry: { trend: 'up' as const, best: { loadKg: 62.5 }, prev: { loadKg: 60 } } })
    expect(loadGainText([up('Squat')])).toBe('The weight went up since last time on Squat.')
    expect(loadGainText([up('Squat'), up('Press')])).toBe('The weight went up since last time on 2 exercises.')
  })
  it('dates name the weekday and the month, the clock has 24 hours', () => {
    expect(fmtDate(new Date(2026, 11, 23, 18, 42).toISOString())).toBe('Wed 23 Dec')
    expect(fmtDate(new Date(2026, 8, 6).toISOString())).toBe('Sun 6 Sep')
    expect(fmtDateTime(new Date(2026, 11, 23, 18, 42).toISOString())).toBe('Wed 23 Dec 2026, 18:42')
    expect(fmtDateTime(new Date(2026, 11, 13, 7, 5).toISOString())).toBe('Sun 13 Dec 2026, 07:05')
  })
  it('the label maps have the same keys as in Slovak', async () => {
    const sk = await import('./text')
    const en = await inEnglish(() => import('./text'))
    expect(en.MUSCLE_SK.quadriceps).toBe('quads')
    expect(en.PATTERN_SK.vertical_pull).toBe('vertical pull')
    expect(en.TIER_SK).toEqual({ home: 'home', future: 'after buying equipment', gym: 'gym' })
    for (const map of ['MUSCLE_SK', 'PATTERN_SK', 'TIER_SK'] as const) {
      expect(Object.keys(en[map])).toEqual(Object.keys(sk[map]))
      for (const label of Object.values(en[map])) expect(label).toMatch(/^[a-z][a-z :/()-]*$/)
    }
  })
})
