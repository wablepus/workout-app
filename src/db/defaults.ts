// Default settings. Personal data (age, height, weight, sex, limitations) is intentionally not here:
// the repository is public; the user enters it in the setup wizard and it stays only in the phone's IndexedDB.
import { getLang, tr, type Lang } from '../core/i18n'
import type { EquipmentItem, Limitation, Location, Profile, Rules } from '../core/types'

const now = () => new Date().toISOString()

/** The built-in names of the two first places, by their id, in both languages (db/language.ts renames them when the language changes). */
export const PLACE_NAMES: Record<string, Record<Lang, string>> = {
  home: { sk: 'Doma', en: 'Home' }, // i18n-ok
  gym: { sk: 'Posilňovňa', en: 'Gym' }, // i18n-ok
}

export function defaultHome(rules: Rules): Location {
  const items = rules.defaultHomeEquipment as Record<string, unknown>[]
  const d = items.find((e) => e.token === 'dumbbells') as { barKg?: number; platesKg?: { kg: number; count: number }[]; maxPlatesPerSide?: number | null; count?: number } | undefined
  const equipment: EquipmentItem[] = [
    { token: 'dumbbells', kind: 'plate_loaded', count: d?.count ?? 2, barKg: d?.barKg ?? 3, platesKg: d?.platesKg ?? [{ kg: 1.25, count: 4 }, { kg: 2.5, count: 4 }], maxPlatesPerSide: d?.maxPlatesPerSide ?? null },
    { token: 'pushup_handles', note: tr('pevné, bez rotácie', 'fixed, no rotation') },
    { token: 'mat' },
  ]
  return { id: 'home', name: PLACE_NAMES.home[getLang()], kind: 'home', equipment, archived: false, updatedAt: now() }
}

export function defaultGym(): Location {
  const plain = ['rack', 'bench_flat', 'bench_adjustable', 'preacher_bench', 'pullup_bar', 'dip_bars', 'cable', 'lat_pulldown', 'leg_press', 'leg_extension', 'leg_curl_machine', 'hack_squat', 'smith_machine', 'chest_press_machine', 'pec_deck', 'shoulder_press_machine', 'row_machine', 'calf_machine', 'hip_abduction_machine', 'hip_adduction_machine', 'back_extension_bench', 'assisted_pullup_machine', 'trap_bar', 'ez_bar', 'mat', 'pushup_handles', 'exercise_ball', 'medicine_ball', 'foam_roller', 'ab_wheel', 'bands']
  const equipment: EquipmentItem[] = [
    { token: 'dumbbells', kind: 'fixed', weightsKg: Array.from({ length: 16 }, (_, i) => 2.5 * (i + 1)) },
    { token: 'kettlebell', weightsKg: [4, 6, 8, 10, 12, 16, 20, 24] },
    { token: 'barbell', barKg: 20, stepKg: 2.5, maxKg: 200 },
    { token: 'stack', stepKg: 5, maxKg: 100 },
    ...plain.map((token) => ({ token })),
  ]
  return { id: 'gym', name: PLACE_NAMES.gym[getLang()], kind: 'gym', equipment, archived: false, updatedAt: now() }
}

type LimitationTexts = Pick<Limitation, 'bodyPart' | 'cannot' | 'can'>

/** The texts of the two built-in limitations, in the language of the moment of the call. */
const builtInTexts = (): Partial<Record<Limitation['code'], LimitationTexts>> => ({
  wrist_extension_load: {
    bodyPart: tr('zápästie', 'wrist'),
    cannot: tr('Opora o dlane na rovnej podlahe (kľuky, plank na dlaniach, horolezec), zápästie je pod záťažou ohnuté dozadu.', 'Palm support on a flat floor (push-ups, plank on the palms, mountain climbers), the wrist is bent back under load.'),
    can: tr('Kľuky na pevných podperách s rovným zápästím, opora na predlaktiach, jednoručky v neutrálnom úchope.', 'Push-ups on fixed handles with a straight wrist, support on the forearms, dumbbells in a neutral grip.'),
  },
  pelvic_tilt: {
    bodyPart: tr('panva', 'pelvis'),
    cannot: tr('Nič konkrétne. Mierny náklon panvy.', 'Nothing specific. A slight pelvic tilt.'),
    can: tr('Korekčný blok: mobilita a posilnenie trupu a sedacích svalov.', 'Corrective block: mobility and strengthening of the core and the glutes.'),
  },
})

/**
 * The texts of a limitation as a screen shows them. The two built-in limitations are stored with their texts at the first run,
 * so a stored row keeps the language of that day; the screen shows the built-in text of the current language instead. An own
 * limitation is shown as the person wrote it.
 */
export const limitationTexts = (l: Pick<Limitation, 'code'> & LimitationTexts): LimitationTexts => builtInTexts()[l.code] ?? { bodyPart: l.bodyPart, cannot: l.cannot, can: l.can }

/** Stored at the first run in the language of that moment. Both limitations exist but stay off until the user turns them on in the setup wizard. */
export function defaultLimitations(): Limitation[] {
  const t = now()
  const texts = builtInTexts()
  return [
    { id: 'lim-wrist', code: 'wrist_extension_load', ...texts.wrist_extension_load!, pelvicTiltType: null, quadrupedOk: false, status: 'resolved', createdAt: t, updatedAt: t },
    { id: 'lim-pelvis', code: 'pelvic_tilt', ...texts.pelvic_tilt!, pelvicTiltType: 'unknown', status: 'resolved', createdAt: t, updatedAt: t },
  ]
}

export function defaultProfile(rules: Rules): Profile {
  const t = now()
  return { id: 'me', sex: null, ageYears: 0, heightCm: 0, plannedSessionsPerWeek: (rules.defaults?.plannedSessionsPerWeek ?? 3) as 2 | 3 | 4, activityLevel: 'default', createdAt: t, updatedAt: t }
}
