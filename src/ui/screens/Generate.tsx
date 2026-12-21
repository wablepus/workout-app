// "Right now" workout generation: location, body part, time -> preview (with a walkthrough of the exercises) -> start.
// The preview is kept in localStorage, so swaps and removals survive leaving the screen or Android closing the app.
// Back from the preview keeps the draft (the form offers to continue it); a new draft, a removal and a swap can be undone.
// The preview leads with the exercises: the generator's adjustments are one collapsed summary, each row opens the walkthrough
// and its ⋯ holds swap and remove.
import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useApp } from '../../app/context'
import { nav } from '../../app/router'
import { CORRECTIVE_FOCUS, FOCUS_LABEL, alternativesFor, correctiveOnly, estimateSec, focusLabel, generate, inheritTimeCut, patternLabel, prescribe, wristNote, type Focus } from '../../core/generator'
import { roundRestSec, supersetLetters } from '../../core/session'
import { MUSCLE_SK, addDays, cap, count, doseText, fmtDuration, rxText, todayStr, warmupText } from '../../core/text'
import { loadOptions, warmupLoads } from '../../core/weights'
import { preWorkoutHint } from '../../core/nutrition/mealContext'
import type { PlanItem, Workout } from '../../core/types'
import { db, getSetting } from '../../db/db'
import { closeStaleSession, loadExerciseStates, loadHistory, startSession } from '../../db/repo'
import { useToday } from '../../hooks/today'
import { PRE_WORKOUT_TEXT } from '../nutrition/texts'
import { lastMealAt } from '../nutrition/training'
import { useNutrition } from '../nutrition/useNutrition'
import { ExerciseThumb, prefetchImages } from '../ExerciseImage'
import { ExercisePicker } from '../ExercisePicker'
import { RirHelp } from '../Help'
import { PlanWalkthrough, type WalkEntry } from '../PlanWalkthrough'
import { Btn, Card, CardTitle, Chip, ChoiceChips, Muted, NoWrapParts, Notice, Page, Sheet, Snackbar, Toggle } from '../kit'
import { DEFAULT_TIME_MIN, DRAFT_WALKED_KEY, readDraft, readLast, saveDraft, saveLast, sensitiveToday } from '../generateStore'
import { walkedKey } from '../workout/keys'
import { HideExercise, SupersetBadge } from '../workout/parts'

const FOCI: Focus[] = ['full', 'upper', 'lower', 'push', 'pull', 'legs', 'muscles']
const TIMES: (number | null)[] = [20, 30, 45, 60, 90, null]
const MUSCLES = ['chest', 'lats', 'middle back', 'shoulders', 'biceps', 'triceps', 'forearms', 'quadriceps', 'hamstrings', 'glutes', 'calves', 'abdominals', 'traps', 'lower back']
/** What each body part contains (from the templates in core/generator.ts), shown under the chips; "Dolná časť" and "Nohy" differ only by the core exercises. */
const FOCUS_HINT: Record<Focus, string> = {
  full: 'Celé telo: nohy, hrudník, chrbát a ramená, k tomu ruky a brucho.',
  upper: 'Horná časť: hrudník, chrbát, ramená a ruky.',
  lower: 'Dolná časť: nohy a zadok, k tomu brucho. Nohy sú to isté bez brucha.',
  push: 'Tlak: hrudník, ramená a triceps.',
  pull: 'Ťah: chrbát, zadné ramená, biceps a predlaktie.',
  legs: 'Nohy: nohy a zadok, bez cvikov na brucho. Dolná časť pridá brucho.',
  muscles: 'Vyber svaly, ktoré chceš dnes trénovať.',
}
const CARRY_FOCI: Focus[] = ['full', 'upper', 'pull'] // the generator adds carried-over patterns only to these gym workouts
const planIdsOf = (w: Workout): string[] => w.blocks.flatMap((b) => b.items.map((i) => i.exerciseId))

/** Position of a walkthrough entry in the plan: a main block item, or a corrective item (no swap or remove there). */
type EntryRef = { bi: number; ii: number } | null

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
  const [avoid, setAvoid] = useState<string[]>([]) // "Znova": exercises of the drafts shown since the last change of the form
  const [w, setWState] = useState<Workout | null>(() => readDraft(byId, locations.map((l) => l.id)))
  const [showForm, setShowForm] = useState(false) // the form over a kept draft (after Back from the preview)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')
  const [swap, setSwap] = useState<{ bi: number; ii: number } | null>(null)
  const [walkAt, setWalkAt] = useState<number | null>(null)
  const [toast, setToast] = useState<{ text: string; action: string; prev: Workout } | null>(null)
  const [closeArmed, setCloseArmed] = useState(false)
  const [menu, setMenu] = useState<{ bi: number; ii: number } | null>(null) // ⋯ of a preview row
  const [images, setImages] = useState<{ key: string; loaded: number; total: number } | null>(null)
  // the hint before a workout (stage N3): the meals of yesterday and today give the last logged meal of the last 24 hours
  const nutrition = useNutrition()
  const today = useToday()
  const recentMeals = useLiveQuery(() => db.meals.where('date').between(addDays(today, -1), today, true, true).toArray(), [today], [])
  const setW = (next: Workout | null) => { setWState(next); saveDraft(next) }
  /** A change of the draft that can be undone from the snackbar. */
  const change = (next: Workout, text: string, action = 'Vrátiť') => { const prev = w; setW(next); if (prev) setToast({ text, action, prev }) }
  const location = locations.find((l) => l.id === (w?.locationId ?? locId))
  const formLoc = locations.find((l) => l.id === locId)
  const tilt = limitations.find((l) => l.code === 'pelvic_tilt' && l.status === 'active')
  const preview = !!w && !showForm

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
   * New draft from the form. again ("Znova" in the preview): the exercises of the drafts shown so far go behind the other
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
        if (planIdsOf(next).join() === current.join()) { setInfo('Iný návrh sa z cvikov, ktoré tu môžeš robiť, zložiť nedá.'); return }
      }
      setAvoid(nextAvoid)
      change(next, 'Nový návrh', 'Vrátiť predošlý')
      localStorage.removeItem(DRAFT_WALKED_KEY)
      setShowForm(false)
    } catch (e) { setError(String((e as Error).message ?? e)) } finally { setBusy(false) }
  }

  /** "Len korekčný blok": the corrective block on its own, as a draft in the preview. */
  function makeCorrective() {
    const loc = locations.find((l) => l.id === locId)
    if (!loc) return
    setError(''); setInfo('')
    remember()
    change(correctiveOnly({ exercises, rules, location: loc, limitations, prefs, sensitiveWrist: sensitive }), 'Nový návrh', 'Vrátiť predošlý')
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
    } catch (e) { setError(String((e as Error).message ?? e)) } finally { setBusy(false) }
  }

  /** Unfinished workout: finish it at the time of its last set (discard it if it has no sets), then a new one can be started. */
  async function closeActive() {
    if (!activeSession) return
    setError('')
    try { await closeStaleSession(activeSession.id, { byId, rules, locations }) } catch (e) { setError(String((e as Error).message ?? e)) }
    setCloseArmed(false)
  }

  const retime = (next: Workout): Workout => ({ ...next, estimateSec: estimateSec(next, rules) })
  const remove = (bi: number, ii: number) => {
    if (!w) return
    const name = byId.get(w.blocks[bi]?.items[ii]?.exerciseId ?? '')?.nameSk
    const blocks = w.blocks.map((b, i) => (i === bi ? { ...b, items: b.items.filter((_, j) => j !== ii) } : b)).filter((b) => b.items.length)
    change(retime({ ...w, blocks }), name ? `Odobraté: ${name}` : 'Cvik odobratý')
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
    change(retime({ ...w, blocks }), `Vymenené za ${ex.nameSk}`)
    setSwap(null)
  }

  const current = swap && w ? w.blocks[swap.bi]?.items[swap.ii] : null
  const currentEx = current ? byId.get(current.exerciseId) ?? null : null
  const alts = current && location ? alternativesFor(current.exerciseId, { exercises, location, limitations, prefs, history: [], rules, sensitiveWrist: w?.sensitiveWrist }, planIds).slice(0, 25) : []

  if (activeSession) {
    return (
      <Page title="Tréning na teraz">
        {error && <Notice tone="danger">{error}</Notice>}
        <Card className="ring-2 ring-sky-600">
          <CardTitle>Máš rozpracovaný tréning</CardTitle>
          <Muted>Nový tréning sa dá začať až po ukončení rozpracovaného.</Muted>
          <div className="mt-3 space-y-2">
            <Btn size="lg" className="w-full" onClick={() => nav(`/workout/${activeSession.id}`)}>Pokračovať v ňom</Btn>
            {closeArmed ? (
              <div className="space-y-2 rounded-xl bg-slate-100 p-3 dark:bg-slate-800">
                <p className="text-sm">Tréning sa uloží s časom poslednej série (bez zapísanej série sa zahodí). Vrátiť sa to nedá.</p>
                <div className="flex gap-2"><Btn variant="secondary" className="flex-1" onClick={() => setCloseArmed(false)}>Nechať</Btn><Btn className="flex-1" onClick={() => void closeActive()}>Ukončiť</Btn></div>
              </div>
            ) : (
              <Btn size="lg" variant="secondary" className="w-full" onClick={() => setCloseArmed(true)}>Ukončiť ho (k času poslednej série)</Btn>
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
      entries.push({ key: `${bi}-${ii}-${it.exerciseId}`, ex, rx: `${rxText(it.rx, { unilateral: ex.unilateral })} · ${letter ? `pauza po kole ${roundRestSec(b.items.map((x) => x.rx))} s` : `pauza ${it.rx.restSec} s`}`, rir: it.rx.rir, group: letter ? `${letter}${ii + 1} · superséria ${letter}` : undefined, note: it.note })
    }))
    for (const c of w.corrective) {
      const ex = byId.get(c.exerciseId)
      if (!ex) continue
      refs.push(null)
      entries.push({ key: `corr-${c.exerciseId}`, ex, rx: doseText(c), group: 'Korekčný blok', note: c.note })
    }
  }
  const nExercises = w ? w.blocks.reduce((n, b) => n + b.items.length, 0) : 0
  const nSets = w ? w.blocks.reduce((n, b) => n + b.items.reduce((m, i) => m + i.rx.sets, 0), 0) : 0
  const entryIndex = (bi: number, ii: number) => refs.findIndex((r) => r?.bi === bi && r?.ii === ii)
  const draftLoc = w ? locations.find((l) => l.id === w.locationId) : null
  const snackbar = toast && <Snackbar inline text={toast.text} action={toast.action} onAction={() => { setW(toast.prev); setToast(null) }} onDone={() => setToast(null)} />
  const hasRir = !!w?.blocks.some((b) => b.items.some((i) => i.rx.rir))
  // the generator's adjustments as one collapsed summary (outcomes; the warning stays visible on its own)
  const adjust: string[] = []
  if (w?.applied.length) adjust.push(`${w.budgetMin ? `Kvôli ${w.budgetMin} min` : 'Kvôli času'}: ${w.applied.join(', ')}.`)
  if (w?.dropped.length) adjust.push(`Nezmestilo sa do času: ${w.dropped.join(', ')}.`)
  for (const m of w?.moved ?? []) adjust.push(cap(m))
  const byTime = !!(w?.applied.length || w?.dropped.length), byEquipment = !!w?.moved.length
  const adjustTitle = byTime && byEquipment ? 'Úpravy kvôli času a vybaveniu' : byTime ? 'Úpravy kvôli času' : 'Úpravy kvôli vybaveniu'
  const menuItem = menu && w ? w.blocks[menu.bi]?.items[menu.ii] : null
  const onlyCorrective = w?.focus === CORRECTIVE_FOCUS
  // only with the module on and a target whose numbers may be shown; never for a standalone corrective block
  const now = new Date()
  const preHint = !!w && !onlyCorrective && settings.nutritionEnabled && !!nutrition.visibleTarget && preWorkoutHint({
    estimateMin: Math.round(w.estimateSec / 60), lastMealAt: lastMealAt(recentMeals, now, rules.nutrition.trainingMeals.preHintLastMealHours[1]), now,
    mode: settings.nutritionMode, r: rules.nutrition.trainingMeals,
  })
  /** Warm-up line of the first exercise of a block: computed weights when the work weight is known (R04), else the share. */
  const warmupLine = (it: PlanItem, n: number): string => {
    const ex = byId.get(it.exerciseId)
    const weights = ex && location && it.rx.loadKg != null ? loadOptions(ex, location).weights : null
    const sets = weights && it.rx.loadKg != null ? warmupLoads(it.rx.loadKg, weights, n, rules.warmupSpecific) : []
    if (sets.length) return `Rozcvička: ${warmupText(sets)}${it.rx.implementsCount === 2 ? ' (váha na činku)' : ''}.`
    return `Najprv ${count(n, 'rozcvičková séria', 'rozcvičkové série', 'rozcvičkových sérií')} so 40 až 50 % pracovnej váhy.`
  }

  return (
    <Page title={preview ? (onlyCorrective ? 'Korekčný blok' : 'Návrh tréningu') : 'Tréning na teraz'} onBack={preview ? () => setShowForm(true) : undefined}
      right={preview && !onlyCorrective && !w?.repeatOf ? <Btn size="sm" variant="secondary" disabled={busy} onClick={() => void make(true)}>{busy ? 'Skladám…' : 'Znova'}</Btn> : undefined}>
      {error && <Notice tone="danger">{error}</Notice>}
      {info && <Notice>{info}</Notice>}
      {!preview && (
        <>
          {w && draftLoc && (
            <Card className="ring-2 ring-sky-600">
              <CardTitle>Rozpracovaný návrh</CardTitle>
              <Muted>{draftLoc.name} · {focusLabel(w.focus)} · ~{Math.round(w.estimateSec / 60)} min. Tvoje výmeny a odobraté cviky ostali.</Muted>
              <Btn size="lg" className="mt-3 w-full" onClick={() => setShowForm(false)}>Pokračovať v náhľade</Btn>
            </Card>
          )}
          <Card className="space-y-4">
            <ChoiceChips label="Miesto" options={locations.map((l) => [l.id, l.name] as const)} value={locId} onChange={setLocId} />
            {formLoc?.kind === 'gym' && settings.carryOver.length > 0 && (
              <Notice>{CARRY_FOCI.includes(focus)
                ? `Doplníme: ${settings.carryOver.map(patternLabel).join(', ')} (minule sa to nedalo urobiť).`
                : `Čaká na doplnenie: ${settings.carryOver.map(patternLabel).join(', ')}. Pridá sa pri partii Celé telo, Horná časť alebo Ťah.`}</Notice>
            )}
            <ChoiceChips label="Partia" options={FOCI.map((f) => [f, FOCUS_LABEL[f]] as const)} value={focus} onChange={setFocus} hint={FOCUS_HINT[focus]} />
            {focus === 'muscles' && <div className="flex flex-wrap gap-2" role="group" aria-label="Svaly">{MUSCLES.map((m) => <Chip key={m} active={muscles.includes(m)} onClick={() => setMuscles((s) => (s.includes(m) ? s.filter((x) => x !== m) : [...s, m]))}>{MUSCLE_SK[m]}</Chip>)}</div>}
            <ChoiceChips label="Čas" options={TIMES.map((t) => [t ?? 0, t ? `${t} min` : 'Bez limitu'] as const)} value={time ?? 0} onChange={(t) => setTime(t || null)} />
            <Toggle label="Všeobecná rozcvička (5 min)" hint="Pri krátkom čase sa vynechá ako prvá." checked={warmup} onChange={setWarmup} />
            <Toggle label="Korekčný blok (panva a trup)" hint={tilt ? 'Približne 7 až 10 minút na konci tréningu.' : 'Obmedzenie panvy je vypnuté v nastaveniach.'} checked={corrective} onChange={setCorrective} />
            <Toggle label="Dnes citlivé zápästie" hint="Len pre dnešný tréning: bez kľukov, bez opory o ruky a bez cvikov, ktoré zaťažujú zápästie." checked={sensitive} onChange={setSensitive} />
          </Card>
          <Btn size="xl" className="w-full" variant={w ? 'secondary' : 'primary'} disabled={busy || !location || (focus === 'muscles' && !muscles.length)} onClick={() => void make()}>{busy ? 'Skladám…' : w ? 'Vygenerovať nový' : 'Vygenerovať'}</Btn>
          <Btn variant="ghost" className="w-full" disabled={busy || !location} onClick={makeCorrective}>Len korekčný blok (bez tréningu)</Btn>
          {snackbar && <div className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))]">{snackbar}</div>}
        </>
      )}
      {preview && w && location && (
        <>
          <Card>
            <div className="flex items-baseline justify-between gap-2"><CardTitle className="text-lg">{location.name} · {focusLabel(w.focus)}</CardTitle><span className="shrink-0 text-lg font-bold">~{Math.round(w.estimateSec / 60)} min</span></div>
            {w.reason && <p className="mt-1 text-sm text-slate-700 dark:text-slate-200">{w.reason}</p>}
            <div className="mt-1 flex flex-wrap gap-1 text-sm">
              {onlyCorrective
                ? <span className="rounded-full bg-violet-100 px-2 py-0.5 text-violet-900 dark:bg-violet-950 dark:text-violet-100">{count(w.corrective.length, 'cvik', 'cviky', 'cvikov')}</span>
                : <>
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 dark:bg-slate-800">{count(nExercises, 'cvik', 'cviky', 'cvikov')}</span>
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 dark:bg-slate-800">{count(nSets, 'séria', 'série', 'sérií')}</span>
                  {w.corrective.length > 0 && <span className="rounded-full bg-violet-100 px-2 py-0.5 text-violet-900 dark:bg-violet-950 dark:text-violet-100">korekčný blok</span>}
                </>}
              {w.sensitiveWrist && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-amber-900 dark:bg-amber-950 dark:text-amber-100">citlivé zápästie</span>}
            </div>
            <Muted className="mt-1">{onlyCorrective ? 'Mobilita a posilnenie trupu bez hlavnej časti tréningu.' : `${w.budgetMin ? `Zadaný čas: ${w.budgetMin} min.` : 'Bez časového limitu.'} Čas je odhad: asi ${rules.time.workSecDefault} s na sériu a k tomu prestávky.`}</Muted>
            {preHint && <Muted className="mt-1">{PRE_WORKOUT_TEXT}</Muted>}
            {hasRir && <div className="flex items-center gap-1 text-sm text-slate-600 dark:text-slate-300"><span className="min-w-0">Rezerva = koľko opakovaní by na konci série ešte išlo.</span><RirHelp /></div>}
            {imagesReady && <Muted>Obrázky sú pripravené aj bez internetu.</Muted>}
            {entries.length > 0 && <Btn size="lg" variant="secondary" className="mt-3 w-full" onClick={() => setWalkAt(0)}>Prejsť cviky jeden po druhom ({entries.length})</Btn>}
          </Card>
          {w.warning && <Notice tone="warn">{w.warning}</Notice>}
          {adjust.length > 0 && (
            <details className="rounded-xl bg-slate-100 px-3 text-sm dark:bg-slate-900">
              <summary className="min-h-12 cursor-pointer py-3 font-medium">{adjustTitle} ({adjust.length})</summary>
              <ul className="list-disc space-y-1 pb-3 pl-5">{adjust.map((a) => <li key={a}>{a}</li>)}</ul>
            </details>
          )}
          {w.warmupGeneral && <Card><CardTitle>Rozcvička</CardTitle><Muted>5 minút ľahkej aktivity. Pri prvom ťažšom cviku 1 až 2 rozcvičkové série s menšou váhou.</Muted></Card>}
          {w.blocks.map((b, bi) => (
            <Card key={bi} className={letters[bi] ? 'border-l-4 border-l-violet-500 dark:border-l-violet-400' : ''}>
              {letters[bi] && (
                <div className="mb-2">
                  <div className="text-sm font-semibold text-violet-800 dark:text-violet-300">Superséria {letters[bi]} · prestávka po kole {roundRestSec(b.items.map((i) => i.rx))} s</div>
                  {b.why && <div className="text-xs text-slate-500 dark:text-slate-400">{cap(b.why)}</div>}
                </div>
              )}
              {b.items.map((it, ii) => {
                const ex = byId.get(it.exerciseId)
                if (!ex) return null
                const wn = wristNote(ex, limitations)
                return (
                  <div key={`${ii}-${it.exerciseId}`} className={ii > 0 ? 'mt-3 border-t border-slate-200 pt-3 dark:border-slate-800' : ''}>
                    <div className="flex items-start gap-1">
                      {/* the whole row opens the walkthrough (where swap and remove are too); the ⋯ next to it has them directly */}
                      <button type="button" className="-m-1 flex min-w-0 flex-1 items-start gap-3 rounded-xl p-1 text-left active:bg-slate-100 dark:active:bg-slate-800" onClick={() => setWalkAt(entryIndex(bi, ii))}>
                        <ExerciseThumb ex={ex} />
                        <span className="min-w-0 flex-1">
                          <span className="block font-semibold leading-tight">{letters[bi] && <><SupersetBadge text={`${letters[bi]}${ii + 1}`} />{' '}</>}{ex.nameSk}</span>
                          <span className="block text-xs text-slate-500 dark:text-slate-400">{ex.nameEn}</span>
                          <span className="mt-1 block text-base"><NoWrapParts text={`${rxText(it.rx, { unilateral: ex.unilateral })}${b.items.length === 1 ? ` · pauza ${it.rx.restSec} s` : ''}`} /></span>
                          {ii === 0 && b.warmupSets > 0 && <span className="block text-sm text-slate-500 dark:text-slate-400">{warmupLine(it, b.warmupSets)}</span>}
                          {wn && <span className="mt-1 block text-sm text-amber-800 dark:text-amber-300">Zápästie: {wn}</span>}
                          {it.note && <span className="mt-1 block text-sm text-amber-800 dark:text-amber-300">{it.note}</span>}
                        </span>
                      </button>
                      <button type="button" aria-label={`Možnosti: ${ex.nameSk}`} className="h-12 w-12 shrink-0 rounded-xl text-2xl font-bold text-slate-600 active:bg-slate-200 dark:text-slate-300 dark:active:bg-slate-700" onClick={() => setMenu({ bi, ii })}>⋯</button>
                    </div>
                  </div>
                )
              })}
            </Card>
          ))}
          {w.corrective.length > 0 && (
            <Card className="border-l-4 border-l-violet-500 dark:border-l-violet-400">
              <CardTitle className="text-violet-800 dark:text-violet-300">Korekčný blok</CardTitle>
              <ul className="mt-2 space-y-1 text-sm">
                {w.corrective.map((c) => {
                  const ex = byId.get(c.exerciseId)
                  const k = refs.findIndex((r, i) => r === null && entries[i]?.key === `corr-${c.exerciseId}`)
                  return (
                    <li key={c.exerciseId}>
                      <button type="button" className="-mx-1 flex w-full items-center gap-3 rounded-xl p-1 text-left active:bg-slate-100 dark:active:bg-slate-800" onClick={() => setWalkAt(k)} disabled={!ex}>
                        {ex && <ExerciseThumb ex={ex} size="sm" />}
                        <span className="min-w-0"><span className="block font-medium">{ex?.nameSk}</span><span className="block">{doseText(c)}{c.note ? ` (${c.note})` : ''}</span></span>
                      </button>
                    </li>
                  )
                })}
              </ul>
              <Muted className="mt-2">Asi {fmtDuration(estimateSec({ blocks: [], warmupGeneral: false, corrective: w.corrective }, rules))} min. Je to mobilita a posilnenie, nie oprava panvy. Pri bolesti sa obráť na fyzioterapeuta.</Muted>
            </Card>
          )}
          <div className="sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] -mx-4 border-t border-slate-200 bg-slate-50/95 px-4 py-2 backdrop-blur dark:border-slate-800 dark:bg-slate-950/95">
            {snackbar && walkAt == null && <div className="mb-2">{snackbar}</div>}
            <Btn size="lg" className="w-full" disabled={busy} onClick={start}>Začať tréning</Btn>
          </div>
        </>
      )}
      {walkAt != null && entries.length > 0 && (
        <PlanWalkthrough entries={entries} start={walkAt} onClose={() => setWalkAt(null)} banner={snackbar || undefined}
          actions={(_, i) => {
            const r = refs[i]
            return r ? (
              <>
                <Btn variant="secondary" className="flex-1" onClick={() => setSwap(r)}>Vymeniť</Btn>
                <Btn variant="secondary" onClick={() => remove(r.bi, r.ii)}>Odobrať</Btn>
              </>
            ) : null
          }}
          finalAction={<Btn size="lg" className="flex-1" disabled={busy} onClick={start}>Začať tréning</Btn>} />
      )}
      <Sheet open={!!menu && !!menuItem} onClose={() => setMenu(null)} title={byId.get(menuItem?.exerciseId ?? '')?.nameSk ?? 'Cvik'}>
        {menu && (
          <div className="space-y-2">
            <Btn size="lg" variant="secondary" className="w-full" onClick={() => { setMenu(null); setWalkAt(entryIndex(menu.bi, menu.ii)) }}>Ako sa robí (obrázok a technika)</Btn>
            <Btn size="lg" variant="secondary" className="w-full" onClick={() => { setMenu(null); setSwap(menu) }}>Vymeniť cvik</Btn>
            <Btn size="lg" variant="secondary" className="w-full" onClick={() => { setMenu(null); remove(menu.bi, menu.ii) }}>Odobrať z tréningu</Btn>
          </div>
        )}
      </Sheet>
      <Sheet open={!!swap} onClose={() => setSwap(null)} title="Vymeniť cvik">
        {current && <Muted className="mb-2">Náhrady za {byId.get(current.exerciseId)?.nameSk}, ktoré tu môžeš urobiť a neodporujú tvojim obmedzeniam.</Muted>}
        {currentEx && <div className="mb-2"><HideExercise ex={currentEx} reason="swap" label="Tento cvik mi neponúkaj" /></div>}
        <ExercisePicker list={alts} baseNote={currentEx ? wristNote(currentEx, limitations) : null} onPick={(e) => void doSwap(e.id)} />
      </Sheet>
    </Page>
  )
}
