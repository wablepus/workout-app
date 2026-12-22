// Texts and cards of the safety gates and of the incomplete profile, shared by Strava, its settings and the weight screen.
import { nav } from '../../app/router'
import { Btn, Card, CardTitle } from '../kit'

export const UNDER18_TEXT = 'Výpočty cieľov a sledovanie hmotnosti sú určené dospelým. V období rastu sa o strave poraď s rodičmi a lekárom.'
export const PREGNANCY_TEXT = 'V tehotenstve a pri dojčení aplikácia ciele ani deficit nepočíta. O strave sa poraď s lekárom alebo pôrodnou asistentkou.'


/** Card shown while the profile lacks something the calculation needs. */
export function ProfileIncompleteCard() {
  return (
    <Card className="space-y-2">
      <CardTitle>Najprv doplň profil</CardTitle>
      <p>Na výpočet aplikácia potrebuje pohlavie, vek, výšku a hmotnosť.</p>
      <Btn size="lg" className="w-full" onClick={() => nav('/settings/profil')}>Doplniť profil</Btn>
    </Card>
  )
}
