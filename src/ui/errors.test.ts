import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { UserError } from '../core/errors'
import { GENERAL_ERROR, NOT_FOUND_ERROR, STORAGE_FULL_ERROR, errorText, storageAlertText, storageDownText } from './errors'

const coded = (code: string, message: string) => Object.assign(new Error(message), { code })

describe('errorText', () => {
  beforeEach(() => { vi.spyOn(console, 'error').mockImplementation(() => {}) })
  afterEach(() => { vi.restoreAllMocks() })

  it('passes the message of a UserError through and does not log it', () => {
    expect(errorText(new UserError('Už máš rozpracovaný tréning. Najprv ho ukonči.'))).toBe('Už máš rozpracovaný tréning. Najprv ho ukonči.')
    expect(console.error).not.toHaveBeenCalled()
  })
  it('hides technical messages behind a general sentence, whatever language they are in', () => {
    for (const e of [new Error('Transaction aborted'), new TypeError("Cannot read properties of undefined (reading 'id')"), new Error('Interná chyba'), new DOMException('Share canceled', 'AbortError'), 'boom', null, undefined]) {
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
    for (const t of [GENERAL_ERROR, NOT_FOUND_ERROR, STORAGE_FULL_ERROR]) {
      expect(t).not.toMatch(/Obnov obrazovku/)
      expect(t).not.toMatch(/[\u2013\u2014]/)
      expect(t.split('. ').length).toBeGreaterThan(1) // what happened, then what to do
    }
  })
})

describe('a full browser storage', () => {
  beforeEach(() => { vi.spyOn(console, 'error').mockImplementation(() => {}) })
  afterEach(() => { vi.restoreAllMocks() })

  it('is named with its remedy, whatever general sentence the screen has for a failure', () => {
    const full = 'Úložisko prehliadača je plné, preto sa zmena neuložila. Uvoľni miesto v telefóne a skús to znova.'
    const e = new DOMException('The quota has been exceeded.', 'QuotaExceededError')
    expect(errorText(e)).toBe(full)
    expect(errorText(e, 'Zápis sa nepodaril. Skús to znova.')).toBe(full)
    expect(errorText(Object.assign(new Error('Transaction aborted'), { name: 'AbortError', inner: e }))).toBe(full)
    expect(console.error).toHaveBeenCalledWith(e)
  })
})

describe('what the app says when the browser storage fails outside an action', () => {
  const texts = () => [storageAlertText('failed'), storageAlertText('full'), storageDownText('failed'), storageDownText('full')]

  it('a change that may be lost: what happened and what to do', () => {
    expect(storageAlertText('failed')).toBe('Úložisko prehliadača ohlásilo chybu a posledná zmena sa možno neuložila. Skontroluj ju a urob ju znova.')
    expect(storageAlertText('full')).toBe('Úložisko prehliadača je plné, posledná zmena sa neuložila. Uvoľni miesto v telefóne a urob ju znova.')
  })

  it('stored data that cannot be reached at all: the screen has a reload button, so the sentence may ask for it', () => {
    expect(storageDownText('failed')).toBe('Úložisko prehliadača ohlásilo chybu, preto sa teraz nedá nič zobraziť ani zapísať. Obnov obrazovku. Ak to nepomôže, zavri ostatné okná s touto aplikáciou a zapni prehliadač znova.')
    expect(storageDownText('full')).toBe('Úložisko prehliadača je plné, preto sa teraz nedá nič zobraziť ani zapísať. Uvoľni miesto v telefóne a obnov obrazovku.')
  })

  it('none of them promises that the data are safe, and none has a long dash', () => {
    for (const s of texts()) {
      expect(s).not.toMatch(/ostali uložené|sú v bezpečí/)
      expect(s).not.toMatch(/[\u2013\u2014]/)
    }
  })
})

describe('errorText in English', () => {
  it('the general sentence and a deleted meal', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.resetModules()
    ;(await import('../core/i18n')).setLang('en') // the sentences are built when the module loads
    const en = await import('./errors')
    expect(en.errorText(new Error('Transaction aborted'))).toBe('That did not work. Try again.')
    expect(en.errorText(coded('not_found', 'Meal m1 does not exist'))).toBe('This meal no longer exists. Go to another tab and come back, the list will load again.')
    expect(en.errorText(new DOMException('q', 'QuotaExceededError'))).toBe('The browser storage is full, so the change was not saved. Free up space on the phone and try again.')
    expect(en.storageAlertText('failed')).toBe('The browser storage reported an error and the last change may not have been saved. Check it and make it again.')
    expect(en.storageAlertText('full')).toBe('The browser storage is full, the last change was not saved. Free up space on the phone and make it again.')
    expect(en.storageDownText('failed')).toBe('The browser storage reported an error, so nothing can be shown or saved right now. Reload the screen. If that does not help, close the other windows with this app and start the browser again.')
    expect(en.storageDownText('full')).toBe('The browser storage is full, so nothing can be shown or saved right now. Free up space on the phone and reload the screen.')
    spy.mockRestore()
  })
})
