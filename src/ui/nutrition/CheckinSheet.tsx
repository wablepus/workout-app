// "Týždenné hodnotenie" (design doc 13, section 6.8): what happened in the week in a few rows, one sentence and at most one proposal,
// which the person confirms (the app proposes, the person decides). Every button saves the check-in with its decision. A sheet with a
// proposal saves nothing when it is closed another way (Zavrieť, the backdrop, the back gesture, Escape) and the card stays; a sheet
// whose only button is "Rozumiem" saves on every way of closing (there is nothing to decide). The protein for the new weight is
// applied only while its switch is on (off by default) and only with a pressed button. The data are read once when the sheet
// opens: a save changes them and must not change the sheet under the finger. A failed save of a button is said in the sheet; a
// failed save on closing is given to the host (`onFailed`), which shows it as a notice at the card of the check-in.
import { type ReactNode, useEffect, useState } from 'react'
import { useApp } from '../../app/context'
import { nav } from '../../app/router'
import { loadCheckinInput, saveCheckinWithUndo, undoCheckin } from '../../db/checkinRepo'
import { tr } from '../../core/i18n'
import { checkinText, evaluateCheckin, type CheckinInput, type CheckinResult } from '../../core/nutrition/checkin'
import { Btn, Muted, Notice, Sheet, Toggle } from '../kit'
import { checkinActions, checkinApplied, checkinRows, checkinSavedText, maintenanceChoice, PROTEIN_RECALC_DEFAULT, proposalNote, proteinRecalcText, type CheckinButton, type CheckinRow } from './checkinView'
import { errorText, undoneText } from './texts'
import { useBusy } from './useBusy'
import type { OfferUndo } from './useUndo'

/** The setup wizard with maintenance chosen in advance (the wizard reads the goal from the address). */
export const MAINTENANCE_SETUP = '/strava/nastavenie?cil=maintain'

export interface CheckinSheetProps { open: boolean; today: string; onClose: () => void; onSaved: OfferUndo; onFailed: (text: string) => void }

/**
 * Mounted only while open, so every opening evaluates the check-in afresh. `onSaved`: the message after a change of the target, with
 * its undo. `onFailed`: the sheet was closed and its save failed (the check-in stays due).
 */
export function CheckinSheet(p: CheckinSheetProps) {
  if (!p.open) return null
  return <CheckinBody {...p} />
}

type Loaded = { input: CheckinInput; result: CheckinResult } | 'failed' | null

/** The rows of the check-in: the label with its quiet note on the left, the value on one line on the right (also the sample in the walkthrough). */
export function CheckinRowList({ rows }: { rows: CheckinRow[] }) {
  return (
    <dl className="divide-y divide-line border-y border-line">
      {rows.map((row) => (
        <div key={row.label} className="flex items-baseline justify-between gap-x-3 py-2">
          <dt className="min-w-0 text-muted">
            {row.label}
            {row.note && <span className="block text-sm text-muted">{row.note}</span>}
          </dt>
          <dd className="shrink-0 whitespace-nowrap text-right font-medium tabular-nums">{row.value}</dd>
        </div>
      ))}
    </dl>
  )
}

const Block = ({ children }: { children: ReactNode }) => <div className="space-y-1 rounded-xl bg-well p-3">{children}</div>

function CheckinBody({ today, onClose, onSaved, onFailed }: CheckinSheetProps) {
  const { settings, rules, profile } = useApp()
  const [data, setData] = useState<Loaded>(null)
  const [protein, setProtein] = useState(PROTEIN_RECALC_DEFAULT) // the protein for the new weight: off until the person switches it on
  const [error, setError] = useState('')
  const { busy, run } = useBusy()
  useEffect(() => {
    let cancelled = false
    loadCheckinInput({ rules, profile, settings, today })
      .then((input) => { if (!cancelled) setData(input ? { input, result: evaluateCheckin(input) } : 'failed') })
      .catch(() => { if (!cancelled) setData('failed') })
    return () => { cancelled = true }
  }, [rules, profile, settings, today])

  const r = rules.nutrition
  const hide = settings.hideCalories
  const view = { hideCalories: hide, hideWeight: settings.hideWeight, mode: settings.nutritionMode }
  let content
  // closing in another way than a button: saves only a sheet without a decision (its only button is "Rozumiem")
  let dismiss = onClose
  if (data === null) content = <Muted>{tr('Načítava sa…', 'Loading…')}</Muted>
  else if (data === 'failed') {
    content = (
      <div className="space-y-3">
        <Notice tone="warn">{tr('Hodnotenie sa teraz nepodarilo pripraviť. Skús to o chvíľu znova.', 'The check-in could not be prepared just now. Try again in a moment.')}</Notice>
        <Btn size="lg" className="w-full" onClick={onClose}>{tr('Zavrieť', 'Close')}</Btn>
      </div>
    )
  } else {
    const { input, result } = data
    const t = input.target
    const rows = checkinRows({ result, target: t, planned: input.planned, hideCalories: hide, hideWeight: settings.hideWeight, mode: settings.nutritionMode, rules: r })
    const actions = checkinActions(result, t, hide)
    const maintenance = maintenanceChoice(result, t.goal)
    const proteinText = proteinRecalcText(result, t, r, settings.hideWeight)
    const store = (decision: CheckinButton['decision'], acceptProtein: boolean) =>
      saveCheckinWithUndo(result, { today: input.today, decision, acceptProtein, target: t, rules: r, body: input.body })
    /** A button of the sheet: saves the check-in with its decision (and the protein when switched on), then closes. */
    const confirm = (b: CheckinButton) => void run(async () => {
      const applied = checkinApplied(b, protein, result)
      const { undo } = await store(applied.decision, applied.acceptProtein)
      const text = checkinSavedText({ result, target: t, ...applied, hideCalories: hide })
      onClose()
      // the target changed: the usual "Vrátiť" puts the target back and the check-in is due again
      if (text) onSaved(text, () => undoCheckin(undo), undoneText(tr('zmena cieľa', 'target change')))
    }, (e) => setError(errorText(e)))
    if (!actions.proposal) {
      // nothing to decide: closing counts as "Rozumiem" (without the protein, which only a pressed button applies)
      dismiss = () => void run(async () => {
        await store(undefined, false)
        onClose()
      }, (e) => { onClose(); onFailed(errorText(e)) })
    }
    /**
     * Saves the check-in (a proposal counts as not accepted, the wizard recalculates protein too) and opens the setup with
     * maintenance chosen; the new goal is saved only there, by the person. Replaces the history entry of the sheet.
     */
    const toMaintenance = () => void run(async () => {
      await store(actions.proposal ? 'declined' : undefined, false)
      nav(MAINTENANCE_SETUP, true)
      onClose()
    }, (e) => setError(errorText(e)))
    const maintenanceBtn = <Btn variant="ghost" className="-ml-4" disabled={busy} onClick={toMaintenance}>{tr('Prejsť na udržiavanie', 'Switch to maintenance')}</Btn>

    content = (
      <div className="space-y-4">
        <CheckinRowList rows={rows} />
        <p className="text-base font-medium">{checkinText(result, t, view, r)}</p>
        {proteinText && (
          <Block>
            <p className="text-sm">{proteinText}</p>
            <Toggle label={tr('Upraviť bielkoviny', 'Adjust protein')} hint={tr('Uplatní sa, keď hodnotenie potvrdíš tlačidlom nižšie.', 'Applies when you confirm the check-in with a button below.')} checked={protein} onChange={setProtein} />
          </Block>
        )}
        {maintenance === 'offer' && (
          <Block>
            <p className="text-sm">{tr('Chudneš už dlhšie alebo ti stoja hlavné cviky. Ak chceš, prejdi na nejaký čas na udržiavanie. Je to tvoja voľba.', 'You have been losing weight for a while, or your main exercises have stalled. If you like, switch to maintenance for some time. It is your choice.')}</p>
            {maintenanceBtn}
          </Block>
        )}
        {maintenance === 'floor' && maintenanceBtn}
        {error && <Notice tone="danger">{error}</Notice>}
        <div className="space-y-2">
          {actions.proposal && <Muted>{proposalNote(result, t, r)}</Muted>}
          <Btn size="lg" className="w-full" disabled={busy} onClick={() => confirm(actions.primary)}>{actions.primary.label}</Btn>
          {actions.secondary && <Btn size="lg" variant="secondary" className="w-full" disabled={busy} onClick={() => confirm(actions.secondary as CheckinButton)}>{actions.secondary.label}</Btn>}
        </div>
      </div>
    )
  }

  return <Sheet open area="food" onClose={dismiss} title={tr('Týždenné hodnotenie', 'Weekly check-in')}>{content}</Sheet>
}
