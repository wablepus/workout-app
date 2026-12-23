// What a change of the language does to stored data: the two first places follow it while they still carry their built-in name.
import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import rulesJson from '../../data/rules.json'
import { setLang } from '../core/i18n'
import type { Rules } from '../core/types'
import { db } from './db'
import { defaultGym, defaultHome } from './defaults'
import { renameDefaultPlaces } from './language'

const rules = rulesJson as unknown as Rules
const names = async () => (await db.locations.orderBy('id').toArray()).map((l) => `${l.id}=${l.name}`)

beforeEach(async () => { await db.delete(); await db.open() })
afterEach(() => setLang('sk'))

describe('the names of the two first places when the language changes', () => {
  it('a place that still has its built-in name gets the name of the new language, and back', async () => {
    await db.locations.bulkPut([defaultHome(rules), defaultGym()])
    expect(await names()).toEqual(['gym=Posilňovňa', 'home=Doma'])
    await renameDefaultPlaces('sk', 'en')
    expect(await names()).toEqual(['gym=Gym', 'home=Home'])
    await renameDefaultPlaces('en', 'sk')
    expect(await names()).toEqual(['gym=Posilňovňa', 'home=Doma'])
  })
  it('a place the person renamed keeps its name', async () => {
    await db.locations.bulkPut([{ ...defaultHome(rules), name: 'Byt' }, defaultGym()])
    await renameDefaultPlaces('sk', 'en')
    expect(await names()).toEqual(['gym=Gym', 'home=Byt'])
  })
  it('a place added by the person is never touched, whatever its name', async () => {
    await db.locations.bulkPut([defaultHome(rules), { ...defaultGym(), id: 'own', name: 'Doma' }])
    await renameDefaultPlaces('sk', 'en')
    expect(await names()).toEqual(['home=Home', 'own=Doma'])
  })
  it('places created in English start with the English names', async () => {
    setLang('en')
    expect(defaultHome(rules).name).toBe('Home')
    expect(defaultGym().name).toBe('Gym')
  })
})
