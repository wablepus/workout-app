// The safety questions (design doc 13, section 6.3): the same switches in the setup and in the settings.
import { Card, CardTitle, Muted, Notice, Toggle } from '../kit'

export const HIDE_WEIGHT_HINT = 'Váženia sa dajú zapisovať, čísla a graf sa neukážu.'

export interface SafetyValue { pregnancy: boolean; edHistory: boolean }

/** Warning about illnesses and medication (R07), shown at the setup. */
export const MEDICAL_NOTICE = 'Ak máš ochorenie (napríklad obličiek alebo cukrovku) alebo užívaš lieky, porovnaj si cieľ s lekárom.'

/**
 * `consequences`: a sentence under a switched-on question saying what it changes (settings, where the answer applies at once).
 * `caloriesHidden`: the real hideCalories value, so the sentence stays true after the person chose to show the calories again.
 * `hideWeightOffer`: the setup offers to hide the weight too under a yes to the eating disorder question (off by default).
 */
export function SafetyQuestions({ sex, value, onChange, consequences, caloriesHidden = true, hideWeightOffer }: { sex: 'male' | 'female' | null; value: SafetyValue; onChange: (v: SafetyValue) => void; consequences?: boolean; caloriesHidden?: boolean; hideWeightOffer?: { checked: boolean; onChange: (v: boolean) => void } }) {
  const female = sex === 'female'
  // the form of the verb follows the profile; while the profile does not say, the label fixes no gender
  const edLabel = sex ? `Mám alebo som ${female ? 'mala' : 'mal'} poruchu príjmu potravy` : 'Porucha príjmu potravy, teraz alebo v minulosti'
  return (
    <Card className="space-y-1">
      <CardTitle>Pre tvoju bezpečnosť</CardTitle>
      <Muted>Odpovede ostávajú len v tomto telefóne. Podľa nich aplikácia skryje to, čo by ti mohlo uškodiť.</Muted>
      {female && <Toggle label="Som tehotná alebo dojčím" checked={value.pregnancy} onChange={(v) => onChange({ ...value, pregnancy: v })} />}
      {female && consequences && value.pregnancy && <Notice>Aplikácia nepočíta ciele ani deficit. O strave sa poraď s lekárom alebo pôrodnou asistentkou.</Notice>}
      <Toggle label={edLabel} hint="Napríklad anorexia, bulímia alebo záchvatové prejedanie." checked={value.edHistory} onChange={(v) => onChange({ ...value, edHistory: v })} />
      {value.edHistory && hideWeightOffer && <div className="pl-4"><Toggle label="Skryť aj hmotnosť" hint={HIDE_WEIGHT_HINT} checked={hideWeightOffer.checked} onChange={hideWeightOffer.onChange} /></div>}
      {consequences && value.edHistory && (
        <Notice>
          {caloriesHidden
            ? 'Kalórie sú skryté a cieľ chudnutie nie je dostupný. Hmotnosť môžeš skryť v časti Zobrazenie.'
            : 'Cieľ chudnutie nie je dostupný. Kalórie máš zobrazené; skryť ich môžeš vyššie v časti Zobrazenie.'} Zváž aj podporu odborníka.
        </Notice>
      )}
    </Card>
  )
}
