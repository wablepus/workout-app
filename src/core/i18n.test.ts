import { afterEach, describe, expect, it } from 'vitest'
import { getLang, locale, pluralEn, setLang, tr } from './i18n'
import { countEn, exName, fmtDec, fmtInt, fmtKg, fmtNum, fmtSigned } from './text'

describe('the language of the interface', () => {
  afterEach(() => setLang('sk'))
  it('is Slovak until English is chosen', () => {
    expect(getLang()).toBe('sk')
    expect(tr('Zapísať', 'Log')).toBe('Zapísať')
    expect(locale()).toBe('sk-SK')
  })
  it('gives the English text once English is set, and Slovak again after switching back', () => {
    setLang('en')
    expect(getLang()).toBe('en')
    expect(tr('Zapísať', 'Log')).toBe('Log')
    expect(locale()).toBe('en-GB')
    setLang('sk')
    expect(tr('Zapísať', 'Log')).toBe('Zapísať')
  })
  it('picks whole values, not only strings (label maps, functions)', () => {
    setLang('en')
    expect(tr({ home: 'doma' }, { home: 'home' }).home).toBe('home')
    expect(tr((n: number) => `${n} série`, (n: number) => `${n} sets`)(3)).toBe('3 sets')
  })
})

describe('English counts', () => {
  afterEach(() => setLang('sk'))
  it('have two forms: one, and everything else (zero included)', () => {
    expect(pluralEn(1, 'set', 'sets')).toBe('set')
    expect(pluralEn(0, 'set', 'sets')).toBe('sets')
    expect(pluralEn(2, 'set', 'sets')).toBe('sets')
    expect(pluralEn(5, 'set', 'sets')).toBe('sets')
  })
  it('a count is the number with the right form', () => {
    setLang('en')
    expect(countEn(1, 'set', 'sets')).toBe('1 set')
    expect(countEn(3, 'set', 'sets')).toBe('3 sets')
  })
})

describe('the name of an exercise', () => {
  afterEach(() => setLang('sk'))
  const ex = { nameSk: 'Kladivový zdvih', nameEn: 'Hammer Curls' }
  it('follows the language, and falls back to the Slovak name when the English one is missing', () => {
    expect(exName(ex)).toBe('Kladivový zdvih')
    setLang('en')
    expect(exName(ex)).toBe('Hammer Curls')
    expect(exName({ nameSk: 'Kladivový zdvih', nameEn: '' })).toBe('Kladivový zdvih')
  })
})

describe('numbers in English', () => {
  afterEach(() => setLang('sk'))
  it('Slovak keeps the decimal comma and a space between thousands', () => {
    expect(fmtNum(2.5)).toBe('2,5')
    expect(fmtKg(10.5)).toBe('10,5 kg')
    expect(fmtDec(82, 1)).toBe('82,0')
    expect(fmtInt(3100)).toBe('3\u00a0100')
    expect(fmtSigned(-0.5)).toBe('-0,5')
  })
  it('English uses a decimal point and a comma between thousands', () => {
    setLang('en')
    expect(fmtNum(2.5)).toBe('2.5')
    expect(fmtKg(10.5)).toBe('10.5 kg')
    expect(fmtDec(82, 1)).toBe('82.0')
    expect(fmtInt(3100)).toBe('3,100')
    expect(fmtSigned(-0.5)).toBe('-0.5')
    expect(fmtSigned(0.3)).toBe('+0.3')
  })
})
