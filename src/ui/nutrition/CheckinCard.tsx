// The weekly check-in on the screens (design doc 13, section 6.8): the card "Týždenné hodnotenie je pripravené" (on Today above the
// nutrition card, on Strava above the day), shown only while the check-in is due, the module is on and the target may be shown;
// "Pozrieť" opens the sheet. After a save the card is gone until the next week. The first steps open the same sheet.
import { type ReactNode, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useApp } from '../../app/context'
import { db } from '../../db/db'
import { lastCheckin } from '../../db/checkinRepo'
import { checkinDue } from '../../core/nutrition/checkin'
import { Btn, Card, CardTitle, Muted } from '../kit'
import { CheckinSheet } from './CheckinSheet'
import { nextCheckinDate } from './checkinView'
import type { NutritionState } from './useNutrition'

/** The main button of the screen stays where it is (the workout on Today, "+ Jedlo" on Strava): "Pozrieť" is secondary. */
export function CheckinCard({ onOpen }: { onOpen: () => void }) {
  return (
    <Card>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="min-w-0 flex-1">
          <CardTitle>Týždenné hodnotenie je pripravené</CardTitle>
          <Muted>Zaberie asi minútu.</Muted>
        </div>
        <Btn variant="secondary" onClick={onOpen}>Pozrieť</Btn>
      </div>
    </Card>
  )
}

export interface CheckinEntry {
  /** the stored check-ins are not read yet (the first steps wait, so no step flashes as open) */
  loading: boolean
  /** the check-in is due now (the card is shown) */
  due: boolean
  /** stored check-ins (the first steps) */
  count: number
  /** the first day the check-in comes, while it is not due yet (null without a target) */
  next: string | null
  open: () => void
  /** the card while due, else null; the host places it */
  card: ReactNode
  /** the sheet; the host renders it once */
  sheet: ReactNode
}

/** One check-in per screen: its due state, the card and the sheet. `onSaved`: the host's message bar (a change of the target). */
export function useCheckin(n: NutritionState, onSaved: (text: string) => void): CheckinEntry {
  const { settings, rules } = useApp()
  const [isOpen, setOpen] = useState(false)
  const q = useLiveQuery(async () => ({ count: await db.checkins.count(), last: (await lastCheckin())?.date ?? null }), [], null)
  const c = rules.nutrition.checkin
  const shown = !n.loading && settings.nutritionEnabled && !!n.visibleTarget && !!q
  const args = {
    today: n.today, weekday: settings.checkinWeekday, lastCheckinDate: q?.last ?? null, firstTargetDate: n.targets[0]?.validFrom ?? null,
    minDaysWithTarget: c.minDaysWithTarget, minDaysBetweenCheckins: c.minDaysBetweenCheckins,
  }
  const due = shown && checkinDue(args)
  const open = () => setOpen(true)
  return {
    loading: !q, due, count: q?.count ?? 0, next: shown && !due ? nextCheckinDate(args) : null, open,
    card: due ? <CheckinCard onOpen={open} /> : null,
    sheet: <CheckinSheet open={isOpen && shown} today={n.today} onClose={() => setOpen(false)} onSaved={onSaved} />,
  }
}
