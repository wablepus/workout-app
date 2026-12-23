// Text helpers: diacritics-insensitive search, formatting. Texts follow the language of the interface (core/i18n.ts).
import { getLang, locale, pluralEn, tr } from './i18n'

/** A number written with a decimal point, in the notation of the language: Slovak has a decimal comma. */
const dec = (s: string): string => (getLang() === 'en' ? s : s.replace('.', ','))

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

export const fmtKg = (kg: number | null): string => (kg == null ? tr('vlastná váha', 'bodyweight') : `${Number.isInteger(kg) ? kg : dec(String(kg))} kg`)
export const fmtNum = (n: number): string => (Number.isInteger(n) ? String(n) : dec(String(Math.round(n * 10) / 10)))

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

/** Label maps in the language of the interface (the names of the constants are from the time of one language). */
export const MUSCLE_SK: Record<string, string> = tr({
  abdominals: 'brucho', abductors: 'abduktory', adductors: 'adduktory', biceps: 'biceps', calves: 'lýtka', chest: 'hrudník',
  forearms: 'predlaktie', glutes: 'zadok', hamstrings: 'hamstringy', lats: 'široký sval chrbta', 'lower back': 'driek',
  'middle back': 'stred chrbta', neck: 'krk', quadriceps: 'kvadricepsy', shoulders: 'ramená', traps: 'trapézy', triceps: 'triceps',
}, {
  abdominals: 'abs', abductors: 'abductors', adductors: 'adductors', biceps: 'biceps', calves: 'calves', chest: 'chest',
  forearms: 'forearms', glutes: 'glutes', hamstrings: 'hamstrings', lats: 'lats', 'lower back': 'lower back',
  'middle back': 'middle back', neck: 'neck', quadriceps: 'quads', shoulders: 'shoulders', traps: 'traps', triceps: 'triceps',
})
export const PATTERN_SK: Record<string, string> = tr({
  squat: 'drep', lunge: 'výpad / jednonožný drep', hinge: 'mŕtvy ťah (bedrový záklon)', hip_thrust: 'zdvih panvy', knee_flexion: 'ohyb kolena',
  knee_extension: 'extenzia kolena', calf_raise: 'výpony', hip_abduction: 'unoženie', hip_adduction: 'priťahovanie nohy', horizontal_push: 'tlak vodorovne',
  vertical_push: 'tlak nad hlavu', dip: 'dipy', chest_fly: 'rozpažovanie', horizontal_pull: 'ťah vodorovne', vertical_pull: 'ťah zhora', pullover: 'pullover',
  rear_delt_fly: 'zadné ramená', lateral_raise: 'upažovanie', front_raise: 'predpažovanie', shrug: 'krčenie pliec', upright_row: 'priťahovanie k brade',
  elbow_flexion: 'biceps', elbow_extension: 'triceps', wrist_forearm: 'predlaktie a úchop', carry: 'nosenie', core_flexion: 'brucho: skracovanie',
  core_anti_extension: 'brucho: stabilita', core_rotation: 'brucho: rotácia', core_lateral: 'brucho: bok', back_extension: 'driek', neck: 'krk',
  stretch_mobility: 'mobilita a strečing', other: 'iné',
}, {
  squat: 'squat', lunge: 'lunge / single-leg squat', hinge: 'deadlift (hip hinge)', hip_thrust: 'hip thrust', knee_flexion: 'knee flexion',
  knee_extension: 'knee extension', calf_raise: 'calf raise', hip_abduction: 'hip abduction', hip_adduction: 'hip adduction', horizontal_push: 'horizontal push',
  vertical_push: 'overhead push', dip: 'dips', chest_fly: 'chest fly', horizontal_pull: 'horizontal pull', vertical_pull: 'vertical pull', pullover: 'pullover',
  rear_delt_fly: 'rear delts', lateral_raise: 'lateral raise', front_raise: 'front raise', shrug: 'shrug', upright_row: 'upright row',
  elbow_flexion: 'biceps', elbow_extension: 'triceps', wrist_forearm: 'forearms and grip', carry: 'carry', core_flexion: 'core: flexion',
  core_anti_extension: 'core: stability', core_rotation: 'core: rotation', core_lateral: 'core: side', back_extension: 'lower back', neck: 'neck',
  stretch_mobility: 'mobility and stretching', other: 'other',
})
export const TIER_SK: Record<string, string> = tr({ home: 'doma', future: 'po dokúpení vybavenia', gym: 'posilňovňa' }, { home: 'home', future: 'after buying equipment', gym: 'gym' })

import type { Rx } from './types'
import type { Loading, WarmupSet } from './weights'

/** "8-12", or "10" when both ends are the same. */
export const fmtRange = (r: readonly [number, number] | readonly number[]): string => (r[0] === r[1] ? `${r[0]}` : `${r[0]}-${r[1]}`)

/** Reps with a hold each (corrective block), e.g. "10 opakovaní, každé s výdržou 6 s"; `side` is the text of sideText for a unilateral exercise. */
export const repsHoldText = (reps: number, holdSec: number, side = ''): string => tr(
  `${count(reps, 'opakovanie', 'opakovania', 'opakovaní')}, každé s výdržou ${holdSec} s${side}`,
  `${countEn(reps, 'rep', 'reps')}${side}, ${reps === 1 ? '' : 'each '}held for ${holdSec} s`,
)

/** Reserve (RIR) in plain words for prescriptions, e.g. "rezerva 1-2". The "?" help explains the term once. */
export const rirText = (rir: readonly [number, number]): string => tr(`rezerva ${fmtRange(rir)}`, `reserve ${fmtRange(rir)}`)

/** The reserve as an instruction, e.g. "Sériu ukonči, keď cítiš, že zvládneš ešte 1-2 opakovania." */
export function rirSentence(rir: readonly [number, number]): string {
  const [lo, hi] = rir
  const reps = tr(plural(hi, 'opakovanie', 'opakovania', 'opakovaní'), pluralEn(hi, 'rep', 'reps'))
  if (hi <= 0) return tr('Sériu ukonči, keď cítiš, že ďalšie opakovanie už nezvládneš.', 'End the set when you feel you could not do another rep.')
  if (lo <= 0) return tr(`Sériu ukonči, keď cítiš, že zvládneš ešte najviac ${hi} ${reps}.`, `End the set when you feel you could do at most ${hi} more ${reps}.`)
  return tr(`Sériu ukonči, keď cítiš, že zvládneš ešte ${fmtRange(rir)} ${reps}.`, `End the set when you feel you could do ${fmtRange(rir)} more ${reps}.`)
}

const sideText = (unilateral?: boolean): string => (unilateral ? tr(' na každú stranu', ' each side') : '')

/**
 * How to choose the first weight of an exercise, with the numbers of its prescription: the top of the rep range and the target
 * reserve, e.g. "Vyber váhu, s ktorou zvládneš 12 opakovaní a ešte ti ostanú 1-2 v rezerve." A reserve from 0 is "najviac 2",
 * a reserve of 0 is said in words, and without a reserve only the repetitions are named. Without a rep range there is no number
 * to aim at.
 */
export function firstLoadRule(rx: Pick<Rx, 'reps' | 'rir'>, opts: { unilateral?: boolean } = {}): string {
  if (!rx.reps) return tr('Vyber váhu, s ktorou začneš.', 'Choose a weight to start with.')
  const side = sideText(opts.unilateral)
  const start = tr(`Vyber váhu, s ktorou zvládneš ${count(rx.reps[1], 'opakovanie', 'opakovania', 'opakovaní')}${side}`, `Choose a weight you can lift for ${countEn(rx.reps[1], 'rep', 'reps')}${side}`)
  if (!rx.rir) return `${start}.`
  const [lo, hi] = rx.rir
  if (hi <= 0) return tr(`${start} a ďalšie by už nešlo.`, `${start}, but not one more.`)
  return tr(
    `${start} a ešte ti ${plural(hi, 'ostane', 'ostanú', 'ostane')} ${lo <= 0 ? `najviac ${hi}` : fmtRange(rx.rir)} v rezerve.`,
    `${start} with ${lo <= 0 ? `at most ${hi}` : fmtRange(rx.rir)} left in reserve.`,
  )
}

/**
 * Prescription line for the preview and the walkthrough, e.g. "3 × 8-12 na každú stranu · rezerva 1-2 · 8 kg na činku".
 * Reps with a hold are written out ("10 opakovaní, každé s výdržou 6 s") instead of the ambiguous "1 × 10 × 6 s".
 */
export function rxText(rx: Rx, opts: { unilateral?: boolean } = {}): string {
  const side = sideText(opts.unilateral)
  const parts: string[] = []
  if (rx.reps && rx.hold) parts.push(`${rx.sets > 1 ? `${setCount(rx.sets)}: ` : ''}${repsHoldText(rx.reps[0], rx.hold[0], side)}`)
  else if (rx.reps) parts.push(`${rx.sets} × ${fmtRange(rx.reps)}${side}`)
  else if (rx.hold) parts.push(`${rx.sets} × ${holdText(fmtRange(rx.hold))}${side}`)
  else parts.push(setCount(rx.sets))
  if (rx.rir) parts.push(rirText(rx.rir))
  if (rx.loadKg != null) parts.push(fmtLoad(rx.loadKg, rx.implementsCount))
  return parts.join(' · ')
}

/** One value of a prescription with its label, e.g. { label: 'Prestávka', value: '90 s' }. Shown by RxFacts (ui/kit.tsx), which wraps whole values. */
export interface RxFact { label: string; value: string }

/**
 * The prescription as separate labelled values (preview and walkthrough): sets, reps or hold, load, reserve, rest.
 * `rest.round`: the rest comes after a whole round of a superset.
 */
export function rxFacts(rx: Pick<Rx, 'sets' | 'reps' | 'hold' | 'rir' | 'loadKg' | 'implementsCount'>, opts: { unilateral?: boolean; rest?: { sec: number; round?: boolean } } = {}): RxFact[] {
  const side = sideText(opts.unilateral)
  const out: RxFact[] = [{ label: rx.sets === 1 ? tr('Séria', 'Set') : tr('Série', 'Sets'), value: String(rx.sets) }]
  if (rx.reps) out.push({ label: `${tr('Opakovania', 'Reps')}${side}`, value: fmtRange(rx.reps) })
  if (rx.hold) out.push({ label: rx.reps ? tr('Každé s výdržou', 'Each held for') : `${tr('Výdrž', 'Hold')}${side}`, value: `${fmtRange(rx.hold)} s` })
  if (rx.loadKg != null) out.push({ label: tr('Váha', 'Weight'), value: fmtLoad(rx.loadKg, rx.implementsCount) })
  if (rx.rir) out.push({ label: tr('Rezerva', 'Reserve'), value: fmtRange(rx.rir) })
  if (opts.rest) out.push({ label: opts.rest.round ? tr('Prestávka po kole', 'Rest after a round') : tr('Prestávka', 'Rest'), value: `${opts.rest.sec} s` })
  return out
}

/** Target of one set during the workout as parts that must not wrap inside, e.g. ["8-12 opak. na každú stranu", "rezerva 1-2"]. */
export function setTargetParts(rx: Pick<Rx, 'reps' | 'hold' | 'rir'>, opts: { unilateral?: boolean } = {}): string[] {
  const side = sideText(opts.unilateral)
  const parts: string[] = []
  if (rx.reps && rx.hold) parts.push(repsHoldText(rx.reps[0], rx.hold[0], side))
  else if (rx.reps) parts.push(`${fmtRange(rx.reps)} ${repsShort(rx.reps[1])}${side}`)
  else if (rx.hold) parts.push(`${holdText(fmtRange(rx.hold))}${side}`)
  if (rx.rir) parts.push(rirText(rx.rir))
  return parts
}

/** Dose of a corrective item, e.g. "10 opakovaní, každé s výdržou 6 s", "výdrž 30 s", "2 × 15 opak.". */
export function doseText(c: { sets: number; reps?: number; holdSec?: number }): string {
  const many = c.sets > 1
  if (c.reps && c.holdSec) return `${many ? `${setCount(c.sets)}: ` : ''}${repsHoldText(c.reps, c.holdSec)}`
  if (c.reps) return many ? `${c.sets} × ${c.reps} ${repsShort(c.reps)}` : repCount(c.reps)
  if (c.holdSec) return `${many ? `${c.sets} × ` : ''}${holdText(c.holdSec)}`
  return setCount(c.sets)
}

/** Exact kilograms in the notation of the language (plates of 1,25 kg must not be rounded). */
const kgExact = (kg: number): string => dec(String(Math.round(kg * 1000) / 1000))
/** Plates as a sum, e.g. "2,5 + 1,25". */
const plateSum = (kg: number[]): string => kg.map(kgExact).join(' + ')

/**
 * How to load the weight as words and numbers, e.g. { words: 'Kotúče na každú stranu', value: '2,5 + 1,25 kg' } (per dumbbell for
 * a pair), { words: 'Na každú stranu tyče', value: '20 kg' }. No value: there is nothing to put on. The numbers carry their unit.
 */
export function loadingParts(l: Loading): { words: string; value?: string } {
  if (l.kind === 'barbell') return l.perSideKg > 0 ? { words: tr('Na každú stranu tyče', 'On each side of the bar'), value: `${kgExact(l.perSideKg)} kg` } : { words: tr('Len tyč, bez kotúčov', 'Bar only, no plates') }
  if (!l.perSide.length) return { words: l.pair ? tr('Len rukoväte, bez kotúčov', 'Handles only, no plates') : tr('Len rukoväť, bez kotúčov', 'Handle only, no plates') }
  return { words: l.pair ? tr('Na každej činke na stranu', 'On each side of each dumbbell') : tr('Kotúče na každú stranu', 'Plates on each side'), value: `${plateSum(l.perSide)} kg` }
}

/** The same as one line, e.g. "Kotúče na každú stranu: 2,5 + 1,25 kg". */
export function loadingText(l: Loading): string {
  const p = loadingParts(l)
  return p.value ? `${p.words}: ${p.value}` : p.words
}

/** Short form for a weight chip, e.g. "2,5 + 1,25", "bez kotúčov", "20 na stranu". */
export function loadingShort(l: Loading): string {
  if (l.kind === 'barbell') return l.perSideKg > 0 ? `${kgExact(l.perSideKg)} ${tr('na stranu', 'each side')}` : tr('len tyč', 'bar only')
  return l.perSide.length ? plateSum(l.perSide) : tr('bez kotúčov', 'no plates')
}

/** Warm-up sets, e.g. "5,5 kg × 6" or "27,5 kg × 6, potom 47,5 kg × 3-6". */
export const warmupText = (sets: WarmupSet[]): string => sets.map((s) => `${fmtKg(s.loadKg)} × ${Array.isArray(s.reps) ? fmtRange(s.reps) : s.reps}`).join(tr(', potom ', ', then '))

/** Warm-up sets as rows of the set table: the weight and the reps of each set, one text per column. */
export const warmupCells = (sets: WarmupSet[]): string[][] => sets.map((s) => [fmtKg(s.loadKg), Array.isArray(s.reps) ? fmtRange(s.reps) : String(s.reps)])

/** What "Vymeniť cvik" offers, as the line under it in the menu: the variants the exercise has, or nothing when it has none. */
export function swapHint(variants: { easier: string | null; harder: string | null }): string {
  if (variants.easier && variants.harder) return tr('Ľahší alebo ťažší variant, alebo iný cvik', 'An easier or a harder variant, or another exercise')
  if (variants.easier) return tr('Ľahší variant alebo iný cvik', 'An easier variant or another exercise')
  if (variants.harder) return tr('Ťažší variant alebo iný cvik', 'A harder variant or another exercise')
  return ''
}

/** Load with "na činku" when the exercise uses two dumbbells (the same wording everywhere). */
export const fmtLoad = (kg: number | null, implementsCount?: 1 | 2 | null): string => fmtKg(kg) + (kg != null && implementsCount === 2 ? tr(' na činku', ' per dumbbell') : '')

/** Name of the no-load option of an exercise with an optional load: "Bez záťaže", or "Bez batohu" when the load is a backpack. */
export const noLoadText = (backpack?: boolean): string => (backpack ? tr('Bez batohu', 'No backpack') : tr('Bez záťaže', 'No load'))

/**
 * What was done the previous time, always with a unit: "60 kg × 8, 8, 7 opak.", "8 kg na činku × 10, 9 opak.",
 * "bez záťaže × 6 opak." (an optional load that was left out; `noLoad` is the name of that option), "8, 8, 7 opak." (an exercise
 * with no load to choose) and "30, 25 s" (holds). Empty when there are no values.
 */
export function lastTimeText(v: { loadKg: number | null; values: readonly number[]; unit?: 'reps' | 'hold'; implementsCount?: 1 | 2 | null; noLoad?: string | null }): string {
  if (!v.values.length) return ''
  const done = `${v.values.join(', ')} ${v.unit === 'hold' ? 's' : repsShort(v.values.length === 1 ? v.values[0] : v.values.length)}`
  const load = v.loadKg != null ? fmtLoad(v.loadKg, v.implementsCount) : v.noLoad ? v.noLoad.toLocaleLowerCase(locale()) : ''
  return load ? `${load} × ${done}` : done
}

export const weekStart = (d = new Date()): Date => {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate())
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7))
  return x
}
/** A short date with the weekday: "st 23. 12.", in English "Wed 23 Dec". */
export const fmtDate = (iso: string): string => {
  const d = new Date(iso)
  return tr(d.toLocaleDateString('sk-SK', { weekday: 'short', day: 'numeric', month: 'numeric' }), `${WEEKDAY_SHORT_EN[d.getDay()]} ${dayMonthEn(d)}`)
}

const WEEKDAY_LONG = ['nedeľa', 'pondelok', 'utorok', 'streda', 'štvrtok', 'piatok', 'sobota'] // i18n-ok
/** Full date and time for a title, e.g. "Štvrtok 10. 12. 2026, 18:30", in English "Thu 10 Dec 2026, 18:30" (local time). */
export function fmtDateTime(iso: string): string {
  const d = new Date(iso)
  const p = (n: number) => String(n).padStart(2, '0')
  return tr(`${cap(WEEKDAY_LONG[d.getDay()])} ${d.getDate()}. ${d.getMonth() + 1}. ${d.getFullYear()}, ${d.getHours()}:${p(d.getMinutes())}`, `${fmtDate(iso)} ${d.getFullYear()}, ${p(d.getHours())}:${p(d.getMinutes())}`)
}

/**
 * The best set of a workout in words, e.g. "8 kg na činku × 10", "12 opakovaní" (no load), "výdrž 40 s".
 * The load is per dumbbell when the exercise uses two (the same wording as everywhere else).
 */
export function bestSetText(v: { loadKg: number | null; reps: number | null; holdSec: number | null }, implementsCount?: 1 | 2 | null): string {
  if (v.reps != null) return v.loadKg != null ? `${fmtLoad(v.loadKg, implementsCount)} × ${v.reps}` : repCount(v.reps)
  return v.holdSec != null ? holdText(v.holdSec) : '-'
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
  return tr(
    `Oproti minulému tréningu stúpla váha pri ${up.length === 1 ? `cviku ${up[0].name}` : `${up.length} cvikoch`}.`,
    `The weight went up since last time on ${up.length === 1 ? up[0].name : countEn(up.length, 'exercise', 'exercises')}.`,
  )
}

/** Slovak plural forms (one / 2-4 / many), e.g. 1 minúta, 2 minúty, 5 minút */
export function plural(n: number, one: string, few: string, many: string): string { return n === 1 ? one : n >= 2 && n <= 4 ? few : many }

/** The number with the noun in the right form, e.g. "1 tréning", "3 tréningy", "5 tréningov". */
export function count(n: number, one: string, few: string, many: string): string { return `${fmtNum(n)} ${plural(n, one, few, many)}` }

/** Logged work sets of the prescribed ones, e.g. "2 z 3 sérií", "1 zo 4 sérií", "1 z 1 série". */
export const setsOfText = (done: number, total: number): string => tr(`${done} ${fromCount(total)} ${total} ${plural(total, 'série', 'sérií', 'sérií')}`, `${done} of ${countEn(total, 'set', 'sets')}`)

/**
 * The same as a statement, e.g. "3 z 3 sérií hotové", "1 z 1 série hotová", "5 z 5 sérií hotových"; with more sets than
 * prescribed "4 série hotové, v pláne 3".
 */
export function setsDoneText(done: number, total: number): string {
  if (done > total) return tr(`${count(done, 'séria hotová', 'série hotové', 'sérií hotových')}, v pláne ${total}`, `${countEn(done, 'set', 'sets')} done, ${total} planned`)
  return `${setsOfText(done, total)} ${tr(plural(done, 'hotová', 'hotové', 'hotových'), 'done')}`
}

/** Sets of the plan that are not logged yet, as a sentence: "Zostáva 1 séria.", "Zostávajú 3 série.", "Zostáva 11 sérií." */
export const setsLeftText = (left: number): string => tr(`${plural(left, 'Zostáva', 'Zostávajú', 'Zostáva')} ${count(left, 'séria', 'série', 'sérií')}.`, `${countEn(left, 'set', 'sets')} left.`)

/**
 * The status after a set is logged: "Séria 3 zapísaná", or "Zapísané" for a corrective item, and the exercise the screen moves
 * to: "· ďalej Kľuk" (`nextName`). Inside a superset the bottom panel itself says what comes right away, so the status does not.
 */
export function setLoggedText(v: { setIndex: number; corrective?: boolean; nextName?: string | null }): string {
  const what = v.corrective ? tr('Zapísané', 'Logged') : tr(`Séria ${v.setIndex} zapísaná`, `Set ${v.setIndex} logged`)
  return v.nextName ? `${what} · ${tr(`ďalej ${v.nextName}`, `next ${v.nextName}`)}` : what
}

/** First letter upper case (generator messages start with a pattern label). */
export const cap = (s: string): string => (s ? s.charAt(0).toLocaleUpperCase(locale()) + s.slice(1) : s)

/** Fixed number of decimals with a decimal comma, e.g. fmtDec(0.14) = "0,1". */
export const fmtDec = (n: number, digits = 1): string => dec(n.toFixed(digits))

/** RIR as shown on the chips (4 means "4 or more"). */
export const fmtRir = (rir: number): string => (rir >= 4 ? '4+' : String(rir))

/** What a set logs, e.g. "20 kg × 6 · rezerva 2", "8 opak." (no load) or "30 s" (hold). Shown on the main button and on logged sets. */
export function setSummary(v: { loadKg: number | null; reps: number | null; holdSec: number | null; rir?: number | null }): string {
  const work = v.reps != null ? (v.loadKg != null ? `${fmtNum(v.loadKg)} kg × ${v.reps}` : `${v.reps} ${repsShort(v.reps)}`) : v.holdSec != null ? `${v.holdSec} s` : ''
  return [work, v.rir != null ? tr(`rezerva ${fmtRir(v.rir)}`, `reserve ${fmtRir(v.rir)}`) : ''].filter(Boolean).join(' · ')
}

/** Aliases worth showing next to the names: without repeats of the names or of each other (compared without case and diacritics). */
export function distinctAliases(names: string[], aliases: string[]): string[] {
  const seen = new Set(names.map(norm))
  return aliases.filter((a) => { const k = norm(a); if (!k || seen.has(k)) return false; seen.add(k); return true })
}

// ---------- numbers and dates for the nutrition module

/** Rounded integer with thousands separated by a non-breaking space, e.g. "3 500"; in English by a comma, "3,500". */
export const fmtInt = (n: number): string => {
  const r = Math.round(n)
  return (r < 0 ? '-' : '') + String(Math.abs(r)).replace(/\B(?=(\d{3})+(?!\d))/g, getLang() === 'en' ? ',' : '\u00a0')
}

/** Signed number with a decimal comma and a plain hyphen as the minus, e.g. "+0,3", "-0,5", "0,0". */
export const fmtSigned = (n: number, digits = 1): string => {
  const f = 10 ** digits
  const scaled = Math.round(Number((Math.abs(n) * f).toPrecision(12))) // toPrecision: 0.285 * 100 is 28.499999999999996
  const text = dec((scaled / f).toFixed(digits))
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

// ---------- nouns and dates used by several texts above

const setCount = (n: number): string => tr(count(n, 'séria', 'série', 'sérií'), countEn(n, 'set', 'sets'))
const repCount = (n: number): string => tr(count(n, 'opakovanie', 'opakovania', 'opakovaní'), countEn(n, 'rep', 'reps'))
/** The unit after a number of repetitions: "opak.", in English "rep" or "reps". */
const repsShort = (n: number): string => tr('opak.', pluralEn(n, 'rep', 'reps'))
/** A hold with its length: "výdrž 30 s", in English "30 s hold". */
const holdText = (sec: number | string): string => tr(`výdrž ${sec} s`, `${sec} s hold`)

// ---------- English

const WEEKDAY_SHORT_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTH_SHORT_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
/** "23 Dec": from a list of names, so the text does not depend on the machine. */
export const dayMonthEn = (d: Date): string => `${d.getDate()} ${MONTH_SHORT_EN[d.getMonth()]}`

/** "3 sets": the English counterpart of count (English has two plural forms). */
export const countEn = (n: number, one: string, other: string): string => `${fmtNum(n)} ${pluralEn(n, one, other)}`

/** The name of an exercise in the language of the interface; the Slovak name stands in for a missing English one. */
export const exName = (ex: { nameSk: string; nameEn?: string | null }): string => tr(ex.nameSk, ex.nameEn || ex.nameSk)
