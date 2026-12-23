// "Right now" workout generation: location, body part, time -> preview (with a walkthrough of the exercises) -> start.
// The preview is kept in localStorage, so swaps and removals survive leaving the screen or Android closing the app.
// Back from the preview keeps the draft (the form offers to continue it); a new draft, a removal and a swap can be undone.
// The preview leads with the exercises: the generator's adjustments are one row that opens, each exercise row opens the walkthrough
// and its "more" button holds swap and remove. What holds for several exercises (a larger reserve, why two exercises form a
// superset) is said once in the head card; the exercises carry a short tag.
// The main action of the form ("Vygenerovať") and of the preview ("Začať tréning") is docked in a bar above the bottom navigation.
// Every switch between the form and the preview starts at the top of the page, with the focus on its title.
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useApp } from '../../app/context'
import { nav } from '../../app/router'
import { tr } from '../../core/i18n'
import { CORRECTIVE_FOCUS, FOCUS_LABEL, alternativesFor, correctiveOnly, estimateSec, focusLabel, generate, inheritTimeCut, patternLabel, prescribe, wristNote, type Focus } from '../../core/generator'
import { roundRestSec, supersetLetters } from '../../core/session'
import { MUSCLE_SK, addDays, cap, count, countEn, doseText, exName, fmtDuration, rxFacts, todayStr, warmupText } from '../../core/text'
import { loadOptions, warmupLoads } from '../../core/weights'
import { preWorkoutHint } from '../../core/nutrition/mealContext'
import type { PlanItem, Workout } from '../../core/types'
import { db, getSetting } from '../../db/db'
import { closeStaleSession, lastActivity, loadExerciseStates, loadHistory, startSession } from '../../db/repo'
import { useToday } from '../../hooks/today'
import { PRE_WORKOUT_TEXT } from '../nutrition/texts'
import { lastMealAt } from '../nutrition/training'
import { useNutrition } from '../nutrition/useNutrition'
import { ExerciseThumb, prefetchImages } from '../ExerciseImage'
import { ExercisePicker } from '../ExercisePicker'
import { CorrectiveHelp, PlanHelp } from '../Help'
import { PlanWalkthrough, type WalkEntry } from '../PlanWalkthrough'
import { errorText } from '../errors'
import { Btn, Card, CardTitle, Chip, ChoiceChips, ListRow, Muted, Notice, Page, RxFacts, Sheet, Snackbar, Toggle } from '../kit'
import { Icon } from '../icons'
import { Disclosure } from '../Section'
import { DEFAULT_TIME_MIN, DRAFT_WALKED_KEY, readDraft, readLast, saveDraft, saveLast, sensitiveToday } from '../generateStore'
import { walkedKey } from '../workout/keys'
import { ActionGroup, HideExercise, SupersetBadge } from '../workout/parts'

const FOCI: Focus[] = ['full', 'upper', 'lower', 'push', 'pull', 'legs', 'muscles']
const TIMES: (number | null)[] = [20, 30, 45, 60, 90, null]
const MUSCLES = ['chest', 'lats', 'middle back', 'shoulders', 'biceps', 'triceps', 'forearms', 'quadriceps', 'hamstrings', 'glutes', 'calves', 'abdominals', 'traps', 'lower back']
/** What each body part contains (from the templates in core/generator.ts), shown under the chips; "Dolná časť" and "Nohy" differ only by the core exercises. */
const FOCUS_HINT: Record<Focus, string> = tr({
  full: 'Celé telo: nohy, hrudník, chrbát a ramená, k tomu ruky a brucho.',
  upper: 'Horná časť: hrudník, chrbát, ramená a ruky.',
  lower: 'Dolná časť: nohy a zadok, k tomu brucho. Nohy sú to isté bez brucha.',
  push: 'Tlak: hrudník, ramená a triceps.',
  pull: 'Ťah: chrbát, zadné ramená, biceps a predlaktie.',
  legs: 'Nohy: nohy a zadok, bez cvikov na brucho. Dolná časť pridá brucho.',
  muscles: 'Vyber svaly, ktoré chceš dnes trénovať.',
}, {
  full: 'Full body: legs, chest, back and shoulders, plus arms and abs.',
  upper: 'Upper body: chest, back, shoulders and arms.',
  lower: 'Lower body: legs and glutes, plus abs. Legs is the same without abs.',
  push: 'Push: chest, shoulders and triceps.',
  pull: 'Pull: back, rear shoulders, biceps and forearms.',
  legs: 'Legs: legs and glutes, no ab exercises. Lower body adds abs.',
  muscles: 'Choose the muscles you want to train today.',
})
const CARRY_FOCI: Focus[] = ['full', 'upper', 'pull'] // the generator adds carried-over patterns only to these gym workouts
const planIdsOf = (w: Workout): string[] => w.blocks.flatMap((b) => b.items.map((i) => i.exerciseId))

/** Position of a walkthrough entry in the plan: a main block item, or a corrective item (no swap or remove there). */
type EntryRef = { bi: number; ii: number } | null

/** "A", "A a B", "A, B a C"; in English "A, B and C" */
const listText = (items: string[]): string => (items.length > 1 ? `${items.slice(0, -1).join(', ')} ${tr('a', 'and')} ${items[items.length - 1]}` : items[0] ?? '')

/**
 * The note of a plan item as its sentences. The generator writes it (prescribeToday in core/generator.ts): a muscle trained less
 * than 48 h ago, the first workout after a break, or both, each one sentence that ends with a period.
 */
const noteSentences = (note: string | undefined): string[] => (note ? note.split('. ').map((p, i, all) => (i < all.length - 1 ? `${p}.` : p)) : [])
/** The short tag an exercise carries for a note. Both notes of the generator ask for a larger reserve; any other note gets the general word. */
const noteTag = (sentence: string): string => (/rezerv|reserve/i.test(sentence) ? tr('väčšia rezerva', 'more reserve') : tr('poznámka', 'note'))
/** The tag as a small amber mark: the same in the head card, which says the sentence once, and on the exercises it holds for. */
const NoteTag = ({ text }: { text: string }) => <span className="whitespace-nowrap rounded-full bg-warn-soft px-2 py-0.5 text-sm font-medium text-warn-ink ring-1 ring-inset ring-warn-line">{text}</span>

/**
 * The dock: a bar of the whole width fixed above the bottom navigation, with a hairline above it like the navigation (the same as
 * on the nutrition day). It holds the main action of the form and of the preview, so the action is in thumb reach however long
 * the page is. It is a surface of its own and grows upwards: a message above the button never moves the button.
 */
function Dock({ children }: { children: ReactNode }) {
  return (
    <div className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-20 border-t border-line bg-surface">
      <div className="mx-auto max-w-xl space-y-2 px-4 py-2">{children}</div>
    </div>
  )
}
/**
 * Room for the dock at the end of the page, so the last row is never behind it: the page keeps 7rem for the navigation and the dock
 * with its button is 4.5rem (in rem, so it grows with the text size). `extraRem`: what else the dock holds above the button.
 */
const DockRoom = ({ extraRem = 0 }: { extraRem?: number }) => <div aria-hidden="true" style={{ height: `calc(${1.5 + extraRem}rem + env(safe-area-inset-bottom))` }} />
const SNACKBAR_REM = 4 // the "Vrátiť" bar in the dock and the gap under it
const REASON_REM = 2 // one line that says why the button is disabled

export function Generate() {
  const { locations, rules, exercises, byId, limitations, prefs, activeSession, settings } = useApp()
  const last = readLast()
  const [locId, setLocId] = useState(locations.some((l) => l.id === last.locId) ? last.locId! : locations.find((l) => l.kind === 'home')?.id ?? locations[0]?.id ?? '')
  const [focus, setFocus] = useState<Focus>(last.focus ?? 'full')
  const [muscles, setMuscles] = useState<string[]>(last.muscles ?? [])
  const [time, setTime] = useState<number | null>(last.time === undefined ? DEFAULT_TIME_MIN : last.time)
  const [warmup, setWarmup] = useState(last.warmup ?? true)
  const [corrective, setCorrective] = useState(last.corrective ?? false)
  const [sensitive, setSensitive] = useState(() => sensitiveToday(last))
  const [avoid, setAvoid] = useState<string[]>([]) // "Iný návrh": exercises of the drafts shown since the last change of the form
  const [w, setWState] = useState<Workout | null>(() => readDraft(byId, locations.map((l) => l.id)))
  const [showForm, setShowForm] = useState(false) // the form over a kept draft (after Back from the preview)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')
  const [swap, setSwap] = useState<{ bi: number; ii: number } | null>(null)
  const [walkAt, setWalkAt] = useState<number | null>(null)
  const [toast, setToast] = useState<{ text: string; prev: Workout } | null>(null)
  const [closeArmed, setCloseArmed] = useState(false)
  const [menu, setMenu] = useState<{ bi: number; ii: number } | null>(null) // the "more" sheet of a preview row
  const [images, setImages] = useState<{ key: string; loaded: number; total: number } | null>(null)
  // the hint before a workout (stage N3): the meals of yesterday and today give the last logged meal of the last 24 hours
  const nutrition = useNutrition()
  const today = useToday()
  const recentMeals = useLiveQuery(() => db.meals.where('date').between(addDays(today, -1), today, true, true).toArray(), [today], [])
  // the last set of the unfinished workout: what closing it does depends on it (undefined while it loads)
  const activeLastSet = useLiveQuery(async () => (activeSession ? await lastActivity(activeSession.id) : null), [activeSession?.id], undefined)
  const setW = (next: Workout | null) => { setWState(next); saveDraft(next) }
  /** A change of the draft that can be undone from the snackbar (the undo is "Vrátiť" everywhere). */
  const change = (next: Workout, text: string) => { const prev = w; setW(next); if (prev) setToast({ text, prev }) }
  const location = locations.find((l) => l.id === (w?.locationId ?? locId))
  const formLoc = locations.find((l) => l.id === locId)
  const tilt = limitations.find((l) => l.code === 'pelvic_tilt' && l.status === 'active')
  const preview = !!w && !showForm
  // the form and the preview are two pages of one screen: a switch starts at the top (the scroll offset of one must not carry over
  // to the other, which left the head of the preview above the screen) and moves the focus to the title, so a keyboard and a
  // screen reader start there too. Not on arrival: the router has already put the screen at its top.
  const shownPreview = useRef(preview)
  useEffect(() => {
    if (shownPreview.current === preview) return
    shownPreview.current = preview
    window.scrollTo(0, 0)
    const title = document.querySelector<HTMLElement>('h1')
    if (title) { title.tabIndex = -1; title.focus({ preventScroll: true }) }
  }, [preview])

  // images of the previewed exercises are downloaded in advance (offline in the gym)
  const planIds = w ? [...w.blocks.flatMap((b) => b.items.map((i) => i.exerciseId)), ...w.corrective.map((c) => c.exerciseId)] : []
  const planKey = planIds.join(',')
  useEffect(() => {
    if (!settings.showImages || !planIds.length) return
    let cancelled = false
    void prefetchImages(planIds.map((id) => byId.get(id))).then((r) => { if (!cancelled) setImages({ key: planKey, ...r }) })
    return () => { cancelled = true }
  }, [planKey, settings.showImages]) // eslint-disable-line react-hooks/exhaustive-deps
  const imagesReady = !!images && images.key === planKey && images.total > 0 && images.loaded === images.total
  useEffect(() => { if (walkAt != null) localStorage.setItem(DRAFT_WALKED_KEY, '1') }, [walkAt])

  const remember = () => saveLast({ locId, focus, time, muscles, warmup, corrective, sensitiveWristOn: sensitive ? todayStr() : undefined })

  /**
   * New draft from the form. again ("Iný návrh" in the preview): the exercises of the drafts shown so far go behind the other
   * candidates of their slot, so the plan changes where the location and the limitations allow another valid choice.
   */
  async function make(again = false) {
    const loc = locations.find((l) => l.id === locId)
    if (!loc) return
    setBusy(true); setError(''); setInfo('')
    try {
      remember()
      const [history, states, carry] = await Promise.all([loadHistory(), loadExerciseStates(), getSetting('carryOver')])
      const run = (avoidIds: string[]) => generate({ exercises, rules, location: loc, focus, muscles, budgetMin: time, warmupGeneral: warmup, corrective, limitations, prefs, states, history, carryOver: carry, sensitiveWrist: sensitive, avoid: avoidIds })
      let nextAvoid: string[] = []
      let next = run(nextAvoid)
      if (again && w) {
        const current = planIdsOf(w)
        nextAvoid = [...new Set([...avoid, ...current])]
        next = run(nextAvoid)
        // every slot ran out of new candidates: avoid only the current draft, so the plan still changes where it can
        if (planIdsOf(next).join() === current.join()) { nextAvoid = current; next = run(nextAvoid) }
        if (planIdsOf(next).join() === current.join()) { setInfo(tr('Iný návrh sa z cvikov, ktoré tu môžeš robiť, zložiť nedá.', 'Another proposal cannot be built from the exercises you can do here.')); return }
      }
      setAvoid(nextAvoid)
      change(next, tr('Nový návrh', 'New proposal'))
      localStorage.removeItem(DRAFT_WALKED_KEY)
      setShowForm(false)
    } catch (e) { setError(errorText(e)) } finally { setBusy(false) }
  }

  /** "Len korekčný blok": the corrective block on its own, as a draft in the preview. */
  function makeCorrective() {
    const loc = locations.find((l) => l.id === locId)
    if (!loc) return
    setError(''); setInfo('')
    remember()
    change(correctiveOnly({ exercises, rules, location: loc, limitations, prefs, sensitiveWrist: sensitive }), tr('Nový návrh', 'New proposal'))
    setAvoid([])
    localStorage.removeItem(DRAFT_WALKED_KEY)
    setShowForm(false)
  }

  async function start() {
    if (!w || busy) return
    setBusy(true); setError('')
    try {
      const sid = await startSession(w, byId, 'manual')
      if (walkAt != null || localStorage.getItem(DRAFT_WALKED_KEY)) localStorage.setItem(walkedKey(sid), '1') // the workout does not offer the walkthrough card again
      localStorage.removeItem(DRAFT_WALKED_KEY)
      saveDraft(null)
      nav(`/workout/${sid}`, walkAt != null) // from the walkthrough: replace its history entry, so Back from the workout does not land in the overlay
    } catch (e) { setError(errorText(e)) } finally { setBusy(false) }
  }

  /** Unfinished workout: finish it at the time of its last set (discard it if it has no sets), then a new one can be started. */
  async function closeActive() {
    if (!activeSession) return
    setError('')
    try { await closeStaleSession(activeSession.id, { byId, rules, locations }) } catch (e) { setError(errorText(e)) }
    setCloseArmed(false)
  }

  const retime = (next: Workout): Workout => ({ ...next, estimateSec: estimateSec(next, rules) })
  const remove = (bi: number, ii: number) => {
    if (!w) return
    const ex = byId.get(w.blocks[bi]?.items[ii]?.exerciseId ?? '')
    const name = ex ? exName(ex) : undefined
    const blocks = w.blocks.map((b, i) => (i === bi ? { ...b, items: b.items.filter((_, j) => j !== ii) } : b)).filter((b) => b.items.length)
    change(retime({ ...w, blocks }), name ? tr(`Odobraté: ${name}`, `Removed: ${name}`) : tr('Cvik odobratý', 'Exercise removed'))
  }
  async function doSwap(exId: string) {
    if (!w || !swap || !location) return
    const states = await loadExerciseStates()
    const ex = byId.get(exId)!
    const blocks = w.blocks.map((b, bi) => bi !== swap.bi ? b : {
      ...b,
      items: b.items.map((it, ii): PlanItem => {
        if (ii !== swap.ii) return it
        const rx = prescribe(ex, location, states[exId], rules)
        return { ...it, exerciseId: exId, rx: w.budgetMin != null ? inheritTimeCut(rx, it.rx) : rx, note: undefined } // a swap must not make a time-limited workout longer
      }),
    })
    change(retime({ ...w, blocks }), tr(`Vymenené za ${ex.nameSk}`, `Swapped for ${exName(ex)}`))
    setSwap(null)
  }

  const current = swap && w ? w.blocks[swap.bi]?.items[swap.ii] : null
  const currentEx = current ? byId.get(current.exerciseId) ?? null : null
  const alts = current && location ? alternativesFor(current.exerciseId, { exercises, location, limitations, prefs, history: [], rules, sensitiveWrist: w?.sensitiveWrist }, planIds).slice(0, 25) : []

  if (activeSession) {
    // what closing does, as it is: a workout without a set is discarded for good; one that ends today (the time of its last set)
    // can be continued until the end of the day (reopenSession, offered in its history detail and its summary)
    const closeText = activeLastSet === undefined ? tr('Tréning sa uloží s časom poslednej série (bez zapísanej série sa zahodí).', 'The workout is saved with the time of its last set (without a logged set it is discarded).')
      : activeLastSet === null ? tr('Tréning nemá zapísanú sériu, preto sa zahodí. Vrátiť sa to nedá.', 'The workout has no logged set, so it will be discarded. This cannot be undone.')
      : todayStr(new Date(activeLastSet)) === today ? tr('Tréning sa uloží s časom poslednej série. Do konca dňa sa v ňom dá pokračovať z jeho detailu v Histórii.', 'The workout is saved with the time of its last set. Until the end of the day you can continue it from its detail in History.')
      : tr('Tréning sa uloží s časom poslednej série. Vrátiť sa to nedá.', 'The workout is saved with the time of its last set. This cannot be undone.')
    return (
      <Page title={tr('Tréning na teraz', 'Workout for now')}>
        {error && <Notice tone="danger">{error}</Notice>}
        <Card className="ring-2 ring-coal">
          <CardTitle>{tr('Máš rozpracovaný tréning', 'You have a workout in progress')}</CardTitle>
          <Muted>{tr('Nový tréning sa dá začať až po ukončení rozpracovaného.', 'You can start a new workout only after finishing the one in progress.')}</Muted>
          <div className="mt-3 space-y-2">
            <Btn size="lg" className="w-full" onClick={() => nav(`/workout/${activeSession.id}`)}>{tr('Pokračovať v ňom', 'Continue it')}</Btn>
            {closeArmed ? (
              <div className="space-y-2 rounded-xl bg-well p-3">
                <p className="text-sm">{closeText}</p>
                <div className="flex gap-2"><Btn variant="secondary" className="flex-1" onClick={() => setCloseArmed(false)}>{tr('Nechať', 'Keep')}</Btn><Btn className="flex-1" onClick={() => void closeActive()}>{tr('Ukončiť', 'Finish')}</Btn></div>
              </div>
            ) : (
              <Btn size="lg" variant="secondary" className="w-full" onClick={() => setCloseArmed(true)}>{tr('Ukončiť ho (k času poslednej série)', 'Finish it (at the time of the last set)')}</Btn>
            )}
          </div>
        </Card>
      </Page>
    )
  }

  // walkthrough entries in plan order, then the corrective block
  const letters = w ? supersetLetters(w.blocks) : []
  const refs: EntryRef[] = []
  const entries: WalkEntry[] = []
  if (w) {
    w.blocks.forEach((b, bi) => b.items.forEach((it, ii) => {
      const ex = byId.get(it.exerciseId)
      if (!ex) return
      refs.push({ bi, ii })
      const letter = letters[bi]
      entries.push({ key: `${bi}-${ii}-${it.exerciseId}`, ex, facts: rxFacts(it.rx, { unilateral: ex.unilateral, rest: letter ? { sec: roundRestSec(b.items.map((x) => x.rx)), round: true } : { sec: it.rx.restSec } }), rir: it.rx.rir, group: letter ? tr(`${letter}${ii + 1} · superséria ${letter}`, `${letter}${ii + 1} · superset ${letter}`) : undefined, note: it.note })
    }))
    for (const c of w.corrective) {
      const ex = byId.get(c.exerciseId)
      if (!ex) continue
      refs.push(null)
      entries.push({ key: `corr-${c.exerciseId}`, ex, facts: rxFacts({ sets: c.sets, reps: c.reps ? [c.reps, c.reps] : undefined, hold: c.holdSec ? [c.holdSec, c.holdSec] : undefined, rir: null, loadKg: null, implementsCount: null }), group: tr('Korekčný blok', 'Corrective block'), note: c.note })
    }
  }
  const nExercises = w ? w.blocks.reduce((n, b) => n + b.items.length, 0) : 0
  const nSets = w ? w.blocks.reduce((n, b) => n + b.items.reduce((m, i) => m + i.rx.sets, 0), 0) : 0
  const entryIndex = (bi: number, ii: number) => refs.findIndex((r) => r?.bi === bi && r?.ii === ii)
  const draftLoc = w ? locations.find((l) => l.id === w.locationId) : null
  const snackbar = toast && <Snackbar inline text={toast.text} action={tr('Vrátiť', 'Undo')} onAction={() => { setW(toast.prev); setToast(null) }} onDone={() => setToast(null)} />
  const hasRir = !!w?.blocks.some((b) => b.items.some((i) => i.rx.rir))
  // the generator's adjustments as one collapsed summary (outcomes; the warning stays visible on its own)
  const adjust: string[] = []
  if (w?.applied.length) adjust.push(`${w.budgetMin ? tr(`Kvôli ${w.budgetMin} min`, `Because of the ${w.budgetMin} min limit`) : tr('Kvôli času', 'Because of time')}: ${w.applied.join(', ')}.`)
  if (w?.dropped.length) adjust.push(tr(`Nezmestilo sa do času: ${w.dropped.join(', ')}.`, `Did not fit in the time: ${w.dropped.join(', ')}.`))
  for (const m of w?.moved ?? []) adjust.push(cap(m))
  const byTime = !!(w?.applied.length || w?.dropped.length), byEquipment = !!w?.moved.length
  const adjustTitle = byTime && byEquipment ? tr('Úpravy kvôli času a vybaveniu', 'Changes for time and equipment') : byTime ? tr('Úpravy kvôli času', 'Changes for time') : tr('Úpravy kvôli vybaveniu', 'Changes for equipment')
  // the generator's notes: each sentence once in the head card with the number of exercises it holds for; an exercise carries a tag
  // only when the sentence does not hold for the whole plan
  const noted = new Map<string, number>()
  for (const b of w?.blocks ?? []) for (const it of b.items) for (const sentence of noteSentences(it.note)) noted.set(sentence, (noted.get(sentence) ?? 0) + 1)
  const forAll = (sentence: string) => noted.get(sentence) === nExercises
  const tagsOf = (it: PlanItem): string[] => [...new Set(noteSentences(it.note).filter((x) => !forAll(x)).map(noteTag))]
  // why two exercises form a superset: each reason once, with the supersets it holds for
  const pairReasons = new Map<string, string[]>()
  w?.blocks.forEach((b, bi) => { const letter = letters[bi]; if (letter && b.why) pairReasons.set(cap(b.why), [...(pairReasons.get(cap(b.why)) ?? []), letter]) })
  const menuItem = menu && w ? w.blocks[menu.bi]?.items[menu.ii] : null
  const menuEx = byId.get(menuItem?.exerciseId ?? '')
  const onlyCorrective = w?.focus === CORRECTIVE_FOCUS
  // why "Vygenerovať" is disabled, said next to it
  const missing = !formLoc ? tr('Najprv pridaj miesto vo Viac > Miesta a vybavenie.', 'First add a place in More > Places and equipment.') : focus === 'muscles' && !muscles.length ? tr('Najprv vyber aspoň jeden sval.', 'First choose at least one muscle.') : ''
  // only with the module on and a target whose numbers may be shown; never for a standalone corrective block
  const now = new Date()
  const preHint = !!w && !onlyCorrective && settings.nutritionEnabled && !!nutrition.visibleTarget && preWorkoutHint({
    estimateMin: Math.round(w.estimateSec / 60), lastMealAt: lastMealAt(recentMeals, now, rules.nutrition.trainingMeals.preHintLastMealHours[1]), now,
    mode: settings.nutritionMode, r: rules.nutrition.trainingMeals,
  })
  // one sentence under the title: why this workout, else what matters before it; the rest is behind the "?"
  const lead = w?.reason ?? (onlyCorrective ? tr('Mobilita a posilnenie trupu bez hlavnej časti tréningu.', 'Mobility and core strength work without the main part of the workout.') : preHint ? PRE_WORKOUT_TEXT : null)
  /** Warm-up line of the first exercise of a block: computed weights when the work weight is known (R04), else the share. */
  const warmupLine = (it: PlanItem, n: number): string => {
    const ex = byId.get(it.exerciseId)
    const weights = ex && location && it.rx.loadKg != null ? loadOptions(ex, location).weights : null
    const sets = weights && it.rx.loadKg != null ? warmupLoads(it.rx.loadKg, weights, n, rules.warmupSpecific) : []
    if (sets.length) return tr(`Rozcvička: ${warmupText(sets)}${it.rx.implementsCount === 2 ? ' (váha na činku)' : ''}.`, `Warm-up: ${warmupText(sets)}${it.rx.implementsCount === 2 ? ' (weight per dumbbell)' : ''}.`)
    return tr(`Najprv ${count(n, 'rozcvičková séria', 'rozcvičkové série', 'rozcvičkových sérií')} so 40 až 50 % pracovnej váhy.`, `First ${countEn(n, 'warm-up set', 'warm-up sets')} at 40 to 50% of the working weight.`)
  }

  return (
    <Page title={preview ? (onlyCorrective ? tr('Korekčný blok', 'Corrective block') : tr('Návrh tréningu', 'Workout proposal')) : tr('Tréning na teraz', 'Workout for now')} onBack={preview ? () => setShowForm(true) : undefined}
      right={preview && !onlyCorrective && !w?.repeatOf ? <Btn size="sm" variant="secondary" disabled={busy} onClick={() => void make(true)}>{busy ? tr('Skladá sa…', 'Building…') : tr('Iný návrh', 'Another proposal')}</Btn> : undefined}>
      {error && <Notice tone="danger">{error}</Notice>}
      {info && <Notice>{info}</Notice>}
      {!preview && (
        <>
          {w && draftLoc && (
            <Card className="ring-2 ring-coal">
              <CardTitle>{tr('Rozpracovaný návrh', 'Proposal in progress')}</CardTitle>
              <Muted>{draftLoc.name} · {focusLabel(w.focus)} · ~{Math.round(w.estimateSec / 60)} min. {tr('Tvoje výmeny a odobraté cviky ostali.', 'Your swaps and removed exercises are kept.')}</Muted>
              <Btn size="lg" className="mt-3 w-full" onClick={() => setShowForm(false)}>{tr('Pokračovať v náhľade', 'Back to the preview')}</Btn>
            </Card>
          )}
          <Card className="space-y-4">
            <ChoiceChips label={tr('Miesto', 'Place')} options={locations.map((l) => [l.id, l.name] as const)} value={locId} onChange={setLocId} />
            {formLoc?.kind === 'gym' && settings.carryOver.length > 0 && (
              <Notice>{CARRY_FOCI.includes(focus)
                ? tr(`Aplikácia doplní: ${settings.carryOver.map(patternLabel).join(', ')} (minule sa to nedalo urobiť).`, `The app will add: ${settings.carryOver.map(patternLabel).join(', ')} (it could not be done last time).`)
                : tr(`Čaká na doplnenie: ${settings.carryOver.map(patternLabel).join(', ')}. Pridá sa pri partii Celé telo, Horná časť alebo Ťah.`, `Still to be added: ${settings.carryOver.map(patternLabel).join(', ')}. It is added when the focus is Full body, Upper body or Pull.`)}</Notice>
            )}
            <ChoiceChips label={tr('Partia', 'Focus')} options={FOCI.map((f) => [f, FOCUS_LABEL[f]] as const)} value={focus} onChange={setFocus} hint={FOCUS_HINT[focus]} />
            {focus === 'muscles' && <div className="flex flex-wrap gap-2" role="group" aria-label={tr('Svaly', 'Muscles')}>{MUSCLES.map((m) => <Chip key={m} active={muscles.includes(m)} onClick={() => setMuscles((s) => (s.includes(m) ? s.filter((x) => x !== m) : [...s, m]))}>{MUSCLE_SK[m]}</Chip>)}</div>}
            <ChoiceChips label={tr('Čas', 'Time')} options={TIMES.map((t) => [t ?? 0, t ? `${t} min` : tr('Bez limitu', 'No limit')] as const)} value={time ?? 0} onChange={(t) => setTime(t || null)} />
            <Toggle label={tr('Všeobecná rozcvička (5 min)', 'General warm-up (5 min)')} hint={tr('Pri krátkom čase sa vynechá ako prvá.', 'When time is short it is left out first.')} checked={warmup} onChange={setWarmup} />
            <Toggle label={tr('Korekčný blok (panva a trup)', 'Corrective block (pelvis and core)')} hint={tilt ? tr('Približne 7 až 10 minút na konci tréningu.', 'About 7 to 10 minutes at the end of the workout.') : tr('Obmedzenie panvy je vypnuté v nastaveniach.', 'The pelvis limitation is turned off in Settings.')} checked={corrective} onChange={setCorrective} />
            <Toggle label={tr('Dnes citlivé zápästie', 'Sensitive wrist today')} hint={tr('Len pre dnešný tréning: bez kľukov, bez opory o ruky a bez cvikov, ktoré zaťažujú zápästie.', "For today's workout only: no push-ups, no support on your hands and no exercises that load the wrist.")} checked={sensitive} onChange={setSensitive} />
          </Card>
          <Btn variant="ghost" className="w-full" disabled={busy || !formLoc} onClick={makeCorrective}>{tr('Len korekčný blok (bez tréningu)', 'Corrective block only (no workout)')}</Btn>
          <DockRoom extraRem={(snackbar ? SNACKBAR_REM : 0) + (missing ? REASON_REM : 0)} />
          <Dock>
            {snackbar}
            {/* a disabled button says what is missing, right above it */}
            {missing && <p id="generate-missing" className="text-sm font-medium text-ink">{missing}</p>}
            <Btn size="lg" className="w-full" variant={w ? 'secondary' : 'primary'} disabled={busy || !!missing} aria-describedby={missing ? 'generate-missing' : undefined} onClick={() => void make()}>{busy ? tr('Skladá sa…', 'Building…') : w ? tr('Vygenerovať nový', 'Generate a new one') : tr('Vygenerovať', 'Generate')}</Btn>
          </Dock>
        </>
      )}
      {preview && w && location && (
        <>
          <Card>
            <div className="-mr-2 -mt-2 flex items-center justify-between gap-2">
              <CardTitle className="min-w-0 text-lg">{location.name}, {focusLabel(w.focus)}</CardTitle>
              <span className="flex shrink-0 items-center"><span className="text-lg font-bold tabular-nums">~{Math.round(w.estimateSec / 60)} min</span><PlanHelp budgetMin={w.budgetMin} workSec={rules.time.workSecDefault} mealHint={preHint ? PRE_WORKOUT_TEXT : undefined} imagesReady={imagesReady} rir={hasRir} /></span>
            </div>
            {lead && <p className="text-sm text-ink">{lead}</p>}
            <div className="mt-2 flex flex-wrap gap-1 text-sm">
              {onlyCorrective
                ? <span className="rounded-full bg-well px-2 py-0.5 text-ink">{tr(count(w.corrective.length, 'cvik', 'cviky', 'cvikov'), countEn(w.corrective.length, 'exercise', 'exercises'))}</span>
                : <>
                  <span className="rounded-full bg-well px-2 py-0.5">{tr(count(nExercises, 'cvik', 'cviky', 'cvikov'), countEn(nExercises, 'exercise', 'exercises'))}</span>
                  <span className="rounded-full bg-well px-2 py-0.5">{tr(count(nSets, 'séria', 'série', 'sérií'), countEn(nSets, 'set', 'sets'))}</span>
                  {w.corrective.length > 0 && <span className="rounded-full bg-well px-2 py-0.5 text-ink">{tr('korekčný blok', 'corrective block')}</span>}
                </>}
              {w.sensitiveWrist && <span className="rounded-full bg-warn-soft px-2 py-0.5 text-warn-ink">{tr('citlivé zápästie', 'sensitive wrist')}</span>}
            </div>
            {noted.size > 0 && (
              <div className="mt-3">
                <Notice tone="warn">
                  <div className="space-y-2">
                    {[...noted].map(([sentence, n]) => (
                      <p key={sentence}>
                        {sentence}
                        {nExercises > 1 && (forAll(sentence) ? tr(' Platí pre všetky cviky.', ' Applies to all exercises.') : <> {tr(`Platí pre ${count(n, 'cvik', 'cviky', 'cvikov')} s označením`, `Applies to ${countEn(n, 'exercise', 'exercises')} marked`)} <NoteTag text={noteTag(sentence)} />.</>)}
                      </p>
                    ))}
                  </div>
                </Notice>
              </div>
            )}
            {pairReasons.size > 0 && (
              <div className="mt-3 space-y-1 text-sm text-muted">
                {[...pairReasons].map(([why, of]) => <p key={why}><span className="font-semibold text-ink">{of.length > 1 ? tr(`Supersérie ${listText(of)}`, `Supersets ${listText(of)}`) : tr(`Superséria ${of[0]}`, `Superset ${of[0]}`)}:</span> {why}</p>)}
              </div>
            )}
            {entries.length > 0 && <Btn size="lg" variant="secondary" className="mt-3 w-full" onClick={() => setWalkAt(0)}>{tr('Prejsť cviky jeden po druhom', 'Go through the exercises one by one')} ({entries.length})</Btn>}
          </Card>
          {w.warning && <Notice tone="warn">{w.warning}</Notice>}
          {adjust.length > 0 && (
            <Disclosure label={`${adjustTitle} (${adjust.length})`}>
              <ul className="list-disc space-y-1 pl-5 text-sm">{adjust.map((a) => <li key={a}>{a}</li>)}</ul>
            </Disclosure>
          )}
          {w.warmupGeneral && <Card><CardTitle>{tr('Rozcvička', 'Warm-up')}</CardTitle><Muted>{tr('5 minút ľahkej aktivity.', '5 minutes of light activity.')}</Muted></Card>}
          {w.blocks.map((b, bi) => (
            <Card key={bi}>
              {/* why these two go together is said once in the head card */}
              {letters[bi] && <div className="mb-2 text-sm font-semibold text-ink">{tr('Superséria', 'Superset')} {letters[bi]} · {tr('prestávka po kole', 'rest after each round')} {roundRestSec(b.items.map((i) => i.rx))} s</div>}
              {b.items.map((it, ii) => {
                const ex = byId.get(it.exerciseId)
                if (!ex) return null
                const wn = wristNote(ex, limitations)
                const tags = tagsOf(it)
                return (
                  <div key={`${ii}-${it.exerciseId}`} className={ii > 0 ? 'mt-3 border-t border-line pt-3' : ''}>
                    <div className="flex items-start gap-1">
                      {/* the whole row opens the walkthrough (where swap and remove are too); the "more" button next to it has them directly */}
                      <button type="button" className="-m-1 min-w-0 flex-1 rounded-xl p-1 text-left active:bg-well" onClick={() => setWalkAt(entryIndex(bi, ii))}>
                        <span className="flex items-center gap-3">
                          <ExerciseThumb ex={ex} />
                          <span className="min-w-0 flex-1 break-words font-semibold leading-tight">{letters[bi] && <><SupersetBadge text={`${letters[bi]}${ii + 1}`} />{' '}</>}{exName(ex)}</span>
                        </span>
                        {/* under the photo, over the full width of the row; the rest of a superset is in its heading */}
                        <RxFacts className="mt-2" facts={rxFacts(it.rx, { unilateral: ex.unilateral, rest: letters[bi] ? undefined : { sec: it.rx.restSec } })} />
                        {ii === 0 && b.warmupSets > 0 && <span className="mt-1 block text-sm text-muted">{warmupLine(it, b.warmupSets)}</span>}
                        {wn && <span className="mt-1 block text-sm text-warn-ink">{tr('Zápästie:', 'Wrist:')} {wn}</span>}
                        {/* the sentence of the tag is in the head card, once */}
                        {tags.length > 0 && <span className="mt-2 flex flex-wrap gap-1">{tags.map((t) => <NoteTag key={t} text={t} />)}</span>}
                      </button>
                      <button type="button" aria-label={tr(`Možnosti: ${ex.nameSk}`, `Options: ${exName(ex)}`)} className="grid h-12 w-12 shrink-0 place-items-center rounded-xl text-muted active:bg-well-press" onClick={() => setMenu({ bi, ii })}><Icon name="more" /></button>
                    </div>
                  </div>
                )
              })}
            </Card>
          ))}
          {w.corrective.length > 0 && (
            <Card>
              <div className="-mr-2 -mt-2 flex items-center justify-between gap-2">
                <CardTitle className="text-ink">{tr('Korekčný blok', 'Corrective block')}</CardTitle>
                <span className="flex shrink-0 items-center text-sm tabular-nums">~{fmtDuration(estimateSec({ blocks: [], warmupGeneral: false, corrective: w.corrective }, rules))} min<CorrectiveHelp /></span>
              </div>
              <ul className="mt-2 space-y-1 text-sm">
                {w.corrective.map((c) => {
                  const ex = byId.get(c.exerciseId)
                  const k = refs.findIndex((r, i) => r === null && entries[i]?.key === `corr-${c.exerciseId}`)
                  return (
                    <li key={c.exerciseId}>
                      <button type="button" className="-mx-1 flex w-full items-center gap-3 rounded-xl p-1 text-left active:bg-well" onClick={() => setWalkAt(k)} disabled={!ex}>
                        {ex && <ExerciseThumb ex={ex} size="sm" />}
                        <span className="min-w-0"><span className="block font-medium">{ex && exName(ex)}</span><span className="block">{doseText(c)}{c.note ? ` (${c.note})` : ''}</span></span>
                      </button>
                    </li>
                  )
                })}
              </ul>
              <Muted className="mt-2">{tr('Pri bolesti sa obráť na fyzioterapeuta.', 'If something hurts, see a physiotherapist.')}</Muted>
            </Card>
          )}
          <DockRoom extraRem={snackbar && walkAt == null ? SNACKBAR_REM : 0} />
          <Dock>
            {walkAt == null && snackbar}
            <Btn size="lg" className="w-full" disabled={busy} onClick={start}>{tr('Začať tréning', 'Start workout')}</Btn>
          </Dock>
        </>
      )}
      {walkAt != null && entries.length > 0 && (
        <PlanWalkthrough entries={entries} start={walkAt} onClose={() => setWalkAt(null)} banner={snackbar || undefined}
          actions={(_, i) => {
            const r = refs[i]
            return r ? (
              <>
                <Btn variant="secondary" className="flex-1" onClick={() => setSwap(r)}>{tr('Vymeniť', 'Swap')}</Btn>
                <Btn variant="secondary" onClick={() => remove(r.bi, r.ii)}>{tr('Odobrať', 'Remove')}</Btn>
              </>
            ) : null
          }}
          finalAction={<Btn size="lg" className="flex-1" disabled={busy} onClick={start}>{tr('Začať tréning', 'Start workout')}</Btn>} />
      )}
      <Sheet open={!!menu && !!menuItem} onClose={() => setMenu(null)} title={menuEx ? exName(menuEx) : tr('Cvik', 'Exercise')}>
        {menu && (
          // the same rows as the "more" sheet of an exercise in the workout
          <div className="space-y-5">
            <ActionGroup title={tr('Technika', 'Technique')}>
              <ListRow label={tr('Ako sa robí', 'How to do it')} value={tr('Obrázok a technika', 'Picture and technique')} onClick={() => { setMenu(null); setWalkAt(entryIndex(menu.bi, menu.ii)) }} />
            </ActionGroup>
            <ActionGroup title={tr('V tomto návrhu', 'In this proposal')}>
              <ListRow label={tr('Vymeniť cvik', 'Swap exercise')} onClick={() => { setMenu(null); setSwap(menu) }} />
              <ListRow label={tr('Odobrať z tréningu', 'Remove from workout')} onClick={() => { setMenu(null); remove(menu.bi, menu.ii) }} />
            </ActionGroup>
          </div>
        )}
      </Sheet>
      <Sheet open={!!swap} onClose={() => setSwap(null)} title={tr('Vymeniť cvik', 'Swap exercise')}>
        {current && <Muted className="mb-2">{tr(`Náhrady za ${currentEx?.nameSk ?? ''}, ktoré tu môžeš urobiť a neodporujú tvojim obmedzeniam.`, `Alternatives to ${currentEx ? exName(currentEx) : ''} that you can do here and that fit your limitations.`)}</Muted>}
        {currentEx && <div className="mb-2"><HideExercise ex={currentEx} reason="swap" label={tr('Tento cvik mi neponúkaj', "Don't offer this exercise")} /></div>}
        <ExercisePicker list={alts} baseNote={currentEx ? wristNote(currentEx, limitations) : null} onPick={(e) => void doSwap(e.id)} />
      </Sheet>
    </Page>
  )
}
