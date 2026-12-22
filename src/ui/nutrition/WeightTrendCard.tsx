// Weight trend: the 7-day average, the weekly rate against the band of the goal and a small chart (design doc 13, section 6.4).
// A single weigh-in is never judged; the rate appears once there are weigh-ins over at least 3 weeks.
import { useApp } from '../../app/context'
import { nav } from '../../app/router'
import { lastEnergyChange } from '../../core/nutrition/targets'
import { avg7, rateSentence, rateStatus, weeklyRate, type WeighIn } from '../../core/nutrition/trend'
import type { NutritionTarget } from '../../core/nutrition/types'
import { count, daysBetween, fmtNum, fmtSigned } from '../../core/text'
import { HelpButton, ListRow, Muted, Notice } from '../kit'
import { RowList, Section } from '../Section'
import type { NutritionState } from './useNutrition'
import { WeightChart } from './WeightChart'
import { WeightQuickAdd } from './WeightQuickAdd'
import { fmtAvgWeight, fmtDayMonth, fmtWeight, hiddenWeightText, noRateText, rateLine } from './texts'

/** One number of the trend with its label above it. */
const TrendNumber = ({ label, value }: { label: string; value: string }) => (
  <div>
    <div className="text-sm text-muted">{label}</div>
    <div className="text-2xl font-bold tabular-nums">{value}</div>
  </div>
)

/** The average and the weekly rate as numbers, one sentence under them and the rest behind a "?" (the values are visible: the caller checks hideWeight). */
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
  const verdict = rate && target && goal ? rateSentence(target.goal, rateStatus(rate.pctPerWeek, goal.rateBandPct), rate.pctPerWeek) : null
  const sentence = !avg ? `Priemer za ${t.averageDays} dní aplikácia ukáže, keď sa za ${t.averageDays} dní odvážiš aspoň ${t.minWeighInsLowPrecision}-krát.`
    : !rate ? noRateText(t.rateMinSpanDays)
    : settling ? 'Tempo zatiaľ ber s rezervou, cieľ je čerstvo nastavený alebo zmenený.' : verdict
  return (
    <div className="space-y-2">
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 flex-wrap gap-x-6 gap-y-2">
          {avg
            ? <TrendNumber label={`Priemer za ${t.averageDays} dní${avg.lowPrecision ? ', menej presný' : ''}`} value={fmtAvgWeight(avg.kg)} />
            : <TrendNumber label={`Posledné váženie (${fmtDayMonth(last.date)})`} value={fmtWeight(last.kg)} />}
          {rate && <TrendNumber label="Tempo týždenne" value={`${fmtSigned(rate.kgPerWeek, 1)} kg`} />}
        </div>
        <HelpButton title="Ako čítať trend" label="Ako čítať trend hmotnosti">
          <p>Výkyv o 0,5 až 1 kg zo dňa na deň je bežný a neznamená tuk ani sval.</p>
          {avg && <p>Priemer za {t.averageDays} dní je z {count(avg.n, 'váženia', 'vážení', 'vážení')}{avg.lowPrecision ? ', preto je menej presný' : ''}.</p>}
          {rate ? <p>{rateLine(rate, goal ? goal.rateBandPct : null, rate.to.kg)}</p> : <p>{noRateText(t.rateMinSpanDays)}</p>}
          {rate && settling && <p>{verdict ? `${verdict} ` : ''}Tempo ešte zahŕňa obdobie krátko po nastavení alebo zmene cieľa, keď hmotnosť kolíše viac. Ber ho s rezervou.</p>}
        </HelpButton>
      </div>
      {sentence && <p className="text-sm text-ink">{sentence}</p>}
      {rate && target?.goal === 'lose' && goal?.warnRatePct != null && rate.pctPerWeek < goal.warnRatePct && (
        <Notice tone="warn">Hmotnosť klesá o viac než {fmtNum(Math.abs(goal.warnRatePct))} % týždenne. Zváž vyšší príjem.</Notice>
      )}
    </div>
  )
}

/**
 * Section of the nutrition screen: the weigh-in field, the average, the rate, a small chart of 4 weeks and the row to the weight screen.
 * `n`: the state the screen already loaded (one live read per screen); nothing is shown while it loads.
 * `quickAdd`: the weigh-in field at the top of the section ('primary' when it is the main button of the screen), or null for none.
 */
export function WeightTrendCard({ n, quickAdd }: { n: NutritionState; quickAdd: 'primary' | 'secondary' | null }) {
  const { settings, rules } = useApp()
  if (n.loading) return null
  const goalTarget = n.visibleTarget
  return (
    <Section title="Hmotnosť">
      {quickAdd && <div className="mb-3"><WeightQuickAdd primary={quickAdd === 'primary'} label="Dnešná hmotnosť v kg" /></div>}
      {settings.hideWeight ? (
        <Notice>{hiddenWeightText(settings.nutritionSafety?.edHistory ?? false)}</Notice>
      ) : n.weighIns.length ? (
        <div className="space-y-3">
          <TrendSummary weighIns={n.weighIns} target={goalTarget} targets={n.targets} today={n.today} />
          <WeightChart entries={n.weighIns} alpha={rules.nutrition.trend.ewmaAlpha} days={28} />
        </div>
      ) : (
        <Muted>Zapíš prvé váženie a o pár dní tu uvidíš trend.</Muted>
      )}
      <div className="mt-3"><RowList><ListRow label={n.weighIns.length ? 'Trend a história' : 'Zapísať prvé váženie'} onClick={() => nav('/hmotnost')} /></RowList></div>
    </Section>
  )
}
