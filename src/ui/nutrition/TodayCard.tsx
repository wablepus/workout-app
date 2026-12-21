// Nutrition card on Today, right after "Tento týždeň": an invitation without a target, otherwise a link to Strava with the target.
// With food logging on (modes 'full' and 'light') it is "Strava dnes": the two bars, what remains and "+ Jedlo" (design doc 13, section 6.7).
// Once something is logged, what remains opens "Čo sa ešte zmestí" (not with hidden calories nor with an unknown energy of the day).
// The main button of Today stays with the workout, so the invitation and "+ Jedlo" use a secondary button.
import { useState } from 'react'
import { useApp } from '../../app/context'
import { nav } from '../../app/router'
import { setSetting } from '../../db/db'
import { remaining, remainingText } from '../../core/nutrition/intake'
import { Btn, Card, CardTitle, Muted } from '../kit'
import { FitsSheet, RemainingButton } from './FitsSheet'
import { IntakeBars } from './IntakeBars'
import { perDayText } from './texts'
import { useDay } from './useDay'
import type { NutritionState } from './useNutrition'
import type { OfferUndo } from './useUndo'

/** `onAddMeal`: opens the add sheet on Today (the screen renders it); `onLogged`: the "Späť" bar of Today. */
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
    const chevron = <span aria-hidden="true" className="shrink-0 text-2xl text-slate-400 dark:text-slate-500">›</span>
    return (
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle>Strava dnes</CardTitle>
          <Btn variant="secondary" size="sm" onClick={onAddMeal}>+ Jedlo</Btn>
        </div>
        {/* the bars are the link to the day on Strava; what remains is its own button when it opens "Čo sa ešte zmestí" */}
        <button type="button"
          className={`-mx-4 mt-2 block w-[calc(100%+2rem)] px-4 pt-1 text-left active:bg-slate-100 dark:active:bg-slate-800 ${fitsOffered ? 'pb-3' : '-mb-4 rounded-b-2xl pb-4'}`} onClick={() => nav('/strava')}>
          <IntakeBars totals={day.totals} target={n.visibleTarget} hideCalories={hide} />
          {!fitsOffered && (
            <span className="mt-3 flex items-center gap-2">
              <span className="min-w-0 flex-1 text-sm font-medium">{day.loading ? '' : logged ? remainingText(rest, hide) : 'Dnes zatiaľ nič zapísané.'}</span>
              {chevron}
            </span>
          )}
        </button>
        {fitsOffered && <RemainingButton text={remainingText(rest, hide)} onClick={() => setFitsOpen(true)} />}
        <FitsSheet open={fitsOpen && fitsOffered} target={n.visibleTarget} totals={day.totals} onClose={() => setFitsOpen(false)} onLogged={onLogged}
          onAddMeal={() => { setFitsOpen(false); onAddMeal() }} />
      </Card>
    )
  }
  if (n.target) {
    return (
      // the whole card is the link (as the "Posledný tréning" card)
      <button type="button" className="flex w-full items-center gap-3 rounded-2xl bg-white p-4 text-left shadow-sm ring-1 ring-slate-200 active:bg-slate-100 dark:bg-slate-900 dark:ring-slate-800 dark:active:bg-slate-800" onClick={() => nav('/strava')}>
        <span className="min-w-0 flex-1">
          <span className="block text-base font-semibold leading-snug">Strava</span>
          <span className="block text-sm text-slate-600 dark:text-slate-300">{n.visibleTarget ? `Cieľ na deň: ${perDayText(n.visibleTarget, settings.hideCalories)}` : n.targetBlocked ? 'Cieľ chudnutie už nie je dostupný' : 'Najprv doplň profil'}</span>
        </span>
        <span aria-hidden="true" className="shrink-0 text-2xl text-slate-400 dark:text-slate-500">›</span>
      </button>
    )
  }
  if (n.gates.module !== 'ok' || settings.nutritionPromoDismissed) return null
  return (
    <Card>
      <CardTitle>Koľko jesť k tréningu?</CardTitle>
      <Muted className="mt-1">Nastav si cieľ a aplikácia ti vypočíta kalórie a bielkoviny na deň.</Muted>
      <div className="mt-3 flex flex-wrap gap-2">
        <Btn variant="secondary" className="flex-1" onClick={() => nav('/strava/nastavenie')}>Nastaviť cieľ</Btn>
        <Btn variant="ghost" onClick={() => void setSetting('nutritionPromoDismissed', true)}>Teraz nie</Btn>
      </div>
    </Card>
  )
}
