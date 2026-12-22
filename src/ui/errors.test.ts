import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { UserError } from '../core/errors'
import { GENERAL_ERROR, NOT_FOUND_ERROR, errorText } from './errors'

const coded = (code: string, message: string) => Object.assign(new Error(message), { code })

describe('errorText', () => {
  beforeEach(() => { vi.spyOn(console, 'error').mockImplementation(() => {}) })
  afterEach(() => { vi.restoreAllMocks() })

  it('passes the message of a UserError through and does not log it', () => {
    expect(errorText(new UserError('Už máš rozpracovaný tréning. Najprv ho ukonči.'))).toBe('Už máš rozpracovaný tréning. Najprv ho ukonči.')
    expect(console.error).not.toHaveBeenCalled()
  })
  it('hides technical messages behind a general sentence, whatever language they are in', () => {
    for (const e of [new Error('Transaction aborted'), new TypeError("Cannot read properties of undefined (reading 'id')"), new Error('Interná chyba'), new DOMException('Quota exceeded', 'QuotaExceededError'), 'boom', null, undefined]) {
      expect(errorText(e)).toBe('Nepodarilo sa to. Skús to znova.')
    }
    expect(GENERAL_ERROR).not.toMatch(/[\u2013\u2014]/)
  })
  it('logs the original of a technical error to the console', () => {
    const e = new Error('Transaction aborted')
    errorText(e)
    expect(console.error).toHaveBeenCalledWith(e)
  })
  it('maps the codes of the food log, and takes a more specific general sentence', () => {
    expect(errorText(coded('not_found', 'Meal m1 does not exist'))).toBe('Toto jedlo už neexistuje. Prejdi na inú záložku a vráť sa, zoznam sa načíta znova.')
    expect(errorText(coded('duplicate_name', 'Jedlo s týmto názvom už máš.'))).toBe('Jedlo s týmto názvom už máš.')
    expect(errorText(new Error('x'), 'Zápis sa nepodaril. Skús to znova.')).toBe('Zápis sa nepodaril. Skús to znova.')
  })
  it('says how to recover in every sentence of its own, and never asks for a reload the app has no button for', () => {
    expect(errorText(coded('not_found', 'Meal m1 does not exist'), 'Zápis sa nepodaril. Skús to znova.')).toBe(NOT_FOUND_ERROR)
    for (const t of [GENERAL_ERROR, NOT_FOUND_ERROR]) {
      expect(t).not.toMatch(/Obnov obrazovku/)
      expect(t).not.toMatch(/[\u2013\u2014]/)
      expect(t.split('. ').length).toBeGreaterThan(1) // what happened, then what to do
    }
  })
})
