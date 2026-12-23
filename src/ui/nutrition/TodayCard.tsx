// Nutrition on Today, right after the workout: together they are the lead of the screen. With food logging on (modes 'full' and 'light')
// it is "Strava dnes": the intake as large numerals, what remains and "+ Jedlo" (design doc 13, section 6.7); without logging one row
// with the target; without a target an invitation. Once something is logged, what remains opens "Čo sa ešte zmestí" (not with hidden
// calories nor with an unknown energy of the day). Only a goal that is no longer allowed is framed: it needs a decision.
// The main button of Today stays with the workout, so the invitation and "+ Jedlo" use a secondary button.
import { useState } from 'react'
import { useApp } from '../../app/context'
import { nav } from '../../app/router'
import { setSetting } from '../../db/db'
import { tr } from '../../core/i18n'
import { remaining, remainingText } from '../../core/nutrition/intake'
import { Btn, Card, CardTitle, ListRow, Muted } from '../kit'
import { Icon } from '../icons'
import { RowList, Section } from '../Section'
import { FitsSheet, RemainingButton } from './FitsSheet'
import { Numbers } from './Numbers'
import { intakeNumbers } from './numbersView'
import { perDayText } from './texts'
import { useDay } from './useDay'
import type { NutritionState } from './useNutrition'
import type { OfferUndo } from './useUndo'

/** `onAddMeal`: opens the add sheet on Today (the screen renders it); `onLogged`: the "Vrátiť" bar of Today. */
export function NutritionTodayCard({ n, onAddMeal, onLogged }: { n: NutritionState; onAddMeal: () => void; onLogged: OfferUndo }) {
  const { settings } = useApp()
  const day = useDay(n.today)
  const [fitsOpen, setFitsOpen] = useState(false)
  if (n.loading || !settings.nutritionEnabled || n.gates.module === 'under18' || n.gates.module === 'pregnancy') return null
  if (n.visibleTarget && settings.nutritionMode !== 'weight_only') {
    const hide = settings.hideCalories
    const rest = remaining(n.visibleTarget, day.totals)
    const logged = !day.loading && day.totals.entries > 0
    const fitsOffered = logged && !hide && rest.kcal != null
    return (
      <Section title={tr('Strava dnes', 'Food today')} right={<Btn variant="secondary" size="sm" onClick={onAddMeal}><Icon name="plus" className="mr-1 h-4 w-4 align-[-0.15em]" />{tr('Jedlo', 'Meal')}</Btn>}>
        {/* the numbers are the link to the day on Strava; what remains is its own button when it opens "Čo sa ešte zmestí" */}
        <button type="button" className="-mx-4 block w-[calc(100%+2rem)] px-4 py-2 text-left focus-visible:-outline-offset-2 active:bg-well-press" onClick={() => nav('/strava')}>
          <Numbers view={intakeNumbers(day.totals, n.visibleTarget, hide)} loading={day.loading} />
          {!fitsOffered && (
            <span className="mt-3 flex items-center gap-2">
              <span className="min-w-0 flex-1 font-medium">{day.loading ? '' : logged ? remainingText(rest, hide) : tr('Dnes zatiaľ nič zapísané.', 'Nothing logged today yet.')}</span>
              <Icon name="chevron-right" className="h-5 w-5 text-muted" />
            </span>
          )}
        </button>
        {fitsOffered && <RemainingButton text={remainingText(rest, hide)} onClick={() => setFitsOpen(true)} />}
        <FitsSheet open={fitsOpen && fitsOffered} target={n.visibleTarget} totals={day.totals} onClose={() => setFitsOpen(false)} onLogged={onLogged}
          onAddMeal={() => { setFitsOpen(false); onAddMeal() }} />
      </Section>
    )
  }
  if (n.targetBlocked) {
    return (
      <Card className="mt-6">
        <CardTitle>{tr('Cieľ chudnutie už nie je dostupný', 'The fat loss goal is no longer available')}</CardTitle>
        <Btn variant="secondary" className="mt-2" onClick={() => nav('/strava')}>{tr('Pozrieť', 'View')}</Btn>
      </Card>
    )
  }
  if (n.target) {
    return (
      <div className="mt-6">
        <RowList><ListRow wrap label={tr('Strava', 'Food')} value={n.visibleTarget ? `${tr('Cieľ na deň:', 'Daily target:')} ${perDayText(n.visibleTarget, settings.hideCalories)}` : tr('Najprv doplň profil', 'Complete your profile first')} onClick={() => nav('/strava')} /></RowList>
      </div>
    )
  }
  if (n.gates.module !== 'ok' || settings.nutritionPromoDismissed) return null
  return (
    <Section title={tr('Koľko jesť k tréningu?', 'How much to eat with your training?')}>
      <Muted>{tr('Nastav si cieľ a aplikácia ti vypočíta kalórie a bielkoviny na deň.', 'Set a goal and the app works out your calories and protein per day.')}</Muted>
      <div className="mt-3 flex flex-wrap gap-2">
        <Btn variant="secondary" className="flex-1" onClick={() => nav('/strava/nastavenie')}>{tr('Nastaviť cieľ', 'Set a goal')}</Btn>
        <Btn variant="ghost" onClick={() => void setSetting('nutritionPromoDismissed', true)}>{tr('Teraz nie', 'Not now')}</Btn>
      </div>
    </Section>
  )
}
