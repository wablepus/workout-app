// Strava: the daily target, the first steps and the weight trend (design doc 13, sections 6.2 to 6.4, 6.10 and 7).
// The first valid state wins; each state has at most one main button. The intro opens by itself once, after the first target.
// With a target and food logging on (modes 'full' and 'light') the screen is the day (`DayScreen`): intake against the target,
// the meals, the week and the docked "+ Jedlo"; in the mode 'weight_only' the target leads, then the weekly check-in and the weight,
// whose main button is the weigh-in field while today has no weigh-in.
import { type ReactNode, lazy, Suspense, useState } from 'react'
import { useApp } from '../../app/context'
import { nav } from '../../app/router'
import { tr } from '../../core/i18n'
import { setSetting } from '../../db/db'
import { markIntroSeen } from '../../db/targetRepo'
import { introCards, unseenIntro, type IntroCardId } from '../../core/nutrition/intro'
import type { NutritionTarget } from '../../core/nutrition/types'
import { Btn, Card, CardTitle, Muted, Page } from '../kit'
import { Icon } from '../icons'
import { Disclosure, Section } from '../Section'
import { useCheckin } from '../nutrition/CheckinCard'
import { DayScreen } from '../nutrition/DayScreen'
import { FirstStepsCard } from '../nutrition/FirstSteps'
import { Breakdown, GoalNumbers, TargetFloorNotice } from '../nutrition/TargetView'
import { useNutrition, type NutritionState } from '../nutrition/useNutrition'
import { ErrorNotice, UndoBar, useUndo } from '../nutrition/useUndo'
import { WeightTrendCard } from '../nutrition/WeightTrendCard'
import { PREGNANCY_TEXT, ProfileIncompleteCard, UNDER18_TEXT } from '../nutrition/GateCards'
import { blockedTargetText, goalRowLabel, macroLine } from '../nutrition/texts'

// the walkthrough is loaded when it opens (once after the first target, or from the news row)
const NutritionIntro = lazy(() => import('../nutrition/Intro').then((m) => ({ default: m.NutritionIntro })))

/** The mode 'weight_only': the target as the lead, the weekly check-in, the first steps, the weight trend and the news. */
function WeightOnlyBody({ n, target: t, news, intro }: { n: NutritionState; target: NutritionTarget; news: ReactNode; intro: ReactNode }) {
  const { settings, rules } = useApp()
  const undo = useUndo()
  const checkin = useCheckin(n, undo.show)
  const hide = settings.hideCalories
  // the weigh-in field is the main button while today has no weigh-in; it sits in the weight section, the first steps point to it.
  // After the eating disorder answer it stays a quiet secondary field (no push to weigh, design doc 6.3).
  const weighedToday = n.weighIns.some((w) => w.date === n.today)
  const weighField = weighedToday ? null : settings.nutritionSafety?.edHistory ? 'secondary' : 'primary'
  return (
    <>
      {/* an undo that failed stays as a notice at the top of the page (the bar floats over the page and leaves by itself) */}
      {undo.error && <ErrorNotice text={undo.error} onClose={undo.clear} />}
      <Section lead title={goalRowLabel(t.goal)}>
        <GoalNumbers target={t} hideCalories={hide} />
        <div className="mt-2">
          {!hide && <Disclosure label={tr('Tuky, sacharidy a vláknina', 'Fat, carbs and fibre')}><p className="text-base">{macroLine(t)}</p></Disclosure>}
          {!hide && <Breakdown numbers={t} basis={t.basis} proteinGPerKg={t.proteinGPerKg} goal={t.goal} rules={rules.nutrition} hideWeight={settings.hideWeight} />}
          <Btn variant="ghost" className="-ml-4" onClick={() => nav('/settings/strava')}>{tr('Upraviť cieľ', 'Edit goal')}</Btn>
        </div>
        <TargetFloorNotice target={t} body={n.body} />
      </Section>
      {checkin.card && <div className="mt-6">{checkin.card}</div>}
      <FirstStepsCard n={n} checkin={checkin} weighField={null} />
      <WeightTrendCard n={n} quickAdd={weighField} />
      {news}
      {checkin.sheet}
      {intro}
      <UndoBar errorInPage offer={undo.offer} onDone={undo.clear} />
    </>
  )
}

const BULLETS = tr([
  'Zistíš, koľko kalórií a bielkovín denne potrebuješ pre svoj cieľ.',
  'Jedlo zapíšeš rýchlo, stačí aj hrubý odhad.',
  'Uvidíš, či sa hmotnosť hýbe želaným tempom.',
], [
  'You will find out how many calories and how much protein you need each day for your goal.',
  'You log a meal quickly, even a rough estimate is enough.',
  'You will see whether your weight is moving at the pace you want.',
])

export function Nutrition() {
  const { settings, rules } = useApp()
  const n = useNutrition()
  const [introOpen, setIntroOpen] = useState<IntroCardId[] | null>(null)
  const [autoDone, setAutoDone] = useState(false) // the automatic intro was closed (the stored list may not be updated yet)

  if (n.loading) return <Page title={tr('Strava', 'Food')}><Muted>{tr('Načítava sa…', 'Loading…')}</Muted></Page>

  const g = n.gates
  let body
  if (g.module === 'profile_incomplete') body = <ProfileIncompleteCard />
  else if (g.module === 'under18') {
    body = (
      <Card className="space-y-2">
        <p>{UNDER18_TEXT}</p>
        {/* a way out when the age in the profile is a typo */}
        <Btn variant="ghost" onClick={() => nav('/settings/profil')}>{tr('Upraviť profil', 'Edit profile')}</Btn>
      </Card>
    )
  }
  else if (g.module === 'pregnancy') {
    body = (
      <Card className="space-y-2">
        <p>{PREGNANCY_TEXT}</p>
        <Btn variant="ghost" onClick={() => nav('/settings/strava')}>{tr('Zmeniť odpoveď', 'Change answer')}</Btn>
      </Card>
    )
  } else if (!settings.nutritionEnabled) {
    body = (
      <Card className="space-y-2">
        <p>{tr('Strava je vypnutá. Po zapnutí uvidíš cieľ, zápis jedla a trend hmotnosti.', 'Food is turned off. Once you turn it on, you will see your target, food logging and the weight trend.')}</p>
        <Btn size="lg" className="w-full" onClick={() => void setSetting('nutritionEnabled', true)}>{tr('Zapnúť', 'Turn on')}</Btn>
      </Card>
    )
  } else if (!n.target) {
    body = (
      <Card className="space-y-3">
        <ul className="space-y-3">
          {BULLETS.map((b) => (
            <li key={b} className="flex gap-3">
              {/* a neutral bullet: these are promises of the module, not done steps */}
              <span aria-hidden="true" className="mt-2.5 h-2 w-2 shrink-0 rounded-full bg-coal" />
              <span className="text-base">{b}</span>
            </li>
          ))}
        </ul>
        <Muted>{tr('Všetko ostáva len v tomto telefóne.', 'Everything stays only on this phone.')}</Muted>
        <Btn size="lg" className="w-full" onClick={() => nav('/strava/nastavenie')}>{tr('Nastaviť cieľ (asi minúta)', 'Set goal (about a minute)')}</Btn>
      </Card>
    )
  } else if (n.targetBlocked) {
    body = (
      <>
        <Card className="space-y-2">
          <CardTitle>{tr('Cieľ', 'Goal')}</CardTitle>
          <p>{blockedTargetText(g.loseBlockedBy, rules.nutrition.safety.minBmi)}</p>
          <Btn size="lg" className="w-full" onClick={() => nav('/strava/nastavenie')}>{tr('Vybrať cieľ', 'Choose goal')}</Btn>
        </Card>
        <WeightTrendCard n={n} quickAdd={settings.hideWeight ? 'secondary' : null} />
      </>
    )
  } else if (n.visibleTarget) {
    const t = n.visibleTarget
    const seen = settings.nutritionIntroSeen
    // the cards about logging food are neither shown nor offered in the mode 'weight_only'
    const logging = settings.nutritionMode !== 'weight_only'
    const fresh = unseenIntro(seen, logging)
    const auto = seen.length === 0 && !autoDone
    const intro = introOpen ?? (auto ? introCards(logging) : null)
    const news = seen.length > 0 && fresh.length > 0 && (
      <div className="flex items-center gap-2 rounded-2xl bg-well py-1 pl-4 pr-1 ring-1 ring-line">
        <span className="min-w-0 flex-1 text-sm font-medium text-ink">{tr('Pribudli nové funkcie.', 'New features have been added.')}</span>
        <Btn variant="ghost" size="sm" onClick={() => setIntroOpen(fresh)}>{tr('Pozrieť', 'View')}</Btn>
        <button type="button" aria-label={tr('Zavrieť, novinky už nezobrazovať', "Close and don't show this news again")} className="grid h-12 w-12 shrink-0 place-items-center rounded-xl text-ink active:bg-well" onClick={() => void markIntroSeen(fresh)}><Icon name="close" className="h-5 w-5" /></button>
      </div>
    )
    const introEl = intro && <Suspense fallback={null}><NutritionIntro cards={intro} target={t} onClose={() => { setIntroOpen(null); setAutoDone(true) }} /></Suspense>
    if (settings.nutritionMode !== 'weight_only') return <DayScreen n={n} target={t} news={news} overlay={introEl} />
    body = <WeightOnlyBody n={n} target={t} news={news} intro={introEl} />
  }

  return <Page title={tr('Strava', 'Food')}>{body}</Page>
}
