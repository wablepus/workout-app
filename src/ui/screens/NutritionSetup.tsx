// Setup of the daily target in 3 steps (design doc 13, sections 6.2, 6.3 and 6.10): the data from the profile and the safety
// questions, the goal, the result with its breakdown. Nothing has to be typed when the profile is complete.
// The weekly check-in opens it with maintenance chosen in advance ("?cil=maintain"); the goal is still saved only by the person.
import { useEffect, useId, useState } from 'react'
import { useApp } from '../../app/context'
import { back, nav } from '../../app/router'
import { saveSafetyAnswers, saveTarget } from '../../db/targetRepo'
import { computeTarget, paceKgPerWeek } from '../../core/nutrition/targets'
import type { Goal } from '../../core/nutrition/types'
import { count, daysBetween } from '../../core/text'
import { ACTIVITY } from '../ActivityPicker'
import { Btn, Card, Muted, Notice, Page, Redirect, cx } from '../kit'
import { MEDICAL_NOTICE, SafetyQuestions, type SafetyValue } from '../nutrition/SafetyQuestions'
import { Breakdown, GOAL_LABEL, GoalNumbers } from '../nutrition/TargetView'
import { useNutrition } from '../nutrition/useNutrition'
import { WeightQuickAdd } from '../nutrition/WeightQuickAdd'
import { StepBar, StepProgress } from '../Wizard'
import { belowFloorText, deficitWarningText, eatSentence, errorText, fmtDayMonth, goalSentence, loseBlockedText, macroLine, profileSentence } from '../nutrition/texts'

const STEPS = ['Skôr než začneme', 'Čo chceš dosiahnuť?', 'Tvoj denný cieľ']
const GOALS: Goal[] = ['gain', 'maintain', 'lose']

/** The goal chosen in advance by the address "#/strava/nastavenie?cil=maintain" (anything else: none). */
function presetGoal(): Goal | null {
  const g = new URLSearchParams(location.hash.split('?')[1] ?? '').get('cil')
  return GOALS.find((x) => x === g) ?? null
}

export function NutritionSetup() {
  const { settings, rules } = useApp()
  const n = useNutrition()
  const answered = settings.nutritionSafety
  const [step, setStep] = useState<number | null>(null) // null: the first step follows from the data (answered questions skip step 1)
  const [safety, setSafety] = useState<SafetyValue>({ pregnancy: answered?.pregnancy ?? false, edHistory: answered?.edHistory ?? false })
  const [goal, setGoal] = useState<Goal | null>(presetGoal)
  const [hideWeightToo, setHideWeightToo] = useState(false) // the offer that comes with an eating disorder history (design doc 13, section 6.3)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('') // a failed write of the current step, in plain Slovak
  const groupId = useId()
  useEffect(() => { window.scrollTo(0, 0); setError('') }, [step]) // each step starts at its title, without the error of another step

  if (n.loading) return <Page title="Strava"><Muted>Načítavam…</Muted></Page>
  const b = n.body
  if (n.gates.module === 'profile_incomplete' || n.gates.module === 'under18' || !b || !n.weight) return <Redirect to="/strava" />

  const r = rules.nutrition
  const hide = settings.hideCalories
  const current = step ?? (answered && n.gates.module === 'ok' ? 1 : 0)
  // a lose goal is dropped as soon as it is not allowed, also when it was picked earlier in this run and an answer blocked it since
  const allowed = (g: Goal | null | undefined): Goal | null => (g && (g !== 'lose' || n.gates.loseAllowed) ? g : null)
  const chosen = allowed(goal) ?? allowed(n.target?.goal)
  const cancel = () => back('/strava')
  const lastWeighIn = n.weighIns.at(-1)
  const staleDays = lastWeighIn ? daysBetween(lastWeighIn.date, n.today) : 0
  const activity = ACTIVITY.find((a) => a.id === b.activityLevel)?.label ?? ''

  async function continueSafety() {
    try { await saveSafetyAnswers(safety, { hideWeight: safety.edHistory && hideWeightToo }) } catch (e) { setError(errorText(e)); return }
    if (b?.sex === 'female' && safety.pregnancy) { nav('/strava', true); return }
    setStep(1)
  }

  async function save(res: Extract<ReturnType<typeof computeTarget>, { ok: true }>, g: Goal) {
    if (saving || allowed(g) !== g) return // never a blocked lose goal
    setSaving(true)
    try {
      await saveTarget({ ...res.numbers, goal: g, ratePctPerWeek: r.goals[g].ratePctPerWeek, proteinGPerKg: res.proteinGPerKg, basis: res.basis, reason: 'initial' })
      nav('/strava', true)
    } catch (e) {
      setError(errorText(e))
    } finally { setSaving(false) }
  }

  let content
  if (current === 0) {
    content = (
      <>
        <Card className="space-y-2">
          <p className="text-base">{profileSentence({ sex: b.sex, ageYears: b.ageYears, heightCm: b.heightCm, weightKg: b.weightKg, activityLabel: activity, hideWeight: settings.hideWeight, weightIsAverage: n.weight.source === 'avg7' })}</p>
          <Muted>{n.weight.source === 'avg7' ? `Hmotnosť je priemer za posledných ${r.trend.averageDays} dní.` : `Hmotnosť je z váženia ${fmtDayMonth(n.weight.date)}`}</Muted>
          {staleDays > r.trend.staleWeighInDays && (
            <div className="space-y-2">
              <Notice>Posledné váženie je staré {count(staleDays, 'deň', 'dni', 'dní')}. Ak sa ti hmotnosť zmenila, zapíš novú.</Notice>
              <WeightQuickAdd label="Dnešná hmotnosť v kg" />
            </div>
          )}
          <Btn variant="ghost" className="-ml-4" onClick={() => nav('/settings/profil')}>Upraviť v profile</Btn>
        </Card>
        <SafetyQuestions sex={b.sex} value={safety} onChange={setSafety} hideWeightOffer={{ checked: hideWeightToo, onChange: setHideWeightToo }} />
        <Notice>{MEDICAL_NOTICE}</Notice>
        {error && <Notice tone="danger">{error}</Notice>}
        <StepBar><Btn size="lg" className="flex-1" onClick={() => void continueSafety()}>Pokračovať</Btn></StepBar>
      </>
    )
  } else if (current === 1) {
    content = (
      <>
        {answered?.edHistory && <Notice>Kalórie budú skryté, uvidíš len bielkoviny. Zváž aj podporu odborníka.</Notice>}
        <div role="radiogroup" aria-labelledby={groupId} className="space-y-2">
          <span id={groupId} className="sr-only">Cieľ</span>
          {GOALS.map((g) => {
            const blocked = g === 'lose' && !n.gates.loseAllowed
            const on = chosen === g && !blocked
            return (
              <button key={g} type="button" role="radio" aria-checked={on} aria-disabled={blocked || undefined} onClick={() => { if (!blocked) setGoal(g) }}
                className={cx('flex min-h-12 w-full items-start gap-3 rounded-2xl px-4 py-3 text-left ring-1',
                  blocked ? 'cursor-not-allowed bg-slate-100 text-slate-500 ring-slate-200 dark:bg-slate-900 dark:text-slate-400 dark:ring-slate-800'
                    : on ? 'bg-sky-50 ring-2 ring-sky-700 dark:bg-sky-950 dark:ring-sky-400' : 'bg-white ring-slate-300 active:bg-slate-100 dark:bg-slate-900 dark:ring-slate-700 dark:active:bg-slate-800')}>
                <span aria-hidden="true" className={cx('mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full ring-2', on ? 'ring-sky-700 dark:ring-sky-400' : 'ring-slate-400')}>{on && <span className="h-2.5 w-2.5 rounded-full bg-sky-700 dark:bg-sky-400" />}</span>
                <span className="min-w-0">
                  <span className="block text-lg font-semibold leading-snug">{GOAL_LABEL[g]}</span>
                  <span className="mt-0.5 block text-sm">{blocked && n.gates.loseBlockedBy ? loseBlockedText(n.gates.loseBlockedBy, r.safety.minBmi) : goalSentence(g, paceKgPerWeek(g, b.weightKg, r), settings.hideWeight)}</span>
                </span>
              </button>
            )
          })}
        </div>
        <Muted>Cieľ kedykoľvek zmeníš vo Viac &gt; Strava a cieľ.</Muted>
        <StepBar>
          <Btn variant="secondary" size="lg" onClick={() => setStep(0)}>Späť</Btn>
          <Btn size="lg" className="flex-1" disabled={!chosen} onClick={() => setStep(2)}>Pokračovať</Btn>
        </StepBar>
      </>
    )
  } else {
    const g = chosen
    const res = g ? computeTarget(b, g, r) : null
    if (!g || !res) {
      content = (
        <Card className="space-y-3">
          <p>Najprv vyber, čo chceš dosiahnuť.</p>
          <Btn size="lg" className="w-full" onClick={() => setStep(1)}>Späť na výber cieľa</Btn>
        </Card>
      )
    }
    else if (!res.ok) {
      content = (
        <Card className="space-y-3">
          <p>{belowFloorText(g, r.safety.minKcal[b.sex], hide)}</p>
          <Btn size="lg" className="w-full" onClick={() => setStep(1)}>Späť na výber cieľa</Btn>
        </Card>
      )
    } else {
      content = (
        <>
          <Card className="space-y-3">
            <div className="text-sm font-medium text-slate-500 dark:text-slate-400">{GOAL_LABEL[g]}</div>
            <GoalNumbers target={res.numbers} hideCalories={hide} />
            <p className="text-base">{eatSentence(res.numbers, hide)}</p>
            {!hide && (
              <div>
                <p className="text-sm text-slate-600 dark:text-slate-300">{macroLine(res.numbers)}</p>
                <Muted>Tuky a sacharidy si rozdeľ, ako ti vyhovuje.</Muted>
              </div>
            )}
            {!hide && <Breakdown numbers={res.numbers} basis={res.basis} proteinGPerKg={res.proteinGPerKg} goal={g} rules={r} hideWeight={settings.hideWeight} />}
          </Card>
          <Muted>Odhad výdaja sa bežne mýli asi o {r.tdeeErrorPct} %. Podľa vývoja hmotnosti si cieľ neskôr spresníš.</Muted>
          {res.deficitWarning && <Notice tone="warn">{deficitWarningText(r.safety.warnDeficitPct)}</Notice>}
          {error && <Notice tone="danger">{error}</Notice>}
          <StepBar>
            <Btn variant="secondary" size="lg" onClick={() => setStep(1)}>Späť</Btn>
            <Btn size="lg" className="flex-1" disabled={saving} onClick={() => void save(res, g)}>Uložiť cieľ</Btn>
          </StepBar>
        </>
      )
    }
  }

  return (
    // the header offers "Zrušiť" (leave the setup); "Späť" in the step buttons goes one step back, so the two never share a name
    <Page title={STEPS[current]} right={<Btn variant="ghost" size="sm" onClick={cancel}>Zrušiť</Btn>}>
      <StepProgress step={current} total={STEPS.length} label="Postup nastavenia cieľa" />
      {content}
    </Page>
  )
}
