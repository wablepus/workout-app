// "Right now" workout generator. Deterministic and rule-based (docs/04-algoritmus-generatora-a-progresie.md).
// Pure functions without database access: everything they need comes in the input.
import type { CorrectiveItem, Exercise, ExercisePref, ExerciseState, Limitation, Location, PlanBlock, PlanItem, Rules, Rx, Workout } from './types'
import { STACK_TOKENS, loadOptions, locationTokens, nearestAvailable, satisfiedSet } from './weights'
import { tr } from './i18n'
import { PATTERN_SK, cap, exName } from './text'

export type Focus = 'full' | 'upper' | 'lower' | 'push' | 'pull' | 'legs' | 'muscles'
export const FOCUS_LABEL: Record<Focus, string> = tr({ full: 'Celé telo', upper: 'Horná časť', lower: 'Dolná časť', push: 'Tlak (push)', pull: 'Ťah (pull)', legs: 'Nohy', muscles: 'Vybrané svaly' }, { full: 'Full body', upper: 'Upper body', lower: 'Lower body', push: 'Push', pull: 'Pull', legs: 'Legs', muscles: 'Selected muscles' })
/** Template id and focus of a standalone corrective block ("Len korekčný blok"). */
export const CORRECTIVE_TEMPLATE = 'CORR'
export const CORRECTIVE_FOCUS = 'corrective'
/** Name of a workout's focus, also for a standalone corrective block. */
export const focusLabel = (f: string): string => (f === CORRECTIVE_FOCUS ? tr('Korekčný blok', 'Corrective block') : FOCUS_LABEL[f as Focus] ?? f)

export interface HistorySession {
  endedAt: string
  locationId: string
  templateId: string
  muscleSets: Record<string, number> // fractional hard sets per muscle in this workout
  items: { slotKey: string; exerciseId: string }[]
}

export interface GenInput {
  exercises: Exercise[]
  rules: Rules
  location: Location
  focus: Focus
  muscles?: string[]
  budgetMin: number | null
  warmupGeneral: boolean
  corrective: boolean
  limitations: Limitation[]
  prefs: Record<string, ExercisePref>
  states: Record<string, ExerciseState>
  history: HistorySession[]
  carryOver?: string[]
  /** "Dnes citlivé zápästie": leave out every exercise with wrist load or support (sensitiveWristOk) */
  sensitiveWrist?: boolean
  /** "Znova": exercises of the previous drafts; each slot takes the best candidate outside this list when it has one */
  avoid?: string[]
  now?: Date
}

interface Slot {
  key: string
  patterns?: string[]
  muscles?: string[]
  role: 'main' | 'accessory' | 'isolation' | 'core'
  priority: 1 | 2 | 3
  fallback?: string[]
  carried?: boolean
}
const S = (key: string, patterns: string[], role: Slot['role'], priority: Slot['priority'], extra: Partial<Slot> = {}): Slot => ({ key, patterns, role, priority, ...extra })

// Templates: slots (pattern, role, priority), not exercises. Every workout has at least a leg push, an upper pull and an upper push (R04).
export const TEMPLATES: Record<string, Slot[]> = {
  'FB-A': [S('sq', ['squat', 'lunge'], 'main', 1), S('hp', ['horizontal_push'], 'main', 1), S('hpull', ['horizontal_pull'], 'main', 1), S('hinge', ['hinge', 'hip_thrust'], 'accessory', 2), S('vp', ['lateral_raise', 'vertical_push'], 'accessory', 2), S('bi', ['elbow_flexion'], 'isolation', 3), S('tri', ['elbow_extension'], 'isolation', 3), S('core', ['core_anti_extension', 'core_flexion'], 'core', 3)],
  'FB-B': [S('hinge', ['hinge'], 'main', 1), S('vp', ['vertical_push'], 'main', 1), S('vpull', ['vertical_pull'], 'main', 1, { fallback: ['pullover', 'horizontal_pull'] }), S('lunge', ['lunge'], 'accessory', 2), S('rear', ['rear_delt_fly'], 'isolation', 2), S('calf', ['calf_raise'], 'isolation', 3), S('kf', ['knee_flexion'], 'isolation', 3), S('core', ['core_lateral', 'core_rotation'], 'core', 3)],
  'UP-A': [S('hp', ['horizontal_push'], 'main', 1), S('hpull', ['horizontal_pull'], 'main', 1), S('vp', ['vertical_push'], 'accessory', 1), S('vpull', ['vertical_pull'], 'accessory', 2, { fallback: ['pullover', 'horizontal_pull'] }), S('lat', ['lateral_raise', 'rear_delt_fly'], 'isolation', 2), S('bi', ['elbow_flexion'], 'isolation', 3), S('tri', ['elbow_extension'], 'isolation', 3)],
  'UP-B': [S('vp', ['vertical_push'], 'main', 1), S('vpull', ['vertical_pull'], 'main', 1, { fallback: ['pullover', 'horizontal_pull'] }), S('hp', ['horizontal_push'], 'accessory', 1), S('hpull', ['horizontal_pull'], 'accessory', 2), S('rear', ['rear_delt_fly'], 'isolation', 2), S('lat', ['lateral_raise'], 'isolation', 3), S('bi', ['elbow_flexion'], 'isolation', 3), S('tri', ['elbow_extension'], 'isolation', 3)],
  'LO-A': [S('sq', ['squat'], 'main', 1), S('hinge', ['hinge'], 'main', 1), S('lunge', ['lunge'], 'accessory', 2), S('ht', ['hip_thrust'], 'accessory', 2), S('kf', ['knee_flexion'], 'isolation', 2), S('ke', ['knee_extension'], 'isolation', 3), S('calf', ['calf_raise'], 'isolation', 3), S('core', ['core_anti_extension', 'core_flexion'], 'core', 3)],
  'LO-B': [S('hinge', ['hinge'], 'main', 1), S('sq', ['squat', 'lunge'], 'main', 1), S('ht', ['hip_thrust'], 'accessory', 2), S('kf', ['knee_flexion'], 'isolation', 2), S('lunge', ['lunge'], 'accessory', 2), S('calf', ['calf_raise'], 'isolation', 3), S('abd', ['hip_abduction', 'hip_adduction'], 'isolation', 3), S('core', ['core_lateral', 'core_rotation'], 'core', 3)],
  PUSH: [S('hp', ['horizontal_push'], 'main', 1), S('vp', ['vertical_push'], 'main', 1), S('fly', ['chest_fly', 'dip'], 'accessory', 2), S('lat', ['lateral_raise'], 'isolation', 2), S('tri', ['elbow_extension'], 'isolation', 2), S('tri2', ['elbow_extension'], 'isolation', 3), S('fr', ['front_raise'], 'isolation', 3)],
  PULL: [S('hpull', ['horizontal_pull'], 'main', 1), S('vpull', ['vertical_pull'], 'main', 1, { fallback: ['pullover', 'horizontal_pull'] }), S('rear', ['rear_delt_fly'], 'isolation', 2), S('bi', ['elbow_flexion'], 'isolation', 2), S('shr', ['shrug', 'upright_row'], 'isolation', 3), S('bi2', ['elbow_flexion'], 'isolation', 3), S('wf', ['wrist_forearm'], 'isolation', 3)],
}

// Fixed grips that keep the wrist neutral like push-up handles. Dumbbells and kettlebells do not belong here (R08: round plates roll).
const NEUTRAL_GRIP_TOKENS = ['pushup_handles', 'dip_bars', 'suspension', 'bands', 'cable', 'barbell', 'smith_machine', 'trap_bar', 'ez_bar', 'rack', 'pullup_bar']
const BARBELL_FAMILY = ['barbell', 'ez_bar', 'smith_machine', 'trap_bar', 'rack']
const LOWER = new Set(['squat', 'lunge', 'hinge', 'hip_thrust', 'knee_flexion', 'knee_extension', 'calf_raise', 'hip_abduction', 'hip_adduction'])
const CORE = new Set(['core_flexion', 'core_anti_extension', 'core_rotation', 'core_lateral', 'back_extension'])
const NOT_TRAINING = new Set(['stretch_mobility', 'neck', 'other'])

const wristLimitation = (limitations: Limitation[]) => limitations.find((l) => l.code === 'wrist_extension_load' && l.status === 'active')
export const wristActive = (limitations: Limitation[]): boolean => !!wristLimitation(limitations)
export const patternLabel = (p: string): string => PATTERN_SK[p] ?? p

/** Wrist note for an exercise while the limitation is active. Always computed from the exercise, so a swap or an added exercise cannot lose it. */
export function wristNote(ex: Exercise, limitations: Limitation[]): string | null {
  if (!wristActive(limitations)) return null
  const r = ex.restrictions.find((x) => x.limitation === 'wrist_extension_load')
  if (ex.wrist.palmsOnFloor || r) return ex.wrist.note ?? r?.note ?? null
  // "conditional" category (R08): barbell with the wrist bent back
  if (ex.wrist.note && ex.equipment.required.some((t) => BARBELL_FAMILY.includes(t))) return ex.wrist.note
  return null
}

/**
 * Short instruction over the exercise image when the wrist limitation changes how the exercise is done (the picture shows the usual way):
 * support on handles, forearms or fists instead of the palms, or the technique change of the exercise (e.g. the pullover grip).
 */
export function wristOverlay(ex: Exercise, limitations: Limitation[]): string | null {
  if (!wristActive(limitations)) return null
  const w = ex.wrist
  if (w.palmsOnFloor) {
    const on = [w.handlesOk && tr('podpery', 'handles'), w.forearmsOk && tr('predlaktia', 'forearms'), w.fistsOk && tr('päste', 'fists')].filter((x): x is string => !!x)
    if (!on.length) return null
    const list = on.length > 1 ? `${on.slice(0, -1).join(', ')} ${tr('alebo', 'or')} ${on[on.length - 1]}` : on[0]
    return tr(`Opieraj sa o ${list}, nie o dlane`, `Support yourself on ${list}, not on your palms`)
  }
  return ex.restrictions.find((x) => x.limitation === 'wrist_extension_load' && x.effect === 'modify')?.note ?? null
}

/**
 * Wrist load of an exercise from its data, from none to the most (wrist categories of R08, docs/04 section 1.7):
 * 0 = no support and nothing about the wrist (category D), 1 = support on the forearms (C), 2 = the wrist works or holds the load
 * in a way the data warns about (technique change, wrist exercises, barbell grip), 3 = support on the hands: push-up handles,
 * bars, pushing in straps or palms (B, and A when the limitation is off).
 */
export type WristLoad = 0 | 1 | 2 | 3
const HAND_SUPPORT_TOKENS = ['pushup_handles', 'dip_bars']
export function wristLoad(ex: Exercise): WristLoad {
  const w = ex.wrist, req = ex.equipment.required
  if ((w.palmsOnFloor && !w.forearmsOk) || req.some((t) => HAND_SUPPORT_TOKENS.includes(t)) || (req.includes('suspension') && ex.force === 'push')) return 3
  if (!w.palmsOnFloor && ex.restrictions.some((r) => r.limitation === 'wrist_extension_load')) return 2
  if (ex.pattern === 'wrist_forearm' || (w.note && req.some((t) => BARBELL_FAMILY.includes(t)))) return 2
  return w.forearmsOk ? 1 : 0
}
/** Short label of the wrist load for a list of substitutes (none where the wrist note says more). */
export const WRIST_LOAD_LABEL: Record<WristLoad, string | null> = tr(
  { 0: 'Bez opory o ruky', 1: 'Opora na predlaktiach', 2: null, 3: 'Opora o ruky' },
  { 0: 'No hand support', 1: 'Forearm support', 2: null, 3: 'Hand support' },
)
/** Allowed with "Dnes citlivé zápästie": no palms on the floor, no support on the hands, no wrist work or grip warning. */
export const sensitiveWristOk = (ex: Exercise): boolean => !ex.wrist.palmsOnFloor && wristLoad(ex) <= 1

export interface PoolEntry { ex: Exercise; note?: string }

/** Exercises usable at the location: equipment, bans, wrist limitation (categories A to D, R08), "Dnes citlivé zápästie". */
export function buildPool(exercises: Exercise[], location: Location, limitations: Limitation[], prefs: Record<string, ExercisePref>, rules: Pick<Rules, 'wrist'>, opts: { includeNonTraining?: boolean; sensitiveWrist?: boolean } = {}): PoolEntry[] {
  const tokens = locationTokens(location)
  const wl = wristLimitation(limitations)
  const out: PoolEntry[] = []
  for (const ex of exercises) {
    if (prefs[ex.id]?.banned) continue
    const set = satisfiedSet(ex, tokens)
    if (!set) continue
    if (!opts.includeNonTraining && NOT_TRAINING.has(ex.pattern)) continue
    if (opts.sensitiveWrist && !sensitiveWristOk(ex)) continue
    if (wl) {
      if (rules.wrist.quadrupedExercises.includes(ex.id) && !wl.quadrupedOk) continue // quadruped kneeling only after confirmation
      const r = ex.restrictions.find((x) => x.limitation === 'wrist_extension_load')
      if (ex.wrist.palmsOnFloor || r) {
        if (r?.effect === 'avoid') continue
        const usableVariant = (ex.wrist.handlesOk && (tokens.has('pushup_handles') || set.some((t) => NEUTRAL_GRIP_TOKENS.includes(t)))) || ex.wrist.forearmsOk
        // without weight on the palms, "modify" is a technique change (e.g. the pullover grip): the exercise stays with a note
        const techniqueOnly = !ex.wrist.palmsOnFloor && r?.effect === 'modify'
        if (!usableVariant && !techniqueOnly) continue // category A: never offer
      }
    }
    out.push({ ex, note: wristNote(ex, limitations) ?? undefined })
  }
  return out
}

const hoursSince = (iso: string, now: Date) => (now.getTime() - new Date(iso).getTime()) / 36e5

/** Fewest hours since the last hard workout of any of the exercise's primary muscles. */
function recoveryHours(ex: Exercise, history: HistorySession[], now: Date): number {
  let h = Infinity
  for (const s of history) for (const m of ex.primaryMuscles) if ((s.muscleSets[m] ?? 0) >= 2) h = Math.min(h, hoursSince(s.endedAt, now))
  return h
}

function slotCandidates(slot: Slot, pool: PoolEntry[], chosen: Set<string>): PoolEntry[] {
  const match = (p: PoolEntry) => !chosen.has(p.ex.id) && ((slot.patterns?.includes(p.ex.pattern) ?? false) || (slot.muscles?.some((m) => p.ex.primaryMuscles.includes(m)) ?? false))
  return pool.filter(match)
}

/** At a location with cables or machines, an exercise that can be done there only with a band is ranked below the others (U-9). */
const bandOnly = (ex: Exercise, tokens: Set<string>): boolean => [ex.equipment.required, ...ex.equipment.alternatives].filter((s) => s.every((t) => tokens.has(t))).every((s) => s.includes('bands'))
const BAND_PENALTY = 3 // more than the gym bonus for external load (+2), so a cable or machine exercise of the slot comes first

function scoreEx(ex: Exercise, slot: Slot, inp: GenInput, lastForSlot: string | undefined, now: Date, tokens: Set<string>): number {
  let s = 0
  if (STACK_TOKENS.some((t) => tokens.has(t)) && bandOnly(ex, tokens)) s -= BAND_PENALTY
  if (inp.prefs[ex.id]?.favorite) s += 10 // favorites take precedence (F-33)
  if (lastForSlot === ex.id) s += 2 // stability within a block (R06)
  if (slot.role === 'main') s += ex.mechanic === 'compound' ? 2 : -2
  if (slot.role === 'main' && ex.repProfile === 'compound_main') s += 1
  if (slot.role === 'isolation') s += ex.mechanic === 'isolation' ? 2 : 0
  if (slot.role === 'core') s += ex.repProfile === 'isometric_hold' ? 1 : 0
  if (inp.location.kind === 'home') {
    if (ex.tier === 'home') s += 1
    if (ex.unilateral || ex.loadType.startsWith('bodyweight')) s += 1
    if (slot.role === 'main' && ex.progression.easier && ex.progression.harder) s += 1 // without history, start in the middle of the chain
    if (slot.role === 'main' && ex.difficulty === 'beginner') s += 1
    if (ex.loadType === 'external' && ex.repProfile === 'compound_main' && !ex.unilateral) s -= 2 // light dumbbells cannot load a bilateral main lift (R05)
  } else if (slot.role !== 'core' && ex.loadType === 'external') s += 2 // at the gym, external load wins
  if (inp.location.kind === 'gym' && slot.role === 'main' && ex.tier === 'gym') s += 1
  if (ex.difficulty === 'expert') s -= 2
  const h = recoveryHours(ex, inp.history, now)
  if (h < 24) s -= 4
  else if (h < 48) s -= 2
  return s
}

const clampRir = (rir: number[], bonus: number): [number, number] => [Math.min(5, rir[0] + bonus), Math.min(5, rir[1] + bonus)]

export function prescribe(ex: Exercise, location: Location, state: ExerciseState | undefined, rules: Rules, rirBonus = 0): Rx {
  const p = rules.repProfiles[ex.repProfile]
  const opt = loadOptions(ex, location)
  const base = { restSec: p.restHypertrophySec ?? p.restSec ?? 90, loadKg: null as number | null, implementsCount: opt.implementsCount }
  if (ex.repProfile === 'mobility') return { sets: 2, baseSets: 2, hold: [30, 30], rir: null, ...base, restSec: 15 }
  if (ex.repProfile === 'isometric_hold') { const s = p.sets ?? 3; return { sets: s, baseSets: s, hold: [p.holdSec?.[0] ?? 20, p.holdSec?.[1] ?? 60], rir: null, ...base, restSec: p.restSec ?? 60 } }
  let [repMin, repMax] = p.hypertrophyReps ?? [8, 15]
  let sets = p.sets ?? 3
  const sug = state?.byLocation?.[location.id] ?? state?.nextSuggestion // the suggestion for this location takes precedence
  if (sug) { repMin = sug.repMin; repMax = sug.repMax; if (sug.sets) sets = sug.sets }
  // a class without RIR (movement control, motor_control) is not taken to failure
  const rir = p.rir === null ? null : clampRir(repMax > rules.lightLoad.repsAbove ? rules.lightLoad.rirAbove : (p.rir ?? [1, 3]), rirBonus)
  let loadKg: number | null = null
  if (opt.weights && opt.weights.length) {
    const want = sug?.loadKg ?? state?.lastLoadKg ?? null
    if (want != null) loadKg = nearestAvailable(opt.weights, want)
  }
  return { sets, baseSets: sets, reps: [repMin, repMax], rir, ...base, loadKg }
}

/** The first workout after a break of returnAfterDaysOff days (R04); a standalone corrective block is not a training workout. */
export function isAfterBreak(history: HistorySession[], rules: Rules, now: Date): boolean {
  const last = history.filter((h) => h.templateId !== CORRECTIVE_TEMPLATE).sort((a, b) => b.endedAt.localeCompare(a.endedAt))[0]
  return last ? hoursSince(last.endedAt, now) / 24 >= rules.recovery.returnAfterDaysOff : false
}

/**
 * Today's prescription of an exercise: the stored suggestion (prescribe), with a reserve larger by one for a muscle trained
 * less than 48 h ago and by returnRirBonus after a break (R04), and the note that says so. Used by the generator and by
 * "Zopakovať tréning".
 */
export function prescribeToday(ex: Exercise, location: Location, state: ExerciseState | undefined, rules: Rules, history: HistorySession[], now: Date, afterBreak: boolean): { rx: Rx; note?: string; recoveryHours: number } {
  const rec = recoveryHours(ex, history, now)
  const rirBonus = (afterBreak ? rules.recovery.returnRirBonus : 0) + (rec < 48 ? 1 : 0)
  const rx = prescribe(ex, location, state, rules, rirBonus)
  // the wrist note is not added here: screens compute it from the exercise (wristNote) so it is not lost
  // (each note is one sentence that ends with a period and names the reserve: the preview splits and tags them by that)
  const note = [
    rec < 48 ? tr('Sval bol trénovaný pred menej ako 48 h: dnes bez zlyhania, rezerva o 1 opakovanie väčšia.', 'This muscle was trained less than 48 h ago: not to failure today, the reserve is larger by 1 rep.') : '',
    afterBreak ? tr('Prvý tréning po pauze: nechaj väčšiu rezervu.', 'The first workout after a break: keep a larger reserve.') : '',
  ].filter(Boolean).join(' ')
  return { rx, note: note || undefined, recoveryHours: rec }
}

/** Specific warm-up sets before the first heavy free-weight exercise of a muscle group (R04): 1 at home, 2 at the gym. `seen` collects the groups. */
export function warmupSetsFor(ex: Exercise, location: Location, seen: Set<string>): number {
  const group = ex.primaryMuscles[0]
  const n = ex.repProfile === 'compound_main' && ex.loadType === 'external' && !seen.has(group) ? (location.kind === 'home' ? 1 : 2) : 0
  seen.add(group)
  return n
}

/**
 * Swap or easier/harder variant in a time-limited workout: the new prescription keeps the time cut of the old one
 * (no more sets and no longer rest), while baseSets stays the new exercise's own, so its progression is not affected.
 */
export function inheritTimeCut(rx: Rx, old: Rx): Rx {
  return { ...rx, sets: Math.min(rx.sets, old.sets), restSec: Math.min(rx.restSec, old.restSec), baseSets: rx.baseSets ?? rx.sets }
}

// ---------- time (docs/04, section 6)
const holdWork = (rx: Rx, rules: Rules) => (rx.hold ? (rx.hold[0] + rx.hold[1]) / 2 + 10 : rules.time.workSecDefault)
export function correctiveSec(items: CorrectiveItem[]): number {
  return items.reduce((s, it) => s + it.sets * ((it.reps ?? 1) * (it.holdSec ?? 4) + it.restSec), 0)
}
export function estimateSec(w: Pick<Workout, 'blocks' | 'warmupGeneral' | 'corrective'>, rules: Rules): number {
  let t = w.warmupGeneral ? rules.time.generalWarmupSec : 0
  for (const b of w.blocks) {
    const work = b.items.reduce((s, it) => s + holdWork(it.rx, rules), 0)
    const rest = Math.max(...b.items.map((it) => it.rx.restSec))
    const sets = Math.max(...b.items.map((it) => it.rx.sets))
    t += sets * (work + rest) - rest + rules.time.transitionSec * b.items.length + b.warmupSets * (rules.time.workSecDefault + 60)
  }
  return t + correctiveSec(w.corrective)
}

// ---------- supersets (R06)
/** Whether two plan items may form a superset; the reason shown in the preview, or false. */
export function canPair(a: PlanItem, b: PlanItem, ex: (id: string) => Exercise, rules: Rules): string | false {
  const ea = ex(a.exerciseId), eb = ex(b.exerciseId)
  if (ea.primaryMuscles.some((m) => eb.primaryMuscles.includes(m))) return false
  const heavyFree = (e: Exercise) => e.repProfile === 'compound_main' && (e.equipment.required.includes('barbell') || e.equipment.required.includes('trap_bar'))
  if (heavyFree(ea) && heavyFree(eb)) return false
  if (rules.supersets.antagonistPairs.some(([x, y]) => (ea.pattern === x && eb.pattern === y) || (ea.pattern === y && eb.pattern === x))) return tr(`Protiľahlé pohyby: ${patternLabel(ea.pattern)} a ${patternLabel(eb.pattern)}.`, `Opposite movements: ${patternLabel(ea.pattern)} and ${patternLabel(eb.pattern)}.`)
  const upper = (e: Exercise) => !LOWER.has(e.pattern) && !CORE.has(e.pattern)
  const region = (e: Exercise) => (LOWER.has(e.pattern) ? tr('dolná časť', 'lower body') : CORE.has(e.pattern) ? tr('brucho', 'core') : tr('horná časť', 'upper body'))
  // the reason names the parts in the order of the exercises (A1 first)
  if (rules.supersets.allowUpperLower && upper(ea) !== upper(eb) && a.priority > 1 && b.priority > 1) return tr(`${cap(region(ea))} a ${region(eb)}: každý cvik na iné svaly.`, `${cap(region(ea))} and ${region(eb)}: each exercise works different muscles.`)
  return false
}

/**
 * With plate-loaded dumbbells, a superset of two dumbbell exercises at different weights (or a weight not known yet) means
 * re-plating in every round (U-8). The same weight, or an exercise without dumbbells in the pair, needs none.
 */
export function replates(a: PlanItem, b: PlanItem, ex: (id: string) => Exercise, location: Location): boolean {
  if (!location.equipment.some((e) => e.token === 'dumbbells' && 'kind' in e && e.kind === 'plate_loaded')) return false
  const plated = (it: PlanItem) => loadOptions(ex(it.exerciseId), location).kind === 'dumbbells'
  if (!plated(a) || !plated(b)) return false
  return a.rx.loadKg == null || b.rx.loadKg == null || Math.abs(a.rx.loadKg - b.rx.loadKg) > 1e-6
}

/** Superset partner from the candidates in plan order: the first that may pair (R06), preferring one that needs no re-plating. */
export function supersetPartner(item: PlanItem, candidates: PlanItem[], ex: (id: string) => Exercise, rules: Rules, location: Location): PlanItem | null {
  const ok = candidates.filter((o) => canPair(item, o, ex, rules))
  return ok.find((o) => !replates(item, o, ex, location)) ?? ok[0] ?? null
}

interface Draft extends Workout { removed: { block: PlanBlock; index: number }[] }

function supersetPass(w: Draft, onlyNonMain: boolean, ex: (id: string) => Exercise, rules: Rules, location: Location): void {
  const singles = w.blocks.filter((b) => b.items.length === 1)
  const used = new Set<PlanBlock>()
  const out: PlanBlock[] = []
  for (const b of w.blocks) {
    if (used.has(b)) continue
    if (b.items.length > 1 || (onlyNonMain && b.items[0].priority === 1)) { out.push(b); continue }
    const options = singles.filter((o) => o !== b && !used.has(o) && !(onlyNonMain && o.items[0].priority === 1))
    const pick = supersetPartner(b.items[0], options.map((o) => o.items[0]), ex, rules, location)
    const partner = pick ? options.find((o) => o.items[0] === pick) : undefined
    if (partner) { used.add(b); used.add(partner); out.push({ items: [b.items[0], partner.items[0]], warmupSets: b.warmupSets, why: canPair(b.items[0], partner.items[0], ex, rules) as string }) }
    else out.push(b)
  }
  w.blocks = out
}

const minPriority = (b: PlanBlock) => Math.min(...b.items.map((it) => it.priority))

const WARMUP_CUT = tr('bez všeobecnej rozcvičky', 'no general warm-up')

function fit(w: Draft, budgetMin: number | null, ex: (id: string) => Exercise, rules: Rules, location: Location): Draft {
  const names = (b: PlanBlock) => b.items.map((it) => exName(ex(it.exerciseId)))
  if (budgetMin == null || budgetMin >= 90) extendLong(w, budgetMin, rules)
  if (budgetMin == null) return w
  const limit = budgetMin * 60
  const over = () => estimateSec(w, rules) > limit
  const dropAtLeast = (prio: number) => () => {
    for (let i = w.blocks.length - 1; i >= 0 && over(); i--) {
      if (minPriority(w.blocks[i]) >= prio) { w.removed.push({ block: w.blocks[i], index: i }); w.blocks.splice(i, 1) }
    }
  }
  // labels say the outcome, not the procedure; the drop steps have none: what was left out is listed by name in dropped
  const steps: [string | null, () => void][] = [
    [WARMUP_CUT, () => { w.warmupGeneral = false }],
    [tr('doplnkové cviky v supersériách', 'accessory exercises in supersets'), () => supersetPass(w, true, ex, rules, location)],
    [tr('doplnkové cviky po 2 sériách', 'accessory exercises with 2 sets'), () => { w.blocks.forEach((b) => b.items.forEach((it) => { if (it.priority > 1) it.rx.sets = Math.min(it.rx.sets, 2) })) }],
    [null, dropAtLeast(3)],
    [tr('aj hlavné cviky po 2 sériách', 'main exercises with 2 sets too'), () => { w.blocks.forEach((b) => b.items.forEach((it) => { it.rx.sets = Math.min(it.rx.sets, 2) })) }],
    [null, dropAtLeast(2)],
    [tr('prestávky najviac 90 s', 'rest of at most 90 s'), () => { w.blocks.forEach((b) => b.items.forEach((it) => { it.rx.restSec = Math.min(it.rx.restSec, 90) })) }],
    [tr('aj hlavné cviky v supersériách', 'main exercises in supersets too'), () => supersetPass(w, false, ex, rules, location)],
  ]
  for (const [label, run] of steps) {
    if (!over()) break
    const before = estimateSec(w, rules)
    run()
    if (label && estimateSec(w, rules) < before) w.applied.push(label) // only a step that changed something is recorded
  }
  // put removed blocks back in their original place with 2 sets if they still fit
  for (const r of [...w.removed].reverse()) {
    r.block.items.forEach((it) => { it.rx.sets = Math.min(it.rx.sets, 2) })
    const at = Math.min(r.index, w.blocks.length)
    w.blocks.splice(at, 0, r.block)
    if (over()) { w.blocks.splice(at, 1); w.dropped.push(...names(r.block)) }
  }
  // outcomes only: a superset step whose pairs were all dropped later is not reported
  if (!w.blocks.some((b) => b.items.length > 1)) w.applied = w.applied.filter((l) => !l.includes(tr('supersér', 'superset')))
  if (over()) w.warning = tr('Ani po skrátení sa tréning nezmestí do zadaného času.', 'Even after the cuts the workout does not fit into the given time.')
  return w
}

/** Long time (90 min, no limit): add a set to main compound exercises (at most 4) if it fits (docs/04 section 6). */
function extendLong(w: Draft, budgetMin: number | null, rules: Rules): void {
  for (const b of w.blocks) for (const it of b.items) {
    if (it.priority !== 1 || !it.rx.reps || it.rx.sets >= 4) continue
    it.rx.sets += 1
    if (budgetMin != null && estimateSec(w, rules) > budgetMin * 60) it.rx.sets -= 1
  }
}

// ---------- corrective block (R09)
/** alternatives: optional other exercises for the same item (same dose), used when the main one is unavailable or already in the workout */
type CorrDef = { exercise: string; alternatives?: string[]; sets?: number; reps?: number; holdSec?: number; restSec?: number; note?: string }
/**
 * Corrective block for the pelvic tilt type. excludeIds = exercises already in the main part of the workout: such an item
 * is replaced by its first usable alternative from the block data, otherwise it is left out (no exercise twice in a workout).
 */
export function buildCorrective(rules: Rules, limitations: Limitation[], exercises: Exercise[], location: Location, prefs: Record<string, ExercisePref>, excludeIds: Iterable<string> = [], opts: { sensitiveWrist?: boolean } = {}): CorrectiveItem[] {
  const blocks = rules.corrective.blocks as Record<string, CorrDef[]>
  const tilt = limitations.find((l) => l.code === 'pelvic_tilt' && l.status === 'active')?.pelvicTiltType ?? 'unknown'
  const list = tilt === 'posterior' ? blocks.posterior : tilt === 'anterior' ? [...blocks.core, ...blocks.anteriorExtra] : blocks.core
  const allowed = new Set(buildPool(exercises, location, limitations, prefs, rules, { includeNonTraining: true, sensitiveWrist: opts.sensitiveWrist }).map((p) => p.ex.id))
  const used = new Set(excludeIds)
  const out: CorrectiveItem[] = []
  for (const c of list) {
    const id = [c.exercise, ...(c.alternatives ?? [])].find((x) => allowed.has(x) && !used.has(x))
    if (!id) continue
    used.add(id)
    out.push({ exerciseId: id, sets: c.sets ?? 1, reps: c.reps, holdSec: c.holdSec, restSec: c.restSec ?? 15, note: c.note })
  }
  return out
}

/**
 * "Len korekčný blok": the corrective block on its own, without the main part (docs/02 section 7: at the end of a workout
 * or on its own on a day without one). The same items and doses as at the end of a workout.
 */
export function correctiveOnly(inp: Pick<GenInput, 'exercises' | 'rules' | 'location' | 'limitations' | 'prefs' | 'sensitiveWrist'>): Workout {
  const corrective = buildCorrective(inp.rules, inp.limitations, inp.exercises, inp.location, inp.prefs, [], { sensitiveWrist: inp.sensitiveWrist })
  const w: Workout = { locationId: inp.location.id, focus: CORRECTIVE_FOCUS, templateId: CORRECTIVE_TEMPLATE, budgetMin: null, blocks: [], warmupGeneral: false, corrective, estimateSec: 0, moved: [], movedPatterns: [], applied: [], dropped: [], ...(inp.sensitiveWrist ? { sensitiveWrist: true } : {}) }
  w.estimateSec = estimateSec(w, inp.rules)
  return w
}

// ---------- templates by focus
function slotsFor(inp: GenInput): { templateId: string; slots: Slot[] } {
  const lastOf = (prefix: string) => inp.history.filter((h) => h.templateId.startsWith(prefix)).sort((a, b) => b.endedAt.localeCompare(a.endedAt))[0]?.templateId
  const alternate = (a: string, b: string, last?: string) => (last === a ? b : a)
  switch (inp.focus) {
    case 'full': { const t = alternate('FB-A', 'FB-B', lastOf('FB-')); return { templateId: t, slots: TEMPLATES[t] } }
    case 'upper': { const t = alternate('UP-A', 'UP-B', lastOf('UP-')); return { templateId: t, slots: TEMPLATES[t] } }
    case 'lower': { const t = alternate('LO-A', 'LO-B', lastOf('LO-')); return { templateId: t, slots: TEMPLATES[t] } }
    case 'legs': { const t = alternate('LO-A', 'LO-B', lastOf('LO-')); return { templateId: t, slots: TEMPLATES[t].filter((s) => s.role !== 'core') } } // legs without core
    case 'push': return { templateId: 'PUSH', slots: TEMPLATES.PUSH }
    case 'pull': return { templateId: 'PULL', slots: TEMPLATES.PULL }
    case 'muscles': {
      const ms = inp.muscles?.length ? inp.muscles : ['chest']
      const slots: Slot[] = []
      ms.forEach((m, i) => {
        slots.push({ key: `m${i}a`, muscles: [m], role: 'main', priority: 1 }, { key: `m${i}b`, muscles: [m], role: 'isolation', priority: 2 })
        if (ms.length === 1) slots.push({ key: `m${i}c`, muscles: [m], role: 'isolation', priority: 3 })
      })
      return { templateId: 'MUSCLES', slots }
    }
  }
}

export function generate(inp: GenInput): Workout {
  const now = inp.now ?? new Date()
  const byId = new Map(inp.exercises.map((e) => [e.id, e]))
  const ex = (id: string) => byId.get(id) as Exercise
  const sensitive = { sensitiveWrist: !!inp.sensitiveWrist }
  const pool = buildPool(inp.exercises, inp.location, inp.limitations, inp.prefs, inp.rules, sensitive)
  const tokens = locationTokens(inp.location)
  const avoid = new Set(inp.avoid ?? [])
  const { templateId, slots: tmplSlots } = slotsFor(inp)
  const slots = [...tmplSlots]
  // carry patterns not doable at home over only into upper-body or full-body gym workouts
  if (inp.location.kind === 'gym' && ['full', 'upper', 'pull'].includes(inp.focus)) for (const pat of inp.carryOver ?? []) if (!slots.some((s) => s.patterns?.includes(pat))) slots.splice(3, 0, S(`carry-${pat}`, [pat], 'main', 1, { carried: true }))

  // a standalone corrective block is not a training workout: it does not count as the last workout before a break
  const afterBreak = isAfterBreak(inp.history, inp.rules, now)
  const lastBySlot = new Map<string, string>()
  for (const h of [...inp.history].sort((a, b) => a.endedAt.localeCompare(b.endedAt))) if (h.templateId === templateId && h.locationId === inp.location.id) for (const it of h.items) lastBySlot.set(it.slotKey, it.exerciseId)

  const chosen = new Set<string>()
  const blocks: PlanBlock[] = []
  const moved: string[] = []
  const movedPatterns: string[] = []
  const seenGroup = new Set<string>()
  const labels = (ps: string[]) => ps.map(patternLabel).join(tr(' alebo ', ' or '))

  for (const slot of slots) {
    let cands = slotCandidates(slot, pool, chosen)
    let fallbackUsed = false
    if (!cands.length && slot.fallback) { cands = slotCandidates({ ...slot, patterns: slot.fallback }, pool, chosen); fallbackUsed = cands.length > 0 }
    // messages are full sentences that say the outcome (shown as they are)
    const later = inp.location.kind === 'gym' ? '' : tr(' Doplní sa pri tréningu v posilňovni.', ' It will be added to a workout at the gym.') // finishing a workout outside the gym carries the pattern over
    if (!cands.length) { if (slot.patterns) { moved.push(tr(`Na ${labels(slot.patterns)} tu nie je vhodný cvik, v tréningu chýba.${later}`, `There is no suitable exercise here for ${labels(slot.patterns)}, so it is missing from the workout.${later}`)); movedPatterns.push(...slot.patterns) } continue }
    const scored = cands.map((c) => ({ c, s: scoreEx(c.ex, slot, inp, lastBySlot.get(slot.key), now, tokens) }))
    // "Znova": exercises of the previous drafts go behind the others, so the slot takes its next-best candidate
    const avoided = (id: string) => (avoid.has(id) ? 1 : 0)
    scored.sort((a, b) => avoided(a.c.ex.id) - avoided(b.c.ex.id) || b.s - a.s || a.c.ex.id.localeCompare(b.c.ex.id))
    const pick = scored[0].c.ex
    if (fallbackUsed && slot.patterns) { moved.push(tr(`${cap(labels(slot.patterns))} sa tu nedá urobiť, v pláne je náhrada: ${patternLabel(pick.pattern)}.${later}`, `${cap(labels(slot.patterns))} cannot be done here, the plan has a substitute: ${patternLabel(pick.pattern)}.${later}`)); movedPatterns.push(...slot.patterns) }
    chosen.add(pick.id)
    const { rx, note, recoveryHours: rec } = prescribeToday(pick, inp.location, inp.states[pick.id], inp.rules, inp.history, now, afterBreak)
    const warmupSets = warmupSetsFor(pick, inp.location, seenGroup)
    const priority = rec < 24 ? 3 : slot.priority
    blocks.push({ items: [{ exerciseId: pick.id, slotKey: slot.key, priority, role: slot.role, rx, alternatives: scored.slice(1, 6).map((x) => x.c.ex.id), note }], warmupSets })
  }

  // the corrective block skips exercises already in the main part (e.g. a glute bridge chosen for the hip thrust slot)
  const correctiveFor = (mainIds: Iterable<string>) => (inp.corrective ? buildCorrective(inp.rules, inp.limitations, inp.exercises, inp.location, inp.prefs, mainIds, sensitive) : [])
  const draft: Draft = { locationId: inp.location.id, focus: inp.focus, templateId, budgetMin: inp.budgetMin, blocks, warmupGeneral: inp.warmupGeneral, corrective: correctiveFor(chosen), estimateSec: 0, moved, movedPatterns: [...new Set(movedPatterns)], applied: [], dropped: [], removed: [], ...(inp.sensitiveWrist ? { sensitiveWrist: true } : {}) }
  const w = fit(draft, inp.budgetMin, ex, inp.rules, inp.location)
  if (inp.corrective) {
    // a main exercise dropped for time goes back to the corrective block if it still fits
    const full = correctiveFor(w.blocks.flatMap((b) => b.items.map((it) => it.exerciseId)))
    if (full.length > w.corrective.length && (inp.budgetMin == null || estimateSec({ ...w, corrective: full }, inp.rules) <= inp.budgetMin * 60)) w.corrective = full
  }
  // the general warm-up is the first time cut; it comes back when the plan still fits with it after the other cuts (U-2)
  if (inp.warmupGeneral && !w.warmupGeneral && inp.budgetMin != null && estimateSec({ ...w, warmupGeneral: true }, inp.rules) <= inp.budgetMin * 60) {
    w.warmupGeneral = true
    w.applied = w.applied.filter((l) => l !== WARMUP_CUT)
  }
  const { removed: _removed, ...out } = w
  void _removed
  out.estimateSec = estimateSec(out, inp.rules)
  return out
}

/** Substitutes for an exercise: same pattern or primary muscle, available at the location and without violating limitations. */
export function alternativesFor(exerciseId: string, inp: Pick<GenInput, 'exercises' | 'location' | 'limitations' | 'prefs' | 'history' | 'rules' | 'sensitiveWrist'>, excludeIds: string[], now = new Date()): PoolEntry[] {
  const cur = inp.exercises.find((e) => e.id === exerciseId)
  if (!cur) return []
  const pool = buildPool(inp.exercises, inp.location, inp.limitations, inp.prefs, inp.rules, { sensitiveWrist: inp.sensitiveWrist })
  return pool
    .filter((p) => p.ex.id !== exerciseId && !excludeIds.includes(p.ex.id) && (p.ex.pattern === cur.pattern || p.ex.primaryMuscles.some((m) => cur.primaryMuscles.includes(m))))
    .map((p) => ({ p, s: (p.ex.pattern === cur.pattern ? 3 : 0) + (p.ex.primaryMuscles.some((m) => cur.primaryMuscles.includes(m)) ? 2 : 0) + (inp.prefs[p.ex.id]?.favorite ? 10 : 0) + (p.ex.mechanic === cur.mechanic ? 1 : 0) - (recoveryHours(p.ex, inp.history, now) < 48 ? 2 : 0) }))
    .sort((a, b) => b.s - a.s || a.p.ex.id.localeCompare(b.p.ex.id))
    .map((x) => x.p)
}

export type VariantKind = 'easier' | 'harder'
export interface SwapOption extends PoolEntry { variant?: VariantKind }

/**
 * What "Vymeniť cvik" offers: the easier and the harder variant of the exercise first, then the other substitutes. A variant is
 * offered when the place and the limitations allow it, also when it is already in the workout (the person asks for it by name);
 * one that they rule out is returned in `unavailable`, so the screen can say why it is missing.
 */
export function swapOptions(exerciseId: string, inp: Parameters<typeof alternativesFor>[1], excludeIds: string[], now = new Date()): { options: SwapOption[]; unavailable: { kind: VariantKind; ex: Exercise }[] } {
  const cur = inp.exercises.find((e) => e.id === exerciseId)
  if (!cur) return { options: [], unavailable: [] }
  const pool = buildPool(inp.exercises, inp.location, inp.limitations, inp.prefs, inp.rules, { sensitiveWrist: inp.sensitiveWrist })
  const variants: SwapOption[] = []
  const unavailable: { kind: VariantKind; ex: Exercise }[] = []
  for (const kind of ['easier', 'harder'] as const) {
    const id = cur.progression[kind]
    if (!id || id === exerciseId || variants.some((v) => v.ex.id === id)) continue
    const entry = pool.find((p) => p.ex.id === id)
    const ex = entry?.ex ?? inp.exercises.find((e) => e.id === id)
    if (entry) variants.push({ ...entry, variant: kind })
    else if (ex) unavailable.push({ kind, ex })
  }
  const rest = alternativesFor(exerciseId, inp, excludeIds, now).filter((a) => !variants.some((v) => v.ex.id === a.ex.id))
  return { options: [...variants, ...rest], unavailable }
}

const DIFFICULTY_ORDER: Record<Exercise['difficulty'], number> = { beginner: 0, intermediate: 1, expert: 2 }

/**
 * Substitutes after "Bolí zápästie" (R08: end the exercise, offer a substitute from B/C/D): never with the palms on the floor,
 * ordered from the least wrist load to the most (wristLoad), the easier exercise first within the same load.
 */
export function wristAlternatives(exerciseId: string, inp: Parameters<typeof alternativesFor>[1], excludeIds: string[], now = new Date()): PoolEntry[] {
  return alternativesFor(exerciseId, inp, excludeIds, now)
    .filter((p) => !p.ex.wrist.palmsOnFloor)
    .map((p, i) => ({ p, i }))
    .sort((a, b) => wristLoad(a.p.ex) - wristLoad(b.p.ex) || DIFFICULTY_ORDER[a.p.ex.difficulty] - DIFFICULTY_ORDER[b.p.ex.difficulty] || a.i - b.i)
    .map((x) => x.p)
}

/**
 * Advice in the "Bolí ma zápästie" sheet, adapted to how the exercise is done: on handles, bars or straps the support is already
 * there, so the way out is a substitute without support on the hands. A specialist when the pain lasts or comes back (R08).
 */
export function wristPainAdvice(ex: Exercise, location: Location): string {
  const req = ex.equipment.required
  const onHandles = req.includes('pushup_handles') || (ex.wrist.palmsOnFloor && ex.wrist.handlesOk && locationTokens(location).has('pushup_handles'))
  const where = req.includes('dip_bars') ? tr('na bradlách', 'on dip bars') : req.includes('suspension') ? tr('v popruhoch', 'in straps') : onHandles ? tr('na podperách', 'on handles') : null
  const first = wristLoad(ex) !== 3
    ? tr('Cvik ukonči a vyber náhradu. Cviky bez opory o ruky sú v zozname navrchu.', 'End the exercise and choose a substitute. Exercises without hand support are at the top of the list.')
    : where ? tr(`Ak bolí aj ${where}, cvik ukonči a vyber náhradu bez opory o ruky. Takéto cviky sú v zozname navrchu.`, `If it hurts even ${where}, end the exercise and choose a substitute without hand support. Such exercises are at the top of the list.`)
      : tr('Cvik ukonči a vyber náhradu bez opory o dlane. Takéto cviky sú v zozname navrchu.', 'End the exercise and choose a substitute without palm support. Such exercises are at the top of the list.')
  return `${first} ${tr('Ak bolesť pretrváva alebo sa vracia, obráť sa na fyzioterapeuta alebo lekára.', 'If the pain lasts or comes back, see a physiotherapist or a doctor.')}`
}
