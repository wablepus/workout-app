import { describe, expect, it } from 'vitest'
import { addDays, cap, count, daysBetween, distinctAliases, doseText, fmtDec, fromCount, fmtInt, fmtLoad, fmtRange, fmtSigned, parseDay, plural, rirSentence, rirText, rxText, setTargetParts } from './text'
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
