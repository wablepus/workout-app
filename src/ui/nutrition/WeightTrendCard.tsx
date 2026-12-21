// Weight trend: the 7-day average, the weekly rate against the band of the goal and a small chart (design doc 13, section 6.4).
// A single weigh-in is never judged; the rate appears once there are weigh-ins over at least 3 weeks.
import { useApp } from '../../app/context'
import { nav } from '../../app/router'
import { lastEnergyChange } from '../../core/nutrition/targets'
import { avg7, rateSentence, rateStatus, weeklyRate, type WeighIn } from '../../core/nutrition/trend'
import type { NutritionTarget } from '../../core/nutrition/types'
import { count, daysBetween, fmtNum } from '../../core/text'
import { Card, CardTitle, Muted, Notice } from '../kit'
import type { NutritionState } from './useNutrition'
import { WeightChart } from './WeightChart'
import { WeightQuickAdd } from './WeightQuickAdd'
import { fmtAvgWeight, fmtDayMonth, fmtWeight, hiddenWeightText, noRateText, rateLine } from './texts'

/** Row at the bottom of a card that opens another screen (the whole row is the tap target). */
export function CardLink({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="-mx-4 -mb-4 mt-3 flex min-h-12 w-[calc(100%+2rem)] items-center justify-between gap-2 rounded-b-2xl border-t border-slate-200 px-4 py-2 text-left font-medium text-sky-700 active:bg-slate-100 dark:border-slate-800 dark:text-sky-300 dark:active:bg-slate-800">
      <span className="min-w-0">{label}</span><span aria-hidden="true" className="text-xl">›</span>
    </button>
  )
}

/** The average, the rate and the notes under them (the values are visible: the caller checks hideWeight). */
export function TrendSummary({ weighIns, target, targets, today }: { weighIns: WeighIn[]; target: NutritionTarget | null; targets: NutritionTarget[]; today: string }) {
  const { rules } = useApp()
  const r = rules.nutrition
  const t = r.trend
  const avg = avg7(weighIns, today, t)
  const rate = weeklyRate(weighIns, today, t)
  const last = weighIns.reduce<WeighIn | null>((m, e) => (!m || e.date > m.date ? e : m), null)
  const goal = target ? r.goals[target.goal] : null
  const change = target ? lastEnergyChange(targets) : null
  const settling = change != null && daysBetween(change, today) < t.excludeDaysAfterEnergyChange + t.rateMinSpanDays
  if (!last) return null
  return (
    <div className="space-y-2">
      {avg ? (
        <div>
          <div className="text-sm text-slate-500 dark:text-slate-400">Priemer za {t.averageDays} dní{avg.lowPrecision ? ` (priemer z ${count(avg.n, 'váženia', 'vážení', 'vážení')}, menej presný)` : ''}</div>
          <div className="text-2xl font-bold tabular-nums">{fmtAvgWeight(avg.kg)}</div>
        </div>
      ) : (
        <div>
          <div className="text-sm text-slate-500 dark:text-slate-400">Posledné váženie ({fmtDayMonth(last.date)})</div>
          <div className="text-2xl font-bold tabular-nums">{fmtWeight(last.kg)}</div>
          <Muted>Priemer za {t.averageDays} dní ukážem, keď sa za {t.averageDays} dní odvážiš aspoň {t.minWeighInsLowPrecision}-krát.</Muted>
        </div>
      )}
      <Muted>Výkyv o 0,5 až 1 kg zo dňa na deň je bežný a neznamená tuk ani sval.</Muted>
      {rate ? (
        <div className="space-y-1">
          {target && goal && <p className="font-medium">{rateSentence(target.goal, rateStatus(rate.pctPerWeek, goal.rateBandPct), rate.pctPerWeek)}</p>}
          <p className="text-sm">{rateLine(rate, goal ? goal.rateBandPct : null, rate.to.kg)}</p>
          {target?.goal === 'lose' && goal?.warnRatePct != null && rate.pctPerWeek < goal.warnRatePct && (
            <Notice tone="warn">Hmotnosť klesá o viac než {fmtNum(Math.abs(goal.warnRatePct))} % týždenne. Zváž vyšší príjem.</Notice>
          )}
          {settling && <Muted>Tempo ešte zahŕňa obdobie krátko po nastavení alebo zmene cieľa, keď hmotnosť kolíše viac. Ber ho s rezervou.</Muted>}
        </div>
      ) : (
        <Muted>{noRateText(t.rateMinSpanDays)}</Muted>
      )}
    </div>
  )
}

/**
 * Card on the nutrition screen: the weigh-in field, the average, the rate, a small chart of 4 weeks and the row to the weight screen.
 * `n`: the state the screen already loaded (one live read per screen); nothing is shown while it loads.
 * `quickAdd`: the weigh-in field at the top of the card ('primary' when it is the main button of the screen), or null for none.
 */
export function WeightTrendCard({ n, quickAdd }: { n: NutritionState; quickAdd: 'primary' | 'secondary' | null }) {
  const { settings, rules } = useApp()
  if (n.loading) return null
  const goalTarget = n.visibleTarget
  return (
    <Card>
      <CardTitle className="mb-2">Hmotnosť</CardTitle>
      {quickAdd && <div className="mb-3"><WeightQuickAdd primary={quickAdd === 'primary'} label="Dnešná hmotnosť v kg" /></div>}
      {settings.hideWeight ? (
        <Notice>{hiddenWeightText(settings.nutritionSafety?.edHistory ?? false)}</Notice>
      ) : n.weighIns.length ? (
        <div className="space-y-3">
          <TrendSummary weighIns={n.weighIns} target={goalTarget} targets={n.targets} today={n.today} />
          <WeightChart entries={n.weighIns} alpha={rules.nutrition.trend.ewmaAlpha} days={28} />
        </div>
      ) : (
        <Muted>Zatiaľ žiadne váženie. Zapíš prvé a o pár dní tu uvidíš trend.</Muted>
      )}
      <CardLink label={n.weighIns.length ? 'Trend a história' : 'Zapísať prvé váženie'} onClick={() => nav('/hmotnost')} />
    </Card>
  )
}
