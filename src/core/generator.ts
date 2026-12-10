// "Right now" workout generator. Deterministic and rule-based (docs/04-algoritmus-generatora-a-progresie.md).
// Pure functions without database access: everything they need comes in the input.
import type { CorrectiveItem, Exercise, ExercisePref, ExerciseState, Limitation, Location, PlanBlock, PlanItem, Rules, Rx, Workout } from './types'
import { loadOptions, locationTokens, nearestAvailable, satisfiedSet } from './weights'
import { PATTERN_SK } from './text'

export type Focus = 'full' | 'upper' | 'lower' | 'push' | 'pull' | 'legs' | 'muscles'
export const FOCUS_LABEL: Record<Focus, string> = { full: 'Celé telo', upper: 'Horná časť', lower: 'Dolná časť', push: 'Tlak (push)', pull: 'Ťah (pull)', legs: 'Nohy', muscles: 'Vybrané svaly' }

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

export interface PoolEntry { ex: Exercise; note?: string }

/** Exercises usable at the location: equipment, bans, wrist limitation (categories A to D, R08). */
export function buildPool(exercises: Exercise[], location: Location, limitations: Limitation[], prefs: Record<string, ExercisePref>, rules: Pick<Rules, 'wrist'>, opts: { includeNonTraining?: boolean } = {}): PoolEntry[] {
  const tokens = locationTokens(location)
  const wl = wristLimitation(limitations)
  const out: PoolEntry[] = []
  for (const ex of exercises) {
    if (prefs[ex.id]?.banned) continue
    const set = satisfiedSet(ex, tokens)
    if (!set) continue
    if (!opts.includeNonTraining && NOT_TRAINING.has(ex.pattern)) continue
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

function scoreEx(ex: Exercise, slot: Slot, inp: GenInput, lastForSlot: string | undefined, now: Date): number {
  let s = 0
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
function canPair(a: PlanItem, b: PlanItem, ex: (id: string) => Exercise, rules: Rules): string | false {
  const ea = ex(a.exerciseId), eb = ex(b.exerciseId)
  if (ea.primaryMuscles.some((m) => eb.primaryMuscles.includes(m))) return false
  const heavyFree = (e: Exercise) => e.repProfile === 'compound_main' && (e.equipment.required.includes('barbell') || e.equipment.required.includes('trap_bar'))
  if (heavyFree(ea) && heavyFree(eb)) return false
  if (rules.supersets.antagonistPairs.some(([x, y]) => (ea.pattern === x && eb.pattern === y) || (ea.pattern === y && eb.pattern === x))) return 'antagonisti'
  const upper = (e: Exercise) => !LOWER.has(e.pattern) && !CORE.has(e.pattern)
  if (rules.supersets.allowUpperLower && upper(ea) !== upper(eb) && a.priority > 1 && b.priority > 1) return 'horná časť + dolná časť / brucho'
  return false
}

interface Draft extends Workout { removed: { block: PlanBlock; index: number }[] }

function supersetPass(w: Draft, onlyNonMain: boolean, ex: (id: string) => Exercise, rules: Rules): void {
  const singles = w.blocks.filter((b) => b.items.length === 1)
  const used = new Set<PlanBlock>()
  const out: PlanBlock[] = []
  for (const b of w.blocks) {
    if (used.has(b)) continue
    if (b.items.length > 1 || (onlyNonMain && b.items[0].priority === 1)) { out.push(b); continue }
    const partner = singles.find((o) => o !== b && !used.has(o) && !(onlyNonMain && o.items[0].priority === 1) && canPair(b.items[0], o.items[0], ex, rules))
    if (partner) { used.add(b); used.add(partner); out.push({ items: [b.items[0], partner.items[0]], warmupSets: b.warmupSets, why: canPair(b.items[0], partner.items[0], ex, rules) as string }) }
    else out.push(b)
  }
  w.blocks = out
}

const minPriority = (b: PlanBlock) => Math.min(...b.items.map((it) => it.priority))

function fit(w: Draft, budgetMin: number | null, ex: (id: string) => Exercise, rules: Rules): Draft {
  const names = (b: PlanBlock) => b.items.map((it) => ex(it.exerciseId).nameSk)
  if (budgetMin == null || budgetMin >= 90) extendLong(w, budgetMin, rules)
  if (budgetMin == null) return w
  const limit = budgetMin * 60
  const over = () => estimateSec(w, rules) > limit
  const dropAtLeast = (prio: number) => () => {
    for (let i = w.blocks.length - 1; i >= 0 && over(); i--) {
      if (minPriority(w.blocks[i]) >= prio) { w.removed.push({ block: w.blocks[i], index: i }); w.blocks.splice(i, 1) }
    }
  }
  const steps: [string, () => void][] = [
    ['bez všeobecnej rozcvičky', () => { w.warmupGeneral = false }],
    ['supersérie doplnkových cvikov', () => supersetPass(w, true, ex, rules)],
    ['2 série pri prioritách 2 a 3', () => { w.blocks.forEach((b) => b.items.forEach((it) => { if (it.priority > 1) it.rx.sets = Math.min(it.rx.sets, 2) })) }],
    ['vynechané cviky priority 3', dropAtLeast(3)],
    ['2 série aj pri hlavných cvikoch', () => { w.blocks.forEach((b) => b.items.forEach((it) => { it.rx.sets = Math.min(it.rx.sets, 2) })) }],
    ['vynechané cviky priority 2', dropAtLeast(2)],
    ['prestávky najviac 90 s', () => { w.blocks.forEach((b) => b.items.forEach((it) => { it.rx.restSec = Math.min(it.rx.restSec, 90) })) }],
    ['supersérie aj hlavných cvikov', () => supersetPass(w, false, ex, rules)],
  ]
  for (const [label, run] of steps) {
    if (!over()) break
    const before = estimateSec(w, rules)
    run()
    if (estimateSec(w, rules) < before) w.applied.push(label) // only a step that changed something is recorded
  }
  // put removed blocks back in their original place with 2 sets if they still fit
  for (const r of [...w.removed].reverse()) {
    r.block.items.forEach((it) => { it.rx.sets = Math.min(it.rx.sets, 2) })
    const at = Math.min(r.index, w.blocks.length)
    w.blocks.splice(at, 0, r.block)
    if (over()) { w.blocks.splice(at, 1); w.dropped.push(...names(r.block)) }
  }
  if (over()) w.warning = 'Ani po skrátení sa tréning nezmestí do zadaného času.'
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
export function buildCorrective(rules: Rules, limitations: Limitation[], exercises: Exercise[], location: Location, prefs: Record<string, ExercisePref>, excludeIds: Iterable<string> = []): CorrectiveItem[] {
  const blocks = rules.corrective.blocks as Record<string, CorrDef[]>
  const tilt = limitations.find((l) => l.code === 'pelvic_tilt' && l.status === 'active')?.pelvicTiltType ?? 'unknown'
  const list = tilt === 'posterior' ? blocks.posterior : tilt === 'anterior' ? [...blocks.core, ...blocks.anteriorExtra] : blocks.core
  const allowed = new Set(buildPool(exercises, location, limitations, prefs, rules, { includeNonTraining: true }).map((p) => p.ex.id))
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
  const pool = buildPool(inp.exercises, inp.location, inp.limitations, inp.prefs, inp.rules)
  const { templateId, slots: tmplSlots } = slotsFor(inp)
  const slots = [...tmplSlots]
  // carry patterns not doable at home over only into upper-body or full-body gym workouts
  if (inp.location.kind === 'gym' && ['full', 'upper', 'pull'].includes(inp.focus)) for (const pat of inp.carryOver ?? []) if (!slots.some((s) => s.patterns?.includes(pat))) slots.splice(3, 0, S(`carry-${pat}`, [pat], 'main', 1, { carried: true }))

  const lastSession = [...inp.history].sort((a, b) => b.endedAt.localeCompare(a.endedAt))[0]
  const afterBreak = lastSession ? hoursSince(lastSession.endedAt, now) / 24 >= inp.rules.recovery.returnAfterDaysOff : false
  const lastBySlot = new Map<string, string>()
  for (const h of [...inp.history].sort((a, b) => a.endedAt.localeCompare(b.endedAt))) if (h.templateId === templateId && h.locationId === inp.location.id) for (const it of h.items) lastBySlot.set(it.slotKey, it.exerciseId)

  const chosen = new Set<string>()
  const blocks: PlanBlock[] = []
  const moved: string[] = []
  const movedPatterns: string[] = []
  const seenGroup = new Set<string>()
  const labels = (ps: string[]) => ps.map(patternLabel).join(' / ')

  for (const slot of slots) {
    let cands = slotCandidates(slot, pool, chosen)
    let fallbackUsed = false
    if (!cands.length && slot.fallback) { cands = slotCandidates({ ...slot, patterns: slot.fallback }, pool, chosen); fallbackUsed = cands.length > 0 }
    if (!cands.length) { if (slot.patterns) { moved.push(`${labels(slot.patterns)}: na tomto mieste nie je dostupný vhodný cvik`); movedPatterns.push(...slot.patterns) } continue }
    if (fallbackUsed && slot.patterns) { moved.push(`${labels(slot.patterns)}: tu sa nedá urobiť, zaradená náhrada (${labels(slot.fallback!)}). Presunie sa do tréningu v posilňovni.`); movedPatterns.push(...slot.patterns) }
    const scored = cands.map((c) => ({ c, s: scoreEx(c.ex, slot, inp, lastBySlot.get(slot.key), now) }))
    scored.sort((a, b) => b.s - a.s || a.c.ex.id.localeCompare(b.c.ex.id))
    const pick = scored[0].c.ex
    chosen.add(pick.id)
    const rec = recoveryHours(pick, inp.history, now)
    const rirBonus = (afterBreak ? inp.rules.recovery.returnRirBonus : 0) + (rec < 48 ? 1 : 0)
    const rx = prescribe(pick, inp.location, inp.states[pick.id], inp.rules, rirBonus)
    // the wrist note is not added here: screens compute it from the exercise (wristNote) so it is not lost
    const notes = [rec < 48 ? 'Sval bol trénovaný pred menej ako 48 h: bez zlyhania.' : '', afterBreak ? 'Prvý tréning po pauze: nechaj väčšiu rezervu.' : ''].filter(Boolean).join(' ')
    const group = pick.primaryMuscles[0]
    const warmupSets = pick.repProfile === 'compound_main' && pick.loadType === 'external' && !seenGroup.has(group) ? (inp.location.kind === 'home' ? 1 : 2) : 0
    seenGroup.add(group)
    const priority = rec < 24 ? 3 : slot.priority
    blocks.push({ items: [{ exerciseId: pick.id, slotKey: slot.key, priority, role: slot.role, rx, alternatives: scored.slice(1, 6).map((x) => x.c.ex.id), note: notes || undefined }], warmupSets })
  }

  // the corrective block skips exercises already in the main part (e.g. a glute bridge chosen for the hip thrust slot)
  const correctiveFor = (mainIds: Iterable<string>) => (inp.corrective ? buildCorrective(inp.rules, inp.limitations, inp.exercises, inp.location, inp.prefs, mainIds) : [])
  const draft: Draft = { locationId: inp.location.id, focus: inp.focus, templateId, budgetMin: inp.budgetMin, blocks, warmupGeneral: inp.warmupGeneral, corrective: correctiveFor(chosen), estimateSec: 0, moved, movedPatterns: [...new Set(movedPatterns)], applied: [], dropped: [], removed: [] }
  const w = fit(draft, inp.budgetMin, ex, inp.rules)
  if (inp.corrective) {
    // a main exercise dropped for time goes back to the corrective block if it still fits
    const full = correctiveFor(w.blocks.flatMap((b) => b.items.map((it) => it.exerciseId)))
    if (full.length > w.corrective.length && (inp.budgetMin == null || estimateSec({ ...w, corrective: full }, inp.rules) <= inp.budgetMin * 60)) w.corrective = full
  }
  const { removed: _removed, ...out } = w
  void _removed
  out.estimateSec = estimateSec(out, inp.rules)
  return out
}

/** Substitutes for an exercise: same pattern or primary muscle, available at the location and without violating limitations. */
export function alternativesFor(exerciseId: string, inp: Pick<GenInput, 'exercises' | 'location' | 'limitations' | 'prefs' | 'history' | 'rules'>, excludeIds: string[], now = new Date()): PoolEntry[] {
  const cur = inp.exercises.find((e) => e.id === exerciseId)
  if (!cur) return []
  const pool = buildPool(inp.exercises, inp.location, inp.limitations, inp.prefs, inp.rules)
  return pool
    .filter((p) => p.ex.id !== exerciseId && !excludeIds.includes(p.ex.id) && (p.ex.pattern === cur.pattern || p.ex.primaryMuscles.some((m) => cur.primaryMuscles.includes(m))))
    .map((p) => ({ p, s: (p.ex.pattern === cur.pattern ? 3 : 0) + (p.ex.primaryMuscles.some((m) => cur.primaryMuscles.includes(m)) ? 2 : 0) + (inp.prefs[p.ex.id]?.favorite ? 10 : 0) + (p.ex.mechanic === cur.mechanic ? 1 : 0) - (recoveryHours(p.ex, inp.history, now) < 48 ? 2 : 0) }))
    .sort((a, b) => b.s - a.s || a.p.ex.id.localeCompare(b.p.ex.id))
    .map((x) => x.p)
}
