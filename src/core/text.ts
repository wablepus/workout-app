// Text helpers: diacritics-insensitive search, formatting.
export const norm = (s: string): string => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()

/**
 * Search where every word of the query must occur somewhere in the text, in any order, without diacritics and case
 * ("veslovanie jednoruc" finds "Jednoru\u010dn\u00e9 veslovanie s oporou"). An empty query matches everything.
 */
export function matchesWords(text: string, query: string): boolean {
  const words = norm(query).split(/\s+/).filter(Boolean)
  if (!words.length) return true
  const t = norm(text)
  return words.every((w) => t.includes(w))
}

export const fmtKg = (kg: number | null): string => (kg == null ? 'vlastná váha' : `${Number.isInteger(kg) ? kg : String(kg).replace('.', ',')} kg`)
export const fmtNum = (n: number): string => (Number.isInteger(n) ? String(n) : String(Math.round(n * 10) / 10).replace('.', ','))

/**
 * A running time: minutes and seconds up to an hour ("0:05", "59:59"), then hours as well ("1:15:12"), so a long workout never
 * reads as "75:12". Whole seconds; a negative time is shown as zero.
 */
export const fmtDuration = (sec: number): string => {
  const total = Math.max(0, Math.round(sec))
  const h = Math.floor(total / 3600), m = Math.floor((total % 3600) / 60), s = total % 60
  const two = (n: number) => String(n).padStart(2, '0')
  return h > 0 ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`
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
import type { Loading, WarmupSet } from './weights'

/** "8-12", or "10" when both ends are the same. */
export const fmtRange = (r: readonly [number, number] | readonly number[]): string => (r[0] === r[1] ? `${r[0]}` : `${r[0]}-${r[1]}`)

/** Reps with a hold each (corrective block), e.g. "10 opakovaní, každé s výdržou 6 s". */
export const repsHoldText = (reps: number, holdSec: number): string => `${count(reps, 'opakovanie', 'opakovania', 'opakovaní')}, každé s výdržou ${holdSec} s`

/** Reserve (RIR) in plain words for prescriptions, e.g. "rezerva 1-2". The "?" help explains the term once. */
export const rirText = (rir: readonly [number, number]): string => `rezerva ${fmtRange(rir)}`

/** The reserve as an instruction, e.g. "Sériu ukonči, keď cítiš, že zvládneš ešte 1-2 opakovania." */
export function rirSentence(rir: readonly [number, number]): string {
  const [lo, hi] = rir
  const reps = plural(hi, 'opakovanie', 'opakovania', 'opakovaní')
  if (hi <= 0) return 'Sériu ukonči, keď cítiš, že ďalšie opakovanie už nezvládneš.'
  if (lo <= 0) return `Sériu ukonči, keď cítiš, že zvládneš ešte najviac ${hi} ${reps}.`
  return `Sériu ukonči, keď cítiš, že zvládneš ešte ${fmtRange(rir)} ${reps}.`
}

const SIDE = ' na každú stranu'

/**
 * How to choose the first weight of an exercise, with the numbers of its prescription: the top of the rep range and the target
 * reserve, e.g. "Vyber váhu, s ktorou zvládneš 12 opakovaní a ešte ti ostanú 1-2 v rezerve." A reserve from 0 is "najviac 2",
 * a reserve of 0 is said in words, and without a reserve only the repetitions are named. Without a rep range there is no number
 * to aim at.
 */
export function firstLoadRule(rx: Pick<Rx, 'reps' | 'rir'>, opts: { unilateral?: boolean } = {}): string {
  if (!rx.reps) return 'Vyber váhu, s ktorou začneš.'
  const start = `Vyber váhu, s ktorou zvládneš ${count(rx.reps[1], 'opakovanie', 'opakovania', 'opakovaní')}${opts.unilateral ? SIDE : ''}`
  if (!rx.rir) return `${start}.`
  const [lo, hi] = rx.rir
  if (hi <= 0) return `${start} a ďalšie by už nešlo.`
  return `${start} a ešte ti ${plural(hi, 'ostane', 'ostanú', 'ostane')} ${lo <= 0 ? `najviac ${hi}` : fmtRange(rx.rir)} v rezerve.`
}

/**
 * Prescription line for the preview and the walkthrough, e.g. "3 × 8-12 na každú stranu · rezerva 1-2 · 8 kg na činku".
 * Reps with a hold are written out ("10 opakovaní, každé s výdržou 6 s") instead of the ambiguous "1 × 10 × 6 s".
 */
export function rxText(rx: Rx, opts: { unilateral?: boolean } = {}): string {
  const side = opts.unilateral ? SIDE : ''
  const parts: string[] = []
  if (rx.reps && rx.hold) parts.push(`${rx.sets > 1 ? `${count(rx.sets, 'séria', 'série', 'sérií')}: ` : ''}${repsHoldText(rx.reps[0], rx.hold[0])}${side}`)
  else if (rx.reps) parts.push(`${rx.sets} × ${fmtRange(rx.reps)}${side}`)
  else if (rx.hold) parts.push(`${rx.sets} × výdrž ${fmtRange(rx.hold)} s${side}`)
  else parts.push(count(rx.sets, 'séria', 'série', 'sérií'))
  if (rx.rir) parts.push(rirText(rx.rir))
  if (rx.loadKg != null) parts.push(fmtKg(rx.loadKg) + (rx.implementsCount === 2 ? ' na činku' : ''))
  return parts.join(' · ')
}

/** One value of a prescription with its label, e.g. { label: 'Prestávka', value: '90 s' }. Shown by RxFacts (ui/kit.tsx), which wraps whole values. */
export interface RxFact { label: string; value: string }

/**
 * The prescription as separate labelled values (preview and walkthrough): sets, reps or hold, load, reserve, rest.
 * `rest.round`: the rest comes after a whole round of a superset.
 */
export function rxFacts(rx: Pick<Rx, 'sets' | 'reps' | 'hold' | 'rir' | 'loadKg' | 'implementsCount'>, opts: { unilateral?: boolean; rest?: { sec: number; round?: boolean } } = {}): RxFact[] {
  const side = opts.unilateral ? SIDE : ''
  const out: RxFact[] = [{ label: rx.sets === 1 ? 'Séria' : 'Série', value: String(rx.sets) }]
  if (rx.reps) out.push({ label: `Opakovania${side}`, value: fmtRange(rx.reps) })
  if (rx.hold) out.push({ label: rx.reps ? 'Každé s výdržou' : `Výdrž${side}`, value: `${fmtRange(rx.hold)} s` })
  if (rx.loadKg != null) out.push({ label: 'Váha', value: fmtLoad(rx.loadKg, rx.implementsCount) })
  if (rx.rir) out.push({ label: 'Rezerva', value: fmtRange(rx.rir) })
  if (opts.rest) out.push({ label: opts.rest.round ? 'Prestávka po kole' : 'Prestávka', value: `${opts.rest.sec} s` })
  return out
}

/** Target of one set during the workout as parts that must not wrap inside, e.g. ["8-12 opak. na každú stranu", "rezerva 1-2"]. */
export function setTargetParts(rx: Pick<Rx, 'reps' | 'hold' | 'rir'>, opts: { unilateral?: boolean } = {}): string[] {
  const side = opts.unilateral ? SIDE : ''
  const parts: string[] = []
  if (rx.reps && rx.hold) parts.push(`${repsHoldText(rx.reps[0], rx.hold[0])}${side}`)
  else if (rx.reps) parts.push(`${fmtRange(rx.reps)} opak.${side}`)
  else if (rx.hold) parts.push(`výdrž ${fmtRange(rx.hold)} s${side}`)
  if (rx.rir) parts.push(rirText(rx.rir))
  return parts
}

/** Dose of a corrective item, e.g. "10 opakovaní, každé s výdržou 6 s", "výdrž 30 s", "2 × 15 opak.". */
export function doseText(c: { sets: number; reps?: number; holdSec?: number }): string {
  const many = c.sets > 1
  if (c.reps && c.holdSec) return `${many ? `${count(c.sets, 'séria', 'série', 'sérií')}: ` : ''}${repsHoldText(c.reps, c.holdSec)}`
  if (c.reps) return many ? `${c.sets} × ${c.reps} opak.` : count(c.reps, 'opakovanie', 'opakovania', 'opakovaní')
  if (c.holdSec) return `${many ? `${c.sets} × ` : ''}výdrž ${c.holdSec} s`
  return count(c.sets, 'séria', 'série', 'sérií')
}

/** Exact kilograms with a decimal comma (plates of 1,25 kg must not be rounded). */
const kgExact = (kg: number): string => String(Math.round(kg * 1000) / 1000).replace('.', ',')
/** Plates as a sum, e.g. "2,5 + 1,25". */
const plateSum = (kg: number[]): string => kg.map(kgExact).join(' + ')

/**
 * How to load the weight as words and numbers, e.g. { words: 'Kotúče na každú stranu', value: '2,5 + 1,25 kg' } (per dumbbell for
 * a pair), { words: 'Na každú stranu tyče', value: '20 kg' }. No value: there is nothing to put on. The numbers carry their unit.
 */
export function loadingParts(l: Loading): { words: string; value?: string } {
  if (l.kind === 'barbell') return l.perSideKg > 0 ? { words: 'Na každú stranu tyče', value: `${kgExact(l.perSideKg)} kg` } : { words: 'Len tyč, bez kotúčov' }
  if (!l.perSide.length) return { words: l.pair ? 'Len rukoväte, bez kotúčov' : 'Len rukoväť, bez kotúčov' }
  return { words: l.pair ? 'Na každej činke na stranu' : 'Kotúče na každú stranu', value: `${plateSum(l.perSide)} kg` }
}

/** The same as one line, e.g. "Kotúče na každú stranu: 2,5 + 1,25 kg". */
export function loadingText(l: Loading): string {
  const p = loadingParts(l)
  return p.value ? `${p.words}: ${p.value}` : p.words
}

/** Short form for a weight chip, e.g. "2,5 + 1,25", "bez kotúčov", "20 na stranu". */
export function loadingShort(l: Loading): string {
  if (l.kind === 'barbell') return l.perSideKg > 0 ? `${kgExact(l.perSideKg)} na stranu` : 'len tyč'
  return l.perSide.length ? plateSum(l.perSide) : 'bez kotúčov'
}

/** Warm-up sets, e.g. "5,5 kg × 6" or "27,5 kg × 6, potom 47,5 kg × 3-6". */
export const warmupText = (sets: WarmupSet[]): string => sets.map((s) => `${fmtKg(s.loadKg)} × ${Array.isArray(s.reps) ? fmtRange(s.reps) : s.reps}`).join(', potom ')

/** Load with "na činku" when the exercise uses two dumbbells (the same wording everywhere). */
export const fmtLoad = (kg: number | null, implementsCount?: 1 | 2 | null): string => fmtKg(kg) + (kg != null && implementsCount === 2 ? ' na činku' : '')

/** Name of the no-load option of an exercise with an optional load: "Bez záťaže", or "Bez batohu" when the load is a backpack. */
export const noLoadText = (backpack?: boolean): string => (backpack ? 'Bez batohu' : 'Bez záťaže')

/**
 * What was done the previous time, always with a unit: "60 kg × 8, 8, 7 opak.", "8 kg na činku × 10, 9 opak.",
 * "bez záťaže × 6 opak." (an optional load that was left out; `noLoad` is the name of that option), "8, 8, 7 opak." (an exercise
 * with no load to choose) and "30, 25 s" (holds). Empty when there are no values.
 */
export function lastTimeText(v: { loadKg: number | null; values: readonly number[]; unit?: 'reps' | 'hold'; implementsCount?: 1 | 2 | null; noLoad?: string | null }): string {
  if (!v.values.length) return ''
  const done = `${v.values.join(', ')} ${v.unit === 'hold' ? 's' : 'opak.'}`
  const load = v.loadKg != null ? fmtLoad(v.loadKg, v.implementsCount) : v.noLoad ? v.noLoad.toLocaleLowerCase('sk') : ''
  return load ? `${load} × ${done}` : done
}

export const weekStart = (d = new Date()): Date => {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate())
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7))
  return x
}
export const fmtDate = (iso: string): string => new Date(iso).toLocaleDateString('sk-SK', { weekday: 'short', day: 'numeric', month: 'numeric' })

const WEEKDAY_LONG = ['nedeľa', 'pondelok', 'utorok', 'streda', 'štvrtok', 'piatok', 'sobota']
/** Full date and time for a title, e.g. "Štvrtok 10. 12. 2026, 18:30" (local time). */
export function fmtDateTime(iso: string): string {
  const d = new Date(iso)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${cap(WEEKDAY_LONG[d.getDay()])} ${d.getDate()}. ${d.getMonth() + 1}. ${d.getFullYear()}, ${d.getHours()}:${p(d.getMinutes())}`
}

/**
 * The best set of a workout in words, e.g. "8 kg na činku × 10", "12 opakovaní" (no load), "výdrž 40 s".
 * The load is per dumbbell when the exercise uses two (the same wording as everywhere else).
 */
export function bestSetText(v: { loadKg: number | null; reps: number | null; holdSec: number | null }, implementsCount?: 1 | 2 | null): string {
  if (v.reps != null) return v.loadKg != null ? `${fmtLoad(v.loadKg, implementsCount)} × ${v.reps}` : count(v.reps, 'opakovanie', 'opakovania', 'opakovaní')
  return v.holdSec != null ? `výdrž ${v.holdSec} s` : '-'
}

/**
 * Slovak preposition before a number in the genitive: 'zo' when the spoken number starts with s, z, š or ž (štyroch, šiestich,
 * siedmich, štrnástich, šestnástich, sedemnástich, štyridsiatich, šesťdesiatich, sedemdesiatich, sto, štyristo, štyritisíc),
 * otherwise 'z' ("Krok 1 z 3", "Krok 1 zo 4", "3 420 z 3 500 kcal"). Hundreds and thousands follow their first spoken word.
 */
export function fromCount(n: number): 'z' | 'zo' {
  const x = Math.abs(Math.round(n))
  if (x >= 1000) { const k = Math.floor(x / 1000); return k === 1 ? 'z' : fromCount(k) } // tisíc, dvetisíc, štyritisíc
  if (x >= 100) { const h = Math.floor(x / 100); return h === 1 ? 'zo' : fromCount(h) } // sto, dvesto, štyristo
  const tens = Math.floor(x / 10)
  return x === 4 || x === 6 || x === 7 || x === 14 || x === 16 || x === 17 || tens === 4 || tens === 6 || tens === 7 ? 'zo' : 'z'
}

/**
 * One plain sentence for the summary when the load of the best set went up against the previous time; null when none did.
 * The numbers themselves are in the comparison below it.
 */
export function loadGainText(changes: { name: string; entry: { trend: 'up' | 'same' | 'down' | null; best: { loadKg: number | null }; prev: { loadKg: number | null } | null } }[]): string | null {
  const up = changes.filter(({ entry: e }) => e.trend === 'up' && e.best.loadKg != null && e.prev?.loadKg != null && e.best.loadKg > e.prev.loadKg)
  if (!up.length) return null
  return `Oproti minulému tréningu stúpla váha pri ${up.length === 1 ? `cviku ${up[0].name}` : `${up.length} cvikoch`}.`
}

/** Slovak plural forms (one / 2-4 / many), e.g. 1 minúta, 2 minúty, 5 minút */
export function plural(n: number, one: string, few: string, many: string): string { return n === 1 ? one : n >= 2 && n <= 4 ? few : many }

/** The number with the noun in the right form, e.g. "1 tréning", "3 tréningy", "5 tréningov". */
export function count(n: number, one: string, few: string, many: string): string { return `${fmtNum(n)} ${plural(n, one, few, many)}` }

/** Logged work sets of the prescribed ones, e.g. "2 z 3 sérií", "1 zo 4 sérií", "1 z 1 série". */
export const setsOfText = (done: number, total: number): string => `${done} ${fromCount(total)} ${total} ${plural(total, 'série', 'sérií', 'sérií')}`

/**
 * The same as a statement, e.g. "3 z 3 sérií hotové", "1 z 1 série hotová", "5 z 5 sérií hotových"; with more sets than
 * prescribed "4 série hotové, v pláne 3".
 */
export function setsDoneText(done: number, total: number): string {
  if (done > total) return `${count(done, 'séria hotová', 'série hotové', 'sérií hotových')}, v pláne ${total}`
  return `${setsOfText(done, total)} ${plural(done, 'hotová', 'hotové', 'hotových')}`
}

/** Sets of the plan that are not logged yet, as a sentence: "Zostáva 1 séria.", "Zostávajú 3 série.", "Zostáva 11 sérií." */
export const setsLeftText = (left: number): string => `${plural(left, 'Zostáva', 'Zostávajú', 'Zostáva')} ${count(left, 'séria', 'série', 'sérií')}.`

/**
 * The status after a set is logged: "Séria 3 zapísaná", or "Zapísané" for a corrective item, and what comes when the screen moves
 * to another exercise: "· hneď A2" inside a superset (`chainBadge`, no rest in between), otherwise "· ďalej Kľuk" (`nextName`).
 */
export function setLoggedText(v: { setIndex: number; corrective?: boolean; chainBadge?: string | null; nextName?: string | null }): string {
  const what = v.corrective ? 'Zapísané' : `Séria ${v.setIndex} zapísaná`
  const then = v.chainBadge ? `hneď ${v.chainBadge}` : v.nextName ? `ďalej ${v.nextName}` : ''
  return then ? `${what} · ${then}` : what
}

/** First letter upper case (generator messages start with a pattern label). */
export const cap = (s: string): string => (s ? s.charAt(0).toLocaleUpperCase('sk') + s.slice(1) : s)

/** Fixed number of decimals with a decimal comma, e.g. fmtDec(0.14) = "0,1". */
export const fmtDec = (n: number, digits = 1): string => n.toFixed(digits).replace('.', ',')

/** RIR as shown on the chips (4 means "4 or more"). */
export const fmtRir = (rir: number): string => (rir >= 4 ? '4+' : String(rir))

/** What a set logs, e.g. "20 kg × 6 · rezerva 2", "8 opak." (no load) or "30 s" (hold). Shown on the main button and on logged sets. */
export function setSummary(v: { loadKg: number | null; reps: number | null; holdSec: number | null; rir?: number | null }): string {
  const work = v.reps != null ? (v.loadKg != null ? `${fmtNum(v.loadKg)} kg × ${v.reps}` : `${v.reps} opak.`) : v.holdSec != null ? `${v.holdSec} s` : ''
  return [work, v.rir != null ? `rezerva ${fmtRir(v.rir)}` : ''].filter(Boolean).join(' · ')
}

/** Aliases worth showing next to the names: without repeats of the names or of each other (compared without case and diacritics). */
export function distinctAliases(names: string[], aliases: string[]): string[] {
  const seen = new Set(names.map(norm))
  return aliases.filter((a) => { const k = norm(a); if (!k || seen.has(k)) return false; seen.add(k); return true })
}

// ---------- numbers and dates for the nutrition module

/** Rounded integer with thousands separated by a non-breaking space, e.g. "3 500". */
export const fmtInt = (n: number): string => {
  const r = Math.round(n)
  return (r < 0 ? '-' : '') + String(Math.abs(r)).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0')
}

/** Signed number with a decimal comma and a plain hyphen as the minus, e.g. "+0,3", "-0,5", "0,0". */
export const fmtSigned = (n: number, digits = 1): string => {
  const f = 10 ** digits
  const scaled = Math.round(Number((Math.abs(n) * f).toPrecision(12))) // toPrecision: 0.285 * 100 is 28.499999999999996
  const text = (scaled / f).toFixed(digits).replace('.', ',')
  if (scaled === 0) return text
  return (n < 0 ? '-' : '+') + text
}

/** Days of a calendar week (weekly averages and the weekly check-in). */
export const WEEK_DAYS = 7

/** "YYYY-MM-DD" as a local date (the day is the local day, never a UTC day). */
export const parseDay = (d: string): Date => { const [y, m, day] = d.split('-').map(Number); return new Date(y, m - 1, day) }

/** A local day moved by n days; the calendar is used, so a daylight saving change does not shift it. */
export const addDays = (d: string, n: number): string => { const x = parseDay(d); return todayStr(new Date(x.getFullYear(), x.getMonth(), x.getDate() + n)) }

/** Whole days from one day to another (to - from), counted in UTC calendar days so a daylight saving change does not matter. */
export const daysBetween = (from: string, to: string): number => {
  const utc = (d: string) => { const [y, m, day] = d.split('-').map(Number); return Date.UTC(y, m - 1, day) }
  return Math.round((utc(to) - utc(from)) / 864e5)
}
