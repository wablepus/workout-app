// The safety questions (design doc 13, section 6.3): the same switches in the setup and in the settings.
import { tr } from '../../core/i18n'
import { Card, CardTitle, Muted, Notice, Toggle } from '../kit'

export const HIDE_WEIGHT_HINT = tr('Váženia sa dajú zapisovať, čísla a graf sa neukážu.', 'You can still log weigh-ins; the numbers and the chart are not shown.')

export interface SafetyValue { pregnancy: boolean; edHistory: boolean }

/** Warning about illnesses and medication (R07), shown at the setup. */
export const MEDICAL_NOTICE = tr('Ak máš ochorenie (napríklad obličiek alebo cukrovku) alebo užívaš lieky, porovnaj si cieľ s lekárom.', 'If you have a medical condition (for example kidney disease or diabetes) or take medication, check your target with a doctor.')

/**
 * `consequences`: a sentence under a switched-on question saying what it changes (settings, where the answer applies at once).
 * `caloriesHidden`: the real hideCalories value, so the sentence stays true after the person chose to show the calories again.
 * `hideWeightOffer`: the setup offers to hide the weight too under a yes to the eating disorder question (off by default).
 */
export function SafetyQuestions({ sex, value, onChange, consequences, caloriesHidden = true, hideWeightOffer }: { sex: 'male' | 'female' | null; value: SafetyValue; onChange: (v: SafetyValue) => void; consequences?: boolean; caloriesHidden?: boolean; hideWeightOffer?: { checked: boolean; onChange: (v: boolean) => void } }) {
  const female = sex === 'female'
  // the form of the verb follows the profile; while the profile does not say, the label fixes no gender
  const edLabel = sex
    ? tr(`Mám alebo som ${female ? 'mala' : 'mal'} poruchu príjmu potravy`, 'I have or have had an eating disorder')
    : tr('Porucha príjmu potravy, teraz alebo v minulosti', 'An eating disorder, now or in the past')
  return (
    <Card className="space-y-1">
      <CardTitle>{tr('Pre tvoju bezpečnosť', 'For your safety')}</CardTitle>
      <Muted>{tr('Odpovede ostávajú len v tomto telefóne. Podľa nich aplikácia skryje to, čo by ti mohlo uškodiť.', 'Your answers stay only on this phone. Based on them the app hides what could harm you.')}</Muted>
      {female && <Toggle label={tr('Som tehotná alebo dojčím', 'I am pregnant or breastfeeding')} checked={value.pregnancy} onChange={(v) => onChange({ ...value, pregnancy: v })} />}
      {female && consequences && value.pregnancy && <Notice>{tr('Aplikácia nepočíta ciele ani deficit. O strave sa poraď s lekárom alebo pôrodnou asistentkou.', 'The app does not calculate targets or a deficit. Talk about food with a doctor or a midwife.')}</Notice>}
      <Toggle label={edLabel} hint={tr('Napríklad anorexia, bulímia alebo záchvatové prejedanie.', 'For example anorexia, bulimia or binge eating.')} checked={value.edHistory} onChange={(v) => onChange({ ...value, edHistory: v })} />
      {value.edHistory && hideWeightOffer && <div className="pl-4"><Toggle label={tr('Skryť aj hmotnosť', 'Hide weight too')} hint={HIDE_WEIGHT_HINT} checked={hideWeightOffer.checked} onChange={hideWeightOffer.onChange} /></div>}
      {consequences && value.edHistory && (
        <Notice>
          {caloriesHidden
            ? tr('Kalórie sú skryté a cieľ chudnutie nie je dostupný. Hmotnosť môžeš skryť v časti Zobrazenie.', 'Calories are hidden and the fat loss goal is not available. You can hide your weight in the Display section.')
            : tr('Cieľ chudnutie nie je dostupný. Kalórie máš zobrazené; skryť ich môžeš vyššie v časti Zobrazenie.', 'The fat loss goal is not available. Calories are shown; you can hide them above in the Display section.')} {tr('Zváž aj podporu odborníka.', 'Consider getting support from a professional too.')}
        </Notice>
      )}
    </Card>
  )
}
