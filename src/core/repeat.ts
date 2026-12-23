// "Zopakovať tréning" (F-2): the same exercises in the same order and supersets as a finished workout, with today's
// prescriptions (the stored suggestions, as the generator does). Pure, tested; the result opens in the preview as a draft.
import { buildCorrective, buildPool, canPair, correctiveOnly, CORRECTIVE_FOCUS, estimateSec, inheritTimeCut, isAfterBreak, prescribeToday, warmupSetsFor, type HistorySession } from './generator'
import { tr } from './i18n'
import { exName, fmtDate } from './text'
import type { Exercise, ExercisePref, ExerciseState, Limitation, Location, PlanBlock, PlanItem, Rules, SessionExercise, SetLog, Workout, WorkoutSession } from './types'

export interface RepeatInput {
  session: Pick<WorkoutSession, 'id' | 'startedAt' | 'locationId' | 'focus' | 'templateId' | 'timeBudgetMin' | 'warmupGeneral' | 'corrective'>
  items: SessionExercise[]
  sets: Pick<SetLog, 'sessionExerciseId' | 'kind'>[]
  exercises: Exercise[]
  rules: Rules
  location: Location
  limitations: Limitation[]
  prefs: Record<string, ExercisePref>
  states: Record<string, ExerciseState>
  history: HistorySession[]
  sensitiveWrist?: boolean
  now?: Date
}

/**
 * Which rows are repeated: the exercises actually done (with a work set), in their order; a swapped row is replaced by the
 * row it was swapped for, skipped exercises are left out, the same exercise only once. Without any done row, the plan as it was.
 * The corrective block is built anew (as the generator does) when the workout had one.
 */
export function repeatPlan(inp: RepeatInput): Workout {
  const { session, location, rules } = inp
  const now = inp.now ?? new Date()
  const sensitive = { sensitiveWrist: !!inp.sensitiveWrist }
  if (session.focus === CORRECTIVE_FOCUS) return { ...correctiveOnly({ ...inp, ...sensitive }), reason: reasonFor(session), repeatOf: session.id }

  const byId = new Map(inp.exercises.map((e) => [e.id, e]))
  const worked = new Set(inp.sets.filter((s) => s.kind === 'work').map((s) => s.sessionExerciseId))
  const main = inp.items.filter((i) => !i.isCorrective && i.status !== 'swapped').sort((a, b) => a.order - b.order)
  const done = main.filter((i) => worked.has(i.id))
  const rows = done.length ? done : main
  const available = new Set(buildPool(inp.exercises, location, inp.limitations, inp.prefs, rules, { includeNonTraining: true, ...sensitive }).map((p) => p.ex.id))
  const afterBreak = isAfterBreak(inp.history, rules, now)

  const blocks: PlanBlock[] = []
  const moved: string[] = []
  const seen = new Set<string>()
  const seenGroup = new Set<string>()
  let prevGroup: string | undefined
  for (const it of rows) {
    const ex = byId.get(it.exerciseId)
    if (!ex || seen.has(ex.id)) continue
    seen.add(ex.id)
    if (!available.has(ex.id)) { moved.push(tr(`${exName(ex)} teraz nie je k dispozícii (vybavenie, obmedzenie alebo skrytý cvik), v tréningu chýba.`, `${exName(ex)} is not available now (equipment, limitation or hidden exercise), so it is missing from the workout.`)); prevGroup = undefined; continue }
    const today = prescribeToday(ex, location, inp.states[ex.id], rules, inp.history, now, afterBreak)
    const old = it.prescription
    // a time-cut exercise keeps the cut (the same time budget), otherwise today's sets and rest
    const cut = session.timeBudgetMin != null && old.sets < (old.baseSets ?? old.sets)
    const item: PlanItem = { exerciseId: ex.id, slotKey: it.slotKey, priority: today.recoveryHours < 24 ? 3 : it.priority, role: it.role as PlanItem['role'], rx: cut ? inheritTimeCut(today.rx, old) : today.rx, alternatives: [], note: today.note }
    const warmupSets = warmupSetsFor(ex, location, seenGroup)
    const last = blocks[blocks.length - 1]
    if (it.supersetGroup && it.supersetGroup === prevGroup && last) last.items.push(item)
    else blocks.push({ items: [item], warmupSets })
    prevGroup = it.supersetGroup
  }
  const ex = (id: string) => byId.get(id) as Exercise
  for (const b of blocks) if (b.items.length > 1) b.why = canPair(b.items[0], b.items[1], ex, rules) || undefined

  const mainIds = blocks.flatMap((b) => b.items.map((i) => i.exerciseId))
  const corrective = session.corrective.included ? buildCorrective(rules, inp.limitations, inp.exercises, location, inp.prefs, mainIds, sensitive) : []
  const w: Workout = {
    locationId: location.id, focus: session.focus, templateId: session.templateId, budgetMin: session.timeBudgetMin, blocks, warmupGeneral: session.warmupGeneral,
    corrective, estimateSec: 0, moved, movedPatterns: [], applied: [], dropped: [], reason: reasonFor(session), repeatOf: session.id, ...(inp.sensitiveWrist ? { sensitiveWrist: true } : {}),
  }
  w.estimateSec = estimateSec(w, rules)
  return w
}

/** e.g. "Rovnaký tréning ako št 10. 12. Váhy a opakovania podľa návrhu na nabudúce." (the date already ends with a period) */
const reasonFor = (s: Pick<WorkoutSession, 'startedAt'>) => { const d = fmtDate(s.startedAt); return tr(`Rovnaký tréning ako ${d}${d.endsWith('.') ? '' : '.'} Váhy a opakovania podľa návrhu na nabudúce.`, `The same workout as ${d}. Weights and reps follow the suggestion for next time.`) }
