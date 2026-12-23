// What a change of the language does to stored data. Texts the app wrote itself and stored follow the language where that can be
// done without touching what the person wrote: the names of the two first places here, the built-in limitations when they are shown
// (limitationTexts in db/defaults.ts), the record sentences of finished workouts by a rebuild (rebuildDerived in db/repo.ts).
import type { Lang } from '../core/i18n'
import { db } from './db'
import { PLACE_NAMES } from './defaults'

/** The two first places get the name of the new language while they still carry their built-in name; a name the person gave stays. */
export async function renameDefaultPlaces(from: Lang, to: Lang): Promise<void> {
  if (from === to) return
  await db.transaction('rw', db.locations, async () => {
    for (const [id, names] of Object.entries(PLACE_NAMES)) {
      const place = await db.locations.get(id)
      if (place && place.name === names[from]) await db.locations.update(id, { name: names[to], updatedAt: new Date().toISOString() })
    }
  })
}
