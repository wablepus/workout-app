// Texts and cards of the safety gates and of the incomplete profile, shared by Strava, its settings and the weight screen.
import { nav } from '../../app/router'
import { tr } from '../../core/i18n'
import { Btn, Card, CardTitle } from '../kit'

export const UNDER18_TEXT = tr('Výpočty cieľov a sledovanie hmotnosti sú určené dospelým. V období rastu sa o strave poraď s rodičmi a lekárom.', 'Target calculations and weight tracking are meant for adults. While you are still growing, talk about food with your parents and a doctor.')
export const PREGNANCY_TEXT = tr('V tehotenstve a pri dojčení aplikácia ciele ani deficit nepočíta. O strave sa poraď s lekárom alebo pôrodnou asistentkou.', 'During pregnancy and breastfeeding the app does not calculate targets or a deficit. Talk about food with a doctor or a midwife.')


/** Card shown while the profile lacks something the calculation needs. */
export function ProfileIncompleteCard() {
  return (
    <Card className="space-y-2">
      <CardTitle>{tr('Najprv doplň profil', 'Complete your profile first')}</CardTitle>
      <p>{tr('Na výpočet aplikácia potrebuje pohlavie, vek, výšku a hmotnosť.', 'For the calculation the app needs your sex, age, height and weight.')}</p>
      <Btn size="lg" className="w-full" onClick={() => nav('/settings/profil')}>{tr('Doplniť profil', 'Complete profile')}</Btn>
    </Card>
  )
}
