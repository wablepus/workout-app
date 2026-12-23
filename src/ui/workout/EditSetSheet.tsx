// Sheet to correct a logged set, the same during the workout and in the history (F-12). The fields come in the order of the set
// table: the weight (the ones around the logged one first, expandable to all), the reps or the hold, the reserve; a two-step
// delete at the bottom.
import { useState } from 'react'
import { tr } from '../../core/i18n'
import { fmtKg, fmtRir, noLoadText } from '../../core/text'
import { nearbyOptions } from '../../core/weights'
import type { SetLog } from '../../core/types'
import { Btn, Chip, DangerAction, Muted, Sheet, Stepper } from '../kit'

export const RIR_LABEL = tr('Rezerva: koľko opakovaní by ešte išlo', 'Reserve: how many more reps you could do')
export const Label = ({ children }: { children: string }) => <div className="mb-1 text-sm font-medium text-muted">{children}</div>
const REPS_MIN = 1 // a set has at least one repetition
const REPS_MAX = 100
const EDIT_WEIGHT_RADIUS = 4 // weights around the logged one first (3 rows of 3)

export type SetPatch = Pick<SetLog, 'loadKg' | 'reps' | 'holdSec' | 'rir'>

interface Props {
  /** the set being edited; null = closed */
  set: SetLog | null
  onClose: () => void
  /** weights offered (null = without load); empty = the weight is not edited */
  options: (number | null)[]
  weightLabel: string
  /** name of the no-load option; "Bez záťaže" unless the caller knows better ("Bez batohu") */
  noLoadLabel?: string
  busy?: boolean
  /** a line under the inputs, e.g. that the history is recomputed */
  hint?: string
  onSave: (v: SetPatch) => void
  onDelete: () => void
}

export function EditSetSheet({ set, onClose, ...rest }: Props) {
  return (
    <Sheet open={!!set} onClose={onClose} title={set ? tr(`Upraviť sériu ${set.setIndex}`, `Edit set ${set.setIndex}`) : tr('Upraviť sériu', 'Edit set')}>
      {set && <EditSetForm key={set.id} set={set} {...rest} />}
    </Sheet>
  )
}

function EditSetForm({ set, options, weightLabel, noLoadLabel = noLoadText(), busy, hint, onSave, onDelete }: Omit<Props, 'onClose' | 'set'> & { set: SetLog }) {
  const [v, setV] = useState<SetPatch>({ loadKg: set.loadKg, reps: set.reps, holdSec: set.holdSec, rir: set.rir })
  const [all, setAll] = useState(false)
  const [deleteAsk, setDeleteAsk] = useState(false) // while asking about the delete, only the question is shown
  // a logged weight the location no longer has stays selectable
  const opts = set.loadKg != null && options.length > 0 && !options.includes(set.loadKg) ? [...options, set.loadKg].sort((a, b) => (a ?? -1) - (b ?? -1)) : options
  return (
    <>
      {!deleteAsk && <div className="space-y-4">
        {v.reps != null && opts.length > 0 && (
          <div>
            <Label>{weightLabel}</Label>
            {/* the words of the no-load option may wrap inside their chip at a large text size */}
            <div className="grid grid-cols-3 gap-2">{(all ? opts : nearbyOptions(opts, v.loadKg, EDIT_WEIGHT_RADIUS)).map((w) => <Chip key={String(w)} active={v.loadKg === w} dense onClick={() => setV({ ...v, loadKg: w })}>{w == null ? <span className="block whitespace-normal leading-tight">{noLoadLabel}</span> : fmtKg(w)}</Chip>)}</div>
            {!all && opts.length > EDIT_WEIGHT_RADIUS * 2 + 1 && <Btn variant="ghost" size="sm" className="mt-1 w-full" onClick={() => setAll(true)}>{tr(`Všetky váhy (${opts.length})`, `All weights (${opts.length})`)}</Btn>}
          </div>
        )}
        {v.reps != null && <div><Label>{tr('Opakovania', 'Reps')}</Label><Stepper label={tr('Opakovania', 'Reps')} value={v.reps} onChange={(reps) => setV({ ...v, reps })} min={REPS_MIN} max={REPS_MAX} /></div>}
        {v.holdSec != null && <div><Label>{tr('Výdrž', 'Hold')}</Label><Stepper label={tr('Výdrž', 'Hold')} value={v.holdSec} onChange={(holdSec) => setV({ ...v, holdSec })} step={5} min={1} max={600} format={(x) => `${x} s`} /></div>}
        {v.reps != null && (
          <div>
            <Label>{RIR_LABEL}</Label>
            <div className="grid grid-cols-5 gap-2" role="group" aria-label={tr('Rezerva opakovaní', 'Reps in reserve')}>{[0, 1, 2, 3, 4].map((r) => <Chip key={r} active={v.rir === r} onClick={() => setV({ ...v, rir: v.rir === r ? null : r })} dense>{fmtRir(r)}</Chip>)}</div>
          </div>
        )}
        {hint && <Muted>{hint}</Muted>}
        <Btn size="lg" className="w-full" disabled={busy} onClick={() => onSave(v)}>{tr('Uložiť', 'Save')}</Btn>
      </div>}
      <DangerAction label={tr('Zmazať sériu', 'Delete set')} question={tr(`Naozaj zmazať sériu ${set.setIndex}?`, `Delete set ${set.setIndex}?`)} confirm={tr('Zmazať', 'Delete')} disabled={busy} onConfirm={onDelete} armed={deleteAsk} onArmedChange={setDeleteAsk} />
    </>
  )
}
