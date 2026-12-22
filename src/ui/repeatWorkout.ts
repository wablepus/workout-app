// "Zopakovať tréning" from Today and from the history (F-2): loads the finished workout, builds the same plan with today's
// prescriptions (core/repeat.ts) and opens it in the preview as a draft.
import { nav } from '../app/router'
import type { AppCtx } from '../app/context'
import { UserError } from '../core/errors'
import { repeatPlan } from '../core/repeat'
import { db } from '../db/db'
import { loadExerciseStates, loadHistory } from '../db/repo'
import { openDraft, readLast, sensitiveToday } from './generateStore'

export async function repeatWorkout(sessionId: string, app: Pick<AppCtx, 'exercises' | 'rules' | 'locations' | 'limitations' | 'prefs'>): Promise<void> {
  const session = await db.workoutSessions.get(sessionId)
  if (!session) throw new UserError('Tréning sa nenašiel. Zlož si nový v záložke Tréning.')
  const location = app.locations.find((l) => l.id === session.locationId)
  if (!location) throw new UserError('Miesto tohto tréningu je archivované, tréning sa tam zopakovať nedá. Zlož si nový v záložke Tréning.')
  const [items, sets, states, history] = await Promise.all([
    db.sessionExercises.where('sessionId').equals(sessionId).toArray(), db.setLogs.where('sessionId').equals(sessionId).toArray(), loadExerciseStates(), loadHistory(),
  ])
  openDraft(repeatPlan({ session, items, sets, exercises: app.exercises, rules: app.rules, location, limitations: app.limitations, prefs: app.prefs, states, history, sensitiveWrist: sensitiveToday(readLast()) }))
  nav('/generate')
}
