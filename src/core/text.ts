// Text helpers: diacritics-insensitive search, formatting.
export const norm = (s: string): string => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()

export const fmtKg = (kg: number | null): string => (kg == null ? 'vlastná váha' : `${Number.isInteger(kg) ? kg : String(kg).replace('.', ',')} kg`)
export const fmtNum = (n: number): string => (Number.isInteger(n) ? String(n) : String(Math.round(n * 10) / 10).replace('.', ','))

export const fmtDuration = (sec: number): string => {
  const m = Math.floor(sec / 60), s = Math.round(sec % 60)
  return `${m}:${String(s).padStart(2, '0')}`
}

export const todayStr = (d = new Date()): string => {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

export const uid = (): string => crypto.randomUUID()

export const MUSCLE_SK: Record<string, string> = {
  abdominals: 'brucho', abductors: 'abduktory', adductors: 'adduktory', biceps: 'biceps', calves: 'lýtka', chest: 'hrudník',
  forearms: 'predlaktie', glutes: 'zadok', hamstrings: 'hamstringy', lats: 'široký sval chrbta', 'lower back': 'driek',
  'middle back': 'stred chrbta', neck: 'krk', quadriceps: 'kvadricepsy', shoulders: 'ramená', traps: 'trapézy', triceps: 'triceps',
}
export const PATTERN_SK: Record<string, string> = {
  squat: 'drep', lunge: 'výpad / jednonožný drep', hinge: 'mŕtvy ťah (bedrový záklon)', hip_thrust: 'zdvih panvy', knee_flexion: 'ohyb kolena',
  knee_extension: 'extenzia kolena', calf_raise: 'výpony', hip_abduction: 'unoženie', hip_adduction: 'priťahovanie nohy', horizontal_push: 'tlak vodorovne',
  vertical_push: 'tlak nad hlavu', dip: 'dipy', chest_fly: 'rozpažovanie', horizontal_pull: 'ťah vodorovne', vertical_pull: 'ťah zhora', pullover: 'pullover',
  rear_delt_fly: 'zadné ramená', lateral_raise: 'upažovanie', front_raise: 'predpažovanie', shrug: 'krčenie pliec', upright_row: 'priťahovanie k brade',
  elbow_flexion: 'biceps', elbow_extension: 'triceps', wrist_forearm: 'predlaktie a úchop', carry: 'nosenie', core_flexion: 'brucho: skracovanie',
  core_anti_extension: 'brucho: stabilita', core_rotation: 'brucho: rotácia', core_lateral: 'brucho: bok', back_extension: 'driek', neck: 'krk',
  stretch_mobility: 'mobilita a strečing', other: 'iné',
}
export const TIER_SK: Record<string, string> = { home: 'doma', future: 'po dokúpení vybavenia', gym: 'posilňovňa' }

import type { Rx } from './types'
export function rxText(rx: Rx): string {
  const parts: string[] = []
  if (rx.reps) parts.push(`${rx.sets} × ${rx.reps[0] === rx.reps[1] ? rx.reps[0] : `${rx.reps[0]}-${rx.reps[1]}`}${rx.hold ? ` × ${rx.hold[0]} s` : ''}`)
  else if (rx.hold) parts.push(`${rx.sets} × výdrž ${rx.hold[0] === rx.hold[1] ? rx.hold[0] : `${rx.hold[0]}-${rx.hold[1]}`} s`)
  else parts.push(`${rx.sets} sérií`)
  if (rx.rir) parts.push(`RIR ${rx.rir[0] === rx.rir[1] ? rx.rir[0] : `${rx.rir[0]}-${rx.rir[1]}`}`)
  if (rx.loadKg != null) parts.push(fmtKg(rx.loadKg) + (rx.implementsCount === 2 ? ' na činku' : ''))
  return parts.join(' · ')
}

export const weekStart = (d = new Date()): Date => {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate())
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7))
  return x
}
export const fmtDate = (iso: string): string => new Date(iso).toLocaleDateString('sk-SK', { weekday: 'short', day: 'numeric', month: 'numeric' })

/** Slovak plural forms (one / 2-4 / many), e.g. 1 minúta, 2 minúty, 5 minút */
export const plural = (n: number, one: string, few: string, many: string): string => (n === 1 ? one : n >= 2 && n <= 4 ? few : many)
