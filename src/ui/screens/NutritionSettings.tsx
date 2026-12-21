// Viac > Strava a cieľ: the target and its manual edit, what to track (mode), my meals and own foods, display, safety questions, the intro,
// the day and the history of the weekly check-in, the history of targets and the module switch (design doc 13, sections 6.2, 6.3, 6.5,
// 6.8, 6.9 and 7).
import { lazy, Suspense, useId, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useApp } from '../../app/context'
import { nav } from '../../app/router'
import { db, setSetting, type Settings } from '../../db/db'
import { listCheckins } from '../../db/checkinRepo'
import { saveSafetyAnswers, saveTarget } from '../../db/targetRepo'
import { introCards } from '../../core/nutrition/intro'
import { computeTarget, kcalRange, macros } from '../../core/nutrition/targets'
import type { BodyInput, NutritionRules, NutritionTarget } from '../../core/nutrition/types'
import { count, fmtDec, fmtInt } from '../../core/text'
import { WEEKDAY_SHORT } from '../../core/week'
import { Btn, Card, CardTitle, ChoiceChips, ListRow, Muted, Notice, Sheet, Stepper, Toggle, cx } from '../kit'
import { checkinHistoryLine } from '../nutrition/checkinView'
import { HIDE_WEIGHT_HINT, SafetyQuestions } from '../nutrition/SafetyQuestions'
import { GOAL_LABEL, GoalNumbers, TargetFloorNotice } from '../nutrition/TargetView'
import { useNutrition } from '../nutrition/useNutrition'
import { UndoBar, useUndo } from '../nutrition/useUndo'
import { blockedTargetText, deficitWarningText, errorText, fmtDayMonth, historyLine, macroLine, manualRangeText } from '../nutrition/texts'
import { PREGNANCY_TEXT, ProfileIncompleteCard, UNDER18_TEXT } from '../nutrition/GateCards'

// the walkthrough is loaded when it opens
const NutritionIntro = lazy(() => import('../nutrition/Intro').then((m) => ({ default: m.NutritionIntro })))

const INFO_ICON = 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 11v6M12 7.5v.5'
const SAVED_ICON = 'M6 3h12v18l-6-4-6 4z'
const FOODS_ICON = 'M4 6h16M4 12h16M4 18h10'

type Mode = Settings['nutritionMode']
const WEEKDAYS = WEEKDAY_SHORT.map((label, i) => [i + 1, label] as const)

const MODES: { id: Mode; label: string; hint: string }[] = [
  { id: 'full', label: 'Všetko', hint: 'Jedlá s potravinami, kalórie, bielkoviny, v detaile tuky, sacharidy a vláknina.' },
  { id: 'light', label: 'Bielkoviny a kalórie', hint: 'Len rýchly odhad a moje jedlá, bez hľadania potravín.' },
  { id: 'weight_only', label: 'Len váženie', hint: 'Cieľ a trend hmotnosti, jedlo sa nezapisuje.' },
]

/** "Čo chceš sledovať": three large choices (the pattern of the activity choice); a mode only changes what is shown. */
function ModeCard({ value, onChange }: { value: Mode; onChange: (v: Mode) => void }) {
  const id = useId()
  return (
    <Card>
      <CardTitle id={id} className="mb-2">Čo chceš sledovať</CardTitle>
      <div role="radiogroup" aria-labelledby={id} aria-describedby={`${id}-h`} className="space-y-1">
        {MODES.map((m) => {
          const on = value === m.id
          return (
            <button key={m.id} type="button" role="radio" aria-checked={on} onClick={() => onChange(m.id)}
              className={cx('flex min-h-12 w-full items-center gap-3 rounded-xl px-3 py-2 text-left ring-1', on ? 'bg-sky-50 ring-2 ring-sky-700 dark:bg-sky-950 dark:ring-sky-400' : 'ring-slate-300 active:bg-slate-100 dark:ring-slate-700 dark:active:bg-slate-800')}>
              <span aria-hidden="true" className={cx('grid h-5 w-5 shrink-0 place-items-center rounded-full ring-2', on ? 'ring-sky-700 dark:ring-sky-400' : 'ring-slate-400')}>{on && <span className="h-2.5 w-2.5 rounded-full bg-sky-700 dark:bg-sky-400" />}</span>
              <span className="min-w-0">
                <span className="block font-medium">{m.label}</span>
                <span className="block text-sm text-slate-500 dark:text-slate-400">{m.hint}</span>
              </span>
            </button>
          )
        })}
      </div>
      <p id={`${id}-h`} className="mt-2 text-sm text-slate-500 dark:text-slate-400">Režim zmeníš kedykoľvek. Zapísané jedlá ostanú.</p>
    </Card>
  )
}

/**
 * Manual edit of calories and protein within the range of the goal; fat and carbs follow. Keyed by the target, so it resets after a
 * save; `onSaved` lets the section confirm the save (the edit itself is gone with the old key).
 */
function ManualEdit({ target, body, rules, hide, onSaved }: { target: NutritionTarget; body: BodyInput; rules: NutritionRules; hide: boolean; onSaved: () => void }) {
  // a target from before a change of weight may lie outside today's range: start from the nearest allowed value
  const [start] = useState(() => { const rg = kcalRange(body, target.goal, rules); return { kcal: rg ? Math.min(rg.max, Math.max(rg.min, target.kcal)) : target.kcal, protein: target.proteinGPerKg } })
  const [kcal, setKcal] = useState(start.kcal)
  const [protein, setProtein] = useState(start.protein)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const range = kcalRange(body, target.goal, rules)
  const [pLo, pHi] = rules.goals[target.goal].proteinGPerKg.range
  const res = computeTarget(body, target.goal, rules, { kcal, proteinGPerKg: protein })
  // only a change by the person enables saving (the clamped start value alone is no change)
  const changed = (!hide && kcal !== start.kcal) || Math.abs(protein - start.protein) > 1e-9
  if (!range || !res.ok) return null
  async function save() {
    if (!res.ok || saving) return
    setSaving(true)
    // with hidden calories the energy stays exactly the stored one: only protein, fat and carbs are recomputed
    const numbers = hide ? macros(target.kcal, res.proteinGPerKg, body.weightKg, rules) : res.numbers
    const basis = hide ? { ...res.basis, factor: target.basis.factor } : res.basis
    try {
      await saveTarget({ ...numbers, goal: target.goal, ratePctPerWeek: target.ratePctPerWeek, proteinGPerKg: res.proteinGPerKg, basis, reason: 'manual' })
      onSaved()
    } catch (e) {
      setError(errorText(e))
    } finally { setSaving(false) }
  }
  return (
    <details className="group border-t border-slate-200 pt-1 dark:border-slate-800">
      <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 font-medium text-sky-700 dark:text-sky-300">
        <span aria-hidden="true" className="inline-block transition-transform group-open:rotate-90">›</span>
        Upraviť čísla ručne
      </summary>
      <div className="space-y-3 pb-1">
        {!hide && (
          <div>
            <div className="mb-1 text-sm font-medium text-slate-600 dark:text-slate-300">Kalórie</div>
            <Stepper label="Kalórie" value={kcal} step={rules.manual.kcalStep} min={range.min} max={range.max} onChange={setKcal} format={(v) => `${fmtInt(v)} kcal`} />
          </div>
        )}
        <div>
          <div className="mb-1 text-sm font-medium text-slate-600 dark:text-slate-300">Bielkoviny</div>
          <Stepper label="Bielkoviny" value={protein} step={rules.manual.proteinStepGPerKg} min={pLo} max={pHi} onChange={setProtein}
            format={(v) => `${fmtDec(v, 1)} g/kg · ${fmtInt(v * body.weightKg)} g`} />
        </div>
        {!hide && <p className="text-sm text-slate-600 dark:text-slate-300">{macroLine(res.numbers)}</p>}
        {!hide && res.deficitWarning && <Notice tone="warn">{deficitWarningText(rules.safety.warnDeficitPct)}</Notice>}
        <Muted>{manualRangeText(range, [pLo, pHi], hide)}</Muted>
        {error && <Notice tone="danger">{error}</Notice>}
        <Btn size="lg" className="w-full" disabled={!changed || saving} onClick={() => void save()}>Uložiť úpravu</Btn>
      </div>
    </details>
  )
}

export function NutritionSection() {
  const { settings, rules, profile } = useApp()
  const n = useNutrition()
  const [introOpen, setIntroOpen] = useState(false)
  const [confirmShow, setConfirmShow] = useState(false)
  const saved = useUndo()
  const library = useLiveQuery(async () => ({ saved: await db.savedMeals.count(), foods: await db.customFoods.count() }), [], null)
  const checkins = useLiveQuery(() => listCheckins(), [], null)
  if (n.loading) return <Muted>Načítavam…</Muted>

  const r = rules.nutrition
  const hide = settings.hideCalories
  const logging = settings.nutritionMode !== 'weight_only'
  const answers = { pregnancy: settings.nutritionSafety?.pregnancy ?? false, edHistory: settings.nutritionSafety?.edHistory ?? false }
  const safety = <SafetyQuestions sex={profile?.sex ?? null} value={answers} consequences caloriesHidden={settings.hideCalories} onChange={(v) => void saveSafetyAnswers(v)} />
  const setHideCalories = (v: boolean) => { if (!v && settings.nutritionSafety?.edHistory) setConfirmShow(true); else void setSetting('hideCalories', v) }

  if (n.gates.module === 'under18' || n.gates.module === 'pregnancy') {
    return (
      <>
        <Card><p>{n.gates.module === 'under18' ? UNDER18_TEXT : PREGNANCY_TEXT}</p></Card>
        {safety}
      </>
    )
  }

  const t = n.target
  const shown = n.visibleTarget // the numbers are shown only through visibleTarget
  return (
    <>
      {n.gates.module === 'profile_incomplete' && <ProfileIncompleteCard />}
      {!t && n.gates.module === 'ok' && (
        <Card className="space-y-2">
          <CardTitle>Cieľ</CardTitle>
          <p>Cieľ zatiaľ nemáš nastavený. Aplikácia ti vypočíta kalórie a bielkoviny na deň.</p>
          <Btn size="lg" className="w-full" onClick={() => nav('/strava/nastavenie')}>Nastaviť cieľ</Btn>
        </Card>
      )}
      {t && n.targetBlocked && (
        <Card className="space-y-2">
          <CardTitle>Cieľ</CardTitle>
          <p>{blockedTargetText(n.gates.loseBlockedBy, r.safety.minBmi)}</p>
          <Btn size="lg" className="w-full" onClick={() => nav('/strava/nastavenie')}>Vybrať cieľ</Btn>
        </Card>
      )}
      {shown && (
        <Card className="space-y-3">
          <div>
            <CardTitle>Cieľ</CardTitle>
            <Muted>{GOAL_LABEL[shown.goal]} · platí od {fmtDayMonth(shown.validFrom)}</Muted>
          </div>
          <GoalNumbers target={shown} hideCalories={hide} />
          <TargetFloorNotice target={shown} body={n.body} />
          {n.gates.module === 'ok' && (
            <div>
              <Btn variant="secondary" className="w-full" onClick={() => nav('/strava/nastavenie')}>Zmeniť cieľ alebo prepočítať</Btn>
              <Muted className="mt-1">Prepočet použije aktuálnu hmotnosť a profil.</Muted>
            </div>
          )}
          {n.body && <ManualEdit key={`${shown.id}-${shown.updatedAt}`} target={shown} body={n.body} rules={r} hide={hide} onSaved={() => saved.show('Cieľ je upravený.')} />}
        </Card>
      )}
      <ModeCard value={settings.nutritionMode} onChange={(v) => void setSetting('nutritionMode', v)} />
      {logging && (
        <Card className="divide-y divide-slate-200 overflow-hidden p-0 dark:divide-slate-800">
          <ListRow icon={SAVED_ICON} label="Moje jedlá" value={library ? (library.saved ? count(library.saved, 'jedlo', 'jedlá', 'jedál') : 'Zatiaľ žiadne') : ''} onClick={() => nav('/settings/strava/moje-jedla')} />
          <ListRow icon={FOODS_ICON} label="Vlastné potraviny" value={library ? (library.foods ? count(library.foods, 'potravina', 'potraviny', 'potravín') : 'Zatiaľ žiadne') : ''} onClick={() => nav('/settings/strava/potraviny')} />
        </Card>
      )}
      <Card>
        <CardTitle className="mb-1">Zobrazenie</CardTitle>
        <Toggle label="Skryť kalórie" hint="Uvidíš len bielkoviny. Cieľ kalórií sa naďalej počíta, len sa neukazuje." checked={hide} onChange={setHideCalories} />
        <Toggle label="Skryť hmotnosť" hint={HIDE_WEIGHT_HINT} checked={settings.hideWeight} onChange={(v) => void setSetting('hideWeight', v)} />
        <Toggle label="Zobraziť prvé kroky" hint="Karta na obrazovke Strava, kým nie sú všetky kroky splnené." checked={!settings.nutritionFirstStepsHidden} onChange={(v) => void setSetting('nutritionFirstStepsHidden', !v)} />
      </Card>
      {safety}
      <Card className="overflow-hidden p-0">
        <ListRow icon={INFO_ICON} label="Ako funguje strava" value="Krátky prechod modulom" onClick={() => setIntroOpen(true)} />
      </Card>
      {n.gates.module === 'ok' && (
        <>
          <Card>
            <ChoiceChips label="Deň týždenného hodnotenia" options={WEEKDAYS} value={settings.checkinWeekday} onChange={(v) => void setSetting('checkinWeekday', v)}
              hint="V tento deň sa na obrazovke Dnes objaví karta hodnotenia." />
          </Card>
          <Card>
            <CardTitle className="mb-1">História hodnotení</CardTitle>
            {checkins == null ? <Muted>Načítavam…</Muted> : checkins.length === 0 ? <Muted>Prvé hodnotenie príde týždeň po nastavení cieľa.</Muted> : (
              <ul className="divide-y divide-slate-200 text-sm dark:divide-slate-800">
                {/* a blocked lose target: no numbers of its proposals either */}
                {checkins.map((c) => <li key={c.id} className="py-2">{checkinHistoryLine(c, hide || n.targetBlocked)}</li>)}
              </ul>
            )}
          </Card>
        </>
      )}
      {n.targets.length > 0 && n.gates.module === 'ok' && (
        <Card>
          <CardTitle className="mb-1">História cieľov</CardTitle>
          <ul className="divide-y divide-slate-200 text-sm dark:divide-slate-800">
            {/* while weight loss is blocked, lose targets keep only their day, goal and reason (numbers only through visibleTarget) */}
            {[...n.targets].reverse().map((x) => <li key={x.id} className="py-2">{historyLine(x, hide, !n.gates.loseAllowed && x.goal === 'lose')}</li>)}
          </ul>
        </Card>
      )}
      <Card>
        <Toggle label="Používať modul stravy" hint="Vypnutím zmizne karta stravy z obrazovky Dnes. Dáta ostanú." checked={settings.nutritionEnabled} onChange={(v) => void setSetting('nutritionEnabled', v)} />
      </Card>

      <Sheet open={confirmShow} onClose={() => setConfirmShow(false)} title="Zobraziť kalórie?">
        <p className="mb-3">{profile?.sex === 'female' ? 'Uviedla' : 'Uviedol'} si poruchu príjmu potravy. Čísla kalórií môžu byť pri nej zaťažujúce. Naozaj ich chceš zobraziť?</p>
        <div className="space-y-2">
          <Btn size="lg" className="w-full" onClick={() => setConfirmShow(false)}>Nechať skryté</Btn>
          <Btn size="lg" variant="secondary" className="w-full" onClick={() => { setConfirmShow(false); void setSetting('hideCalories', false) }}>Zobraziť</Btn>
        </div>
      </Sheet>
      {introOpen && <Suspense fallback={null}><NutritionIntro cards={introCards(logging)} target={n.visibleTarget} onClose={() => setIntroOpen(false)} /></Suspense>}
      <UndoBar offer={saved.offer} onDone={saved.clear} />
    </>
  )
}
