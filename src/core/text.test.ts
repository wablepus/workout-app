import { describe, expect, it } from 'vitest'
import { cap, count, distinctAliases, doseText, fmtDec, fmtLoad, fmtRange, plural, rirSentence, rirText, rxText, setTargetParts } from './text'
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
