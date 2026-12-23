import { afterEach, describe, expect, it } from 'vitest'
import { setLang } from '../core/i18n'
import { defaultLimitations, limitationTexts } from './defaults'

describe('the texts of a limitation on the screen', () => {
  afterEach(() => setLang('sk'))
  it('a built-in limitation stored in Slovak is shown in English once the language is English, and the other way round', () => {
    const [wristSk, pelvisSk] = defaultLimitations()
    expect(limitationTexts(wristSk).bodyPart).toBe('zápästie')
    setLang('en')
    expect(limitationTexts(wristSk).bodyPart).toBe('wrist')
    expect(limitationTexts(wristSk).can).toBe('Push-ups on fixed handles with a straight wrist, support on the forearms, dumbbells in a neutral grip.')
    expect(limitationTexts(pelvisSk).cannot).toBe('Nothing specific. A slight pelvic tilt.')
    const [wristEn] = defaultLimitations()
    setLang('sk')
    expect(limitationTexts(wristEn).bodyPart).toBe('zápästie')
    expect(limitationTexts(wristEn).can).toBe('Kľuky na pevných podperách s rovným zápästím, opora na predlaktiach, jednoručky v neutrálnom úchope.')
  })
  it('an own limitation is shown as the person wrote it, in either language', () => {
    const own = { code: 'custom' as const, bodyPart: 'koleno', cannot: 'Hlboký drep', can: 'Drep po rovnobežku' }
    expect(limitationTexts(own)).toEqual({ bodyPart: 'koleno', cannot: 'Hlboký drep', can: 'Drep po rovnobežku' })
    setLang('en')
    expect(limitationTexts(own)).toEqual({ bodyPart: 'koleno', cannot: 'Hlboký drep', can: 'Drep po rovnobežku' })
  })
})
