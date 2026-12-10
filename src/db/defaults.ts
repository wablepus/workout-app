// Default settings. Personal data (age, height, weight, sex, limitations) is intentionally not here:
// the repository is public; the user enters it in the setup wizard and it stays only in the phone's IndexedDB.
import type { EquipmentItem, Limitation, Location, Profile, Rules } from '../core/types'

const now = () => new Date().toISOString()

export function defaultHome(rules: Rules): Location {
  const items = rules.defaultHomeEquipment as Record<string, unknown>[]
  const d = items.find((e) => e.token === 'dumbbells') as { barKg?: number; platesKg?: { kg: number; count: number }[]; maxPlatesPerSide?: number | null; count?: number } | undefined
  const equipment: EquipmentItem[] = [
    { token: 'dumbbells', kind: 'plate_loaded', count: d?.count ?? 2, barKg: d?.barKg ?? 3, platesKg: d?.platesKg ?? [{ kg: 1.25, count: 4 }, { kg: 2.5, count: 4 }], maxPlatesPerSide: d?.maxPlatesPerSide ?? null },
    { token: 'pushup_handles', note: 'pevné, bez rotácie' },
    { token: 'mat' },
  ]
  return { id: 'home', name: 'Doma', kind: 'home', equipment, archived: false, updatedAt: now() }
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
  return { id: 'gym', name: 'Posilňovňa', kind: 'gym', equipment, archived: false, updatedAt: now() }
}

/** Both limitations exist but stay off until the user turns them on in the setup wizard. */
export function defaultLimitations(): Limitation[] {
  const t = now()
  return [
    { id: 'lim-wrist', code: 'wrist_extension_load', bodyPart: 'zápästie', cannot: 'Opora o dlane na rovnej podlahe (kľuky, plank na dlaniach, horolezec), zápästie je pod záťažou ohnuté dozadu.', can: 'Kľuky na pevných podperách s rovným zápästím, opora na predlaktiach, jednoručky v neutrálnom úchope.', pelvicTiltType: null, quadrupedOk: false, status: 'resolved', createdAt: t, updatedAt: t },
    { id: 'lim-pelvis', code: 'pelvic_tilt', bodyPart: 'panva', cannot: 'Nič konkrétne. Mierny náklon panvy.', can: 'Korekčný blok: mobilita a posilnenie trupu a sedacích svalov.', pelvicTiltType: 'unknown', status: 'resolved', createdAt: t, updatedAt: t },
  ]
}

export function defaultProfile(rules: Rules): Profile {
  const t = now()
  return { id: 'me', sex: null, ageYears: 0, heightCm: 0, plannedSessionsPerWeek: (rules.defaults?.plannedSessionsPerWeek ?? 3) as 2 | 3 | 4, activityLevel: 'default', createdAt: t, updatedAt: t }
}
